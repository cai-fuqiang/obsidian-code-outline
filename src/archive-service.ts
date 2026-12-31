import {verifyReview,type RustProof} from "./rust-hierarchy";
import {conflictsWith,sameFileIdentity,verifyIdentity} from "./ownership";
import {verifyLinkInsert} from "./reference-boundary";
import {withReuse} from "./reuse";
import {App,MarkdownView,Notice} from "obsidian";
import {EditorView} from "@codemirror/view";
import {isolateHistory} from "@codemirror/commands";
import {archiveSource,archiveTree,archiveEdit,archivePath,blockLink,inspectArchive,managed,type ArchiveChoice} from "./archive";
import {filePath} from "./definitions";
import type {FormValue} from "./modal";
import {readState,writeState} from "./local-state";
import {noteScope} from "./reading-state";
import {contains} from "./ranges";
import type {Ref,SourceStore} from "./source";
import type {Patch} from "./reading-types";
import {applyText,type TextChange} from "./transfer";
import {identicalRange,sameIndexedTarget,type IndexedNode,type VaultIndex} from "./vault-index";
import {checkBlockId,parseEntries} from "./formats";

export type DestinationPlan=Awaited<ReturnType<ArchiveService["prepare"]>>;
export type ArchiveSequence={check:()=>void;insert:(node:IndexedNode)=>void};
export type ArchiveContext={
  mode?:"link"|"archive";check?:(link:boolean)=>void;
  service:ArchiveService;origin?:string;bind?:{text:string;id:string};source?:EditorView;only?:boolean;
  done:(node:IndexedNode,link:boolean,again:boolean,reopen?:boolean,note?:string)=>void;
};
// Archive ownership is per source path, independent of the requested range
// and SHA. Keep only relevant candidates in the per-pass cache.
function destinations(nodes:IndexedNode[],ref:Ref,base:string){
  const candidates=new Set<string>(),conflicts=new Set<string>(),same:IndexedNode[]=[];
  for(const node of nodes){
    const {entry,path}=node;
    if(conflictsWith(entry,ref))conflicts.add(path);
    else if(sameFileIdentity(entry.ref,ref)){
      same.push(node);
      if(managed(entry))candidates.add(path);
    }
  }
  const paths=[...candidates].filter(path=>!conflicts.has(path));
  const fallback=archivePath(ref,base);
  const conflict=conflicts.has(fallback);
  const occupied=nodes.some(n=>managed(n.entry)&&!candidates.has(n.path)&&n.path.startsWith(base+"/")&&
    n.entry.ref.repo.toLowerCase()!==ref.repo.toLowerCase());
  const other=same.filter(n=>!candidates.has(n.path)||conflicts.has(n.path));
  return {paths,fallback,conflict,occupied,other,candidates};
}

export class ArchiveService {
  private tail=Promise.resolve();
  constructor(private app:App,private store:SourceStore,readonly index:VaultIndex,
    private manual:(path:string)=>ReadonlySet<string>,
    readonly remember:(path:string,ids:string[])=>void=()=>{}){}
  pref(key:string,next?:string) {
    try{
      const name="archive:"+noteScope(this.app,key);
      if(next!==undefined)writeState(window.localStorage,name,next);
      return readState(window.localStorage,name);
    }catch{return null;}
  }
  folder(ref:Ref){return this.pref(ref.repo.toLowerCase())||"Code/"+ref.repo.split("/")[1];}
  private open(path:string) {
    const views=this.app.workspace.getLeavesOfType("markdown").map(l=>l.view as MarkdownView)
      .filter(v=>v.file?.path===path&&v.getMode()==="source");
    if(!views.length)return;
    const view=views[0],editor=(view.editor as unknown as {cm?:EditorView})?.cm;
    if(views.length>1||!editor?.dom.isConnected||filePath(editor)!==path||editor.state.readOnly)
      throw Error("请保留一个可编辑的归档窗口后重试。");
    return {editor,view};
  }
  private async folders(path:string,create=false) {
    const vault=this.app.vault;
    const parts=path.split("/");
    const prefixes=new Set(parts.map((_,i)=>parts.slice(0,i+1).join("/")));
    const key=(s:string)=>s.normalize("NFC").toLowerCase();
    const folded=new Set(Array.from(prefixes,key));
    const conflict=vault.getAllLoadedFiles?.().find(f=>folded.has(key(f.path))&&!prefixes.has(f.path));
    if(conflict)throw Error("归档路径大小写或字符规范化冲突："+conflict.path);
    let current="";
    for(const part of path.split("/").slice(0,-1)){
      current=current?current+"/"+part:part;
      const item=vault.getAbstractFileByPath(current);
      if(item&&(!("children" in item)||item.path!==current))throw Error("目录冲突："+current);
      if(!item&&create)await vault.createFolder(current);
    }
    const target=vault.getAbstractFileByPath(path);
    if(target&&(!("extension" in target)||target.path!==path))throw Error("目标路径冲突："+path);
  }
  prepare(ref:Ref,source?:EditorView,folder?:string,selected?:string) {
    return this.prepareBatch(source)(ref,selected,folder);
  }

