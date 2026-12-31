import {isolateHistory} from "@codemirror/commands";
import {EditorView} from "@codemirror/view";
import {Notice} from "obsidian";
import type Plugin from "./main";
import {CodeOutlineModal} from "./modal-base";
import {filePath} from "./definitions";
import {applyText} from "./transfer";
import {fillStatusSelect,type AnalysisStatus} from "./analysis-state";
import {type TraitRecord,type TraitData,type TraitLink,traitRecords,traitText,unnamed} from "./trait-record";
import {parseRef} from "./source";
import {describe} from "./rust-members";
import {nodeKey} from "./reference-catalog";
import {action,search,picker} from "./rust-picker";
import {applyReview,boundKey,eligible,hierarchy,sameRevision,snapshotKey,type Choice,type Review,type RustHierarchy} from "./rust-hierarchy";
import type {IndexedNode as Node} from "./vault-index";
import {OutlineTree} from "./tree";
import {rustPart,rustSymbols} from "./rust-class";

export type RustHost=Pick<Plugin,"app"|"index"|"archives"|"archiveOnly"|"openIndexed"|"library"|"store">;
const message=(e:unknown)=>e instanceof Error?e.message:String(e);
function latest(graph:RustHierarchy,node:Node){
  const current=graph.catalog.current(node);
  if(!eligible(current)||snapshotKey(current)!==snapshotKey(node))throw Error("笔记已变化，请重新核对 "+describe(node));
  return current;
}

async function writeLinks(ctx:RustHost,node:Node,review:Review,live:()=>boolean){
  const {path}=node,tree=await ctx.archives.classTree(path),n=tree.byId.get(node.entry.id);
  const graph=await hierarchy(ctx.app,ctx.index,true),source=latest(graph,node);
  if(!n||snapshotKey({path,entry:n.entry})!==snapshotKey(source))throw Error("来源已变化。");
  const detail=applyReview(graph,ctx.index,source,review,n.entry.detail);
  const changes=tree.edit(n,{...n.entry,rustInfo:review.info,detail,parentId:n.parent?.entry.id??"",
    newTraits:review.newTraits});
  const next=new OutlineTree(applyText(tree.text,changes));
  tree.verifyProtected(next);
  const entry=next.byId.get(n.entry.id)?.entry;
  if(!entry||entry.unsafeMetadata||entry.detail!==detail||tree.nodes.length!==next.nodes.length)
    throw Error("关联无法安全写入，请核对 Markdown。");
  await ctx.archives.saveRust(path,tree.text,changes,async()=>{
    const fresh=await hierarchy(ctx.app,ctx.index,true);
    if(!live()||applyReview(fresh,ctx.index,latest(fresh,node),review,n.entry.detail)!==detail)
      throw Error("归属已变化，请重新核对。");
  });
  ctx.library.changed();
}

