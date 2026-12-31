import type {DraftResult} from "./node-draft";
import type {App} from "obsidian";
import type {ArchiveService} from "./archive-service";
import {ReadingArchive} from "./reading-archive";
import {atomic,optional,readJson,ReadingFiles} from "./reading-files";
import {ReadingLedger} from "./reading-ledger";
import {importLegacy,scanLegacy} from "./reading-legacy";
import {fileRange,sameFile} from "./ranges";
import {parseRef,type SourceStore} from "./source";
import type {Item,Patch,Preview,Proposal,RoundData,Suggestion} from "./reading-types";

function proposal(data:RoundData,ids:string[]):Proposal{
  const {items,progress:{edits}}=data;
  const rows=items.filter(a=>ids.includes(a.id));
  if(!rows.length||rows.length!==ids.length||rows[0].id!==ids[0])throw Error("合并组已变化。");
  const refs=rows.map(item=>{
    const ref=parseRef(edits[item.id]?.url||item.url||"");
    if(!ref)throw Error("待定位，请人工核对固定提交和行号。");
    return ref;
  });
  if(refs.some(r=>!sameFile(r,refs[0])))throw Error("只能合并同一版本、同一文件的批注。");
  const ref=fileRange(refs[0],Math.min(...refs.map(r=>r.start)),Math.max(...refs.map(r=>r.end)));
  const {text,mode,path,target}=edits[ids[0]]??{};
  return {ids,ref,text:text??rows.map(a=>a.text).join("；"),mode,path,target};
}
const signature=(d:RoundData)=>JSON.stringify([d.round,d.items,d.progress,d.receipts,d.blocked]);
function available(d:RoundData,item:Item){
  return !item.withdrawn&&!d.receipts[item.id]&&!d.blocked.includes(item.id);
}
function finished(data:RoundData){
  if(data.round.status!=="finished")throw Error("阅读未结束，仅供查看。");
}
function recordText(data:RoundData,links:Map<string,{path:string;blockId:string}>){
  const lines=["# "+data.round.title,""];
  for(const a of data.items){
    if(a.withdrawn)continue;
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
  private previews?:{data:RoundData;key:string;patches:Patch[];writer:ReadingArchive};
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
  finish(id:string){return this.files.finish(id);}
  remove(id:string){return this.files.locked(()=>this.files.remove(id));}
  exportRound(id:string){return this.files.exportRound(id);}
  readonly errors:string[]=[];
  async list(){
    this.invalidate();
    const rounds:RoundData[]=[];
    this.errors.length=0;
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
      const data=await this.files.load(id);
      if(data.round.status==="finished"){
        await (await ReadingLedger.open(this.app,this.files,data)).reconcile();
        const allowed=new Set(data.items.filter(a=>available(data,a)).map(a=>a.id));
        const selected=data.progress.selected.filter(id=>allowed.has(id));
        if(selected.length!==data.progress.selected.length){
          data.progress.selected=selected;
          await atomic(this.files.path(id)+"/progress.json",data.progress);
        }
      }
      this.versions.set(data,JSON.stringify(data.progress));
      return data;
    });
  }
  async save(data:RoundData){
    finished(data);
    this.invalidate();
    const serialized=JSON.stringify(data.progress);
    await this.files.locked(async()=>{
      const dir=this.files.path(data.round.id);
      const prior=await optional(readJson(dir+"/progress.json"))??{selected:[],edits:{},merges:[]};
      if(this.versions.get(data)!==JSON.stringify(prior)||(await this.files.round(data.round.id)).status!=="finished")
        throw Error("请重新打开轮次。");
      await atomic(dir+"/progress.json",JSON.parse(serialized));
      this.versions.set(data,serialized);
    });
  }
  async resolve(data:RoundData,id:string){
    finished(data);this.invalidate();
    await this.files.locked(async()=>{
      const ledger=await ReadingLedger.open(this.app,this.files,data);
      data.progress.selected=data.progress.selected.filter(i=>!data.blocked.includes(i));
      await atomic(this.files.path(data.round.id)+"/progress.json",data.progress);
      await ledger.release(id);
    });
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
  async preview(data:RoundData):Promise<Preview>{
    finished(data);
    const generation=this.invalidate(),key=signature(data);
    const patches:Patch[]=[],errors:string[]=[],groups=new Map<string,Proposal[]>();
    const {selected,merges,edits}=data.progress,seen=new Set<string>();
    const writer=new ReadingArchive(this.service);
    for(const item of data.items){
      if(!selected.includes(item.id)||seen.has(item.id))continue;
      const ids=merges.find(set=>set.includes(item.id))??[item.id];
      for(const id of ids){
        const a=data.items.find(x=>x.id===id);
        if(!a||!selected.includes(id)||seen.has(id)||!available(data,a)||edits[ids[0]]?.state||
          a.needsReview&&!edits[id]?.reviewed)throw Error("请核对选中项、旧稿状态和合并组。");
        seen.add(id);
      }
      const p=proposal(data,ids);
      const s=await writer.suggest(p);
      if(!s.path||!s.target||p.path&&p.path!==s.path||s.paths.length>1&&!p.path){
        errors.push("#"+item.seq+" · "+(s.reason||"请选择归档目标"));continue;
      }
      const group=groups.get(s.path)??[];
      group.push({...p,path:s.path,target:s.target,mode:s.mode});
      groups.set(s.path,group);
    }
    for(const [path,group] of groups){
      try{patches.push(await writer.preview(group));}
      catch(e){errors.push(path+" · "+String(e));}
    }
    if(this.closed||generation!==this.generation||key!==signature(data))throw Error("选择已变化，请重新预览。");
    this.previews={data,key,patches:[...patches],writer};
    return {patches,errors};
  }
  async workbench(data:RoundData){
    const {errors}=await this.preview(data),initial=this.previews;
    if(!initial)throw Error("选择已变化，请重新审核。");
    this.invalidate();
    const sourceKey=()=>JSON.stringify([data.round,data.items,{...data.progress,drafts:undefined},data.receipts,data.blocked]);
    const key=sourceKey();
    return {errors,seeds:initial.patches.map(p=>initial.writer.seed(p)),
      prepare:(shown:DraftResult[])=>{
        this.invalidate();
        if(this.closed||key!==sourceKey())throw Error("原稿或选择已变化，请重新整理。");
        if(!shown.length||new Set(shown.map(r=>r.path)).size!==shown.length)throw Error("请检查目标笔记是否重复。");
        const patches=shown.map(r=>{
          const base=initial.patches.find(p=>p.path===r.path);
          if(!base)throw Error("请重新核对目标笔记。");
          return initial.writer.reviewed(base,data.progress.drafts?.[r.path],r);
        });
        this.previews={data,key:signature(data),patches,writer:initial.writer};
      }};
  }
  async confirm(data:RoundData){
    const preview=this.previews;
    this.invalidate();
    if(!preview||preview.data!==data||preview.key!==signature(data)||!preview.patches.length)
      throw Error("请重新预览差异。");
    return this.files.locked(async()=>{
      const fresh=await this.files.load(data.round.id);
      await (await ReadingLedger.open(this.app,this.files,fresh)).reconcile();
      if(signature(fresh)!==preview.key)throw Error("原稿、进度或回执已变化，请重新打开。");
      const results:string[]=[],ledger=await ReadingLedger.open(this.app,this.files,fresh);
      const written:string[]=[];
      for(const patch of preview.patches){
        if(this.closed||signature(data)!==preview.key)break;
        try{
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
      if(written.length&&data.progress.drafts&&signature(data)===preview.key){
        for(const path of written)delete data.progress.drafts[path];
        await atomic(this.files.path(data.round.id)+"/progress.json",data.progress);
        this.versions.set(data,JSON.stringify(data.progress));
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
