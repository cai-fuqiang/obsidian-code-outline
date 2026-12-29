import {App,ItemView,Notice,setIcon,type WorkspaceLeaf} from "obsidian";
import {accessDetail} from "./field-access";
import {parseEntries,type Entry} from "./formats";
import {noteRenderer} from "./note-renderer";
import {label} from "./ranges";
import {styleStatus} from "./analysis-state";

export const ANNOTATION_VIEW="code-outline-annotation";
type Location={path:string;id:string;line?:number};

// Use the current editor snapshot on first open. Only the locator belongs in workspace.json.
const opening=new WeakMap<WorkspaceLeaf,Entry>();

export function annotationContent(panel:HTMLElement,entry:Entry,render?:ReturnType<typeof noteRenderer>,line?:number){
  const section=(cls:string,text:string)=>{
    const part=panel.createDiv({cls});
    if(render)render.markdown(part,text);else part.textContent=text;
  };
  if(entry.note)section("co-annotation-brief",entry.note);
  if(entry.detail)section("co-annotation-detail",accessDetail(entry.detail));
  if(entry.lineNotes.size){
    const list=panel.createDiv({cls:"co-annotation-lines"});
    for(const [n,note] of [...entry.lineNotes].sort(([a],[b])=>a-b)){
      const row=list.createDiv();
      if(n===line)row.classList.add("is-current");
      row.createSpan({text:"L"+n});row.createSpan({text:note});
    }
  }
  if(entry.target)return panel.createDiv({cls:"co-annotation-link",text:"关联定义 · "+entry.target});
  if(!entry.note&&!entry.detail&&!entry.lineNotes.size&&!entry.target)
    panel.createDiv({cls:"co-annotation-link",text:entry.ref.path+" · "+entry.ref.sha.slice(0,8)});
}

export function annotationButton(host:HTMLElement,app:App,path:string,entry:Entry,line?:number,close?:()=>void){
  const title="在独立窗口打开注释";
  const button=host.createEl("button",{type:"button",cls:"co-annotation-popout",attr:{title,"aria-label":title+" · "+entry.title}});
  setIcon(button,"external-link");
  button.onclick=async event=>{
    event.preventDefault();
    event.stopPropagation();
    if(button.disabled)return;
    button.disabled=true;
    let leaf:WorkspaceLeaf|undefined;
    try{
      leaf=app.workspace.openPopoutLeaf({size:{width:840,height:760}});
      opening.set(leaf,entry);
      await leaf.setViewState({type:ANNOTATION_VIEW,active:true,state:{path,id:entry.id,line}});
      close?.();
    }catch(error){
      leaf?.detach();
      new Notice("无法打开注释窗口："+String(error));
    }finally{
      if(leaf)opening.delete(leaf);
      button.disabled=false;
    }
  };
  return button;
}

export function annotationView(leaf:WorkspaceLeaf){
  return new class extends ItemView {
    private location?:Location;
    private caption="注释";
    private release?:()=>void;
    getViewType(){return ANNOTATION_VIEW;}
    getDisplayText(){return this.caption;}
    getIcon(){return "message-square-text";}
    getState(){return this.location?{...this.location}:{};}
    async setState({path,id,line}:Location){
      this.release?.();
      this.release=undefined;
      this.caption="注释";
      this.contentEl.empty();
      const location=this.location={path,id,line};
      let entry=opening.get(leaf);
      if(!entry){
        // Obsidian can restore this window after restarting the app.
        const file=path&&this.app.vault.getFileByPath(path);
        if(file){
          const text=await this.app.vault.cachedRead(file).catch(()=>"");
          if(this.location!==location)return;
          const matches=parseEntries(text).filter(e=>e.id===id);
          if(matches.length===1)entry=matches[0];
        }
      }
      if(!entry){
        this.contentEl.createDiv({text:"无法定位原注释，请从阅读器重新打开。"});
        return;
      }
      this.caption=entry.title+" · 注释";
      const panel=this.contentEl.createDiv({cls:"co-annotation-window"});
      panel.createEl("h2",{text:entry.title});
      const info=panel.createDiv({cls:"co-annotation-origin"});
      info.createSpan({text:entry.ref.path+" · "+label(entry.ref)});
      if(entry.status)styleStatus(info.createSpan(),entry.status);
      const render=noteRenderer(this.app,path);
      this.release=render.unload;
      annotationContent(panel,entry,render,line);
    }
    async onClose(){
      this.location=undefined;
      this.release?.();
    }
  }(leaf);
}
