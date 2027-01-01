import {joinDraft,partitionDraft,scopeOf,type ReviewScope} from "./reading-scope";
import type {DraftResult,SavedDraft} from "./node-draft";
import type {App} from "obsidian";
import type {ArchiveService} from "./archive-service";
import {ReadingArchive} from "./reading-archive";
import {optional,readJson,ReadingFiles} from "./reading-files";
import {queue,loadQueue,finishRound,names,progressPath,root,storeProgress} from "./reading-v2";
import {ReadingLedger} from "./reading-ledger";
import {importLegacy,scanLegacy} from "./reading-legacy";
import {contains,fileRange,sameFile,segmentedRange} from "./ranges";
import {parseRef,type SourceStore} from "./source";
import type {Item,Patch,Proposal,RoundData,Suggestion} from "./reading-types";

function proposal(data:RoundData,ids:string[]):Proposal{
  const {items,progress:{edits}}=data;
  const rows=items.filter(a=>ids.includes(a.id));
  if(!rows.length||rows.length!==ids.length||rows[0].id!==ids[0])throw Error("合并组已变化。");
  const refs=rows.map(item=>{
    const ref=parseRef(edits[item.id]?.url||item.url||"");
    if(!ref)throw Error("待定位，请人工核对固定提交和行号。");
    if(item.record?.targetRef&&ref.url!==item.record.targetRef.source.url)throw Error("正式修改不可更换位置。");
    return ref;
  });
  if(refs.some(r=>!sameFile(r,refs[0])))throw Error("只能合并同一版本、同一文件的批注。");
  const spans=rows[0].record?.targetRef?.source.ranges;
  const movedGroup=ids.length>1&&edits[ids[0]]?.touched?.includes("url");
  const ref=movedGroup?refs[0]:spans&&spans.length>1?segmentedRange(refs[0],spans):fileRange(refs[0],Math.min(...refs.map(r=>r.start)),Math.max(...refs.map(r=>r.end)));
  const {text,mode,path,target,node}=edits[ids[0]]??{};
  const formal=rows[0].record?.targetRef;
  if(formal&&(ids.length!==1||mode!=="update"||path!==formal.path||target!==formal.blockId||node?.line!==formal.line))
    throw Error("正式修改的目标已变化，请核对原稿。");
  if(node&&!node.relocated&&rows.some(item=>{
    const origin=parseRef(item.url??"");
    return origin&&!item.record?.targetRef&&!contains(ref,origin);
  }))throw Error("选区已变化，请确认改挂。");
  return {ids,ref,node,text:text??rows.map(a=>a.text).join("；"),mode,path,target};
}
const signature=(d:RoundData)=>JSON.stringify([d.round,d.items,d.progress,d.receipts,d.blocked]);
function available(d:RoundData,item:Item){
  return !item.unavailable&&!item.withdrawn&&!d.receipts[item.id]&&!d.blocked.includes(item.id);
}
function finished(data:RoundData){
  if(data.round.status!=="finished")throw Error("阅读未结束，仅供查看。");
}
function recordText(data:RoundData,links:Map<string,{path:string;blockId:string}>){
  const lines=["# "+data.round.title,""];
  for(const a of data.items){
    if(a.withdrawn||a.unavailable)continue;
    const ref=parseRef(data.progress.edits[a.id]?.url||a.url||"");
    const location=ref?"[源码 L"+ref.start+(ref.end===ref.start?"":"–"+ref.end)+"]("+ref.url+")":"（待定位）";
    const r=data.receipts[a.id]??links.get(a.id);
    const link=r?" [["+r.path.replace(/\.md$/,"")+"#^"+r.blockId+"]]":"";
    lines.push(a.seq+". "+({question:"疑问 · ",important:"重点 · ",note:""})[a.kind]+a.text+" "+location+link);
  }
  return lines.join("\n")+"\n";
}

