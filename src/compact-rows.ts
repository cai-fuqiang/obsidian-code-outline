import type {Entry} from "./formats";
import {kinds,targetParts} from "./kinds";
import type {rowsFor} from "./outline";
import {contains} from "./ranges";

type Row=ReturnType<typeof rowsFor>[number];
export type DisplayRow=Row & {site?:Entry;snippet?:Entry};

function plain(entry:Entry){
  if(!entry.kind)return false;
  const style=kinds[entry.kind];
  return !entry.status&&!entry.detail&&!entry.lineNotes.size&&!entry.unknownMetadata.length&&
    !entry.unsafeMetadata&&!entry.fieldGroup&&entry.style.icon===style.icon&&entry.style.color===style.color;
}

// Project the outline for reading only. The original rows still own source
// ranges, navigation, ordering, and all edits to the note.
export function compactRows(scope:Row[],getIds:()=>Map<string,number[]>,keep?:(entry:Entry)=>boolean):DisplayRow[]{
  if(!scope.some(r=>r.entry.kind==="block"||r.entry.target))return scope;
  const ids=getIds();
  const children=new Map<string,Row[]>();
  const calls=new Map<string,Row[]>();
  for(const row of scope.slice(1)){
    const link=row.entry.target&&targetParts(row.entry.target);
    if(row.entry.kind==="call"&&link&&!link.file){
      const sites=calls.get(link.id)??[];
      sites.push(row);calls.set(link.id,sites);
    }
    if(!row.parent)continue;
    const list=children.get(row.parent)??[];
    list.push(row);children.set(row.parent,list);
  }
  const merged=new Map<string,DisplayRow>();
  const hidden=new Set<string>();
  for(const row of scope){
    const fn=row.entry;
    if(fn.kind!=="function"||fn.unsafeMetadata||ids.get(fn.id)?.length!==1)continue;
    // A definition can be the sole child of its site, or a sibling of
    // a single leaf site. Never combine two independent calls.
    const sites=row.parent?calls.get(fn.id)?.filter(r=>r.entry.id===row.parent
      ?r!==scope[0]&&children.get(r.entry.id)?.length===1
      :r.parent===row.parent):undefined;
    const candidate=sites?.length===1?sites[0]:undefined;
    const site=candidate&&(!candidate.hasChildren||candidate.entry.id===row.parent)&&
      candidate.entry.title===fn.title&&plain(candidate.entry)&&!keep?.(candidate.entry)&&ids.get(candidate.entry.id)?.length===1
      ?candidate.entry:undefined;
    const blocks=children.get(fn.id)?.filter(r=>r.entry.kind==="block"&&r.entry.title===fn.title&&
      contains(fn.ref,r.entry.ref));
    const block=blocks?.length===1&&!blocks[0].hasChildren?blocks[0].entry:undefined;
    const snippet=block&&!block.note&&plain(block)&&!keep?.(block)&&ids.get(block.id)?.length===1?block:undefined;
    if(!site&&!snippet)continue;
    if(site)hidden.add(site.id);
    if(snippet)hidden.add(snippet.id);
    // A folded call still needs a visible row to reopen its definition.
    const nested=site&&site.id===row.parent;
    merged.set(fn.id,{...row,site,snippet,hidden:nested?candidate!.hidden:row.hidden});
  }
  if(!hidden.size)return scope;
  const result:DisplayRow[]=[];
  const stack:{depth:number;display:DisplayRow}[]=[];
  for(const row of scope){
    if(hidden.has(row.entry.id))continue;
    while(stack.length&&stack.at(-1)!.depth>=row.depth)stack.pop();
    const parent=stack.at(-1);
    if(parent)parent.display.hasChildren=true;
    const display={...(merged.get(row.entry.id)??row),depth:scope[0].depth+stack.length,hasChildren:false};
    result.push(display);
    stack.push({depth:row.depth,display});
  }
  return result;
}
