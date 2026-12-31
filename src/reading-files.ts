import {parseRef} from "./source";
import type {Item,Round,Progress,RoundData,Written} from "./reading-types";

type Files = {
  mkdir(path:string,opts:{recursive:true;mode:number}):Promise<unknown>;
  readdir(path:string):Promise<string[]>;
  lstat(path:string):Promise<{size:number;isFile():boolean;isDirectory():boolean}>;
  readFile(path:string,encoding:"utf8"):Promise<string>;
  writeFile(path:string,data:string,opts:{mode:number;flag:string;flush:boolean}):Promise<void>;
  link(src:string,dest:string):Promise<void>;
  rename(src:string,dest:string):Promise<void>;
  unlink(path:string):Promise<void>;
  rm(path:string,opts:{recursive:true}):Promise<void>;
};
declare function require(name:"fs"):{promises:Files};
declare function require(name:"os"):{homedir():string};
declare const process:{pid:number;kill(pid:number,signal:number):void};

export const newId=()=>crypto.randomUUID().replaceAll("-","");
const valid=(id:string)=>typeof id==="string"&&/^[a-f0-9]{32}$/.test(id);
const check=(id:string)=>{if(!valid(id))throw Error("无效的阅读目录标识");return id;};
function code(e:unknown){return e&&typeof e==="object"&&"code" in e?e.code:"";}
export const disk=()=>require("fs").promises;
export async function optional<T>(p:Promise<T>){
  try{return await p;}catch(e){if(code(e)!=="ENOENT")throw e;}
}
export async function directory(path:string){
  await disk().mkdir(path,{recursive:true,mode:0o700});
  if(!(await disk().lstat(path)).isDirectory())throw Error("无效的本机目录 "+path);
}
export async function readJson<T>(file:string):Promise<T>{
  if(!(await disk().lstat(file)).isFile())throw Error("无效的本机文件 "+file);
  return JSON.parse(await disk().readFile(file,"utf8")) as T;
}
export async function atomic(file:string,data:unknown){
  const tmp=file+"."+newId()+".tmp";
  try{
    await disk().writeFile(tmp,JSON.stringify(data),{flag:"wx",mode:0o600,flush:true});
    await disk().rename(tmp,file);
  }finally{await optional(disk().unlink(tmp));}
}

// Share the lease protocol with Neovim. Only an explicit finish can reclaim a
// dead writer. A second claimant cannot unlink a replacement owner's lock.
export async function exclusive<T>(file:string,run:()=>Promise<T>){
  const owner=await optional(readJson<{pid:number;token:string}>(file));
  if(owner){
    check(owner.token);
    if(!Number.isSafeInteger(owner.pid)||owner.pid<1)throw Error("请核对占用文件 "+file);
    try{process.kill(owner.pid,0);throw Error("占用中");}
    catch(e){if(code(e)!=="ESRCH")throw Error("该轮次仍在使用，请先关闭写入会话。");}
    const claim=file+"."+owner.token;
    await disk().link(file,claim);
    try{
      if((await readJson<typeof owner>(file)).token!==owner.token)throw Error("占用已变化");
      await disk().unlink(file);
    }finally{await disk().unlink(claim);}
  }
  const token=newId(),tmp=file+"."+token;
  await atomic(tmp,{pid:process.pid,token});
  try{await disk().link(tmp,file);}finally{await disk().unlink(tmp);}
  try{return await run();}finally{
    if((await readJson<{token:string}>(file)).token===token)await disk().unlink(file);
  }
}

