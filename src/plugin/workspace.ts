import { Notice } from "obsidian";
import { ANNOTATION_VIEW, annotationView } from "../annotation-window";
import { EDITOR_VIEW, editorView } from "../editor-window";
import type { Choice } from "../excerpt";
import { ExcerptModal } from "../excerpt-modal";
import { KNOWLEDGE_VIEW } from "../knowledge";
import type CodeOutlinePlugin from "../main";
import { ReferenceCatalog } from "../reference-catalog";
import { basketTarget } from "../reference-insert";

type Context = Pick<CodeOutlinePlugin,
  "app" | "basket" | "bridge" | "index" | "library" | "noteRevision" | "reader" | "refs" |
  "sharing" | "addCommand" | "addRibbonIcon" | "registerEvent" | "registerView">;

export function createWorkspace(ctx: Context) {
  let modal: ExcerptModal | undefined;

  function openBasket(focus?: Choice) {
    if(modal)return;
    const reader=ctx.reader;
    const target=basketTarget(ctx.app,!!reader);
    const load=async()=>{
      // The index may await closed files after capturing live editors.
      const revision=ctx.noteRevision;
      const snapshot=await ctx.index.refresh(reader?.view??target.view);
      if(revision!==ctx.noteRevision)throw Error("读取期间笔记已变化，请重新校验。");
      return new ReferenceCatalog(ctx.app,snapshot.nodes,snapshot.failed);
    };
    modal=new ExcerptModal(ctx.app,ctx.basket,load,()=>{modal=undefined;},
      {index:ctx.index,target,focus,share:choices=>ctx.sharing.open({type:'basket',choices},reader?.view??target.view),finishReader:()=>reader?.shutdown()});
    modal.open();
  }

  function invalidate(path: string) {
    if (/\.md$/i.test(path)) ctx.noteRevision++;
    ctx.index.invalidate(path);
    ctx.refs.changed();
    ctx.bridge.changed();
    ctx.library.changed();
  }

  function register() {
    ctx.registerView?.(EDITOR_VIEW, editorView);
    ctx.registerView?.(ANNOTATION_VIEW, annotationView);
    ctx.registerView?.(KNOWLEDGE_VIEW, leaf => ctx.library.create(leaf));

    ctx.addCommand({id:"manage-shares",name:"管理与更新分享",callback:()=>ctx.sharing.manage()});
    ctx.addCommand({id:"open-excerpt-basket",name:"打开摘录篮",callback:()=>openBasket()});
    const showLibrary=()=>void ctx.library.show().catch(e=>new Notice(String(e)));
    ctx.addCommand({id:"knowledge-library",name:"打开源码知识库",callback:showLibrary});
    ctx.addCommand({id:"knowledge-search",name:"聚焦源码知识库搜索",callback:()=>void ctx.library.show(true).catch(e=>new Notice(String(e)))});
    ctx.addRibbonIcon("library","打开源码知识库",showLibrary);

    const vault = ctx.app.vault;
    if (!vault) return;
    ctx.registerEvent(vault.on("modify", file => invalidate(file.path)));
    ctx.registerEvent(vault.on("create", file => invalidate(file.path)));
    ctx.registerEvent(vault.on("delete", file => invalidate(file.path)));
    ctx.registerEvent(vault.on("rename", (file, old) => {
      invalidate(old);
      invalidate(file.path);
      ctx.sharing.rename(old, file.path);
    }));
  }

  return { register, openBasket, closeBasket: () => modal?.close() };
}
