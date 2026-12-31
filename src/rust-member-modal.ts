import type {EditorView} from "@codemirror/view";
import {HierarchyModal} from "./trait-modal";
import {Notice} from "obsidian";
import type Plugin from "./main";
import {CodeOutlineModal} from "./modal-base";
import {filePath} from "./definitions";
import {parseRange} from "./declaration-picker";
import {parseRef,type Ref} from "./source";
import {fileRange,label} from "./ranges";
import {ReferenceCatalog,nodeKey} from "./reference-catalog";
import {editRelation,rustKinds,type Relation,type RustKind} from "./relations";
import {rustClassPlan} from "./definition-search";
import {rustClasses} from "./rust-class";
import {sameIndexedTarget,type IndexedNode as Node} from "./vault-index";
import {assessRust,checkedLinks,describe,role,rustEdges,rustInspect,rustNode,rustType,type MemberPick,type RustPin} from "./rust-members";

type Host=Pick<Plugin,"app"|"archives"|"store"|"index"|"tree"|"writes"|"library"|"openIndexed"|"archiveOnly">;
const message=(error:unknown)=>error instanceof Error?error.message:String(error);

export class RustMembersModal extends CodeOutlineModal{
  private live=false;
  private busy=false;
  private status!:HTMLElement;
  private inspect=rustInspect(this.ctx.store);
  private prior?:Relation;
  constructor(private ctx:Host,private view:EditorView,private source:Node,private initial?:Ref){super(ctx.app);}
  onClose(){this.live=false;this.contentEl.empty();}
  onOpen(){
    if(this.source.entry.kind==="trait"||this.source.entry.kind==="impl"){
      this.close();new HierarchyModal(this.ctx,this.source).open();return;
    }
    this.live=true;
    this.contentEl.addClass("co-modal","co-rust-members");
    this.contentEl.createEl("h2",{text:"Rust 成员与归属 · "+this.source.entry.title});
    this.contentEl.createDiv({cls:"co-parent-help",text:describe(this.source)});
    this.status=this.contentEl.createDiv({cls:"co-rust-status",attr:{role:"status"}});
    void this.run(()=>this.draw());
  }
  private async run(fn:()=>Promise<void>){
    if(this.busy||!this.live)return;
    this.busy=true;
    this.contentEl.inert=true;
    try{await fn();}catch(err){if(this.live)this.status.textContent=message(err);}
    finally{this.busy=false;this.contentEl.inert=false;}
  }
  private button(el:HTMLElement,text:string,action:()=>Promise<void>,cls=""){
    const b=el.createEl("button",{type:"button",text,cls});
    b.onclick=()=>this.run(action);
    return b;
  }
  private async snapshot(target?:string){
    const {nodes,failed,conflicts}=await this.ctx.index.refreshForLink(this.view,target);
    const catalog=new ReferenceCatalog(this.ctx.app,nodes,failed,conflicts);
    const source=catalog.current(this.source);
    if(!this.live||!this.view.dom.isConnected||filePath(this.view)!==source.path||
        !sameIndexedTarget(source,this.source)||source.entry.detail!==this.source.entry.detail||
        source.entry.title!==this.source.entry.title)throw Error("来源已变化，请重新打开。");
    return {nodes,catalog,source};
  }
  private write(detail:string){
    const {ctx,view,source}=this,tree=ctx.tree(view),n=tree.byId.get(source.entry.id);
    if(!this.live||filePath(view)!==source.path||!n||n.entry.detail!==source.entry.detail||
        n.entry.ref.url!==source.entry.ref.url||n.entry.kind!==source.entry.kind)throw Error("来源已变化，未保存。");
    const parentId=n.parent?.entry.id??"";
    if(ctx.writes.commit(view,tree,()=>tree.edit(n,{...n.entry,detail,parentId}),n.entry.id,parentId,undefined,true)){
      this.close();ctx.index.clear();ctx.library.changed();new Notice("已更新 Rust 归属链接，原定义保留在原位置。");
    }
  }
  private async save(picks:MemberPick[]){
    if(!picks.length)throw Error("请勾选要关联的节点。");
    const inspect=rustInspect(this.ctx.store),base=await inspect(this.source.entry);
    for(const pick of picks){
      const check=assessRust(this.source.entry,pick.node.entry,base,await inspect(pick.node.entry),pick.check.kind);
      if(check.state!==pick.check.state||check.reason!==pick.check.reason)throw Error("归属证据已变化，请重新检查。");
    }
    for(const path of new Set(picks.map(p=>p.node.path)))this.ctx.index.invalidate(path);
    const {source,nodes,catalog}=await this.snapshot(picks.length===1?picks[0].node.path:undefined);
    const current=picks.map(p=>{
      const node=catalog.current(p.node);
      if(!sameIndexedTarget(p.node,node)||node.entry.title!==p.node.entry.title)throw Error("目标已变化，请重新选择。");
      return {...p,node};
    });
    this.write(checkedLinks(source,current,nodes,catalog,n=>this.ctx.index.target(n,source.path)));
  }
  private async draw(recheck=false){
    const {source,nodes,catalog}=await this.snapshot(),e=source.entry,root=this.contentEl;
    if(recheck){
      while(this.status.nextSibling)this.status.nextSibling.remove();
      this.inspect=rustInspect(this.ctx.store);
    }
    const reverse=e.kind==="function";
    const edges=rustEdges(nodes,catalog);
    const own=edges.filter(r=>r.source===source);
    const linked=new Set(edges.flatMap(r=>!r.target||r.error?[]:r.source===source?[nodeKey(r.target)]:
      r.target===source&&[r.source.entry.kind,e.kind].includes("function")?[nodeKey(r.source)]:[]));
    const allowed=(n:Node)=>n!==source&&!n.shared&&!n.duplicateId&&!n.entry.unsafeMetadata&&rustNode(n.entry)&&n.entry.kind!=="trait"&&n.entry.kind!=="impl"&&
      (!reverse||rustType(n.entry))&&n.entry.ref.sha===e.ref.sha&&n.entry.ref.repo.toLowerCase()===e.ref.repo.toLowerCase();
    const candidates=nodes.filter(allowed);
    const tools=root.createDiv("co-rust-tools");
    const query=tools.createEl("input",{type:"text",cls:"co-rust-query",attr:{"aria-label":"查找 Rust 节点",
      placeholder:"标题、文件名、块引用、L20–36 或永久链接"}});
    const kind=tools.createEl("select",{attr:{"aria-label":"关系类型"}});
    kind.createEl("option",{text:"自动识别关系"}).value="";
    for(const k of rustKinds)if(k!=="Rust所属类型"&&k!=="Rust父Trait"&&k!=="Rust实现所属类型")kind.createEl("option",{text:k}).value=k;
    kind.hidden=reverse;
    const selected=()=>kind.value as RustKind||undefined;
    const list=root.createDiv("co-rust-candidates"),review=root.createDiv("co-rust-review");
    const show=(text:string)=>{this.status.textContent=text;};
    const reset=()=>{review.empty();this.prior=undefined;show(reverse?"选择方法所属的类型或实现。":"查找并选择已有节点，或输入行号、永久链接后点「检查范围」。");};
    const pick=async(node:Node)=>{
      review.empty();
      const check=assessRust(e,node.entry,await this.inspect(e),await this.inspect(node.entry),selected());
      if(!this.live)return;
      const prior=this.prior;
      const already=linked.has(nodeKey(node))&&!prior;
      const tag=already?"已有关联":check.state==="verified"?"源码确认":check.state==="manual"?"需要人工确认":"归属冲突";
      show(tag+" · "+check.kind+" · "+check.reason);
      review.createDiv({text:(prior?"替换原链接 "+prior.link+" → ":"")+describe(node)});
      this.button(review,"查看原节点",async()=>{await this.ctx.openIndexed(node,this.view);this.close();});
      if(already||check.state==="conflict")return;
      const reason=check.state==="manual"?review.createEl("input",{type:"text",cls:"co-rust-reason",attr:{placeholder:"人工确认依据（必填）"}}):undefined;
      this.button(review,prior?"保存修复":reason?"人工确认并关联":"保存归属链接",
        ()=>this.save([{node,check,prior,reason:reason?.value}]),"co-rust-save mod-cta");
    };
    const search=()=>{
      list.empty();
      const term=query.value.trim().toLowerCase(),ref=parseRef(query.value.trim());
      const matches=candidates.filter(n=>ref?n.entry.ref.url===ref.url:
        term.startsWith("[[")?catalog.lookup(query.value.trim().slice(2,-2).split("|")[0],source.path)===n:
        describe(n).toLowerCase().includes(term));
      for(const n of matches.slice(0,50))this.button(list,(linked.has(nodeKey(n))?"已关联 · ":"")+describe(n),()=>pick(n));
      if(matches.length>50)list.createDiv({text:"显示前 50 项，请输入更多关键词。"});
    };
    query.oninput=kind.onchange=()=>{review.empty();search();};
    const range=async(ref:Ref)=>{
      review.empty();
      const matches=candidates.filter(n=>n.entry.ref.url===ref.url);
      if(matches.length===1)return pick(matches[0]);
      if(matches.length>1){
        show("存在多个同范围节点，请按类型、限定名和块 ID 选择。");
        for(const n of matches)this.button(review,describe(n),()=>pick(n));
        return;
      }
      if(ref.url===e.ref.url)throw Error("不能关联自身。");
      if(!/\.rs$/i.test(ref.path)||ref.repo.toLowerCase()!==e.ref.repo.toLowerCase()||ref.sha!==e.ref.sha)
        throw Error("请选择同仓库、同提交的 Rust 源码。");
      const existing=nodes.find(n=>n.entry.ref.url===ref.url&&!rustNode(n.entry)&&(!n.entry.kind||n.entry.kind==="block"));
      if(existing){
        show("该范围已有普通节点，请先右键「识别并转换 Rust 节点」。");
        this.button(review,describe(existing),async()=>{await this.ctx.openIndexed(existing,this.view);this.close();});
        return;
      }
      const pin:RustPin={ref,title:"",kind:selected()==="Rust成员方法"?"function":undefined};
      const hit=await this.inspect(pin);
      if(!this.live)return;
      if(hit.issue){
        if(hit.complete)this.button(review,"核对完整范围 "+label(hit.complete),()=>range(hit.complete!));
        throw Error(hit.issue);
      }
      const actual=hit.fn?"Rust成员方法":hit.part?role(hit.part):selected();
      if(!actual&&!reverse)throw Error("无法识别，请选择具体关系类型后重新检查。");
      pin.kind=actual==="Rust成员方法"?"function":"class";
      pin.title=hit.fn?.title??(pin.kind==="class"?hit.owner:"")??"";
      const check=assessRust(e,pin,await this.inspect(e),hit,selected());
      if(check.state==="conflict")throw Error(check.reason);
      show((check.state==="manual"?"待人工确认":"源码确认")+" · "+check.kind+" · "+check.reason);
      review.createDiv({text:ref.path+" "+label(ref)+" · 先保存归档，再核对并保存链接。取消关联会保留归档。"+
        (pin.kind==="class"&&!hit.part?" 无法自动拆分时请取消勾选，填写标题后保存。":"")});
      this.button(review,"预览归档并继续",async()=>{
        this.ctx.archiveOnly(undefined,{ref,kind:pin.kind,title:pin.title},node=>{
          if(!this.live)return;
          this.ctx.index.clear();
          void this.run(async()=>{
            const fresh=await this.snapshot(),current=fresh.catalog.current(node);
            if(!rustNode(current.entry)||current.entry.ref.url!==ref.url)throw Error("已归档，目标类型或范围已更改，请重新选择。");
            await pick(current);
          });
        });
      },"co-rust-create");
    };
    const checkRange=async()=>range(parseRef(query.value.trim())??parseRange(e.ref,query.value.trim()));
    this.button(tools,"检查范围",checkRange,"co-rust-range");
    query.onkeydown=ev=>{if(ev.key==="Enter"&&!ev.isComposing)void this.run(checkRange);};
    const existing=root.createDiv("co-rust-existing");
    const audit=async()=>{
      existing.empty();
      const base=recheck?await this.inspect(e):undefined;
      for(const {source:from,record:r,target,error} of edges){
        if(from!==source&&target!==source)continue;
        const other=from===source?target:from;
        const row=existing.createDiv();
        const check=recheck&&!error&&target?assessRust(from.entry,target.entry,await this.inspect(from.entry),await this.inspect(target.entry),r.kind as RustKind):undefined;
        const state=error?"链接失效 · "+error:check?.state==="conflict"?"归属冲突 · "+check.reason:
          check?.state==="manual"?"待核对 · "+check.reason:check?"源码确认":"已保存";
        row.createDiv({text:(from===source?"→ ":"← ")+r.kind+" · "+(other?describe(other):r.link)});
        row.createDiv({cls:"co-parent-help",text:state+" · "+r.condition});
        if(other)this.button(row,"查看",async()=>{await this.ctx.openIndexed(other,this.view);this.close();});
        if(from!==source)continue;
        this.button(row,"修复",async()=>{reset();this.prior=r;show("请选择新目标，替换 "+r.link);});
        this.button(row,"解除",async()=>{const fresh=await this.snapshot();this.write(editRelation(fresh.source,r));},"co-rust-remove");
      }
      if(base)for(const n of candidates.filter(n=>catalog.ancestors(n)[0]===source)){
        const check=assessRust(e,n.entry,base,await this.inspect(n.entry));
        if(check.state!=="verified")existing.createDiv({text:"直属成员 · "+describe(n)+" · "+check.reason});
      }
      if(!existing.childElementCount)existing.createDiv({text:"暂无显式关联或异常直属成员。"});
    };
    const controls=root.createDiv("co-rust-tools");
    this.button(controls,"检查成员归属",async()=>{
      this.ctx.index.clear();show("正在核对归属…");await this.draw(true);
    },"co-rust-audit");
    this.button(controls,"取消选择",async()=>reset());
    if(!reverse){
      this.button(controls,"批量建议",async()=>{
        reset();
        const inspect=this.inspect,base=await inspect(e),picks=new Map<HTMLInputElement,MemberPick>();
        const files=new Map<string,Node[]>();
        for(const node of candidates){
          if(linked.has(nodeKey(node))||catalog.ancestors(node).some(n=>n===source||rustType(n.entry)))continue;
          const path=node.entry.ref.path,items=files.get(path)??[];
          items.push(node);files.set(path,items);
        }
        const queue=[...files.values()].sort((a,b)=>Number(b[0].entry.ref.path===e.ref.path)-Number(a[0].entry.ref.path===e.ref.path));
        const rows=review.createDiv();
        const next=this.button(review,"继续核对",async()=>more());
        const save=this.button(review,"批量保存链接",()=>this.save([...picks].filter(([b])=>b.checked).map(([,p])=>p)),"co-rust-batch-save");
        const more=async()=>{
          for(const node of queue.splice(0,24).flat()){
            if(!this.live)return;
            const check=assessRust(e,node.entry,base,await inspect(node.entry));
            if(check.state!=="verified")continue;
            const row=rows.createEl("label");
            const box=row.createEl("input",{type:"checkbox"});
            row.createSpan({text:check.kind+" · "+describe(node)});
            picks.set(box,{node,check});
          }
          next.hidden=!queue.length;save.hidden=!picks.size;
          show("已核对 "+(files.size-queue.length)+"/"+files.size+" 个文件，找到 "+picks.size+" 个可关联的归档。仅保存勾选项。");
        };
        await more();
      },"co-rust-batch");
      this.button(controls,"同文件缺失成员",async()=>{
        reset();
        const base=await this.inspect(e),lines=await this.ctx.store.get(e.ref);
        const group=rustClasses(lines,fileRange(e.ref,1,lines.length)).find(g=>g.name===base.owner);
        if(!group)throw Error("无法定位所属类型，请输入行号手动核对。");
        for(const p of group.parts){
          if(!nodes.some(n=>n.entry.ref.url===p.ref.url))this.button(review,p.label+" "+label(p.ref),()=>range(p.ref));
          for(const m of p.members)if(m.kind==="function"&&!nodes.some(n=>n.entry.ref.url===m.ref.url&&n.entry.kind==="function"&&
            (!m.method||n.entry.rustMethod===m.method.qualified)))
            this.button(review,m.title+" "+label(m.ref),()=>range(m.method?p.ref:m.ref));
        }
        show(review.childElementCount?"选择缺失的实现或方法进行核对。":"同文件中可识别的实现和方法均已记录。");
      },"co-rust-missing");
      let plan:Awaited<ReturnType<typeof rustClassPlan>>|undefined;
      const more=this.button(controls,"查找其他文件的实现",async()=>{
        reset();
        const owner=(await this.inspect(e)).owner;
        if(!owner)throw Error("无法确认类型，请粘贴实现的永久链接。");
        plan??=await rustClassPlan(this.ctx.store,e.ref,owner);
        await plan.more(()=>this.live,()=>show(plan!.source+" · 已检查 "+plan!.done+"/"+plan!.total+" 个文件"));
        for(const h of plan.results)this.button(review,h.label+" · "+h.ref.path+" "+label(h.ref),()=>range(h.ref));
        more.textContent=plan.done<plan.total?"继续查找":"查看跨文件实现";
        show(plan.source+" · 找到 "+plan.results.length+" 段 · "+plan.failed+" 个路径读取失败。"+plan.warning);
      },"co-rust-other");
    }
    reset();search();
    if(recheck||own.length||edges.some(r=>r.target===source))await audit();
    if(recheck)show("已检查保存的链接和直属成员。");
    else if(this.initial)await range(this.initial);
  }
}