class ReviewModal extends CodeOutlineModal{
  protected live=false;
  protected status!:HTMLElement;
  protected busy=false;
  constructor(protected ctx:RustHost){super(ctx.app);}
  onClose(){this.live=false;this.contentEl.empty();}
  protected init(title:string){
    this.live=true;
    this.contentEl.addClass("co-modal","co-rust-members");
    this.contentEl.createEl("h2",{text:title});
    this.status=this.contentEl.createDiv({cls:"co-rust-status",attr:{role:"status"}});
  }
  protected async run(fn:()=>Promise<void>){
    if(!this.live||this.busy)return;
    this.contentEl.inert=this.busy=true;
    try{await fn();}
    catch(e){if(this.live)this.status.textContent=message(e);}
    finally{this.contentEl.inert=this.busy=false;}
  }
}
export class HierarchyModal extends ReviewModal{
  constructor(ctx:RustHost,private node:Node,private proposal?:Node,private done?:()=>void){super(ctx);}
  onOpen(){
    this.init("Rust 成员与归属 · "+this.node.entry.title);
    void this.run(()=>this.draw());
  }
  private async draw(){
    const {ctx,node,contentEl:root}=this;
    const graph=await hierarchy(ctx.app,ctx.index),source=latest(graph,node),e=source.entry;
    const info=e.rustInfo;
    if(!info)throw Error("请编辑节点并核对完整声明或实现后保存。");
    root.createDiv({text:"将写入 "+describe(node)});
    root.createDiv({cls:"co-parent-help",text:info.header+" · "+info.owner});
    const panel=root.createDiv("co-rust-picker");
    const read=picker(panel,graph,e.ref,info,source);
    if(this.proposal){
      const target=latest(graph,this.proposal);
      root.createDiv({text:"确认关联 · "+describe(target)});
      if(info.role==="impl"&&info.bounds[0]?.qualified&&info.bounds[0].qualified!==target.entry.rustInfo?.owner)
        throw Error("Trait 与实现头不符，保留待核对。");
    }
    action(root,"保存关联",()=>this.run(async()=>{
      const review=read();
      if(this.proposal&&!review.choices.some(c=>nodeKey(c.node)===nodeKey(this.proposal!)))
        review.choices.push({node:this.proposal,kind:info.role==="impl"?"RustTrait声明":"Rust父Trait"});
      await writeLinks(ctx,node,review,()=>this.live);
      this.close();this.done?.();
    }),"mod-cta co-rust-save");
    if(info.role==="trait"){
      search(root,"关联已有 Impl",graph.nodes.filter(n=>eligible(n)&&sameRevision(e.ref,n.entry.ref)&&
        n.entry.kind==="impl"&&n.entry.rustInfo?.bounds.length&&!graph.declarations.has(n)),n=>{
        new HierarchyModal(ctx,n,source,()=>this.close()).open();
      });
    }
    for(const edge of graph.edges){
      if(edge.target!==source&&edge.source!==source)continue;
      const other=edge.source===source?edge.target:edge.source;
      const row=root.createDiv("co-rust-pick");
      row.createSpan({text:edge.record.kind+" · "+(edge.error??"已保存")+" · "+(other?describe(other):edge.record.link)});
      if(other)action(row,"查看",()=>this.run(async()=>{await ctx.openIndexed(other);this.close();}));
      if(edge.target===source&&other?.entry.rustInfo)action(row,"编辑归属",()=>new HierarchyModal(ctx,other).open());
    }
  }
}

