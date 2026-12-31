import {Notice,type App} from "obsidian";
import {archiveEdit} from "./archive";
import {archiveNotice,retryLink,type ArchiveService} from "./archive-service";
import {DraftWorkbench,type DraftCache} from "./draft-workbench";
import {fingerprint} from "./editor-candidates";
import {proseEditor} from "./field-access";
import {readState,writeState} from "./local-state";
import type {FormValue} from "./modal";
import type {DraftSeed,SavedDraft} from "./node-draft";
import {classRange,contains,fileRange,rangeKey} from "./ranges";
import {noteScope} from "./reading-state";
import {methodEvidence,rustClasses,rustPart,rustSymbols,type ClassMember} from "./rust-class";
import {parseRef,type SourceStore} from "./source";
import {allocateId,applyText} from "./transfer";
import {OutlineTree} from "./tree";
import type {IndexedNode} from "./vault-index";

type Route={edit:string}|{folder?:string;alias?:string;link:boolean;localNote:string};
type Form=Pick<FormValue,"rustDetail"|"rustProof"|"newTraits"|"kind"|"rustInfo"|"ref"|"title"|"note"|"detail"|"style"|"status"|"parentId"|"placement">;
export type ClassRecord={
  id:string;revision:string;path:string;exists:boolean;before:string;route:Route;
  form:Form;notes:[number,string][];members:string[];draft:SavedDraft;
};
const memberKey=(m:ClassMember)=>JSON.stringify([m.ref.url,m.kind,m.title,m.method?.qualified]);
const key=(app:App)=>"class-drafts:"+noteScope(app,"review");
const sessions=new WeakMap<DraftCache,Map<string,{id:string;revision?:string}>>();

export function classDrafts(app:App):ClassRecord[]{
  const data=JSON.parse(readState(window.localStorage,key(app))??"[]");
  if(!Array.isArray(data)||data.some(r=>!r?.id||!r.revision||!r.form||!Array.isArray(r.draft?.ops)))
    throw Error("无法读取本库的 Rust 草稿，已停止覆盖。");
  return data;
}
function replace(app:App,token:{id:string;revision?:string},next?:ClassRecord){
  const records=classDrafts(app),current=records.find(r=>r.id===token.id);
  if(current?.revision!==token.revision)throw Error("草稿已在其他窗口更新，请从草稿箱重新打开。");
  const others=records.filter(r=>r!==current);
  if(next)others.push(next);
  writeState(window.localStorage,key(app),JSON.stringify(others));
  token.revision=next?.revision;
}
export function discardClassDraft(app:App,record:ClassRecord){
  replace(app,{id:record.id,revision:record.revision});
}

// Persist the input form and member identities, never a replacement Markdown
// document, parser evidence, editor cursor, callback or approval.
export function classPersistence(app:App,cache:DraftCache,seed:DraftSeed,value:FormValue,route:Route,record?:ClassRecord){
  const group=sessions.get(cache)??new Map<string,{id:string;revision?:string}>();
  const identity=JSON.stringify([seed.path,rangeKey(value.ref),"edit" in route?route.edit:""]);
  const token=group.get(identity)??{id:record?.id??crypto.randomUUID(),revision:record?.revision};
  group.set(identity,token);
  sessions.set(cache,group);
  const {ref,title,note,detail,style,status,parentId,placement}=value;
  const form:Form={rustDetail:value.rustDetail,rustProof:value.rustProof,newTraits:value.newTraits,kind:value.kind,rustInfo:value.rustInfo,ref,title,note,detail,style:style&&{...style},status,parentId,placement};
  const notes=[...value.lineNotes],members=value.classMembers!.map(memberKey);
  let digest:Promise<string>|undefined;
  return {
    persist:async()=>{
      const draft=cache[seed.path];
      if(!draft){
        if(token.revision)replace(app,token);
        return;
      }
      const before=await (digest??=fingerprint(seed.before));
      if(cache[seed.path]!==draft)return;
      replace(app,token,{id:token.id,revision:crypto.randomUUID(),path:seed.path,exists:seed.exists,
        before,route,form,notes,members,draft});
    },
    check:()=>{
      if(token.revision&&classDrafts(app).find(r=>r.id===token.id)?.revision!==token.revision)
        throw Error("草稿已变化，请从草稿箱重新打开。");
    },
    clear:()=>{
      if(token.revision)try{replace(app,token);}catch(e){new Notice("草稿未清除 · "+String(e));}
      delete cache[seed.path];
    }
  };
}

export function editClassSeed(tree:OutlineTree,path:string,id:string,value:FormValue):DraftSeed{
  const n=tree.byId.get(id);
  if(!n)throw Error("请重新核对原节点。");
  const after=applyText(tree.text,tree.edit(n,value)),next=new OutlineTree(after);
  tree.verifyProtected(next,{verifiedMembers:true,rustMethods:methodEvidence(value.classMembers)});
  const members=tree.verifyClassMembers(next,id,value);
  if(next.nodes.length!==tree.nodes.length+members.size||tree.nodes.some(old=>{
    const item=next.byId.get(old.entry.id);
    return !item||(item.parent?.entry.id||"")!==(old===n?value.parentId:old.parent?.entry.id||"");
  }))throw Error("请检查原节点及成员的归属。");
  return {path,before:tree.text,after,exists:true,blocks:{},root:id,manual:tree.manual};
}

