import {CodeOutlineModal} from "./modal-base";
import {linkLocation} from "./flow-navigation";
import {scanLinks} from "./vault-links";
import {blockIdLines,duplicateMessage,parseEntries} from "./formats";
import {ReferenceCatalog} from "./reference-catalog";
import {App,Notice} from "obsidian";
import {EditorView} from "@codemirror/view";
import {isolateHistory} from "@codemirror/commands";
import {groupId} from "./archive";
import {filePath} from "./definitions";
import type {Entry} from "./formats";
import {IndexModal} from "./index-modal";
import {targetParts} from "./kinds";
import {label} from "./ranges";
import {allocateId,type ResolveLink} from "./transfer";
import type {TransferService} from "./transfer-service";
import {OutlineTree} from "./tree";
import {definitionNode,type IndexedNode,type VaultIndex} from "./vault-index";

export class GroupModal extends CodeOutlineModal {
  constructor(app:App,private view:EditorView,private tree:OutlineTree,private entry:Entry){super(app);}
  onOpen(){
    const {contentEl:root,tree,entry,view}=this;
    root.addClass("co-modal");
    root.createEl("h2",{text:"函数版本组 · "+entry.title});
    const select=root.createEl("select");
    select.createEl("option",{text:"独立版本组"}).value="";
    for(const n of tree.nodes) {
      const e=n.entry;
      if(n.parent||e.kind!=="function"||e.ref.sha===entry.ref.sha||e.ref.repo!==entry.ref.repo)continue;
      select.createEl("option",{text:e.title+" · "+e.ref.sha.slice(0,8)+" · "+label(e.ref)}).value=e.id;
    }
    root.createDiv({cls:"co-parent-help",text:"选择同篇笔记中的另一版本。仅修改分组，保留源码位置、块 ID 和引用。"});
    const save=root.createEl("button",{type:"button",cls:"mod-cta",text:"保存分组"});
    save.onclick=()=>{
      const other=tree.byId.get(select.value)?.entry;
      const group=other&&groupId(other)||allocateId(new Set(tree.byId.keys()));
      if(tree.nodes.some(n=>n.entry.id!==entry.id&&groupId(n.entry)===group&&n.entry.ref.sha===entry.ref.sha)){
        new Notice("该组已有同一提交的分析。");return;
      }
      if(view.state.readOnly||!view.dom.isConnected||view.state.doc.toString()!==tree.text){new Notice("笔记已变化");return;}
      const members=other?[entry,other]:[entry];
      try{
        const changes=members.map(e=>{
          tree.exportSubtree(e.id);
          const line=view.state.doc.lineAt(e.from);
          const head=line.text.replace(/ <!-- co-group [\w-]+ -->/g,"");
          return {from:line.from,to:line.to,insert:head.replace(/ (\^co-[\w-]+)\s*$/," <!-- co-group "+group+" --> $1")};
        });
        const next=new OutlineTree(view.state.changes(changes).apply(view.state.doc).toString());
        tree.verifyProtected(next);
        if(next.nodes.length!==tree.nodes.length||members.some(e=>groupId(next.byId.get(e.id)!.entry)!==group))throw Error("分组校验失败");
        view.dispatch({changes,selection:{anchor:next.byId.get(entry.id)!.entry.from},annotations:isolateHistory.of("full")});
        this.close();
      }catch(e){new Notice(String(e));}
    };
  }
  onClose(){this.contentEl.empty();}
}

export function linksIn(text:string,path:string,resolve:ResolveLink){
  return scanLinks(text,path,parseEntries(text)).map(l=>({
    ...l,path:l.file?resolve(l.file,path):path
  }));
}

