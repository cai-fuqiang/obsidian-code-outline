import {fingerprint} from "./editor-candidates";
import {nodeKey,ReferenceCatalog} from "./reference-catalog";
import {editRelation,relations,type Relation} from "./relations";
import {rustEdges} from "./rust-members";
import {rustSourceRoot} from "./rust-titles";
import type {Entry} from "./formats";
import type {RustInfo,RustBound} from "./rust-class";
import type {IndexedNode as Node,VaultIndex} from "./vault-index";
import type {App} from "obsidian";
import type {Ref} from "./source";

export const scoped=(kind?:string):kind is "trait"|"impl"=>kind==="trait"||kind==="impl";
export const sameRevision=(a:Ref,b:Ref)=>a.repo.toLowerCase()===b.repo.toLowerCase()&&a.sha===b.sha&&
  rustSourceRoot(a.path)===rustSourceRoot(b.path)&&/\.rs$/i.test(b.path);
export const eligible=(n:Node)=>!n.shared&&!n.duplicateId&&!n.entry.unsafeMetadata;
export const reverseOwner=(kind:string)=>kind==="Rust所属类型"||kind==="Rust实现所属类型";
export const declarationEdge=(kind:string)=>kind==="RustTrait声明"||kind==="Rust父Trait";
export const ownershipKind=(kind:string)=>kind==="Rust实现所属类型"||kind==="Rust固有实现"||kind==="RustTrait实现";
export const boundKey=(b:RustBound)=>b.qualified??b.text;
export const snapshotKey=(n:Node)=>JSON.stringify([nodeKey(n),n.entry.ref.url,n.entry.kind,n.entry.title,
  n.entry.rustInfo,n.entry.status,n.entry.note,n.entry.detail,[...n.entry.lineNotes],n.entry.unknownMetadata,n.entry.style]);
export const addUnique=(map:Map<Node,Node[]>,from:Node,to:Node)=>{
  const list=map.get(from)??[];
  if(!list.includes(to))list.push(to);
  map.set(from,list);
};
export function reaches(map:Map<Node,Node[]>,start:Node,goal:Node){
  const seen=new Set<Node>(),todo=[start];
  while(todo.length){
    const n=todo.pop()!;
    if(n===goal)return true;
    if(seen.has(n))continue;
    seen.add(n);todo.push(...map.get(n)??[]);
  }
  return false;
}
export type Match={bound:RustBound;target?:Node;state:"已关联"|"已识别，待保存"|"待关联"|"待核对"|"已排除"};
export class RustHierarchy{
  readonly parents=new Map<Node,Node[]>();
  readonly impls=new Map<Node,Node[]>();
  readonly owners=new Map<Node,Node[]>();
  readonly declarations=new Map<Node,Node[]>();
  readonly edges:ReturnType<typeof rustEdges>;
  private rawParents=new Map<Node,Node[]>();
  private definitions=new Map<string,Node[]>();
  constructor(readonly nodes:Node[],readonly catalog:ReferenceCatalog,readonly info=(n:Node)=>n.entry.rustInfo){
    for(const node of nodes){
      if(node.entry.kind!=="trait"||node.shared)continue;
      const name=info(node)?.owner;
      if(name)this.definitions.set(name,[...this.definitions.get(name)??[],node]);
    }
    this.edges=rustEdges(nodes,catalog);
    const parents=this.rawParents,owners=new Map<Node,Node[]>(),traits=new Map<Node,Node[]>();
    for(const edge of this.edges){
      const {source:s,target:t,record:{kind}}=edge;
      if(edge.error||!t)continue;
      if(kind==="Rust父Trait")addUnique(parents,s,t);
      if(kind==="RustTrait声明")addUnique(traits,s,t);
      if(ownershipKind(kind))addUnique(owners,reverseOwner(kind)?s:t,reverseOwner(kind)?t:s);
    }
    for(const edge of this.edges){
      const {source:s,target:t,record:{kind}}=edge;
      if(edge.error||!t)continue;
      if(kind==="Rust父Trait"){
        if(reaches(parents,t,s))edge.error="父 Trait 循环";
        else addUnique(this.parents,s,t);
      }else if(kind==="RustTrait声明"){
        if(traits.get(s)!.length>1)edge.error="实现对应多个 Trait 声明";
        else if((info(s)?.role==="impl"||s.entry.kind==="impl")&&(t.entry.kind==="trait"||info(t)?.role==="trait")){
          addUnique(this.declarations,s,t);
          addUnique(this.impls,t,s);
        }
      }else if(ownershipKind(kind)){
        const [impl,owner]=reverseOwner(kind)?[s,t]:[t,s];
        if(owners.get(impl)!.length>1||reaches(owners,owner,impl))edge.error="实现归属冲突或循环";
        else addUnique(this.owners,impl,owner);
      }
    }
  }
  cycle(source:Node,target:Node){return reaches(this.rawParents,target,source);}
  matches(ref:Ref,info:RustInfo,source?:Node):Match[]{
    const linked=source?(info.role==="trait"?this.parents:this.declarations).get(source)??[]:[];
    return info.bounds.map(bound=>{
      const hits=(bound.qualified&&rustSourceRoot(ref.path)?this.definitions.get(bound.qualified)??[]:[])
        .filter(n=>sameRevision(ref,n.entry.ref));
      const target=hits.length===1&&eligible(hits[0])?hits[0]:undefined;
      const saved=linked.find(n=>bound.qualified&&this.info(n)?.owner===bound.qualified);
      const cycle=target&&source&&this.cycle(source,target);
      const conflict=source&&this.edges.some(e=>e.source===source&&e.error&&declarationEdge(e.record.kind));
      const state=saved?"已关联":info.excluded.includes(boundKey(bound))?"已排除":
        conflict||cycle||hits.length&&!target||info.role==="impl"&&linked.length?"待核对":target?"已识别，待保存":"待关联";
      return {bound,target:saved??target,state};
    });
  }
}

