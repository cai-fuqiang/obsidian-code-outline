import {contains} from "./ranges";
import {sameRevision} from "./field-access";
import {editRelation,relations,type RelationInput} from "./relations";
import {parseRef,type Ref} from "./source";
import {nodeKey,type ReferenceCatalog} from "./reference-catalog";
import type {IndexedNode} from "./vault-index";

type Candidate={role:"definition"|"evidence";ref:Ref};
export type Batch={id:string;source:Ref;items:Candidate[]};
export type Choice={target:IndexedNode;link:string;input:RelationInput};
export function decodeCandidates(file:string,raw:string):Batch{
  if(new TextEncoder().encode(raw).length>65536)throw Error("候选超过 64 KiB，请拆批。");
  const data=JSON.parse(raw);
  if(!data||data.version!==1||typeof data.id!=="string"||!/^[a-zA-Z0-9-]{1,96}$/.test(data.id)||
    file!=="relation-"+data.id+".json"||Object.keys(data).length!==4||!Array.isArray(data.items)||!data.items.length)
    throw Error("候选版本、文件名或投递 ID 无效。");
  if(data.items.length>64)throw Error("候选超过 64 项，请拆批。");
  const location=(url:unknown)=>{
    const ref=typeof url==="string"&&parseRef(url);
    if(!ref||ref.url!==url)throw Error("需要规范的固定源码范围。");
    return ref;
  };
  const source=location(data.source),seen=new Set<string>();
  const items=data.items.map((item:Candidate&{url:string})=>{
    if(!item||!["definition","evidence"].includes(item.role)||Object.keys(item).length!==2)throw Error("候选角色或字段无效。");
    const ref=location(item.url),key=item.role+ref.url;
    if(!sameRevision(source,ref))throw Error("仓库或提交与起点不同，请重新投递。");
    if(seen.has(key))throw Error("批内候选重复。");
    seen.add(key);
    return {role:item.role,ref};
  });
  if(!items.some((i:Candidate)=>i.role==="definition"))throw Error("批次缺少目标定义，请先暂存依据再合并送审。");
  return {id:data.id,source,items};
}

export function candidateNodes(nodes:IndexedNode[],ref:Ref,kind:"call"|"function"){
  return nodes.filter(n=>n.entry.kind===kind&&!n.shared&&!n.duplicateId&&!n.entry.unsafeMetadata&&contains(n.entry.ref,ref));
}
export function reviewedNode(catalog:ReferenceCatalog,old:IndexedNode){
  const fresh=catalog.current(old);
  const fingerprint=({entry:e}:IndexedNode)=>JSON.stringify({...e,implementations:undefined,lineNotes:[...e.lineNotes]});
  if(fingerprint(old)!==fingerprint(fresh))throw Error("审阅后节点已变化，请重新核对 "+nodeKey(old));
  return fresh;
}

export function reviewRelations(source:IndexedNode,choices:Choice[],catalog?:ReferenceCatalog){
  if(choices.length&&source.entry.target)throw Error("已有直接调用定义，请先核对冲突。");
  let detail=source.entry.detail;
  const diff:string[]=[],records:string[]=[];
  for(const choice of choices){
    const {target,input,link}=choice;
    if(source.entry.kind!=="call"||target.entry.kind!=="function"||!sameRevision(source.entry.ref,target.entry.ref)||
      !["条件实现","待确认"].includes(input.kind)||catalog&&catalog.lookup(link,source.path)!==target)throw Error("请重新核对来源与函数定义。");
    const prior=relations(detail).filter(r=>r.line===input.line&&(r.link===link||catalog?.lookup(r.link,source.path)===target));
    const matches=prior.filter(r=>r.destination===encodeURIComponent(target.entry.ref.url).replaceAll("-","%2D")&&
      r.origin===encodeURIComponent(source.entry.ref.url).replaceAll("-","%2D"));
    const exact=matches.find(r=>r.kind===input.kind&&r.condition===input.condition.trim()&&r.evidence?.url===input.evidence?.url);
    if(exact){records.push(exact.raw);diff.push("已存在 · "+target.entry.title+" · "+exact.condition);continue;}
    const promote=matches.length===1&&matches[0].kind==="待确认"&&input.kind==="条件实现"?matches[0]:undefined;
    if(prior.length&&!promote)throw Error("与已有关系冲突，请在源码关系中核对 "+target.entry.title);
    detail=editRelation({...source,entry:{...source.entry,detail}},promote,choice);
    const record=relations(detail).find(r=>r.link===link&&r.line===input.line)!;
    records.push(record.raw);
    diff.push((promote?"待确认 → ":"＋ ")+record.raw.slice(record.raw.indexOf("--> ")+4));
  }
  return {detail,diff,records};
}

export type Receipt={batch:string;state:string;results:string[];writing?:{key:string;records:string[];results:string[]}};
export function deliveryState(results:string[]){
  if(results.includes("冲突"))return "冲突";
  return results.every(Boolean)?"已处理":results.some(Boolean)?"部分完成":"待审核";
}
export async function fingerprint(text:string){
  const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,"0")).join("");
}
