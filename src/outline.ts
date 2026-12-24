import { readAnnotation, sameNotes } from "./annotations";
import { EditorState, Extension, Range, StateEffect, StateField } from "@codemirror/state";
import { Decoration, DecorationSet, EditorView, WidgetType } from "@codemirror/view";
import { editorLivePreviewField, setIcon } from "obsidian";
import { Ref, SourceStore, parseRef } from "./source";
import { renderPreview, PreviewPosition } from "./preview";

export type Entry = {
  id: string;
  title: string;
  note: string;
  detail: string;
  lineNotes: Map<number,string>;
  ref: Ref;
  indent: string;
  from: number;
  to: number;
};

export const width = (s: string): number => {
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
      ref, lineNotes:new Map(), indent: m[1], from: line.from, to: line.to,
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
      const annotation = readAnnotation(child[2],ref);
      if (annotation && !entry.lineNotes.has(annotation[0])) entry.lineNotes.set(...annotation);
      else details.push(child[2]);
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
  raw: boolean;
  lastSource: Set<string>;
  source: Set<string>;
  tree: Set<string>;
  detail: Set<string>;
  decorations: DecorationSet;
};
const toggle = StateEffect.define<Toggle>();
export const revealParents = StateEffect.define<string[]>();
export const allRows = StateEffect.define<"raw" | "outline" | "restoreSource" | "hideSource" | "expand" | "fold" | "details" | "hideDetails">();

