import type {SymbolSelection} from "./symbols";
import type {AccessSelection} from "./field-access";
import type { Kind } from "./kinds";
import { Ref } from "./source";
import type { Entry } from "./outline";

export type RangeMode = "child" | "sibling" | "split" | "choose";
export type RangeDraft = { rustMember?:boolean;lines?:string[]; kind?:Kind; parentId?:string; mode: RangeMode; ref: Ref; title: string; note: string };
export type RangeActions = {
  entry: Entry;
  children: LinkedEntry[];
  inlineOnly: boolean;
  reader?:boolean;
  onFold?:(ids:string[])=>void;
  controls?:(refresh:()=>void,toggle:(id:string)=>void,expandAll:()=>void)=>void;
  tree?:{closed:ReadonlySet<string>; expand:(ids:string[])=>void};
  toggleLayout: () => void;
  edit: (entry: Entry) => void;
  status?: (entry: Entry) => void;
  locate: (entry: Entry) => void;
  mountDefinition?:(entry:Entry,chip:HTMLElement)=>void|(()=>void);
  externalDefinition?:(target:string)=>Promise<{entry:Entry;sourcePath:string}|undefined>;
  follow?: (entry:Entry)=>void;
  relink?: (entry:Entry)=>void;
  addField?:(line:number)=>void;
  symbol?:(entry:Entry,selection?:SymbolSelection|string)=>void;
  access?:(entry:Entry,selection:AccessSelection)=>void;
  apply: (draft: RangeDraft, more: boolean) => boolean;
};

export function fileRange(ref: Ref, start: number, end: number): Ref {
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) ||
      start < 1 || end < start) throw Error("源码行号无效。");
  const url = ref.url.split("#")[0] + "#L" + start + (start === end ? "" : "-L" + end);
  return {...ref,start,end,url};
}

export function editorRange(entry:Entry){
  const {ref}=entry;
  if(entry.kind==="call")return fileRange(ref,ref.start,ref.start);
  const selection=entry.unknownMetadata.find(t=>t.startsWith("<!-- co-selected "))?.match(/^<!-- co-selected (\d+) (\d+) -->$/);
  if(selection){
    const start=Number(selection[1]),end=Number(selection[2]);
    if(start>=ref.start&&end<=ref.end&&start<=end)return fileRange(ref,start,end);
  }
  return ref;
}

export function sameFile(a:Ref,b:Ref) {
  return a.url.split("#")[0] === b.url.split("#")[0];
}

export function contains(outer: Ref, inner: Ref): boolean {
  return sameFile(outer,inner) &&
    outer.start <= inner.start && outer.end >= inner.end;
}

// Physical intervals guide the UI. Only an explicit expansion changes the source link.
export function relation(source:Ref,selected:Ref) {
  if (contains(source,selected)) return "inside";
  return selected.end<source.start || selected.start>source.end || !sameFile(source,selected)
    ? "outside" : "overlap";
}

export function expanded(source:Ref,selected:Ref):Ref {
  if (!sameFile(source,selected)) throw Error("只能扩展同一提交、同一文件中的选区。");
  const start=Math.min(source.start,selected.start),end=Math.max(source.end,selected.end);
  return fileRange(source,start,end);
}

export function label(ref: Ref): string {
  return "L" + ref.start + (ref.start === ref.end ? "" : "–" + ref.end);
}

export function sections(original: Ref, selection: Ref): Ref[] {
  if (!contains(original,selection) || original.url === selection.url)
    throw Error("请选择原区间的一部分再拆分。");
  const result = [selection];
  if (selection.start > original.start) result.unshift(fileRange(original,original.start,selection.start-1));
  if (selection.end < original.end) result.push(fileRange(original,selection.end+1,original.end));
  return result;
}

// Build a projection without changing the user's logical order or ownership.
export type LinkedEntry = Entry & { ancestors:string[]; path:string; rangePath:string; definition?:Entry };
export function descendants(rows:readonly {entry:Entry;depth:number;block:string}[], at:number,localDefinition?:(target:string)=>Entry|undefined):LinkedEntry[] {
  const root = rows[at];
  const path = [root.entry];
  const found:LinkedEntry[] = [];
  for (let i=at+1;i<rows.length;i++) {
    const row = rows[i];
    if (row.block !== root.block || row.depth <= root.depth) break;
    path.length = row.depth-root.depth;
    if (contains(root.entry.ref,row.entry.ref)) {
      const chain=[...path,row.entry];
      const rangePath=chain.slice(1).map(({ref})=>sameFile(root.entry.ref,ref)?label(ref):ref.path+" "+label(ref)).join(" › ");
      const definition=row.entry.target?localDefinition?.(row.entry.target):undefined;
      found.push({...row.entry,definition,ancestors:path.map(e=>e.id),path:chain.map(e=>e.title).join(" › "),rangePath});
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
