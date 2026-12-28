import {CodeOutlineModal} from "./modal-base";
import {undo} from "@codemirror/commands";
import {noteScope} from "./reading-state";
import {readState,writeState} from "./local-state";
import {App,Notice} from "obsidian";
import type {EditorView} from "@codemirror/view";
import {accessIndex,editAccess,expressions,fieldChoices,fieldKey,operations,sameRevision,type Access,type AccessSelection,type AccessRow,type Operation} from "./field-access";
import {declaration} from "./declarations";
import {parseRef,type Ref} from "./source";
import {label} from "./ranges";
import type {IndexedNode,VaultIndex} from "./vault-index";

export type {AccessSelection} from "./field-access";
type Filters={lifecycle?:boolean;query:string;op:string;version:string;scroll:number};
type Actions={
  excerpt?:(node:IndexedNode)=>void;
  commit:(entry:IndexedNode,detail:string)=>boolean;
  visit:(target:IndexedNode,line:number|undefined,back:()=>void)=>Promise<void>;
  create:(ref:Ref,done:(n:IndexedNode)=>void)=>void;
};
const message=(err:unknown)=>new Notice(err instanceof Error?err.message:String(err));
const option=(el:HTMLSelectElement,text:string,value:string)=>el.createEl("option",{text}).value=value;
function button(el:HTMLElement,text:string,run:()=>void,cls=""){
  const b=el.createEl("button",{type:"button",text,cls});b.onclick=run;return b;
}

export class FieldAccessModal extends CodeOutlineModal {
  private live=false;
  private request=0;
  private filters:Filters={query:"",op:"",version:"",scroll:0};
  private resolve=(link:string,path:string)=>this.app.metadataCache.getFirstLinkpathDest(link,path)?.path;
  constructor(app:App,private view:EditorView,private index:VaultIndex,private node:IndexedNode,
    private actions:Actions,private accessSelection?:AccessSelection){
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
    const lifecycle=bar.createEl("label",{text:"按生命周期排序"}).createEl("input",{type:"checkbox"});
    lifecycle.checked=!!filter.lifecycle;
    const count=root.createDiv({cls:"co-parent-help"});
    const list=root.createDiv({cls:"co-index-results co-access-list"});
    const render=()=>{
      list.empty();
      const target=versions[version.selectedIndex];
      if(!target)return;
      const all=lookup.to(target);
      const matches=all.filter(r=>(!op.value||op.value===r.access.operation)&&
        [r.owner.entry.title,r.source.entry.title,r.source.entry.ref.path,r.access.object,r.access.note].join(" ").toLowerCase().includes(query.value.trim().toLowerCase()));
      if(lifecycle.checked){
        const order=["初始化","读取","校验","写入","释放","其他"];
        matches.sort((a,b)=>order.indexOf(a.access.operation)-order.indexOf(b.access.operation));
      }
      count.textContent="仅统计本库明确记录的访问 · "+matches.length+" / "+all.length+" · "+target.entry.ref.sha.slice(0,8);
      for(const r of matches){
        const a=r.access;
        if(this.actions.excerpt){
          const add=list.createEl("label",{text:"加入摘录篮 "}).createEl("input",{type:"checkbox"});
          add.onchange=async()=>{
            try{
              const latest=await this.snapshot();
              const current=latest.nodes.find(n=>n.path===r.source.path&&n.entry.id===r.source.entry.id);
              if(!current||current.duplicateId||current.entry.ref.url!==r.source.entry.ref.url||current.entry.detail!==r.source.entry.detail)throw Error("访问已变化，请重新打开。");
              if(this.live)this.actions.excerpt?.(current);
              add.disabled=true;
            }catch(e){add.checked=false;message(e);}
          };
        }
        const b=button(list,"",()=>{
          this.filters={lifecycle:lifecycle.checked,query:query.value,op:op.value,version:version.value,scroll:list.scrollTop};
          void this.jump(r.source,a.line);
        },"co-index-result");
        b.createEl("strong",{text:[a.operation,a.object,r.owner.entry.title].filter(Boolean).join(" · ")});
        b.createSpan({cls:"co-index-meta",text:r.source.entry.ref.path+" L"+a.line+
          (r.source===r.owner?"":" · "+r.source.entry.title)});
        if(a.note)b.createSpan({text:a.note});
      }
      if(!matches.length)list.createDiv({cls:"co-parent-help",text:all.length?"没有符合筛选的访问。":"在函数源码上选行，点击「关联字段」开始记录。"});
    };
    query.oninput=lifecycle.onchange=op.onchange=version.onchange=()=>{render();list.scrollTop=0;};
    render();list.scrollTop=filter.scroll;
  }

