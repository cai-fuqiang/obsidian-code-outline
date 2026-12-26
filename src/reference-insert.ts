import {OutlineTree} from "./tree";
import {App,MarkdownView,Modal,Notice} from "obsidian";
import type {EditorView} from "@codemirror/view";
import {isolateHistory} from "@codemirror/commands";
import {filePath} from "./definitions";
import {literalLines,parseEntries} from "./formats";
import {IndexModal} from "./index-modal";
import {label} from "./ranges";
import {ReferenceCatalog} from "./reference-catalog";
import {cardText,flowText,parseReferences,referenceLink} from "./reference-format";
import type {IndexedNode,VaultIndex} from "./vault-index";

export async function copyCard(node:IndexedNode){
  try{await navigator.clipboard.writeText(cardText(node));new Notice("已复制行内节点，粘贴到正文后可点击展开。");}
  catch(e){new Notice(e instanceof Error?e.message:"无法访问剪贴板");}
}

class InsertPreview extends Modal {
  private live=false;
  constructor(app:App,private node:IndexedNode,private insert:(card:boolean,live:()=>boolean)=>Promise<void>){
    super(app);this.shouldRestoreSelection=false;
  }
  onOpen(){
    this.live=true;
    const root=this.contentEl,{entry:e,path}=this.node;
    root.addClass("co-modal");
    root.createEl("h2",{text:e.title});
    if(e.note)root.createDiv({text:e.note});
    root.createDiv({cls:"co-parent-help",text:[path,e.ref.repo,e.ref.path,label(e.ref),e.ref.sha.slice(0,8)].join(" · ")});
    root.createDiv({cls:"co-parent-help",text:"节点卡片与正文同行，点击标题展开。"});
    const actions=root.createDiv("co-ref-actions");
    let busy=false;
    for(const card of [true,false]){
      const b=actions.createEl("button",{type:"button",cls:card?"mod-cta":"",text:card?"插入节点卡片":"普通链接"});
      b.onclick=async()=>{
        if(busy)return;
        busy=true;
        try{await this.insert(card,()=>this.live);if(this.live)this.close();}
        catch(e){if(this.live)new Notice(String(e));}
        finally{busy=false;}
      };
    }
    actions.createEl("button",{text:"取消"}).onclick=()=>this.close();
  }
  onClose(){this.live=false;this.contentEl.empty();}
}

export function insertReference(app:App,index:VaultIndex,view:EditorView,active:()=>EditorView|undefined){
  const {doc,selection}=view.state,pos=selection.main.head,path=filePath(view),line=doc.lineAt(pos);
  const text=doc.toString();
  if(!path||selection.ranges.length!==1||!selection.main.empty||literalLines(text).has(line.number-1)||
    parseEntries(text).some(e=>e.from<=pos&&pos<=e.to)||parseReferences(text).some(r=>
      r.kind==="inline"?r.from<pos&&pos<r.to:r.from<=pos&&pos<=r.to)){
    new Notice("请将单个光标放在笔记正文中。");return;
  }
  let catalog:ReferenceCatalog;
  new IndexModal(app,"插入源码引用",async()=>{
    const snapshot=await index.refresh(view);
    catalog=new ReferenceCatalog(app,snapshot.nodes);
    return snapshot;
  },node=>new InsertPreview(app,node,async(card,live)=>{
    const current=new ReferenceCatalog(app,(await index.refresh(view)).nodes).current(node);
    if(!live())return;
    if(active()!==view||!view.dom.isConnected||view.state.readOnly||filePath(view)!==path||
      !view.state.doc.eq(doc)||!view.state.selection.eq(selection))throw Error("笔记或光标已变化，请重新插入。");
    const target=index.target(current,path);
    if(!target)throw Error("无法确认引用位置。");
    const insert=card?cardText(current,target):referenceLink(current,target);
    if(card&&!parseReferences(text.slice(0,pos)+insert+text.slice(pos)).some(r=>r.kind==="inline"&&r.from===pos))
      throw Error("此处无法显示行内引用，请选择普通正文位置。");
    view.dispatch({changes:{from:pos,insert},selection:{anchor:pos+insert.length},annotations:isolateHistory.of("full"),scrollIntoView:true});
  }).open(),"",false,undefined,undefined,n=>catalog.owner(n)?.entry.title).open();
}

