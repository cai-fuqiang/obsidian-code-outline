import { isolateHistory } from "@codemirror/commands";
import { EditorView } from "@codemirror/view";
import { ItemView, MarkdownView, Notice } from "obsidian";
import { blockLink } from "../archive";
import { archiveNotice, retryLink, type ArchiveContext, type ArchiveSequence } from "../archive-service";
import { filePath } from "../definitions";
import { EDITOR_VIEW } from "../editor-window";
import { OutlineModal, type FormValue } from "../modal";
import { revealParents } from "../outline";
import { inProse, verifyLinkInsert } from "../reference-boundary";
import type { IndexedNode } from "../vault-index";
import type CodeOutlinePlugin from "../main";

type Context = Pick<CodeOutlinePlugin,
  "app" | "archives" | "openIndexed" | "store" | "tree">;

export function createArchiveActions(ctx: Context) {
  function archiveOnly(view?:EditorView,initial:Partial<FormValue> & {originHint?:string}={},after?:(node:IndexedNode)=>void,sequence?:ArchiveSequence) {
    const archive=archiveContext(view,true,after,sequence);
    new OutlineModal(ctx.app,ctx.store,initial,false,[],()=>false,undefined,true,[],undefined,undefined,archive).openFor(view);
  }

  function archiveContext(view?:EditorView,only=false,after?:(node:IndexedNode)=>void,sequence?:ArchiveSequence):ArchiveContext {
    const doc=view?.state.doc, pos=view?.state.selection.main.head??0;
    const line=doc?.lineAt(pos), path=view?filePath(view):"";
    const source=!only&&view&&line&&!view.state.readOnly&&!line.text.trim()&&view.state.selection.main.empty&&
      view.state.selection.ranges.length===1&&inProse(doc!.toString(),pos)?view:undefined;
    const selection=source?.state.selection;
    const check=(link:boolean)=>{
      sequence?.check();
      if(!link)return;
      const workspace=ctx.app.workspace;
      const active=(workspace.getActiveViewOfType(MarkdownView)?.editor as {cm?:EditorView})?.cm;
      if(!source||!selection||!source.dom.isConnected||filePath(source)!==path||source.state.readOnly||
         source.state.doc!==doc||!source.state.selection.eq(selection)||
         (active!==source&&workspace.getActiveViewOfType(ItemView)?.getViewType?.()!==EDITOR_VIEW))
        throw Error("原笔记、光标或选区已变化，请回到原笔记重新录入。");
    };
    return {service:ctx.archives,origin:path,source,only,check,done:(node,link,again,reopen,note)=>{
      const open=()=>void ctx.openIndexed(node,view).catch(e=>new Notice(String(e)));
      let failed=false;
      if(view&&view.dom.isConnected&&filePath(view)===node.path){
        const n=ctx.tree(view).byId.get(node.entry.id);
        if(n){
          const ids=[n.entry.id];
          for(let parent=n.parent;parent;parent=parent.parent)ids.push(parent.entry.id);
          view.dispatch({effects:[revealParents.of(ids),EditorView.scrollIntoView(n.entry.from,{y:"nearest"})]});
        }
      }
      if(link&&source&&node.path!==path) {
        try{
          check(true);
          const resolved=ctx.app.metadataCache.getFirstLinkpathDest(node.path.replace(/\.md$/,""),path);
          if(!resolved||resolved.path!==node.path)throw Error("尚无法确认引用目标");
          const insert=blockLink(node.path,node.entry)+(note?" "+note:"")+(again?"\n":"");
          verifyLinkInsert(doc!.toString(),pos,insert);
          source.dispatch({changes:{from:pos,insert},selection:{anchor:pos+insert.length},annotations:isolateHistory.of("full")});
        }catch{failed=true;}
      }
      archiveNotice(node,open,failed?()=>void retryLink(ctx.app,node,note).catch(e=>new Notice(String(e))):undefined,note);
      if(reopen&&!after&&!sequence)open();
      after?.(node);
      if(sequence){
        try{sequence.check();sequence.insert(node);}
        catch(e){new Notice("已归档，未加入流程。"+String(e));return;}
      }
      // Only the flow insertion is repeatable. Receipts and bindings belong
      // to the first record. Capture a fresh editor snapshot after insertion.
      if(again&&!failed)window.setTimeout(()=>{
        try{
          if(view&&(!view.dom.isConnected||filePath(view)!==path))throw Error("原笔记已切换，已停止连续录入。");
          const next=archiveContext(view,only,undefined,sequence);
          const self=node.path===path&&!next.source;
          if(self&&link)new Notice("当前笔记就是归档目标，继续录入时仅归档，不插入自引用。");
          next.mode=link&&!self?"link":"archive";
          next.check?.(next.mode==="link");
          new OutlineModal(ctx.app,ctx.store,{},false,[],()=>false,undefined,only,[],undefined,undefined,next).openFor(view);
        }catch(e){new Notice(String(e));}
      },0);
    }};
  }

  return { archiveOnly, archiveContext };
}
