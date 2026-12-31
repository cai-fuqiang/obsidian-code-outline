import type { EditorView } from "@codemirror/view";
import { Notice } from "obsidian";
import {canConvertClass} from "../class-conversion";
import {ClassConversionModal} from "../class-conversion-modal";
import {RustMembersModal} from "../rust-member-modal";
import {RustConvertModal} from "../rust-convert-modal";
import {rustNode} from "../rust-members";
import { declaration } from "../declarations";
import { filePath } from "../definitions";
import { proseEditor } from "../field-access";
import { DeleteModal, OutlineModal, OutlineTitleModal, StatusModal, type FormValue } from "../modal";
import { type Entry, literalLines } from "../outline";
import {archiveEdit,inspectArchive} from "../archive";
import { label, type RangeDraft, sameFile } from "../ranges";
import { parseRef,type Ref } from "../source";
import type { Placement } from "../tree";
import type CodeOutlinePlugin from "../main";
import {applyText} from "../transfer";
import {OutlineTree} from "../tree";
import {methodEvidence} from "../rust-class";
import { freshId } from "./outline-writes";

type Context = Pick<CodeOutlinePlugin,
  "app" | "archives" | "archive" | "index" | "noteRevision" | "reader" | "store" |
  "tree" | "writes" | "archiveOnly" | "openIndexed" | "library">;

export function createOutlineForms(ctx: Context) {
  function rustMembers(view:EditorView,entry:Entry,ref?:Ref){
    const path=filePath(view);
    if(!path||!rustNode(entry))throw Error("请先保存并选择 Rust 类型或方法。");
    new RustMembersModal(ctx,view,{path,entry},ref).open();
  }
  function rustConvert(view:EditorView,entry:Entry){
    const path=filePath(view),tree=ctx.tree(view),n=tree.byId.get(entry.id);
    if(!n||!/\.rs$/i.test(entry.ref.path)||declaration(entry)||entry.kind&&entry.kind!=="block")
      throw Error("请选择普通 Rust 节点。");
    new RustConvertModal(ctx.app,ctx.store,tree,entry.id,value=>{
      if(path!==filePath(view))return false;
      const saved=ctx.writes.commit(view,tree,()=>tree.edit(n,value),entry.id,value.parentId,undefined,true,undefined,value);
      if(saved){ctx.index.clear();ctx.library.changed();}
      return saved;
    }).open();
  }
  function fromSelection(view: EditorView, entry: Entry, draft: RangeDraft, more: boolean,
    preserve: (commit: () => boolean) => boolean): boolean {
    const tree = ctx.tree(view);
    const n = tree.byId.get(entry.id);
    if (!n || n.entry.from !== entry.from || n.entry.ref.url !== entry.ref.url ||
        !sameFile(n.entry.ref,draft.ref) || !ctx.writes.unchanged(view,tree.text)) {
      new Notice("源码节点已变化，请重新选择。");
      return false;
    }
    if(draft.rustMember){rustMembers(view,n.entry,draft.ref);return true;}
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
    const initial: FormValue = {kind:draft.kind,parentId:"",ref:draft.ref,title:draft.title===label(draft.ref)?"":draft.title,note:draft.note,detail:"",lineNotes:new Map()};
    if(!more&&draft.mode==="child"&&draft.lines&&(!draft.kind||["call","flow","block"].includes(draft.kind))){
      try{
        const plan=inspectArchive(tree.text,draft.ref,draft.lines,tree.manual);
        const parent=plan.parents.find(p=>p.id===draft.parentId)??(!plan.ambiguous?plan.parents[0]:undefined);
        if(parent&&!plan.sameRange.length&&!plan.declarations.length){
          const result=archiveEdit(plan,initial,{parent:parent.id});
          return preserve(()=>ctx.writes.commit(view,tree,()=>result.changes,result.entry.id,parent.id,undefined,true));
        }
      }catch(e){new Notice(String(e));}
    }
    ctx.archive.archiveOnly(view,initial);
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
      const saved=ctx.writes.commit(view,tree,()=>[plan.change],plan.classId,plan.parentId,undefined,false,plan.parents,undefined,plan.rustMembers);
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
    }:undefined,form=>{
      const value={...form,detail:editor.merge(form.detail)};
      const after=applyText(tree.text,tree.edit(n,value)),next=new OutlineTree(after);
      tree.verifyProtected(next,{verifiedMembers:true,rustMethods:methodEvidence(value.classMembers)});
      const members=tree.verifyClassMembers(next,id,value);
      if(next.nodes.length!==tree.nodes.length+members.size||tree.nodes.some(old=>{
        const item=next.byId.get(old.entry.id);
        return !item||(item.parent?.entry.id||"")!==(old===n?value.parentId:old.parent?.entry.id||"");
      }))throw Error("请检查原节点及成员的归属。");
      const path=filePath(view);
      return {seed:{path,before:tree.text,after,exists:true,blocks:{},root:id,manual:tree.manual},
        write:async result=>{
          const final=new OutlineTree(result.after),parents=new Map<string,string>();
          for(const node of final.nodes)if(!tree.byId.has(node.entry.id))parents.set(node.entry.id,node.parent?.entry.id||"");
          if(filePath(view)!==path||!ctx.writes.commit(view,tree,()=>[{from:0,to:tree.text.length,insert:result.after}],
            id,value.parentId,undefined,false,parents,undefined,value.classMembers))
            throw Error("未保存，请检查原笔记后重新预览。");
          ctx.writes.placed(view,value,true);
          ctx.archives.remember(path,result.manual);
        }};
    });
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
    if(!after&&tree.blocked(line.from)){new Notice("此处是格式标记或受保护内容，请在大纲外添加源码。");return;}
    const ref=pastedUrl?parseRef(pastedUrl):null;
    const archive=ctx.archive.archiveContext(view,!!after);
    new OutlineModal(ctx.app,ctx.store,{ref:ref||undefined},false,[],()=>false,undefined,false,[],undefined,undefined,archive).openFor(view);
  }

  return { add, edit, convertClass, rustConvert, rustMembers, remove, fromSelection, changeStatus, annotate, renameOutline };
}
