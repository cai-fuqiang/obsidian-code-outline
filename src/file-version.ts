import {hasControlCharacter} from "./text-validation";
import {groupId} from "./archive";
import type {Entry} from "./formats";
import {contains,fileRange,sameFile} from "./ranges";
import {bindings,isReuse,offsetEntry,reuseMarker} from "./reuse";
import type {Ref} from "./source";
import {scanSource,supportsStructure} from "./structure";
import {applyText,type TextChange} from "./transfer";
import {OutlineTree} from "./tree";
import {mapLine,mapRange,type Range} from "./version";
import {versionCopies} from "./version-copy";
import type {MigrationChoice} from "./version-modal";

export type FileRow={entry:Entry;from:Ref;target?:Ref;kind:"same"|"shift"|"review"|"exists"|"manual";reason:string;choices:MigrationChoice[]};
export type FilePick={row:FileRow;action:"share"|"copy"|"skip"};

export function sourceGroups(tree:OutlineTree){
  const groups=new Map<string,{entry:Entry;from:Ref}[]>();
  for(const {entry:e,parent} of tree.nodes){
    if(parent||e.kind!=="function")continue;
    for(const from of [e.ref,...bindings(e).map(b=>b.ref)]){
      const key=from.url.split("#")[0];
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key)!.push({entry:e,from});
    }
  }
  return [...groups.values()];
}

