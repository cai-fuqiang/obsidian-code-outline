import {fileKey,identity,nodeKind,revision} from "./knowledge-search";
import type {ReadingGraph} from "./reading-entries";
import {rustSymbols,type RustVisibility,type RustSymbol} from "./rust-class";
import {modulePath,rustCaption,rustSourceRoot} from "./rust-titles";
import {contains} from "./ranges";
import {RustHierarchy,reverseOwner,declarationEdge,scoped} from "./rust-hierarchy";
import type {SourceStore} from "./source";
import type {IndexedNode as Node} from "./vault-index";

export type Page={file:string}|{type:string}|{node:string};
export const sourceFile=(n:Node)=>JSON.stringify([revision(n),fileKey(n)]);
export const isType=(n:Node)=>["class","struct","trait","impl"].includes(nodeKind(n))||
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
function ownerKey(n:Node,name:string){
  const path=n.entry.ref.path,root=modulePath(path)?.split("::")[0];
  // The display prefix is derived from the crate directory. Keep the entire
  // directory path so two workspace crates with the same basename stay apart.
  if(root&&name.replace(/^trait /,"").startsWith(root+"::")){
    return JSON.stringify([revision(n),rustSourceRoot(path),name]);
  }
  return JSON.stringify([sourceFile(n),name]);
}

// In an offline archive, require a qualified Class and a matching direct
// child at the same source, never just two matching display titles.
function savedOwner(parent:Node,child:Node){
  const name=parent.entry.title,e=child.entry;
  if(!/^(?:[a-z_]\w*::)+[A-Z]\w*$/.test(name)||!contains(parent.entry.ref,e.ref))return;
  if(nodeKind(child)==="struct"&&e.title==="struct "+name)return name;
  if(e.kind==="function"){
    const m=/^(?:<([\w:]+) as [\w:]+>|([\w:]+))::\w+\(\)$/.exec(e.rustMethod??e.title);
    if(m&&(m[1]??m[2])===name)return name;
  }
}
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
    const classes:RustSymbol[]=[];
    for(const s of rustSymbols(lines,ref,visibility)){
      if(s.kind==="class")classes.push(s);
      bucket(byLine,s.kind+":"+s.ref.start,s);
    }
    for(const n of group){
      const e=n.entry;
      const matches=e.kind==="class"||scoped(e.kind)?classes.filter(s=>s.parts?.some(part=>
        contains(e.ref,part.ref)||e.ref.start===e.ref.end&&e.ref.start===part.ref.start)):
        (byLine.get(nodeKind(n)+":"+e.ref.start)??[]).filter(s=>
          (e.ref.start===e.ref.end||s.ref.end===e.ref.end)&&(!e.rustMethod||e.rustMethod===s.title));
      const symbol=matches.length===1?matches[0]:matches.find(s=>s.title===e.title&&matches.filter(m=>m.title===s.title).length===1);
      if(symbol)result.set(n,{symbol,visibility:visibility.get(symbol.ref.url+" "+symbol.title)});
    }
  }
  return result;
}