  private saved(before:EditorView["state"]["doc"],target:IndexedNode,operation:Operation,line:number){
    const view=this.view,after=view.state.doc;
    const fragment=createFragment();
    fragment.append((before===after?"已有关联":"已关联")+" · L"+line+" "+operation+" "+declaration(target.entry)!.qualified+" ");
    if(before!==after){
      const revert=createEl("button");
      revert.textContent="撤销";
      revert.onclick=()=>{
        if(!view.dom.isConnected||view.state.doc!==after||view.state.readOnly||!undo(view)){
          new Notice("笔记已变化，请在原笔记中撤销。");return;
        }
        revert.disabled=true;revert.textContent="已撤销";
      };
      fragment.append(revert);
    }
    new Notice(fragment,8000);
  }

  private forward(root:HTMLElement,nodes:IndexedNode[],rows:AccessRow[]){
    const {entry,path}=this.node;
    const scope=(key:string)=>"access:"+noteScope(this.app,key);
    const recentKey=scope("recent");
    const pendingKey=scope(JSON.stringify([path,entry.id,entry.ref.url]));
    const read=(key:string):unknown[]=>{
      try{
        const data:unknown=JSON.parse(readState(this.view.dom.ownerDocument.defaultView?.localStorage,key)||"[]");
        return Array.isArray(data)?data:[];
      }catch{return [];}
    };
    const write=(key:string,value:unknown)=>{
      try{
        const storage=this.view.dom.ownerDocument.defaultView?.localStorage;
        if(!storage)return false;
        writeState(storage,key,JSON.stringify(value));return true;
      }catch{return false;}
    };
    const recent:string[]=read(recentKey).filter(k=>typeof k==="string");
    const pending=()=>read(pendingKey).filter((p):p is AccessSelection=>!!p&&typeof p==="object"&&
      "text" in p&&typeof p.text==="string"&&"line" in p&&typeof p.line==="number"&&
      Number.isSafeInteger(p.line)&&p.line>=entry.ref.start&&p.line<=entry.ref.end);
    const other=(s:AccessSelection)=>pending().filter(p=>p.line!==s.line||p.text!==s.text);
    const queue=root.createDiv({cls:"co-pending-fields"});
    const editor=root.createDiv({cls:"co-access-editor"});
    const list=root.createDiv({cls:"co-index-results co-access-list"});
    const edit=(prior?:Access)=>{
      editor.empty();
      const source=this.node.entry;
      const selected=prior?undefined:this.accessSelection;
      if(selected)editor.createEl("pre",{cls:"co-access-selection",text:selected.text.trim()});
      const expr=expressions(selected?.text.split("\n")[0]||"");
      const initial=expr.length===1?expr[0]:undefined;
      const quick=editor.createDiv({cls:"co-quick-fields"});
      const form=editor.createEl("details",{cls:"co-access-more"});
      form.createEl("summary",{text:"搜索字段、填写说明或从声明归档"});
      const bar=form.createDiv({cls:"co-access-bar"});
      const line=bar.createEl("label",{text:"访问行"}).createEl("input",{type:"number",cls:"co-access-line"});
      line.min=String(source.ref.start);line.max=String(source.ref.end);
      line.value=String(prior?.line??selected?.line??source.ref.start);
      const op=bar.createEl("label",{text:"操作"}).createEl("select",{cls:"co-access-op"});
      for(const item of operations)option(op,item,item);
      op.value=prior?.operation||"读取";
      const object=bar.createEl("label",{text:"对象表达式"}).createEl("input",{type:"text",cls:"co-access-object"});
      object.value=prior?.object||initial?.object||"";
      const query=form.createEl("label",{text:"字段名、块引用或定义永久链接"}).createEl("input",{type:"search",cls:"co-field-search"});
      query.value=prior?.qualified||initial?.field||"";
      const candidates=form.createEl("select",{cls:"co-field-choices",attr:{"aria-label":"同版本字段"}});
      const info=form.createDiv({cls:"co-parent-help"});
      let choices:IndexedNode[]=[];
      const note=form.createEl("label",{text:"场景、适用条件或说明（可选）"}).createEl("input",{type:"text",cls:"co-access-note"});
      note.value=prior?.note||"";
      const controls=form.createDiv({cls:"co-access-bar"});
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
      const renderQuick=()=>{
        quick.empty();quick.hidden=!!prior||!selected||!choices.length||!query.value.trim();
        if(quick.hidden)return;
        const picks=quick.createDiv({cls:"co-quick-picks"});
        for(const [i,n] of choices.entries()){
          const d=declaration(n.entry)!;
          const pick=button(picks,"",()=>{candidates.value=String(i);renderQuick();},"co-quick-pick");
          pick.setAttribute("aria-pressed",String(candidates.value===String(i)));
          pick.createEl("strong",{text:d.qualified});
          pick.createSpan({text:n.entry.ref.path+" "+label(n.entry.ref)+(recent.includes(fieldKey(n))?" · 最近":"")});
          if(choices.length>1)pick.createSpan({text:n.path});
        }
        const actions=quick.createDiv({cls:"co-quick-ops"});
        actions.createSpan({text:candidates.value?"选择操作并保存":"先选择字段"});
        for(const operation of operations){
          const b=button(actions,operation,()=>{op.value=operation;save.click();},"co-quick-op");
          b.dataset.operation=operation;b.disabled=!candidates.value;
        }
      };
      candidates.onchange=renderQuick;
      const render=(preferred?:IndexedNode,inferred=false)=>{
        choices=fieldChoices(nodes,this.node,query.value,this.resolve,recent);
        const exact=inferred?choices.filter(n=>declaration(n.entry)!.field.split(".").at(-1)===query.value):[];
        if(exact.length)choices=exact;
        candidates.empty();
        const pick=preferred&&choices.findIndex(n=>n.path===preferred.path&&n.entry.id===preferred.entry.id);
        const manualPick=choices.length!==1||!query.value.trim()||(inferred&&!exact.length);
        if(manualPick)option(candidates,choices.length?"请选择字段":"未找到同版本字段","");
        choices.forEach((n,i)=>option(candidates,declaration(n.entry)!.qualified+" · "+n.entry.ref.path+" "+label(n.entry.ref)+" · "+n.path,String(i)));
        if(pick!==undefined&&pick>=0)candidates.value=String(pick);
        info.textContent=choices.length?"同一提交 · "+choices.length+" 个候选":
          "未找到同版本字段。若访问的是宏或别名，请搜索实际成员。也可粘贴字段声明的源码永久链接，先归档再关联。";
        create.hidden=!parseRef(query.value.trim());
        if(!choices.length||!selected||prior||!query.value.trim()||inferred&&!exact.length)form.open=true;
        renderQuick();
      };
      query.oninput=()=>render();
      if(expr.length>1){
        const options=editor.createDiv({cls:"co-access-bar"});
        for(const x of expr)button(options,x.object+" → "+x.field,()=>{
          query.value=x.field;object.value=x.object;render(undefined,true);
        });
        quick.before(options);
      }
      if(selected)button(editor,"保留待处理选区",()=>{
        if(!write(pendingKey,[selected,...other(selected)])){new Notice("本机存储不可用，选区未保存。");return;}
        new Notice("已保存在本机，重新打开此节点的字段关联即可继续。");this.close();
      },"co-keep-access");
      render(prior&&rows.find(r=>r.access===prior&&!r.error)?.target,!!initial);
      if(prior)button(controls,"取消修改",()=>edit());
      const save=button(controls,prior?"更新关联":"保存关联",()=>void saveAccess(),"mod-cta co-access-save");
      const saveAccess=async()=>{
        if(!candidates.value){new Notice("请选择字段。");return;}
        const chosen=choices[Number(candidates.value)];
        const input={line:Number(line.value),object:object.value,operation:op.value as Operation,note:note.value};
        save.disabled=true;editor.inert=true;
        try{
          const {nodes:latest,current}=await this.snapshot();
          if(!this.live||!editor.contains(query))return;
          const target=latest.find(n=>n.path===chosen.path&&n.entry.id===chosen.entry.id);
          if(!target||target.entry.ref.url!==chosen.entry.ref.url||declaration(target.entry)?.qualified!==declaration(chosen.entry)?.qualified)
            throw Error("目标已变化，请重新选择。已归档的字段仍可复用。");
          const link=this.index.target(target,current.path);
          if(!link)throw Error("字段链接尚无法解析，请稍后重试。");
          const detail=editAccess(current,accessIndex(latest,this.resolve).from(current),prior,{target,link,input});
          const before=this.view.state.doc;
          if(this.actions.commit(current,detail)){
            const key=fieldKey(target);
            write(recentKey,[key,...read(recentKey).filter(x=>x!==key)].slice(0,24));
            if(selected&&pending().length)write(pendingKey,other(selected));
            this.close();this.saved(before,target,input.operation,input.line);
          }
        }catch(err){message(err);}
        finally{save.disabled=false;editor.inert=false;}
      };
    };
    const showPending=()=>{
      queue.empty();
      for(const s of pending()){
        const row=queue.createDiv({cls:"co-access-bar"});
        button(row,"待处理 · L"+s.line+" "+s.text,()=>{this.accessSelection=s;edit();},"co-resume-access");
        button(row,"移除",()=>{if(write(pendingKey,other(s)))showPending();});
      }
    };
    const focus=rows.find(r=>r.access.raw===this.accessSelection?.record);
    if(focus){
      button(queue,"管理本节点全部关联",()=>{
        this.accessSelection=undefined;
        void this.load();
      },"co-access-all");
    }else{
      showPending();
      edit();
    }
    for(const r of focus?[focus]:rows){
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