function rebuild(r:ClassRecord,lines:string[],ref:Form["ref"]):FormValue{
  if(r.form.kind==="trait"||r.form.kind==="impl"){
    const info=rustPart(rustSymbols(lines,ref),ref,r.form.kind)?.info;
    if(!info||JSON.stringify({...info,excluded:r.form.rustInfo?.excluded})!==JSON.stringify(r.form.rustInfo))
      throw Error("声明、实现或导入已变化，请保留草稿并重新核对。");
  }
  const owners=rustClasses(lines,fileRange(ref,1,lines.length)).map(g=>g.parts.filter(p=>contains(ref,p.ref)).flatMap(p=>p.members))
    .filter(group=>r.members.every(key=>group.filter(m=>memberKey(m)===key).length===1));
  if(owners.length!==1||!r.members.length||new Set(r.members).size!==r.members.length)
    throw Error("源码成员已变化，请重新核对 Rust Class。");
  const ids=new Set<string>();
  const fresh=()=>{const id=allocateId(ids);ids.add(id);return id;};
  const classMembers=r.members.map(key=>{
    const m=owners[0].find(member=>memberKey(member)===key)!;
    return {...m,id:fresh(),fields:m.fields?.map(f=>({...f,id:fresh()}))};
  });
  const {title,note,detail,style,status,parentId,placement}=r.form;
  return {title,note,detail,style,status,parentId,placement,ref,rustDetail:r.form.rustDetail,rustProof:r.form.rustProof,newTraits:r.form.newTraits,kind:r.form.kind??"class",rustInfo:r.form.rustInfo,classMembers,lineNotes:new Map(r.notes)};
}

export async function resumeClass(app:App,store:SourceStore,service:ArchiveService,r:ClassRecord,open:(node:IndexedNode)=>void){
  if(classDrafts(app).find(record=>record.id===r.id)?.revision!==r.revision)throw Error("草稿已变化，请刷新草稿箱。");
  const base=parseRef(r.form.ref.url);
  if(!base||!/\.rs$/i.test(base.path))throw Error("Rust 草稿源码链接无效。");
  const ref=r.form.ref.ranges?classRange(base,r.form.ref.ranges):base;
  const {path,route}=r,edit="edit" in route;
  const plan=edit?undefined:await service.prepare(ref,undefined,route.folder,path);
  if(plan&&(plan.path!==path||plan.exists!==r.exists||plan.ambiguous))throw Error("归档目标已变化，请先核对目标笔记。");
  const tree=plan?.analysis.tree??await service.classTree(path);
  if(await fingerprint(tree.text)!==r.before)throw Error("目标笔记已变化，保留草稿。请先核对原笔记。");
  const lines=plan?.analysis.lines??await store.get(ref,false);
  const value=rebuild(r,lines,ref);
  let seed:DraftSeed;
  if(edit){
    const original=tree.byId.get(route.edit)?.entry;
    if(!original)throw Error("原节点已变化。");
    seed=editClassSeed(tree,path,route.edit,{...value,detail:value.rustDetail??proseEditor(original.detail).merge(value.detail)});
  }else{
    const result=archiveEdit(plan!.analysis,value,{alias:route.alias});
    seed={path,exists:r.exists,before:tree.text,after:result.text,root:result.entry.id,blocks:{},manual:tree.manual};
  }
  const cache={[path]:r.draft},session=classPersistence(app,cache,seed,value,route,r);
  let saved:IndexedNode;
  new DraftWorkbench(app,store,{seeds:[seed],cache,persist:session.persist,
    warnings:!edit&&route.link?["原插入位置需要重新选择。归档成功后可重试插入引用。"]:[],
    write:async([patch])=>{
      session.check();
      if(plan)saved=await service.saveClass(plan,seed.root!,patch,undefined,value.rustProof);
      else{
        await service.saveReading(patch,async()=>{
          const fresh=await store.get(ref,false);
          if(fresh.length!==lines.length||fresh.some((line,i)=>line!==lines[i]))throw Error("源码已变化，请重新核对。");
          await service.checkRust(path,new OutlineTree(patch.after).byId.get(seed.root!)!.entry,value.rustProof);
          session.check();
        });
        service.remember(path,patch.manual);
        saved={path,entry:new OutlineTree(patch.after).byId.get(seed.root!)!.entry};
      }
    },
    done:()=>{
      session.clear();
      if(!edit&&route.link)archiveNotice(saved,()=>open(saved),()=>void retryLink(app,saved,route.localNote).catch(e=>new Notice(String(e))),route.localNote);
      else new Notice("已写入 "+path);
    }
  }).open();
}