export class LinkReader extends CodeOutlineModal {
  private live=false;
  constructor(private host:App,private service:TransferService,private index:VaultIndex,
    private openNode:(node:IndexedNode)=>Promise<void>,private source?:EditorView,private incoming?:IndexedNode){super(host);}
  onOpen(){
    this.live=true;
    const root=this.contentEl;
    root.addClass("co-modal","co-link-reader");
    root.createEl("h2",{text:this.incoming?"引用笔记 · "+this.incoming.entry.title:"本篇源码引用"});
    const body=root.createDiv({text:"正在读取笔记…"});
    void this.render(body).catch(e=>body.textContent=String(e));
  }
  private async render(body:HTMLElement) {
    const {source,service,incoming,host}=this;
    const path=source?filePath(source):"";
    if(incoming){
      const snapshot=await this.index.refresh(source);
      if(!this.live)return;
      body.empty();
      if(snapshot.failed.length)body.createDiv({text:"检查不完整 · "+snapshot.failed.join("、")});
      for(const l of snapshot.links||[]){
        if(l.id===incoming.entry.id&&l.path===incoming.path)
          linkLocation(host,body,l).addEventListener("click",()=>this.close());
      }
      if(!body.childElementCount)body.textContent="尚无笔记引用该节点。";
      return;
    }
    const notes=await service.snapshot();
    if(!this.live)return;
    body.empty();
    if(!source||!notes.has(path))throw Error("原笔记已关闭。");
    const original=notes.get(path)!;
    const ids=new Map<string,ReturnType<typeof blockIdLines>>();
    const trees=new Map<string,OutlineTree>();
    const show=(parent:HTMLElement,file:string,id:string,seen:Set<string>)=>{
      const key=file+"#"+id;
      if(seen.has(key)){parent.createDiv({text:"循环引用 · "+key});return true;}
      if(!notes.has(file))return false;
      if(!ids.has(file))ids.set(file,blockIdLines(notes.get(file)!));
      const rows=ids.get(file)!.get(id);
      if(rows&&rows.length>1){parent.createDiv({text:duplicateMessage(file,id,rows)});return false;}
      if(!trees.has(file))trees.set(file,new OutlineTree(notes.get(file)!));
      const tree=trees.get(file)!,n=tree.byId.get(id);
      if(!n)return false;
      const e=n.entry,details=parent.createEl("details");
      details.createEl("summary",{text:e.title+"  "+e.note});
      details.createDiv({cls:"co-parent-help",text:file+" · "+e.ref.sha.slice(0,8)+" · "+label(e.ref)});
      const open=details.createEl("button",{text:"打开原分析"});
      open.onclick=()=>void this.openNode({path:file,entry:e}).then(()=>this.close(),e=>new Notice(String(e)));
      details.ontoggle=()=>{
        if(!details.open||details.dataset.ready)return;
        details.dataset.ready="1";
        if(e.detail)details.createDiv({cls:"co-link-detail",text:e.detail});
        for(const [line,note] of e.lineNotes)details.createDiv({text:"L"+line+" · "+note});
        const chain=new Set([...seen,key]);
        for(const child of tree.nodes.slice(n.index+1,n.index+n.count+1))
          if(child.parent===n)show(details,file,child.entry.id,chain);
        if(e.target){
          const target=targetParts(e.target);
          const dest=target?.file?service.resolve(target.file,file):file;
          if(!target||!dest||!show(details,dest,target.id,chain))details.createDiv({text:"调用目标失效，请在原分析中重新关联。"});
        }
      };
      return true;
    };
    const lines=original.split("\n");
    for(const l of linksIn(original,path,service.resolve)){
      const row=body.createDiv({cls:"co-link-item"});
      const context=lines[l.line-1];
      row.createDiv({cls:"co-parent-help",text:"L"+l.line+" · "+context.replace(/!?\[\[[^\]]+\]\]/g,"").trim()});
      if(l.step?.flow.conflict){row.createDiv({text:l.step.flow.conflict});continue;}
      if(l.path&&show(row,l.path,l.id,new Set()))continue;
      if(l.kind==="字段"){
        row.createDiv({text:"请在来源节点的「关联字段」中修复。"});continue;
      }
      const fix=row.createEl("button",{text:"修复失效引用 · "+l.link});
      fix.onclick=()=>repairLink(host,this.index,source,original,l,()=>this.close(),l.kind==="调用点");
    }
    if(!body.childElementCount)body.textContent="本篇暂无源码块引用。可在节点右键菜单复制引用。";
  }
  onClose(){this.live=false;this.contentEl.empty();}
}

export function repairLink(host:App,index:VaultIndex,source:EditorView,original:string,l:{from:number;to:number;alias:string},done:()=>void,definition=false){
  const path=filePath(source);
  new IndexModal(host,"选择新的引用目标",()=>index.refresh(source),async node=>{
    const snapshot=await index.refresh(source);
    const current=new ReferenceCatalog(host,snapshot.nodes,snapshot.failed).current(node);
    if(definition&&!definitionNode(current.entry))throw Error("目标已不再是函数定义，请重新选择。");
    if(!source.dom.isConnected||source.state.readOnly||source.state.doc.toString()!==original||filePath(source)!==path)
      throw Error("原文已变化，请重新打开。");
    const target=index.target(current,path);
    if(!target)throw Error("无法确认引用位置。");
    const insert="[["+target+l.alias+"]]";
    if(!snapshot.links?.some(r=>r.source===path&&r.from===l.from&&r.to===l.to&&r.alias===l.alias&&!r.step?.flow.conflict))
      throw Error("原引用位置已变化，请重新打开。");
    const next=new OutlineTree(original.slice(0,l.from)+insert+original.slice(l.to));
    new OutlineTree(original).verifyProtected(next);
    if(next.nodes.some(n=>n.entry.unsafeMetadata))throw Error("大纲格式不安全，请手动修复。");
    source.dispatch({changes:{from:l.from,to:l.to,insert},annotations:isolateHistory.of("full")});
    done();
  },"",definition).open();
}
