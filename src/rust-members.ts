import type {Entry} from "./formats";
import type {Ref,SourceStore} from "./source";
import {contains,label} from "./ranges";
import {rustSymbols,type RustPart,type RustSymbol} from "./rust-class";
import {legacyRustName,rustSourceRoot} from "./rust-titles";
import {editRelation,relationIndex,rustRelation,type Relation,type RustKind} from "./relations";
import {nodeKey,type ReferenceCatalog} from "./reference-catalog";
import type {IndexedNode as Node} from "./vault-index";

export type Assessment={state:"verified"|"manual"|"conflict";kind:RustKind;reason:string};
export type RustPin=Pick<Entry,"ref"|"title"|"kind"|"rustMethod">;
export type Item={owner?:string;part?:RustPart;fn?:RustSymbol;issue?:string;complete?:Ref};
export const rustType=(e:RustPin)=>e.kind==="class"||e.kind==="struct";
export const rustNode=(e:RustPin)=>/\.rs$/i.test(e.ref.path)&&(rustType(e)||e.kind==="trait"||e.kind==="impl"||e.kind==="function");
export const role=(part:RustPart):RustKind=>part.role==="impl"?part.trait?"RustTrait实现":"Rust固有实现":
  part.role==="trait"?"RustTrait声明":"Rust类型定义";
export const describe=(node:Node)=>node.entry.title+" · "+node.entry.ref.path+" "+label(node.entry.ref)+" · "+node.path+"#^"+node.entry.id;

// A review owns its parse cache. Opening another review or saving rechecks
// the pinned source and the current note identities independently.
export function rustInspect(store:SourceStore){
  const files=new Map<string,Promise<{symbols:RustSymbol[];length:number}|undefined>>();
  return async(e:RustPin):Promise<Item>=>{
    const ref=e.ref,key=ref.url.split("#")[0];
    let pending=files.get(key);
    if(!pending){
      pending=store.get(ref,false).then(lines=>({symbols:rustSymbols(lines,ref),length:lines.length}),()=>undefined);
      files.set(key,pending);
    }
    const file=await pending;
    if(!file)return {};
    if(ref.end>file.length)return {issue:"行号超出源码范围"};
    const symbols=file.symbols;
    const functions=symbols.filter(s=>s.kind==="function"&&contains(s.ref,ref));
    const parts=symbols.flatMap(s=>(s.parts??[]).filter(p=>contains(ref,p.ref)).map(part=>({part,owner:s.title})));
    if(e.kind==="function"||!rustType(e)&&!parts.length){
      const exact=functions.filter(f=>f.ref.url===ref.url);
      if(exact.length){
        const matches=e.rustMethod?exact.filter(f=>f.title===e.rustMethod):exact;
        if(matches.length!==1)return {issue:"同行方法不唯一，请在 Rust class 中按限定名选择"};
        const fn=matches[0];
        return {fn,owner:fn.owner,part:fn.part};
      }
      if(functions.length)return {issue:"选区只覆盖方法的一部分，请选择完整方法 "+label(functions[0].ref),
        complete:functions.length===1?functions[0].ref:undefined};
      if(parts.length)return {issue:"所选范围是类型或实现，请选择其中的完整方法"};
    }
    if(parts.length){
      const owners=[...new Set(parts.map(p=>p.owner))];
      const matches=owners.length===1?owners:owners.filter(name=>legacyRustName(e.title,name,ref.path));
      if(matches.length!==1)return {issue:"选区包含多个类型，请缩小范围"};
      const items=parts.filter(p=>p.owner===matches[0]);
      return {owner:matches[0],part:items.length===1?items[0].part:undefined};
    }
    if(rustType(e)&&functions.length)return {issue:"选区属于函数，请先转换为完整方法"};
    const enclosing=symbols.flatMap(s=>(s.parts??[]).filter(p=>contains(p.ref,ref)).map(part=>({part,owner:s.title})));
    if(enclosing.length===1){
      const {owner,part}=enclosing[0];
      if(e.kind==="function"&&part.role==="impl"&&ref.start>part.ref.start&&ref.end<part.ref.end)return {owner};
      return {issue:"选区位于 "+part.label+" 中，请核对完整范围。",complete:part.ref};
    }
    return {};
  };
}

