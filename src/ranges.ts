import { Ref } from "./source";
import type { Entry } from "./outline";

export type RangeMode = "child" | "sibling" | "split";
export type RangeDraft = { parentId?:string; mode: RangeMode; ref: Ref; title: string; note: string };
export type RangeActions = {
  entry: Entry;
  children: LinkedEntry[];
  inlineOnly: boolean;
  reader?:boolean;
  toggleLayout: () => void;
  edit: (entry: Entry) => void;
  locate: (entry: Entry) => void;
  apply: (draft: RangeDraft, more: boolean) => boolean;
};

export function subrange(ref: Ref, start: number, end: number): Ref {
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) ||
      start < ref.start || end > ref.end || end < start) throw Error("选区超出了当前源码范围。");
  const url = ref.url.split("#")[0] + "#L" + start + (start === end ? "" : "-L" + end);
  return {...ref,start,end,url};
}

export function contains(outer: Ref, inner: Ref): boolean {
  return outer.url.split("#")[0] === inner.url.split("#")[0] &&
    outer.start <= inner.start && outer.end >= inner.end;
}

export function label(ref: Ref): string {
  return "L" + ref.start + (ref.start === ref.end ? "" : "–" + ref.end);
}

export function sections(original: Ref, selection: Ref): Ref[] {
  if (!contains(original,selection) || original.url === selection.url)
    throw Error("请选择原区间的一部分再拆分。");
  const result = [selection];
  if (selection.start > original.start) result.unshift(subrange(original,original.start,selection.start-1));
  if (selection.end < original.end) result.push(subrange(original,selection.end+1,original.end));
  return result;
}

// Build a projection without changing the user's logical order or ownership.
export type LinkedEntry = Entry & { ancestors:string[]; path:string };
export function descendants(rows:readonly {entry:Entry;depth:number;block:string}[], at:number):LinkedEntry[] {
  const root = rows[at];
  const path = [root.entry];
  const found:LinkedEntry[] = [];
  for (let i=at+1;i<rows.length;i++) {
    const row = rows[i];
    if (row.block !== root.block || row.depth <= root.depth) break;
    path.length = row.depth-root.depth;
    if (contains(root.entry.ref,row.entry.ref)) {
      found.push({...row.entry,ancestors:path.map(e=>e.id),path:[...path,row.entry].map(e=>e.title).join(" › ")});
    }
    path.push(row.entry);
  }
  return found;
}

export function parentChoices(root:Entry, children:LinkedEntry[], selection:Ref) {
  const matches = children.filter(e=>e.ref.url!==selection.url && contains(e.ref,selection));
  // Only a unique interval contained by all other candidates is unambiguous.
  const sorted = matches.sort((a,b)=>(a.ref.end-a.ref.start)-(b.ref.end-b.ref.start));
  const first = sorted[0];
  const id = !first ? root.id : sorted.slice(1).every(e=>e.ref.url!==first.ref.url && contains(e.ref,first.ref)) ? first.id : "";
  return {matches:sorted,id};
}
