import type { EditorView } from "@codemirror/view";
import { Notice } from "obsidian";
import {canConvertClass} from "../class-conversion";
import {ClassConversionModal} from "../class-conversion-modal";
import { declaration } from "../declarations";
import { filePath } from "../definitions";
import { proseEditor } from "../field-access";
import { DeleteModal, OutlineModal, OutlineTitleModal, StatusModal, type FormValue } from "../modal";
import { type Entry, literalLines } from "../outline";
import { contains, expanded, label, type RangeDraft, sameFile } from "../ranges";
import { parseRef } from "../source";
import type { Placement } from "../tree";
import type CodeOutlinePlugin from "../main";
import { freshId } from "./outline-writes";

type Context = Pick<CodeOutlinePlugin,
  "app" | "archive" | "index" | "noteRevision" | "reader" | "store" |
  "tree" | "writes">;

export function createOutlineForms(ctx: Context) {
  function fromSelection(view: EditorView, entry: Entry, draft: RangeDraft, more: boolean,
    preserve: (commit: () => boolean) => boolean): boolean {
    const tree = ctx.tree(view);
    const n = tree.byId.get(entry.id);
    if (!n || n.entry.from !== entry.from || n.entry.ref.url !== entry.ref.url ||
        !sameFile(n.entry.ref,draft.ref) || !ctx.writes.unchanged(view,tree.text)) {
      new Notice("源码节点已变化，请重新选择。");
      return false;
    }
    if (!draft.title.trim() || /[\r\n]/.test(draft.title + draft.note) || /<!-- co-(?:style|type|status) /.test(draft.note)) {
      new Notice("请填写单行标题和简注，避免使用保留的样式标记。"); return false;
    }
    const used = new Map<string,unknown>(tree.byId);
    const allocate = () => { const id = freshId(used); used.set(id,true); return id; };
    const sibling = n.parent?.entry.id || "";
    if (draft.mode === "split") {
      try {
        const plan = tree.split(n,draft,allocate);
        return ctx.writes.commit(view,tree,()=>plan.changes,entry.id,sibling,undefined,false,plan.parents);
      } catch (e) {
        new Notice(e instanceof Error ? e.message : "拆分失败"); return false;
      }
    }
    const expand = draft.mode==="expand";
    if ((expand && more) || (draft.mode==="choose" && !more)) return false;
    const parentId = draft.mode==="sibling" ? sibling : (draft.mode==="child" && draft.parentId) || entry.id;
    if (draft.mode === "child") {
      const parent = tree.byId.get(parentId);
      if (!parent || parent.index < n.index || parent.index > n.index+n.count || !contains(parent.entry.ref,draft.ref)) {
        new Notice("父节点范围已改变，请重新选择。"); return false;
      }
    }
    const initial: FormValue = {kind:draft.kind,parentId,ref:draft.ref,title:draft.title,note:draft.note,detail:"",lineNotes:new Map()};
    const save = (value:FormValue, again:boolean) => {
      if (!ctx.writes.unchanged(view,tree.text)) return false;
      const id = allocate();
      const line = view.state.doc.lineAt(entry.from);
      const saved = preserve(() => ctx.writes.commit(view,tree,()=>{
        const add=tree.add(value,id,line,n);
        if (!expand) return add;
        // Apply the approved range change and the insertion in one undo step.
        const ref=expanded(n.entry.ref,value.ref);
        const change=tree.edit(n,{...n.entry,ref,parentId:sibling});
        return [...change,...add];
      },id,value.parentId,undefined,true,undefined,value));
      ctx.writes.placed(view,value,saved);
      if (saved && ctx.reader?.view===view && !ctx.reader.includesNode(value.parentId))
        new Notice("节点已保存到当前阅读子树之外，退出阅读可在大纲中查看。");
      if (saved && again) {
        const next = ctx.tree(view).byId.get(id);
        window.setTimeout(()=>{if (next && view.dom.isConnected) add(view,next.entry,undefined,value.parentId);},0);
      }
      return saved;
    };
    if (!more&&draft.kind!=="struct"&&draft.kind!=="class") return save(initial,false);
    if(draft.kind==="class"&&initial.title===label(draft.ref))initial.title="";
    new OutlineModal(ctx.app,ctx.store,initial,false,tree.parents(undefined,n.block),save).openFor(view);
    return true;
  }

  function changeStatus(view:EditorView,entry:Entry,after?:()=>void) {
    const tree=ctx.tree(view),node=tree.byId.get(entry.id);
    if(!node || node.entry.ref.url!==entry.ref.url || node.entry.status!==entry.status){new Notice("节点状态已变化，请重新选择。");return;}
    const parentId=node.parent?.entry.id||"";
    new StatusModal(ctx.app,node.entry.title,node.entry.status,next=>{
      if(next===node.entry.status)return true;
      const saved=ctx.writes.commit(view,tree,()=>tree.edit(node,{...node.entry,status:next,parentId}),entry.id,parentId,undefined,true);
      if(saved)after?.();
      return saved;
    }).open();
  }

  function annotate(view: EditorView, entry: Entry, line: number, text: string): boolean {
    const tree = ctx.tree(view);
    const n = tree.byId.get(entry.id);
    if (!n || n.entry.ref.url !== entry.ref.url || n.entry.lineNotes.get(line) !== entry.lineNotes.get(line)) {
      new Notice("批注已变化，请重新展开源码。");
      return false;
    }
    const lineNotes = new Map(n.entry.lineNotes);
    if (text) lineNotes.set(line,text); else lineNotes.delete(line);
    const parentId = n.parent?.entry.id || "";
    const value = {...n.entry, parentId, lineNotes};
    return ctx.writes.commit(view,tree,()=>tree.edit(n,value),entry.id,parentId,undefined,true);
  }

  function convertClass(view:EditorView,entry:Entry,done?:()=>void) {
    const tree=ctx.tree(view),n=tree.byId.get(entry.id),path=filePath(view);
    if(!n||n.entry.from!==entry.from||n.entry.ref.url!==entry.ref.url||!canConvertClass(n.entry)){
      new Notice("数据结构已变化，请重新打开。");return;
    }
    new ClassConversionModal(ctx.app,ctx.store,tree,entry.id,plan=>{
      if(filePath(view)!==path){new Notice("原笔记已切换，请重新打开。");return false;}
      const saved=ctx.writes.commit(view,tree,()=>[plan.change],plan.classId,plan.parentId,undefined,false,plan.parents);
      if(saved)done?.();
      return saved;
    }).open();
  }

  function edit(view: EditorView, entry: Entry, placement?:Placement): void {
    const tree = ctx.tree(view);
    const n = tree.byId.get(entry.id);
    if (!n || n.entry.from !== entry.from) { new Notice("节点已变化，请重新打开"); return; }
    const {ref,title,note,detail,id,lineNotes,style,kind,target,status} = n.entry;
    const d=declaration(n.entry);
    const editor=proseEditor(detail);
    const existingFields=d&&!d.field?tree.nodes.filter(child=>child.parent===n)
      .flatMap(child=>declaration(child.entry)?.field||[]):undefined;
    const identity=d?{name:d.name,field:d.field||undefined,ref,root:d.field&&n.parent?n.parent.entry.ref:ref}:undefined;
    new OutlineModal(ctx.app,ctx.store,{ref,title,note,detail:editor.prose,lineNotes,style,kind,target,status,declaration:identity,existingFields,fieldType:n.entry.fieldType,placement,parentId:n.parent?.entry.id || ""},
      true,tree.parents(n),
      value => ctx.writes.placed(view,value,ctx.writes.commit(view,tree,()=>tree.edit(n,{...value,detail:editor.merge(value.detail)}),id,value.parentId,undefined,false,undefined,value)),
      () => { if (ctx.writes.unchanged(view, tree.text)) remove(view,entry); },false,
      tree.nodes.slice(n.index+1,n.index+n.count+1).map(child=>child.entry)
    ).openFor(view,canConvertClass(n.entry)&&n.parent?.entry.kind!=="class"?done=>{
      if(ctx.writes.unchanged(view,tree.text))convertClass(view,n.entry,done);
    }:undefined);
  }

  function remove(view: EditorView, entry: Entry): void {
    const tree = ctx.tree(view);
    const n = tree.byId.get(entry.id);
    if (!n || n.entry.from !== entry.from) { new Notice("节点已变化，请重新打开"); return; }
    const path=filePath(view);
    const preview=async()=>{
      const snap=await ctx.index.refresh(view);
      return (all:boolean)=>{
        const ids=new Set(tree.nodes.slice(n.index,n.index+1+(all?n.count:0)).map(m=>m.entry.id));
        const hits=(snap.links||[]).filter(l=>l.path===path&&ids.has(l.id)&&
          !(l.source===path&&l.from>=n.entry.from&&l.from<=(all?n.end:n.entry.to)));
        const result=[hits.length?"将影响 "+hits.length+" 处引用，其中 "+hits.filter(l=>l.kind==="调用点").length+" 处调用。":"未发现其他引用。"];
        if(snap.failed.length)result.unshift("检查不完整，读取失败 · "+snap.failed.join("、"));
        for(const l of hits)result.push(l.source+" · L"+l.line+" · "+l.kind+" · "+l.id);
        return result;
      };
    };
    const notes=tree.nodes.slice(n.index,n.index+n.count+1).reduce((sum,node)=>sum+node.entry.lineNotes.size,0);
    new DeleteModal(ctx.app,n.entry.title,n.count,subtree=>{
      if(filePath(view)!==path){new Notice("笔记已切换，请重新打开。");return false;}
      return ctx.writes.commit(view,tree,()=>tree.remove(n,subtree),entry.id,"",subtree?"subtree":"only");
    },n.entry.lineNotes.size,notes,ctx.app.vault?preview:undefined,()=>ctx.noteRevision).open();
  }

  function renameOutline(entry:Entry,view:EditorView,title:string) {
    const tree=ctx.tree(view);
    const n=tree.byId.get(entry.id);
    if(!n || n.entry.from!==entry.from || n.block!==entry.id) {
      new Notice("大纲已变化，请重新选择。");return;
    }
    new OutlineTitleModal(ctx.app,title,next=>
      ctx.writes.commit(view,tree,()=>tree.renameOutline(n,next),entry.id,"",undefined,true)
    ).open();
  }

  function add(view: EditorView, after?: Entry, pastedUrl?: string, preferredParent?: string, separate = false): void {
    const tree = ctx.tree(view);
    const line = view.state.doc.lineAt(view.state.selection.main.head);
    if (!after && literalLines(tree.text).has(line.number-1)) { new Notice("请在代码块或属性之外插入源码"); return; }
    const marker=!after && tree.blocked(line.from);
    const first=separate && marker && marker.supported ? marker.first : undefined;
    if (marker && first===undefined) {
      new Notice("此处是格式标记或不支持的格式，已禁止插件写入。请在大纲外添加源码。");return;
    }
    const target = after ? tree.byId.get(after.id) :
      (!pastedUrl ? tree.nodes.find(n=>n.entry.from===first || (n.entry.from <= line.from && n.entry.to >= line.from)) : undefined);
    if (after && target?.entry.from !== after.from) { new Notice("节点已变化，请重新添加"); return; }
    const ref = pastedUrl ? parseRef(pastedUrl) : null;
    const parentId = preferredParent ?? target?.entry.id ?? "";
    const previous = !line.text.trim() ? tree.nodes.find(n => n.end + 1 === line.from) : undefined;
    const nextBlock = tree.nodes.find(n => n.entry.from === line.to + 1);
    // Never consume the only blank line separating two existing outlines.
    if (!target && previous && nextBlock && previous.block !== nextBlock.block) separate = true;
    const block = target?.block ?? previous?.block ?? nextBlock?.block;
    new OutlineModal(ctx.app,ctx.store,{ref:ref || undefined,parentId},false,separate || !block ? [] : tree.parents(undefined,block),(value,again)=>{
      const id = freshId(tree.byId);
      if (!ctx.writes.placed(view,value,ctx.writes.commit(view,tree,()=>tree.add(value,id,line,target,separate),id,value.parentId,undefined,false,undefined,value))) return false;
      if (again) {
        const next = ctx.tree(view).byId.get(id);
        window.setTimeout(()=>{if (next && view.dom.isConnected) add(view,next.entry,undefined,value.parentId);},0);
      }
      return true;
    },undefined,separate || !block,[],undefined,ref=>ctx.writes.duplicates(view,ref),
      !after && preferredParent===undefined?ctx.archive.archiveContext(view):undefined,
      separate && preferredParent==="" && tree.nodes.length ? ctx.writes.splitContext(view,tree) : undefined).openFor(view);
  }

  return { add, edit, convertClass, remove, fromSelection, changeStatus, annotate, renameOutline };
}
