import {rustSuggestion} from "./rust-class";
import {legacyRustName} from "./rust-titles";
import {hasControlCharacter} from "./text-validation";
import {blockIdLines,nodeText, type Entry} from "./formats";
import {kindStyle, type Kind} from "./kinds";
import type {FormValue} from "./modal";
import {contains,fileRange,label,sameFile} from "./ranges";
import {suggestTitle,type Ref} from "./source";
import {scanC,scanSource,supportsStructure} from "./structure";
import {allocateId,applyText,type TextChange} from "./transfer";
import {OutlineTree} from "./tree";
import {identicalRange} from "./vault-index";
import {declaration,hasDeclaration,scanDeclarations,validateDeclaration,type Declaration,type DeclarationScan} from "./declarations";

const archiveHeading=(ref:Ref)=>"# "+ref.path;
export function archivePath(ref:Ref,folder:string) {
  const path=folder+"/"+ref.path+".md";
  if(path.split("/").some(s=>!s || s.startsWith(".") || s.trim()!==s || s.endsWith(".") ||
     hasControlCharacter(s)||/[\\:*?"<>|#^[\]\x7f]/.test(s))) throw Error("归档路径包含空目录、隐藏目录或不支持的字符。");
  return path;
}
export function blockLink(path:string,e:Entry) {
  if(!path||/[#|[\]\r\n]/.test(path))throw Error("笔记路径无法表示为块引用。");
  const title=e.title.replace(/[[\]|\r\n]/g," ").trim() || label(e.ref);
  return "[["+path.replace(/\.md$/,"")+"#^"+e.id+"|"+title+"]]";
}
export function groupId(e:Entry) {
  return e.unknownMetadata.map(s=>/^<!-- co-group ([\w-]+) -->$/.exec(s)?.[1]).find(Boolean);
}
export const pending=(e:Entry)=>e.unknownMetadata.includes("<!-- co-inbox pending -->");
export const managed=(e:Entry)=>!!groupId(e)||pending(e)||hasDeclaration(e)||e.unknownMetadata.includes("<!-- co-archive symbol -->");
export type Definition={ref:Ref;title:string;unique:boolean};
export function enclosing(lines:string[],ref:Ref,parsed?:ReturnType<typeof scanC>):Definition|undefined {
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
  return {ref:range,title:rustSuggestion(lines,range,"function")||name+"()",
    unique:scan.pairs.filter(p=>p.functionBody && nameOf(p)===name).length===1};
}

export type ArchiveChoice={parent?:string;duplicate?:string;group?:string;alias?:string;member?:string;manual?:Declaration;inbox?:boolean};
export function inspectArchive(text:string,ref:Ref,lines?:string[],manual?:ReadonlySet<string>,ownerId?:string) {
  if(lines && ref.end>lines.length)throw Error("选区超出文件行数。");
  for(const lines of blockIdLines(text).values()){
    if(lines.length>1)throw Error("归档笔记包含重复块 ID，请先修复。");
  }
  const tree=new OutlineTree(text,manual);
  if(tree.markers.some(m=>!m.supported)||tree.nodes.some(n=>n.entry.unsafeMetadata)||tree.nodes.length!==tree.byId.size)
    throw Error("目标含受保护格式、重复 ID 或异常元数据。");
  const roots=tree.nodes.filter(n=>!n.parent).map(n=>n.entry);
  // Removing the last outline leaves just the generated source heading.
  const content=text.trimEnd();
  if(!ownerId && content && content!==archiveHeading(ref) &&
    !roots.some(e=>e.ref.repo.toLowerCase()===ref.repo.toLowerCase()&&e.ref.path===ref.path))
    throw Error("目标已被其他源码或笔记占用，请更换归档目录。");
  const scan=lines&&/\.(c|h)$/i.test(ref.path)?scanC(lines):undefined;
  const fn=lines && enclosing(lines,ref,scan);
  const result:DeclarationScan=lines&&scan&&!fn?scanDeclarations(lines,ref,scan):{declarations:[]};
  // Previously confirmed manual declarations remain discoverable even when
  // the source is offline. A stored interval alone never proves uniqueness.
  const stored:Declaration[]=[];
  if(!fn&&!result.declarations.length&&/\.(c|h)$/i.test(ref.path)){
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
  const exact=tree.nodes.filter(n=>identicalRange(n.entry.ref,ref)&&!hasDeclaration(n.entry)).map(n=>n.entry);
  const parents=tree.nodes.filter(n=>{
    if(!contains(n.entry.ref,ref)||identicalRange(n.entry.ref,ref))return false;
    const root=tree.byId.get(n.block)!.entry;
    return root.kind==="function" && contains(root.ref,ref) && (!fn || identicalRange(root.ref,fn.ref));
  }).map(n=>n.entry).sort((a,b)=>(a.ref.end-a.ref.start)-(b.ref.end-b.ref.start));
  const candidates=roots.filter(e=>e.kind==="function" && e.ref.repo===ref.repo && e.ref.path===ref.path &&
    e.ref.sha!==ref.sha && !!groupId(e));
  const groups=Array.from(new Map(candidates.map(e=>[groupId(e)!,e])).values());
  const matching=groups.filter(e=>fn&&
    (e.title===fn.title||/\.rs$/i.test(ref.path)&&legacyRustName(e.title,fn.title,ref.path))&&
    !roots.some(r=>r.ref.sha===ref.sha&&groupId(r)===groupId(e)));
  const group=fn?.unique&&matching.length===1?groupId(matching[0]):undefined;
  const ambiguous=parents.slice(1).some(p=>!contains(p.ref,parents[0].ref)||identicalRange(p.ref,parents[0].ref));
  const inbox=roots.find(e=>sameFile(e.ref,ref)&&pending(e));
  const title=lines?suggestTitle(lines,ref):label(ref);
  const kind:Kind=fn&&fn.ref.start===ref.start?"block":/^(if|else|match|for|while|switch|case)\b/.test(title)?"flow":
    /^[a-zA-Z_]\w*\(\)$/.test(title)?"call":"block";
  return {tree,ref,ownerId,fn,parents,ambiguous,exact,groups,group,inbox,title,kind,...result,stored,lines};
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
  const {tree,fn,parents,exact,inbox,declarations}=a;
  if(a.ref.url!==value.ref.url)throw Error("选区已变化，请重新预览。");
  if(choice.inbox&&value.declaration)throw Error("请切换归档对象，待归类节点不能保存数据结构。");
  const d=choice.inbox?undefined:choice.manual??value.declaration??(choice.member!==undefined
    ?declarations.find(c=>(c.field||"")===choice.member):declarations.length===1?declarations[0]:undefined);
  if(!choice.inbox&&declarations.length&&!d)throw Error("请先选择要记录的成员。");
  const match=d&&matchDeclaration(a,d);
  const ref=d?.ref||a.ref;
  const existing=match?match.existing:exact.find(e=>e.id===choice.duplicate);
  const ids=new Set(Array.from(tree.text.matchAll(/\^(co-[\w-]+)\s*$/gm),m=>m[1]));
  const fresh=()=>{const id=allocateId(ids);ids.add(id);return id};
  let id=existing?.id||fresh(), changes:TextChange[]=[], added=0;
  const parent=parents.find(p=>p.id===choice.parent);
  let expected=d?"":parent?.id||"";
  if(value.fields?.length){
    if(!d||d.field)throw Error("请先选择数据结构。");
    const names=new Set(match?.root?tree.nodes.filter(n=>n.parent===match.root).map(n=>declaration(n.entry)?.field):[]);
    for(const field of value.fields){
      if(names.has(field.field))throw Error("字段名重复："+field.field);
      names.add(field.field);
    }
  }
  if(existing&&value.kind==="class"&&(value.classMembers?.length||existing.kind!=="class"))
    throw Error("该范围已有记录。请另存为独立节点，或在原节点中编辑拆分。");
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
  } else if(!choice.inbox && (value.kind==="class"||!fn&&!parents.length&&(value.kind==="macro"||value.kind==="global"))){
    if(exact.length&&choice.duplicate!=="new")throw Error("请选择复用的记录或另存节点。");
    expected="";
    const title=value.title||a.title;
    const content=nodeText({...value,title},id,"").replace(" ^"+id," <!-- co-archive symbol --> ^"+id);
    const {change}=tree.insertSubtree(content,"",title+" · "+(choice.alias?.trim()||ref.sha.slice(0,8)));
    if(!tree.text)change.insert=archiveHeading(ref)+"\n\n"+change.insert;
    changes=[change];added=1;
  } else {
    if(exact.length&&choice.duplicate!=="new")throw Error("请选择复用的记录或另存节点。");
    const whole=!choice.inbox&&(value.kind==="function" || !!fn&&identicalRange(fn.ref,ref));
    if(value.kind==="function"&&fn&&!identicalRange(fn.ref,ref))
      throw Error("选区只覆盖函数的一部分。请点击「选择当前函数」，或改用调用点、逻辑块类型。");
    const child={...value,title:value.title||a.title,placement:undefined,parentId:expected,kind:choice.inbox?"block" as const:value.kind||a.kind};
    if(!value.kind)child.style=kindStyle(child.kind);
    added=1;
    if(!whole&&parent) {
      const n=tree.byId.get(parent.id)!;
      changes=tree.add(child,id,{from:n.entry.from,to:n.entry.to,text:""},n);
    } else if(!whole&&parents.length)throw Error("请选择归属的父节点。");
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
      const {change}=tree.insertSubtree(content,"",title+" · "+version);
      if(!tree.text)change.insert=archiveHeading(ref)+"\n\n"+change.insert;
      changes=[change];
    }
  }
  if(tree.text.includes("\r\n"))changes=changes.map(c=>({...c,insert:c.insert.replace(/\r?\n/g,"\r\n")}));
  const text=applyText(tree.text,changes), next=new OutlineTree(text), result=next.byId.get(id);
  tree.verifyProtected(next);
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