export class FocusIndex{
  readonly rust:RustHierarchy;
  readonly files=new Map<string,Node[]>();
  readonly types=new Map<string,Node[]>();
  private keys=new Map<Node,string>();
  readonly methods=new Map<string,Node[]>();
  private traits=new Map<Node,string>();
  readonly links=new Map<string,{target:Node;kind:string;manual:boolean}[]>();
  readonly parents=new Map<Node,string>();
  readonly children=new Map<Node,Node[]>();
  readonly names=new Map<string,string>();
  readonly collisions=new Map<string,Node[]>();
  readonly byId=new Map<string,Node>();
  constructor(readonly nodes:Node[],readonly graph:ReadingGraph,readonly evidence=new Map<Node,Evidence>()){
    // A saved Class parent is evidence even without the whole impl in cache.
    // Keep unrelated same-name records separate when only their titles match.
    this.rust=new RustHierarchy(nodes,graph.catalog,n=>{
      if(n.entry.rustInfo)return n.entry.rustInfo;
      const parts=evidence.get(n)?.symbol.parts?.filter(p=>contains(n.entry.ref,p.ref));
      return parts?.length===1&&parts[0].ref.url===n.entry.ref.url?parts[0].info:undefined;
    });
    const inferred=new Map<Node,string>();
    for(const n of nodes){
      if(!rust(n)||!["function","struct"].includes(nodeKind(n)))continue;
      const owner=graph.catalog.ancestors(n)[0];
      if(owner?.entry.kind!=="class"||sourceFile(owner)!==sourceFile(n))continue;
      const name=evidence.get(n)?.symbol.owner??(!evidence.has(n)&&savedOwner(owner,n));
      if(name&&name.split("::").at(-1)===typeName(owner).split("::").at(-1))
        inferred.set(owner,name);
    }
    for(const n of nodes){
      this.byId.set(identity(n),n);
      bucket(this.files,sourceFile(n),n);
      if(!isType(n))continue;
      const verified=evidence.get(n)?.symbol.title.replace(/^(struct|enum) /,"")??inferred.get(n);
      const parent=graph.catalog.ancestors(n).find(p=>p.entry.kind==="class"&&sourceFile(p)===sourceFile(n));
      const member=parent&&n.entry.kind!=="class"&&["struct","block"].includes(nodeKind(n))&&
        typeName(n).split("::").at(-1)===typeName(parent).split("::").at(-1);
      const id=scoped(n.entry.kind)?identity(n):member?this.keys.get(parent)!:verified?ownerKey(n,verified):identity(n);
      this.keys.set(n,id);
      if(!this.names.has(id))this.names.set(id,scoped(n.entry.kind)?n.entry.title:verified??typeName(n));
    }
    // A saved block link survives cache eviction and user-defined titles.
    // Resolve the physical impl and its children without moving either note.
    const edges=this.rust.edges,explicit=new Map<Node,Node>();
    for(const {source,target,record,error} of edges){
      if(error||!target||declarationEdge(record.kind))continue;
      if(reverseOwner(record.kind))explicit.set(source,target);
      else explicit.set(target,source);
      const trait=/^源码确认 · .+ · impl (.+) for [\w:]+$/.exec(record.condition)?.[1];
      if(trait)this.traits.set(record.kind==="Rust所属类型"?source:target,trait);
    }
    const linkedKey=(n:Node)=>{
      const seen=new Set<Node>();
      while(explicit.has(n)){
        if(seen.has(n))return;
        seen.add(n);n=explicit.get(n)!;
      }
      return this.keys.get(n);
    };
    const originalKeys=new Map(this.keys);
    for(const [n,id] of originalKeys){
      const parent=graph.catalog.ancestors(n)[0];
      const resolved=linkedKey(explicit.has(n)?n:parent?.entry.kind==="class"&&id===originalKeys.get(parent)?parent:n)??id;
      this.keys.set(n,resolved);
      bucket(this.types,resolved,n);
    }
    for(const {source,target,record,error} of edges){
      if(error||!target)continue;
      if(record.kind==="Rust父Trait"||record.kind==="RustTrait声明"&&source.entry.kind==="impl")continue;
      const reverse=reverseOwner(record.kind),id=this.keys.get(reverse?target:source);
      const destination=reverse?source:target;
      if(id&&!this.links.get(id)?.some(l=>l.target===destination))
        bucket(this.links,id,{target:destination,kind:record.kind==="Rust所属类型"?"Rust成员方法":record.kind,manual:record.condition.startsWith("人工确认")});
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
      const linked=parent&&scoped(parent.entry.kind)?this.keys.get(parent):explicit.has(n)?linkedKey(n):parent&&explicit.has(parent)?linkedKey(parent):undefined;
      const id=linked??(owner?ownerKey(n,owner):parent&&isType(parent)&&!evidence.has(n)?this.keys.get(parent):undefined);
      if(!id)continue;
      if(owner&&!linked)this.names.set(id,owner);
      this.parents.set(n,id);
      bucket(this.methods,id,n);
    }
    for(const [id,rows] of this.types){
      const declaration=rows.find(n=>nodeKind(n)==="struct");
      const primary=declaration&&rows.find(n=>n.entry.kind==="class"&&contains(n.entry.ref,declaration.entry.ref))
        ||declaration||rows.find(n=>n.entry.kind==="class"&&!explicit.has(n))||rows[0];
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
    const saved=this.evidence.get(n)?.symbol.part?.trait??this.traits.get(n)??this.traits.get(this.graph.catalog.ancestors(n)[0]);
    if(saved)return "impl "+saved;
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