type Row = { first: boolean; entry: Entry; depth: number; parent?: string; hasChildren: boolean; hidden: boolean };
export function rowsFor(entries: Entry[], folded: Set<string> = new Set()): Row[] {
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
  add: (view: EditorView, after?: Entry, top?: boolean) => void,
  remove?: (entry: Entry, view: EditorView) => void,
  annotate?: (entry: Entry, view: EditorView, line: number, text: string) => boolean,
): Extension {
  const positions = new WeakMap<EditorView, {id:string; position:PreviewPosition}>();
  const cleanup = new WeakMap<HTMLElement, () => void>();
  class OutlineWidget extends WidgetType {
    constructor(
      readonly row: Row,
      readonly sourceOpen: boolean,
      readonly treeClosed: boolean,
      readonly detailOpen: boolean,
      readonly markdown: string | null,
      readonly toolbarState: string,
    ) { super(); }
    eq(other: OutlineWidget): boolean {
      return this.markdown === other.markdown && this.toolbarState === other.toolbarState &&
        this.row.first === other.row.first && this.row.entry.id === other.row.entry.id &&
        this.row.entry.from === other.row.entry.from && this.row.entry.to === other.row.entry.to &&
        this.row.entry.title === other.row.entry.title && this.row.entry.note === other.row.entry.note &&
        sameNotes(this.row.entry.lineNotes,other.row.entry.lineNotes) &&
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
      const body = host.createDiv({cls: "co-body"});
      const row = body.createDiv({ cls: this.sourceOpen ? "co-row co-open" : "co-row" });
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
        const [details, hasSource, folded, canRestore] = this.toolbarState.split(",");
        const raw = this.markdown !== null;
        const tool = (label: string, icon: string, action: () => void, cls = "") => {
          const b = button(toolbar, "co-tool " + cls, "", label, action);
          setIcon(b.createSpan(), icon);
          b.createSpan({cls:"co-tool-label", text:label});
          return b;
        };
        const select = (action: Parameters<typeof allRows.of>[0]) => () =>
          view.dispatch({effects: allRows.of(action)});
        tool("大纲", "list", select("outline"), "co-tab").setAttribute("aria-pressed", String(!raw));
        tool("Markdown", "file-code-2", select("raw"), "co-tab").setAttribute("aria-pressed", String(raw));
        toolbar.createSpan({cls:"co-spacer"});
        if (!raw) {
          tool(details ? "隐藏详情" : "显示详情", "message-square-text",
            select(details ? "hideDetails" : "details"), "co-icon").setAttribute("aria-pressed", String(!!details));
          tool(hasSource ? "收起源码" : canRestore ? "恢复源码" : "预览首项",
            "code-xml", select(hasSource ? "hideSource" : "restoreSource"));
          toolbar.createSpan({cls:"co-separator"});
          tool(folded ? "展开层级" : "折叠层级", "layers", select(folded ? "expand" : "fold"));
        }
        tool("添加源码", "plus", () => add(view, entry, true), "co-new");
      }
      if (this.markdown !== null) {
        body.replaceChildren();
        body.createEl("pre", {cls:"co-markdown", text:this.markdown});
        return host;
      }
      for (let i = 0; i < Math.min(depth, 8); i++) {
        const guide = body.createSpan({cls:"co-guide"});
        guide.style.setProperty("--co-i", String(i));
        guide.setAttribute("aria-hidden", "true");
      }
      const change = (kind: Toggle["kind"]) => view.dispatch({ effects: toggle.of({ kind, id: entry.id }) });
      if (hasChildren) {
        const arrow = button(left, "co-arrow", this.treeClosed ? "›" : "⌄", this.treeClosed ? "展开子树" : "折叠子树", () => change("tree"));
        setIcon(arrow, this.treeClosed ? "chevron-right" : "chevron-down");
        arrow.setAttribute("aria-expanded", String(!this.treeClosed));
      } else left.createSpan({ cls: "co-dot" });
      const title = button(left, "co-title", entry.title, "切换源码预览", () => change("source"));
      title.setAttribute("aria-expanded", String(this.sourceOpen));
      title.title = entry.ref.repo + " · " + entry.ref.path + " · " + entry.ref.sha.slice(0, 8);
      const note = button(row, "co-note", entry.note || "添加注释", "双击编辑注释", () => {});
      note.addEventListener("dblclick", e => { e.preventDefault(); e.stopPropagation(); edit(entry, view); });
      note.addEventListener("click", e => { if (e.detail === 0) edit(entry, view); });
      const actions = row.createDiv({ cls: "co-actions" });
      const extras = actions.createDiv({cls:"co-extras"});
      const link = actions.createEl("a", {
        cls: "co-ref", text: entry.ref.start === entry.ref.end ? `L${entry.ref.start}` : `L${entry.ref.start}–${entry.ref.end}`,
        attr: { href: entry.ref.url, target: "_blank", rel: "noopener noreferrer", title: "在 GitHub 打开" },
      });
      setIcon(link.createSpan(), "arrow-up-right");
      link.addEventListener("click", e => e.stopPropagation());
      if (entry.detail) {
        const detail = button(extras, "co-action", "≡", this.detailOpen ? "隐藏详情" : "显示详情", () => change("detail"));
        setIcon(detail, "message-square-text");
        detail.setAttribute("aria-expanded", String(this.detailOpen));
      }
      setIcon(button(extras, "co-action", "+", "添加子节点", () => add(view, entry)), "plus");
      setIcon(button(extras, "co-action", "", "编辑节点", () => edit(entry, view)), "pencil");
      if (remove) setIcon(button(extras, "co-action co-delete", "", "删除节点", () => remove(entry, view)), "trash-2");
      if (this.sourceOpen) {
        const last = positions.get(view);
        const position = last?.id === entry.id ? last.position : undefined;
        if (position) positions.delete(view);
        cleanup.set(host, renderPreview(body, entry.ref, store, undefined, () => edit(entry, view), {
          notes:entry.lineNotes, position,
          save:(line,text,scroll) => {
            positions.set(view,{id:entry.id,position:scroll});
            try { return annotate?.(entry,view,line,text) ?? false; }
            finally { positions.delete(view); }
          },
        }));
      }
      if (this.detailOpen && entry.detail) {
        const detail = body.createDiv({ cls: "co-detail", text: entry.detail });
        detail.addEventListener("dblclick", () => edit(entry, view));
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
    const rows = rowsFor(entriesFor(state), ui.raw ? new Set() : ui.tree);
    const toolbarState = [ui.detail.size ? "details" : "", ui.source.size ? "open" : "",
      ui.tree.size ? "folded" : "", ui.lastSource.size ? "restore" : ""].join(",");
    const ranges: Range<Decoration>[] = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i], entry = row.entry;
      // Cover a collapsed subtree with its parent's one block. Individual
      // zero-content widgets would still allocate a DOM node for every child.
      while (rows[i + 1]?.hidden) i++;
      const widget = new OutlineWidget(row, ui.source.has(entry.id), ui.tree.has(entry.id), ui.detail.has(entry.id),
        ui.raw ? state.doc.sliceString(entry.from, entry.to) : null, row.first ? toolbarState : "");
      ranges.push(Decoration.replace({ block: true, widget }).range(entry.from, rows[i].entry.to));
    }
    return Decoration.set(ranges, true);
  }

  const field = StateField.define<ViewState>({
    create(state) {
      const ui = { raw: false, lastSource: new Set<string>(), source: new Set<string>(), tree: new Set<string>(), detail: new Set<string>() };
      return { ...ui, decorations: decorate(state, ui) };
    },
    update(value, tr) {
      let changed = tr.docChanged ||
        tr.startState.field(editorLivePreviewField, false) !== tr.state.field(editorLivePreviewField, false);
      if (!changed && !tr.effects.some(e => e.is(toggle) || e.is(allRows) || e.is(revealParents))) return value;
      const ui = { raw: value.raw, lastSource: new Set(value.lastSource), source: new Set(value.source), tree: new Set(value.tree), detail: new Set(value.detail) };
      for (const effect of tr.effects) {
        if (effect.is(revealParents)) {
          for (const id of effect.value) ui.tree.delete(id);
          ui.raw = false;
          changed = true;
        }
        if (effect.is(allRows)) {
          changed = true;
          switch (effect.value) {
            case "raw": ui.raw = true; break;
            case "outline": ui.raw = false; break;
            case "restoreSource": {
              const entries = entriesFor(tr.state);
              ui.source = new Set(entries.filter(e => ui.lastSource.has(e.id)).map(e => e.id));
              if (!ui.source.size && entries.length) ui.source.add(entries[0].id);
              break;
            }
            case "hideSource":
              if (ui.source.size) ui.lastSource = new Set(ui.source);
              ui.source.clear();
              break;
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
