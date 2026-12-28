import type {App} from "obsidian";
import {declaration,scanDeclarations} from "./declarations";
import {sameRevision} from "./field-access";
import {fieldDescription} from "./field-groups";
import {contains,fileRange} from "./ranges";
import {ReferenceCatalog} from "./reference-catalog";
import {relationIndex} from "./relations";
import type {Ref,SourceStore} from "./source";
import {scanC} from "./structure";
import type {IndexedNode,IndexSnapshot} from "./vault-index";

// Only a single unqualified type is safe for an automatic name lookup.
export function typeName(text:string){
  const base=text.replace(/\[[\w\s]*\]/g," ").replace(/\*/g," ")
    .replace(/\b(?:const|volatile|restrict|__rcu|__user|__percpu|__iomem)\b/g," ").trim();
  return /^(?:(?:struct|union|enum|class|interface)\s+)?([A-Za-z_]\w*)$/.exec(base)?.[1];
}

function localStructure(lines:string[],ref:Ref,name:string){
  const scan=scanC(lines),matches=new Map<string,Ref>();
  const header=new RegExp("\\bstruct\\s+"+name+"\\s*(?:\\{|$)");
  for(const [i,line] of scan.clean.entries()){
    if(!header.test(line))continue;
    const found=scanDeclarations(lines,fileRange(ref,i+1,i+1),scan).structure;
    if(found?.name===name)matches.set(found.root.url,found.root);
  }
  if(matches.size===1)return matches.values().next().value;
}

export async function fieldTypeTargets(app:App,store:SourceStore,snapshot:IndexSnapshot,field:IndexedNode,inferred?:string){
  const catalog=new ReferenceCatalog(app,snapshot.nodes,snapshot.failed,snapshot.conflicts);
  const source=catalog.current(field),e=source.entry,decl=declaration(e);
  const owner=catalog.ancestors(source)[0],parent=owner?.entry;
  if(!decl?.field||e.unsafeMetadata||!parent||owner.duplicateId||parent.unsafeMetadata||declaration(parent)?.qualified!==decl.name||
    !contains(parent.ref,e.ref)||decl.qualified!==declaration(field.entry)?.qualified||
    e.fieldType!==field.entry.fieldType||e.detail!==field.entry.detail)
    throw Error("字段声明已变化，请重新选择。");
  const choices=snapshot.nodes.filter(n=>!n.shared&&!n.duplicateId&&!n.entry.unsafeMetadata&&
    sameRevision(n.entry.ref,e.ref)&&declaration(n.entry)?.field==="");
  const links=relationIndex([source],catalog).filter(r=>r.record.kind==="内嵌"||r.record.kind==="指针");
  const broken=links.find(r=>r.error);
  if(broken)throw Error("字段的"+broken.record.kind+"关系已失效，请在「源码关系」中修复。"+broken.error);
  const linked=choices.filter(n=>links.some(r=>r.target===n));
  const explicit=e.fieldType||inferred;
  const named=explicit&&typeName(explicit);
  if(linked.length){
    const exact=linked.filter(n=>declaration(n.entry)?.name===named);
    if(exact.length)return {nodes:exact,name:named};
    // An alias may be intentional, or the field may have changed since linking.
    return {nodes:linked,name:decl.qualified,confirm:!!named};
  }

  let lines:string[]|undefined;
  const load=async()=>{
    try{return lines??=await store.get(e.ref);}
    catch{return undefined;}
  };
  let type=explicit;
  if(!type&&e.ref.url!==parent.ref.url){
    const content=await load();
    if(content)type=fieldDescription(e,content).type;
  }
  const name=type&&typeName(type);
  const matches=name?choices.filter(n=>declaration(n.entry)?.name===name):[];
  if(matches.length)return {nodes:matches,name};
  if(name&&!snapshot.failed.length){
    const content=/\.(?:c|h)$/i.test(e.ref.path)?await load():undefined;
    const local=content&&localStructure(content,e.ref,name);
    if(local)return {nodes:[],name,local};
  }
  return {nodes:choices,name,search:true};
}
