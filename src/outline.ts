import { noteScope } from "./reading-state";
import { loadFolds, saveFolds, sectionFolds } from "./folds";
import { expanded, descendants, LinkedEntry, RangeDraft } from "./ranges";
import { readAnnotation, sameNotes } from "./annotations";
import { EditorState, Extension, Range, StateEffect, StateField } from "@codemirror/state";
import { Decoration, DecorationSet, EditorView, WidgetType } from "@codemirror/view";
import { parseHeader, Semantics, kinds } from "./kinds";
import { Style } from "./style";
import { App, Component, editorInfoField, editorLivePreviewField, MarkdownRenderer, setIcon } from "obsidian";
import { Ref, SourceStore, parseRef } from "./source";
import { expandedPosition, renderPreview, PreviewPosition } from "./preview";

export type Entry = Semantics & {
  id: string;
  title: string;
  note: string;
  style: Style;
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
  const lines = text.split("\n");
  for (const [i, line] of lines.entries()) {
    if (skip.has(i)) continue;
    if (i === 0 && line.trim() === "---") yaml = true;
    if (yaml) {
      skip.add(i);
      if (i > 0 && /^(---|\.\.\.)\s*$/.test(line)) yaml = false;
      continue;
    }
    if (!fence && /^\s+<!-- co-detail -->\s*$/.test(line)) {
      const indent = line.slice(0,line.indexOf("<"));
      const end = indent + "<!-- /co-detail -->";
      // A damaged marker must not hide the rest of the document.
      for (let j=i+1; j<lines.length; j++) {
        if (lines[j].trimEnd() === end) {
          for (let k=i; k<=j; k++) skip.add(k);
          break;
        }
        if (lines[j].trim() && !lines[j].startsWith(indent)) break;
      }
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
      id: m[5], title: m[2].replace(/\\([\[\]\\])/g, "$1"), ...parseHeader((m[4] || "").trim()), detail: "",
      ref, lineNotes:new Map(), indent: m[1], from: line.from, to: line.to,
    };
    const details: string[] = [];
    let detailIndent: string | undefined;
    let j = i + 1;
    const begin = /^(\s+)<!-- co-detail -->\s*$/.exec(lines[j]?.text || "");
    if (begin && width(begin[1]) > width(entry.indent)) {
      const end = begin[1] + "<!-- /co-detail -->";
      let k = j + 1;
      for (; k < lines.length && lines[k].text.trimEnd() !== end; k++) {
        if (lines[k].text && !lines[k].text.startsWith(begin[1])) break;
      }
      if (lines[k]?.text.trimEnd() === end) {
        detailIndent = begin[1];
        for (let n=j+1; n<k; n++) details.push(lines[n].text.slice(begin[1].length));
        entry.to = lines[k].to;
        j = k + 1;
      }
    }
    for (; j < lines.length; j++) {
      const child = /^(\s*)[-*+]\s+(.+?)\s*$/.exec(lines[j].text);
      if (!child || skip.has(j) || width(child[1]) <= width(entry.indent) ||
          (detailIndent !== undefined && detailIndent !== child[1]) ||
          /^\[[ xX-]\]\s/.test(child[2]) || /\^[\w-]+\s*$/.test(child[2])) break;
      detailIndent = child[1];
      const annotation = readAnnotation(child[2],ref);
      if (begin && !annotation) break;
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

type Toggle = { kind: "source" | "tree" | "detail" | "inline"; id: string };
type ViewState = {
  scope: string;
  inline: Set<string>;
  raw: Set<string>;
  lastSource: Set<string>;
  source: Set<string>;
  tree: Set<string>;
  detail: Set<string>;
  decorations: DecorationSet;
};
const toggle = StateEffect.define<Toggle>();
export const revealParents = StateEffect.define<string[]>();
export const allRows = StateEffect.define<"raw" | "outline" | "restoreSource" | "hideSource" | "expand" | "fold" | "details" | "hideDetails">();

const blockAction = StateEffect.define<{block:string; action:Parameters<typeof allRows.of>[0]}>();
type Row = { block:string; first: boolean; entry: Entry; depth: number; parent?: string; hasChildren: boolean; hidden: boolean };
export function rowsFor(entries: Entry[], folded: Set<string> = new Set()): Row[] {
  const rows: Row[] = [];
  const stack: Row[] = [];
  for (const entry of entries) {
    const prev = rows[rows.length - 1];
    // A blank line or unrelated Markdown ends the structured list.
    const first = !prev || entry.from > prev.entry.to + 1;
    if (first) stack.length = 0;
    while (stack.length && width(stack[stack.length - 1].entry.indent) >= width(entry.indent)) stack.pop();
    const parent = stack[stack.length - 1];
    if (parent) parent.hasChildren = true;
    const row: Row = {
      block:first ? entry.id : prev.block, first, entry, depth: stack.length, parent: parent?.entry.id,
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
  add: (view: EditorView, after?: Entry, top?: boolean, separate?:boolean) => void,
  remove?: (entry: Entry, view: EditorView) => void,
  annotate?: (entry: Entry, view: EditorView, line: number, text: string) => boolean,
  app?: App,
  extract?: (entry:Entry, view:EditorView, draft:RangeDraft, more:boolean,
    preserve:(commit:()=>boolean)=>boolean) => boolean,
  read?: (entry:Entry,view:EditorView)=>void,
  definition?: (owner:Entry,view:EditorView,call:Entry,link:boolean)=>void,
): Extension {
  const positions = new WeakMap<EditorView, Map<string,()=>PreviewPosition>>();
  const cleanup = new WeakMap<HTMLElement, () => void>();
  class OutlineWidget extends WidgetType {
    constructor(
      readonly scope: string,
      readonly row: Row,
      readonly sourceOpen: boolean,
      readonly treeClosed: boolean,
      readonly detailOpen: boolean,
      readonly markdown: string | null,
      readonly toolbarState: string,
      readonly children: LinkedEntry[],
      readonly inlineOnly: boolean,
      readonly collapsed: ReadonlySet<string>,
    ) { super(); }
    eq(other: OutlineWidget): boolean {
      return this.scope === other.scope && this.inlineOnly === other.inlineOnly && this.children.length === other.children.length && this.children.every((entry,i) => {
        const prior = other.children[i];
        return this.collapsed.has(entry.id)===other.collapsed.has(entry.id) && entry.kind===prior.kind && entry.target===prior.target && entry.id === prior.id && entry.from === prior.from && entry.ref.url === prior.ref.url &&
          entry.path === prior.path && entry.note === prior.note && sameNotes(entry.lineNotes,prior.lineNotes) &&
          entry.style.color === prior.style.color && entry.style.icon === prior.style.icon;
      }) && this.markdown === other.markdown && this.toolbarState === other.toolbarState &&
        this.row.entry.kind===other.row.entry.kind && this.row.entry.target===other.row.entry.target &&
        this.row.entry.style.icon === other.row.entry.style.icon && this.row.entry.style.color === other.row.entry.style.color &&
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
      const left = row.createDiv({ cls: depth ? "co-left co-child" : "co-left" });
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
          view.dispatch({effects: blockAction.of({block:this.row.block,action})});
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
        tool("新建独立大纲", "list-plus", () => add(view, entry, true, true), "co-new-outline");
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
      if(entry.kind) {left.dataset.kind=entry.kind;left.title=kinds[entry.kind].label;}
      left.dataset.color = entry.style.color;
      if (entry.style.icon !== "none") setIcon(left.createSpan({cls:"co-node-icon"}),entry.style.icon);
      const title = button(left, "co-title", entry.title, "切换源码预览", () => change("source"));
      title.setAttribute("aria-expanded", String(this.sourceOpen));
      title.title = entry.ref.repo + " · " + entry.ref.path + " · " + entry.ref.sha.slice(0, 8);
      const {markdown,unload}=noteRenderer(app,view);
      const editOnDoubleClick = (el:HTMLElement) => el.addEventListener("dblclick", e => {
        if ((e.target as Element).closest("a,button,input")) return;
        e.preventDefault(); e.stopPropagation(); edit(entry,view);
      });
      const note = row.createDiv({cls:"co-note",attr:{tabindex:"0",title:"双击编辑注释"}});
      if (entry.note) markdown(note,entry.note); else note.textContent = "添加注释";
      editOnDoubleClick(note);
      note.onkeydown = e => {
        if (e.target === note && e.key === "Enter") {e.preventDefault(); edit(entry,view);}
      };
      const actions = row.createDiv({ cls: "co-actions" });
      const extras = actions.createDiv({cls:"co-extras"});
      const sourceButton = button(actions, "co-source-toggle", "",
        this.sourceOpen ? "收起本节点源码" : "展开本节点源码", () => change("source"));
      setIcon(sourceButton, "code-xml");
      sourceButton.setAttribute("aria-expanded", String(this.sourceOpen));
      const link = actions.createEl("a", {
        cls: "co-ref", text: entry.ref.start === entry.ref.end ? `L${entry.ref.start}` : `L${entry.ref.start}–${entry.ref.end}`,
        attr: { href: entry.ref.url, target: "_blank", rel: "noopener noreferrer", title: "在 GitHub 打开" },
      });
      setIcon(link.createSpan(), "arrow-up-right");
      link.addEventListener("click", e => e.stopPropagation());
      if (entry.kind==="call" && definition) {
        const action=entry.target?"进入定义":"关联定义";
        const go=button(left,"co-call-target",action,action,()=>definition(entry,view,entry,false));
        go.title=entry.target?"进入定义 · "+entry.target:"关联已有节点或粘贴函数定义";
        if(entry.target)setIcon(button(extras,"co-action co-relink","","更改定义关联",()=>definition(entry,view,entry,true)),"link");
      }
      if (entry.detail) {
        const detail = button(extras, "co-action", "≡", this.detailOpen ? "隐藏详情" : "显示详情", () => change("detail"));
        setIcon(detail, "message-square-text");
        detail.setAttribute("aria-expanded", String(this.detailOpen));
      }
      setIcon(button(extras, "co-action", "+", "添加子节点", () => add(view, entry)), "plus");
      setIcon(button(extras, "co-action", "", "编辑节点", () => edit(entry, view)), "pencil");
      if (read) setIcon(button(extras,"co-action co-read","","进入函数阅读",()=>read(entry,view)),"book-open");
      if (remove) setIcon(button(extras, "co-action co-delete", "", "删除节点", () => remove(entry, view)), "trash-2");
      let dispose: (() => void) | undefined;
      if (this.sourceOpen) {
        const saved=positions.get(view)||new Map<string,()=>PreviewPosition>();
        positions.set(view,saved);
        const sections=sectionFolds(this.scope,entry,this.children);
        const key=this.scope+"@"+entry.id+"@"+entry.ref.url;
        const position=saved.get(key)?.() ?? {
          top:0,left:0,before:0,after:0,contextOpen:false,folded:sections.load(),
        };
        const preserve = (scroll:PreviewPosition, commit:()=>boolean,next=entry.ref) => {
          const target=this.scope+"@"+entry.id+"@"+next.url;
          const last=saved.get(target);
          const position=expandedPosition(scroll,entry.ref,next);
          saved.set(target,()=>position);
          const result=commit();
          if(!result) {
            if(last)saved.set(target,last);
            else saved.delete(target);
          }
          return result;
        };
        let current:(()=>PreviewPosition)|undefined;
        dispose = renderPreview(body, entry.ref, store, undefined, () => edit(entry, view), {
          editor:view,notes:entry.lineNotes, position,
          ready:(_nav,_code,read)=>{current=read;saved.set(key,read);},
          save:(line,text,scroll,owner) => preserve(scroll,()=>annotate?.(owner || entry,view,line,text) ?? false),
          ranges:extract ? {
            entry, children:this.children, onFold:sections.save, inlineOnly:this.inlineOnly, toggleLayout:()=>change("inline"),
            tree:{closed:this.collapsed,expand:ids=>view.dispatch({effects:revealParents.of([entry.id,...ids])})},
            edit:child=>edit(child,view),
            follow:definition?child=>definition(entry,view,child,false):undefined,
            locate:child=>{
              view.dispatch({effects:[revealParents.of([child.id,...this.children.find(e=>e.id===child.id)?.ancestors || [entry.id]]),
                EditorView.scrollIntoView(child.from,{y:"center"})]});
              view.requestMeasure({read:() => view.dom.querySelector<HTMLElement>('[data-co-id="' + child.id + '"]'),
                write:target=>target?.querySelector<HTMLElement>(".co-title")?.focus({preventScroll:true})});
            },
            apply:(draft,more,scroll)=>extract(entry,view,draft,more,commit=>preserve(scroll,commit,
              draft.mode==="expand" ? expanded(entry.ref,draft.ref) : entry.ref)),
          } : undefined,
        });
        const stop=dispose;
        dispose=()=>{
          if(current && saved.get(key)===current) {
            const pos=current();saved.set(key,()=>pos);
          }
          stop();
        };
      }
      if (this.detailOpen && entry.detail) {
        const detail = body.createDiv({ cls: "co-detail" });
        markdown(detail, entry.detail);
        editOnDoubleClick(detail);
      }
      cleanup.set(host, () => { dispose?.(); unload(); });
      return host;
    }
    destroy(dom: HTMLElement): void {
      cleanup.get(dom)?.();
      cleanup.delete(dom);
    }
    ignoreEvent(): boolean { return true; }
  }

  // A native Live Preview callout can extend past the closing detail marker
  // into the next list item. CM still paints the whole native widget if even
  // a single character of its range escapes a replacement. Give an outline
  // containing a callout one continuous replacement, including all newlines.
  // Other outlines retain per-row viewport rendering.
  class CalloutOutline extends WidgetType {
    constructor(readonly items: OutlineWidget[]) { super(); }
    eq(other: WidgetType): boolean {
      return other instanceof CalloutOutline && this.items.length === other.items.length &&
        this.items.every((item,i) => item.eq(other.items[i]));
    }
    toDOM(view: EditorView): HTMLElement {
      const root = document.createElement("div");
      root.className = "co-callout-outline";
      for (const item of this.items) root.appendChild(item.toDOM(view));
      return root;
    }
    updateDOM(root: HTMLElement, view: EditorView, previous?: WidgetType): boolean {
      // Reuse unaffected rows so toggling details does not reset scroll or
      // discard a pending line annotation in a different source preview.
      if (!(previous instanceof CalloutOutline) || root.children.length !== previous.items.length) return false;
      const old = new Map(previous.items.map((item,i) =>
        [item.row.entry.id, {item, dom:root.children[i] as HTMLElement}]));
      let next = root.firstElementChild;
      for (const item of this.items) {
        const prior = old.get(item.row.entry.id);
        if (prior && item.eq(prior.item)) {
          old.delete(item.row.entry.id);
          if (prior.dom !== next) root.insertBefore(prior.dom,next);
          next = prior.dom.nextElementSibling;
        } else {
          root.insertBefore(item.toDOM(view),next);
        }
      }
      for (const {item,dom} of old.values()) { item.destroy(dom); dom.remove(); }
      return true;
    }
    destroy(root: HTMLElement): void {
      this.items.forEach((item,i) => item.destroy(root.children[i] as HTMLElement));
    }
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
    const closed = (row:Row) => row.hasChildren && ui.tree.has(row.entry.id);
    const showSource = (row:Row) => !row.hidden && !closed(row) && ui.source.has(row.entry.id);
    const collapsed = new Set(rows.filter(closed).map(r=>r.entry.id));
    const linked = new Map<string,LinkedEntry[]>();
    const embedded = new Set<string>();
    if (extract && ui.source.size) {
      rows.forEach((row,index) => {
        const {entry}=row;
        if (embedded.has(entry.id) || !showSource(row)) return;
        const matches = descendants(rows,index);
        linked.set(entry.id,matches);
        if (ui.inline.has(entry.id)) for (const item of matches) embedded.add(item.id);
      });
    }
    for (let start = 0; start < rows.length;) {
      const block = rows[start].block;
      const raw = ui.raw.has(block);
      let detail = false, source = false, folded = false, restore = false, callout = false;
      let end = start;
      do {
        const row = rows[end++];
        const {id,detail:content} = row.entry;
        detail ||= ui.detail.has(id);
        source ||= ui.source.has(id);
        folded ||= closed(row);
        restore ||= ui.lastSource.has(id);
        callout ||= /^\s*>[ \t>]*\[!/m.test(content);
      } while (rows[end]?.block === block);
      const toolbar = [detail ? "details" : "",source ? "open" : "",folded ? "folded" : "",restore ? "restore" : ""].join(",");
      const items: OutlineWidget[] = [];
      for (let i = start; i < end; i++) {
        const row = rows[i], entry = row.entry;
        if (!raw) while (i+1 < end && (rows[i+1].hidden || embedded.has(rows[i+1].entry.id))) i++;
        const widget = new OutlineWidget(ui.scope, row, showSource(row), closed(row), ui.detail.has(entry.id),
          raw ? state.doc.sliceString(entry.from, entry.to) : null, row.first ? toolbar : "",linked.get(entry.id) || [],ui.inline.has(entry.id),collapsed);
        if (callout) items.push(widget);
        else ranges.push(Decoration.replace({block:true,widget}).range(entry.from,rows[i].entry.to));
      }
      if (callout) {
        ranges.push(Decoration.replace({block:true,widget:new CalloutOutline(items)})
          .range(rows[start].entry.from, rows[end-1].entry.to));
      }
      start = end;
    }
    return Decoration.set(ranges, true);
  }

  const scopeFor = (state:EditorState) => noteScope(app,state.field(editorInfoField,false)?.file?.path);
  function initial(state:EditorState,scope:string) {
    const ui = {scope,inline:new Set<string>(),raw:new Set<string>(),lastSource:new Set<string>(),
      source:new Set<string>(),tree:new Set<string>(),detail:new Set<string>()};
    loadFolds(scope,entriesFor(state),ui);
    return ui;
  }
  const field = StateField.define<ViewState>({
    create(state) {
      const ui = initial(state,scopeFor(state));
      return { ...ui, decorations: decorate(state, ui) };
    },
    update(value, tr) {
      const scope = scopeFor(tr.state);
      const loading = value.scope !== scope || (tr.docChanged && !tr.startState.doc.length);
      let changed = loading || tr.docChanged ||
        tr.startState.field(editorLivePreviewField, false) !== tr.state.field(editorLivePreviewField, false);
      if (!changed && !tr.effects.some(e => e.is(toggle) || e.is(allRows) || e.is(blockAction) || e.is(revealParents))) return value;
      const ui = loading ? initial(tr.state,scope) : {scope, inline:new Set(value.inline), raw: new Set(value.raw), lastSource: new Set(value.lastSource), source: new Set(value.source), tree: new Set(value.tree), detail: new Set(value.detail) };
      if (tr.docChanged && ui.tree.size) {
        // A parent promoted to a leaf has no arrow to reopen it.
        for (const row of rowsFor(entriesFor(tr.state))) if (!row.hasChildren) ui.tree.delete(row.entry.id);
      }
      for (const effect of tr.effects) {
        if (effect.is(revealParents)) {
          for (const id of effect.value.slice(1)) { ui.tree.delete(id); ui.inline.delete(id); }
          const block = rowsFor(entriesFor(tr.state)).find(r => effect.value[0] === r.entry.id)?.block;
          if (block) ui.raw.delete(block);
          changed = true;
        }
        if (effect.is(allRows) || effect.is(blockAction)) {
          changed = true;
          const block = effect.is(blockAction) ? effect.value.block : undefined;
          const action = effect.is(blockAction) ? effect.value.action : effect.value;
          const rows = rowsFor(entriesFor(tr.state)).filter(r => !block || r.block === block);
          const remember = rows.some(r => ui.source.has(r.entry.id));
          const parents = new Map(rows.map(r=>[r.entry.id,r.parent]));
          const restore = rows.some(r => ui.lastSource.has(r.entry.id));
          for (const row of rows) {
            const id = row.entry.id;
            switch (action) {
              case "raw": ui.raw.add(row.block); break;
              case "outline": ui.raw.delete(row.block); break;
              case "restoreSource":
                if (restore ? ui.lastSource.has(id) : row.first) {
                  ui.source.add(id);
                  for (let p:string|undefined=id; p; p=parents.get(p)) ui.tree.delete(p);
                }
                break;
              case "hideSource":
                if (remember) {
                  if (ui.source.has(id)) ui.lastSource.add(id); else ui.lastSource.delete(id);
                }
                ui.source.delete(id);
                break;
              case "expand": ui.tree.delete(id); ui.inline.delete(id); break;
              case "fold":
                if (!row.depth && row.hasChildren) ui.tree.add(id); else ui.tree.delete(id);
                break;
              case "details": if (row.entry.detail) ui.detail.add(id); break;
              case "hideDetails": ui.detail.delete(id); break;
            }
          }
        }
        if (!effect.is(toggle)) continue;
        const {kind,id} = effect.value;
        // A folded node can have a remembered open panel. Explicitly opening it
        // should reveal the panel in one click, whatever the remembered state.
        if (kind === "source" && ui.tree.delete(id)) ui.source.add(id);
        else if (!ui[kind].delete(id)) ui[kind].add(id);
        changed = true;
      }
      if (!changed) return value;
      return { ...ui, decorations: decorate(tr.state, ui) };
    },
    provide: f => EditorView.decorations.from(f, value => value.decorations),
  });
  const persist = EditorView.updateListener.of(update => {
    if (!update.transactions.some(tr => tr.effects.some(e =>
      e.is(toggle) || e.is(allRows) || e.is(blockAction) || e.is(revealParents)))) return;
    const ui = update.state.field(field);
    saveFolds(ui.scope,entriesFor(update.state),ui);
  });
  return [field, persist, EditorView.atomicRanges.of(view => view.state.field(field).decorations)];
}

export function noteRenderer(app:App|undefined,view:EditorView) {
  const sourcePath = view.state.field(editorInfoField,false)?.file?.path || "";
  let component: Component | undefined;
  const markdown = (el:HTMLElement, text:string) => {
    if (!app || !text) { el.textContent = text; return; }
    if (!component) { component = new Component(); component.load(); }
    el.addClass("markdown-rendered");
    void MarkdownRenderer.render(app,text,el,sourcePath,component).catch(() => {
      el.textContent = text;
    });
    el.addEventListener("click", e => {
      const link = (e.target as Element).closest<HTMLElement>("a.internal-link");
      const href = link?.dataset.href || link?.getAttribute("href");
      if (!href || e.defaultPrevented) return;
      e.preventDefault();
      e.stopPropagation();
      void app.workspace.openLinkText(href,sourcePath,e.metaKey || e.ctrlKey);
    });
  };
  return {markdown,unload:()=>component?.unload()};
}
