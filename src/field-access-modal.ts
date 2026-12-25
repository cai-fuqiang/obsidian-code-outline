import {App,Modal,Notice} from "obsidian";
import type {EditorView} from "@codemirror/view";
import {accessIndex,editAccess,expressions,fieldChoices,operations,sameRevision,type Access,type AccessRow,type Operation} from "./field-access";
import {declaration} from "./declarations";
import {parseRef,type Ref} from "./source";
import {label} from "./ranges";
import type {IndexedNode,VaultIndex} from "./vault-index";

export type AccessSelection={line:number;text:string};
type Filters={query:string;op:string;version:string;scroll:number};
type Actions={
  commit:(entry:IndexedNode,detail:string)=>boolean;
  visit:(target:IndexedNode,line:number|undefined,back:()=>void)=>Promise<void>;
  create:(ref:Ref,done:(n:IndexedNode)=>void)=>void;
};
const message=(err:unknown)=>new Notice(err instanceof Error?err.message:String(err));
const option=(el:HTMLSelectElement,text:string,value:string)=>el.createEl("option",{text}).value=value;
function button(el:HTMLElement,text:string,run:()=>void,cls=""){
  const b=el.createEl("button",{type:"button",text,cls});b.onclick=run;return b;
}

export class FieldAccessModal extends Modal {
  private live=false;
  private request=0;
  private filters:Filters={query:"",op:"",version:"",scroll:0};
  private resolve=(link:string,path:string)=>this.app.metadataCache.getFirstLinkpathDest(link,path)?.path;
  constructor(app:App,private view:EditorView,private index:VaultIndex,private node:IndexedNode,
    private actions:Actions,private selection?:AccessSelection){
    super(app);
    this.app=app;
  }
  onOpen(){
    this.live=true;
    this.contentEl.addClass("co-modal","co-access-modal");
    void this.load();
  }
  onClose(){this.live=false;this.request++;this.contentEl.empty();}

  private async snapshot(){
    const data=await this.index.refresh(this.view);
    const current=data.nodes.find(n=>n.path===this.node.path&&n.entry.id===this.node.entry.id);
    if(!current||current.entry.ref.url!==this.node.entry.ref.url||current.entry.detail!==this.node.entry.detail||
      declaration(current.entry)?.qualified!==declaration(this.node.entry)?.qualified)
      throw Error("来源已变化，请重新打开字段关联。");
    return {...data,current};
  }
  private async load(){
    const token=++this.request,root=this.contentEl;
    root.empty();
    root.createDiv({text:"正在读取字段关联…"});
    try{
      const {nodes,failed,current}=await this.snapshot();
      if(!this.live||token!==this.request)return;
      const d=declaration(current.entry);
      const lookup=accessIndex(nodes,this.resolve);
      root.empty();
      root.createEl("h2",{text:(d?.field?"已记录访问 · "+d.qualified:"关联字段 · "+current.entry.title)});
      root.createDiv({cls:"co-parent-help",text:current.entry.ref.path+" "+label(current.entry.ref)+" · "+current.entry.ref.sha.slice(0,8)+
        (failed.length?" · "+failed.length+" 篇笔记读取失败，结果可能不完整":"")});
      if(d?.field)this.reverse(root,nodes,lookup);
      else this.forward(root,nodes,lookup.from(current));
    }catch(err){if(this.live&&token===this.request)root.textContent=String(err);}
  }

  private async jump(target:IndexedNode,line?:number){
    try{
      await this.actions.visit(target,line,()=>{
        const restored=new FieldAccessModal(this.app,this.view,this.index,this.node,this.actions);
        restored.filters={...this.filters};restored.open();
      });
      this.close();
    }catch(err){message(err);}
  }

