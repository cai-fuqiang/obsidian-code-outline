import type { EditorView } from "@codemirror/view";
import { Notice } from "obsidian";
import { coversCall, matchesDefinition, methodHelp } from "../definition-search";
import { DefinitionModal, filePath, localCallDefinitions } from "../definitions";
import { IndexModal } from "../index-modal";
import { linkLocation } from "../flow-navigation";
import { OutlineModal, type FormValue } from "../modal";
import { applyText } from "../transfer";
import type { OutlineTree } from "../tree";
import type { Entry } from "../outline";
import { sameRevision } from "../field-access";
import { sameFunctionTitle } from "../rust-titles";
import { definitionNode, identicalRange, type IndexedNode } from "../vault-index";
import type CodeOutlinePlugin from "../main";


type Context = Pick<CodeOutlinePlugin,
  "app" | "archive" | "archiveOnly" | "archives" | "index" | "openIndexed" | "read" |
  "reader" | "store" | "tree" | "writes">;

export function createDefinitions(ctx: Context) {
  function references(view:EditorView,entry:Entry) {
    const path=filePath(view);
    const within=ctx.reader?.view===view?ctx.reader:undefined;
    const modal=new IndexModal(ctx.app,"谁引用了它 · "+entry.title,async()=>{
      const current=ctx.tree(view).byId.get(entry.id)?.entry;
      if(!current || filePath(view)!==path || current.ref.url!==entry.ref.url)throw Error("源码节点已变化，请重新选择。");
      const snapshot=await ctx.index.refresh(view);
      return {...snapshot,nodes:ctx.index.incoming(snapshot,path,entry.id)};
    },node=>ctx.openIndexed(node,view,within),"",false,undefined,undefined,undefined,{
      header:root=>{
        const tabs=root.createDiv("co-ref-actions"),all=root.createDiv("co-index-results");
        all.hidden=true;
        const calls=tabs.createEl("button",{text:"调用点"}),notes=tabs.createEl("button",{text:"全部引用"});
        const toggle=(on:boolean)=>{
          all.hidden=!on;
          for(const el of Array.from(root.children) as HTMLElement[])if(el!==tabs&&el!==all&&el.tagName!=="H2")el.hidden=on;
          calls.disabled=!on;notes.disabled=on;
        };
        calls.disabled=true;
        calls.onclick=()=>toggle(false);
        notes.onclick=async()=>{
          toggle(true);all.textContent="读取中…";
          try{
            const snap=await ctx.index.refresh(view);all.empty();
            if(snap.failed.length)all.createDiv({text:"检查不完整 · "+snap.failed.length+" 篇读取失败"});
            const links=snap.links?.filter(l=>l.path===path&&l.id===entry.id)||[];
            for(const l of links)linkLocation(ctx.app,all,l).addEventListener("click",()=>modal.close());
            if(!links.length)all.createDiv({text:"没有找到引用。"});
          }catch(e){all.textContent=String(e);}
        };
        if(!definitionNode(entry))queueMicrotask(()=>notes.click());
      }
    });
    modal.open();
  }

  // Keep the original call snapshot. The sole permitted concurrent edit is
  // renaming the chosen definition in the same document.
  function writeLink(view:EditorView,original:OutlineTree,id:string,target?:string,dest?:IndexedNode){
    const tree=ctx.tree(view),call=tree.byId.get(id);
    if(tree.text!==original.text){
      const old=dest?.path===filePath(view)&&dest.entry.rustMethod&&original.byId.get(dest.entry.id);
      if(!old||!dest||applyText(original.text,original.edit(old,{
        ...old.entry,title:dest.entry.title,parentId:old.parent?.entry.id||""
      }))!==tree.text)throw Error("原笔记已变化，请重新选择。");
    }
    if(!call||call.entry.kind!=="call")throw Error("调用点已变化，请重新选择。");
    const parentId=call.parent?.entry.id||"";
    return ctx.writes.commit(view,tree,()=>tree.edit(call,{...call.entry,target,parentId}),id,parentId,undefined,true);
  }

  function linkDefinition(view:EditorView,entry:Entry,refresh?:()=>void,proposed?:IndexedNode) {
    const tree=ctx.tree(view);
    const n=tree.byId.get(entry.id);
    if(!n || n.entry.kind!=="call" || n.entry.ref.url!==entry.ref.url || n.entry.target!==entry.target) {
      new Notice("调用点已变化，请重新选择。");return;
    }
    const call=n.entry,path=filePath(view);
    new DefinitionModal(ctx.app,ctx.store,call,tree.nodes.map(n=>n.entry),action=>{
      if(filePath(view)!==path){new Notice("笔记已切换，请重新打开。");return false;}
      if(action.type!=="existing"&&!ctx.writes.unchanged(view,tree.text))return false;
      if(action.type!=="new") {
        const saved=action.type==="existing"?writeLink(view,tree,call.id,action.target,action.node):writeLink(view,tree,call.id);
        if(saved)refresh?.();
        return saved;
      }
      archiveDefinition(view,call,action.ref,refresh);
      return true;
    },ctx.index,view,()=>{
      if(ctx.writes.unchanged(view,tree.text))void deep(view,call).catch(e=>new Notice(String(e)));
    },proposed).open();
  }

  async function deep(view:EditorView,entry:Entry) {
    if(entry.target){await ctx.read(view,entry).follow(entry);return;}
    const original=ctx.tree(view),path=filePath(view),leaf=ctx.app.workspace.activeLeaf;
    const lines=await ctx.store.get(entry.ref).catch(()=>[]);
    const found=localCallDefinitions(lines,entry);
    const hit=found.length===1?found[0]:undefined;
    const snapshot=await ctx.index.refresh(view);
    if(view.state.doc.toString()!==original.text||filePath(view)!==path||!view.dom.isConnected||snapshot.failed.includes(path)||ctx.app.workspace.activeLeaf!==leaf)
      throw Error("原笔记已变化，请重新选择。");
    const definitions=snapshot.nodes.filter(n=>n.entry.kind==="function"&&definitionNode(n.entry)&&!n.duplicateId&&!n.entry.unsafeMetadata&&
      (found.length?found.some(source=>matchesDefinition(source,n)):
        sameRevision(n.entry.ref,entry.ref)&&sameFunctionTitle(entry,n.entry)));
    const connect=(node:IndexedNode)=>{
      if(ctx.app.workspace.activeLeaf!==leaf||filePath(view)!==path)throw Error("原笔记已变化，请重新选择。");
      const tree=ctx.tree(view),n=tree.byId.get(entry.id);
      const target=filePath(view)===node.path?"#^"+node.entry.id:ctx.index.target(node,filePath(view));
      if(node.duplicateId||!target||node.entry.kind!=="function"||!n||n.entry.kind!=="call"||n.entry.target||n.entry.ref.url!==entry.ref.url)
        throw Error("无法自动关联，请在调用点选择已有定义。");
      if(coversCall(node.entry.ref,n.entry.ref))return linkDefinition(view,n.entry,undefined,node);
      if(writeLink(view,original,entry.id,target,node))
        void ctx.openIndexed(node,view,ctx.reader).catch(e=>new Notice(String(e)));
    };
    if(definitions.length){
      const title=hit?"关联并进入已有定义":"请选择定义，候选未确认调用关系";
      new IndexModal(ctx.app,title,async()=>({...snapshot,nodes:definitions}),async (choice,active)=>{
        const current=await ctx.archives.reuse(choice,view);
        if(active())connect(current);
      },"",true).open();
      return;
    }
    if(/\.rs$/i.test(entry.ref.path)&&(!hit||hit.needsChoice||
      snapshot.nodes.some(n=>n.entry.kind==="function"&&identicalRange(n.entry.ref,hit.ref)))){
      new Notice(methodHelp);
      return linkDefinition(view,entry);
    }
    if(!hit)new Notice("未找到唯一的同文件定义，请粘贴完整函数定义链接。");
    archiveDefinition(view,entry,hit?.ref);
  }

  function archiveDefinition(view:EditorView,call:Entry,ref?:FormValue["ref"],refresh?:()=>void){
    const path=filePath(view),text=view.state.doc.toString();
    const archive=ctx.archive.archiveContext(view,true,node=>{
      const tree=ctx.tree(view),current=tree.byId.get(call.id);
      const target=ctx.index.target(node,path);
      if(path===node.path&&target&&current?.entry.target===target){refresh?.();return;}
      if(!target||node.shared||node.entry.kind!=="function"||filePath(view)!==path||tree.text!==text||
        !current||current.entry.ref.url!==call.ref.url||current.entry.target!==call.target||
        !ctx.writes.commit(view,tree,()=>tree.edit(current,{...current.entry,target,parentId:current.parent?.entry.id||""}),
          call.id,current.parent?.entry.id||"",undefined,true)){
        new Notice("已归档，尚未关联。请重新选择已有定义 · "+node.path);return;
      }
      refresh?.();
    });
    archive.bind={text,id:call.id};
    new OutlineModal(ctx.app,ctx.store,{ref,kind:"function"},false,[],()=>false,undefined,false,[],call,undefined,archive).openFor(view);
  }

  return { references, linkDefinition, deep };
}
