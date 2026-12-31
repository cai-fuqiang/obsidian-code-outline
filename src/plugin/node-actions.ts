import {copyExcalidraw} from "../excalidraw-card";
import { isolateHistory } from "@codemirror/commands";
import { Transaction } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { Notice } from "obsidian";
import { archiveEdit, blockLink, inspectArchive, type ArchiveChoice } from "../archive";
import { PromoteFieldModal } from "../declaration-picker";
import { declaration } from "../declarations";
import { filePath } from "../definitions";
import { FileVersionModal } from "../file-version-modal";
import type { FormValue } from "../modal";
import { GroupModal } from "../note-links";
import type { OrderRequest } from "../order";
import type { Entry } from "../outline";
import { fileRange, contains } from "../ranges";
import { copyCard } from "../reference-insert";
import { SplitOutlineModal } from "../split-outline";
import { TransferModal } from "../transfer-modal";
import type { OutlineTree } from "../tree";
import { versionCopy } from "../version-copy";
import { VersionModal } from "../version-modal";
import type CodeOutlinePlugin from "../main";
import { freshId } from "./outline-writes";

type Context = Pick<CodeOutlinePlugin,
  "app" | "bridge" | "forms" | "edit" | "fieldAccess" | "index" | "library" |
  "linkDefinition" | "noteLinks" | "orders" | "reader" | "references" | "sharing" |
  "store" | "transfers" | "tree" | "writes">;

