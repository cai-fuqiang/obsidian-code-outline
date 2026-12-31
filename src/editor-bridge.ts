import {decodeCandidates,editorPermalink,fingerprint,type Receipt} from "./editor-candidates";
import {rustRules,type LocalGit} from "./local-git";
import {accessDetail} from "./field-access";
import {withReuse} from "./reuse";
import {App,Notice} from "obsidian";
import {readState,writeState} from "./local-state";
import {noteScope} from "./reading-state";
import {parseRef,type Ref} from "./source";
import {canImportDraft,type ArchiveService} from "./archive-service";
import {matchDeclaration} from "./archive";
import type {VaultIndex,IndexSnapshot} from "./vault-index";

// Desktop only. Keep the opt-in cache and incoming drafts out of the synced vault.
type Files={
  stat(path:string):Promise<{size:number}>;
  mkdir(path:string,options:{recursive:true;mode:number}):Promise<unknown>;
  writeFile(path:string,text:string,options:{mode:number}):Promise<void>;
  readFile(path:string,encoding:"utf8"):Promise<string>;
  readdir(path:string):Promise<string[]>;
  rename(from:string,to:string):Promise<void>;
  unlink(path:string):Promise<void>;
};
declare function require(name:"fs"): {promises:Files;
  writeFileSync(path:string,data:string,options:{mode:number;flag:string}):void;
  renameSync(from:string,to:string):void;unlinkSync(path:string):void;
};
declare function require(name:"os"): {homedir():string};
function missing(error:unknown){
  return !!error&&typeof error==="object"&&"code" in error&&error.code==="ENOENT";
}
export function editorSnapshot(snapshot:IndexSnapshot) {
  const files=Object.create(null) as Record<string,unknown[]>;
  for(const {path,entry:e} of withReuse(snapshot).nodes){
    const key=e.ref.repo.toLowerCase()+"/"+editorPermalink(e.ref).split("/blob/"+e.ref.sha+"/")[1].split("#")[0];
    (files[key]??=[]).push({path,id:e.id,sha:e.ref.sha,start:e.ref.start,end:e.ref.end,
      title:e.title,note:e.note,detail:accessDetail(e.detail),lines:Object.fromEntries(e.lineNotes),
      kind:e.kind||"",status:e.status||""});
  }
  return {format:1,updated:Date.now(),failed:snapshot.failed.length,files};
}

export type Draft={ref:Ref;note:string};
export function decodeDraft(raw:string):Draft {
  const data=JSON.parse(raw) as {url?:unknown;note?:unknown}|null;
  const ref=typeof data?.url==="string"&&parseRef(data.url);
  const note=typeof data?.note==="string"&&data.note.trim();
  if(!ref||!note||note.length>4096||/[\r\n\0]|<!--\s*co-/.test(note))throw Error("无效的 Vim 草稿");
  return {ref,note};
}

export async function importDraft(service:ArchiveService,{ref,note}:Draft,active:()=>boolean) {
  const plan=await service.prepare(ref);
  const {exact,parents,group,declarations}=plan.analysis;
  if(!canImportDraft(plan))
    throw Error("归属不明确，请在 Obsidian 确认");
  if(!active())throw Error("已停止联动");
  // Recover an interrupted delivery without appending the same note twice.
  const prior=declarations.length?matchDeclaration(plan.analysis,declarations[0]).existing:exact[0];
  if(prior&&(prior.note===note||prior.detail.split("\n").includes(note)))return;
  await service.save(plan,{ref,title:"",note,detail:"",lineNotes:new Map(),parentId:""},
    {duplicate:exact[0]?.id,parent:parents[0]?.id,group});
}

