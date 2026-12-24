import { editorLivePreviewField, MarkdownView, Notice, Plugin } from "obsidian";
import { EditorView } from "@codemirror/view";
import { Transaction } from "@codemirror/state";
import { isolateHistory } from "@codemirror/commands";
import { allRows, Entry, literalLines, outlineExtension, parseEntries } from "./outline";
import { FormValue, OutlineModal } from "./modal";
import { parseRef, SourceStore } from "./source";

const width = (s: string): number => {
  let n = 0;
  for (const c of s) n += c === "\t" ? 4 - n % 4 : 1;
  return n;
};

function format(value: FormValue, id: string, indent: string, bullet = "-"): string {
  const escaped = value.title.replace(/[\\\[\]]/g, "\\$&");
  const line = indent + bullet + " [" + escaped + "](" + value.ref.url + ")" +
    (value.note ? " " + value.note : "") + " ^" + id;
  const unit = indent.includes("\t") ? "\t" : "  ";
  return line + (value.detail ? "\n" + value.detail.split("\n").map(s => indent + unit + "- " + s).join("\n") : "");
}

function freshId(entries: Entry[]): string {
  const used = new Set(entries.map(e => e.id));
  let id: string;
  do {
    const bytes = new Uint8Array(6);
    if (typeof crypto !== "undefined" && crypto.getRandomValues) crypto.getRandomValues(bytes);
    else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    id = "co-" + Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
  } while (used.has(id));
  return id;
}

export default class CodeOutlinePlugin extends Plugin {
  private store = new SourceStore();

  onload(): void {
    this.registerEditorExtension([
      outlineExtension(this.store, (entry, view) => this.edit(view, entry), (view, after) => this.add(view, after)),
      EditorView.domEventHandlers({
        paste: (event, view) => {
          if (!view.state.field(editorLivePreviewField, false)) return false;
          const selection = view.state.selection;
          if (selection.ranges.length !== 1 || !selection.main.empty) return false;
          const line = view.state.doc.lineAt(selection.main.head);
          if (line.text.trim() || view.state.readOnly) return false;
          const raw = event.clipboardData?.getData("text/plain") || "";
          const ref = parseRef(raw.trim());
          if (!ref || literalLines(view.state.doc.toString()).has(line.number - 1)) return false;
          event.preventDefault();
          this.add(view, undefined, ref.url);
          return true;
        },
      }),
    ]);
    const active = () => {
      const md = this.app.workspace.getActiveViewOfType(MarkdownView);
      const view = md && (md.editor as unknown as { cm?: EditorView }).cm;
      if (!view) { new Notice("请先打开 Markdown 笔记"); return; }
      if (md?.getMode() !== "source" || view.state.readOnly) { new Notice("请先切换到编辑视图"); return; }
      return view;
    };
    const open = () => { const view = active(); if (view) this.add(view); };
    for (const [id, name, action] of [
      ["collapse-source", "收起全部源码", "hideSource"],
      ["collapse-tree", "折叠到顶层", "fold"],
      ["expand-tree", "展开全部层级", "expand"],
      ["show-details", "显示全部详细注释", "details"],
      ["hide-details", "收起全部详细注释", "hideDetails"]
    ] as const) {
      this.addCommand({ id, name, callback: () => active()?.dispatch({effects: allRows.of(action)}) });
    }
    this.addRibbonIcon("list-tree", "添加源码", open);
    this.addCommand({ id: "add-source", name: "添加源码", callback: open });
    this.addCommand({ id: "clear-source-cache", name: "清除源码缓存", callback: () => {
      void this.store.clear().then(() => new Notice("源码缓存已清除"), () => new Notice("本地缓存清除失败，请重试"));
    } });
  }

  onunload(): void { this.store.close(); }

  private unchanged(view: EditorView, snapshot: string): boolean {
    if (view.dom.isConnected && !view.state.readOnly && view.state.doc.toString() === snapshot) return true;
    new Notice("笔记已变化，请重新打开后再保存");
    return false;
  }

  private edit(view: EditorView, entry: Entry): void {
    const snapshot = view.state.doc.toString();
    const current = parseEntries(snapshot).find(e => e.id === entry.id && e.from === entry.from);
    if (!current) { new Notice("节点已变化，请重新打开"); return; }
    new OutlineModal(this.app, this.store, {
      ref: current.ref, title: current.title, note: current.note, detail: current.detail,
    }, true, false, value => {
      if (!this.unchanged(view, snapshot)) return false;
      const bullet = /^\s*([-*+])\s+/.exec(snapshot.slice(current.from))?.[1] || "-";
      const original = snapshot.slice(current.from, current.to);
      const oldBreak = original.indexOf("\n");
      const formatted = format(value, current.id, current.indent, bullet);
      const newBreak = formatted.indexOf("\n");
      const sameHeader = value.ref.url === current.ref.url && value.title === current.title && value.note === current.note;
      const header = sameHeader ? original.slice(0, oldBreak < 0 ? undefined : oldBreak) :
        formatted.slice(0, newBreak < 0 ? undefined : newBreak);
      const details = value.detail === current.detail
        ? (oldBreak < 0 ? "" : original.slice(oldBreak))
        : (newBreak < 0 ? "" : formatted.slice(newBreak));
      const insert = header + details;
      view.dispatch({
        changes: { from: current.from, to: current.to, insert },
        annotations: [Transaction.userEvent.of("input.outline"), isolateHistory.of("full")],
      });
      return true;
    }).open();
  }

  private add(view: EditorView, after?: Entry, pastedUrl?: string): void {
    const snapshot = view.state.doc.toString();
    const entries = parseEntries(snapshot);
    const line = view.state.doc.lineAt(view.state.selection.main.head);
    if (!after && literalLines(snapshot).has(line.number - 1)) { new Notice("请在代码块或属性之外插入源码"); return; }
    const target = after ? entries.find(e => e.id === after.id && e.from === after.from) :
      (!pastedUrl ? entries.find(e => e.from <= line.from && e.to >= line.from) : undefined);
    if (after && !target) { new Notice("节点已变化，请重新添加"); return; }
    const ref = pastedUrl ? parseRef(pastedUrl) : null;
    new OutlineModal(this.app, this.store, ref ? { ref } : {}, false, !!target, (value, again) => {
      if (!this.unchanged(view, snapshot)) return false;
      const id = freshId(entries);
      let from: number, to: number, insert: string;
      if (target) {
        let last = target;
        if (value.relation === "sibling") {
          for (const next of entries.slice(entries.indexOf(target) + 1)) {
            if (snapshot.slice(last.to, next.from) !== "\n" || width(next.indent) <= width(target.indent)) break;
            last = next;
          }
        }
        const indent = target.indent + (value.relation === "child" ? (target.indent.includes("\t") ? "\t" : "  ") : "");
        from = to = last.to;
        insert = "\n" + format(value, id, indent);
      } else if (!line.text.trim()) {
        from = line.from; to = line.to;
        insert = format(value, id, line.text);
      } else {
        from = to = line.to;
        const indent = /^(\s*)[-*+]\s+/.exec(line.text)?.[1] || "";
        insert = "\n" + format(value, id, indent);
      }
      view.dispatch({
        changes: { from, to, insert },
        annotations: [Transaction.userEvent.of("input.outline"), isolateHistory.of("full")],
      });
      if (again) {
        const next = parseEntries(view.state.doc.toString()).find(e => e.id === id);
        setTimeout(() => { if (view.dom.isConnected) this.add(view, next); }, 0);
      }
      return true;
    }).open();
  }
}