export class ReadingSession {
  private archive:ReadingArchive;
  private previews?:{data:RoundData;key:string;patches:Patch[];writer:ReadingArchive;remaining?:Map<string,SavedDraft|undefined>};
  private report?:{data:RoundData;key:string;path:string;text:string};
  private generation=0;
  private closed=false;
  private links=new Map<string,{path:string;blockId:string}>();
  private versions=new WeakMap<RoundData,string>();
  constructor(readonly app:App,readonly store:SourceStore,private service:ArchiveService,
    private files:ReadingFiles,private changed:()=>void){
    this.archive=new ReadingArchive(service);
  }
  get directory(){return this.files.root;}
  private invalidate(){this.previews=undefined;this.report=undefined;return ++this.generation;}
  close(){this.closed=true;this.invalidate();}
  legacy(){return scanLegacy(this.files);}
  importLegacy(keys:string[]){return importLegacy(this.files,keys);}
  finishV2(id:string){return finishRound(this.files,id);}
  private read(id:string){return id===queue?loadQueue(this.files):this.files.load(id);}
  finish(id:string){return this.files.finish(id);}
  remove(id:string){return this.files.locked(()=>this.files.remove(id));}
  exportRound(id:string){return this.files.exportRound(id);}
  readonly errors:string[]=[];
  async hasQueue(){return (await names(root(this.files)+"/records")).length>0;}
  async list(){
    this.invalidate();
    const rounds:RoundData[]=[];
    this.errors.length=0;
    if((await names(root(this.files)+"/rounds")).length){
      try{rounds.push(await loadQueue(this.files));}catch(e){this.errors.push(root(this.files)+" · "+String(e));}
    }
    for(const id of await this.files.ids()){
      try{rounds.push(await this.files.load(id));}
      catch(e){this.errors.push(this.files.path(id)+" · "+String(e));}
    }
    return rounds.sort((a,b)=>b.round.updatedAt-a.round.updatedAt);
  }
  async load(id:string){
    this.invalidate();
    this.links.clear();
    this.archive=new ReadingArchive(this.service);
    return this.files.locked(async()=>{
      const data=await this.read(id);
      if(data.round.status==="finished"){
        await (await ReadingLedger.open(this.app,this.files,data)).reconcile();
        const allowed=new Set(data.items.filter(a=>available(data,a)).map(a=>a.id));
        const selected=data.progress.selected.filter(id=>allowed.has(id));
        if(selected.length!==data.progress.selected.length){
          data.progress.selected=selected;
          await storeProgress(this.files,data,data.progress);
        }
      }
      this.versions.set(data,JSON.stringify(id===queue?await optional(readJson(progressPath(this.files,id)))??null:data.progress));
      return data;
    });
  }
  async save(data:RoundData){
    finished(data);
    this.invalidate();
    const serialized=JSON.stringify(data.progress);
    await this.files.locked(async()=>{
      const id=data.round.id;
      const prior=await optional(readJson(progressPath(this.files,id)))??(id===queue?null:{selected:[],edits:{},merges:[]});
      if(this.versions.get(data)!==JSON.stringify(prior)||id!==queue&&(await this.files.round(id)).status!=="finished")
        throw Error("请重新打开轮次。");
      await storeProgress(this.files,data,JSON.parse(serialized));
      this.versions.set(data,serialized);
    });
  }
  async resolve(data:RoundData,id:string){
    finished(data);this.invalidate();
    await this.files.locked(async()=>{
      const prior=await optional(readJson(progressPath(this.files,data.round.id)))??(data.round.id===queue?null:{selected:[],edits:{},merges:[]});
      if(this.versions.get(data)!==JSON.stringify(prior))throw Error("审核进度已变化，请重新核对。");
      const ledger=await ReadingLedger.open(this.app,this.files,data);
      data.progress.selected=data.progress.selected.filter(i=>!data.blocked.includes(i));
      await storeProgress(this.files,data,data.progress);
      await ledger.release(id);
    });
  }
  inspect(ref:import("./source").Ref,edit:import("./reading-types").Edit,ids:string[],text:string){
    return this.archive.suggest({...edit,ref,ids,text});
  }
  async suggest(data:RoundData,ids:string[]):Promise<Suggestion>{
    const archive=this.archive,s=await archive.suggest(proposal(data,ids));
    if(this.archive===archive)for(const id of ids){
      this.links.delete(id);
      if(s.path&&s.paths.length===1&&s.target&&!s.target.startsWith("@")&&s.targets.some(t=>t.id===s.target))
        this.links.set(id,{path:s.path,blockId:s.target});
    }
    return s;
  }
  async preview(data:RoundData,request?:ReviewScope|readonly string[]){
    const scope=scopeOf(data,request),requested=new Set(scope.ids);
    finished(data);
    const generation=this.invalidate(),key=signature(data);
    const patches:Patch[]=[],errors:string[]=[],groups=new Map<string,Proposal[]>();
    const {merges,edits}=data.progress,seen=new Set<string>();
    const items=new Map(data.items.map(a=>[a.id,a])),visiting=new Set<string>(),ordered=new Set<Item>();
    if(scope.kind==="single"&&requested.size!==1&&!merges.some(group=>
      group.length===requested.size&&group.every(id=>requested.has(id))))
      throw Error("单条预览仅适用于一条原稿或一个明确的合并组。");
    const isolate=scope.kind!=="single"&&data.round.format===2&&requested.size>1;
    const skip=(id:string,reason:string)=>errors.push("#"+(items.get(id)?.seq??id)+" · "+reason);
    const visit=(id:string)=>{
      const a=items.get(id);
      const prior=edits[id]?.prior;
      if(merges.some(group=>group[0]===id)&&(prior?.recheck||prior?.incoming||prior?.adopted===false))
        throw Error("请先拆开合并，核对原稿。");
      if(edits[id]?.recheck)throw Error(edits[id].recheck);
      if(edits[id]?.adopted===false)throw Error("请在单条审核中确认归档方式。");
      if(edits[id]?.incoming)throw Error("请先核对新修订与审核稿的分歧。");
      if(!a||!available(data,a)||edits[id]?.state)throw Error("依赖的父节点不可用，请恢复父级或更改归属。");
      if(ordered.has(a))return;
      if(visiting.has(id))throw Error("局部父子关系形成循环。");
      if(a.needsReview&&!edits[id]?.reviewed)throw Error("请先核对旧稿。");
      visiting.add(id);
      const parent=edits[id]?.node?.parentRecord;
      if(parent){
        if(edits[parent]?.mode!=="block"||merges.some(m=>m.includes(parent)))throw Error("父级尚未建为独立节点。");
        visit(parent);
      }
      visiting.delete(id);ordered.add(a);
    };
    if(scope.ids.some(id=>!items.has(id)))throw Error("来源已变化，请重新选择。");
    for(const item of data.items)if(requested.has(item.id)){
      try{visit(item.id);}
      catch(e){
        if(!isolate)throw e;
        visiting.clear();skip(item.id,String(e));
      }
    }
    const selected=[...ordered].map(a=>a.id);
    const writer=new ReadingArchive(this.service);
    for(const item of ordered){
      if(seen.has(item.id))continue;
      const ids=merges.find(set=>set.includes(item.id))??[item.id];
      const invalid=ids.some(id=>{
        const a=items.get(id);
        return !a||!ordered.has(a)||seen.has(id)||!available(data,a)||edits[ids[0]]?.state||
          a.needsReview&&!edits[id]?.reviewed;
      });
      for(const id of ids)seen.add(id);
      if(invalid){
        const message="请核对选中项、旧稿状态和合并组。";
        if(!isolate)throw Error(message);
        skip(item.id,message);continue;
      }
      let p:Proposal;
      try{p=proposal(data,ids);}
      catch(e){if(!isolate)throw e;skip(item.id,String(e));continue;}
      const parent=p.node?.parentRecord;
      if(parent){
        const dependency=[...groups.values()].flat().find(d=>d.ids.includes(parent));
        if(!dependency||p.path&&p.path!==dependency.path){errors.push("#"+item.seq+" · 父级未选中或笔记不符");continue;}
        p.path=dependency.path;
      }
      const s=await writer.suggest(p);
      if(!s.path||!s.target||p.path&&p.path!==s.path||s.paths.length>1&&!p.path){
        errors.push("#"+item.seq+" · "+(s.reason||"请选择归档目标"));continue;
      }
      const group=groups.get(s.path)??[];
      group.push({...p,path:s.path,target:s.target,mode:s.mode});
      groups.set(s.path,group);
    }
    for(const [path,group] of groups){
      try{patches.push(await writer.preview(group,data.round.format===2?{requested,skip}:undefined));}
      catch(e){errors.push(path+" · "+String(e));}
    }
    if(this.closed||generation!==this.generation||key!==signature(data))throw Error("选择已变化，请重新预览。");
    this.previews={data,key,patches:[...patches],writer};
    const included=new Set(patches.flatMap(p=>Object.keys(p.blocks)));
    return {patches,errors,scope,dependencies:selected.filter(id=>included.has(id)&&!requested.has(id))};
  }
  async workbench(data:RoundData,request?:ReviewScope|readonly string[]){
    const {errors,scope,dependencies}=await this.preview(data,request),initial=this.previews;
    if(!initial)throw Error("选择已变化，请重新审核。");
    this.invalidate();
    const sourceKey=()=>JSON.stringify([data.round,data.items,{...data.progress,drafts:undefined},data.receipts,data.blocked]);
    const key=sourceKey();
    const cache:Record<string,SavedDraft>={},retained=new Map<string,SavedDraft|undefined>();
    let synced=false;
    const split=(p:Patch)=>partitionDraft(data.progress.drafts?.[p.path],new Set(Object.keys(p.blocks)),data,scope.kind==="selected");
    for(const patch of initial.patches){
      const {active,retained:rest}=split(patch);
      if(active)cache[patch.path]=active;
      retained.set(patch.path,rest);
    }
    return {errors,scope,dependencies,cache,retained:[...retained].filter(([,d])=>d?.ops.length).map(([path])=>path),
      sync:()=>{
        synced=true;
        const drafts=data.progress.drafts??={};
        for(const [path,rest] of retained){
          const saved=joinDraft(cache[path],rest);
          if(saved)drafts[path]=saved;else delete drafts[path];
        }
      },
      seeds:initial.patches.map(p=>initial.writer.seed(p)),
      prepare:(shown:DraftResult[])=>{
        this.invalidate();
        if(this.closed||key!==sourceKey())throw Error("原稿或选择已变化，请重新整理。");
        if(!shown.length||new Set(shown.map(r=>r.path)).size!==shown.length)throw Error("请检查目标笔记是否重复。");
        const remaining=new Map<string,SavedDraft|undefined>();
        const patches=shown.map(r=>{
          const base=initial.patches.find(p=>p.path===r.path);
          if(!base)throw Error("请重新核对目标笔记。");
          // Partition once on entry. Newly edited automatic ancestors do
          // not have a recipient ID and belong to this explicit preview.
          const {active,retained:rest}=synced?{active:cache[r.path],retained:retained.get(r.path)}:split(base);
          const {patch,leftover}=initial.writer.reviewed(base,active,r);
          const required=new Set(scope.ids.filter(id=>patch.blocks[id]));
          for(const id of required){
            const parent=data.progress.edits[id]?.node?.parentRecord;
            if(parent)required.add(parent);
          }
          if(Object.keys(patch.blocks).some(id=>!required.has(id)))
            throw Error("自动加入的父级已没有待写入的子项，请取消父级或单独预览。");
          remaining.set(r.path,joinDraft(leftover,rest));
          return patch;
        });
        this.previews={data,key:signature(data),patches,writer:initial.writer,remaining};
      }};
  }
  async confirm(data:RoundData){
    const preview=this.previews;
    this.invalidate();
    if(!preview||preview.data!==data||preview.key!==signature(data)||!preview.patches.length)
      throw Error("请重新预览差异。");
    return this.files.locked(async()=>{
      const fresh=await this.read(data.round.id);
      await (await ReadingLedger.open(this.app,this.files,fresh)).reconcile();
      // A manual-only patch has no receipt IDs. The original review must
      // still be current, even when every source was toggled off.
      const changed=signature(fresh)!==preview.key;
      const staleSource=(id:string)=>{
        const prior=data.items.find(a=>a.id===id),now=fresh.items.find(a=>a.id===id);
        return !now||!prior||!available(fresh,now)||prior.revision!==now.revision||
          fresh.progress.selected.includes(id)!==data.progress.selected.includes(id)||
          JSON.stringify([prior.record,data.progress.edits[id],data.progress.merges.find(g=>g.includes(id))])!==
          JSON.stringify([now.record,fresh.progress.edits[id],fresh.progress.merges.find(g=>g.includes(id))]);
      };
      const stale=(patch:Patch)=>{
        const ids=Object.keys(patch.blocks);
        return ids.length?ids.some(staleSource):changed;
      };
      if(changed&&(data.round.id!==queue||preview.patches.every(stale)||
        JSON.stringify(fresh.progress.drafts)!==JSON.stringify(data.progress.drafts)))
        throw Error("原稿、进度或回执已变化，请重新打开。");
      const results:string[]=[],ledger=await ReadingLedger.open(this.app,this.files,fresh);
      const written:string[]=[];
      for(const patch of preview.patches){
        if(this.closed||signature(data)!==preview.key)break;
        try{
          if(stale(patch))throw Error("原稿已更新，请重新审核。");
          let intent;
          await preview.writer.write(patch,async()=>{
            if(this.closed||signature(data)!==preview.key)throw Error("确认已失效。");
            if(Object.keys(patch.blocks).length)intent=await ledger.begin(patch);
          });
          if(intent)await ledger.complete(intent);
          written.push(patch.path);
          this.changed();results.push("已写入 "+patch.path);
        }catch(e){results.push(patch.path+" · "+String(e));}
      }
      if(written.length&&signature(data)===preview.key){
        fresh.progress.selected=fresh.progress.selected.filter(id=>!fresh.receipts[id]);
        for(const path of written)if(preview.remaining){
          const rest=preview.remaining.get(path);
          for(const drafts of [data.progress.drafts,fresh.progress.drafts])if(drafts){
            if(rest)drafts[path]=rest;else delete drafts[path];
          }
        }
        await storeProgress(this.files,fresh,fresh.progress);
        data.progress.selected=fresh.progress.selected;
        // A concurrent edit to an independent source must not be overwritten
        // on the next autosave from this older view.
        if(JSON.stringify(data.progress)===JSON.stringify(fresh.progress))
          this.versions.set(data,JSON.stringify(fresh.progress));
      }
      return results;
    });
  }
  record(data:RoundData){
    finished(data);this.invalidate();
    const title=data.round.title.replace(/[^\p{L}\p{N}_ -]/gu," ").trim().slice(0,48);
    const path="阅读记录 "+title+" "+data.round.id.slice(0,8)+".md",text=recordText(data,this.links);
    this.report={data,key:signature(data),path,text};
    return {path,text};
  }
  async createRecord(data:RoundData){
    const report=this.report;
    this.invalidate();
    if(this.closed||!report||report.data!==data||report.key!==signature(data))throw Error("请重新预览阅读记录。");
    if(this.app.vault.getAbstractFileByPath(report.path))throw Error("阅读记录已存在。");
    await this.app.vault.create(report.path,report.text);
  }
}
