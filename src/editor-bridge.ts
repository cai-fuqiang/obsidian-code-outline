import {accessDetail} from "./field-access";
import {withReuse} from "./reuse";
import {App,Notice} from "obsidian";
import {readState,writeState} from "./local-state";
import {noteScope} from "./reading-state";
import {parseRef,type Ref} from "./source";
import type {ArchiveService} from "./archive-service";
import {matchDeclaration} from "./archive";
import type {VaultIndex,IndexSnapshot} from "./vault-index";

// Desktop only. Keep the opt-in cache and incoming drafts out of the synced vault.
type Files={
  mkdir(path:string,options:{recursive:true;mode:number}):Promise<unknown>;
  writeFile(path:string,text:string,options:{mode:number}):Promise<void>;
  readFile(path:string,encoding:"utf8"):Promise<string>;
  readdir(path:string):Promise<string[]>;
  rename(from:string,to:string):Promise<void>;
  unlink(path:string):Promise<void>;
};
declare function require(name:"fs"): {promises:Files};
declare function require(name:"os"): {homedir():string};
export function editorSnapshot(snapshot:IndexSnapshot) {
  const files:Record<string,unknown[]>=Object.create(null);
  for(const {path,entry:e} of withReuse(snapshot).nodes){
    const key=e.ref.repo.toLowerCase()+"/"+e.ref.url.split("/blob/"+e.ref.sha+"/")[1].split("#")[0];
    (files[key]??=[]).push({path,id:e.id,sha:e.ref.sha,start:e.ref.start,end:e.ref.end,
      title:e.title,note:e.note,detail:accessDetail(e.detail),lines:Object.fromEntries(e.lineNotes),
      kind:e.kind||"",status:e.status||""});
  }
  return {format:1,updated:Date.now(),failed:snapshot.failed.length,files};
}

export type Draft={ref:Ref;note:string};
export function decodeDraft(raw:string):Draft {
  const data=JSON.parse(raw);
  const ref=typeof data?.url==="string"&&parseRef(data.url);
  const note=typeof data?.note==="string"&&data.note.trim();
  if(!ref||!note||note.length>4096||/[\r\n\0]|<!--\s*co-/.test(note))throw Error("无效的 Vim 草稿");
  return {ref,note};
}

export async function importDraft(service:ArchiveService,{ref,note}:Draft,active:()=>boolean) {
  const plan=await service.prepare(ref);
  const {exact,parents,ambiguous,fn,group,declarations,structure}=plan.analysis;
  if(plan.ambiguous||exact.length>1||ambiguous||declarations.length>1||plan.analysis.stored.length||plan.offline||
    (!declarations.length&&(structure||(!fn&&!parents.length&&!exact.length)))||plan.other.length)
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
    if(dir)await this.fs.unlink(dir+"/index.json").catch(e=>{if(e.code!=="ENOENT")throw e;});
    new Notice("已停止 Vim 联动。未处理的草稿保留在 "+dir);
  }
  private async tick(){
    const dir=this.folder;
    if(this.busy||!dir)return;
    this.busy=true;
    try{
      const requests=(await this.fs.readdir(dir)).filter(n=>/^note-[a-zA-Z0-9-]+\.json$/.test(n)).sort();
      for(const name of requests.slice(0,8)){
        if(dir!==this.folder)return;
        const file=dir+"/"+name,claimed=file+".review";
        // Claim before writing. Crashes and ambiguous targets remain visible for manual review.
        await this.fs.rename(file,claimed);
        try{
          const draft=decodeDraft(await this.fs.readFile(claimed,"utf8"));
          await importDraft(this.service,draft,()=>this.folder===dir);
          await this.fs.unlink(claimed);
          this.dirty=true;
        }catch(e){new Notice("Vim 草稿已保留，请运行「处理 Vim 草稿」。"+String(e),9000);}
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
    this.review(draft,()=>void this.fs.unlink(file).catch(e=>new Notice(String(e))));
  }
}
