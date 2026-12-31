import type {SymbolSelection} from "./symbols";
import type {AccessSelection} from "./field-access";
import type { Kind } from "./kinds";
import type { Ref,LineRange } from "./source";
import type { Entry } from "./outline";

export type RangeMode = "child" | "sibling" | "split" | "choose";
export type RangeDraft = { wrap?:string[]; rustMember?:boolean;lines?:string[]; kind?:Kind; parentId?:string; mode: RangeMode; ref: Ref; title: string; note: string };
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
  const {ranges,...base}=ref;
  return {...base,start,end,url};
}

// The Markdown permalink spans the outer bounds. Only the listed lines belong
// to a segmented node. Adjacent segments remain independently editable.
export function classRange(ref:Ref,parts:readonly LineRange[]):Ref {
  if(!/\.rs$/i.test(ref.path))throw Error("Rust class 仅支持 Rust 源码。");
  return segmentedRange(ref,parts);
}

export function segmentedRange(ref:Ref,parts:readonly LineRange[]):Ref {
  if(!parts.length)throw Error("请至少选择一段源码。");
  const ranges=parts.map(({start,end})=>({start,end})).sort((a,b)=>a.start-b.start);
  for(const [i,{start,end}] of ranges.entries()){
    if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<1||end<start)
      throw Error("源码行号无效。");
    if(i&&start<=ranges[i-1].end)throw Error("范围重叠，请修改起止行号。");
  }
  const result=fileRange(ref,ranges[0].start,ranges.at(-1)!.end);
  if(ranges.length>1)result.ranges=ranges;
  return result;
}

// Two declarations may share a physical line. Only export joins adjacent spans.
export function mergedRanges(parts:readonly LineRange[],joinAdjacent=false):LineRange[]{
  const spans:LineRange[]=[];
  for(const {start,end} of [...parts].sort((a,b)=>a.start-b.start)){
    const last=spans.at(-1);
    if(last&&start<=last.end+(joinAdjacent?1:0))last.end=Math.max(last.end,end);
    else spans.push({start,end});
  }
  return spans;
}

export const rangeText=(ref:Ref)=>ref.ranges?.map(r=>r.start+"-"+r.end).join(",")??"";
export const rangeKey=(ref:Ref)=>ref.ranges?ref.url+"@"+rangeText(ref):ref.url;
export const includesLine=(ref:LineRange & Pick<Ref,"ranges">,n:number)=>n>=ref.start&&n<=ref.end&&
  (!ref.ranges||ref.ranges.some(r=>r.start<=n&&n<=r.end));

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
  if(!sameFile(outer,inner)||outer.start>inner.start||outer.end<inner.end)return false;
  if(!outer.ranges)return true;
  return (inner.ranges??[inner]).every(part=>{
    let next=part.start;
    for(const span of outer.ranges!){
      if(span.start>next)return false;
      if(span.end>=part.end)return true;
      if(span.end>=next)next=span.end+1;
    }
    return false;
  });
}

export function intersects(a:Ref,b:Ref) {
  return sameFile(a,b)&&(a.ranges??[a]).some(x=>(b.ranges??[b]).some(y=>x.start<=y.end&&y.start<=x.end));
}

// Prefer the smallest real coverage. Equal spans have a unique owner only
// along one ancestor chain (e.g. a Class wrapping just its declaration).
export function rankOwners<T extends {ref:Ref;id:string}>(items:T[],ancestors:(item:T)=>readonly string[]) {
  const size=(e:T)=>(e.ref.ranges??[e.ref]).reduce((n,p)=>n+p.end-p.start+1,0);
  const matches=items.slice().sort((a,b)=>size(a)-size(b)||ancestors(b).length-ancestors(a).length);
  const first=matches[0];
  const unique=first&&matches.slice(1).every(e=>contains(e.ref,first.ref)&&
    (!contains(first.ref,e.ref)||ancestors(first).includes(e.id)));
  return {matches,id:unique?first.id:""};
}

export function appendRange(current:Ref,next:Ref){
  if(!sameFile(current,next))throw Error("只能追加同一文件、同一提交的源码。");
  return segmentedRange(current,mergedRanges([...(current.ranges??[current]),...(next.ranges??[next])]));
}

// Physical intervals guide the UI. Only an explicit expansion changes the source link.
export function relation(source:Ref,selected:Ref) {
  if (contains(source,selected)) return "inside";
  return selected.end<source.start || selected.start>source.end || !sameFile(source,selected)
    ? "outside" : "overlap";
}

export function expanded(source:Ref,selected:Ref):Ref {
  if (!sameFile(source,selected)) throw Error("只能扩展同一提交、同一文件中的选区。");
  if(source.ranges)return appendRange(source,selected);
  const start=Math.min(source.start,selected.start),end=Math.max(source.end,selected.end);
  return fileRange(source,start,end);
}

export function label(ref: LineRange & Pick<Ref,"ranges">): string {
  return ref.ranges?.map(label).join("、")??("L" + ref.start + (ref.start === ref.end ? "" : "–" + ref.end));
}

export function sections(original: Ref, selection: Ref): Ref[] {
  if(original.ranges||selection.ranges)throw Error("拆分只适用于连续范围。");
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
  const matches = children.filter(e=>contains(e.ref,selection)&&!contains(selection,e.ref));
  return matches.length?rankOwners(matches,e=>e.ancestors):{matches,id:root.id};
}
