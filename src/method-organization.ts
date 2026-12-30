import {blockIdLines,nodeText,type Entry} from "./formats";
import {targetParts} from "./kinds";
import {contains,expanded,fileRange,label,sameFile} from "./ranges";
import {methodEvidence,rustClasses,type ClassMember,type RustClass} from "./rust-class";
import {scanRust} from "./rust-structure";
import {legacyRustName} from "./rust-titles";
import type {Ref,SourceStore} from "./source";
import {allocateId,applyText,planTransfer,wikiLinks,type NoteEdit,type ResolveLink,type TextChange,type TransferWrites} from "./transfer";
import {OutlineTree} from "./tree";
import {definitionNode} from "./vault-index";

type Node=OutlineTree["nodes"][number];
type Anchor={path:string;entry:Entry;parent?:string};
export type Method={
  node:Node;title:string;member:ClassMember;group:RustClass;classes:Anchor[];duplicates:Anchor[];
  site?:Entry;line?:Ref;key:string;
};
export type Selection={method:Method;path:string;anchor?:string;merge?:string};
export function mergeCandidate(method:Method,entry:Entry){
  const origin=method.node.entry;
  return entry.kind==="function"&&entry.ref.url===origin.ref.url&&
    (origin.rustMethod?entry.rustMethod===origin.rustMethod:!entry.rustMethod&&legacyRustName(entry.title,method.title,entry.ref.path));
}
type Snapshot=ReadonlyMap<string,string>;
const fileKey=(ref:Ref)=>ref.url.split("#")[0];

// Only infer a call from one explicit Type::method or self.method within a
// known impl. A same-named method on an unknown receiver is not evidence.
function callLine(parent:Entry,method:string,owner:RustClass,clean:string[]){
  if(!sameFile(parent.ref,owner.ref)||parent.ref.end>clean.length)return;
  const name=/::(\w+)\(\)$/.exec(method)?.[1],type=owner.name.split("::").at(-1)!;
  if(!name||!/^\w+$/.test(type)||method.startsWith("<"))return;
  const own=owner.members.some(m=>m.kind==="function"&&contains(m.ref,parent.ref));
  const pattern=new RegExp("(?<![:.])\\b(?:"+type+"\\s*::"+(own?"|self\\s*\\.|Self\\s*::":"")+")\\s*"+name+"\\s*\\(","g");
  const hits:number[]=[];
  for(let i=parent.ref.start;i<=parent.ref.end;i++)
    for(const _ of clean[i-1].matchAll(pattern))hits.push(i);
  if(hits.length===1)return fileRange(parent.ref,hits[0],hits[0]);
}

