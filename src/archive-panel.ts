import {definitionTitle} from "./vault-index";
import {methodHelp,sourceDefinitions,uniqueRustDefinition} from "./definition-search";
import {Notice} from "obsidian";
import {declaration,type Declaration} from "./declarations";
import {DraftWorkbench,type DraftCache} from "./draft-workbench";
import {classPersistence} from "./class-draft";
import type {App} from "obsidian";
import type {SourceStore} from "./source";
import {archiveEdit,groupId} from "./archive";
import {declarationPicker} from "./declaration-picker";
import type {ArchiveContext,DestinationPlan} from "./archive-service";
import type {FormValue} from "./modal";
import {label,rangeKey} from "./ranges";
import type {Ref} from "./source";

export function archivePanel(form:HTMLElement,ctx:ArchiveContext,ref:()=>Ref|null,
  local:HTMLElement[],canLink:boolean,close:()=>void,suggest:(name?:string,selected?:Declaration)=>void,review?:{app:App;store:SourceStore;cache:DraftCache}) {
  const {service,source}=ctx;
  const panel=form.createDiv({cls:"co-archive"});
  const mode=panel.createEl("select",{cls:"co-archive-mode",attr:{"aria-label":"保存位置"}});
  if(canLink)mode.createEl("option",{text:"按源码归档，插入引用"}).value="link";
  mode.createEl("option",{text:"仅归档"}).value="archive";
  if(ctx.mode)mode.value=ctx.mode;
  const body=panel.createDiv({cls:"co-archive-body"});
  const info=body.createDiv({cls:"co-archive-info"});
  const options=body.createDiv({cls:"co-archive-options"});
  const more=body.createEl("details");
  more.createEl("summary",{text:"归档目录与版本别名"});
  const folder=more.createEl("label",{text:"仓库目录"}).createEl("input",{cls:"co-archive-folder",type:"text"});
  const alias=more.createEl("label",{text:"新章节版本别名"}).createEl("input",{cls:"co-archive-alias",type:"text"});
  const refresh=body.createEl("button",{cls:"co-archive-refresh",type:"button",text:"刷新预览"});
  form.querySelector(".co-style-controls")!.before(panel);
  const urlRow=form.querySelector(".co-form-field")!;
  urlRow.after(mode);
  let token=0,plan:DestinationPlan|undefined,busy=false,previous="",selected="",previewError="";
  const original=local.map(e=>e.hidden);
  const active=()=>true;
  let pick:ReturnType<typeof declarationPicker>|undefined;
  const typeRow=form.querySelector<HTMLElement>(".co-type-row")!;
  const select=(cls:string,text:string)=>{
    const field=options.createEl("label",{text});
    return field.createEl("select",{cls:"co-archive-"+cls});
  };
  const option=(el:HTMLSelectElement,text:string,id:string)=>el.createEl("option",{text}).value=id;
  const update=async()=>{
    const id=++token,r=ref();
    plan=undefined;previewError="";options.empty();pick=undefined;typeRow.hidden=false;suggest();
    panel.hidden=!active();
    local.forEach((e,i)=>e.hidden=active()||original[i]);
    if(!active())return;
    info.textContent=r?"正在定位源码和已有笔记…":"粘贴固定链接后预览归档位置";
    if(!r)return;
    if(previous!==r.repo+"#"+r.path) {
      if(!previous.startsWith(r.repo+"#"))folder.value="";
      selected="";alias.value="";previous=r.repo+"#"+r.path;
    }
    folder.placeholder=service.folder(r);
    alias.placeholder=r.sha.slice(0,8);
    try{
      const p=await service.prepare(r,source,folder.value.trim(),selected);
      if(token!==id||ref()?.url!==r.url)return;
      const {parents,fn,exact,ambiguous,groups,group,structure}=p.analysis;
      info.textContent=(p.exists?"归档到 ":"新建 ")+p.path+"\n"+
        (fn?fn.title+" "+label(fn.ref):structure?"struct "+structure.name:parents.at(-1)?.title||"原选区")+"  ·  "+r.sha.slice(0,8)+"  ›  "+label(r)+
        (p.analysis.rustAmbiguous?"  ·  无法唯一确定 Rust 方法，请从 Class 选择成员。":"")+
        (p.offline?"  ·  无源码缓存，可刷新重试或保存原选区":"");
      if(p.other.length){
        const external=select("other",p.other.some(n=>n.shared)?"该区间已有共享分析":"其他笔记有相同区间");
        option(external,"继续归档，不改动其他笔记","");
        p.other.forEach((n,i)=>option(external,(n.shared?"引用共享分析 "+label(n.entry.ref)+" · ":"仅复用 ")+n.path+"#^"+n.entry.id+" · "+definitionTitle(n.entry)+" · "+n.entry.ref.path+" "+label(n.entry.ref),String(i)));
      }
      if(p.paths.length>1){
        const dest=select("path","目标笔记");
        if(p.ambiguous)option(dest,"请选择已有笔记","");
        for(const path of p.paths)option(dest,path,path);
        dest.value=p.ambiguous?"":p.path;
        dest.onchange=()=>{selected=dest.value;void update();};
      }
      let duplicateRow:HTMLElement|undefined;
      if(exact.length){
        const duplicate=select("duplicate","已有记录 · 新注释将追加到详情");
        duplicateRow=duplicate.parentElement!;
        if(exact.length>1)option(duplicate,"请选择记录","");
        for(const e of exact)option(duplicate,p.path+" · "+e.ref.sha.slice(0,8)+" · "+definitionTitle(e)+" · "+label(e.ref)+" · "+e.id+(e.note?" · "+e.note:""),e.id);
        if(canLink) {
          const annotation=select("annotation","简注保存到");
          option(annotation,"追加到原分析","source");
          option(annotation,"仅本次正文引用","link");
        }
      }
      if(!r.ranges&&!fn&&(!parents.length||structure||p.analysis.declarations.length||p.analysis.stored.length)&&/\.(c|h)$/i.test(r.path)&&(!p.offline||p.analysis.stored.length)){
        pick=declarationPicker(options,p.analysis,(name,selected)=>{
          typeRow.hidden=!!name;
          if(duplicateRow)duplicateRow.hidden=!!name;
          suggest(name,selected);
        });
      }
      if(parents.length){
        const parent=select("parent","归属节点");
        if(ambiguous)option(parent,"请选择父节点","");
        for(const e of parents)option(parent,e.title+" · "+label(e.ref),e.id);
      }else if(groups.length&&fn){
        const target=select("group","跨版本函数组");
        option(target,"独立函数组","");
        for(const e of groups)option(target,e.title+" · "+e.ref.sha.slice(0,8),groupId(e)!);
        target.value=group||"";
      }
      plan=p;
    }catch(e){
      if(token!==id||ref()?.url!==r.url)return;
      previewError=e instanceof Error?e.message:String(e);
      info.textContent=previewError;
    }
  };
  mode.onchange=()=>void update();
  folder.oninput=()=>{selected="";void update();};
  refresh.onclick=()=>void update();
  if(!ref())void update();
  const choice=(key:string)=>options.querySelector<HTMLSelectElement>(".co-archive-"+key)?.value;
  return {active,update,ready:(url:string)=>!!plan&&rangeKey(plan.analysis.ref)===url,destination:()=>plan?.path,dispose:()=>{token++;},save:async(value:FormValue,again:boolean)=>{
    if(busy)return;
    if(!plan||rangeKey(plan.analysis.ref)!==rangeKey(value.ref)){new Notice(previewError||"请等待归档预览完成。");return;}
    if(plan.ambiguous){new Notice("请选择目标笔记。");return;}
    busy=true;
    const link=mode.value==="link";
    form.inert=true;
    try{
      ctx.check?.(link);
      const other=choice("other");
      if(ctx.bind&&(value.kind!=="function"||other&&plan.other[Number(other)].entry.kind!=="function"))throw Error("请选择函数定义。");
      if(ctx.bind&&!other&&/\.rs$/i.test(value.ref.path)){
        const {lines,rustAmbiguous}=plan.analysis;
        if(!lines||rustAmbiguous||!uniqueRustDefinition(value.ref,sourceDefinitions(value.ref,lines),[]))
          throw Error(methodHelp);
      }
      const localNote=choice("annotation")==="link"?value.note:"";
      if(localNote){
        if(!link||!source||plan.path===ctx.origin)throw Error("请在其他笔记选择插入引用。");
        value={...value,note:""};
      }
      if(other&&value.classMembers?.length)throw Error("仅复用不会写入拆分的成员。请改选继续归档。");
      if(other && (value.note||value.detail||value.lineNotes.size||value.fields?.length))
        throw Error("仅复用不会写入新注释或字段。请改选继续归档，或清空注释和字段再复用。");
      const generation=token;
      const options={bind:plan.path===ctx.origin?ctx.bind:undefined,parent:choice("parent"),duplicate:choice("duplicate"),group:choice("group"),alias:alias.value,...pick?.().choice};
      if(review&&value.classMembers?.length){
        const target=plan,base=target.analysis.tree,result=archiveEdit(target.analysis,value,options);
        const root=result.entry.id;
        let saved:Awaited<ReturnType<typeof service.saveClass>>;
        const seed={path:target.path,exists:target.exists,before:base.text,after:result.text,root,blocks:{},manual:base.manual};
        const session=classPersistence(review.app,review.cache,seed,value,{folder:target.folder,alias:options.alias,link,localNote});
        new DraftWorkbench(review.app,review.store,{
          seeds:[seed],cache:review.cache,persist:session.persist,exit:close,
          write:async([patch])=>{
            session.check();
            if(generation!==token||ref()?.url!==value.ref.url)throw Error("归档选区已变化，请重新核对。");
            ctx.check?.(link);
            saved=await service.saveClass(target,root,patch,source,value.rustProof);
          },
          done:()=>{session.clear();close();ctx.done(saved,link,again,false,localNote);}
        }).open();
        return;
      }
      const node=other?await service.reuse(plan.other[Number(other)]):await service.save(plan,value,options);
      if(other&&(generation!==token||ref()?.url!==value.ref.url))return;
      const reopen=!link&&!again&&!!declaration(node.entry)&&plan.analysis.tree.byId.has(node.entry.id);
      close();ctx.done(node,link,again,reopen,localNote);
    }catch(e){new Notice(String(e));}
    finally{busy=false;form.inert=false;}
  }};
}