export class ReadingFiles {
  private readonly origins=new Map<string,import("./reading-v2").Revision["origin"]>();
  readonly root:string;
  readonly cache:string;
  constructor(readonly id:string,home=require("os").homedir()){
    this.root=home+"/.local/share/code-outline/reading/"+check(id);
    this.cache=home+"/.cache/code-outline/"+id;
  }
  path(id:string){return this.root+"/rounds/"+check(id);}
  async locked<T>(run:()=>Promise<T>){
    await directory(this.root);
    return exclusive(this.root+"/review.lock",run);
  }
  async ids(){
    return ((await optional(disk().readdir(this.root+"/rounds")))??[]).filter(valid);
  }
  async round(id:string){
    const dir=this.path(id);
    if(!(await disk().lstat(dir)).isDirectory())throw Error("无效的轮次目录 "+dir);
    const r=await readJson<Round>(dir+"/round.json");
    if(r.format!==1||r.id!==id||typeof r.title!=="string"||!["active","paused","finished"].includes(r.status)||
      !Number.isFinite(r.createdAt)||!Number.isFinite(r.updatedAt))throw Error("轮次信息异常 "+dir);
    return r;
  }
  async load(id:string):Promise<RoundData>{
    const dir=this.path(id),round=await this.round(id);
    const items:Item[]=[],issues:string[]=[],seen=new Set<number>();
    const names=(await disk().readdir(dir+"/items")).filter(n=>n.endsWith(".json"));
    for(let offset=0;offset<names.length;offset+=32){
      await Promise.all(names.slice(offset,offset+32).map(async name=>{
        const file=dir+"/items/"+name;
        try{
          const a=await readJson<Item>(file);
          if(!valid(a.id)||name!==a.id+".json"||a.roundId!==id||seen.has(a.seq)||
             ![a.seq,a.revision,a.start,a.end].every(n=>Number.isSafeInteger(n)&&n>0)||a.start>a.end||
             !["note","question","important"].includes(a.kind)||typeof a.text!=="string"||
             typeof a.file!=="string"||typeof a.withdrawn!=="boolean"||a.url!==undefined&&!parseRef(a.url))
            throw Error("原稿内容或序号无效");
          seen.add(a.seq);items.push(a);
        }catch(e){issues.push(file+" · "+String(e));}
      }));
    }
    items.sort((a,b)=>a.seq-b.seq);
    const progress=await optional(readJson<Progress>(dir+"/progress.json"))??{selected:[],edits:{},merges:[]};
    const receipts=await optional(readJson<Record<string,Written>>(dir+"/receipts.json"))??{};
    if(!Array.isArray(progress.selected)||!Array.isArray(progress.merges)||!progress.edits||
      Object.entries(receipts).some(([key,r])=>!valid(key)||!r?.blockId||!r.path||!r.revision))
      throw Error("请核对整理进度与回执 "+dir);
    const positions=new Map(items.map(a=>[a.id,a.seq])),merged=new Set<string>();
    for(const group of progress.merges){
      if(!Array.isArray(group)||group.length<2)throw Error("合并组格式异常 "+dir);
      let previous=0;
      for(const key of group){
        const seq=positions.get(key);
        if(!seq||seq<=previous||merged.has(key))throw Error("合并组原稿缺失或重复 "+dir);
        merged.add(key);previous=seq;
      }
    }
    const records=this.root+"/v2/records";
    const prior=new Map(items.map(a=>[a.id,a]));
    const keys=(await optional(disk().readdir(records))??[]).filter(valid);
    for(let i=0;i<keys.length;i+=32)await Promise.all(keys.slice(i,i+32).map(async key=>{
      const path=records+"/"+key+"/1.json";
      if(!this.origins.has(key))try{
        const first=await optional(readJson<import("./reading-v2").Revision>(path));
        if(!first)return;
        if(first.format!==2||first.vaultId!==this.id||first.id!==key)throw Error("格式或库不符");
        this.origins.set(key,first.origin);
      }catch(e){issues.push(path+" · "+String(e));return;}
      const origin=this.origins.get(key);
      if(origin?.roundId!==id)return;
      const item=prior.get(origin.id);
      if(item&&item.revision===origin.revision)item.unavailable="已接续为新草稿";
    }));
    return {round,items,issues,progress,receipts,blocked:[]};
  }
  async finish(id:string){
    const dir=this.path(id);
    await exclusive(dir+"/writer.lock",async()=>{
      const r=await this.round(id);
      if(r.status!=="finished")await atomic(dir+"/round.json",{...r,status:"finished",updatedAt:Date.now()});
    });
  }
  async remove(id:string){
    const data=await this.load(id);
    if(data.items.some(a=>a.unavailable)||await optional(disk().lstat(this.path(id)+"/writing.json"))&&
      (await readJson<unknown[]>(this.path(id)+"/writing.json")).length)throw Error("存在接续原稿或未决写入，请保留本轮。");
    if(data.round.status!=="finished"||data.issues.length)throw Error("请先结束阅读并检查损坏的原稿。");
    const keys=data.items.map(a=>a.legacyKey).filter(Boolean);
    if(keys.length){
      const file=this.root+"/imported.json";
      await atomic(file,[...new Set([...(await optional(readJson<string[]>(file))??[]),...keys])]);
    }
    await disk().rm(this.path(id),{recursive:true});
  }
  async exportRound(id:string){
    const data=await this.load(id);
    if(data.issues.length)throw Error(data.issues.join("\n"));
    const dir=this.root+"/exports",file=dir+"/"+id+"-"+newId()+".json";
    await directory(dir);
    await atomic(file,data);
    return file;
  }
}
