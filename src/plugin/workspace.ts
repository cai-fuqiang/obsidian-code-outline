import {identity} from "../knowledge-search";
import {parseEntries} from "../formats";
import type {EditorView} from "@codemirror/view";
import { MarkdownView, Notice } from "obsidian";
import { ANNOTATION_VIEW, annotationView } from "../annotation-window";
import { EDITOR_VIEW, editorView } from "../editor-window";
import {Excerpt,type Choice} from "../excerpt";
import {callDepths,ExcerptModal} from "../excerpt-modal";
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

  function compose(mode:"blank"|"path"|"existing"="blank"){
    if(modal)return;
    const reader=ctx.reader;
    if(mode==="path"&&!reader){new Notice("请先在函数阅读器中选择路径。");return;}
    const target=basketTarget(ctx.app,!!reader);
    const nodes=mode==="blank"?[]:reader?.flowNodes()??[];
    const session=mode==="existing"&&!reader&&ctx.basket.size?ctx.basket:new Excerpt(nodes);
    let initial=true;
    const load=async()=>{
      const before=ctx.noteRevision;
      const snap=await ctx.index.refresh(reader?.view??target.view);
      if(before!==ctx.noteRevision)throw Error("笔记已变化，请重新核对。");
      const catalog=new ReferenceCatalog(ctx.app,snap.nodes,snap.failed,snap.conflicts);
      if(initial&&nodes.length)session.arrange(callDepths(session.review(catalog)),true);
      initial=false;
      return catalog;
    };
    modal=new ExcerptModal(ctx.app,session,load,()=>{modal=undefined;},{
      compose:true,existing:mode==="existing",stash:session===ctx.basket?undefined:ctx.basket,
      index:ctx.index,target,finishReader:()=>reader?.shutdown()});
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

    ctx.addCommand({id:"new-flow",name:"新建流程笔记",callback:()=>compose()});
    ctx.addCommand({id:"save-reading-flow",name:"保存当前阅读路径为流程",callback:()=>compose("path")});
    ctx.addCommand({id:"append-flow",name:"加入已有流程",callback:()=>compose("existing")});
    ctx.addCommand({id:"manage-shares",name:"管理与更新分享",callback:()=>ctx.sharing.manage()});
    ctx.addCommand({id:"open-excerpt-basket",name:"打开摘录篮",callback:()=>openBasket()});
    const showLibrary=()=>void ctx.library.show().catch(e=>new Notice(String(e)));
    ctx.addCommand({id:"floating-outline",name:"切换浮动大纲",callback:()=>{
      if(ctx.reader)return ctx.reader.toggleFloating();
      const md=ctx.app.workspace.getActiveViewOfType(MarkdownView);
      const cm=(md?.editor as {cm?:EditorView}|undefined)?.cm;
      const path=md?.file?.path;
      const doc=cm?.dom.ownerDocument??ctx.app.workspace.activeLeaf?.view.containerEl.ownerDocument??document;
      let context="";
      if(cm&&path){
        const pos=cm.state.selection.main.head;
        const nodes=parseEntries(cm.state.doc.toString());
        const entry=nodes.find(n=>n.from<=pos&&pos<=n.to)??nodes.find(n=>n.from>=pos)??nodes.at(-1);
        if(entry)context=identity({path,entry});
      }
      ctx.library.toggleFloating(doc.body,undefined,context);
    }});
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
      ctx.library.renameFlows(old,file.path);
    }));
  }

  return { register, openBasket, compose, closeBasket: () => modal?.close() };
}