export async function findMethods(notes:Snapshot,source:string,store:SourceStore,resolve:ResolveLink,live=()=>true){
  const tree=new OutlineTree(notes.get(source)!);
  const classes:Anchor[]=[],definitions=new Map<string,Anchor[]>(),files=new Map<string,Node[]>();
  const skipped:string[]=[],methods:Method[]=[];
  for(const [path,text] of notes){
    if(!/\.rs#L/i.test(text))continue;
    const other=path===source?tree:new OutlineTree(text);
    for(const n of other.nodes){
      const e=n.entry;
      if(!/\.rs$/i.test(e.ref.path))continue;
      if(e.kind==="class")classes.push({path,entry:e});
      if(!definitionNode(e))continue;
      const list=definitions.get(e.ref.url)??[];
      list.push({path,entry:e,parent:n.parent?.entry.id});definitions.set(e.ref.url,list);
      if(path!==source||!n.parent||n.parent.entry.kind==="class")continue;
      if(!e.kind&&!/\w+\(\)$/.test(e.title))continue;
      const key=fileKey(e.ref),group=files.get(key)??[];
      group.push(n);files.set(key,group);
    }
  }
  const calls=tree.nodes.filter(n=>n.entry.kind==="call");
  for(const nodes of files.values()){
    if(!live())break;
    const ref=nodes[0].entry.ref;
    let lines:string[];
    try{lines=await store.get(ref,false);}
    catch{skipped.push(ref.path+" · 无法读取源码");continue;}
    if(!lines.length)continue;
    const groups=rustClasses(lines,fileRange(ref,1,lines.length));
    const clean=scanRust(lines).clean;
    const members=new Map<string,{group:RustClass;m:RustClass["members"][number]}[]>();
    for(const group of groups)for(const m of group.members){
      if(m.kind!=="function")continue;
      const hits=members.get(m.ref.url)??[];
      hits.push({group,m});members.set(m.ref.url,hits);
    }
    const classMap=new Map<RustClass,Anchor[]>();
    for(const anchor of classes){
      const c=anchor.entry;
      if(!sameFile(c.ref,ref)||c.unsafeMetadata||c.ref.end>lines.length)continue;
      const candidates=groups.filter(g=>legacyRustName(c.title,g.name,c.ref.path)&&
        g.members.some(member=>contains(c.ref,member.ref)));
      if(candidates.length!==1)continue;
      const list=classMap.get(candidates[0])??[];
      list.push(anchor);classMap.set(candidates[0],list);
    }
    for(const node of nodes){
      const e=node.entry,parent=node.parent!;
      const skip=(why:string)=>skipped.push(e.title+" "+label(e.ref)+" · "+why);
      const exact=members.get(e.ref.url)??[];
      const match=exact.filter(({m})=>m.method?m.method.qualified===e.rustMethod:!e.rustMethod&&exact.length===1);
      if(match.length!==1){skip("未匹配唯一的完整方法");continue;}
      const {group,m}=match[0];
      if(!e.kind&&!legacyRustName(e.title,m.title,e.ref.path)){skip("待确认的旧节点");continue;}
      if(e.unknownMetadata.some(t=>/^<!-- co-(group|reuse) /.test(t))){skip("保留版本组或共享分析");continue;}
      try{tree.exportSubtree(e.id);}catch(err){skip(String(err));continue;}
      const anchors=classMap.get(group)??[];
      const pointsHere=(call:Entry)=>{
        const link=call.target&&targetParts(call.target);
        return !!link&&link.id===e.id&&(!link.file||resolve(link.file,source)===source);
      };
      const siblings=calls.filter(n=>n.parent===parent&&pointsHere(n.entry));
      let site:Entry|undefined;
      if(parent.entry.kind==="call"){
        const p=parent.entry;
        if(pointsHere(p)||!p.target&&parent.count===node.count+1&&p.ref.repo===e.ref.repo&&
          p.ref.sha===e.ref.sha&&legacyRustName(p.title,m.title,e.ref.path))site=p;
      }else if(siblings.length===1)site=siblings[0].entry;
      let line=site||parent.entry.kind==="call"?undefined:callLine(parent.entry,m.title,group,clean);
      if(line){
        const existing=calls.filter(n=>n.parent===parent&&n.entry.ref.url===line!.url);
        if(existing.length){
          const p=existing[0].entry;
          if(existing.length===1&&!p.target&&legacyRustName(p.title,m.title,e.ref.path))site=p;
          line=undefined;
        }
      }
      const duplicates=definitions.get(e.ref.url)!.filter(d=>(d.path!==source||d.entry.id!==e.id)&&
        (!m.method||!d.entry.rustMethod||!m.method.peers.has(d.entry.rustMethod)||d.entry.rustMethod===m.method.qualified));
      const key=JSON.stringify([fileKey(e.ref),group.name,group.ref.start]);
      methods.push({node,member:m,title:m.title,group,classes:anchors,duplicates,site,line,key});
    }
  }
  // Two definitions may claim the same unlinked call. Leave both as
  // references until the user resolves which one the call should target.
  const claimed=new Set<string>(),ambiguous=new Set<string>();
  for(const {site} of methods)if(site&&!site.target){
    if(claimed.has(site.id))ambiguous.add(site.id);
    claimed.add(site.id);
  }
  for(const method of methods)if(method.site&&ambiguous.has(method.site.id))method.site=undefined;
  return {methods,skipped};
}

export type MethodPlan=TransferWrites & {rustMembers:ClassMember[];destinations:Map<string,Set<string>>;references:number;created:number;
  parents:Map<string,string>;verify:(current:Map<string,string>)=>void};

function changeNote(path:string,before:string,after:string):NoteEdit{
  let from=0,end=0;
  while(from<before.length&&before[from]===after[from])from++;
  while(end<before.length-from&&end<after.length-from&&before[before.length-end-1]===after[after.length-end-1])end++;
  return {path,before,after,changes:[{from,to:before.length-end,insert:after.slice(from,after.length-end)}]};
}

// Work deepest-first on scratch copies. In a chain A -> B -> C, the virtual
// reference to C must already be part of B when B moves to its own class.
export function organizeMethods(notes:Snapshot,source:string,selected:Selection[],resolve:ResolveLink,
  allocated:string[]=[]):MethodPlan{
  if(!selected.length)throw Error("请勾选要整理的方法。");
  const rustMembers=selected.map(s=>s.method.member);
  const scratch=new Map(notes),used=new Set<string>(),targets=new Map<string,string>();
  const destinations=new Map<string,Set<string>>();
  let references=0,cursor=0,created=0;
  const nextId=()=>{
    const id=allocated[cursor]??allocateId(used);
    if(used.has(id))throw Error("新块 ID 冲突，请重新预览。");
    allocated[cursor++]=id;used.add(id);return id;
  };
  const paths=new Set([source,...selected.map(s=>s.path)]);
  for(const path of paths){
    const text=notes.get(path);
    if(text===undefined)throw Error("笔记不存在 · "+path);
    for(const id of blockIdLines(text).keys())used.add(id);
  }
  const parsed=new Map<string,OutlineTree>();
  const read=(path:string)=>{
    const text=scratch.get(path)!;
    let tree=parsed.get(path);
    if(!tree||tree.text!==text){tree=new OutlineTree(text);parsed.set(path,tree);}
    return tree;
  };
  function write(path:string,tree:OutlineTree,changes:TextChange[]){
    const after=applyText(tree.text,changes),next=new OutlineTree(after);
    tree.verifyProtected(next,{intermediate:true});
    scratch.set(path,after);parsed.set(path,next);
    return next;
  }
  // Track the intended parent and file independently of the reparsed result.
  const expected=new Map<string,{path:string;parent:string;ref:string}>();
  for(const n of read(source).nodes)expected.set(n.entry.id,{path:source,parent:n.parent?.entry.id||"",ref:n.entry.ref.url});
  const merged=new Map<string,{path:string;id:string}>();
  const definitions=new Set(selected.map(s=>s.method.node.entry.id));
  for(const {method,path,anchor} of selected){
    if(!anchor)continue;
    const target=read(path).byId.get(anchor);
    if(!target||target.entry.kind!=="class"||!method.classes.some(c=>c.path===path&&c.entry.id===anchor))
      throw Error("目标 Class 已变化。");
    if(path===source)for(let p:Node|undefined=target;p;p=p.parent)
      if(definitions.has(p.entry.id))throw Error("目标 Class 在待移动子树内，请分批处理。");
  }
  for(const {method,path,anchor,merge} of [...selected].sort((a,b)=>b.method.node.depth-a.method.node.depth||
    a.method.node.entry.ref.start-b.method.node.entry.ref.start)){
    const {group,node,site,line,title}=method,e=node.entry;
    let dest=read(path);
    let classId=targets.get(method.key);
    if(!classId){
      classId=anchor||nextId();targets.set(method.key,classId);
      if(!anchor){
        const raw=nodeText({kind:"class",title:group.name,ref:group.ref,note:"",detail:"",lineNotes:new Map(),parentId:""},classId,"");
        dest=write(path,dest,[dest.insertSubtree(raw,"",group.name).change]);created++;
      }
    }
    const cls=dest.byId.get(classId);
    if(!cls||cls.entry.kind!=="class"||!sameFile(cls.entry.ref,e.ref))throw Error("请为同一类型选择同一个 Class。");
    if(merge){
      const canonical=dest.byId.get(merge);
      if(!canonical||canonical.parent!==cls||!mergeCandidate(method,canonical.entry)||
        blockIdLines(dest.text).get(merge)?.length!==1)
        throw Error("合并目标必须是所选 Class 下唯一匹配的同一方法。");
      merged.set(e.id,{path,id:merge});
    }
    if(!contains(cls.entry.ref,e.ref)){
      const ref=expanded(cls.entry.ref,e.ref);
      if(path===source&&expected.has(classId))expected.get(classId)!.ref=ref.url;
      write(path,dest,dest.edit(cls,{...cls.entry,ref,parentId:cls.parent?.entry.id||""}));
    }
    let tree=read(source);
    const n=tree.byId.get(e.id);
    if(!n?.parent||n.entry.ref.url!==e.ref.url)throw Error("原方法已变化 · "+e.title);
    const edits:TextChange[]=[];
    const qualified=legacyRustName(e.title,title,e.ref.path)?title:e.title;
    if(merge||e.title!==qualified||!e.kind)
      edits.push(...tree.edit(n,{...n.entry,title:merge?"补充分析 · "+e.title:qualified,
        kind:merge?"block":"function",parentId:n.parent.entry.id}));
    if(site){
      const call=tree.byId.get(site.id);
      if(!call||call.entry.kind!=="call")throw Error("原调用点已变化。");
      if(!call.entry.target)edits.push(...tree.edit(call,{...call.entry,target:"#^"+e.id,parentId:call.parent?.entry.id||""}));
    }else{
      // Insert before the old subtree so native wiki link rewriting also
      // covers this anchor when its destination is in another note.
      const id=nextId();
      expected.set(id,{path:source,parent:n.parent.entry.id,ref:(line??e.ref).url});
      let text=nodeText({kind:line?"call":"block",title,ref:line??e.ref,
        target:line?"#^"+e.id:undefined,note:line?"":"[[#^"+e.id+"|函数定义]]",
        detail:"",lineNotes:new Map(),parentId:n.parent.entry.id},id,e.indent);
      if(!line)text=text.replace(" ^"+id," <!-- co-definition-ref --> ^"+id);
      edits.push({from:n.entry.from,to:n.entry.from,insert:text+"\n"});
    }
    tree=write(source,tree,edits);
    const exported=tree.exportSubtree(e.id);
    const parent=merge??classId;
    if(source===path){
      const without=write(source,tree,[exported.remove]);
      const insert=without.insertSubtree(exported.text,e.indent,title,parent,true);
      write(source,without,[insert.change]);
    }else{
      const plan=planTransfer(scratch,{source,destination:path,id:e.id,anchor:parent,asChild:true,mode:"move"},resolve,
        ()=>{throw Error("目标笔记存在同 ID 节点，请先处理冲突 · "+e.title);},method.member);
      references+=plan.references;
      for(const edit of plan.edits)scratch.set(edit.path,edit.after);
    }
    for(const child of exported.nodes){
      const target=expected.get(child.entry.id);
      if(target){
        target.path=path;
        if(child===exported.root)target.parent=parent;
      }
    }
  }
  // Merging retains the original ID on a supplementary analysis block.
  // Ordinary prose still addresses it. Semantic links must target a function.
  if(merged.size)for(const [path,text] of scratch){
    if(!text.includes("#^co-"))continue;
    const changes:TextChange[]=[];
    for(const link of wikiLinks(text)){
      const part=targetParts(link.link),target=part&&merged.get(part.id);
      if(!part||!target)continue;
      const prefix=text.slice(text.lastIndexOf("\n",link.from)+1,link.from);
      const relation=/^\s*<!-- co-relation \S+ \S+ --> L\d+ \S+ $/.test(prefix);
      const call=/<!--\s*co-type\s+call\s*-->\s+$/.test(prefix);
      const end=text.indexOf("\n",link.to);
      const reference=text.slice(link.to,end<0?undefined:end).includes("<!-- co-definition-ref -->");
      if(!relation&&!(link.alias==="|函数定义"&&(call||reference)))continue;
      const dest=part.file?resolve(part.file,path):path;
      if(!dest)throw Error("无法确认定义引用 · "+link.link);
      if(dest!==target.path)continue;
      const from=link.from+2+part.file.length+2;
      changes.push({from,to:from+part.id.length,insert:target.id});
      references++;
    }
    if(changes.length)write(path,read(path),changes);
  }
  const edits:NoteEdit[]=[],parents=new Map<string,string>();
  for(const [path,after] of scratch){
    const before=notes.get(path)!;
    if(after===before)continue;
    const prev=new OutlineTree(before),next=read(path);
    prev.verifyProtected(next,{verifiedMembers:true,rustMethods:methodEvidence(rustMembers),path});
    const ids=blockIdLines(after),added=new Set<string>();
    for(const n of next.nodes){
      if(!prev.byId.has(n.entry.id)){
        if(ids.get(n.entry.id)?.length!==1||n.entry.unsafeMetadata)throw Error("节点 ID 或元数据冲突 · "+path);
        added.add(n.entry.id);
      }
      if(path===source)parents.set(n.entry.id,n.parent?.entry.id||"");
    }
    if(added.size)destinations.set(path,added);
    edits.push(changeNote(path,before,after));
  }
  for(const [id,{path,parent,ref}] of expected){
    const node=read(path).byId.get(id);
    if(!node||node.entry.ref.url!==ref||(node.parent?.entry.id||"")!==parent)
      throw Error("无法核对节点范围或归属 · "+id);
  }
  const rank=(e:NoteEdit)=>e.path===source?2:destinations.has(e.path)?0:1;
  edits.sort((a,b)=>rank(a)-rank(b));
  const text=notes.get(source)!;
  const verify=(current:Map<string,string>)=>{
    const replay=organizeMethods(current,source,selected,resolve,[...allocated]);
    if(replay.edits.length!==edits.length||replay.edits.some((e,i)=>e.path!==edits[i].path||e.after!==edits[i].after))
      throw Error("链接解析已变化，请重新预览。");
  };
  return {choice:{mode:"move",source},sourceGuard:{path:source,before:text,after:text,changes:[]},
    edits,parents,destinations,verify,references,created,rustMembers};
}
