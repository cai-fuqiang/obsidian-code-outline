import {contains} from "./ranges";
import {sameRevision} from "./field-access";
import {editRelation,relations,type RelationInput} from "./relations";
import {parseRef,snippet,type SourceStore,type Ref} from "./source";
import {nodeKey,type ReferenceCatalog} from "./reference-catalog";
import type {IndexedNode} from "./vault-index";

type Candidate={role:"definition"|"evidence";ref:Ref};
export type Batch={id:string;source:Ref;items:Candidate[]};
export type Choice={target:IndexedNode;link:string;input:RelationInput};
// Editor clients escape these characters in addition to the Markdown URL escapes.
// Use the same spelling for queue validation and index lookup, leaving note URLs intact.
export function editorPermalink(ref:Ref){
  return ref.url.replace(/[!'*]/g,c=>"%"+c.charCodeAt(0).toString(16).toUpperCase());
}

export function decodeCandidates(file:string,raw:string):Batch{
  if(new TextEncoder().encode(raw).length>65536)throw Error("候选超过 64 KiB，请拆批。");
  const data=JSON.parse(raw) as Record<string,unknown>|null;
  if(!data||data.version!==1||typeof data.id!=="string"||!/^[a-zA-Z0-9-]{1,96}$/.test(data.id)||
    file!=="relation-"+data.id+".json"||Object.keys(data).length!==4||!Array.isArray(data.items)||!data.items.length)
    throw Error("候选版本、文件名或投递 ID 无效。");
  if(data.items.length>64)throw Error("候选超过 64 项，请拆批。");
  const location=(url:unknown)=>{
    const ref=typeof url==="string"&&parseRef(url);
    if(!ref||editorPermalink(ref)!==url)throw Error("需要规范的固定源码范围。");
    return ref;
  };
  const source=location(data.source),seen=new Set<string>();
  const items=data.items.map((item:unknown):Candidate=>{
    if(!item||typeof item!=="object"||!("role" in item)||!("url" in item)||
       (item.role!=="definition"&&item.role!=="evidence")||Object.keys(item).length!==2)throw Error("候选角色或字段无效。");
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
    if(exact&&matches.filter(r=>r.raw===exact.raw).length>1)throw Error("关系记录重复，请先人工核对。");
    if(exact){records.push(exact.raw);diff.push("已存在 · "+target.entry.title+" · "+exact.condition);continue;}
    const promote=matches.length===1&&matches[0].kind==="待确认"&&input.kind==="条件实现"?matches[0]:undefined;
    if(prior.length&&(!promote||prior.length!==1))throw Error("与已有关系冲突，请在源码关系中核对 "+target.entry.title);
    detail=editRelation({...source,entry:{...source.entry,detail}},promote,choice);
    const record=relations(detail).find(r=>r.link===link&&r.line===input.line)!;
    records.push(record.raw);
    diff.push((promote?"待确认 → ":"＋ ")+record.raw.slice(record.raw.indexOf("--> ")+4));
  }
  return {detail,diff,records};
}

export type Receipt={batch:string;state:string;results:string[];writing?:Writing};
export function deliveryState(results:string[]){
  if(results.includes("冲突"))return "冲突";
  return results.every(Boolean)?"已处理":results.some(Boolean)?"部分完成":"待审核";
}
export async function fingerprint(text:string){
  const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,"0")).join("");
}

// Only locations and digests leave the review window. Inserting a detail moves
// subsequent Markdown offsets, so pin the block, parent and source range instead.
const pin=(n:IndexedNode)=>({path:n.path,id:n.entry.id,url:n.entry.ref.url});
type Pin=ReturnType<typeof pin>;
export type Decision=Choice&{index:number;proof?:number};
export type Writing={
  source:Pin;items:{index:number;proof?:number;target:Pin;record:string}[];
  results:string[];digest:string;
};

export async function reviewProof(store:SourceStore,batch:Batch,choices:Decision[]){
  const seen=new Map<string,string>();
  for(const {target,index,proof,input} of choices){
    for(const ref of [batch.source,batch.items[index].ref,target.entry.ref,input.evidence]){
      if(!ref||seen.has(ref.url))continue;
      const selected=snippet(await store.get(ref),ref);
      if(!selected.length)throw Error("范围超界 · "+ref.url);
      seen.set(ref.url,selected.join("\n"));
    }
    if(input.kind==="条件实现"&&(proof===undefined||!input.evidence||
      !/(?:^|[^=!<>])=(?!=)/m.test(seen.get(input.evidence.url)!)))throw Error("所选依据未包含赋值，请重新核对。");
  }
  return fingerprint(JSON.stringify([...seen]));
}

export async function writingIntent(batch:Batch,source:IndexedNode,choices:Decision[],catalog:ReferenceCatalog,
  results:string[],proofHash:string):Promise<Writing>{
  const plan=reviewRelations(source,choices,catalog);
  const snapshot=(node:IndexedNode,detail=node.entry.detail)=>{
    const {from,to,implementations,lineNotes,...fields}=node.entry;
    return [pin(node),catalog.ancestors(node).map(pin),{...fields,detail},[...lineNotes]];
  };
  const items=await Promise.all(choices.map(async({target,index,proof},i)=>({
    index,proof,target:pin(target),record:await fingerprint(plan.records[i])
  })));
  const origin=pin(source);
  const digest=await fingerprint(JSON.stringify([batch,items,results,proofHash,
    snapshot(source,plan.detail),choices.map(c=>snapshot(c.target))]));
  return {source:origin,items,results,digest};
}

export async function verifyWriting(batch:Batch,w:Writing,c:ReferenceCatalog,store:SourceStore){
  if(!w.source||!w.items?.length||!w.digest)throw Error("旧回执缺少节点和依据快照。");
  const resolve=(p:Pin,ref:Ref,kind:"call"|"function")=>{
    const n=c.locate(p.path,p.id);
    if(n.entry.ref.url!==p.url)throw Error((kind==="call"?"来源":"目标")+"已改绑或提交已变化，请重新选择。");
    if(!candidateNodes([n],ref,kind).length)throw Error("节点角色或范围已变化。");
    return n;
  };
  const source=resolve(w.source,batch.source,"call"),choices:Decision[]=[];
  const rows=relations(source.entry.detail);
  const hashed=await Promise.all(rows.map(r=>fingerprint(r.raw)));
  for(const {target,index,proof,record} of w.items){
    const item=batch.items[index],evidence=proof===undefined?undefined:batch.items[proof];
    if(item?.role!=="definition"||proof!==undefined&&evidence?.role!=="evidence")throw Error("候选角色不匹配。");
    const node=resolve(target,item.ref,"function");
    const matching=rows.filter((r,i)=>hashed[i]===record&&c.lookup(r.link,source.path)===node);
    if(matching.length!==1)throw Error(matching.length?"关系记录不唯一。":"关系或赋值依据已变化，可能已撤销。");
    const r=matching[0];
    if(r.line<batch.source.start||r.line>batch.source.end||w.results[index]!==r.kind||
      r.evidence?.url!==evidence?.ref.url||proof!==undefined&&w.results[proof]!=="已配对")
      throw Error("行号、角色或依据与投递不一致。");
    choices.push({index,proof,target:node,input:r,link:r.link});
  }
  const checksum=await reviewProof(store,batch,choices);
  if((await writingIntent(batch,source,choices,c,w.results,checksum)).digest!==w.digest)
    throw Error("节点、条件或源码证据已变化。");
  return [source,...choices.map(x=>x.target)];
}

export function candidateProblem(nodes:IndexedNode[],ref:Ref,kind:"call"|"function"){
  const samePath=nodes.filter(n=>!n.shared&&n.entry.ref.repo.toLowerCase()===ref.repo.toLowerCase()&&n.entry.ref.path===ref.path);
  const revision=samePath.filter(n=>sameRevision(n.entry.ref,ref));
  const range=revision.filter(n=>contains(n.entry.ref,ref));
  const roles=range.filter(n=>n.entry.kind===kind);
  if(roles.some(n=>n.duplicateId))return "块 ID 重复，请先消除重号";
  if(roles.some(n=>n.entry.unsafeMetadata))return "元数据损坏，请核对原文";
  if(range.length&&!roles.length)return "节点角色不符，需要"+(kind==="call"?"调用点":"函数定义");
  if(revision.length)return "未找到覆盖所选行的节点";
  if(samePath.length)return "仅找到其他提交，请核对版本";
  return "索引中不存在匹配节点";
}
