import type {App} from "obsidian";
import {callEdges,CallTree,verifyEdge,type Edge} from "./call-tree";
import {sameRevision} from "./field-access";
import {ReferenceCatalog,nodeKey} from "./reference-catalog";
import {compare,identity} from "./knowledge-search";
import type {IndexedNode,IndexSnapshot} from "./vault-index";

export type Route={root:IndexedNode;edges:Edge[];selected?:Edge;boundary?:string};
type Group={root:IndexedNode;routes:Route[]};
type Info={up:number;down:number;sites:IndexedNode[];issues:string[];uncertain:boolean};
const empty=():Info=>({up:0,down:0,sites:[],issues:[],uncertain:false});
function add(map:Map<IndexedNode,Edge[]>,key:IndexedNode,edge:Edge){
  const list=map.get(key)??[];list.push(edge);map.set(key,list);
}
export function definition(node:IndexedNode){
  if(node.shared||node.entry.kind!=="function"||node.duplicateId||node.entry.unsafeMetadata)
    throw Error("仅可标记有效的原始函数定义。");
  return node;
}

// Object keys always belong to one full, unfiltered physical snapshot.
export class ReadingGraph {
  readonly catalog:ReferenceCatalog;
  readonly tree:CallTree;
  readonly targets=new Map<IndexedNode,Edge[]>();
  readonly incoming=new Map<IndexedNode,Edge[]>();
  readonly outgoing=new Map<IndexedNode,Edge[]>();
  readonly manual=new Set<IndexedNode>();
  readonly functions:IndexedNode[];
  private details=new Map<IndexedNode,Info>();
  constructor(app:App,snapshot:IndexSnapshot,marks?:ReadonlyMap<string,string>){
    const c=this.catalog=new ReferenceCatalog(app,snapshot.nodes,snapshot.failed,snapshot.conflicts);
    this.functions=snapshot.nodes.filter(n=>!n.shared&&n.entry.kind==="function");
    const warn=(n:IndexedNode,msg:string,up=false)=>{
      const info=this.info(n);
      if(!info.issues.includes(msg))info.issues.push(msg);
      if(up)info.uncertain=true;
    };
    for(const n of this.functions){
      if(n.duplicateId||n.entry.unsafeMetadata)warn(n,n.duplicateId?"块 ID 重复":"元数据损坏",true);
      else if(marks?.has(identity(n)))this.manual.add(n);
    }
    const raw=callEdges(c,snapshot,(site,reason,to)=>{
      warn(site,reason);
      const owner=c.owner(site);
      if(owner)warn(owner,"下游失效 · "+reason);
      if(to)warn(to,"上游失效 · "+reason,true);
    });
    for(const {site,to,record} of raw.candidates){
      warn(site,"待确认 · "+record!.condition);warn(to,"待确认 · "+record!.condition,true);
    }
    for(const [to,edges] of raw.incoming){
      const records=new Map<string,number>();
      const key=(e:Edge)=>JSON.stringify([nodeKey(e.site),e.record?.raw]);
      for(const e of edges)if(e.record)records.set(key(e),(records.get(key(e))??0)+1);
      for(const e of edges){
        const {from,site,record}=e;
        if(to.entry.kind!=="function"){warn(site,"目标未标记为函数定义");continue;}
        if(!sameRevision(site.entry.ref,to.entry.ref)){
          warn(site,"跨版本或仓库");warn(to,"跨版本或仓库的调用现场",true);
          warn(from,"下游跨版本或仓库");continue;
        }
        if(record&&records.get(key(e))!>1){warn(site,"条件记录重复");warn(to,"条件记录重复",true);continue;}
        add(this.targets,site,e);
        if(from===site){
          this.info(to).sites.push(site);warn(to,"已知调用现场，所属函数未知",true);continue;
        }
        add(this.incoming,to,e);add(this.outgoing,from,e);
      }
    }
    for(const [n,list] of this.incoming)this.info(n).up=new Set(list.map(e=>e.from)).size;
    for(const [n,list] of this.outgoing)this.info(n).down=new Set(list.map(e=>e.to)).size;
    this.tree=new CallTree(c,snapshot,{incoming:this.incoming,outgoing:this.outgoing,candidates:[],problems:raw.problems});
  }
  info(n:IndexedNode){
    if(!this.details.has(n))this.details.set(n,empty());
    return this.details.get(n)!;
  }
  role(n:IndexedNode,manual=this.manual){
    if(n.shared)return "共享映射，请返回原分析";
    if(manual.has(n))return "手动入口";
    const info=this.info(n);
    if(info.uncertain||(!info.up&&this.catalog.warning))return "上游待核对";
    if(info.up)return "被调用函数";
    return info.down?"推测入口":"未建立关系";
  }
  trace(target:IndexedNode,manual=this.manual,through=new Set<IndexedNode>()){
    return new EntrySearch(this,target,manual,through);
  }
  verify(route:Route){
    const root=definition(this.catalog.current(route.root));
    for(const e of route.edges)verifyEdge(this.catalog,e);
    if(route.selected)verifyEdge(this.catalog,route.selected);
    if(route.boundary&&this.role(root)!==route.boundary)throw Error("入口状态已变化，请重新追溯。");
  }
  // Only components unreachable from any visible starting point need extra
  // top-level rows. Do not enumerate paths to construct the sidebar.
  sections(){
    const sections=new Map(["手动入口","推测入口","待核对或循环","未建立关系"].map(k=>[k,[] as IndexedNode[]]));
    const reached=new Set<IndexedNode>();
    for(const n of this.functions){
      const role=this.role(n);
      if(role==="被调用函数")continue;
      sections.get(role==="上游待核对"?"待核对或循环":role)!.push(n);reached.add(n);
    }
    for(const n of reached)for(const e of this.outgoing.get(n)??[])reached.add(e.to);
    // Find back edges in remaining components without recursing through a
    // potentially deep graph. A leaf downstream of a cycle is not a root.
    const active=new Set<IndexedNode>(),cycles=new Set<IndexedNode>();
    for(const start of this.functions){
      if(reached.has(start))continue;
      const stack=[{node:start,index:0}];
      while(stack.length){
        const frame=stack.at(-1)!,n=frame.node;
        reached.add(n);active.add(n);
        const next=this.outgoing.get(n)?.[frame.index++]?.to;
        if(!next){active.delete(n);stack.pop();}
        else if(active.has(next))cycles.add(next);
        else if(!reached.has(next))stack.push({node:next,index:0});
      }
    }
    for(const n of cycles)sections.get("待核对或循环")!.push(n);
    return sections;
  }
}

