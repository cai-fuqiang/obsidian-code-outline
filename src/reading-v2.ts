import {rebase} from "./reading-rebase";
import {isAnalysisStatus} from "./analysis-state";
import {atomic,directory,disk,exclusive,optional,readJson,type ReadingFiles} from "./reading-files";
import type {Edit,Item,NodeInput,Progress,Round,RoundData,TextFields,Written} from "./reading-types";
import {parseRef,type LineRange} from "./source";

export const queue="queue";
export type Anchor={url:string;repo:string;sha:string;path:string;ranges:LineRange[]};
type Target={path:string;blockId:string;line?:number;source:Anchor};
export type Snapshot=TextFields & {prose?:string;id:string;path:string;url:string;start:number;end:number;sha:string;
  kind:string;lines:Record<string,string>;ranges:LineRange[];parentId?:string;editable:boolean;structure:string};
export type Revision={
  format:2;vaultId:string;id:string;rev:number;prevRev?:number;roundId:string;seq:number;createdAt:number;savedAt:number;
  form:"quick"|"node";intent:"decide"|"child"|"definition"|"line"|"update";visibility:"local"|"review";action:"save"|"withdraw"|"restore";
  manualDefinition?:string;
  withdrawal?:"empty"|"manual";
  localHint:{file:string;start:number;end:number;reason?:string};source?:Anchor;
  content:TextFields & {kind:NodeInput["kind"];important:boolean;raw?:string};
  parentRef?:{id:string}|Target;targetRef?:Target;base?:{fields:TextFields;structure:string;receipt?:string};
  changedFields?:(keyof TextFields)[];origin?:{roundId:string;id:string;revision:number};
};
export type Journal={format:2;vaultId:string;writeId:string;path:string;before:string;digest:string;receipts:Record<string,Written>};
const valid=(id:string)=>typeof id==="string"&&/^[a-f0-9]{32}$/.test(id);
const positive=(n:number)=>Number.isSafeInteger(n)&&n>0;
export const root=(f:ReadingFiles)=>f.root+"/v2";
export const progressPath=(f:ReadingFiles,id:string)=>id===queue?root(f)+"/review/queue.json":f.path(id)+"/progress.json";
export async function names(path:string){return (await optional(disk().readdir(path))??[]).sort();}
export async function journals(f:ReadingFiles,kind:"receipts"|"intents"){
  const dir=root(f)+"/"+kind;
  const rows:Journal[]=[];
  for(const name of await names(dir)){
    if(!name.endsWith(".json"))continue;
    const path=dir+"/"+name,r=await readJson<Journal>(path);
    if(r.format!==2||r.vaultId!==f.id||!valid(r.writeId)||name!==r.writeId+".json"||
      !r.path||!r.digest||!r.receipts||Object.entries(r.receipts).some(([id,v])=>
        !valid(id)||!positive(v.revision)||!v.blockId||v.path!==r.path||r.writeId!==v.writeId))
      throw Error("请核对写入凭据 "+path);
    rows.push(r);
  }
  return rows;
}
function validate(v:Revision,f:ReadingFiles,id:string,rev:number){
  const c=v.content,h=v.localHint;
  if(v.format!==2||v.vaultId!==f.id||v.id!==id||!valid(v.roundId)||v.rev!==rev||!positive(rev)||
    (rev===1?v.prevRev!=null:v.prevRev!==rev-1)||![v.seq,v.createdAt,v.savedAt].every(positive)||
    !["quick","node"].includes(v.form)||!["save","withdraw","restore"].includes(v.action)||
    !["local","review"].includes(v.visibility)||!["decide","child","definition","line","update"].includes(v.intent)||
    !h||!positive(h.start)||!positive(h.end)||h.end<h.start||typeof h.file!=="string"||
    !c||![c.title,c.detail,c.note,c.status,c.kind].every(t=>typeof t==="string")||
    c.status!==""&&!isAnalysisStatus(c.status)||!v.targetRef&&!["","function","block","call","flow"].includes(c.kind)||
    !!v.targetRef!==(v.intent==="update")||v.targetRef&&!v.base?.fields)
    throw Error("修订格式、字段或序号异常");
  if(v.parentRef){
    const p=v.parentRef;
    if("id" in p?!valid(p.id)||p.id===id:!p.blockId||!p.path||!p.source?.url||!Array.isArray(p.source.ranges)||p.line!==undefined)
      throw Error("父级引用无效");
  }
  if(v.targetRef){
    const t=v.targetRef,b=v.base;
    const keys=["title","note","detail","status"] as const;
    const actual=keys.filter(k=>c[k]!==b!.fields[k]);
    if(v.form!=="node"||!v.source||!t.path||!t.blockId||!b?.structure||!Array.isArray(v.changedFields)||
      keys.some(k=>typeof b.fields[k]!=="string")||b.fields.status!==""&&!isAnalysisStatus(b.fields.status)||
      !actual.length&&v.action!=="withdraw"||actual.length!==v.changedFields.length||actual.some(k=>!v.changedFields!.includes(k))||
      t.line!==undefined&&(!positive(t.line)||!t.source.ranges.some(r=>r.start<=t.line!&&t.line!<=r.end)||
        actual.some(k=>k!=="note")||!!(c.title||c.detail||c.status)||/[\r\n\0]/.test(c.note))||
      t.source.repo!==v.source.repo||t.source.sha!==v.source.sha||t.source.path!==v.source.path||
      t.source.url!==v.source.url||t.source.ranges.length!==v.source.ranges.length||
      t.source.ranges.some((r,i)=>r.start!==v.source!.ranges[i].start||r.end!==v.source!.ranges[i].end))
      throw Error("正式节点基线或变动字段无效");
  }
  if(v.source){
    const a=v.source,r=parseRef(a.url);
    if(!r||r.sha!==a.sha||r.path!==a.path||r.repo!==a.repo||!Array.isArray(a.ranges)||
      !a.ranges.length||a.ranges[0].start!==r.start||a.ranges.at(-1)!.end!==r.end||
      a.ranges.some(({start,end},i)=>!positive(start)||!positive(end)||start>end||i&&start<=a.ranges[i-1].end)||
      a.ranges.length>1&&!v.targetRef)throw Error("固定源码与范围不符");
  }
}
// 1.25.0 allowed 's' on a pending formal line. Quarantine exactly this
// shape, retaining its identity. Never promote an earlier revision to head.
function checked(v:Revision,f:ReadingFiles,id:string,rev:number,path:string){
  if(v?.targetRef?.line&&v.base?.fields?.status===""&&typeof v.content?.status==="string"&&isAnalysisStatus(v.content.status)&&
    Array.isArray(v.changedFields)&&v.changedFields.length===2&&v.changedFields.includes("status")&&v.changedFields.includes("note")){
    const repaired:Revision={...v,content:{...v.content,status:""},changedFields:["note"]};
    validate(repaired,f,id,rev);
    return {value:repaired,recovery:"行批注不支持独立状态，已隔离「"+v.content.status+"」。请核对原稿，仅处理行文字。原件保留在 "+path};
  }
  validate(v,f,id,rev);
  return {value:v};
}
async function revision(f:ReadingFiles,id:string,rev:number){
  const path=root(f)+"/records/"+id+"/"+rev+".json";
  return checked(await readJson<Revision>(path),f,id,rev,path);
}
async function readHistory(f:ReadingFiles,id:string,head:number,rounds:Map<string,Round>){
  const history:string[]=[];
  for(let n=1;n<=head;n++){
    try{
      const {value:v,recovery}=await revision(f,id,n);
      const c=v.content;
      history.push("#"+v.rev+" · "+(rounds.get(v.roundId)?.title??v.roundId)+" · "+
        [c.title,c.note,c.detail,recovery].filter(Boolean).join("\n"));
    }catch(e){history.push("#"+n+" · "+String(e));}
  }
  return history;
}

