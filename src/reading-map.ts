import {CodeOutlineModal} from "./modal-base";
import {caller,callEdges,drawTree,TreeState,verifyBranch} from "./call-tree";
export {callEdges} from "./call-tree";
import {ProofModal} from "./proof";
import type {SourceStore} from "./source";
import {App,Notice} from "obsidian";
import type {EditorView} from "@codemirror/view";
import {filePath} from "./definitions";
import {rowsFor} from "./outline";
import {blockIdLines,parseScanned,scanNote,type Entry} from "./formats";
import {label} from "./ranges";
import {ReferenceCatalog} from "./reference-catalog";
import {searchNodes,type IndexedNode,type VaultIndex} from "./vault-index";
import {sameRevision} from "./field-access";

export class ReadingMap extends CodeOutlineModal {
  private live=false;
  private busy=false;
  constructor(private host:App,private view:EditorView,private index:VaultIndex,
    private current:Entry|undefined,private pick:(node:IndexedNode,line?:number,state?:TreeState)=>Promise<void>,private store:SourceStore,private resume?:TreeState){super(host);}
  private dispose?:()=>void;
  onClose(){this.dispose?.();this.live=false;this.contentEl.empty();}
  onOpen(){
    this.live=true;
    const root=this.contentEl,path=filePath(this.view),text=this.view.state.doc.toString();
    const scan=scanNote(text),entries=parseScanned(scan),rows=rowsFor(entries);
    const headings=new Map(scan.markers.map(m=>[m.first,m.heading?.title]));
    const counts=blockIdLines(text);
    const nodes=entries.map(entry=>({entry,path,duplicateId:(counts.get(entry.id)?.length??0)>1}));
    root.addClass("co-modal","co-reading-map");
    root.createEl("h2",{text:"分析目录 · "+path});
    const tabs=root.createDiv("co-map-tabs");
    const directory=tabs.createEl("button",{text:"本篇目录",type:"button"});
    const tree=tabs.createEl("button",{text:"调用树",cls:"co-tree-tab"});
    const calls=tabs.createEl("button",{text:"调用关系",type:"button"});
    const search=root.createEl("input",{type:"search",attr:{placeholder:"搜索节点、路径和注释","aria-label":"筛选分析目录"}});
    const status=root.createDiv({cls:"co-parent-help",attr:{"aria-live":"polite"}});
    const result=root.createDiv("co-map-body");
    const choose=async(n:IndexedNode,line?:number,state?:TreeState)=>{
      if(this.busy||!this.live)return;
      this.busy=true;
      try{await this.pick(n,line,state);if(this.live)this.close();}
      catch(e){if(this.live)new Notice(String(e));}
      finally{this.busy=false;}
    };
    let generation=0;
    const toggle=(graph:boolean)=>{
      generation++;this.dispose?.();
      tree.setAttribute("aria-pressed","false");
      directory.setAttribute("aria-pressed",String(!graph));
      calls.setAttribute("aria-pressed",String(graph));
      search.hidden=graph;result.empty();
    };
    const render=()=>{
      toggle(false);
      const matches=new Set(searchNodes(nodes,search.value));
      status.textContent=matches.size+" / "+nodes.length+" 个节点";
      let heading="",lastBlock="";
      for(const [i,row] of rows.entries()){
        if(row.first)heading=headings.get(row.entry.from)||row.entry.title;
        const n=nodes[i];
        if(!matches.has(n))continue;
        if(lastBlock!==row.block){
          result.createEl("h3",{text:heading});lastBlock=row.block;
        }
        const b=result.createEl("button",{type:"button",cls:"co-map-item"});
        b.style.setProperty("--depth",String(Math.min(8,row.depth)));
        b.createSpan({text:row.ordinal+"  "+row.entry.title});
        b.createSpan({text:n.duplicateId?"块 ID 重复":row.entry.ref.path+" "+label(row.entry.ref)});
        b.disabled=n.duplicateId;b.onclick=()=>void choose(n);
        if(row.entry.id===this.current?.id)b.setAttribute("aria-current","location");
      }
    };
    search.oninput=render;
    search.onkeydown=e=>{
      if(e.key==="Enter"&&!e.isComposing){
        e.preventDefault();result.querySelector<HTMLButtonElement>(".co-map-item:enabled")?.click();
      }
    };
    directory.onclick=()=>{render();search.focus();};
    const state=this.resume??new TreeState();
    tree.onclick=async()=>{
      toggle(true);const token=generation;
      tree.setAttribute("aria-pressed","true");calls.setAttribute("aria-pressed","false");
      status.textContent="正在核对调用树…";
      try{
        const snap=await this.index.refresh(this.view);
        if(!this.live||generation!==token)return;
        const catalog=new ReferenceCatalog(this.host,snap.nodes,snap.failed,snap.conflicts);
        if(!state.center&&this.current){
          try{
            const selected=catalog.current({path,entry:this.current});
            state.center=selected.entry.kind==="function"?selected:caller(catalog,selected);
          }catch(e){new Notice(String(e));}
        }
        this.dispose=drawTree(result,status,state,catalog,snap,()=>tree.click(),async(branch,n,l,proof)=>{
          try{
            const fresh=await this.index.refresh(this.view);
            if(!this.live||generation!==token)return;
            verifyBranch(new ReferenceCatalog(this.host,fresh.nodes,fresh.failed,fresh.conflicts),branch);
            if(proof)new ProofModal(this.host,this.store,proof,"赋值依据 · "+proof.path).open();
            else await choose(n,l,state);
          }catch(e){status.textContent=String(e)+" 请刷新并重新选根。";}
        });
      }catch(e){status.textContent=String(e);}
    };
    calls.onclick=async()=>{
      toggle(true);const token=generation;
      status.textContent="正在核对调用关系…";
      try{
        const snap=await this.index.refresh(this.view);
        if(!this.live||generation!==token)return;
        if(!this.current)throw Error("请先打开包含源码节点的笔记。");
        const catalog=new ReferenceCatalog(this.host,snap.nodes,snap.failed,snap.conflicts);
        const selected=catalog.current({path,entry:this.current});
        const {incoming,outgoing,candidates}=callEdges(catalog,snap);
        const history:IndexedNode[]=[];
        const draw=(center:IndexedNode)=>{
          result.empty();
          status.textContent=(snap.failed.length?snap.failed.length+" 篇读取失败 · ":"")+"点击两侧节点展开调用路径，点击行号核对来源。待确认项单独列出。";
          if(history.length)result.createDiv({cls:"co-parent-help",text:[...history,center].map(n=>n.entry.title).join(" › ")});
          if(history.length)result.createEl("button",{type:"button",text:"← 返回上一级"}).onclick=()=>draw(history.pop()!);
          const graph=result.createDiv("co-map-graph");
          const card=(box:HTMLElement,n:IndexedNode,action:()=>void)=>{
            const b=box.createEl("button",{cls:"co-map-node",type:"button"});
            b.createEl("strong",{text:n.entry.title});
            b.createSpan({text:n.path+" · "+label(n.entry.ref)});
            b.title=n.entry.ref.url;b.onclick=action;
            return b;
          };
          const side=(left:boolean)=>{
            const edges=(left?incoming:outgoing).get(center)??[];
            const col=graph.createDiv(left?"co-map-in":"co-map-out");
            col.createEl("h3",{text:(left?"调用者":"调用目标")+" · "+edges.length});
            if(edges.length)graph.addClass(left?"co-has-in":"co-has-out");
            else col.createDiv({cls:"co-parent-help",text:"暂无已关联调用"});
            for(const {from,site,to,record} of edges){
              const n=left?from:to;
              const item=col.createDiv("co-map-edge");
              const b=card(item,n,()=>{if(n!==center){history.push(center);draw(n);}});
              if(n===center||history.includes(n)){b.disabled=true;b.createSpan({text:n===center?"递归调用":"循环路径，已停止"});}
              if(record)b.createSpan({text:record.kind+" · "+record.condition});
              const version=sameRevision(site.entry.ref,to.entry.ref)?"":" · 跨版本";
              const link=item.createEl("button",{type:"button",text:(record?"实现 L"+record.line:"调用 "+label(site.entry.ref))+version,cls:"co-map-site"});
              link.title=site.path+" · "+site.entry.ref.path;
              link.onclick=()=>void choose(site,record?.line);
            }
          };
          side(true);
          const focus=graph.createDiv("co-map-center");
          focus.createEl("h3",{text:"当前节点"});
          card(focus,center,()=>void choose(center)).createSpan({text:"打开阅读"});
          side(false);
          for(const {from,to,site,record} of candidates){
            if(center!==from&&center!==to)continue;
            const version=sameRevision(site.entry.ref,to.entry.ref)?"":" · 跨版本";
            result.createEl("button",{cls:"co-map-site",text:"待确认 · "+(center===from?to:from).entry.title+" · "+record!.condition+" · L"+record!.line+version}).onclick=()=>void choose(site,record!.line);
          }
          result.scrollTop=0;
        };
        draw(selected.entry.kind==="function"?selected:catalog.owner(selected)??selected);
      }catch(e){if(this.live&&generation===token)status.textContent=String(e);}
    };
    if(this.resume){tree.click();return;}
    render();search.focus();
    result.querySelector('[aria-current]')?.scrollIntoView?.({block:"nearest"});
  }
}
