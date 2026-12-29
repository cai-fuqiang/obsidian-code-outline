import type {Entry} from "./formats";
import {kinds,targetParts} from "./kinds";
import type {rowsFor} from "./outline";
import {contains,relation} from "./ranges";
import {definitionNode} from "./vault-index";

type Row=ReturnType<typeof rowsFor>[number];
export type DisplayRow=Row & {site?:Entry;snippet?:Entry};

// Keep the call symbol when an older, untyped body supplies the visible row.
export function rowAppearance({entry,site}:DisplayRow){
  const kind=entry.kind??site?.kind;
  const style=site&&!entry.kind&&entry.style.icon==="none"&&entry.style.color==="default"?site.style:entry.style;
  const icon=kind==="call"&&style.icon==="arrow-up-right"?"square-function":style.icon;
  return {kind,color:style.color,icon};
}

function bodyId(site:Entry,child?:Row){
  // Explicit links always win, even when broken or external.
  if(site.target){
    const link=targetParts(site.target);
    return link&&!link.file?link.id:undefined;
  }
  // Only consider a manually nested body for display. Never infer a link
  // from siblings or from a selection inside the call itself.
  if(child?.parent!==site.id)return;
  const body=child.entry;
  if(!body.kind&&body.ref.start===body.ref.end)return;
  if(site.ref.repo===body.ref.repo&&site.ref.sha===body.ref.sha&&relation(site.ref,body.ref)==="outside")
    return body.id;
}

function plain(entry:Entry){
  if(!entry.kind)return false;
  const style=kinds[entry.kind];
  return !entry.status&&!entry.detail&&!entry.lineNotes.size&&!entry.unknownMetadata.length&&
    !entry.unsafeMetadata&&!entry.fieldGroup&&entry.style.icon===style.icon&&entry.style.color===style.color;
}

// Project the outline for reading only. The original rows still own source
// ranges, navigation, ordering, and all edits to the note.
export function compactRows(scope:Row[],getIds:()=>Map<string,number[]>,keep?:(entry:Entry)=>boolean):DisplayRow[]{
  if(!scope.some(r=>r.entry.kind==="block"||r.entry.kind==="call"))return scope;
  const ids=getIds();
  const children=new Map<string,Row[]>();
  const calls=new Map<string,Row[]>();
  for(let i=1;i<scope.length;i++){
    const row=scope[i];
    if(row.entry.kind==="call"){
      const id=bodyId(row.entry,scope[i+1]);
      if(id){
        const sites=calls.get(id)??[];
        sites.push(row);calls.set(id,sites);
      }
    }
    if(!row.parent)continue;
    const list=children.get(row.parent)??[];
    list.push(row);children.set(row.parent,list);
  }
  const merged=new Map<string,DisplayRow>();
  const hidden=new Set<string>();
  for(const row of scope){
    const fn=row.entry;
    if(!definitionNode(fn)||fn.unsafeMetadata||ids.get(fn.id)?.length!==1)continue;
    // A definition can be the sole child of its site, or a sibling of
    // a single leaf site. Never combine two independent calls.
    const sites=row.parent?calls.get(fn.id)?.filter(r=>r.entry.id===row.parent
      ?r!==scope[0]&&children.get(r.entry.id)?.length===1
      :r.parent===row.parent):undefined;
    const candidate=sites?.length===1?sites[0]:undefined;
    const site=candidate&&(!candidate.hasChildren||candidate.entry.id===row.parent)&&
      candidate.entry.title===fn.title&&plain(candidate.entry)&&!keep?.(candidate.entry)&&ids.get(candidate.entry.id)?.length===1
      ?candidate.entry:undefined;
    if(!site&&!fn.kind)continue;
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
    // Even a hidden call closes the preceding sibling's subtree.
    while(stack.length&&stack.at(-1)!.depth>=row.depth)stack.pop();
    if(hidden.has(row.entry.id))continue;
    const parent=stack.at(-1);
    if(parent)parent.display.hasChildren=true;
    const display={...(merged.get(row.entry.id)??row),depth:scope[0].depth+stack.length,hasChildren:false};
    result.push(display);
    stack.push({depth:row.depth,display});
  }
  return result;
}
