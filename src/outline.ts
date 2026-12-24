import { EditorState, Extension, Range, StateEffect, StateField } from "@codemirror/state";
import { Decoration, DecorationSet, EditorView, WidgetType } from "@codemirror/view";
import { editorLivePreviewField, setIcon } from "obsidian";
import { Ref, SourceStore, parseRef } from "./source";
import { renderPreview } from "./preview";

export type Entry = {
  id: string;
  title: string;
  note: string;
  detail: string;
  ref: Ref;
  indent: string;
  from: number;
  to: number;
};

const width = (s: string): number => {
  let n = 0;
  for (const ch of s) n += ch === "\t" ? 4 - n % 4 : 1;
  return n;
};

// Ignore frontmatter and fenced examples in both the parser and paste handler.
export function literalLines(text: string): Set<number> {
  const skip = new Set<number>();
  let fence: string | undefined;
  let yaml = false;
  for (const [i, line] of text.split("\n").entries()) {
    if (i === 0 && line.trim() === "---") yaml = true;
    if (yaml) {
      skip.add(i);
      if (i > 0 && /^(---|\.\.\.)\s*$/.test(line)) yaml = false;
      continue;
    }
    const marker = /^\s*(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      skip.add(i);
      if (marker && marker[1].startsWith(fence) && !marker[2].trim()) fence = undefined;
    } else if (marker) {
      fence = marker[1];
      skip.add(i);
    }
  }
  return skip;
}

/** Parse only complete, identified list items. Offsets refer to the original text. */
export function parseEntries(text: string): Entry[] {
  const lines: { text: string; from: number; to: number }[] = [];
  let pos = 0;
  for (const raw of text.split("\n")) {
    const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
    lines.push({ text: line, from: pos, to: pos + line.length });
    pos += raw.length + 1;
  }
  const entries: Entry[] = [];
  const ids = new Set<string>();
  const skip = literalLines(text);
  for (let i = 0; i < lines.length; i++) {
    if (skip.has(i)) continue;
    const line = lines[i];
    const m = /^(\s*)[-*+]\s+\[((?:\\.|[^\]\\\n])+)\]\((https:\/\/[^\s)]+)\)(?:\s+(.*?))?\s+\^(co-[A-Za-z0-9-]+)\s*$/.exec(line.text);
    if (!m || ids.has(m[5])) continue;
    const ref = parseRef(m[3]);
    if (!ref) continue;
    ids.add(m[5]);
    const entry: Entry = {
      id: m[5], title: m[2].replace(/\\([\[\]\\])/g, "$1"), note: (m[4] || "").trim(), detail: "",
      ref, indent: m[1], from: line.from, to: line.to,
    };
    const details: string[] = [];
    let detailIndent: string | undefined;
    let j = i + 1;
    for (; j < lines.length; j++) {
      const child = /^(\s*)[-*+]\s+(.+?)\s*$/.exec(lines[j].text);
      if (!child || skip.has(j) || width(child[1]) <= width(entry.indent) ||
          (detailIndent !== undefined && detailIndent !== child[1]) ||
          /^\[[ xX-]\]\s/.test(child[2]) || /\^[\w-]+\s*$/.test(child[2])) break;
      detailIndent = child[1];
      details.push(child[2]);
      entry.to = lines[j].to;
    }
    entry.detail = details.join("\n");
    entries.push(entry);
    i = j - 1;
  }
  return entries;
}

type Toggle = { kind: "source" | "tree" | "detail"; id: string };
type ViewState = {
  source: Set<string>;
  tree: Set<string>;
  detail: Set<string>;
  decorations: DecorationSet;
};
const toggle = StateEffect.define<Toggle>();
export const allRows = StateEffect.define<"hideSource" | "expand" | "fold" | "details" | "hideDetails">();

