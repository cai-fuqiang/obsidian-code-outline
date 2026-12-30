import {methodEvidence,type ClassMember} from "./rust-class";
import {verifyIdentity,verifyPlacement} from "./ownership";
import {blockIdLines,duplicateMessage} from "./formats";
import { OutlineTree } from "./tree";

export type TextChange={from:number;to:number;insert:string};
export type TransferMode="copy"|"move";
export type TransferChoice={source:string;id:string;destination:string;anchor?:string;asChild?:boolean;mode:TransferMode};
export type NoteEdit={path:string;before:string;after:string;changes:TextChange[]};
export type TransferWrites={choice:Pick<TransferChoice,"source"|"mode">;edits:NoteEdit[];sourceGuard:NoteEdit};
export type TransferPlan=TransferWrites & {choice:TransferChoice;idMap:Map<string,string>;nodes:number;references:number;rootTitle:string};
export type ResolveLink=(link:string,from:string)=>string|undefined;

export function applyText(text:string,changes:TextChange[]) {
  let cursor=0,result="";
  for(const c of [...changes].sort((a,b)=>a.from-b.from || a.to-b.to)) {
    if(c.from<cursor || c.to<c.from || c.to>text.length)throw Error("编辑区间重叠或越界，已取消转移。");
    result+=text.slice(cursor,c.from)+c.insert;cursor=c.to;
  }
  return result+text.slice(cursor);
}
export function allocateId(used:ReadonlySet<string>) {
  let id:string;
  do {
    const bytes=new Uint8Array(8);
    if(typeof crypto!=="undefined"&&crypto.getRandomValues)crypto.getRandomValues(bytes);
    else for(let i=0;i<bytes.length;i++)bytes[i]=Math.floor(Math.random()*256);
    id="co-"+Array.from(bytes,v=>v.toString(16).padStart(2,"0")).join("");
  } while(used.has(id));
  return id;
}