export function createNodeActions(ctx: Context) {
  function order(view:EditorView,entry:Entry,request:OrderRequest,root?:string) {
    const tree=ctx.tree(view),n=tree.byId.get(entry.id);
    if(!n || n.entry.from!==entry.from || n.entry.ref.url!==entry.ref.url) {
      new Notice("节点已变化，请重新选择。");return;
    }
    try {
      switch(request.type) {
        case "share":case "shareTree":return ctx.sharing.open({type:request.type==="share"?"single":"tree",path:filePath(view),id:entry.id},view);
        case "convertClass":return ctx.forms.convertClass(view,entry);
        case "newTrait":return ctx.forms.newTrait(view,n.entry);
        case "rustMembers":return ctx.forms.rustMembers(view,n.entry);
        case "rustConvert":return ctx.forms.rustConvert(view,n.entry);
        case "edit":return ctx.edit(view,entry);
        case "transfer":return transfer(view,entry);
        case "splitOutline":{
          const issue=tree.splitOutlineIssue(n);
          if(issue)throw Error(issue);
          return new SplitOutlineModal(ctx.app,ctx.writes.splitContext(view,tree),entry.id).open();
        }
        case "group":return new GroupModal(ctx.app,view,tree,n.entry).open();
        case "copyExcalidraw":{
          const path=filePath(view),doc=view.state.doc;
          return copyExcalidraw(ctx.app,tree,path,n.entry,()=>view.dom.isConnected&&filePath(view)===path&&view.state.doc===doc);
        }
        case "copyCard":return void copyCard({path:filePath(view),entry:n.entry});
        case "copyLink":return void navigator.clipboard.writeText(blockLink(filePath(view),n.entry)).then(()=>new Notice("已复制节点引用"),()=>new Notice("无法访问剪贴板"));
        case "access":return ctx.fieldAccess(view,n.entry);
        case "incoming":return ctx.references(view,n.entry);
        case "associate":return ctx.linkDefinition(view,n.entry);
        case "later":{
          const parentId=n.parent?.entry.id||"";
          ctx.writes.commit(view,tree,()=>tree.edit(n,{...n.entry,parentId,status:"todo"}),entry.id,parentId);
          return;
        }
        case "field":
        case "promote":{
          const line=request.line,lineNotes=new Map(n.entry.lineNotes),note=lineNotes.get(line);
          if(note!==entry.lineNotes.get(line)||(!note&&request.type==="promote"))throw Error("批注已变化。");
          if(declaration(n.entry)?.field==="")
            return void promoteField(view,tree,n.entry,line,note||"").catch(e=>new Notice(String(e)));
          if(request.type==="field"||!note)throw Error("请选择结构体中的字段声明。");
          lineNotes.delete(line);
          const id=freshId(tree.byId);
          const value:FormValue={title:"L"+line,ref:fileRange(n.entry.ref,line,line),kind:"block",lineNotes:new Map(),note,detail:"",parentId:entry.id};
          ctx.writes.commit(view,tree,()=>[...tree.edit(n,{...n.entry,lineNotes,parentId:n.parent?.entry.id||""}),
            ...tree.add(value,id,view.state.doc.lineAt(n.entry.from),n)],id,entry.id);
          return;
        }
        case "chooseBefore":return ctx.edit(view,entry,{at:"before"});
        case "chooseAfter":return ctx.edit(view,entry,{at:"after"});
        case "sort": {
          const changes=tree.sortChildren(n);
          if(!changes.length || ctx.writes.commit(view,tree,()=>changes,entry.id,n.parent?.entry.id||"",undefined,true)) {
            ctx.orders.manual(view,entry.id,false);
            new Notice("子节点已按源码行号整理，后续按行号插入。");
          }
          return;
        }
      }
      const plan=tree.move(n,request);
      if(!plan)return;
      const reader=root ? ctx.reader : undefined;
      if(root) {
        const base=tree.byId.get(root),parent=tree.byId.get(plan.parentId);
        if(!base || !parent || parent.index<base.index || parent.index>base.index+base.count ||
          !reader || reader.view!==view)return;
      }
      if(!ctx.writes.commit(view,tree,()=>plan.changes,entry.id,plan.parentId))return;
      ctx.orders.manual(view,plan.parentId);
      reader?.revealOrder(entry.id,plan.parentId);
      const host=reader?.contentEl || view.dom;
      window.setTimeout(()=>host.querySelector<HTMLElement>('.co-grip[data-order-id="'+entry.id+'"]')?.focus({preventScroll:true}),0);
    } catch(err) {
      new Notice(err instanceof Error ? err.message : "调整顺序失败");
    }
  }

  async function promoteField(view:EditorView,tree:OutlineTree,entry:Entry,line:number,note:string) {
    const ref=fileRange(entry.ref,line,line);
    const lines=await ctx.store.get(ref);
    if(!ctx.writes.unchanged(view,tree.text))return;
    const analysis=inspectArchive(tree.text,ref,lines,undefined,entry.id);
    const root=analysis.tree.byId.get(entry.id);
    if(!root||!contains(entry.ref,ref))throw Error("请在结构体定义范围内选择字段。");
    const name=declaration(entry)!.name;
    analysis.structure={name,root:entry.ref};
    const belongs=(d:typeof analysis.declarations[number])=>!!d.field&&d.root.url===entry.ref.url&&d.name===name;
    analysis.declarations=analysis.declarations.filter(belongs);
    analysis.stored=analysis.stored.filter(belongs);
    const save=(choice:ArchiveChoice)=>{
      const draft:FormValue={ref,note,title:"",detail:"",lineNotes:new Map(),parentId:""};
      const result=archiveEdit(analysis,draft,choice);
      if(!result.changes.length){new Notice("该字段已记录。");return true;}
      const lineNotes=new Map(entry.lineNotes);
      const changes=lineNotes.delete(line)
        ? [...analysis.tree.edit(root,{...entry,lineNotes,parentId:root.parent?.entry.id||""}),...result.changes]
        : result.changes;
      return ctx.writes.commit(view,tree,()=>changes,result.entry.id,entry.id,undefined,true);
    };
    if(analysis.declarations.length===1)save({});
    else new PromoteFieldModal(ctx.app,analysis,save,!!note).open();
  }

  function transfer(view:EditorView,entry:Entry) {
    if(ctx.transfers.running||ctx.transfers.needsRecovery){new Notice("请先完成正在执行的操作或恢复上次转移。");return;}
    new TransferModal(ctx.app,view,entry,ctx.transfers,"copy",()=>ctx.index.clear()).open();
  }

  function migrateFile(view:EditorView,entry?:Entry,input=""){
    const tree=ctx.tree(view),path=filePath(view);
    new FileVersionModal(ctx.app,ctx.store,tree,entry,{
      known:async()=>{
        const snapshot=await ctx.index.refresh(view);
        if(snapshot.failed.length)throw Error("部分笔记读取失败，请重建索引后重试。");
        return snapshot.nodes.filter(n=>n.path!==path).map(n=>n.entry);
      },
      commit:changes=>{
        if(path!==filePath(view)||!ctx.writes.unchanged(view,tree.text))throw Error("原笔记已变化，请重新预览。");
        view.dispatch({changes,annotations:[Transaction.userEvent.of("input.outline"),isolateHistory.of("full")]});
        ctx.index.clear();ctx.library.changed();ctx.bridge.changed();
        new Notice("迁移完成，可一次撤销。打开源码知识库切换版本。");
        return true;
      },
      manual:(e,sha)=>version(view,e,sha)
    },input).open();
  }

  function version(view:EditorView,entry:Entry,initial="") {
    try {
      const tree=ctx.tree(view),exported=tree.exportSubtree(entry.id),file=filePath(view);
      if(exported.root.entry.ref.url!==entry.ref.url)throw Error("节点已变化，请重新选择。");
      new VersionModal(ctx.app,ctx.store,exported.nodes.map(n=>({entry:n.entry,depth:n.depth-exported.root.depth})),choices=>{
        if(filePath(view)!==file||!ctx.writes.unchanged(view,tree.text))return false;
        const plan=versionCopy(tree,entry.id,choices);
        const saved=ctx.writes.commit(view,tree,()=>[plan.change],plan.id,"",undefined,true,plan.parents);
        if(saved){ctx.index.clear();new Notice("已新建迁移大纲，原分析保持不变。");}
        return saved;
      },input=>migrateFile(view,entry,input),initial).open();
    } catch(e){new Notice(e instanceof Error?e.message:String(e));}
  }

  return { order, version, migrateFile, transfer };
}
