import {CodeOutlineModal} from "./modal-base";
import {lifeForm} from "./lifecycle-view";
import {matchLife} from "./lifecycle";
import {ReferenceCatalog} from "./reference-catalog";
import type {VaultIndex} from "./vault-index";
import {isolateHistory} from "@codemirror/commands";
import type {EditorView} from "@codemirror/view";
import {App,Notice} from "obsidian";
import {filePath} from "./definitions";
import {noteRenderer} from "./outline";
import {flowContextChange,type ReferenceBlock} from "./reference-format";

export class FlowContextModal extends CodeOutlineModal {
  private unloadPreview?:()=>void;
  constructor(private host:App,private view:EditorView,private block:ReferenceBlock,
    private index:number|null,private title:string,private vault:VaultIndex,private catalog:ReferenceCatalog){
    super(host);
    this.shouldRestoreSelection=false;
  }
  onOpen(){
    const {view,block,index,contentEl:root}=this;
    const {doc}=view.state,path=filePath(view);
    const owner=index===null?block:block.links[index];
    const initial=owner.context?.markdown??"";
    root.addClass("co-modal","co-flow-context-modal");
    root.createEl("h2",{text:index===null?"流程引言":"第 "+(index+1)+" 步后 · "+this.title});
    root.createDiv({cls:"co-parent-help",text:"仅保存在「"+path+"」。支持 Obsidian Markdown，清空后保存可移除。"});
    const input=root.createEl("textarea",{attr:{rows:"9","aria-label":"Markdown 注解",
      placeholder:index===null?"这段流程要解释什么问题？":"这一步为什么重要？它和下一步有什么联系？"}});
    input.value=initial;
    const link=index===null?undefined:block.links[index],life=link?.context?.life;
    const node=link&&this.catalog.lookup(link.link,path);
    const rows=node?this.catalog.accesses(node):[];
    const form=!life?.error&&(rows.length||life)?lifeForm(root,life?.records??[],rows):undefined;
    if(life?.error){root.createDiv({text:life.error});input.readOnly=true;}
    const preview=root.createDiv("co-flow-context-preview");
    preview.hidden=true;
    const actions=root.createDiv("co-form-actions");
    const toggle=actions.createEl("button",{text:"预览"});
    toggle.onclick=()=>{
      this.unloadPreview?.();
      this.unloadPreview=undefined;
      preview.empty();
      input.hidden=!input.hidden;
      preview.hidden=!input.hidden;
      toggle.textContent=input.hidden?"继续编辑":"预览";
      if(input.hidden){
        const renderer=noteRenderer(this.host,path);
        this.unloadPreview=renderer.unload;
        renderer.markdown(preview.createDiv(),input.value);
      }else input.focus();
    };
    actions.createEl("button",{text:"取消"}).onclick=()=>this.close();
    const save=actions.createEl("button",{text:"保存",cls:"mod-cta",attr:{title:"Ctrl / ⌘ + Enter"}});
    save.disabled=!!life?.error;
    save.onclick=async()=>{
      if(!view.dom.isConnected||view.state.readOnly||filePath(view)!==path||!view.state.doc.eq(doc)){
        new Notice("总结笔记已变化或不可编辑。请复制草稿，重新打开注解。");return;
      }
      try{
        const records=form?.();
        const changed=records&&JSON.stringify(records)!==JSON.stringify(life?.records??[]);
        if(input.value!==initial||changed){
          save.disabled=true;
          const {nodes,failed,conflicts}=await this.vault.refresh(view);
          if(!root.isConnected)return;
          if(failed.includes(path)||!view.dom.isConnected||view.state.readOnly||filePath(view)!==path||!view.state.doc.eq(doc))
            throw Error("笔记已变化或窗口不一致，已保留草稿。");
          if(changed&&records.length&&link){
            const c=new ReferenceCatalog(this.host,nodes,failed,conflicts),current=c.lookup(link.link,path);
            if(!node||!current||c.current(node)!==current||records.some(r=>!life?.records.includes(r)&&!matchLife(r,c.accesses(current))))
              throw Error("来源已变化或访问不唯一，请重新核对。");
          }
          const changes=flowContextChange(doc.toString(),block,index,input.value,changed?records:undefined);
          view.dispatch({changes,annotations:isolateHistory.of("full")});
        }
        this.close();
      }catch(e){new Notice(e instanceof Error?e.message:String(e));}
      finally{save.disabled=!!life?.error;}
    };
    input.onkeydown=event=>{
      if(event.key==="Enter"&&!event.isComposing&&(event.metaKey||event.ctrlKey)){
        event.preventDefault();event.stopPropagation();save.click();
      }
    };
    input.focus();
  }
  onClose(){this.unloadPreview?.();this.contentEl.empty();}
}