export class EntrySearch {
  private groups=new Map<IndexedNode,Group>();
  private work:Generator<Route|undefined>;
  private cycle=false;
  private blocked=new Set<string>();
  private depth=32;
  constructor(private graph:ReadingGraph,target:IndexedNode,private manual:Set<IndexedNode>,private through:Set<IndexedNode>){
    this.work=this.walk(target);
  }
  private *walk(target:IndexedNode):Generator<Route|undefined>{
    let queue:Route[]=[{root:target,edges:[]}];
    while(queue.length){
      const level=queue;queue=[];
      for(const route of level){
        const {root,edges}=route;
        const incoming=this.graph.incoming.get(root)??[];
        if(this.manual.has(root)&&!this.through.has(root)||!incoming.length&&this.graph.role(root,this.manual)==="推测入口"){
          yield {...route,boundary:this.graph.role(root,this.manual)};continue;
        }
        if(!incoming.length){
          if(root!==target)for(const issue of this.graph.info(root).issues)this.blocked.add(root.entry.title+" · "+issue);
          continue;
        }
        if(edges.length>=this.depth){this.depth+=32;this.paused=true;yield;}
        for(const edge of incoming){
          if(edge.from===root||edges.some(e=>e.to===edge.from))this.cycle=true;
          else queue.push({root:edge.from,edges:[edge,...edges]});
          yield;
        }
      }
    }
  }
  private paused=false;
  next(){
    let partial=true;
    this.paused=false;
    for(let steps=0,count=0;steps<2000&&count<10;steps++){
      const step=this.work.next();
      if(step.done){partial=false;break;}
      if(this.paused)break;
      if(!step.value)continue;
      const route=step.value,root=route.root;
      if(!this.groups.has(root))this.groups.set(root,{root,routes:[]});
      this.groups.get(root)!.routes.push(route);count++;
    }
    const groups=[...this.groups.values()].sort((a,b)=>Number(this.manual.has(b.root))-Number(this.manual.has(a.root))||
      a.routes[0].edges.length-b.routes[0].edges.length||compare(a.root.entry.ref.path,b.root.entry.ref.path)||
      a.root.entry.ref.start-b.root.entry.ref.start||compare(nodeKey(a.root),nodeKey(b.root)));
    return {groups,partial,cycle:this.cycle,blocked:[...this.blocked]};
  }
}
