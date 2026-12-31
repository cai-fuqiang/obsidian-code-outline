import {fingerprint} from "./editor-candidates";
import {atomic,directory,disk,newId,optional,readJson,type ReadingFiles} from "./reading-files";
import {parseRef} from "./source";
import type {Item,Legacy,Round} from "./reading-types";

type Draft = Legacy & {identity:string;done:boolean};
export async function scanLegacy(files:ReadingFiles):Promise<Legacy[]>{
  const names=(await optional(disk().readdir(files.cache))??[]).sort();
  const imported=new Set(await optional(readJson<string[]>(files.root+"/imported.json"))??[]);
  for(const id of await files.ids()){
    const round=await files.round(id);
    if(round.title==="历史草稿")for(const a of (await files.load(id)).items)if(a.legacyKey)imported.add(a.legacyKey);
  }
  const rows=new Map<string,Draft>(),counts=new Map<string,number>();
  for(const name of names){
    if(!/^note-.+\.json(?:\.(?:working|review|done))?$/.test(name))continue;
    const path=files.cache+"/"+name;
    try{
      if((await disk().lstat(path)).size>65536)throw Error("超过 64 KiB");
      const data=await readJson<{id?:unknown;url?:unknown;note?:unknown}>(path);
      const ref=typeof data?.url==="string"&&parseRef(data.url);
      if(!ref||typeof data.note!=="string"||!data.note.trim())throw Error("缺少正文或有效永久链接");
      const text=data.note.trim(),url=ref.url;
      const identity=typeof data.id==="string"&&data.id?"id:"+data.id:"file:"+name.replace(/\.json.*$/,".json");
      const key=await fingerprint(JSON.stringify([identity,url,text]));
      const row=rows.get(key)??{key,identity,text,url,files:[],status:"",done:false,needsReview:false,importable:false} as Draft;
      if(!rows.has(key))counts.set(identity,(counts.get(identity)??0)+1);
      row.files.push(path);
      row.needsReview ||= name.endsWith(".working");
      row.done ||= name.endsWith(".done");
      rows.set(key,row);
    }catch(e){
      rows.set(name,{key:name,files:[path],text:"",url:"",status:"损坏 · "+String(e),
        identity:name,done:false,importable:false,needsReview:false});
    }
  }
  return [...rows.values()].map(({identity,done,...r})=>{
    if(r.status)return r;
    const conflict=(counts.get(identity)??0)>1;
    r.importable=!done&&!imported.has(r.key);
    r.needsReview ||= conflict;
    r.status=(conflict?"内容冲突 · ":"")+(done?"已完成":!r.importable?"已导入":r.needsReview?"需核对":"待整理");
    return r;
  });
}

// Publish the entire import atomically. Keys live with immutable originals, so
// even a crash immediately after rename cannot cause a second import.
export async function importLegacy(files:ReadingFiles,keys:string[]){
  return files.locked(async()=>{
    const wanted=new Set(keys);
    const rows=(await scanLegacy(files)).filter(r=>r.importable&&wanted.has(r.key));
    if(!rows.length)return 0;
    const id=newId(),now=Date.now(),tmp=files.path(id)+".tmp";
    const round:Round={format:1,id,title:"历史草稿",status:"finished",createdAt:now,updatedAt:now};
    await directory(tmp+"/items");
    try{
      for(const [i,r] of rows.entries()){
        const ref=parseRef(r.url)!;
        const item:Item={id:newId(),roundId:id,seq:i+1,revision:1,createdAt:now,updatedAt:now,
          file:ref.path,start:ref.start,end:ref.end,url:r.url,kind:"note",text:r.text,
          withdrawn:false,legacyKey:r.key,needsReview:r.needsReview};
        await atomic(tmp+"/items/"+item.id+".json",item);
      }
      await atomic(tmp+"/round.json",round);
      await disk().rename(tmp,files.path(id));
    }catch(e){await disk().rm(tmp,{recursive:true});throw e;}
    return rows.length;
  });
}