  // The cache lifetime is one review pass. Confirmation starts a fresh pass.
  prepareBatch(source?:EditorView,reading=false){
    const fetch=async(ref:Ref)=>{
      const lines=await this.store.get(ref,false).catch(error=>{
        if(ref.repo.startsWith("local:")||this.store.local?.mapping(ref.repo))throw error;
        return undefined;
      });
      return {lines,parsed:lines&&archiveSource(lines,ref)};
    };
    const read=async(path:string)=>{
      await this.folders(path);
      const file=this.app.vault.getFileByPath(path);
      const content=this.open(path)?.editor.state.doc.toString()??(file?await this.app.vault.read(file):"");
      return {exists:!!file,tree:archiveTree(content,this.manual(path))};
    };
    const load=async()=>{
      const snapshot=await this.index.refresh(source);
      return {snapshot,sharedNodes:withReuse(snapshot).nodes.filter(n=>n.shared)};
    };
    let loaded:ReturnType<typeof load>|undefined;
    const targets=new Map<string,ReturnType<typeof destinations>>();
    const sources=new Map<string,ReturnType<typeof fetch>>(),notes=new Map<string,ReturnType<typeof read>>();
    return async(ref:Ref,selected?:string,folder?:string)=>{
      const key=ref.url.split("#")[0];
      if(!sources.has(key))sources.set(key,fetch(ref));
      const [{snapshot,sharedNodes},{lines,parsed}]=await Promise.all([loaded??=load(),sources.get(key)!]);
      if(snapshot.failed.length)throw Error("部分笔记读取失败，请重建索引后重试。");
      const shared=sharedNodes.filter(n=>contains(n.entry.ref,ref));
      const base=folder||this.folder(ref);
      const identity=JSON.stringify([ref.repo.toLowerCase(),ref.path,base]);
      if(!targets.has(identity))targets.set(identity,destinations(snapshot.nodes,ref,base));
      const found=targets.get(identity)!,{fallback}=found;
      // An old mixed outline may already contain the exact step. Its existing
      // text can be edited in place, but it must never receive new nodes.
      const matches=found.other.filter(n=>identicalRange(n.entry.ref,ref));
      const mixed=reading&&!found.paths.length?matches.filter(n=>found.candidates.has(n.path)):[];
      const paths=mixed.length?[...new Set(mixed.map(n=>n.path))]:found.paths;
      const chosen=selected&&paths.includes(selected)?selected:undefined;
      const path=chosen||paths[0]||fallback;
      const existingOnly=mixed.filter(n=>n.path===path).map(n=>n.entry.id);
      if(!existingOnly.length&&path===fallback&&found.conflict)verifyIdentity(snapshot.nodes.filter(n=>n.path===path).map(n=>n.entry),ref,path);
      if(!existingOnly.length&&path===fallback&&found.occupied)throw Error("目录已用于另一个仓库，可改为 Code/"+ref.repo);

      if(path.split("/").some(s=>s.startsWith(".")||/[#|[\]]/.test(s)))throw Error("该笔记路径无法安全引用。");
      let analysis,exists;
      try{
        if(!notes.has(path))notes.set(path,read(path));
        const note=await notes.get(path)!;
        exists=note.exists;
        analysis=inspectArchive(note.tree.text,ref,lines,undefined,existingOnly[0],{tree:note.tree,source:parsed});
      }catch(e){throw Error(path+"\n"+(e instanceof Error?e.message:String(e)));}
      const other=[...shared,...matches.filter(n=>n.path!==path)];
      const onlyMixed=other.length>0&&other.every(n=>!n.shared&&found.candidates.has(n.path));
      return {analysis,path,paths,other,onlyMixed,base,folder,exists,ambiguous:!chosen&&paths.length>1,offline:!lines,parsed,existingOnly};
    };
  }
  async reuse(node:IndexedNode,source?:EditorView) {
    const snapshot=withReuse(await this.index.refreshForLink(source,node.path));
    const current=snapshot.nodes.find(n=>sameIndexedTarget(node,n));
    if(!current)throw Error("引用目标已变化，请重新选择。");
    return current;
  }
  save(plan:DestinationPlan,value:FormValue,choice:ArchiveChoice) {
    return this.enqueue(()=>this.write(plan,value,choice));
  }
  private enqueue<T>(apply:()=>Promise<T>){
    const result=this.tail.then(apply);
    this.tail=result.then(()=>{},()=>{});
    return result;
  }
  private async write(plan:DestinationPlan,value:FormValue,choice:ArchiveChoice) {
    const {path,analysis}=plan;
    if(plan.ambiguous)throw Error("请选择归档笔记。");
    const before=analysis.tree.text;
    const result=archiveEdit(analysis,value,choice);
    await this.checkRust(path,result.entry,value.rustProof);
    await this.commit(path,plan.exists,before,result);
    if(plan.folder&&!plan.paths.length)this.pref(value.ref.repo.toLowerCase(),plan.folder);
    return {path,entry:result.entry};
  }
  async classTree(path:string){
    const file=this.app.vault.getFileByPath(path);
    if(!file||file.path!==path||file.extension!=="md")throw Error("原笔记已移动，请核对 "+path);
    const text=this.open(path)?.editor.state.doc.toString()??await this.app.vault.read(file);
    return archiveTree(text,this.manual(path));
  }
  checkRust(path:string,entry:import("./formats").Entry,proof?:RustProof[]){
    return verifyReview(this.app,this.index,path,entry,proof);
  }
  saveClass(plan:DestinationPlan,root:string,result:import("./node-draft").DraftResult,source?:EditorView,proof?:RustProof[]){
    return this.enqueue(async()=>{
      const {path,analysis}=plan;
      const fresh=await this.prepare(analysis.ref,source,plan.folder,path);
      if(fresh.path!==path||fresh.exists!==plan.exists||fresh.analysis.tree.text!==result.before||
        fresh.paths.length!==plan.paths.length||fresh.paths.some(p=>!plan.paths.includes(p))||
        !fresh.analysis.lines||!analysis.lines||fresh.analysis.lines.length!==analysis.lines.length||
        fresh.analysis.lines.some((l,i)=>l!==analysis.lines![i]))throw Error("源码或目标笔记已变化，请返回并刷新预览。");
      const entry=archiveTree(result.after).byId.get(root)?.entry;
      if(!entry||!["class","trait","impl"].includes(entry.kind??"")||!identicalRange(entry.ref,analysis.ref))throw Error("请重新核对 Class。");
      await this.checkRust(path,entry,proof);
      await this.commit(path,plan.exists,result.before,{text:result.after,changes:[{from:0,to:result.before.length,insert:result.after}]});
      this.remember(path,result.manual);
      if(plan.folder&&!plan.paths.length)this.pref(analysis.ref.repo.toLowerCase(),plan.folder);
      return {path,entry};
    });
  }
  saveReading({path,exists,before,after}:Patch,verify:()=>Promise<void>,beforeWrite?:()=>Promise<void>){
    return this.enqueue(async()=>{
      await verify();
      // The live editor can still match the preview after an external disk
      // edit. Reject that mismatch before creating an interrupted-write record.
      const file=this.app.vault.getFileByPath(path);
      if(!!file!==exists||file&&this.open(path)&&await this.app.vault.read(file)!==before)
        throw Error("请保存归档笔记并重新预览。");
      await beforeWrite?.();
      if(exists&&before===after){
        if(!file||await this.app.vault.read(file)!==before)throw Error("笔记已变化，请重新预览。");
        return;
      }
      await this.commit(path,exists,before,{text:after,changes:[{from:0,to:before.length,insert:after}]},true);
    });
  }
  saveRust(path:string,before:string,changes:TextChange[],verify:()=>Promise<void>){
    return this.enqueue(async()=>{
      await verify();
      const text=applyText(before,changes);
      await this.commit(path,true,before,{text,changes});
    });
  }
  private async commit(path:string,exists:boolean,before:string,result:{text:string;changes:TextChange[]},requireSaved=false){
    const vault=this.app.vault;
    if(exists&&!vault.getFileByPath(path))throw Error("笔记已移动，请重新预览。");
    await this.folders(path,true);
    const file=vault.getFileByPath(path);
    if(!!file!==exists)throw Error("归档文件已变化，请重新预览。");
    if(!file)await vault.create(path,result.text);
    else {
      if(requireSaved&&await vault.read(file)!==before)throw Error("请保存归档笔记并重新预览。");
      const open=this.open(path);
      if(open) {
        if(open.editor.state.doc.toString()!==before)throw Error("归档笔记已变化，请刷新预览。");
        if(result.changes.length)open.editor.dispatch({changes:result.changes,annotations:isolateHistory.of("full")});
        await open.view.save();
      } else if(result.changes.length)await vault.process(file,current=>{
        if(current!==before||file.path!==path||this.open(path))throw Error("归档笔记已变化，请刷新预览。");
        return result.text;
      });
    }
    this.index.invalidate(path);
    const saved=vault.getFileByPath(path);
    if(!saved||await vault.read(saved)!==result.text)throw Error("目标笔记内容有变化，请核对后再操作。");
  }
}

export function archiveNotice(node:IndexedNode,open:()=>void,retry?:()=>void,note="") {
  const message=createFragment();
  message.append((retry?"已归档，引用未插入。":"已归档 · ")+node.path+" ");
  const action=(label:string,run:()=>void)=>{
    const b=createEl("button");b.textContent=label;b.onclick=run;message.append(b);
  };
  action("打开归档",open);
  action("复制引用",()=>void navigator.clipboard.writeText(blockLink(node.path,node.entry)+(note?" "+note:"")).catch(()=>new Notice("复制失败")));
  if(retry)action("重试插入",retry);
  new Notice(message,retry?30000:8000);
}

export async function retryLink(app:App,node:IndexedNode,note="") {
  const view=app.workspace.getActiveViewOfType(MarkdownView);
  const file=app.vault.getFileByPath(node.path);
  if(!view||view.getMode()!=="source"||!file||view.file===file)throw Error("请在目标专题笔记的空白行重试。");
  const cm=(view.editor as unknown as {cm?:EditorView}).cm;
  if(!cm||filePath(cm)===node.path)throw Error("请在目标专题笔记的空白行重试。");
  const {doc,selection}=cm.state,path=filePath(cm),pos=selection.main.head;
  if(!path||selection.ranges.length!==1||!selection.main.empty||doc.lineAt(pos).text.trim())
    throw Error("请先定位到正文空白行。");
  const text=await app.vault.read(file);
  checkBlockId(text,node.path,node.entry.id);
  if(!parseEntries(text).some(e=>e.id===node.entry.id&&e.ref.url===node.entry.ref.url))
    throw Error("引用目标已变化，请重新查找。");
  if(app.workspace.getActiveViewOfType(MarkdownView)!==view||view.getMode()!=="source"||
    !cm.dom.isConnected||filePath(cm)!==path||cm.state.readOnly||cm.state.doc!==doc||!cm.state.selection.eq(selection)||
    app.metadataCache.getFirstLinkpathDest(node.path.replace(/\.md$/,""),path)?.path!==node.path)
    throw Error("当前位置不可写或引用目标不明确。");
  const insert=blockLink(node.path,node.entry)+(note?" "+note:"");
  verifyLinkInsert(doc.toString(),pos,insert);
  cm.dispatch({changes:{from:pos,insert},selection:{anchor:pos+insert.length},annotations:isolateHistory.of("full")});
}
