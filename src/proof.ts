import {CodeOutlineModal} from "./modal-base";
import {App,Notice} from "obsidian";
import {renderPreview} from "./preview";
import type {SourceStore,Ref} from "./source";

export class ProofModal extends CodeOutlineModal {
  private dispose?:()=>void;
  constructor(app:App,private store:SourceStore,private ref:Ref,private heading:string,private note=""){super(app);}
  onOpen(){
    const box=this.contentEl;
    box.addClass("co-modal","co-proof");
    box.createEl("h3",{text:this.heading});
    box.createDiv({text:this.note});
    box.createEl("code",{text:this.ref.url});
    box.createEl("button",{text:"复制位置"}).onclick=()=>void navigator.clipboard.writeText(this.ref.url).catch(e=>new Notice(String(e)));
    this.dispose=renderPreview(box.createDiv("co-proof-body"),this.ref,this.store);
  }
  onClose(){this.dispose?.();this.contentEl.empty();}
}
