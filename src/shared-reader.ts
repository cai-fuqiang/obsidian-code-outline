import {CodeOutlineModal} from "./modal-base";
import {App} from "obsidian";
import {renderPreview} from "./preview";
import {label} from "./ranges";
import type {SourceStore} from "./source";
import type {IndexedNode} from "./vault-index";

/** Target coordinates are for reading only. Every edit goes through the canonical reader. */
export class SharedReader extends CodeOutlineModal {
  private dispose?:()=>void;
  constructor(app:App,private store:SourceStore,private nodes:IndexedNode[],private selected:string,
    private edit:(node:IndexedNode,copy?:boolean)=>void){super(app,"version");}
  onClose(){this.dispose?.();this.contentEl.empty();}
  onOpen(){
    const root=this.contentEl;
    root.addClass("co-modal","co-version-modal","co-shared-reader");
    const first=this.nodes[0];
    root.createEl("h2",{text:first.entry.title+" · "+(first.version||first.entry.ref.sha.slice(0,8))});
    root.createDiv({cls:"co-parent-help",text:"共享分析 · 目标源码 "+first.entry.ref.sha.slice(0,12)+" · 修改原分析会同步到所有共享版本"});
    const picker=root.createEl("select",{attr:{"aria-label":"共享分析节点"}});
    for(const {entry:e} of this.nodes)picker.createEl("option",{text:label(e.ref)+" · "+e.title}).value=e.id;
    const edit=root.createEl("button",{type:"button",text:"打开原分析",cls:"co-shared-edit"});
    const copy=root.createEl("button",{type:"button"});
    const body=root.createDiv();
    const show=()=>{
      this.dispose?.();body.empty();
      const node=this.nodes.find(n=>n.entry.id===picker.value)!,e=node.entry;
      copy.textContent="引用原分析 · "+node.shared!.origin.sha.slice(0,8);
      copy.onclick=()=>this.edit(node,true);
      edit.onclick=()=>{this.close();this.edit(node);};
      body.createEl("a",{text:e.ref.path+" "+label(e.ref),attr:{href:e.ref.url,target:"_blank",rel:"noopener"}});
      if(e.note)body.createDiv({cls:"co-shared-note",text:e.note});
      if(e.detail)body.createDiv({cls:"co-shared-note",text:e.detail});
      this.dispose=renderPreview(body,e.ref,this.store,undefined,undefined,{notes:e.lineNotes,readOnly:true,save:()=>false});
    };
    picker.value=this.selected;picker.onchange=show;show();
  }
}
