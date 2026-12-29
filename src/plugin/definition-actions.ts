import type { EditorView } from "@codemirror/view";
import { Notice } from "obsidian";
import { coversCall } from "../definition-search";
import { DefinitionModal, filePath } from "../definitions";
import { IndexModal } from "../index-modal";
import { linkLocation } from "../link-report";
import { OutlineModal, type FormValue } from "../modal";
import type { Entry } from "../outline";
import { fileRange } from "../ranges";
import { localTitle, sameFunctionTitle } from "../rust-titles";
import { localFunctions } from "../structure";
import { definitionNode, identicalRange, type IndexedNode } from "../vault-index";
import type CodeOutlinePlugin from "../main";
import { freshId } from "./outline-writes";

type Context = Pick<CodeOutlinePlugin,
  "app" | "archiveOnly" | "archives" | "index" | "openIndexed" | "read" |
  "reader" | "store" | "tree" | "writes">;

export function createDefinitions(ctx: Context) {
  function references(view:EditorView,entry:Entry) {
    const path=filePath(view);
    const within=ctx.reader?.view===view?ctx.reader:undefined;
    const modal=new IndexModal(ctx.app,"谁引用了它 · "+entry.title,async()=>{
      const current=ctx.tree(view).byId.get(entry.id)?.entry;
      if(!current || !definitionNode(current) || current.ref.url!==entry.ref.url)throw Error("定义节点已变化，请重新选择。");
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
      }
    });
    modal.open();
  }

  function linkDefinition(view:EditorView,entry:Entry,refresh?:()=>void,proposed?:IndexedNode) {
    const tree=ctx.tree(view);
    const n=tree.byId.get(entry.id);
    if(!n || n.entry.kind!=="call" || n.entry.ref.url!==entry.ref.url || n.entry.target!==entry.target) {
      new Notice("调用点已变化，请重新选择。");return;
    }
    const call=n.entry,parentId=n.parent?.entry.id||"",path=filePath(view);
    const link=(target?:string)=>tree.edit(n,{...call,target,parentId});
    new DefinitionModal(ctx.app,ctx.store,call,tree.nodes.map(n=>n.entry),action=>{
      if(filePath(view)!==path){new Notice("笔记已切换，请重新打开。");return false;}
      if(!ctx.writes.unchanged(view,tree.text))return false;
      if(action.type!=="new") {
        const saved=ctx.writes.commit(view,tree,()=>link(action.type==="existing"?action.target:undefined),call.id,parentId,undefined,true);
        if(saved)refresh?.();
        return saved;
      }
      const line=view.state.doc.lineAt(call.from);
      const initial:FormValue={ref:action.ref,parentId:call.id,title:call.title,kind:"function",note:"",detail:"",lineNotes:new Map()};
      new OutlineModal(ctx.app,ctx.store,initial,false,tree.parents(undefined,n.block),value=>{
        if(value.kind!=="function"){new Notice("请保持节点类型为函数定义。");return false;}
        const id=freshId(tree.byId);
        const saved=ctx.writes.placed(view,value,ctx.writes.commit(view,tree,()=>[...link("#^"+id),...tree.add(value,id,line,n)],id,value.parentId,undefined,true));
        if(saved)refresh?.();
        return saved;
      },undefined,false,[],call,ref=>ctx.writes.duplicates(view,ref)).openFor(view);
      return true;
    },ctx.index,view,()=>{
      if(ctx.writes.unchanged(view,tree.text))void deep(view,call).catch(e=>new Notice(String(e)));
    },proposed).open();
  }

  async function deep(view:EditorView,entry:Entry) {
    if(entry.target){await ctx.read(view,entry).follow(entry);return;}
    const name=/^([a-zA-Z_]\w*)(?:\(\))?$/.exec(localTitle(entry))?.[1];
    const lines=await ctx.store.get(entry.ref).catch(()=>[]);
    const found=name?localFunctions(lines,name,entry.ref.path):[];
    const ref=found.length===1?fileRange(entry.ref,found[0].start,found[0].end):undefined;
    const snapshot=await ctx.index.refresh(view);
    const definitions=snapshot.nodes.filter(n=>n.entry.kind==="function" && (ref?identicalRange(n.entry.ref,ref):
      n.entry.ref.repo===entry.ref.repo&&n.entry.ref.sha===entry.ref.sha&&sameFunctionTitle(entry,n.entry)));
    const connect=(node:IndexedNode)=>{
      const tree=ctx.tree(view),n=tree.byId.get(entry.id);
      const target=filePath(view)===node.path?"#^"+node.entry.id:ctx.index.target(node,filePath(view));
      if(node.duplicateId||!target||node.entry.kind!=="function"||!n||n.entry.kind!=="call"||n.entry.target||n.entry.ref.url!==entry.ref.url)
        throw Error("无法自动关联，请在调用点选择已有定义。");
      if(coversCall(node.entry.ref,n.entry.ref))return linkDefinition(view,n.entry,undefined,node);
      const parentId=n.parent?.entry.id||"";
      if(ctx.writes.commit(view,tree,()=>tree.edit(n,{...n.entry,parentId,target}),entry.id,parentId,undefined,true))
        void ctx.openIndexed(node,view,ctx.reader).catch(e=>new Notice(String(e)));
    };
    if(definitions.length){
      new IndexModal(ctx.app,"关联并进入已有定义",async()=>({...snapshot,nodes:definitions}),async choice=>{
        connect(await ctx.archives.reuse(choice));
      },"",true).open();
      return;
    }
    if(!ref)new Notice("未找到唯一的同文件定义，请粘贴完整函数定义链接。");
    ctx.archiveOnly(undefined,{ref,title:entry.title,kind:"function"},node=>{
      try{connect(node);}catch(e){new Notice(String(e));}
    });
  }

  return { references, linkDefinition, deep };
}