export type BasketTarget={
  view?:EditorView;
  hint:string;
  insert?:(index:VaultIndex,steps:{node:IndexedNode;depth:number}[])=>void;
};

// Capture the destination before opening the modal. Never fall back to a
// different editor or to the original source behind the reader.
export function basketTarget(app:App,inReader:boolean):BasketTarget {
  if(inReader)return {hint:"请回到总结笔记，在正文空行运行「打开摘录篮」后插入。"};
  const active=()=>{
    const md=app.workspace.getActiveViewOfType(MarkdownView);
    return md?.getMode()==="source"?(md.editor as unknown as {cm?:EditorView}).cm:undefined;
  };
  const view=active();
  if(!view||view.state.readOnly||!filePath(view))return {hint:"插入需要可编辑的 Markdown 笔记。"};
  const {doc,selection}=view.state,path=filePath(view),line=doc.lineAt(selection.main.head);
  const text=doc.toString(),refs=parseReferences(text),before=new OutlineTree(text);
  if(selection.ranges.length!==1||!selection.main.empty||line.text.trim()||
    literalLines(text).has(line.number-1)||before.blocked(line.from)||
    before.nodes.some(({entry:e})=>e.from<=line.from&&line.from<=e.to)||
    refs.some(r=>r.from<=line.from&&line.from<=r.to)){
    return {view,hint:"请将单个光标放在正文空行，避开代码、属性、大纲和已有摘录。"};
  }
  return {view,hint:"插入到 "+path+" · 第 "+line.number+" 行",insert(index,steps){
    if(active()!==view||!view.dom.isConnected||view.state.readOnly||filePath(view)!==path||
      !view.state.doc.eq(doc)||!view.state.selection.eq(selection))throw Error("笔记或光标已变化，请重新打开摘录篮。");
    const links=steps.map(step=>{
      const target=index.target(step.node,path);
      if(!target)throw Error("无法确认引用位置 · "+step.node.path);
      return {...step,target};
    });
    const block=flowText(links);
    const insert=block+"\n";
    const next=text.slice(0,line.from)+insert+text.slice(line.to);
    const parsed=parseReferences(next);
    const added=parsed.find(r=>r.from===line.from&&r.kind==="flow");
    if(!added||added.to!==line.from+block.length||added.links.length!==links.length||
      added.links.some((l,i)=>l.link!==links[i].target||l.depth!==links[i].depth)||
      parsed.length!==refs.length+1||parsed.filter(r=>r!==added).some((r,i)=>
        next.slice(r.from,r.to)!==text.slice(refs[i].from,refs[i].to)))
      throw Error("此处会影响摘录结构，请换一个正文空行。");
    const after=new OutlineTree(next);
    before.verifyProtected(after);
    const shifted=(pos?:number)=>pos===undefined||pos<line.from?pos:pos+insert.length-line.length;
    if(before.markers.length!==after.markers.length||before.markers.some((m,i)=>{
      const nextMarker=after.markers[i];
      return shifted(m.from)!==nextMarker.from||shifted(m.heading?.from)!==nextMarker.heading?.from||
        shifted(m.first)!==nextMarker.first;
    }))throw Error("此处会影响大纲标题或格式标记，请换一个正文空行。");
    if(before.nodes.length!==after.nodes.length||before.nodes.some(({entry:e,parent},i)=>{
      const n=after.nodes[i];
      return parent?.entry.id!==n.parent?.entry.id||text.slice(e.from,e.to)!==next.slice(n.entry.from,n.entry.to);
    }))throw Error("此处会影响大纲，请换一个正文空行。");
    view.dispatch({changes:{from:line.from,to:line.to,insert},selection:{anchor:line.from+insert.length},
      annotations:isolateHistory.of("full"),scrollIntoView:true});
  }};
}