type WikiLink={from:number;to:number;link:string;alias:string};
function closingBackticks(text:string,run:string,from=0) {
  for(let at=text.indexOf(run,from);at>=0;at=text.indexOf(run,at+run.length))if(text[at-1]!=="`"&&text[at+run.length]!=="`")return at;
  return -1;
}
/** Native wiki links; don't edit fenced examples, inline code or comments. */
export function wikiLinks(text:string):WikiLink[] {
  const links:WikiLink[]=[];
  let offset=0,fence="",inline="",comment=false;
  for(const line of text.split("\n")) {
    const marker=/^(?:[ \t]*(?:>[ \t]*|[-*+][ \t]+|\d+[.)][ \t]+))*[ \t]*(`{3,}|~{3,})(.*)\r?$/.exec(line);
    if(fence) {if(marker&&marker[1].startsWith(fence)&&!marker[2].trim())fence="";offset+=line.length+1;continue;}
    if(marker&&!comment){fence=marker[1];inline="";offset+=line.length+1;continue;}
    let i=0;
    if(inline){
      if(!line.trim())inline="";
      else {
        const end=closingBackticks(line,inline);
        if(end<0){offset+=line.length+1;continue;}
        i=end+inline.length;inline="";
      }
    }
    while(i<line.length){
      if(comment){const end=line.indexOf("-->",i);if(end<0)break;comment=false;i=end+3;continue;}
      if(line.startsWith("<!--",i)){comment=true;i+=4;continue;}
      if(line[i]==="\\"){i+=2;continue;}
      if(line[i]==="`"){
        const run=/^`+/.exec(line.slice(i))![0],end=closingBackticks(line,run,i+run.length);
        if(end>=0){i=end+run.length;continue;}
        const continuation=text.slice(offset+line.length+1).split(/\n[ \t]*\n/,1)[0];
        if(continuation.trim()&&closingBackticks(continuation,run)>=0){inline=run;break;}
        i+=run.length;continue;
      }
      if(line.startsWith("[[",i)){
        const match=/^\[\[([^[\]|\r\n]+)(\|[^[\]\r\n]*)?\]\]/.exec(line.slice(i));
        if(match){links.push({from:offset+i,to:offset+i+match[0].length,link:match[1],alias:match[2]||""});i+=match[0].length;continue;}
      }
      i++;
    }
    offset+=line.length+1;
  }
  return links;
}
function splitLink(link:string) {
  const hash=link.indexOf("#");
  return hash<0?{file:link,sub:""}:{file:link.slice(0,hash),sub:link.slice(hash)};
}
function fullLink(path:string,from:string,sub:string,resolve:ResolveLink) {
  if(path===from&&sub)return sub;
  for(const f of [path.replace(/\.md$/i,""),path]) {
    if(f&&!/[#|[\]\r\n]/.test(f)&&resolve(f,from)===path)return f+sub;
  }
  throw Error("不能创建无歧义的链接："+path+"（来源："+from+"）");
}
function linkEdit(link:WikiLink,value:string):TextChange|undefined {
  if(value===link.link)return;
  return {from:link.from,to:link.to,insert:"[["+value+link.alias+"]]"};
}

/** Plan against a read-only snapshot; preserve unrelated bytes and verify structure. */
export function planTransfer(notes:ReadonlyMap<string,string>,choice:TransferChoice,resolve:ResolveLink,allocate:(used:ReadonlySet<string>)=>string=allocateId,verifiedMethod?:ClassMember):TransferPlan {
  const {source,destination,id,mode}=choice;
  if(source===destination)throw Error("请选择另一篇笔记。");
  const srcText=notes.get(source),destText=notes.get(destination);
  if(srcText===undefined||destText===undefined)throw Error("源或目标笔记不存在。");
  const src=new OutlineTree(srcText),dest=new OutlineTree(destText);
  const exported=src.exportSubtree(id,source);
  verifyIdentity(dest.nodes.map(n=>n.entry),exported.root.entry.ref,destination);
  const parent=choice.asChild?dest.byId.get(choice.anchor||""):undefined;
  verifyPlacement(exported.root.entry,parent,{original:exported.root,verifiedMembers:!!verifiedMethod,transfer:true});
  const srcIds=blockIdLines(srcText),destIds=blockIdLines(destText),used=new Set(destIds.keys());
  if(choice.anchor){
    const rows=destIds.get(choice.anchor);
    if(rows&&rows.length>1)throw Error(duplicateMessage(destination,choice.anchor,rows));
  }
  const idMap=new Map<string,string>();
  // Copied nodes always receive fresh IDs; a move preserves IDs only if unambiguous.
  for(const n of exported.nodes){
    const old=n.entry.id;
    if(srcIds.get(old)?.length!==1)throw Error("源笔记存在重复块 ID · "+source+"#^"+old+" · 第 "+srcIds.get(old)?.join("、")+" 行");
    const next=mode==="move"&&!used.has(old)?old:allocate(new Set([...used,...srcIds.keys()]));
    if(used.has(next)||!/^co-[a-zA-Z0-9-]+$/.test(next))throw Error("无法分配唯一块 ID。");
    used.add(next);idMap.set(old,next);
  }
  let references=0;
  const relocated=(link:WikiLink)=>{
    const {file,sub}=splitLink(link.link),path=file?resolve(file,source):source;
    const block=/^#\^(co-[a-zA-Z0-9-]+)$/.exec(sub)?.[1];
    if(!path){
      if(file&&resolve(file,destination))throw Error("未解析的链接转移后可能指向其他笔记："+link.link);
      return;
    }
    if(path===source&&block&&idMap.has(block)) {
      const result=linkEdit(link,"#^"+idMap.get(block));if(result)references++;
      return result;
    }
    // Keep ordinary outgoing wiki links bound to the same old file/heading/block.
    const current=file?resolve(file,destination):destination;
    if(current===path)return;
    const result=linkEdit(link,fullLink(path,destination,sub,resolve));if(result)references++;
    return result;
  };
  const movedEdits=wikiLinks(exported.text).map(relocated).filter((v):v is TextChange=>!!v);
  for(const n of exported.nodes){
    const old=n.entry.id,next=idMap.get(old)!;
    if(next===old)continue;
    const pos=n.entry.from-exported.root.entry.from;
    const line=exported.text.slice(pos).split("\n",1)[0];
    const match=/[ \t]+\^(co-[a-zA-Z0-9-]+)[ \t]*$/.exec(line);
    if(!match||match[1]!==old)throw Error("无法定位块 ID："+old);
    const from=pos+match.index+match[0].indexOf("^")+1;
    movedEdits.push({from,to:from+old.length,insert:next});
  }
  const moved=applyText(exported.text,movedEdits);
  const insert=dest.insertSubtree(moved,exported.root.entry.indent,exported.root.entry.title,choice.anchor,choice.asChild);
  const changes=new Map<string,TextChange[]>([[destination,[insert.change]]]);
  if(mode==="move"){
    changes.set(source,[exported.remove]);
    for(const [path,text] of notes){
      // Markdown-style block link destinations are not covered by wiki-link rewriting.
      for(const match of text.matchAll(/\]\([^\r\n)]*#(?:\^|%5E)(co-[a-zA-Z0-9-]+)\b/gi)){
        if(idMap.has(match[1]))throw Error("存在 Markdown 格式的块链接，请改用双链后再移动："+path);
      }
      for(const link of wikiLinks(text)){
        if(path===source && link.from>=exported.remove.from&&link.to<=exported.remove.to)continue;
        const {file,sub}=splitLink(link.link),block=/^#\^(co-[a-zA-Z0-9-]+)$/.exec(sub)?.[1];
        if(!block||!idMap.has(block))continue;
        const target=file?resolve(file,path):path;
        if(file&&!target)throw Error("存在无法解析的同 ID 双链，请先修复引用："+path+" · "+link.link);
        if(target!==source)continue;
        const change=linkEdit(link,fullLink(destination,path,"#^"+idMap.get(block),resolve));
        if(change){const list=changes.get(path)||[];list.push(change);changes.set(path,list);references++;}
      }
    }
  }
  const edits:NoteEdit[]=[];
  for(const [path,delta] of changes){
    const before=notes.get(path)!,after=applyText(before,delta);
    if(before===after)continue;
    const prev=path===source?src:path===destination?dest:new OutlineTree(before),next=new OutlineTree(after);
    const transferred=path===destination?new Map(exported.nodes.map(n=>[idMap.get(n.entry.id)!,n])):undefined;
    prev.verifyProtected(next,{verifiedMembers:!!verifiedMethod,rustMethods:verifiedMethod?methodEvidence([verifiedMethod]):undefined,path,transferred});
    const expected=new Map(prev.nodes.map(n=>[n.entry.id,{parent:n.parent?.entry.id||"",ref:n.entry.ref.url,status:n.entry.status,unknown:n.entry.unknownMetadata}]));
    if(path===source&&mode==="move")for(const old of idMap.keys())expected.delete(old);
    if(path===destination)for(const n of exported.nodes)expected.set(idMap.get(n.entry.id)!,{parent:n===exported.root?insert.parentId:idMap.get(n.parent!.entry.id)!,ref:n.entry.ref.url,status:n.entry.status,unknown:n.entry.unknownMetadata});
    if(expected.size!==next.nodes.length||next.nodes.some(n=>{const e=expected.get(n.entry.id);return !e||e.parent!==(n.parent?.entry.id||"")||e.ref!==n.entry.ref.url||e.status!==n.entry.status||JSON.stringify(e.unknown)!==JSON.stringify(n.entry.unknownMetadata);}))throw Error("转移会改变无关节点或布局："+path);
    // Re-check resulting IDs in raw Markdown, including unknown-format blocks.
    if(path===destination){const counts=blockIdLines(after);for(const nextId of idMap.values())if(counts.get(nextId)?.length!==1)throw Error("目标笔记块 ID 冲突："+nextId);}
    edits.push({path,before,after,changes:delta});
  }
  edits.sort((a,b)=>(a.path===destination?0:a.path===source?2:1)-(b.path===destination?0:b.path===source?2:1));
  return {choice,idMap,edits,sourceGuard:{path:source,before:srcText,after:srcText,changes:[]},nodes:exported.nodes.length,references,rootTitle:exported.root.entry.title};
}

export type TransferIO={read:(path:string)=>Promise<string>;write:(edit:NoteEdit)=>Promise<void>};
export type TransferOutcome={ok:boolean;message:string;pending:NoteEdit[]};
function reverse(edit:NoteEdit):NoteEdit {return {path:edit.path,before:edit.after,after:edit.before,changes:[{from:0,to:edit.after.length,insert:edit.before}]};}
/** Restore in reverse order; stop before touching downstream copies on uncertainty. */
export async function recoverTransfer(applied:NoteEdit[],io:TransferIO):Promise<TransferOutcome> {
  const pending=[...applied],restored:NoteEdit[]=[];
  const checkRestored=async()=>{
    for(const note of restored)if(await io.read(note.path)!==note.before)throw Error("恢复期间笔记又被修改："+note.path);
  };
  while(pending.length){
    const original=pending.at(-1)!,edit=reverse(original);
    try {
      // Before removing a destination copy, recheck all already-restored
      // notes (especially the source). A concurrent edit blocks recovery.
      await checkRestored();
      const current=await io.read(edit.path);
      if(current!==edit.after){
        if(current!==edit.before)throw Error("笔记已被修改，不能覆盖："+edit.path);
        await io.write(edit);
        if(await io.read(edit.path)!==edit.after)throw Error("恢复结果无法验证："+edit.path);
      }
      restored.push(original);pending.pop();
      await checkRestored();
    } catch(error){return {ok:false,message:String(error),pending:[...applied]};}
  }
  return {ok:true,message:"已恢复到转移前的内容。",pending:[]};
}
export async function executeTransfer(plan:TransferWrites,io:TransferIO):Promise<TransferOutcome> {
  const applied:NoteEdit[]=[];
  try {
    for(const edit of plan.edits){
      // All committed copies and links must still be intact before source removal.
      if(edit.path===plan.choice.source)for(const done of applied)if(await io.read(done.path)!==done.after)throw Error("转移期间笔记又被修改："+done.path);
      if(await io.read(edit.path)!==edit.before)throw Error("笔记已变化："+edit.path);
      // Include the attempted write, since an exception does not prove it did not commit.
      applied.push(edit);
      await io.write(edit);
      if(await io.read(edit.path)!==edit.after)throw Error("写入结果无法验证："+edit.path);
    }
    for(const done of applied)if(await io.read(done.path)!==done.after)throw Error("转移期间笔记又被修改："+done.path);
    // For a copy, undo must not delete the only retained copy if the source
    // has changed or disappeared in the meantime.
    return {ok:true,message:"转移成功。",pending:plan.choice.mode==="copy"?[...applied,plan.sourceGuard]:applied};
  } catch(error) {
    // A concurrent disappearance/change of the source must never cause us to
    // erase the newly written copy. Restore/verify the source first, even if
    // its removal had not yet been attempted.
    if(applied.length&&!applied.some(edit=>edit.path===plan.choice.source))applied.push(plan.sourceGuard);
    const recovered=await recoverTransfer(applied,io);
    return {ok:false,message:String(error)+(recovered.ok?"；已回滚完成的写入。":"；恢复未完成："+recovered.message),pending:recovered.pending};
  }
}