// Keep only validated sequence numbers for historical snapshots. The map
// covers the most recent scan and is disposable. Always re-read actual heads,
// the prior review base and the full text requested by the history viewer.
type Summary={stamp:string;key:string;recovery?:string};
let previousScan=new Map<string,Summary>();
async function historical(f:ReadingFiles,id:string,rev:number,path:string,cache:Map<string,Summary>){
  const stat=await disk().lstat(path);
  if(!stat.isFile())throw Error("无效的本机文件 "+path);
  const stamp="ino" in stat&&"mtimeMs" in stat&&"ctimeMs" in stat?
    [stat.ino,stat.size,stat.mtimeMs,stat.ctimeMs].join(":"):"";
  const prior=cache.get(path);
  if(stamp&&prior?.stamp===stamp)return prior;
  const raw=JSON.parse(await disk().readFile(path,"utf8")) as Revision;
  const {value:v,recovery}=checked(raw,f,id,rev,path);
  return {stamp,key:v.roundId+":"+v.seq,recovery};
}
export function initial(v:Revision,receipts:Record<string,Written>):Edit{
  const {content:c,targetRef:t,parentRef:p}=v;
  const edit:Edit={revision:v.rev};
  if(v.form==="node"){
    const node:NodeInput={title:c.title,note:c.note,detail:c.detail,status:c.status,kind:c.kind};
    if(c.kind==="function"&&v.manualDefinition&&v.manualDefinition===v.source?.url)node.manualDefinition=v.manualDefinition;
    edit.node=node;edit.mode=t?"update":v.intent==="line"?"line":"block";
    if(t){
      edit.path=t.path;edit.target=t.blockId;node.structure=v.base!.structure;node.base=v.base!.fields;node.line=t.line;
    }
    if(p&&!t){
      const parent="id" in p?receipts[p.id]:p;
      if(parent&&!parent.line){edit.path=parent.path;edit.target=parent.blockId;}
      else if("id" in p)node.parentRecord=p.id;
    }
  }
  return edit;
}
export async function finishRound(f:ReadingFiles,id:string){
  if(!valid(id))throw Error("无效的轮次");
  const file=root(f)+"/rounds/"+id+".json";
  await exclusive(file+".lock",()=>f.locked(async()=>{
    const r=await readJson<Round & {vaultId:string}>(file);
    if(r.format!==2||r.vaultId!==f.id||r.id!==id)throw Error(file);
    await atomic(file,{...r,status:"finished",updatedAt:Date.now()});
  }));
}
export async function loadQueue(f:ReadingFiles):Promise<RoundData>{
  const dir=root(f),issues:string[]=[],items:Item[]=[],receipts:Record<string,Written>={};
  const rounds=new Map<string,Round>();
  for(const file of await names(dir+"/rounds")){
    if(!file.endsWith(".json"))continue;
    const path=dir+"/rounds/"+file;
    try{
      const r=await readJson<Round & {vaultId:string}>(path);
      if(!valid(r.id)||file!==r.id+".json"||r.format!==2||r.vaultId!==f.id||typeof r.title!=="string"||
        !["active","paused","finished"].includes(r.status)||!positive(r.updatedAt))throw Error("无效轮次");
      rounds.set(r.id,r);
    }catch(e){issues.push(path+" · "+String(e));}
  }
  for(const row of await journals(f,"receipts"))for(const [id,r] of Object.entries(row.receipts)){
    if(receipts[id]?.revision===r.revision&&receipts[id].writeId!==r.writeId)throw Error("同一修订有多份回执，请核对 "+id);
    if(!receipts[id]||receipts[id].revision<r.revision)receipts[id]=r;
  }
  const ids=await names(dir+"/records");
  const cached=previousScan,scan=new Map<string,Summary>();
  const seen=new Set<string>(),duplicate=new Set<string>();
  for(let i=0;i<ids.length;i+=32)await Promise.all(ids.slice(i,i+32).map(async id=>{
    const path=dir+"/records/"+id;
    try{
      if(!valid(id)||!(await disk().lstat(path)).isDirectory())throw Error("无效记录目录");
      const list=(await names(path)).filter(file=>file.endsWith(".json")).sort((a,b)=>parseInt(a)-parseInt(b));
      if(!list.length)return;
      let latest:Revision|undefined,recovery:string|undefined;
      for(const [i,file] of list.entries()){
        if(file!==(i+1)+".json")throw Error("缺失或未知修订 "+file);
        const full=path+"/"+file;
        try{
          let key:string;
          if(i+1===list.length){
            const result=await revision(f,id,i+1);
            latest=result.value;
            recovery=result.recovery;
            if(recovery)issues.push(recovery);
            key=latest.roundId+":"+latest.seq;
          }else{
            const summary=await historical(f,id,i+1,full,cached);
            scan.set(full,summary);
            if(summary.recovery)issues.push(summary.recovery);
            key=summary.key;
          }
          if(seen.has(key))duplicate.add(key);
          seen.add(key);
        }catch(e){issues.push(full+" · "+String(e));}
      }
      if(!latest)return;
      const v=latest,r=rounds.get(v.roundId),c=v.content,a=v.source;
      const unavailable=!r?"缺失轮次":v.visibility==="local"?"仅本机":r.status!=="finished"?"阅读未结束":undefined;
      const item:Item={id,record:v,topic:r?.title,roundId:v.roundId,seq:0,revision:v.rev,createdAt:v.createdAt,updatedAt:v.savedAt,
        kind:c.status==="question"?"question":c.important?"important":"note",text:c.note||c.title||c.detail||"位置书签",
        file:v.localHint.file,start:a?.ranges[0].start??v.localHint.start,end:a?.ranges.at(-1)?.end??v.localHint.end,
        url:a?.url,reason:v.localHint.reason,withdrawn:v.action==="withdraw",unavailable,
        needsReview:recovery?true:undefined,recovery};
      // Keep host callbacks out of structured clones and preview signatures.
      Object.defineProperty(item,"readHistory",{value:()=>readHistory(f,id,v.rev,rounds)});
      items.push(item);
    }catch(e){issues.push(path+" · "+String(e));}
  }));
  previousScan=scan;
  items.sort((a,b)=>a.createdAt-b.createdAt||a.id.localeCompare(b.id));
  const archived=new Set(Object.keys(receipts)),mapped:Record<string,Written>={};
  for(const [i,item] of items.entries()){
    item.seq=i+1;
    if(duplicate.has(item.roundId+":"+item.record!.seq))item.unavailable="轮内序号冲突";
    if(receipts[item.id]?.revision>item.revision)item.unavailable="回执指向缺失修订，请恢复备份";
    const receipt=receipts[item.id],v=item.record!,t=v.targetRef;
    if(v.base?.receipt&&!receipt)item.unavailable="归档基线回执缺失，请恢复备份。";
    if(receipt&&receipt.revision<item.revision&&(!t||v.base?.receipt!==receipt.writeId||
      t.blockId!==receipt.blockId||t.path!==receipt.path||t.line!==receipt.line))
      item.unavailable="已有归档回执，请从最新归档结果继续修改。";
    else if(receipt&&receipt.revision<=item.revision&&!receipt.line)mapped[item.id]=receipt;
    if(receipts[item.id]?.revision!==item.revision)delete receipts[item.id];
  }
  const file=progressPath(f,queue);
  const saved=await optional(readJson<Progress & {format:number;vaultId:string}>(file));
  if(saved&&(saved.format!==2||saved.vaultId!==f.id||!saved.edits||!Array.isArray(saved.selected)||!Array.isArray(saved.merges)))
    throw Error("请核对审核稿 "+file);
  const p={format:2,vaultId:f.id,selected:[] as string[],merges:[] as string[][],edits:{} as Record<string,Edit>,...saved};
  const validIds=new Set<string>();
  const revisions=new Map(items.map(item=>[item.id,item.revision]));
  const merged=new Set<string>(),split=new Map<string,Edit>();
  p.merges=p.merges.filter(ids=>{
    if(!Array.isArray(ids)||ids.length<2||ids.some(id=>!valid(id)||merged.has(id)))throw Error("无效合并组 "+file);
    ids.forEach(id=>merged.add(id));
    if(ids.every(id=>revisions.has(id)&&p.edits[id]?.revision===revisions.get(id)))return true;
    const head=p.edits[ids[0]];
    // A changed contributor invalidates the group, but the separately
    // edited merged text must still be visible for comparison.
    if(head&&!archived.has(ids[0])&&(head.node||head.text))split.set(ids[0],structuredClone(head));
    if(head?.prior)p.edits[ids[0]]=head.prior;
    else delete p.edits[ids[0]];
    p.selected=p.selected.filter(id=>!ids.includes(id));
    return false;
  });
  for(const item of items){
    const old=p.edits[item.id];
    if(old?.revision===item.revision){
      validIds.add(item.id);
    }else{
      if(old?.revision&&old.revision>item.revision){
        item.unavailable="审核稿指向较新修订，请恢复原稿备份。";
        continue;
      }
      const current=item.record!,next=initial(current,mapped);
      p.edits[item.id]=next;
      if(!old?.revision||!positive(old.revision))continue;
      const v=(await revision(f,item.id,old.revision).catch(()=>undefined))?.value;
      if(!v){
        next.prior=old;next.recheck="旧审核稿对应的原稿损坏，请核对归属和内容。";
        continue;
      }
      rebase(next,old,v,current);
    }
    const edit=p.edits[item.id],parent=edit.node?.parentRecord;
    if(parent&&mapped[parent]&&!mapped[parent].line){
      if(edit.path&&edit.path!==mapped[parent].path){
        edit.prior=structuredClone(edit);
        edit.recheck="父级归档到另一篇笔记，请核对新归属。";
      }
      edit.path=mapped[parent].path;edit.target=mapped[parent].blockId;
      delete edit.node!.parentRecord;
    }
  }
  for(const [id,combined] of split){
    const current=p.edits[id]??={};
    current.prior=combined;
    current.recheck="合并来源已变化，已拆回各原稿。请核对原合并内容和归属。";
  }
  p.selected=p.selected.filter(id=>{
    // A selected child's dependencies must still refer to the reviewed
    // versions. Archived parents were resolved to real blocks above.
    const seen=new Set<string>();
    for(let key:string|undefined=id;key;key=p.edits[key]?.node?.parentRecord){
      if(seen.has(key)||!validIds.has(key)||receipts[key]||p.edits[key]?.recheck)return false;
      seen.add(key);
    }
    return true;
  });
  p.merges=p.merges.filter(ids=>ids.every(id=>validIds.has(id)));
  const selected=new Set(p.selected);
  for(const group of p.merges)if(!group.every(id=>selected.has(id)))for(const id of group)selected.delete(id);
  p.selected=[...selected];
  return {round:{format:2,id:queue,title:"全部阅读笔记",status:"finished",createdAt:0,updatedAt:0},
    rounds:[...rounds.values()],items,issues,receipts,progress:p,blocked:[]};
}
export async function storeProgress(f:ReadingFiles,data:RoundData,p:Progress){
  if(data.round.id===queue)await directory(root(f)+"/review");
  await atomic(progressPath(f,data.round.id),p);
}
