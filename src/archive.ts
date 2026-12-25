import {nodeText, type Entry} from "./formats";
import {kindStyle, type Kind} from "./kinds";
import type {FormValue} from "./modal";
import {contains,fileRange,label,sameFile} from "./ranges";
import {suggestTitle,type Ref} from "./source";
import {scanSource,supportsStructure} from "./structure";
import {allocateId,applyText,type TextChange} from "./transfer";
import {OutlineTree} from "./tree";
import {identicalRange} from "./vault-index";

export function archivePath(ref:Ref,folder:string) {
  const path=folder+"/"+ref.path+".md";
  if(path.split("/").some(s=>!s || s.startsWith(".") || s.trim()!==s || s.endsWith(".") ||
     /[\\:*?"<>|#^\[\]\x00-\x1f\x7f]/.test(s))) throw Error("归档路径包含空目录、隐藏目录或不支持的字符。");
  return path;
}
export function blockLink(path:string,e:Entry) {
  if(!path||/[#|\[\]\r\n]/.test(path))throw Error("笔记路径无法表示为块引用。");
  const title=e.title.replace(/[\[\]|\r\n]/g," ").trim() || label(e.ref);
  return "[["+path.replace(/\.md$/,"")+"#^"+e.id+"|"+title+"]]";
}
export function groupId(e:Entry) {
  return e.unknownMetadata.map(s=>/^<!-- co-group ([\w-]+) -->$/.exec(s)?.[1]).find(Boolean);
}
export const pending=(e:Entry)=>e.unknownMetadata.includes("<!-- co-inbox pending -->");
export const managed=(e:Entry)=>!!groupId(e)||pending(e);
export type Definition={ref:Ref;title:string;unique:boolean};
export function enclosing(lines:string[],ref:Ref):Definition|undefined {
  if(!supportsStructure(ref.path))return;
  const scan=scanSource(lines,ref.path);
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
  return {ref:fileRange(ref,fn.start,fn.close.line),title:name+"()",
    unique:scan.pairs.filter(p=>p.functionBody && nameOf(p)===name).length===1};
}

export type ArchiveChoice={parent?:string;duplicate?:string;group?:string;alias?:string};
export function inspectArchive(text:string,ref:Ref,lines?:string[],manual?:ReadonlySet<string>) {
  if(lines && ref.end>lines.length)throw Error("选区超出文件行数。");
  const seen=new Set<string>();
  for(const match of text.matchAll(/\^(co-[a-zA-Z0-9-]+)[ \t]*\r?$/gm)){
    if(seen.has(match[1]))throw Error("归档笔记包含重复块 ID，请先修复。");
    seen.add(match[1]);
  }
  const tree=new OutlineTree(text,manual);
  if(tree.markers.some(m=>!m.supported)||tree.nodes.some(n=>n.entry.unsafeMetadata)||tree.nodes.length!==tree.byId.size)
    throw Error("目标含受保护格式、重复 ID 或异常元数据。");
  const roots=tree.nodes.filter(n=>!n.parent).map(n=>n.entry);
  if(text.trim() && !roots.some(e=>e.ref.repo.toLowerCase()===ref.repo.toLowerCase()&&e.ref.path===ref.path))
    throw Error("目标已被其他源码或笔记占用，请更换归档目录。");
  const fn=lines && enclosing(lines,ref);
  const exact=tree.nodes.filter(n=>identicalRange(n.entry.ref,ref)).map(n=>n.entry);
  const parents=tree.nodes.filter(n=>{
    if(!contains(n.entry.ref,ref)||identicalRange(n.entry.ref,ref))return false;
    const root=tree.byId.get(n.block)!.entry;
    return root.kind==="function" && contains(root.ref,ref) && (!fn || identicalRange(root.ref,fn.ref));
  }).map(n=>n.entry).sort((a,b)=>(a.ref.end-a.ref.start)-(b.ref.end-b.ref.start));
  const candidates=roots.filter(e=>e.kind==="function" && e.ref.repo===ref.repo && e.ref.path===ref.path &&
    e.ref.sha!==ref.sha && !!groupId(e));
  const groups=Array.from(new Map(candidates.map(e=>[groupId(e)!,e])).values());
  const matching=groups.filter(e=>e.title===fn?.title && !roots.some(r=>r.ref.sha===ref.sha&&groupId(r)===groupId(e)));
  const group=fn?.unique&&matching.length===1?groupId(matching[0]):undefined;
  const ambiguous=parents.slice(1).some(p=>!contains(p.ref,parents[0].ref)||identicalRange(p.ref,parents[0].ref));
  const inbox=roots.find(e=>sameFile(e.ref,ref)&&pending(e));
  const title=lines?suggestTitle(lines,ref):label(ref);
  const kind:Kind=fn&&fn.ref.start===ref.start?"block":/^(if|else|match|for|while|switch|case)\b/.test(title)?"flow":
    /^[a-zA-Z_]\w*\(\)$/.test(title)?"call":"block";
  return {tree,ref,fn,parents,ambiguous,exact,groups,group,inbox,title,kind};
}
export type Analysis=ReturnType<typeof inspectArchive>;

export function archiveEdit(a:Analysis,value:FormValue,choice:ArchiveChoice) {
  const {tree,ref,fn,parents,exact,inbox}=a;
  if(ref.url!==value.ref.url)throw Error("选区已变化，请重新预览。");
  const existing=exact.find(e=>e.id===choice.duplicate);
  const ids=new Set(Array.from(tree.text.matchAll(/\^(co-[\w-]+)\s*$/gm),m=>m[1]));
  const fresh=()=>{const id=allocateId(ids);ids.add(id);return id};
  let id=existing?.id||fresh(), changes:TextChange[]=[], added=0;
  const parent=parents.find(p=>p.id===choice.parent);
  let expected=parent?.id||"";
  if(existing) {
    if(value.note||value.detail||value.lineNotes.size||value.status) {
      const n=tree.byId.get(id)!;
      const lineNotes=new Map(existing.lineNotes);
      for(const [line,note] of value.lineNotes) {
        if(lineNotes.has(line)&&lineNotes.get(line)!==note)throw Error("该行已有批注，请先打开原节点编辑。");
        lineNotes.set(line,note);
      }
      const detail=[existing.detail,value.note,value.detail].filter(Boolean).join("\n\n");
      changes=tree.edit(n,{...existing,detail,lineNotes,status:value.status??existing.status,parentId:n.parent?.entry.id||""});
    }
  } else {
    if(exact.length&&choice.duplicate!=="new")throw Error("请选择复用的记录或另存节点。");
    const whole=value.kind==="function" || !!fn&&identicalRange(fn.ref,ref);
    if(value.kind==="function"&&fn&&!identicalRange(fn.ref,ref))
      throw Error("选区只覆盖函数的一部分。请点击「选择当前函数」，或改用调用点、逻辑块类型。");
    const child={...value,title:value.title||a.title,placement:undefined,parentId:expected,kind:value.kind||a.kind};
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
      if(!tree.text)change.insert="# "+ref.path+"\n\n"+change.insert;
      changes=[change];
    }
  }
  if(tree.text.includes("\r\n"))changes=changes.map(c=>({...c,insert:c.insert.replace(/\r?\n/g,"\r\n")}));
  const text=applyText(tree.text,changes), next=new OutlineTree(text), result=next.byId.get(id);
  tree.verifyProtected(next);
  if(!result||result.entry.unsafeMetadata||!identicalRange(result.entry.ref,ref)||
     (!existing && (result.parent?.entry.id||"")!==expected)||
     next.nodes.length!==tree.nodes.length+added || tree.nodes.some(n=>{
       const retained=next.byId.get(n.entry.id);
       return !retained||retained.parent?.entry.id!==n.parent?.entry.id||retained.entry.ref.url!==n.entry.ref.url;
     }))throw Error("保存结果无法安全解析，请检查标题、注释和列表缩进。");
  return {text,changes,entry:result.entry};
}