export type Choice={node:Node;kind:"Rust父Trait"|"RustTrait声明"|"Rust实现所属类型";auto?:RustBound};
export type Review={newTraits?:string[];info:RustInfo;choices:Choice[];remove:Relation[]};
export function applyReview(graph:RustHierarchy,index:VaultIndex,source:Node,review:Review,detail:string){
  const {choices,remove,info}=review,ref=source.entry.ref;
  if(!eligible(source)||info.role!==source.entry.kind||info.url!==ref.url)throw Error("来源已变化，请重新核对。");
  const removed=new Set(remove.map(r=>r.raw));
  const rows=detail.split("\n"),records=relations(detail);
  for(const r of remove){
    if(!records.some(x=>x.raw===r.raw))throw Error("原关联已变化，请重新打开。");
  }
  detail=rows.filter((_,i)=>!records.some(r=>r.row===i&&removed.has(r.raw))).join("\n");
  const existing=graph.nodes.find(n=>nodeKey(n)===nodeKey(source));
  const active=graph.edges.filter(e=>!(e.source===existing&&removed.has(e.record.raw)));
  const owners=active.filter(e=>e.record.kind==="Rust实现所属类型"&&e.source===existing||
    ownershipKind(e.record.kind)&&!reverseOwner(e.record.kind)&&e.target===existing);
  const traits=active.filter(e=>e.record.kind==="RustTrait声明"&&e.source===existing);
  const seen=new Set<string>();
  for(const pick of choices){
    const node=graph.catalog.current(pick.node),kind=pick.kind;
    if(!eligible(node)||snapshotKey(node)!==snapshotKey(pick.node)||!sameRevision(ref,node.entry.ref))
      throw Error("目标已变化或来源版本不匹配，请重新选择。");
    if(node===existing||node.entry.ref.url===ref.url||seen.has(nodeKey(node)))throw Error("不能重复关联或关联自身。");
    seen.add(nodeKey(node));
    if(kind==="Rust父Trait"){
      if(existing&&graph.cycle(existing,node))throw Error("父 Trait 关联会形成循环。");
      if(active.some(e=>e.source===existing&&e.target===node&&e.record.kind===kind))throw Error("父 Trait 已关联。");
    }else if(kind==="Rust实现所属类型"){
      if(owners.length||choices.filter(c=>c.kind===kind).length>1)throw Error("请先解除原所属类型，旧链接须从原 Class 解除。");
    }else{
      if(traits.length||choices.filter(c=>c.kind===kind).length>1||!info.bounds.length)
        throw Error("请先核对实现头并解除原 Trait。");
      const expected=info.bounds[0].qualified,actual=node.entry.rustInfo?.owner;
      if(expected&&actual&&expected!==actual)throw Error("该实现对应 "+expected+"，目标为 "+actual+"，请重新核对。");
    }
    if(pick.auto&&!graph.matches(ref,info,existing).some(m=>m.target===node&&m.state==="已识别，待保存"&&
        boundKey(m.bound)===boundKey(pick.auto!)))throw Error("匹配结果已变化，请重新识别。");
    const link=index.target(node,source.path);
    if(!link||graph.catalog.lookup(link,source.path)!==node)throw Error("无法唯一定位目标块。");
    const line=pick.auto?.line??ref.start;
    const condition=pick.auto?"源码确认 · "+pick.auto.qualified:"人工确认 · "+info.header.replace(/[[\]<>]/g," ");
    detail=editRelation({...source,entry:{...source.entry,detail}},undefined,{target:node,link,input:{kind,line,condition}});
  }
  return detail;
}

