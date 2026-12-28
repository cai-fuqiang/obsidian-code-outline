import {CodeOutlineModal} from "./modal-base";
import {App,Notice} from "obsidian";
import {editorForFile} from "./definitions";
import type {LinkRecord} from "./vault-links";
import type {VaultIndex} from "./vault-index";
import {repairLink} from "./note-links";

export function linkLocation(app:App,root:HTMLElement,l:LinkRecord){
  const b=root.createEl("button",{type:"button",cls:"co-link-location",
    text:l.source+" · L"+l.line+" · "+l.kind+" · "+(l.node?.entry.title||l.link)});
  b.onclick=()=>{
    const file=app.vault.getFileByPath(l.source);
    if(!file){new Notice("笔记已移动，请重新检查。");return;}
    void app.workspace.getLeaf("tab").openFile(file,{active:true,eState:{line:l.line-1}}).catch(e=>new Notice(String(e)));
  };
  return b;
}

/** Each repair acts on one exact occurrence, never a global search/replace. */
export class BrokenLinksModal extends CodeOutlineModal {
  private token=0;
  constructor(private host:App,private index:VaultIndex,private refresh:()=>void,private file?:string){super(host);}
  onOpen(){
    this.contentEl.addClass("co-modal","co-broken-links");
    this.contentEl.createEl("h2",{text:"失效引用"});
    const body=this.contentEl.createDiv("co-index-results");
    this.contentEl.createEl("button",{text:"重新检查"}).onclick=()=>void this.load(body);
    void this.load(body);
  }
  private async load(body:HTMLElement){
    const token=++this.token;
    body.textContent="正在读取索引…";
    try{
      const snap=await this.index.refresh();
      if(this.token!==token)return;
      body.empty();
      if(snap.failed.length)body.createDiv({text:"检查不完整 · "+snap.failed.join("、")+" 读取失败"});
      const broken=snap.links?.filter(l=>l.error&&(!this.file||l.source===this.file))||[];
      body.createDiv({text:broken.length+" 处失效或待核对"});
      for(const l of broken){
        const row=body.createDiv("co-index-result-row");
        const go=linkLocation(this.host,row,l);
        go.addEventListener("click",()=>this.close());
        row.createSpan({text:l.error});
        if(l.error==="读取失败")continue;
        if(l.kind==="字段"){row.createSpan({text:"在来源节点的「关联字段」中修复"});continue;}
        row.createEl("button",{text:"修复"}).onclick=async()=>{
          try{
            const f=this.host.vault.getFileByPath(l.source);
            if(!f)throw Error("笔记已移动，请重新检查。");
            const view=await editorForFile(this.host,f);
            const original=view.state.doc.toString();
            if(token!==this.token)return;
            const latest=await this.index.refresh(view);
            if(token!==this.token)return;
            const match=latest.links?.find(n=>n.source===l.source&&n.from===l.from&&n.link===l.link&&
              n.alias===l.alias&&n.kind===l.kind&&n.error===l.error);
            if(!match||original!==view.state.doc.toString())throw Error("引用已变化，请重新检查。");
            repairLink(this.host,this.index,view,original,match,()=>{
              this.refresh();if(token===this.token)void this.load(body);
            },l.kind==="调用点");
          }catch(e){new Notice(String(e));}
        };
      }
    }catch(e){if(token===this.token)body.textContent=String(e);}
  }
  onClose(){this.token++;this.contentEl.empty();}
}
