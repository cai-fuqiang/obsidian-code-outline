import {fileKey,identity,nodeKind,revision} from "./knowledge-search";
import type {ReadingGraph} from "./reading-entries";
import {rustSymbols,type RustVisibility,type RustSymbol} from "./rust-class";
import {rustCaption} from "./rust-titles";
import type {SourceStore} from "./source";
import type {IndexedNode as Node} from "./vault-index";

export type Page={file:string}|{type:string}|{node:string};
export const sourceFile=(n:Node)=>JSON.stringify([revision(n),fileKey(n)]);
export const isType=(n:Node)=>["class","struct"].includes(nodeKind(n))||
  n.entry.kind==="block"&&/^(enum|type|trait) /.test(n.entry.title);
const rust=(n:Node)=>/\.rs$/i.test(n.entry.ref.path);
const typeName=(n:Node)=>n.entry.title.replace(/^(struct|enum) /,"");
export const shortName=(n:Node)=>rustCaption(n.entry)?.name??n.entry.title;
export function bucket<T>(groups:Map<string,T[]>,key:string,item:T){
  const rows=groups.get(key)??[];
  rows.push(item);groups.set(key,rows);
}

// Match symbols against a pinned file, never against a display name alone.
type Evidence={symbol:RustSymbol;visibility?:RustVisibility};
export async function cachedSymbols(nodes:Node[],store:SourceStore,valid:()=>boolean){
  const files=new Map<string,Node[]>(),result=new Map<Node,Evidence>();
  for(const n of nodes)if(rust(n)&&(n.entry.kind==="function"||isType(n)))bucket(files,sourceFile(n),n);
  if(!files.size)return result;
  const available=await store.cachedKeys();
  for(const group of files.values()){
    if(!valid())break;
    const ref=group[0].entry.ref;
    if(!available(ref))continue;
    const lines=await store.cached(ref);
    if(!lines?.length||!valid())continue;
    const visibility=new Map<string,RustVisibility>(),byLine=new Map<string,RustSymbol[]>();
    for(const s of rustSymbols(lines,ref,visibility))bucket(byLine,s.kind+":"+s.ref.start,s);
    for(const n of group){
      const e=n.entry;
      const matches=(byLine.get(nodeKind(n)+":"+e.ref.start)??[]).filter(s=>
        (e.ref.start===e.ref.end||s.ref.end===e.ref.end)&&(!e.rustMethod||e.rustMethod===s.title));
      const symbol=matches.length===1?matches[0]:matches.find(s=>s.title===e.title&&matches.filter(m=>m.title===s.title).length===1);
      if(symbol)result.set(n,{symbol,visibility:visibility.get(symbol.ref.url+" "+symbol.title)});
    }
  }
  return result;
}

export class FocusIndex{
  readonly files=new Map<string,Node[]>();
  readonly types=new Map<string,Node[]>();
  private keys=new Map<Node,string>();
  readonly methods=new Map<string,Node[]>();
  readonly parents=new Map<Node,string>();
  readonly children=new Map<Node,Node[]>();
  readonly names=new Map<string,string>();
  readonly collisions=new Map<string,Node[]>();
  readonly byId=new Map<string,Node>();
  constructor(readonly nodes:Node[],readonly graph:ReadingGraph,readonly evidence=new Map<Node,Evidence>()){
    const key=(n:Node,name:string)=>JSON.stringify([sourceFile(n),name]);
    // A saved Class parent is evidence even without the whole impl in cache.
    // Keep unrelated same-name records separate when only their titles match.
    const inferred=new Map<Node,string>();
    for(const [n,{symbol}] of evidence){
      if(!symbol.owner)continue;
      const owner=graph.catalog.ancestors(n).find(p=>p.entry.kind==="class"&&sourceFile(p)===sourceFile(n));
      if(owner&&symbol.owner.split("::").at(-1)===typeName(owner).split("::").at(-1))
        inferred.set(owner,symbol.owner);
    }
    for(const n of nodes){
      this.byId.set(identity(n),n);
      bucket(this.files,sourceFile(n),n);
      if(!isType(n))continue;
      const verified=evidence.get(n)?.symbol.title.replace(/^(struct|enum) /,"")??inferred.get(n);
      const parent=graph.catalog.ancestors(n).find(p=>p.entry.kind==="class"&&sourceFile(p)===sourceFile(n));
      const member=parent&&n.entry.kind!=="class"&&["struct","block"].includes(nodeKind(n))&&
        typeName(n).split("::").at(-1)===typeName(parent).split("::").at(-1);
      const id=member?this.keys.get(parent)!:verified?key(n,verified):identity(n);
      this.keys.set(n,id);
      if(!this.names.has(id))this.names.set(id,verified??typeName(n));
      bucket(this.types,id,n);
    }
    for(const n of nodes){
      const e=n.entry,ancestors=graph.catalog.ancestors(n);
      const parent=ancestors.find(p=>sourceFile(p)===sourceFile(n)&&(p.entry.kind==="function"||isType(p)));
      if(parent){
        const list=this.children.get(parent)??[];
        list.push(n);this.children.set(parent,list);
      }
      if(e.kind!=="function"||!rust(n))continue;
      const owner=evidence.get(n)?.symbol.owner;
      const id=owner?key(n,owner):parent&&isType(parent)?this.keys.get(parent):undefined;
      if(!id)continue;
      if(owner)this.names.set(id,owner);
      this.parents.set(n,id);
      bucket(this.methods,id,n);
    }
    for(const [id,rows] of this.types){
      const primary=rows.find(n=>n.entry.kind==="class")??rows[0];
      this.types.set(id,[primary,...rows.filter(n=>n!==primary)]);
      for(const n of rows)if(n!==primary)this.parents.set(n,id);
    }
    for(const n of nodes)if(this.section(n))bucket(this.collisions,shortName(n),n);
  }
  typeKey(n:Node){
    return this.keys.get(n)!;
  }
  section(n:Node){
    if(this.parents.has(n))return "";
    if(isType(n))return "类型";
    if(n.entry.kind==="function"){
      if(!rust(n))return "函数";
      if(this.evidence.get(n)?.visibility==="public")return "公开函数";
    }
    if(n.entry.kind==="macro"||n.entry.kind==="global"&&!this.graph.catalog.ancestors(n).some(isType))return "其他定义";
    return "";
  }
  priority(n:Node){
    if(isType(n))return 0;
    if(this.section(n))return 1;
    if(n.entry.kind==="function")return this.parents.has(n)?2:3;
    return nodeKind(n)==="field"?4:5;
  }
  methodGroup(n:Node){
    const name=this.evidence.get(n)?.symbol.title??n.entry.rustMethod??n.entry.title;
    const trait=/^<.+ as (.+)>::/.exec(name);
    return trait?"impl "+trait[1]:this.visibility(n,"方法");
  }
  visibility(n:Node,suffix="函数"){
    switch(this.evidence.get(n)?.visibility){
      case "public":return "公开"+suffix;
      case "restricted":return "受限"+suffix;
      case "private":return "内部"+suffix;
      default:return "可见性未知";
    }
  }
  context(n:Node):Page{
    const parent=this.graph.catalog.ancestors(n).find(a=>sourceFile(a)===sourceFile(n)&&(isType(a)||a.entry.kind==="function"));
    if(n.entry.kind==="function")return {node:identity(n)};
    if(isType(n))return {type:this.typeKey(n)};
    return parent?this.context(parent):{file:sourceFile(n)};
  }
}
