import type {SavedDraft} from "./node-draft";
import type {RoundData} from "./reading-types";

export type ReviewScope={kind:"single"|"selected"|"safe"|"function";ids:readonly string[]};
export const scopeName={single:"仅本条",selected:"已选",safe:"无冲突项",function:"本函数"};
export function scopeOf(data:RoundData,request?:ReviewScope|readonly string[]):ReviewScope{
  if(request&&"kind" in request)return {kind:request.kind,ids:[...new Set(request.ids)]};
  return {kind:"selected",ids:[...new Set(request??data.progress.selected)]};
}

type Operation=SavedDraft["ops"][number];
function references(op:Operation){
  const ids=[op.id];
  if(op.type==="add")ids.push(op.parent,op.after??"");
  if(op.type==="move")ids.push(op.move.target??"");
  return ids.filter(Boolean);
}
// A note is a storage bucket, never an authorization boundary. Old workbenches
// already embedded each recipient's source IDs in its identity (slot 11).
// Keep edits to a shared recipient together: no guessing who owns its prose.
export function partitionDraft(saved:SavedDraft|undefined,allowed:Set<string>,data:RoundData,includeManual:boolean){
  if(!saved)return {};
  const owners=new Map<string,string[]>();
  for(const [id,key] of Object.entries(saved.keys)){
    const ids=JSON.parse(key)[11];
    if(!Array.isArray(ids))throw Error("请核对旧工作台的来源标识。");
    if(ids.length)owners.set(id,ids);
  }
  const known=[...new Set([...owners.values()].flat())];
  const fallback=saved.sources??(known.length?known:data.progress.selected);
  for(const op of saved.ops){
    // An extra child is not a prerequisite of its parent. Only a whole
    // selection can bring historical manual additions into the workbench.
    if(op.type==="add"&&includeManual)owners.set(op.id,owners.get(op.parent)??fallback);
    if(op.type==="kind"&&op.wrapper&&(includeManual||owners.has(op.id)))owners.set(op.wrapper,owners.get(op.id)??fallback);
  }
  const inside=(id:string)=>{
    const ids=owners.get(id)??fallback;
    return (!!owners.has(id)||includeManual)&&ids.some(i=>allowed.has(i))&&
      ids.every(i=>allowed.has(i)||!!data.receipts[i]);
  };
  const take=(op:Operation)=>inside(op.id)&&references(op).every(id=>!owners.has(id)||inside(id));
  function part(active:boolean){
    const ops=saved!.ops.filter(op=>take(op)===active);
    const focus=saved!.focus&&inside(saved!.focus)===active?saved!.focus:undefined;
    if(!ops.length&&!focus)return;
    const refs=new Set(ops.flatMap(references));
    if(focus)refs.add(focus);
    const keys=Object.fromEntries(Object.entries(saved!.keys).filter(([id])=>refs.has(id)));
    return {...saved!,ops,keys,focus,sources:fallback};
  }
  return {active:part(true),retained:part(false)};
}

// Independent previews can both edit the same existing block. Give the older
// key a private alias so saving one snapshot cannot overwrite the other.
export function joinDraft(active?:SavedDraft,retained?:SavedDraft):SavedDraft|undefined{
  if(!active||!retained)return active??retained;
  const keys={...active.keys},aliases=new Map<string,string>();
  for(const [id,key] of Object.entries(retained.keys)){
    let alias=id;
    while(Object.hasOwn(keys,alias)&&keys[alias]!==key)alias="saved-"+alias;
    keys[alias]=key;aliases.set(id,alias);
  }
  const map=(id:string)=>aliases.get(id)??id;
  const ops=retained.ops.map(op=>{
    const id=map(op.id);
    if(op.type==="add")return {...op,id,parent:map(op.parent),after:op.after&&map(op.after)};
    if(op.type==="move")return {...op,id,move:{...op.move,target:op.move.target&&map(op.move.target)}};
    return {...op,id};
  });
  return {...active,keys,ops:[...active.ops,...ops],sources:[...new Set([...(active.sources??[]),...(retained.sources??[])])]};
}