export class EditorBridge {
  private folder="";
  private timer?:number;
  private dirty=false;
  private busy=false;
  private key:string;
  private disabled=false;
  private lastFolder="";
  constructor(app:App,private index:VaultIndex,private service:ArchiveService,
    private review:(draft:Draft,done:()=>void)=>void){
    this.key="vim:"+noteScope(app,"bridge");
  }
  private get fs(){return require("fs").promises;}
  private async start(id:string) {
    if(!/^[a-f0-9]{32}$/.test(id))throw Error("无效的索引目录");
    const dir=require("os").homedir()+"/.cache/code-outline/"+id;
    await this.fs.mkdir(dir,{recursive:true,mode:0o700});
    if(this.disabled)return;
    this.folder=dir;this.lastFolder=dir;
    this.publishAnalysis();
    this.dirty=true;
    if(this.timer===undefined)this.timer=window.setInterval(()=>void this.tick(),1800);
    await this.tick();
  }
  restore(){
    try{
      const id=readState(window.localStorage,this.key);
      if(id)void this.start(id).catch(e=>new Notice(String(e)));
    }catch{/* local storage disabled */}
  }
  async enable(){
    const id=readState(window.localStorage,this.key)||readState(window.localStorage,this.key+"-previous")||Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,"0")).join("");
    this.disabled=false;
    writeState(window.localStorage,this.key,id);
    await this.start(id);
    try{await navigator.clipboard.writeText(this.folder);new Notice("已启用本机 Vim 联动，目录已复制。");}
    catch{new Notice("Vim 联动目录："+this.folder,15000);}
  }
  local?:LocalGit;
  // A small per-vault snapshot, independent of the note index. Never put Git
  // remote URLs (which may contain credentials) or user notes in this file.
  publishAnalysis(){
    if(!this.folder||!this.local)return;
    const fs=require("fs"),file=this.folder+"/rust-upstream.json",generation=crypto.randomUUID();
    const tmp=file+"."+generation;
    const remove=(path:string)=>{try{fs.unlinkSync(path);}catch(e){if(!missing(e))throw e;}};
    try{
      const rules=rustRules(this.local.config().repos);
      if(!rules.length){remove(file);return;}
      fs.writeFileSync(tmp,JSON.stringify({format:1,generation,rules}),{mode:0o600,flag:"wx"});
      fs.renameSync(tmp,file);
    }catch(e){
      remove(file);remove(tmp);
      new Notice("无法同步 Neovim 固定分析版本。"+String(e));
    }
  }
  changed(){this.dirty=true;}
  stop(){
    this.disabled=true;
    if(this.timer!==undefined)window.clearInterval(this.timer);
    this.timer=undefined;this.folder="";
  }
  async disable(){
    const dir=this.folder||this.lastFolder;
    this.stop();
    const id=readState(window.localStorage,this.key);
    if(id)writeState(window.localStorage,this.key+"-previous",id);
    writeState(window.localStorage,this.key,"");
    if(dir)for(const name of ["rust-upstream.json","index.json"])await this.fs.unlink(dir+"/"+name).catch((e:unknown)=>{if(!missing(e))throw e;});
    new Notice("已停止 Vim 联动。未处理的草稿保留在 "+dir);
  }
  async jump(local:LocalGit,ref:Ref){
    const dir=this.folder;
    if(!dir)throw Error("尚未启用本机 Vim 联动。");
    const session=local.config().session||"default";
    if(!/^[\w-]{1,48}$/.test(session))throw Error("无效的会话名。");
    const location=await local.location(ref);
    if(dir!==this.folder)throw Error("联动已停止。");
    const base=dir+"/open-"+session+"-"+crypto.randomUUID();
    const request=base+".json",ack=base+".ack";
    try{
      await this.fs.writeFile(base+".tmp",JSON.stringify({...location,expires:Date.now()+4500}),{mode:0o600});
      await this.fs.rename(base+".tmp",request);
      for(let i=0;i<45&&dir===this.folder;i++){
        await new Promise(resolve=>window.setTimeout(resolve,100));
        const reply=await this.fs.readFile(ack,"utf8").catch((e:unknown)=>{if(!missing(e))throw e;});
        if(reply){
          if(!reply.startsWith("OK "))throw Error(reply);
          return reply.slice(3).trim();
        }
      }
      throw Error("编辑器会话 "+session+" 未响应，请检查 :CodeOutlineListen。");
    }finally{
      for(const path of [request,ack,base+".tmp"])await this.fs.unlink(path).catch(()=>{});
    }
  }

  private saving=false;
  async candidateBatches(){
    const dir=this.folder;
    if(!dir)throw Error("请先启用本机 Vim 联动。");
    const list=[];
    for(const name of (await this.fs.readdir(dir)).sort()){
      if(!/^relation-.*\.json$/.test(name))continue;
      try{
        const path=dir+"/"+name;
        if((await this.fs.stat(path)).size>65536)throw Error("候选超过 64 KiB，请拆批。");
        const raw=await this.fs.readFile(path,"utf8"),batch=decodeCandidates(name,raw);
        const signature=await fingerprint(JSON.stringify(batch));
        const read=()=>this.fs.readFile(path+".ack","utf8").catch((e:unknown)=>{if(missing(e))return "";throw e;});
        let stored=await read();
        const receipt:Receipt=stored?JSON.parse(stored) as Receipt:{batch:signature,state:"待审核",results:batch.items.map(()=>"")};
        if(receipt.batch!==signature||!Array.isArray(receipt.results)||receipt.results.length!==batch.items.length)
          throw Error("冲突 · 投递 ID 已有其他内容，请人工核对。");
        const validate=(next:Receipt)=>{
          if(next.batch!==signature||!Array.isArray(next.results)||next.results.length!==batch.items.length||
            next.results.some((r,i)=>!["","忽略",...(batch.items[i].role==="definition"?["条件实现","待确认"]:["已配对"])].includes(r)))
            throw Error("回执角色与候选不符，请人工核对。");
        };
        validate(receipt);
        let previous=receipt;
        if(receipt.results.every(Boolean)&&!receipt.writing)continue;
        const active=()=>this.folder===dir;
        const save=async(next:Receipt)=>{
          validate(next);
          if(previous.results.some((r,i)=>r&&r!==next.results[i]))throw Error("冲突 · 不可覆盖已处理项目。");
          if(this.saving)throw Error("正在保存另一批候选。");
          this.saving=true;
          try{
            if(!active()||await read()!==stored||await this.fs.readFile(path,"utf8")!==raw)throw Error("联动暂停或批次已变化，请重开审核。");
            const tmp=path+"."+crypto.randomUUID()+".tmp",text=JSON.stringify(next);
            await this.fs.writeFile(tmp,text,{mode:0o600});
            try{
              if(!active()||await read()!==stored||await this.fs.readFile(path,"utf8")!==raw)throw Error("联动暂停或批次已变化，请重开审核。");
              await this.fs.rename(tmp,path+".ack");stored=text;previous=next;
            }finally{await this.fs.unlink(tmp).catch(()=>{});}
          }finally{this.saving=false;}
        };
        list.push({batch,receipt,save,active});
      }catch(e){new Notice(name+" · "+String(e),10000);}
    }
    return list;
  }

  private async complete(file:string,claimed:string){
    // New clients include a stable delivery ID. Keep the original payload as a
    // receipt so an editor can show the result even while Obsidian is closed.
    const data=JSON.parse(await this.fs.readFile(claimed,"utf8")) as {id?:unknown}|null;
    if(typeof data?.id==="string"&&data.id&&file.endsWith("/note-"+data.id+".json"))await this.fs.rename(claimed,file+".done");
    else await this.fs.unlink(claimed);
    this.dirty=true;
  }

  private async tick(){
    const dir=this.folder;
    if(this.busy||!dir)return;
    this.busy=true;
    try{
      const names=new Set(await this.fs.readdir(dir));
      const requests=new Set(Array.from(names).filter(n=>/^note-[a-zA-Z0-9-]+\.json(?:\.working)?$/.test(n))
        .map(n=>n.replace(/\.working$/,"")).sort());
      for(const name of Array.from(requests).slice(0,8)){
        if(dir!==this.folder)return;
        const file=dir+"/"+name,claimed=file+".working";
        // Recover a claim interrupted by shutdown. Never overwrite an existing review.
        if(names.has(name+".done")||names.has(name+".review")||names.has(name+".working")){
          if(names.has(name)){
            const prior=await this.fs.readFile(file+(names.has(name+".done")?".done":names.has(name+".review")?".review":".working"),"utf8");
            if(prior===await this.fs.readFile(file,"utf8"))await this.fs.unlink(file);
            else await this.fs.rename(file,dir+"/note-"+crypto.randomUUID()+".json.review");
          }
          if(!names.has(name+".working"))continue;
        }else await this.fs.rename(file,claimed);
        try{
          const draft=decodeDraft(await this.fs.readFile(claimed,"utf8"));
          await importDraft(this.service,draft,()=>this.folder===dir);
          await this.complete(file,claimed);
        }catch(e){
          if(this.folder!==dir)return;
          await this.fs.rename(claimed,file+".review");
          new Notice("Vim 草稿已保留，请运行「处理 Vim 草稿」。"+String(e),9000);
        }
      }
      if(!this.dirty||dir!==this.folder)return;
      this.dirty=false;
      const data=editorSnapshot(await this.index.refresh());
      if(dir!==this.folder)return;
      const temp=dir+"/index.tmp";
      await this.fs.writeFile(temp,JSON.stringify(data),{mode:0o600});
      if(dir===this.folder)await this.fs.rename(temp,dir+"/index.json");
      else await this.fs.unlink(temp);
    }catch(e){this.stop();new Notice("本次 Vim 联动已停止："+String(e));}
    finally{this.busy=false;}
  }
  async retry(){
    if(!this.folder||this.busy){new Notice("请先启用 Vim 联动或稍后重试。");return;}
    const dir=this.folder;
    const name=(await this.fs.readdir(dir)).sort().find(n=>/^note-[a-zA-Z0-9-]+\.json\.review$/.test(n));
    if(!name){new Notice("没有待确认的草稿。");return;}
    const file=dir+"/"+name;
    const draft=decodeDraft(await this.fs.readFile(file,"utf8"));
    this.review(draft,()=>void this.complete(file.slice(0,-7),file).catch(e=>new Notice(String(e))));
  }
}