export function assessRust(from:RustPin,to:RustPin,a:Item,b:Item,requested?:RustKind):Assessment{
  const reverse=from.kind==="function",type=reverse?to:from,member=reverse?from:to;
  const base=reverse?b:a,hit=reverse?a:b;
  const actual=reverse?"Rust所属类型":member.kind==="function"?"Rust成员方法":hit.part?role(hit.part):
    member.kind==="struct"?"Rust类型定义":undefined;
  const kind=requested??actual??"Rust固有实现";
  const reject=(reason:string):Assessment=>({state:"conflict",kind,reason});
  const manual=(reason:string):Assessment=>({state:"manual",kind,reason});
  const ok=(reason:string):Assessment=>({state:"verified",kind,reason});
  if(["trait","impl"].includes(from.kind??"")||["trait","impl"].includes(to.kind??"")||
     kind==="Rust父Trait"||kind==="Rust实现所属类型")return reject("请从具体 Trait 或 Impl 节点编辑归属。");
  if(!rustNode(type)||!rustNode(member)||!rustType(type))return reject("请先转换为 Rust 类型、实现或方法");
  if(type.ref.repo.toLowerCase()!==member.ref.repo.toLowerCase()||type.ref.sha!==member.ref.sha)
    return reject("仓库或提交不同，不能建立归属");
  if(a.issue||b.issue)return reject((a.issue||b.issue)!);
  if(actual&&requested&&requested!==actual)return reject("实际关系为 "+actual+"，请重新选择");
  if(hit.fn&&!hit.owner)return reject("源码中是自由函数，不属于任何实现");
  if(member.kind==="function"&&!reverse&&kind!=="Rust成员方法")return reject("请选择成员方法");
  if(!reverse&&member.kind!=="function"&&(kind==="Rust成员方法"||kind==="Rust所属类型"))return reject("目标不是成员方法");
  if(kind==="RustTrait声明"){
    if(hit.owner&&!hit.owner.startsWith("trait "))return reject("目标不是 trait 声明");
    const expected=base.part?.trait?.split("<")[0].split("::").at(-1);
    const name=hit.owner?.replace(/^trait /,"").split("::").at(-1);
    if(expected&&name&&expected!==name)return reject("该实现对应 "+expected+"，目标为 "+name);
    return manual("请核对 trait 声明的导入路径和实现");
  }
  if(!reverse&&member.kind==="class"&&hit.owner&&!hit.part)
    return reject("该 Class 包含多个代码段，请分别选择具体实现。");
  if(base.owner&&hit.owner&&rustSourceRoot(type.ref.path)!==rustSourceRoot(member.ref.path))
    return reject("crate 目录不同，无法归为同一类型");
  if(hit.owner&&base.owner&&hit.owner!==base.owner){
    if((base.part?.unresolved||hit.part?.unresolved)&&hit.owner.split("::").at(-1)===base.owner.split("::").at(-1))
      return manual("同名类型的导入路径不明确，请核对 "+hit.owner+" 与 "+base.owner);
    return reject("目标属于 "+hit.owner+"，当前类型为 "+base.owner);
  }
  if(member.kind==="function"&&!hit.fn)return manual("无法确认方法声明，请核对原文");
  if(!base.owner||!hit.owner)return manual("源码不可用或无法确定类型，请核对原文");
  if(!actual)return manual("包含多个实现，请核对归属或单独选择一段");
  return ok(base.owner+" · "+(hit.part?.label??kind));
}

export function rustEdges(nodes:Node[],catalog:ReferenceCatalog){
  return relationIndex(nodes,catalog).filter(r=>rustRelation(r.record.kind));
}

export type MemberPick={node:Node;check:Assessment;prior?:Relation;reason?:string};
export function checkedLinks(source:Node,picks:MemberPick[],nodes:Node[],catalog:ReferenceCatalog,
    linkFor:(node:Node)=>string|undefined){
  const edges=rustEdges(nodes,catalog).filter(e=>!e.error&&e.target&&
    !picks.some(p=>p.prior?.raw===e.record.raw&&nodeKey(e.source)===nodeKey(source)));
  const owners=new Map<string,string>(),pairs=new Set<string>();
  const add=(s:Node,t:Node,kind:string,validate:boolean)=>{
    if(kind==="Rust父Trait")return;
    const [owner,member]=kind==="Rust所属类型"||kind==="Rust实现所属类型"?[t,s]:[s,t];
    const key=nodeKey(member),id=nodeKey(owner),pair=JSON.stringify([id,key]);
    if(validate&&pairs.has(pair))throw Error("已有关联，请复用原节点或解除后重试。");
    pairs.add(pair);
    if(kind==="RustTrait声明")return;
    if(validate){
      if(owners.has(key)&&owners.get(key)!==id)throw Error("该成员已关联其他类型，请先核对原关系。");
      const seen=new Set([key]);
      for(let parent:string|undefined=id;parent;parent=owners.get(parent)){
        if(seen.has(parent))throw Error("关联会造成 Rust 归属循环。");
        seen.add(parent);
      }
    }
    owners.set(key,id);
  };
  for(const edge of edges)add(edge.source,edge.target!,edge.record.kind,false);
  let detail=source.entry.detail;
  for(const {node,check,prior,reason} of picks){
    if(check.state==="conflict")throw Error(check.reason);
    if(check.state==="manual"&&!reason?.trim())throw Error("请填写人工确认依据。");
    add(source,node,check.kind,true);
    const link=linkFor(node);
    if(!link||catalog.lookup(link,source.path)!==node)throw Error("无法唯一定位目标块，请刷新索引。");
    const condition=check.state==="manual"?"人工确认 · "+reason!.trim():"源码确认 · "+check.reason;
    detail=editRelation({...source,entry:{...source.entry,detail}},prior,
      {target:node,link,input:{kind:check.kind,line:source.entry.ref.start,condition}});
  }
  return detail;
}