// Index both files once. Require a complete, unambiguous definition on both sides.
function definitions(lines:string[],path:string){
  const result=new Map<string,Range[]>();
  if(!supportsStructure(path))return result;
  const {pairs,clean}=scanSource(lines,path);
  for(const p of pairs){
    if(!p.functionBody)continue;
    const header=clean.slice(p.start-1,p.open.line-1).concat(clean[p.open.line-1].slice(0,p.open.column)).join(" ");
    const name="name" in p&&typeof p.name==="string"?p.name:/\b([A-Za-z_]\w*)\s*\(/.exec(header)?.[1];
    if(!name)continue;
    if(!result.has(name))result.set(name,[]);
    // Count uncertain duplicates as conflicts, never as migration targets.
    result.get(name)!.push({start:p.uncertain?0:p.start,end:p.close.line});
  }
  return result;
}
function equal(a:Range,b:Range,old:string[],next:string[]){
  return a.end-a.start===b.end-b.start&&old.slice(a.start-1,a.end).every((s,i)=>s===next[b.start+i-1]);
}

function migrate(tree:OutlineTree,entry:Entry,original:Ref,target:Ref,old:string[],next:string[]){
  const mapped=new Map<string,MigrationChoice>();
  for(const {entry:canonical,parent} of tree.exportSubtree(entry.id).nodes){
    if(!contains(entry.ref,canonical.ref)||canonical!==entry&&canonical.kind==="function")
      throw Error(canonical.title+" 含独立函数或超出函数范围，请单独核对");
    // Map from the selected revision, but always share/copy directly from the physical entry.
    const e=offsetEntry(canonical,entry.ref,original);
    let ref=target;
    if(parent){
      const from=offsetEntry(parent.entry,entry.ref,original).ref,to=mapped.get(parent.entry.id)!;
      if(!contains(from,e.ref))throw Error(e.title+" 超出父节点");
      if(!to.changed)ref=offsetEntry(e,from,to.ref).ref;
      else{
        const hits=mapRange(e.ref,old,next,to.ref);
        if(hits.length===1&&mapRange(e.ref,old,old,from).length===1)ref=fileRange(target,hits[0].start,hits[0].end);
        else{
          const locate=(line:number)=>{
            const m=mapLine(line,old,next,from,to.ref);
            if(m.kind==="exact")return m.line;
            if(m.kind==="changed"&&m.candidates.length===1)return m.candidates[0];
          };
          const a=locate(e.ref.start),b=locate(e.ref.end);
          if(!a||!b||b<a)throw Error(e.title+" 边界不明确");
          ref=fileRange(target,a,b);
        }
      }
    }
    const changed=!equal(e.ref,ref,old,next),notes=new Map<number,string>();
    for(const [line,note] of e.lineNotes){
      if(line<e.ref.start||line>e.ref.end)throw Error(e.title+" 批注越界");
      const dest=changed?mapLine(line,old,next,e.ref,ref).line:line+ref.start-e.ref.start;
      if(!dest||notes.has(dest))throw Error(e.title+" 的 L"+line+" 批注需手动定位");
      notes.set(dest,note);
    }
    mapped.set(e.id,{entry:canonical,ref,changed,notes});
  }
  return [...mapped.values()];
}

export function planFile(tree:OutlineTree,source:Ref,target:Ref,old:string[],next:string[],known:Entry[]=[]):FileRow[]{
  if(target.repo.toLowerCase()!==source.repo.toLowerCase()||target.path!==source.path||target.sha===source.sha)
    throw Error("请选择同一仓库、同一路径的另一个提交。");
  const before=definitions(old,source.path),after=definitions(next,target.path);
  const names=new Map<string,string>();
  for(const [name,ranges] of before)if(ranges.length===1)names.set(ranges[0].start+":"+ranges[0].end,name);
  const roots=sourceGroups(tree).find(g=>sameFile(source,g[0].from))||[];
  const existing=new Set<string>(),groups=new Set<string>();
  for(const e of [...tree.nodes.map(n=>n.entry),...known]){
    if(e.kind!=="function"||e.ref.path!==target.path||e.ref.repo.toLowerCase()!==target.repo.toLowerCase())continue;
    for(const ref of [e.ref,...bindings(e).map(b=>b.ref)]){
      if(ref.sha!==target.sha)continue;
      existing.add(ref.start+":"+ref.end);
      const group=groupId(e);
      if(group)groups.add(group);
    }
  }
  const rows=roots.map(({entry,from:original}):FileRow=>{
    const row:FileRow={entry,from:original,kind:"manual",reason:"原函数范围或名称不唯一",choices:[]};
    const name=names.get(original.start+":"+original.end);
    if(!name)return row;
    const matches=after.get(name);
    if(matches?.length!==1||!matches[0].start)return {...row,reason:matches?"目标定义不唯一或结构不确定":"未找到同名定义"};
    const ref=row.target=fileRange(target,matches[0].start,matches[0].end);
    if(existing.has(ref.start+":"+ref.end)||groups.has(groupId(entry)||""))
      return {...row,kind:"exists",reason:"目标版本已有分析"};
    try{
      if(tree.nodes.length!==tree.byId.size)throw Error("本篇存在重复块 ID，请先修复");
      if(entry.unknownMetadata.filter(isReuse).length!==bindings(entry).length)throw Error("已有复用信息失效，请检查原链接");
      row.choices=migrate(tree,entry,original,ref,old,next);
      const changed=row.choices.filter(c=>c.changed).length;
      if(changed)return {...row,kind:"review",reason:changed+" 个节点源码变化，复制后待复审"};
      const shift=ref.start-original.start;
      return {...row,kind:shift?"shift":"same",reason:shift?"仅行号偏移 "+(shift>0?"+":"")+shift:"源码与行号相同"};
    }catch(error){return {...row,reason:error instanceof Error?error.message:String(error)};}
  });
  for(const row of rows)if(row.target&&rows.some(r=>r!==row&&r.target?.url===row.target?.url)){
    row.kind="manual";row.reason="多份分析指向相同目标，请单独核对";row.choices=[];
  }
  return rows;
}

export function applyFile(tree:OutlineTree,picks:FilePick[],alias:string){
  alias=alias.trim();
  if(alias.length>80||hasControlCharacter(alias)||/[<>#[\]]/.test(alias))throw Error("版本别名需为不含标记的单行文本，最多 80 个字符。");
  const changes:TextChange[]=[],copies:{id:string;choices:MigrationChoice[]}[]=[];
  const selected=new Set<string>();
  for(const {row,action} of picks){
    if(action==="skip")continue;
    const e=row.entry,id=e.id;
    if(!row.target||!row.choices.length||tree.byId.get(id)?.entry!==e||selected.has(row.target.url)||
      row.kind==="manual"||row.kind==="exists")throw Error("迁移计划已失效，请重新预览。");
    selected.add(row.target.url);
    let metadata=groupId(e)?"":" <!-- co-group "+id+" -->";
    if(action==="share"){
      if(row.choices.some(c=>c.changed))throw Error("源码有变化，无法共享分析。");
      metadata+=" "+reuseMarker(e.ref,row.target,alias);
    }else copies.push({id,choices:row.choices});
    if(metadata){
      const head=tree.text.slice(e.from,e.to).split("\n")[0];
      const marker=/[ \t]+\^co-[\w-]+[ \t]*$/.exec(head);
      if(!marker)throw Error("节点头已变化，请重新预览。");
      const from=e.from+marker.index;
      changes.push({from,to:from,insert:metadata});
    }
  }
  if(!selected.size)throw Error("请选择需要迁移的函数。");
  const updated=new OutlineTree(applyText(tree.text,changes));
  tree.verifyProtected(updated);
  if(updated.nodes.length!==tree.nodes.length)throw Error("复用将改变原节点边界。");
  for(const {row,action} of picks)if(action==="share"){
    const e=updated.byId.get(row.entry.id)?.entry;
    if(!e||e.unsafeMetadata||!bindings(e).some(b=>b.ref.url===row.target?.url))throw Error("复用信息校验失败。");
  }
  if(copies.length){
    const {change}=versionCopies(updated,copies.map(c=>({id:c.id,choices:c.choices.map(choice=>({
      ...choice,entry:updated.byId.get(choice.entry.id)!.entry
    }))})),alias);
    changes.push({from:tree.text.length,to:tree.text.length,insert:change.insert});
  }
  return changes;
}