  private reverse(root:HTMLElement,nodes:IndexedNode[],lookup:ReturnType<typeof accessIndex>){
    const field=this.node.entry,qualified=declaration(field)!.qualified;
    const versions=nodes.filter(n=>!n.shared&&n.entry.ref.repo.toLowerCase()===field.ref.repo.toLowerCase()&&
      n.entry.ref.path===field.ref.path&&declaration(n.entry)?.qualified===qualified);
    const bar=root.createDiv({cls:"co-access-bar"});
    const query=bar.createEl("input",{type:"search",attr:{placeholder:"筛选函数、对象或说明","aria-label":"筛选访问"}});
    const op=bar.createEl("select",{attr:{"aria-label":"筛选操作"}});
    option(op,"全部操作","");for(const item of operations)option(op,item,item);
    const version=bar.createEl("select",{attr:{"aria-label":"字段版本"}});
    const ids=versions.map(n=>JSON.stringify([n.path,n.entry.id]));
    versions.forEach((n,i)=>option(version,(n.version||n.entry.ref.sha.slice(0,8))+" · "+label(n.entry.ref)+" · "+n.path,ids[i]));
    const filter=this.filters;
    query.value=filter.query;op.value=filter.op;
    version.value=ids.includes(filter.version)?filter.version:JSON.stringify([this.node.path,field.id]);
    const count=root.createDiv({cls:"co-parent-help"});
    const list=root.createDiv({cls:"co-index-results co-access-list"});
    const render=()=>{
      list.empty();
      const target=versions[version.selectedIndex];
      if(!target)return;
      const all=lookup.to(target);
      const matches=all.filter(r=>(!op.value||op.value===r.access.operation)&&
        [r.owner.entry.title,r.source.entry.title,r.source.entry.ref.path,r.access.object,r.access.note].join(" ").toLowerCase().includes(query.value.trim().toLowerCase()));
      count.textContent="仅统计本库明确记录的访问 · "+matches.length+" / "+all.length+" · "+target.entry.ref.sha.slice(0,8);
      for(const r of matches){
        const a=r.access;
        const b=button(list,"",()=>{
          this.filters={query:query.value,op:op.value,version:version.value,scroll:list.scrollTop};
          void this.jump(r.source,a.line);
        },"co-index-result");
        b.createEl("strong",{text:[a.operation,a.object,r.owner.entry.title].filter(Boolean).join(" · ")});
        b.createSpan({cls:"co-index-meta",text:r.source.entry.ref.path+" L"+a.line+
          (r.source===r.owner?"":" · "+r.source.entry.title)});
        if(a.note)b.createSpan({text:a.note});
      }
      if(!matches.length)list.createDiv({cls:"co-parent-help",text:all.length?"没有符合筛选的访问。":"在函数源码上选行，点击「关联字段」开始记录。"});
    };
    query.oninput=op.onchange=version.onchange=()=>{render();list.scrollTop=0;};
    render();list.scrollTop=filter.scroll;
  }

