import type {App} from "obsidian";
import {sameRevision} from "./field-access";
import type {ReferenceCatalog} from "./reference-catalog";
import type {FlowCitation} from "./reference-format";
import type {IndexedFlow,IndexedNode,IndexSnapshot} from "./vault-index";
import type {LinkRecord} from "./vault-links";

export function citationPath(app:App,file:string,source:string){
  return app.metadataCache.getFirstLinkpathDest(file,source)?.path;
}

export function selectFlow(snapshot:IndexSnapshot,path:string|undefined,id:string){
  if(!path)throw Error("流程笔记不存在");
  if(snapshot.conflicts?.includes(path))throw Error("流程笔记的多个窗口内容不一致");
  if(snapshot.failed.includes(path))throw Error("无法读取流程笔记");
  const matches=snapshot.flows?.filter(f=>f.path===path&&f.id===id)??[];
  if(!matches.length)throw Error("原流程已移除或格式已变化");
  if(matches.length!==1||matches[0].conflict)throw Error(matches[0].conflict||"流程 ID 重复");
  return matches[0];
}

export function citationSteps(flow:IndexedFlow,ref:FlowCitation){
  if(!ref.first)return flow.steps;
  const first=flow.steps.findIndex(l=>l.step!.id===ref.first);
  const last=ref.last?flow.steps.findIndex(l=>l.step!.id===ref.last):first;
  if(first<0||last<0)throw Error("引用的步骤已移除");
  if(last<first)throw Error("片段起止步骤已颠倒");
  return flow.steps.slice(first,last+1);
}

export type CitationPart={record:LinkRecord;node?:IndexedNode;title:string;separator:string;call:boolean};
// Only a verified call + its exact definition becomes a labelled arrow.
// Adjacent siblings, cross-revision links and prose order must stay distinguishable.
export function citationParts(catalog:ReferenceCatalog,steps:LinkRecord[]):CitationPart[]{
  const nodes=steps.map(l=>catalog.lookup(l.link,l.source));
  return steps.map((record,i)=>{
    const node=nodes[i],prev=nodes[i-1],next=nodes[i+1];
    const call=!!(node&&node.entry.kind==="call"&&(steps.length===1||
      next&&catalog.definition(node)===next&&sameRevision(node.entry.ref,next.entry.ref)));
    const arrival=!!(prev&&node&&catalog.definition(prev)===node&&sameRevision(prev.entry.ref,node.entry.ref));
    const contained=call&&prev&&catalog.ancestors(node!).includes(prev);
    const title=call?"L"+node!.entry.ref.start:node?.entry.title||record.alias.slice(1)||record.link;
    const separator=!i?"":arrival?" → ":contained?" ":" · ";
    return {record,node,title,separator,call};
  });
}

export function citationLabel(parts:CitationPart[]){
  return parts.map(p=>p.separator+p.title).join("");
}

export function citationSignature(parts:CitationPart[]){
  return JSON.stringify(parts.map(({record,node,title,separator,call})=>[
    record.step!.id,record.link,node?.path,node?.entry.ref.url,title,separator,call
  ]));
}