type Row = { first: boolean; entry: Entry; depth: number; parent?: string; hasChildren: boolean; hidden: boolean };
function rowsFor(entries: Entry[], folded: Set<string>): Row[] {
  const rows: Row[] = [];
  const stack: Row[] = [];
  for (const entry of entries) {
    const prev = rows[rows.length - 1];
    // A blank line or unrelated Markdown ends the structured list.
    if (prev && entry.from > prev.entry.to + 1) stack.length = 0;
    while (stack.length && width(stack[stack.length - 1].entry.indent) >= width(entry.indent)) stack.pop();
    const parent = stack[stack.length - 1];
    if (parent) parent.hasChildren = true;
    const row: Row = {
      first: rows.length === 0, entry, depth: stack.length, parent: parent?.entry.id,
      hasChildren: false, hidden: !!parent && (parent.hidden || folded.has(parent.entry.id)),
    };
    rows.push(row);
    stack.push(row);
  }
  return rows;
}

export function outlineExtension(
  store: SourceStore,
  edit: (entry: Entry, view: EditorView) => void,
  add: (view: EditorView, after?: Entry) => void,
): Extension {
  const cleanup = new WeakMap<HTMLElement, () => void>();
  class OutlineWidget extends WidgetType {
    constructor(
      readonly row: Row,
      readonly sourceOpen: boolean,
      readonly treeClosed: boolean,
      readonly detailOpen: boolean,
    ) { super(); }
    eq(other: OutlineWidget): boolean {
      return this.row.first === other.row.first && this.row.entry.id === other.row.entry.id &&
        this.row.entry.from === other.row.entry.from && this.row.entry.to === other.row.entry.to &&
        this.row.entry.title === other.row.entry.title && this.row.entry.note === other.row.entry.note &&
        this.row.entry.detail === other.row.entry.detail && this.row.entry.ref.url === other.row.entry.ref.url &&
        this.row.depth === other.row.depth && this.row.hasChildren === other.row.hasChildren &&
        this.sourceOpen === other.sourceOpen && this.treeClosed === other.treeClosed && this.detailOpen === other.detailOpen;
    }
    toDOM(view: EditorView): HTMLElement {
      const { entry, depth, hasChildren } = this.row;
      const host = document.createElement("div");
      host.className = "co-entry";
      host.style.setProperty("--co-depth", String(depth));
      host.dataset.coId = entry.id;
      const row = host.createDiv({ cls: "co-row" });
      const left = row.createDiv({ cls: "co-left" });
      const button = (parent: HTMLElement, cls: string, text: string, title: string, action: () => void): HTMLButtonElement => {
        const b = parent.createEl("button", { cls, text, attr: { type: "button", title, "aria-label": title } });
        b.addEventListener("mousedown", e => e.preventDefault());
        b.addEventListener("click", e => { e.preventDefault(); e.stopPropagation(); action(); });
        return b;
      };
      if (this.row.first) {
        const toolbar = host.createDiv({cls:"co-toolbar"});
        host.prepend(toolbar);
        const cmd = (label: string, action: "hideSource" | "fold" | "expand" | "details" | "hideDetails") =>
          button(toolbar, "co-tool", label, label, () => view.dispatch({effects: allRows.of(action)}));
        cmd("收起源码", "hideSource");
        cmd("折叠层级", "fold");
        cmd("展开层级", "expand");
        cmd("显示详情", "details");
        cmd("隐藏详情", "hideDetails");
        button(toolbar, "co-tool co-new", "＋ 添加源码", "在第一个节点后添加源码", () => add(view, entry));
      }
      const change = (kind: Toggle["kind"]) => view.dispatch({ effects: toggle.of({ kind, id: entry.id }) });
      if (hasChildren) {
        const arrow = button(left, "co-arrow", this.treeClosed ? "›" : "⌄", this.treeClosed ? "展开子树" : "折叠子树", () => change("tree"));
        setIcon(arrow, this.treeClosed ? "chevron-right" : "chevron-down");
        arrow.setAttribute("aria-expanded", String(!this.treeClosed));
      } else left.createSpan({ cls: "co-dot", text: "•" });
      const title = button(left, "co-title", entry.title, "切换源码预览", () => change("source"));
      title.setAttribute("aria-expanded", String(this.sourceOpen));
      title.title = entry.ref.repo + " · " + entry.ref.path + " · " + entry.ref.sha.slice(0, 8);
      const note = button(row, "co-note", entry.note || "添加注释", "双击编辑注释", () => {});
      note.addEventListener("dblclick", e => { e.preventDefault(); e.stopPropagation(); edit(entry, view); });
      note.addEventListener("click", e => { if (e.detail === 0) edit(entry, view); });
      const actions = row.createDiv({ cls: "co-actions" });
      const link = actions.createEl("a", {
        cls: "co-ref", text: entry.ref.start === entry.ref.end ? `L${entry.ref.start} ↗` : `L${entry.ref.start}–${entry.ref.end} ↗`,
        attr: { href: entry.ref.url, target: "_blank", rel: "noopener noreferrer", title: "在 GitHub 打开" },
      });
      link.addEventListener("click", e => e.stopPropagation());
      if (!entry.detail) actions.createSpan({cls:"co-slot"});
      if (entry.detail) {
        const detail = button(actions, "co-action", "≡", this.detailOpen ? "隐藏详情" : "显示详情", () => change("detail"));
        setIcon(detail, "message-square-text");
        detail.setAttribute("aria-expanded", String(this.detailOpen));
      }
      setIcon(button(actions, "co-action", "+", "添加源码", () => add(view, entry)), "plus");
      if (this.detailOpen && entry.detail) {
        const detail = host.createDiv({ cls: "co-detail", text: entry.detail });
        detail.addEventListener("dblclick", () => edit(entry, view));
      }
      if (this.sourceOpen) {
        cleanup.set(host, renderPreview(host, entry.ref, store));
      }
      return host;
    }
    destroy(dom: HTMLElement): void {
      cleanup.get(dom)?.();
      cleanup.delete(dom);
    }
    ignoreEvent(): boolean { return true; }
  }

  const parsed = new WeakMap<EditorState["doc"], Entry[]>();
  function entriesFor(state: EditorState) {
    let entries = parsed.get(state.doc);
    if (!entries) {
      const text = state.doc.toString();
      entries = text.includes("^co-") ? parseEntries(text) : [];
      parsed.set(state.doc, entries);
    }
    return entries;
  }

  function decorate(state: EditorState, ui: Omit<ViewState, "decorations">): DecorationSet {
    if (!state.field(editorLivePreviewField, false)) return Decoration.none;
    const rows = rowsFor(entriesFor(state), ui.tree);
    const ranges: Range<Decoration>[] = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i], entry = row.entry;
      // Cover a collapsed subtree with its parent's one block. Individual
      // zero-content widgets would still allocate a DOM node for every child.
      while (rows[i + 1]?.hidden) i++;
      const widget = new OutlineWidget(row, ui.source.has(entry.id), ui.tree.has(entry.id), ui.detail.has(entry.id));
      ranges.push(Decoration.replace({ block: true, widget }).range(entry.from, rows[i].entry.to));
    }
    return Decoration.set(ranges, true);
  }

  const field = StateField.define<ViewState>({
    create(state) {
      const ui = { source: new Set<string>(), tree: new Set<string>(), detail: new Set<string>() };
      return { ...ui, decorations: decorate(state, ui) };
    },
    update(value, tr) {
      let changed = tr.docChanged ||
        tr.startState.field(editorLivePreviewField, false) !== tr.state.field(editorLivePreviewField, false);
      if (!changed && !tr.effects.some(e => e.is(toggle) || e.is(allRows))) return value;
      const ui = { source: new Set(value.source), tree: new Set(value.tree), detail: new Set(value.detail) };
      for (const effect of tr.effects) {
        if (effect.is(allRows)) {
          changed = true;
          switch (effect.value) {
            case "hideSource": ui.source.clear(); break;
            case "expand": ui.tree.clear(); break;
            case "fold": ui.tree = new Set(rowsFor(entriesFor(tr.state), new Set())
              .filter(r => r.depth === 0 && r.hasChildren).map(r => r.entry.id)); break;
            case "details": ui.detail = new Set(entriesFor(tr.state).filter(e => e.detail).map(e => e.id)); break;
            case "hideDetails": ui.detail.clear(); break;
          }
        }
        if (!effect.is(toggle)) continue;
        const set = ui[effect.value.kind];
        if (set.has(effect.value.id)) set.delete(effect.value.id); else set.add(effect.value.id);
        changed = true;
      }
      if (!changed) return value;
      return { ...ui, decorations: decorate(tr.state, ui) };
    },
    provide: f => EditorView.decorations.from(f, value => value.decorations),
  });
  return [field, EditorView.atomicRanges.of(view => view.state.field(field).decorations)];
}