export class TraitModal extends ReviewModal{
  constructor(ctx:RustHost,private path:string,private view?:EditorView,private record?:TraitRecord,private anchor?:Node){super(ctx);}
  onOpen(){
    const {ctx,path,record,view}=this,root=this.contentEl;
    this.init(record?"编辑 Trait":"新建 Trait");
    root.addClass("co-trait-modal");
    const title=root.createEl("input",{type:"text",attr:{"aria-label":"Trait 名称",placeholder:unnamed}});
    title.value=record?.title??"";
    const suggested=this.anchor?.entry.rustInfo?.bounds[0]?.text;
    if(suggested)action(root,"采用源码名称 · "+suggested,()=>{title.value=suggested;});
    const note=root.createEl("input",{type:"text",attr:{"aria-label":"简注",placeholder:"简注"}});
    note.value=record?.note??"";
    const detail=root.createEl("textarea",{attr:{"aria-label":"详情",placeholder:"详情"}});
    detail.value=record?.detail??"";
    const state=root.createEl("select",{attr:{"aria-label":"分析状态"}});
    fillStatusSelect(state,record?.status);
    const id=record?.id??"co-"+crypto.randomUUID();
    const links=record?.links.slice()??[],targets=new Map<TraitLink,Node>();
    const preview=root.createDiv("co-trait-preview");
    const tools=root.createDiv("co-rust-picker");
    const footer=root.createDiv("co-trait-actions");
    const definition=()=>links.find(l=>l.role==="定义");
    let catalog:RustHierarchy;
    let recognition:{target:Node;review:Review}|undefined;
    const excluded=new Set<string>();
    const draw=()=>{
      preview.empty();
      preview.createDiv({text:path+"#^"+id+" · "+(definition()?"已关联定义":"待关联定义")});
      for(const item of links){
        const n=targets.get(item);
        const line=preview.createDiv("co-rust-pick");
        line.createSpan({text:(item.role==="定义"?"定义":"待核对"+item.role)+" · "+(n?describe(n):item.link+" · 失效")});
        if(n)action(line,"查看原节点",()=>this.run(async()=>{await ctx.openIndexed(n);}));
        action(line,"解除",()=>{links.splice(links.indexOf(item),1);draw();});
      }
      recognition=undefined;
      const binding=definition(),target=binding&&targets.get(binding),info=target?.entry.rustInfo;
      this.status.textContent="更新 "+path+" 中的 Trait 记录。手选的关系将在确认定义后逐项核对。";
      if(target&&info&&binding&&!record?.links.includes(binding)&&catalog.nodes.includes(target)){
        const choices:Choice[]=[],keys=new Set(info.excluded);
        const matches=catalog.matches(target.entry.ref,info,target);
        for(const {state,bound,target:parent} of matches){
          if(state!=="已识别，待保存"||!parent)continue;
          const key=boundKey(bound),row=preview.createEl("label",{cls:"co-rust-match"});
          const box=row.createEl("input",{type:"checkbox"});
          box.checked=!excluded.has(key);
          if(!box.checked)keys.add(key);
          else if(!choices.some(c=>c.node===parent))choices.push({kind:"Rust父Trait",node:parent,auto:bound});
          box.onchange=()=>{if(box.checked)excluded.delete(key);else excluded.add(key);draw();};
          row.createSpan({text:"父 Trait · "+bound.text+" · L"+bound.line+" · "+describe(parent)});
        }
        if(choices.length||keys.size!==info.excluded.length){
          recognition={target,review:{info:{...info,excluded:[...keys]},choices,remove:[]}};
          this.status.append(" 同时更新 "+target.path+" 中的直接父 Trait。");
        }
      }
    };
    const pick=(n:Node,role:TraitLink["role"])=>{
      const link=ctx.index.target(n,path);
      if(!link||!eligible(n))throw Error("目标块无法唯一定位。");
      if(links.some(l=>l.link===link))throw Error("已选择此节点。");
      const old=definition();
      if(role==="定义"){excluded.clear();if(old)links.splice(links.indexOf(old),1);}
      const item={link,role,url:n.entry.ref.url};
      links.push(item);targets.set(item,n);draw();
    };
    const setup=async()=>{
      const graph=catalog=await hierarchy(ctx.app,ctx.index);
      if(!this.live)return;
      for(const l of links){
        const n=graph.catalog.lookup(l.link,path);
        if(n&&n.entry.ref.url===l.url&&eligible(n)&&n.entry.kind===(l.role==="实现"?"impl":"trait"))targets.set(l,n);
      }
      const nodes=graph.nodes.filter(eligible);
      const traits=nodes.filter(n=>n.entry.kind==="trait");
      const choose=(n:Node,role:TraitLink["role"])=>this.run(async()=>pick(n,role));
      const def=search(tools,"关联定义",traits,n=>void choose(n,"定义"));
      def.input.placeholder="限定名、块引用或完整声明的永久链接";
      action(def.field,"预览归档声明",()=>this.run(async()=>{
        const ref=parseRef(def.input.value.trim());
        if(!ref||!/\.rs$/i.test(ref.path))throw Error("请粘贴完整 Trait 声明的固定版本链接。");
        const hits=nodes.filter(n=>n.entry.ref.url===ref.url&&(n.entry.kind==="trait"||n.entry.kind==="class"));
        if(hits.length===1&&hits[0].entry.kind==="trait")return pick(hits[0],"定义");
        if(hits.length)throw Error("已有记录，请选择原块或先将单段 Class 转换为 Trait。");
        const lines=await ctx.store.get(ref);
        const info=rustPart(rustSymbols(lines,ref),ref,"trait")?.info;
        if(!info)throw Error("请选择唯一且完整的 Trait 声明。");
        if(this.live)ctx.archiveOnly(undefined,{ref,title:info.header,kind:"trait"},node=>{
          if(!this.live)return;
          if(node.entry.kind!=="trait"||node.entry.ref.url!==ref.url){this.status.textContent="已归档，请重新核对声明。";return;}
          void choose(node,"定义");
        });
      }));
      search(tools,"父 Trait 定义",traits,n=>void choose(n,"父项"));
      search(tools,"关联已有 Impl",nodes.filter(n=>n.entry.kind==="impl"&&n.entry.rustInfo?.bounds.length),n=>void choose(n,"实现"));
      draw();
    };
    const save=async()=>{
      const data:TraitData={title:title.value.trim(),note:note.value.trim(),detail:detail.value,status:state.value as AnalysisStatus||undefined,links};
      const raw=traitText(id,data);
      const fresh=await hierarchy(ctx.app,ctx.index,true);
      for(const item of links){
        const n=targets.get(item);
        if(!n){if(!record?.links.includes(item))throw Error("目标已失效。");continue;}
        if(latest(fresh,n)!==fresh.catalog.lookup(item.link,path))throw Error("块引用已变化。");
      }
      if(this.anchor)latest(fresh,this.anchor);
      const text=async()=>view?view.state.doc.toString():(await ctx.archives.classTree(path)).text;
      let before=await text();
      if(view&&(filePath(view)!==path||!view.dom.isConnected||view.state.readOnly))throw Error("原编辑器不可写。");
      if(recognition){
        const current=traitRecords(path,before).find(r=>r.id===id);
        if(current?.duplicate||current?.raw!==record?.raw)throw Error("记录已变化，请重新核对。");
        await writeLinks(ctx,recognition.target,recognition.review,()=>this.live);
        const n=(await hierarchy(ctx.app,ctx.index)).catalog.current(recognition.target);
        targets.set(definition()!,n);
        recognition=undefined;
        before=await text();
      }
      const prior=traitRecords(path,before).find(r=>r.id===id);
      if(prior?.duplicate||record?.duplicate||prior?.raw!==record?.raw)throw Error("记录已变化或块 ID 重复。");
      const change=prior?{from:prior.from,to:prior.to,insert:raw}:{from:before.length,to:before.length,insert:"\n\n"+raw};
      const next=traitRecords(path,applyText(before,[change])).find(r=>r.id===id);
      if(!next||next.duplicate||next.raw!==raw)throw Error("无法安全写入，请先核对笔记末尾的 Markdown 格式。");
      if(!this.live)return;
      if(view){
        if(filePath(view)!==path||!view.dom.isConnected||view.state.readOnly)throw Error("原编辑器不可写。");
        view.dispatch({changes:change,effects:EditorView.scrollIntoView(next.from),annotations:isolateHistory.of("full")});
      }else await ctx.archives.saveRust(path,before,[change],async()=>{if(!this.live)throw Error("已取消");});
      ctx.index.invalidate(path);ctx.library.changed();
      this.close();
      const def=definition(),target=def&&targets.get(def);
      if(target)new ReconcileModal(ctx,next,target).open();
    };
    action(footer,record?"保存":"保存空节点",()=>this.run(save),"mod-cta co-trait-save");
    action(footer,"取消",()=>this.close());
    void this.run(setup);
  }
}