export async function hierarchy(app:App,index:VaultIndex,refresh=false){
  if(refresh)index.clear();
  const {nodes,failed,conflicts}=await index.refreshForLink();
  const catalog=new ReferenceCatalog(app,nodes,failed,conflicts);
  if(refresh&&catalog.warning)throw Error(catalog.warning);
  return new RustHierarchy(nodes,catalog);
}
export function asSource(path:string,value:Pick<Entry,"ref"|"kind"|"title"|"rustInfo"|"detail">,id="co-new"):Node{
  return {path,entry:{...value,id,note:"",lineNotes:new Map(),unknownMetadata:[],style:{icon:"none",color:"default"},indent:"",from:0,to:0}};
}

export type RustProof={link:string;digest:string;kind:Choice["kind"];auto?:RustBound};
export async function reviewProof(index:VaultIndex,path:string,choices:Choice[]):Promise<RustProof[]>{
  return Promise.all(choices.map(async({node,kind,auto})=>({
    link:index.target(node,path)!,digest:await fingerprint(snapshotKey(node)),kind,auto
  })));
}

// Rebuild the selected edges from the final patch, including after a draft restart.
// The draft contains fingerprints and paths, never a copy of the target note.
export async function verifyReview(app:App,index:VaultIndex,path:string,entry:Entry,proof?:RustProof[]){
  if(!proof?.length)return;
  const graph=await hierarchy(app,index,true),source={path,entry};
  const prior=graph.nodes.find(n=>nodeKey(n)===nodeKey(source));
  const info=entry.rustInfo;
  if(!info||info.role!==entry.kind)throw Error("Rust 归属来源已变化。");
  const records=relations(entry.detail),choices:Choice[]=[];
  const rows=new Set<number>();
  for(const p of proof){
    const node=graph.catalog.lookup(p.link,path);
    const row=records.find(r=>r.kind===p.kind&&r.link===p.link);
    if(!node||!row||await fingerprint(snapshotKey(node))!==p.digest)throw Error("关联目标已变化，请保留草稿并重新核对。");
    choices.push({node,kind:p.kind,auto:p.auto});rows.add(row.row);
  }
  const remove=prior?relations(prior.entry.detail).filter(r=>!records.some(next=>next.raw===r.raw)):[];
  const base=entry.detail.split("\n").filter((_,i)=>!rows.has(i)).join("\n");
  const old=[base,...remove.map(r=>r.raw)].filter(Boolean).join("\n");
  const checked=relations(applyReview(graph,index,source,{info,remove,choices},old));
  if(!records.every(r=>checked.some(c=>c.raw===r.raw)))throw Error("关联预览已变化，请重新核对。");
}
