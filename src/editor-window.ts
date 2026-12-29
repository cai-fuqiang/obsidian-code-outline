import {App,ItemView,Notice,type WorkspaceLeaf} from "obsidian";

export const EDITOR_VIEW="code-outline-editor";

// A draft belongs to this session only. Never serialize form data into workspace.json.
export function editorView(leaf:WorkspaceLeaf){
  return new class extends ItemView {
    private release?:()=>void;
    private closed=false;
    private caption="编辑源码注释";
    navigation=false;
    getViewType(){return EDITOR_VIEW;}
    getDisplayText(){return this.caption;}
    getIcon(){return "square-pen";}
    getState(){return {};}
    async setState(){
      if(!this.release){
        this.contentEl.empty();
        this.contentEl.createDiv({text:"此窗口没有可恢复的草稿，请从原笔记重新打开编辑器。"});
      }
    }
    mountEditor(root:HTMLElement,caption:string,release:()=>void){
      if(this.closed)throw Error("窗口已关闭");
      this.contentEl.addClass("co-editor-window");
      this.contentEl.replaceChildren(root);
      this.caption=caption;
      this.release=release;
    }
    async onClose(){
      this.closed=true;
      this.release?.();
      this.release=undefined;
      this.contentEl.empty();
    }
  }(leaf);
}

export async function openEditorWindow(app:App,root:HTMLElement,caption:string,release:()=>void){
  let leaf:WorkspaceLeaf|undefined;
  try{
    leaf=app.workspace.openPopoutLeaf({size:{width:1160,height:810}});
    await leaf.setViewState({type:EDITOR_VIEW,active:true,state:{}});
    if(!root.isConnected){leaf.detach();return;}
    const view=leaf.view as ReturnType<typeof editorView>;
    view.mountEditor(root,caption,release);
    return leaf;
  }catch(error){
    leaf?.detach();
    new Notice("无法打开独立编辑窗口："+String(error));
  }
}
