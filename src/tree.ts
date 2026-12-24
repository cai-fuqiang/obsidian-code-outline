import { kindStyle, typeMarker } from "./kinds";
import { contains, label, RangeDraft, sections } from "./ranges";
import { styleMarker } from "./style";
import { encodeAnnotation, readAnnotation, sameNotes } from "./annotations";
import { Entry, parseEntries, rowsFor, width } from "./outline";
import type { FormValue, ParentOption } from "./modal";

type Change = { from: number; to: number; insert: string };
type Line = { from: number; to: number; text: string };
type Node = {
  block: string;
  entry: Entry;
  parent?: Node;
  depth: number;
  firstChild?: Node;
  end: number;
  index: number;
  count: number;
};

function retab(text: string, old: string, next: string): string {
  if (old === next) return text;
  return text.split("\n").map(line => {
    if (!line) return "";
    if (!line.startsWith(old)) throw Error("缩进不一致，请先在源码模式整理这段列表。");
    return next + line.slice(old.length);
  }).join("\n");
}

function nodeText(value: FormValue, id: string, indent: string, original?: string, current?: Entry): string {
  const title = value.title.replace(/[\\[\]]/g, "\\$&");
  const bullet = original?.match(/^\s*([-*+])\s+/)?.[1] || "-";
  const [oldHeader, ...oldDetails] = original?.split("\n") || [];
  const style=value.style || kindStyle(value.kind);
  const custom=styleMarker(style)!==styleMarker(kindStyle(value.kind));
  const unchanged = current && current.kind===value.kind && current.target===value.target && value.title === current.title && value.note === current.note && value.ref.url === current.ref.url &&
    styleMarker(style) === styleMarker(current.style);
  const header = unchanged ? oldHeader : indent + bullet + " [" + title + "](" + value.ref.url + ")" +
    (value.note ? " " + value.note : "") + (custom?styleMarker(style,true):"") + typeMarker(value) + " ^" + id;
  const notes = value.lineNotes;
  if (current && current.detail === value.detail && sameNotes(notes, current.lineNotes))
    return [header, ...oldDetails].join("\n");
  const childIndent = oldDetails[0]?.match(/^\s*/)?.[0] ?? indent + (indent.includes("\t") ? "\t" : "  ");
  const prefix = childIndent + "- ";
  const details = value.detail === current?.detail
    ? oldDetails[0]?.trim() === "<!-- co-detail -->"
      ? oldDetails.slice(0,oldDetails.findIndex(line => line.trim() === "<!-- /co-detail -->")+1)
      : oldDetails.filter(s => !readAnnotation(s.replace(/^\s*[-*+]\s+/, ""),current.ref))
    : value.detail ? ["<!-- co-detail -->", ...value.detail.split("\n"), "<!-- /co-detail -->"]
      .map(line => line ? childIndent + line : "") : [];
  const annotations = [...notes].sort(([a],[b])=>a-b)
    .map(([line,text]) => prefix + encodeAnnotation(value.ref,line,text));
  return [header,...details,...annotations].join("\n");
}

/** The editor and mutation code share exactly the same contiguous-list boundaries. */
export class OutlineTree {
  readonly nodes: Node[] = [];
  readonly byId = new Map<string, Node>();

  constructor(readonly text: string) {
    for (const row of rowsFor(parseEntries(text))) {
      const parent = row.parent ? this.byId.get(row.parent) : undefined;
      const n: Node = {block:row.block,entry:row.entry, parent, depth:row.depth, index:this.nodes.length, end:row.entry.to, count:0};
      this.nodes.push(n);
      this.byId.set(row.entry.id,n);
      if (parent) parent.firstChild ??= n;
    }
    for (let i = this.nodes.length - 1; i >= 0; i--) {
      const n = this.nodes[i];
      if (n.parent) {
        n.parent.end = Math.max(n.parent.end,n.end);
        n.parent.count += n.count + 1;
      }
    }
  }

  parents(exclude?: Node, block = exclude?.block): ParentOption[] {
    const names: string[] = [];
    const result: ParentOption[] = [];
    for (const n of this.nodes) {
      if (block && block !== n.block) continue;
      if (exclude && n.index >= exclude.index && n.index <= exclude.index + exclude.count) continue;
      names.length = n.depth;
      names.push(n.entry.title);
      const {id,title,ref} = n.entry;
      result.push({id,title,ref,depth:n.depth,path:names.join(" › ")});
    }
    return result;
  }

  private root(n: Node): Node {
    while (n.parent) n = n.parent;
    return n;
  }

  private childIndent(parent: Node): string {
    const indent = parent.entry.indent;
    if (parent.firstChild) return parent.firstChild.entry.indent;
    const unit = parent.parent && indent.startsWith(parent.parent.entry.indent)
      ? indent.slice(parent.parent.entry.indent.length) : indent.includes("\t") ? "\t" : "  ";
    return indent + unit;
  }

  // Protect ordinary Markdown (e.g. a task list, nested fence, or continuation)
  // that follows a node but was deliberately not included by the parser.
  private checkBoundary(n: Node) {
    const next = this.text.slice(n.end).match(/^\n(?:[ \t]*\n)*([ \t]*)\S/);
    if (next && width(next[1]) > width(n.entry.indent))
      throw Error("这个节点后有混排的缩进内容。请先在源码模式确认范围，以免误移或误删。");
  }

