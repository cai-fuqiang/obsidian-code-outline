import {relations} from "./relations";
import type {Entry} from "./formats";
import {width} from "./formats/model";
import {declaration} from "./declarations";
import {pastedBlockLink,targetParts} from "./kinds";
import {contains} from "./ranges";
import {parseRef,type Ref} from "./source";
import {wikiLinks} from "./transfer";
import type {IndexedNode} from "./vault-index";

export const operations=["读取","写入","初始化","校验","释放","其他"] as const;
export type Operation=typeof operations[number];
export type AccessSelection={line:number;text:string;record?:string};
export type AccessInput={line:number;operation:Operation;object:string;note:string};
export type Access=AccessInput&{row:number;raw:string;origin:string;qualified:string;link:string};
export type AccessRow={source:IndexedNode;owner:IndexedNode;access:Access;target?:IndexedNode;error?:string};
type Resolve=(link:string,from:string)=>string|undefined;
const key=(path:string,id:string)=>JSON.stringify([path,id]);
export const sameRevision=(a:Ref,b:Ref)=>a.repo.toLowerCase()===b.repo.toLowerCase()&&a.sha===b.sha;
const origin=(ref:Ref)=>encodeURIComponent(ref.url.split("#")[0]).replaceAll("-","%2D");

export function expressions(text:string) {
  const matches=Array.from(text.matchAll(/\b([A-Za-z_]\w*(?:\s*(?:->|\.)\s*[A-Za-z_]\w*)*)\s*(?:->|\.)\s*([A-Za-z_]\w*)/g));
  return matches.map(m=>({object:m[1],field:m[2]}));
}

// The target stays a native wiki link. Only a marked standalone detail line
// with a live Markdown link is an access (never prose, an example or a call).
export function accesses(detail:string):Access[]{
  if(!detail.includes("<!-- co-access "))return [];
  // A placeholder of identical length makes malformed/deleted links repairable
  // without interpreting markers inside fenced examples or HTML comments.
  const scan=detail.replace(/^<!-- co-access [^\n]*? -->/gm,m=>"[[co-access]]".padEnd(m.length));
  const links=new Map(wikiLinks(scan).map(l=>[l.from,l.link]));
  const found:Access[]=[];
  let offset=0;
  for(const [row,raw] of detail.split("\n").entries()){
    const start=offset;offset+=raw.length+1;
    if(links.get(start)!=="co-access")continue;
    const m=/^<!-- co-access (\S+) ([\w.]+) --> L(\d+) (读取|写入|初始化|校验|释放|其他) (?:\x60([^\x60]*)\x60 )?(\[\[[^[\]]+\]\]|.*?)(?: · (.*))?$/.exec(raw);
    if(!m)continue;
    const link=links.get(start+raw.length-m[6].length-(m[7]===undefined?0:m[7].length+3))||"";
    found.push({row,raw,origin:m[1],qualified:m[2],line:Number(m[3]),operation:m[4] as Operation,
      object:m[5]||"",link,note:m[7]||""});
  }
  return found;
}

// Only paint a stored line on the file and commit where it was recorded.
// Link resolution (including broken targets) stays in the access dialog.
export function lineAccesses(root:Entry,children:Entry[]){
  const lines=new Map<number,{entry:Entry;access:Access}[]>();
  const file=origin(root.ref);
  for(const entry of [root,...children]){
    if(entry.unsafeMetadata||!contains(root.ref,entry.ref))continue;
    for(const access of accesses(entry.detail)){
      if(access.origin!==file||access.line<entry.ref.start||access.line>entry.ref.end)continue;
      const records=lines.get(access.line)??[];
      records.push({entry,access});
      lines.set(access.line,records);
    }
  }
  return lines;
}

// Keep the machine marker out of hover text, Vim previews and rich Markdown.
export function accessDetail(detail:string) {
  if(!detail.includes("<!-- co-"))return detail;
  const lines=detail.split("\n");
  for(const a of [...accesses(detail),...relations(detail)])lines[a.row]=a.raw.slice(a.raw.indexOf("--> ")+4);
  return lines.join("\n");
}

export function proseEditor(detail:string){
  const records=[...accesses(detail),...relations(detail)].sort((a,b)=>a.row-b.row);
  const rows=new Set(records.map(r=>r.row));
  const prose=detail.split("\n").filter((_,i)=>!rows.has(i)).join("\n");
  return {prose,merge:(value:string)=>{
    if(value===prose)return detail;
    const next=[...(value?[value]:[]),...records.map(r=>r.raw)].join("\n");
    if(records.length&&accesses(next).length+relations(next).length!==records.length)
      throw Error("请检查详情中的代码围栏或注释，确保已有源码关联仍可解析。");
    return next;
  }};
}

