import {conflictsWith,sameFileIdentity,verifyIdentity} from "./ownership";
import {verifyLinkInsert} from "./reference-boundary";
import {withReuse} from "./reuse";
import {App,MarkdownView,Notice} from "obsidian";
import {EditorView} from "@codemirror/view";
import {isolateHistory} from "@codemirror/commands";
import {archiveEdit,archivePath,blockLink,inspectArchive,managed,type ArchiveChoice} from "./archive";
import {filePath} from "./definitions";
import type {FormValue} from "./modal";
import {readState,writeState} from "./local-state";
import {noteScope} from "./reading-state";
import {contains} from "./ranges";
import type {Ref,SourceStore} from "./source";
import {identicalRange,type IndexedNode,type VaultIndex} from "./vault-index";
import {checkBlockId,parseEntries} from "./formats";

export type DestinationPlan=Awaited<ReturnType<ArchiveService["prepare"]>>;
export type ArchiveSequence={check:()=>void;insert:(node:IndexedNode)=>void};
export type ArchiveContext={
  mode?:"link"|"archive";check?:(link:boolean)=>void;
  service:ArchiveService;origin?:string;bind?:{text:string;id:string};source?:EditorView;only?:boolean;
  done:(node:IndexedNode,link:boolean,again:boolean,reopen?:boolean,note?:string)=>void;
};
// Interactive reuse can show historical notes. An unattended delivery
// may ignore them only when appending to a verified physical definition
// or one of its unambiguous children in the sole managed archive.
export function canImportDraft(plan:DestinationPlan){
  const {exact,sameRange,parents,ambiguous,fn,declarations,structure,symbol,stored,rustConflict}=plan.analysis;
  if(plan.ambiguous||plan.offline||ambiguous||rustConflict||exact.length>1||declarations.length>1||stored.length)
    return false;
  if(!symbol&&!declarations.length&&(structure||(!fn&&!parents.length&&!exact.length)))return false;
  if(fn&&sameRange.length!==exact.length)return false;
  if(!plan.other.length)return true;
  return plan.onlyMixed&&plan.paths.length===1&&plan.exists&&!!fn&&exact.length===1&&
    (exact[0].kind==="function"||parents.length>0);
}

export class ArchiveService {
  private tail=Promise.resolve();
  constructor(private app:App,private store:SourceStore,private index:VaultIndex,
    private manual:(path:string)=>ReadonlySet<string>){}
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
  async prepare(ref:Ref,source?:EditorView,folder?:string,selected?:string) {
    const [snapshot,lines]=await Promise.all([this.index.refresh(source),this.store.get(ref).catch(error=>{
      if(ref.repo.startsWith("local:")||this.store.local?.mapping(ref.repo))throw error;
      return undefined;
    })]);
    if(snapshot.failed.length)throw Error("部分笔记读取失败，请重建索引后重试。");
    const shared=withReuse(snapshot).nodes.filter(n=>n.shared&&contains(n.entry.ref,ref));
    const candidates=new Set<string>(),conflicts=new Set<string>();
    for(const {entry,path} of snapshot.nodes){
      if(conflictsWith(entry,ref))conflicts.add(path);
      else if(managed(entry)&&sameFileIdentity(entry.ref,ref))candidates.add(path);
    }
    const paths=[...candidates].filter(path=>!conflicts.has(path));
    const base=folder||this.folder(ref);
    const fallback=archivePath(ref,base);
    const chosen=selected&&paths.includes(selected)?selected:undefined;
    const path=chosen||paths[0]||fallback;
    if(conflicts.has(path))verifyIdentity(snapshot.nodes.filter(n=>n.path===path).map(n=>n.entry),ref,path);
    if(path===fallback&&snapshot.nodes.some(n=>managed(n.entry)&&!candidates.has(n.path)&&n.path.startsWith(base+"/")&&
      n.entry.ref.repo.toLowerCase()!==ref.repo.toLowerCase()))throw Error("目录已用于另一个仓库，可改为 Code/"+ref.repo);

    if(path.split("/").some(s=>s.startsWith(".")||/[#|[\]]/.test(s)))throw Error("该笔记路径无法安全引用。");
    await this.folders(path);
    const file=this.app.vault.getFileByPath(path);
    const content=this.open(path)?.editor.state.doc.toString()??(file?await this.app.vault.read(file):"");
    let analysis;
    try{analysis=inspectArchive(content,ref,lines,this.manual(path));}
    catch(e){throw Error(path+"\n"+(e instanceof Error?e.message:String(e)));}
    const other=[...shared,...snapshot.nodes.filter(n=>n.path!==path&&!paths.includes(n.path)&&identicalRange(n.entry.ref,ref))];
    const onlyMixed=other.length>0&&other.every(n=>!n.shared&&candidates.has(n.path)&&conflicts.has(n.path));
    return {analysis,path,paths,other,onlyMixed,base,folder,exists:!!file,ambiguous:!chosen&&paths.length>1,offline:!lines};
  }
  async reuse(node:IndexedNode) {
    const snapshot=withReuse(await this.index.refresh());
    const current=snapshot.nodes.find(n=>n.path===node.path&&n.entry.id===node.entry.id&&identicalRange(n.entry.ref,node.entry.ref));
    if(!current)throw Error("引用目标已变化，请重新选择。");
    return current;
  }
  save(plan:DestinationPlan,value:FormValue,choice:ArchiveChoice) {
    const result=this.tail.then(()=>this.write(plan,value,choice));
    this.tail=result.then(()=>{},()=>{});
    return result;
  }
  private async write(plan:DestinationPlan,value:FormValue,choice:ArchiveChoice) {
    const {path,analysis}=plan,vault=this.app.vault;
    if(plan.ambiguous)throw Error("请选择归档笔记。");
    const before=analysis.tree.text;
    const result=archiveEdit(analysis,value,choice);
    if(plan.exists&&!vault.getFileByPath(path))throw Error("笔记已移动，请重新预览。");
    await this.folders(path,true);
    const file=vault.getFileByPath(path);
    if(!!file!==plan.exists)throw Error("归档文件已变化，请重新预览。");
    if(!file)await vault.create(path,result.text);
    else {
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
    if(plan.folder&&!plan.paths.length)this.pref(value.ref.repo.toLowerCase(),plan.folder);
    return {path,entry:result.entry};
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