  private forward(root:HTMLElement,nodes:IndexedNode[],rows:AccessRow[]){
    const editor=root.createDiv({cls:"co-access-editor"});
    const list=root.createDiv({cls:"co-index-results co-access-list"});
    const edit=(prior?:Access)=>{
      editor.empty();
      const source=this.node.entry;
      const selected=prior?undefined:this.selection;
      if(selected)editor.createEl("pre",{cls:"co-access-selection",text:selected.text.trim()});
      const expr=expressions(selected?.text.split("\n")[0]||"");
      const initial=expr.length===1?expr[0]:undefined;
      const bar=editor.createDiv({cls:"co-access-bar"});
      const line=bar.createEl("label",{text:"访问行"}).createEl("input",{type:"number",cls:"co-access-line"});
      line.min=String(source.ref.start);line.max=String(source.ref.end);
      line.value=String(prior?.line??selected?.line??source.ref.start);
      const op=bar.createEl("label",{text:"操作"}).createEl("select",{cls:"co-access-op"});
      for(const item of operations)option(op,item,item);
      op.value=prior?.operation||"读取";
      const object=bar.createEl("label",{text:"对象表达式"}).createEl("input",{type:"text",cls:"co-access-object"});
      object.value=prior?.object||initial?.object||"";
      const query=editor.createEl("label",{text:"字段名、块引用或定义永久链接"}).createEl("input",{type:"search",cls:"co-field-search"});
      query.value=prior?.qualified||initial?.field||"";
      const candidates=editor.createEl("select",{cls:"co-field-choices",attr:{"aria-label":"同版本字段"}});
      const info=editor.createDiv({cls:"co-parent-help"});
      let choices:IndexedNode[]=[];
      const note=editor.createEl("label",{text:"说明（可选）"}).createEl("input",{type:"text",cls:"co-access-note"});
      note.value=prior?.note||"";
      const controls=editor.createDiv({cls:"co-access-bar"});
      const create=button(controls,"从声明归档…",()=>{
        const ref=parseRef(query.value.trim());
        if(!ref||!sameRevision(ref,source.ref)){new Notice("请粘贴同仓库、同提交的字段声明永久链接。");return;}
        this.actions.create(ref,n=>{
          if(!this.live||!editor.contains(query))return;
          if(!declaration(n.entry)?.field){new Notice("已归档，请选择具体字段后关联。");return;}
          query.value=declaration(n.entry)!.qualified;
          if(!nodes.some(t=>t.path===n.path&&t.entry.id===n.entry.id))nodes.push(n);
          render(n);
          info.textContent="字段已保存至 "+n.path+"，确认下方关联后写入来源。";
        });
      });
      const render=(preferred?:IndexedNode)=>{
        choices=fieldChoices(nodes,this.node,query.value,this.resolve);
        candidates.empty();
        const pick=preferred&&choices.findIndex(n=>n.path===preferred.path&&n.entry.id===preferred.entry.id);
        if(choices.length!==1||!query.value.trim())option(candidates,choices.length?"请选择字段":"未找到同版本字段","");
        choices.forEach((n,i)=>option(candidates,declaration(n.entry)!.qualified+" · "+n.entry.ref.path+" "+label(n.entry.ref)+" · "+n.path,String(i)));
        if(pick!==undefined&&pick>=0)candidates.value=String(pick);
        info.textContent=choices.length?"同一提交 · "+choices.length+" 个候选":"粘贴字段声明的 GitHub 永久链接，可先创建字段。";
        create.hidden=!parseRef(query.value.trim());
      };
      query.oninput=()=>render();
      if(expr.length>1){
        const options=editor.createDiv({cls:"co-access-bar"});
        for(const x of expr)button(options,x.object+" → "+x.field,()=>{
          query.value=x.field;object.value=x.object;render();
        });
        bar.after(options);
      }
      render(prior&&rows.find(r=>r.access===prior&&!r.error)?.target);
      if(prior)button(controls,"取消修改",()=>edit());
      const save=button(controls,prior?"更新关联":"保存关联",async()=>{
        if(!candidates.value){new Notice("请选择字段。");return;}
        const chosen=choices[Number(candidates.value)];
        const input={line:Number(line.value),object:object.value,operation:op.value as Operation,note:note.value};
        save.disabled=true;
        try{
          const {nodes:latest,current}=await this.snapshot();
          if(!this.live||!editor.contains(query))return;
          const target=latest.find(n=>n.path===chosen.path&&n.entry.id===chosen.entry.id);
          if(!target||target.entry.ref.url!==chosen.entry.ref.url||declaration(target.entry)?.qualified!==declaration(chosen.entry)?.qualified)
            throw Error("目标已变化，请重新选择。已归档的字段仍可复用。");
          const link=this.index.target(target,current.path);
          if(!link)throw Error("字段链接尚无法解析，请稍后重试。");
          const detail=editAccess(current,accessIndex(latest,this.resolve).from(current),prior,{target,link,input});
          if(this.actions.commit(current,detail))this.close();
        }catch(err){message(err);}
        finally{save.disabled=false;}
      },"mod-cta co-access-save");
    };
    edit();
    for(const r of rows){
      const a=r.access,row=list.createDiv({cls:"co-index-result-row"});
      const dest=button(row,"",()=>{if(r.target&&!r.error)void this.jump(r.target);},"co-index-result");
      dest.createEl("strong",{text:[a.operation,a.object,a.qualified,"L"+a.line].filter(Boolean).join(" · ")});
      if(r.error){dest.disabled=true;dest.createSpan({text:"待修复 · "+r.error+" · "+(a.link||"链接格式异常")});}
      if(a.note)dest.createSpan({text:a.note});
      button(row,r.error?"修复":"编辑",()=>edit(a),"co-access-edit");
      const remove=button(row,"解除",()=>{
        if(this.actions.commit(this.node,editAccess(this.node,rows,a)))this.close();
      },"co-access-unlink");
      remove.title="只解除这条关联，可撤销";
    }
  }
}