export const fieldKey=(n:IndexedNode)=>JSON.stringify([n.path,n.entry.id,n.entry.ref.url]);
export function fieldChoices(nodes:IndexedNode[],source:IndexedNode,query:string,resolve:Resolve,recent:string[]=[]){
  const text=query.trim(),ref=parseRef(text);
  const part=targetParts(pastedBlockLink(text).replace(/^\[\[|\]\]$/g,"").split("|")[0]);
  const path=part&&(part.file?resolve(part.file,source.path):source.path);
  const results=nodes.filter(n=>{
    const d=declaration(n.entry);
    if(n.shared||!d?.field||n.entry.unsafeMetadata||!sameRevision(n.entry.ref,source.entry.ref))return false;
    if(part)return n.path===path&&n.entry.id===part.id;
    if(ref)return contains(n.entry.ref,ref);
    const haystack=["struct",d.qualified,n.entry.fieldType,n.entry.title,n.entry.ref.path,n.entry.note,n.path].join(" ").toLowerCase();
    return text.toLowerCase().split(/\s+/).every(term=>haystack.includes(term));
  });
  const rank=(n:IndexedNode)=>{
    const d=declaration(n.entry)!;
    if(text===d.qualified)return 0;
    if(text===d.field||text===d.field.split(".").at(-1))return 1;
    return 2;
  };
  const order=new Map(recent.map((key,i)=>[key,i]));
  const recency=(n:IndexedNode)=>order.get(fieldKey(n))??recent.length;
  return results.sort((a,b)=>rank(a)-rank(b)||recency(a)-recency(b));
}

export function accessIndex(nodes:IndexedNode[],resolve:Resolve){
  const actual=nodes.filter(n=>!n.shared);
  const targets=new Map(actual.map(n=>[key(n.path,n.entry.id),n]));
  const incoming=new Map<string,AccessRow[]>(),outgoing=new Map<string,AccessRow[]>();
  const stack:IndexedNode[]=[];
  let previous:IndexedNode|undefined;
  for(const source of actual){
    const {entry:e,path}=source;
    if(!previous||previous.path!==path||previous.entry.to+1<e.from)stack.length=0;
    while(stack.length&&width(stack.at(-1)!.entry.indent)>=width(e.indent))stack.pop();
    stack.push(source);previous=source;
    for(const access of accesses(e.detail)){
      const part=targetParts(access.link);
      const file=part&&(part.file?resolve(part.file,path):path);
      const target=file&&part?targets.get(key(file,part.id)):undefined;
      const decl=target&&declaration(target.entry);
      const error=access.origin!==origin(e.ref)?"来源版本或文件已变化":
        access.line<e.ref.start||access.line>e.ref.end?"访问行已超出节点范围":
        !target?"找不到目标块":!decl?.field||decl.qualified!==access.qualified||target.entry.unsafeMetadata?"目标字段不匹配":
        !sameRevision(e.ref,target.entry.ref)?"仓库或提交不匹配":undefined;
      const owner=[...stack].reverse().find(n=>n.entry.kind==="function"&&contains(n.entry.ref,e.ref))||source;
      const row={source,owner,access,target,error};
      const id=key(path,e.id);
      if(!outgoing.has(id))outgoing.set(id,[]);
      outgoing.get(id)!.push(row);
      if(!error&&target){
        const to=key(target.path,target.entry.id);
        if(!incoming.has(to))incoming.set(to,[]);
        incoming.get(to)!.push(row);
      }
    }
  }
  return {
    from:(n:IndexedNode)=>outgoing.get(key(n.path,n.entry.id))||[],
    to:(n:IndexedNode)=>incoming.get(key(n.path,n.entry.id))||[]
  };
}

export function editAccess(source:IndexedNode,rows:AccessRow[],prior?:Access,
  next?:{target:IndexedNode;link:string;input:AccessInput}){
  const e=source.entry;
  const lines=e.detail?e.detail.split("\n"):[];
  if(prior&&lines[prior.row]!==prior.raw)throw Error("记录已变化，请重新打开。");
  if(!next){
    if(!prior)throw Error("请选择要解除的关联。");
    lines.splice(prior.row,1);
    return lines.join("\n");
  }
  const {target,link,input}=next;
  const d=declaration(target.entry);
  if(!d?.field||target.entry.unsafeMetadata||target.shared||source.shared||!sameRevision(target.entry.ref,e.ref)||targetParts(link)?.id!==target.entry.id)
    throw Error("请选择同一仓库、同一提交的字段。");
  const {line,operation}=input,object=input.object.trim(),note=input.note.trim();
  if(!Number.isSafeInteger(line)||line<e.ref.start||line>e.ref.end)throw Error("访问行超出来源范围。");
  if(!operations.includes(operation)||/[\r\n\x60]/.test(object)||/[\r\n]|<!--\s*\/?co-/.test(note))
    throw Error("请检查操作、单行对象表达式及说明。");
  const duplicate=rows.find(r=>!r.error&&r.target?.path===target.path&&r.target.entry.id===target.entry.id&&
    r.access.line===line&&r.access.object===object&&r.access.operation===operation);
  if(duplicate&&prior&&duplicate.access.row!==prior.row)throw Error("已存在相同的访问记录。");
  if(duplicate&&!prior&&(!note||duplicate.access.note===note))return e.detail;
  const raw="<!-- co-access "+origin(e.ref)+" "+d.qualified+" --> L"+line+" "+operation+" "+
    (object?"\x60"+object+"\x60 ":"")+"[["+link+"|"+d.qualified+"]]"+(note?" · "+note:"");
  const row=prior?.row??duplicate?.access.row??lines.length;
  lines[row]=raw;
  const result=lines.join("\n");
  if(!accesses(result).some(a=>a.row===row&&a.raw===raw&&a.link===link))throw Error("详情中有未闭合的代码或注释，请先检查 Markdown。");
  return result;
}