// Each confirmed association is written on the actual source. A cancelled or
// stale step leaves the original block and all pending choices recoverable.
class ReconcileModal extends ReviewModal{
  constructor(ctx:RustHost,private record:TraitRecord,private target:Node){super(ctx);}
  onOpen(){
    this.init("核对 Trait 关联");
    void this.run(()=>this.draw());
  }
  private async draw(){
    const {ctx,record,target}=this;
    const graph=await hierarchy(ctx.app,ctx.index),def=latest(graph,target);
    while(this.status.nextSibling)this.status.nextSibling.remove();
    const root=this.contentEl;
    this.status.textContent="已保留原笔记 · "+describe(def);
    const info=def.entry.rustInfo;
    if(info){
      const pending=graph.matches(def.entry.ref,info,def).filter(m=>m.state==="已识别，待保存");
      if(pending.length)action(root,"保存已识别的父 Trait · "+pending.map(m=>m.bound.text).join("、"),()=>
        new HierarchyModal(ctx,def,undefined,()=>this.refresh()).open());
    }
    for(const l of record.links){
      if(l.role==="定义")continue;
      const n=graph.catalog.lookup(l.link,record.path);
      if(!n||n.entry.ref.url!==l.url||!sameRevision(def.entry.ref,n.entry.ref)){
        root.createDiv({text:"待核对 · 来源或版本不匹配 · "+l.link});continue;
      }
      const [from,to]=l.role==="父项"?[def,n]:[n,def];
      const linked=(l.role==="实现"?graph.declarations:graph.parents).get(from)?.includes(to);
      const row=root.createDiv("co-rust-pick");
      row.createSpan({text:(linked?"已关联":"待核对 · 将写入 "+from.path)+" · "+describe(n)});
      if(!linked)action(row,"核对并关联",()=>new HierarchyModal(ctx,from,to,()=>this.refresh()).open());
    }
    action(root,"完成",()=>this.close());
  }
  private refresh(){
    void this.run(async()=>{
      const graph=await hierarchy(this.ctx.app,this.ctx.index);
      this.target=graph.catalog.current(this.target);
      await this.draw();
    });
  }
}
