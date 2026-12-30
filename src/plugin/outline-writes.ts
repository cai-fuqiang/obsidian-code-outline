import { isolateHistory } from "@codemirror/commands";
import { Transaction } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { Notice } from "obsidian";
import { correctedMarker, declaration, declarationMarker, hasDeclaration } from "../declarations";
import { filePath } from "../definitions";
import type { FormValue } from "../modal";
import { revealParents } from "../outline";
import { methodEvidence, type ClassMember } from "../rust-class";
import type { Ref } from "../source";
import type { SplitContext } from "../split-outline";
import { OutlineTree } from "../tree";
import { definitionNode, identicalRange } from "../vault-index";
import type CodeOutlinePlugin from "../main";

export function freshId(used: ReadonlyMap<string, unknown>): string {
  let id: string;
  do {
    const bytes = new Uint8Array(6);
    if (typeof crypto !== "undefined" && crypto.getRandomValues) crypto.getRandomValues(bytes);
    else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    id = "co-" + Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
  } while (used.has(id));
  return id;
}

type Context = Pick<CodeOutlinePlugin,
  "index" | "orders" | "reader">;

export function createOutlineWrites(ctx: Context) {
  function unchanged(view: EditorView, snapshot: string): boolean {
    if (view.dom.isConnected && !view.state.readOnly && view.state.doc.toString() === snapshot) return true;
    new Notice("笔记已变化，请重新打开后再保存");
    return false;
  }

  function commit(view: EditorView, tree: OutlineTree, build: () => ReturnType<OutlineTree["edit"]>,
    id: string, parentId: string, deleting?: "only" | "subtree", keepPosition = false, reassigned?: ReadonlyMap<string,string>, form?:FormValue,rustMembers?:ClassMember[]): boolean {
    if (!unchanged(view, tree.text)) return false;
    try {
      const edits = view.state.changes(build());
      const next = new OutlineTree(edits.apply(view.state.doc).toString());
      const verifiedMembers=!!rustMembers||!!form?.classMembers?.length||!!reassigned&&next.byId.get(id)?.entry.kind==="class";
      tree.verifyProtected(next,{verifiedMembers,rustMethods:methodEvidence(rustMembers??form?.classMembers),path:filePath(view)});
      const current = tree.byId.get(id);
      const expected = new Map<string,string>();
      for (const node of tree.nodes) {
        if (deleting && current && (node === current ||
            (deleting === "subtree" && node.index > current.index && node.index <= current.index + current.count))) continue;
        const retained=next.byId.get(node.entry.id)?.entry;
        const metadata=node.entry.id===id&&form?.kind==="struct"&&form.declaration&&!hasDeclaration(node.entry)
          ? [...node.entry.unknownMetadata,declarationMarker(form.declaration,form.ref).trim()]
          : retained&&hasDeclaration(node.entry)&&retained.ref.url!==node.entry.ref.url
          ? node.entry.unknownMetadata.map(token=>correctedMarker(node.entry,retained.ref,token)).filter(Boolean)
          : node.entry.unknownMetadata;
        if (retained && (retained.unknownMetadata.length!==metadata.length ||
          retained.unknownMetadata.some((raw,i)=>raw!==metadata[i]))) {
          throw Error("操作会改变未知元数据，已取消。");
        }
        const parent = deleting === "only" && node.parent === current ? current?.parent : node.parent;
        expected.set(node.entry.id, parent?.entry.id || "");
      }
      if (!deleting) expected.set(id, parentId);
      for(const field of form?.fields||[]){
        const child=next.byId.get(field.id);
        if(expected.has(field.id)||!child||child.entry.unsafeMetadata||declaration(child.entry)?.field!==field.field)
          throw Error("字段无法安全写入，请检查字段名和说明。");
        expected.set(field.id,id);
      }
      tree.verifyClassMembers(next,id,form).forEach((parent,child)=>expected.set(child,parent));
      reassigned?.forEach((parent,child) => expected.set(child,parent));
      // Validate the resulting Markdown before touching the editor. In a mixed
      // list, changing one indent must never silently adopt unrelated siblings.
      if (expected.size !== next.nodes.length || next.nodes.some(n => expected.get(n.entry.id) !== (n.parent?.entry.id || "")))
        throw Error("操作会改变其他节点的归属，请检查列表缩进或重复的块 ID。");
      const focus = next.byId.get(id);
      const ancestors: string[] = [];
      for (let parent = focus?.parent; parent; parent = parent.parent) ancestors.push(parent.entry.id);
      view.dispatch({
        changes:edits,
        effects:focus && !keepPosition && ctx.reader?.view!==view ? [revealParents.of([id,...ancestors]), EditorView.scrollIntoView(focus.entry.from,{y:"nearest"})] : [],
        annotations:[Transaction.userEvent.of(deleting ? "delete.outline" : "input.outline"), isolateHistory.of("full")]
      });
      return true;
    } catch (err) {
      new Notice(err instanceof Error ? err.message : "未能更新大纲");
      return false;
    }
  }

  function tree(view:EditorView) {
    return new OutlineTree(view.state.doc.toString(),ctx.orders.settings(ctx.orders.scope(view)).manual);
  }

  function placed(view:EditorView,value:FormValue,saved:boolean) {
    if(saved && value.placement)ctx.orders.manual(view,value.parentId,value.placement.at!=="auto");
    return saved;
  }

  function splitContext(view:EditorView,tree:OutlineTree):SplitContext {
    const path=filePath(view);
    return {tree,save:(id,title)=>{
      if(filePath(view)!==path){new Notice("笔记已切换，请重新打开。");return false;}
      return commit(view,tree,()=>tree.splitOutline(id,title),id,"");
    }};
  }

  async function duplicates(view:EditorView,ref:Ref) {
    return (await ctx.index.refresh(view)).nodes.filter(n=>definitionNode(n.entry) && identicalRange(n.entry.ref,ref)).map(n=>({path:n.path,title:n.entry.title}));
  }

  return { tree, unchanged, commit, placed, splitContext, duplicates };
}