  private removeRange(n: Node): Change {
    const start = n.entry.from, end = n.end;
    if (this.text[end] === "\n") return {from:start, to:end+1, insert:""};
    return {from:Math.max(0,start-1),to:end,insert:""};
  }

  private target(id: string): Node | undefined {
    if (!id) return undefined;
    const node = this.byId.get(id);
    if (!node) throw Error("找不到选中的父节点，请重新选择。");
    return node;
  }

  add(value: FormValue, id: string, line: Line, anchor?: Node, separate = false): Change[] {
    if (separate) {
      const last = anchor && this.nodes.filter(n => n.block === anchor.block).at(-1);
      const blank = !last && !line.text.trim();
      const from = last?.end ?? (blank ? line.from : line.to);
      const to = last?.end ?? line.to;
      const before = this.text.slice(0,from), after = this.text.slice(to);
      const left = !before || before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
      const right = after.startsWith("\n\n") ? "" : after.startsWith("\n") ? "\n" : "\n\n";
      return [{from,to,insert:left + nodeText(value,id,"") + right}];
    }
    const parent = this.target(value.parentId);
    // Selecting the anchor's own parent means "insert next sibling".
    const sibling = anchor && anchor.parent === parent;
    const after = sibling ? anchor : parent || (anchor && this.root(anchor));
    if (after) {
      this.checkBoundary(after);
      const indent = sibling ? anchor!.entry.indent : parent ? this.childIndent(parent) : "";
      return [{from:after.end,to:after.end,insert:"\n" + nodeText(value,id,indent)}];
    }
    const blank = !line.text.trim();
    return [{from:blank ? line.from : line.to, to:line.to, insert:(blank ? "" : "\n") + nodeText(value,id,"")}];
  }

  split(n: Node, draft: RangeDraft, allocate: () => string) {
    this.checkBoundary(n);
    const e = n.entry;
    const parts = sections(e.ref,draft.ref).map(ref => ({
      ref, id:ref.url === draft.ref.url ? e.id : allocate(), children:[] as string[],
    }));
    const selected = parts.find(p => p.id === e.id)!;
    const parents = new Map<string,string>();
    for (const part of parts) parents.set(part.id,n.parent?.entry.id || "");
    for (let i = n.index + 1; i <= n.index + n.count;) {
      const child = this.nodes[i];
      const {ref,id,title} = child.entry;
      // A call target may point to a different file or function. Keep these
      // logical relationships with the original ID, never infer them by line alone.
      const part = contains(e.ref,ref) ? parts.find(p => contains(p.ref,ref)) : selected;
      if (!part) throw Error("切点穿过子节点「" + title + "」" + label(ref) + "，请调整选区。");
      parents.set(id,part.id);
      part.children.push(this.text.slice(child.entry.from,child.end));
      i += child.count + 1;
    }
    const original = this.text.slice(e.from,e.to);
    const texts = parts.map(part => {
      const {id,ref} = part;
      const lineNotes = new Map([...e.lineNotes].filter(([line]) => ref.start <= line && line <= ref.end));
      const value: FormValue = part === selected
        ? {...e,ref,title:draft.title,note:draft.note,lineNotes,parentId:parents.get(id)!}
        : {ref,title:label(ref),note:"",detail:"",lineNotes,parentId:parents.get(id)!};
      const header = part === selected ? nodeText(value,id,e.indent,original,e) : nodeText(value,id,e.indent);
      return [header,...part.children].join("\n");
    });
    return {changes:[{from:e.from,to:n.end,insert:texts.join("\n")}],parents};
  }

  edit(n: Node, value: FormValue): Change[] {
    const parent = this.target(value.parentId), e = n.entry;
    if (parent && parent.block !== n.block) throw Error("请选择同一大纲内的父节点。");
    if (parent && parent.index >= n.index && parent.index <= n.index + n.count)
      throw Error("不能将节点移到自身或其子节点下。");
    const updated = nodeText(value,e.id,e.indent,this.text.slice(e.from,e.to),e);
    if (parent === n.parent) return [{from:e.from,to:e.to,insert:updated}];
    const dest = parent || this.root(n);
    this.checkBoundary(n);
    this.checkBoundary(dest);
    const moved = retab(updated + this.text.slice(e.to,n.end),e.indent,parent ? this.childIndent(parent) : "");
    // Moving the last child up or nesting directly under the previous sibling
    // only changes indentation, with no need for overlapping insert/delete edits.
    if (dest.end === n.end || dest.end + 1 === e.from)
      return [{from:e.from,to:n.end,insert:moved}];
    return [this.removeRange(n),{from:dest.end,to:dest.end,insert:"\n"+moved}].sort((a,b)=>a.from-b.from);
  }

  remove(n: Node, subtree: boolean): Change[] {
    this.checkBoundary(n);
    if (subtree || !n.firstChild) return [this.removeRange(n)];
    const promoted = this.text.slice(n.firstChild.entry.from,n.end);
    return [{from:n.entry.from,to:n.end,insert:retab(promoted,n.firstChild.entry.indent,n.entry.indent)}];
  }
}

