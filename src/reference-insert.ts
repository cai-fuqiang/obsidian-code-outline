import {App,Modal,Notice} from "obsidian";
import type {EditorView} from "@codemirror/view";
import {isolateHistory} from "@codemirror/commands";
import {filePath} from "./definitions";
import {literalLines,parseEntries} from "./formats";
import {IndexModal} from "./index-modal";
import {label} from "./ranges";
import {ReferenceCatalog} from "./reference-catalog";
import {cardText,parseReferences,referenceLink} from "./reference-format";
import type {IndexedNode,VaultIndex} from "./vault-index";

export async function copyCard(node:IndexedNode){
  try{await navigator.clipboard.writeText(cardText(node));new Notice("已复制节点卡片，请粘贴到空行。");}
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
    parseEntries(text).some(e=>e.from<=pos&&pos<=e.to)||parseReferences(text).some(r=>r.from<=pos&&pos<=r.to)){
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
    const from=card&&!line.text.trim()?line.from:pos,to=card&&!line.text.trim()?line.to:pos;
    let insert=referenceLink(current,target);
    if(card){
      const raw=cardText(current,target);
      insert=(from===line.from?"":"\n")+raw+"\n";
      if(!parseReferences(text.slice(0,from)+insert+text.slice(to)).some(r=>r.from===from+insert.indexOf("<!--")))
        throw Error("此处无法显示卡片，请选择正文空行。");
    }
    view.dispatch({changes:{from,to,insert},selection:{anchor:from+insert.length},annotations:isolateHistory.of("full"),scrollIntoView:true});
  }).open(),"",false,undefined,undefined,n=>catalog.owner(n)?.entry.title).open();
}
