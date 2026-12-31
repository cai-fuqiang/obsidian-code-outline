import {definitionName} from "./symbols";
import {pendingTrait} from "./trait-record";
import {ambiguousRustRange,methodEvidence,rustPart,rustSymbols,type RustSymbol} from "./rust-class";
import {legacyRustName} from "./rust-titles";
import {hasControlCharacter} from "./text-validation";
import {blockIdLines,nodeText, type Entry} from "./formats";
import {kindStyle,qualifiedLink, type Kind} from "./kinds";
import type {FormValue} from "./modal";
import {contains,fileRange,label,sameFile} from "./ranges";
import {snippet,suggestTitle,type Ref} from "./source";
import {scanC,scanSource,supportsStructure} from "./structure";
import {allocateId,applyText,type TextChange} from "./transfer";
import {OutlineTree} from "./tree";
import {identicalRange} from "./vault-index";
import {declaration,hasDeclaration,scanDeclarations,validateDeclaration,type Declaration,type DeclarationScan} from "./declarations";

import {definitionReference,groupId,managed,pending,verifyIdentity} from "./ownership";
export {groupId,pending,managed,sameFileIdentity} from "./ownership";
const archiveHeading=(ref:Ref)=>"# "+ref.path;
export function archivePath(ref:Ref,folder:string) {
  const path=folder+"/"+ref.path+".md";
  if(path.split("/").some(s=>!s || s.startsWith(".") || s.trim()!==s || s.endsWith(".") ||
     hasControlCharacter(s)||/[\\:*?"<>|#^[\]\x7f]/.test(s))) throw Error("归档路径包含空目录、隐藏目录或不支持的字符。");
  return path;
}
export function blockLink(path:string,e:Entry,target?:string,format:"prose"|"native"="prose") {
  if(!path||/[#|[\]\r\n]/.test(path))throw Error("笔记路径无法表示为块引用。");
  const title=e.title.replace(/[[\]|\r\n]/g," ").trim() || label(e.ref);
  const link=target||path.replace(/\.md$/,"")+"#^"+e.id;
  return format==="native"?"[["+link+"|"+title+"]]":qualifiedLink(title,link);
}
export type Definition={ref:Ref;title:string;unique:boolean};
export function enclosing(lines:string[],ref:Ref,parsed?:ReturnType<typeof scanC>,symbols?:RustSymbol[]):Definition|undefined {
  if(!supportsStructure(ref.path))return;
  const scan=parsed||scanSource(lines,ref.path);
  const fn=scan.functionAt(ref.start);
  if(!fn||fn.close.line<ref.end)return;
  function nameOf(p:typeof fn) {
    if(!p)return;
    if("name" in p && typeof p.name==="string")return p.name;
    const header=scan.clean.slice(p.start-1,p.open.line-1).concat(scan.clean[p.open.line-1].slice(0,p.open.column)).join(" ");
    return /\b([a-zA-Z_]\w*)\s*\(/.exec(header)?.[1];
  }
  const name=nameOf(fn);
  if(!name)return;
  const range=fileRange(ref,fn.start,fn.close.line);
  const rust=symbols??rustSymbols(lines,range);
  const matches=rust.filter(s=>s.kind==="function"&&contains(s.ref,ref));
  if(matches.length>1)return;
  return {ref:range,title:matches.find(s=>identicalRange(s.ref,range))?.title||name+"()",
    unique:scan.pairs.filter(p=>p.functionBody && nameOf(p)===name).length===1};
}

export type ArchiveChoice={parent?:string;duplicate?:string;group?:string;alias?:string;member?:string;bind?:{text:string;id:string};manual?:Declaration;inbox?:boolean};
// Batch review may inspect hundreds of ranges in the same pinned source.
export function archiveSource(lines:string[],ref:Ref){
  return {scan:supportsStructure(ref.path)?scanSource(lines,ref.path):undefined,rust:rustSymbols(lines,ref)};
}

export function archiveTree(text:string,manual?:ReadonlySet<string>){
  for(const lines of blockIdLines(text).values()){
    if(lines.length>1)throw Error("归档笔记包含重复块 ID，请先修复。");
  }
  const tree=new OutlineTree(text,manual);
  if(tree.markers.some(m=>!m.supported)||tree.nodes.some(n=>n.entry.unsafeMetadata)||tree.nodes.length!==tree.byId.size)
    throw Error("目标含受保护格式、重复 ID 或异常元数据。");
  return tree;
}

export function inspectArchive(text:string,ref:Ref,lines?:string[],manual?:ReadonlySet<string>,ownerId?:string,
  parsed?:{tree?:OutlineTree;source?:ReturnType<typeof archiveSource>}) {
  if(lines && ref.end>lines.length)throw Error("选区超出文件行数。");
  const tree=parsed?.tree??archiveTree(text,manual);
  const roots=tree.nodes.filter(n=>!n.parent).map(n=>n.entry);
  // Removing the last outline leaves just the generated source heading.
  const content=text.trimEnd();
  if(!ownerId && content && content!==archiveHeading(ref) &&
    !roots.length)
    throw Error("目标已被其他源码或笔记占用，请更换归档目录。");
  if(!ownerId)verifyIdentity(roots,ref);
  const source=parsed?.source??(lines&&archiveSource(lines,ref));
  const scan=/\.(c|h)$/i.test(ref.path)?source?.scan:undefined;
  const rust=source?.rust??[];
  const rustMethods=methodEvidence(rust);
  const rustFunctions=rust.filter(s=>s.kind==="function"&&contains(s.ref,ref));
  const fn=lines && enclosing(lines,ref,source?.scan,rust);
  const result:DeclarationScan=lines&&scan&&!fn&&!ref.ranges?scanDeclarations(lines,ref,scan):{declarations:[]};
  // Previously confirmed manual declarations remain discoverable even when
  // the source is offline. A stored interval alone never proves uniqueness.
  const stored:Declaration[]=[];
  if(!ref.ranges&&!fn&&!result.declarations.length&&/\.(c|h)$/i.test(ref.path)){
    for(const {entry,parent} of tree.nodes){
      const d=declaration(entry);
      if(!d||!contains(entry.ref,ref))continue;
      if(ownerId&&(d.field?parent?.entry.id:entry.id)!==ownerId)continue;
      const root=d.field&&parent?parent.entry.ref:entry.ref;
      if(d.field&&(!parent||declaration(parent.entry)?.qualified!==d.name))continue;
      // A field without a line number shares the whole structure link.
      // A selection somewhere inside that range cannot identify the field.
      if(d.field&&root.start!==root.end&&identicalRange(entry.ref,root))continue;
      if(!d.field&&!identicalRange(entry.ref,ref)&&ref.start!==root.start)continue;
      stored.push({name:d.name,root,field:d.field||undefined,ref:entry.ref});
    }
  }
  const functions=tree.nodes.filter(n=>n.entry.kind==="function"&&contains(n.entry.ref,ref)&&
    (!fn||identicalRange(n.entry.ref,fn.ref)));
  const owner=(n:typeof tree.nodes[number])=>{
    for(let a:typeof n|undefined=n;a;a=a.parent)if(a.entry.kind==="function")return a;
  };
  const candidatesForParent=tree.nodes.filter(n=>{
    if(!contains(n.entry.ref,ref)||contains(ref,n.entry.ref)||definitionReference(n.entry)||pending(n.entry))return false;
    // An unrelated function can be inside the outer span of a Rust class.
    // Only a matching method may own its body during automatic archival.
    if(fn)return functions.includes(owner(n)!);
    let root=n;
    while(root.parent)root=root.parent;
    if(!managed(root.entry)||pending(root.entry))return false;
    const field=declaration(n.entry)?.field;
    if(field&&n.parent&&identicalRange(n.parent.entry.ref,n.entry.ref))return false;
    return true;
  });
  const {matches:parents,id:preferred}=tree.rankParents(candidatesForParent);
  const selected=lines&&snippet(lines,ref);
  const macro=selected&&definitionName("macro",selected);
  const globalName=!fn&&!result.structure&&selected&&/[;]\s*$/.test(selected.at(-1)!)&&
    !scan?.pairs.some(pair=>pair.open.line<ref.start&&pair.close.line>=ref.start)?definitionName("global",selected):undefined;
  const symbol:Kind|undefined=ref.ranges?undefined:macro?"macro":globalName?"global":undefined;
  const classOwners=fn&&!functions.length?rustFunctions.filter(m=>m.owner&&identicalRange(m.ref,fn.ref))
    .flatMap(m=>roots.filter(e=>e.kind==="class"&&contains(e.ref,fn.ref)&&e.title===m.owner||
      (e.kind==="trait"||e.kind==="impl")&&e.kind===m.part?.role&&m.part.ref.url===e.ref.url)):[];
  const sameRange=tree.nodes.filter(n=>identicalRange(n.entry.ref,ref)&&!hasDeclaration(n.entry)&&
    (!fn||n.entry.kind==="function"||functions.includes(owner(n)!))).map(n=>n.entry);
  const candidates=roots.filter(e=>e.kind==="function" && e.ref.repo===ref.repo && e.ref.path===ref.path &&
    e.ref.sha!==ref.sha && !!groupId(e));
  const groups=Array.from(new Map(candidates.map(e=>[groupId(e)!,e])).values());
  const matching=groups.filter(e=>fn&&
    (e.title===fn.title||/\.rs$/i.test(ref.path)&&legacyRustName(e.title,fn.title,ref.path))&&
    !roots.some(r=>r.ref.sha===ref.sha&&groupId(r)===groupId(e)));
  const group=fn?.unique&&matching.length===1?groupId(matching[0]):undefined;
  const rustAmbiguous=/\.rs$/i.test(ref.path)&&ambiguousRustRange(rustFunctions.length,functions.map(n=>n.entry),!!fn);
  const ambiguous=rustAmbiguous||classOwners.length>1||functions.length>1||!!parents.length&&!preferred;
  const inbox=roots.find(e=>sameFile(e.ref,ref)&&pending(e));
  const title=macro||globalName||(lines?suggestTitle(lines,ref):label(ref));
  const kind:Kind=ref.ranges?"block":symbol??(fn&&fn.ref.start===ref.start?"block":/^(if|else|match|for|while|switch|case)\b/.test(title)?"flow":
    /^[a-zA-Z_]\w*\(\)$/.test(title)?"call":"block");
  const expectedKind=fn&&identicalRange(fn.ref,ref)?"function":kind;
  const exact=sameRange.filter(e=>e.kind===expectedKind);
  const legacyTitle=fn&&rustFunctions.length===1&&identicalRange(rustFunctions[0].ref,fn.ref)
    ?rustFunctions[0].legacyTitle:undefined;
  const rustConflict=fn&&/\.rs$/i.test(ref.path)&&functions.some(({entry:e})=>
    e.title.includes("::")&&e.title!==legacyTitle&&!legacyRustName(e.title,fn.title,ref.path));
  return {tree,ref,ownerId,rustMethods,rustAmbiguous,rustConflict,sameRange,classOwners,symbol,fn,parents,ambiguous,exact,groups,group,inbox,title,kind,...result,stored,lines};
}
export type Analysis=ReturnType<typeof inspectArchive>;

export function matchDeclaration(a:Analysis,d:Declaration) {
  validateDeclaration(d,a.ref,a.lines?.length);
  const roots=a.tree.nodes.filter(n=>(a.ownerId?n.entry.id===a.ownerId:!n.parent)&&identicalRange(n.entry.ref,d.root)&&
    declaration(n.entry)?.qualified===d.name);
  if(roots.length>1)throw Error("存在多个相同的结构体定义，请先整理重复记录。");
  const root=roots[0];
  if(!d.field||!root)return {root,existing:d.field?undefined:root?.entry};
  const fields=a.tree.nodes.filter(n=>n.parent===root&&declaration(n.entry)?.qualified===d.name+"."+d.field);
  if(fields.length>1||fields.some(n=>!identicalRange(n.entry.ref,d.ref)))
    throw Error("同名字段已存在且范围不唯一，请核对字段路径和声明范围。");
  return {root,existing:fields[0]?.entry};
}

export function archiveEdit(a:Analysis,value:FormValue,choice:ArchiveChoice) {
  const {tree,parents,inbox,declarations}=a;
  const container=value.kind==="class"||value.kind==="trait"||value.kind==="impl";
  if(value.kind==="trait"||value.kind==="impl"){
    const part=a.lines&&rustPart(rustSymbols(a.lines,value.ref),value.ref,value.kind);
    if(!part?.info||choice.inbox||value.classMembers?.some(m=>!part.members.some(c=>c.ref.url===m.ref.url&&c.title===m.title&&c.kind===m.kind)))
      throw Error("请选择唯一且完整的 Rust Trait 声明或 Impl 实现。");
    value={...value,rustInfo:{...part.info,excluded:value.rustInfo?.excluded??[]},title:value.title||part.info.header};
  }
  if(a.rustAmbiguous&&!container)throw Error("该范围无法唯一确定 Rust 方法，请从 Class 选择成员。");
  if(!container&&!choice.inbox&&a.rustConflict)throw Error("同一范围有不同限定名，请核对方法归属。");
  for(const member of value.classMembers||[]){
    const peers=a.rustMethods.get(member.ref.url);
    if(member.kind==="function"&&(peers||member.method)&&
      (!member.method||!peers?.has(member.method.qualified)))
      throw Error("无法复核同行 Rust 方法，请刷新预览并从 Class 重新选择。");
    if(tree.nodes.some(n=>n.entry.kind===member.kind&&identicalRange(n.entry.ref,member.ref)&&
      (member.kind==="function"?!member.method||!n.entry.rustMethod||n.entry.rustMethod===member.method.qualified:n.entry.title===member.title)))
      throw Error("成员已有分析，请取消勾选或按所属 Class 整理："+member.title);
  }
  const fn=choice.inbox||container?undefined:a.fn;
  if(a.symbol&&!value.kind&&!choice.inbox)value={...value,kind:a.symbol,title:value.title||a.title,style:kindStyle(a.symbol)};
  const kind=choice.inbox?"block":fn&&identicalRange(fn.ref,a.ref)?"function":value.kind||a.kind;
  const exact=a.sameRange.filter(e=>e.kind===kind);
  if(!choice.inbox&&a.classOwners.length>1)throw Error("多个 Class 匹配该方法，请先核对归属。");
  if(!identicalRange(a.ref,value.ref))throw Error("选区已变化，请重新预览。");
  if(choice.inbox&&value.declaration)throw Error("请切换归档对象，待归类节点不能保存数据结构。");
  const d=choice.inbox?undefined:choice.manual??value.declaration??(choice.member!==undefined
    ?declarations.find(c=>(c.field||"")===choice.member):declarations.length===1?declarations[0]:undefined);
  if(!choice.inbox&&declarations.length&&!d)throw Error("请先选择要记录的成员。");
  const match=d&&matchDeclaration(a,d);
  const ref=d?.ref||a.ref;
  const existing=match?match.existing:exact.length===1?exact[0]:exact.find(e=>e.id===choice.duplicate);
  if(!match&&exact.length&&!existing)throw Error("多个同类型记录，请选择已有分析。");
  const ids=new Set(Array.from(tree.text.matchAll(/\^(co-[\w-]+)\s*$/gm),m=>m[1]));
  const fresh=()=>{const id=allocateId(ids);ids.add(id);return id};
  let id=existing?.id||fresh(), changes:TextChange[]=[], added=0;
  if(!choice.inbox&&choice.parent&&!parents.some(p=>p.id===choice.parent))
    throw Error("父节点已变化，请重新选择。");
  const parent=choice.inbox?undefined:parents.find(p=>p.id===choice.parent)||(!a.ambiguous?parents[0]:undefined);
  if(!d&&!existing&&!choice.inbox&&!container&&a.ambiguous&&!parent)throw Error("归属不明确，请选择父节点。");
  let expected=d?"":parent?.id||"";
  if(value.fields?.length){
    if(!d||d.field)throw Error("请先选择数据结构。");
    const names=new Set(match?.root?tree.nodes.filter(n=>n.parent===match.root).map(n=>declaration(n.entry)?.field):[]);
    for(const field of value.fields){
      if(names.has(field.field))throw Error("字段名重复："+field.field);
      names.add(field.field);
    }
  }
  if(existing&&container&&(value.classMembers?.length||existing.kind!=="class"))
    throw Error("该范围已有记录。请在原节点中编辑拆分。");
  if(existing) {
    if(value.note||value.detail||value.lineNotes.size||value.status||value.fields?.length) {
      const n=tree.byId.get(id)!;
      const lineNotes=new Map(existing.lineNotes);
      for(const [line,note] of value.lineNotes) {
        if(lineNotes.has(line)&&lineNotes.get(line)!==note)throw Error("该行已有批注，请先打开原节点编辑。");
        lineNotes.set(line,note);
      }
      const detail=[existing.detail,value.note,value.detail].filter(Boolean).join("\n\n");
      changes=tree.edit(n,{...existing,detail,lineNotes,fields:value.fields,status:value.status??existing.status,parentId:n.parent?.entry.id||""});
    }
  } else if(d) {
    const title="struct "+d.name;
    const selected:FormValue={...value,kind:d.field?"block":"struct",target:undefined,ref,selection:a.ref,declaration:d,
      style:!d.field&&!value.kind&&value.style?.icon==="none"&&value.style.color==="default"?kindStyle("struct"):value.style,
      title:value.title||d.field||title,parentId:"",placement:undefined};
    const version=choice.alias?.trim()||ref.sha.slice(0,8);
    added=1;
    if(match?.root&&d.field){
      const root=match.root;
      expected=root.entry.id;
      // A permalink only addresses lines. Break ties using declarator order.
      const index=declarations.indexOf(d);
      const following=index<0?[]:declarations.slice(index+1).map(c=>c.field);
      const before=tree.nodes.find(n=>n.parent===root&&n.entry.ref.start===ref.start&&
        following.includes(declaration(n.entry)?.field));
      const placement=before?{at:"before" as const,ref:before.entry.id}:{at:"auto" as const};
      changes=tree.add({...selected,parentId:expected,placement},id,{from:root.entry.from,to:root.entry.to,text:""},root);
    }else{
      const rootId=d.field?fresh():id;
      const root:FormValue=d.field?{ref:d.root,title,kind:"struct",note:"",detail:"",lineNotes:new Map(),parentId:"",
        declaration:{root:d.root,name:d.name,ref:d.root}}:selected;
      let content=nodeText(root,rootId,"");
      if(d.field){expected=rootId;added++;content+="\n"+nodeText(selected,id,"  ");}
      const {change}=tree.insertSubtree(content,"",title+" · "+version);
      if(!tree.text)change.insert=archiveHeading(ref)+"\n\n"+change.insert;
      changes=[change];
    }
  } else if(!choice.inbox && (container||!fn&&(value.kind==="macro"||value.kind==="global"))){

    expected="";
    const title=value.title||a.title;
    let content=nodeText({...value,title},id,"").replace(" ^"+id," <!-- co-archive symbol --> ^"+id);
    if(value.kind==="trait"||value.kind==="impl")for(const name of value.newTraits??[])
      content+="\n\n"+pendingTrait(name,id,ref.url,value.kind);
    const {change}=tree.insertSubtree(content,"",title+" · "+(choice.alias?.trim()||ref.sha.slice(0,8)));
    if(!tree.text)change.insert=archiveHeading(ref)+"\n\n"+change.insert;
    changes=[change];added=1;
  } else {

    const whole=!choice.inbox&&(value.kind==="function" || !!fn&&identicalRange(fn.ref,ref));
    if(value.kind==="function"&&fn&&!identicalRange(fn.ref,ref))
      throw Error("选区只覆盖函数的一部分。请点击「选择当前函数」，或改用调用点、逻辑块类型。");
    const child={...value,title:value.title||a.title,placement:undefined,parentId:expected,kind:choice.inbox?"block" as const:value.kind||a.kind};
    if(!value.kind)child.style=kindStyle(child.kind);
    added=1;
    if(!whole&&parent) {
      const n=tree.byId.get(parent.id)!;
      changes=tree.add(child,id,{from:n.entry.from,to:n.entry.to,text:""},n);
    } else if(!choice.inbox&&!whole&&parents.length)throw Error("请选择归属的父节点。");
    else if(!whole&&!fn&&inbox) {
      changes=[tree.insertSubtree(nodeText(child,id,"").replace(" ^"+id," <!-- co-inbox pending --> ^"+id),"","",inbox.id).change];
    } else {
      expected="";
      const rootId=whole||!fn?id:fresh();
      const isFunction=whole||!!fn;
      const title=whole?(value.title||fn?.title||a.title):fn?.title||"待归类";
      const group=choice.group||fresh();
      if(choice.group&&(!a.groups.some(e=>groupId(e)===group)||
        tree.nodes.some(n=>n.entry.ref.sha===ref.sha&&groupId(n.entry)===group)))
        throw Error("该版本组无效或已有当前提交，请选择独立函数组。");
      const root:FormValue=whole?{...value,title,kind:"function",style:value.kind==="function"?value.style:kindStyle("function")}:
        fn?{title,ref:fn.ref,kind:"function",note:"",detail:"",lineNotes:new Map(),parentId:""}:child;
      const marker=isFunction?"group "+group:"inbox pending";
      let content=nodeText(root,rootId,"").replace(" ^"+rootId," <!-- co-"+marker+" --> ^"+rootId);
      if(rootId!==id){expected=rootId;added++;content+="\n"+nodeText(child,id,"  ");}
      const version=choice.alias?.trim()||ref.sha.slice(0,8);
      const cls=fn&&a.classOwners[0];
      if(cls&&whole)expected=cls.id;
      const {change}=tree.insertSubtree(content,"",title+" · "+version,cls?.id,!!cls);
      if(!tree.text)change.insert=archiveHeading(ref)+"\n\n"+change.insert;
      changes=[change];
    }
  }
  if(choice.bind){
    const call=tree.byId.get(choice.bind.id);
    if(tree.text!==choice.bind.text||call?.entry.kind!=="call"||kind!=="function"||d)
      throw Error("调用点或目标类型已变化，请重新关联。");
    changes.push(...tree.edit(call,{...call.entry,parentId:call.parent?.entry.id||"",target:"#^"+id}));
  }
  if(tree.text.includes("\r\n"))changes=changes.map(c=>({...c,insert:c.insert.replace(/\r?\n/g,"\r\n")}));
  const text=applyText(tree.text,changes), next=new OutlineTree(text), result=next.byId.get(id);
  tree.verifyProtected(next,{rustMethods:a.rustMethods,verifiedMembers:!!value.classMembers?.length||!!a.classOwners.length});
  const members=tree.verifyClassMembers(next,id,value);
  if(!result||result.entry.unsafeMetadata||!identicalRange(result.entry.ref,ref)||
     (d&&declaration(result.entry)?.qualified!==(d.field?d.name+"."+d.field:d.name))||
     (!existing && (result.parent?.entry.id||"")!==expected)||
     value.fields?.some(f=>{
       const child=next.byId.get(f.id);
       return child?.parent?.entry.id!==id||child.entry.unsafeMetadata||declaration(child.entry)?.field!==f.field;
     })||
     next.nodes.length!==tree.nodes.length+added+members.size+(value.fields?.length||0) || tree.nodes.some(n=>{
       const retained=next.byId.get(n.entry.id);
       return !retained||retained.parent?.entry.id!==n.parent?.entry.id||retained.entry.ref.url!==n.entry.ref.url;
     }))throw Error("保存结果无法安全解析，请检查标题、注释和列表缩进。");
  return {text,changes,entry:result.entry};
}
