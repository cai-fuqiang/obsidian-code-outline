import { App, MarkdownView } from "obsidian";
import type { EditorView } from "@codemirror/view";
import { Transaction } from "@codemirror/state";
import { isolateHistory } from "@codemirror/commands";
import { filePath } from "./definitions";
import {targetParts} from "./kinds";
import { wikiLinks, executeTransfer, recoverTransfer, planTransfer, type NoteEdit, type TransferIO, type TransferPlan, type TransferWrites, type TransferOutcome } from "./transfer";

// The transfer journal already contains the changed notes. For the rest of
// the vault keep only counts of links that predated the destination blocks.
type LinkGuard={destinations:Map<string,Set<string>>;baseline:Map<string,number>};
type OpenNote={view:MarkdownView;editor:EditorView};
export class TransferService {
  private busy=false;
  private journal:{edits:NoteEdit[];failed:boolean;guard:LinkGuard}|undefined;
  constructor(private app:App){}
  get running(){return this.busy;}
  get needsRecovery(){return !!this.journal?.failed;}
  private openNotes(path:string,source?:EditorView,strict=true):OpenNote[] {
    const notes:OpenNote[]=[];
    for(const leaf of this.app.workspace.getLeavesOfType("markdown")){
      const view=leaf.view as MarkdownView;
      if(view.file?.path!==path)continue;
      const editor=(view.editor as unknown as {cm?:EditorView})?.cm;
      if(view.getMode()==="source"&&editor?.dom.isConnected&&filePath(editor)===path&&!notes.some(n=>n.editor===editor))notes.push({view,editor});
      else if(view.getMode()==="source"&&(!editor||!editor.dom.isConnected))throw Error("请先关闭无法读取的编辑窗口："+path);
    }
    if(source&&filePath(source)===path&&source.dom.isConnected&&!notes.some(n=>n.editor===source))throw Error("源笔记编辑窗口已变化，请重新打开。");
    if(notes.length>1&&(strict||notes.some(n=>n.editor.state.doc.toString()!==notes[0].editor.state.doc.toString())))throw Error("同一笔记有多个编辑窗口，请保留一个："+path);
    return notes;
  }
  /** A snapshot uses current editor content instead of stale cached file contents. */
  async snapshot(source?:EditorView):Promise<Map<string,string>> {
    const notes=new Map<string,string>();
    for(const file of this.app.vault.getMarkdownFiles()){
      const open=this.openNotes(file.path,source,false)[0];
      notes.set(file.path,open?open.editor.state.doc.toString():await this.app.vault.read(file));
    }
    return notes;
  }
  resolve=(link:string,from:string)=>this.app.metadataCache.getFirstLinkpathDest(link,from)?.path;
  private countLinks(notes:ReadonlyMap<string,string>,guard:LinkGuard,original:boolean,skip=new Set<string>()){
    const counts=original?guard.baseline:new Map<string,number>();
    for(const [path,text] of notes){
      if(skip.has(path)||!text.includes("#^co-"))continue;
      for(const {link} of wikiLinks(text)){
        const part=targetParts(link);
        if(!part?.file)continue;
        const destination=this.resolve(part.file,path);
        if(!destination||destination===path||!guard.destinations.get(destination)?.has(part.id))continue;
        const key=JSON.stringify([path,link]);
        const count=(counts.get(key)??0)+1;
        if(!original&&count>(guard.baseline.get(key)??0))
          throw Error("恢复会使新增引用失效，请先核对："+path+" · [["+link+"]]");
        counts.set(key,count);
      }
    }
  }

  private io(source?:EditorView):TransferIO {
    const get=(path:string)=>{
      const file=this.app.vault.getFileByPath(path);
      if(!file||file.extension!=="md")throw Error("笔记已删除或重命名："+path);
      return file;
    };
    const read=async(path:string)=>{
      const file=get(path);const disk=await this.app.vault.read(file);
      const open=this.openNotes(path,source)[0];
      if(open&&open.editor.state.doc.toString()!==disk)throw Error("笔记尚未保存或磁盘内容已变化，请等待保存后重试："+path);
      return disk;
    };
    return {read,write:async edit=>{
      const file=get(edit.path);
      if(await read(edit.path)!==edit.before)throw Error("笔记内容已变化："+edit.path);
      const open=this.openNotes(edit.path,source)[0];
      if(open){
        const {editor,view}=open;
        if(editor.state.readOnly||editor.state.doc.toString()!==edit.before)throw Error("编辑窗口不可写或已变化："+edit.path);
        const changes=editor.state.changes(edit.changes);
        if(changes.apply(editor.state.doc).toString()!==edit.after)throw Error("无法验证编辑结果："+edit.path);
        // Cross-file operations are restored by the dedicated recovery command,
        // not a local Ctrl+Z that would break references in other notes.
        editor.dispatch({changes,annotations:[Transaction.userEvent.of("input.outline.transfer"),Transaction.addToHistory.of(false),isolateHistory.of("full")]});
        await view.save();
      } else {
        await this.app.vault.process(file,text=>{
          if(text!==edit.before||this.openNotes(edit.path,source).length)throw Error("笔记内容或编辑窗口已变化："+edit.path);
          return edit.after;
        });
      }
      if(await read(edit.path)!==edit.after)throw Error("保存后内容校验失败："+edit.path);
    }};
  }
  async run(plan:TransferPlan,preview:ReadonlyMap<string,string>,source:EditorView):Promise<TransferOutcome> {
    const destinations=new Map([[plan.choice.destination,new Set(plan.idMap.values())]]);
    return this.runVerified(plan,preview,source,destinations,current=>{
      // Metadata resolution can change independently of the file text. Replan
      // with the exact previewed ID assignments before any write.
      const assigned=[...plan.idMap].filter(([a,b])=>a!==b).map(([,b])=>b);
      const verified=planTransfer(current,plan.choice,this.resolve,()=>{
        const next=assigned.shift();if(!next)throw Error("块 ID 分配已变化，请重新预览。");return next;
      });
      if(assigned.length||verified.edits.length!==plan.edits.length||verified.edits.some((e,i)=>e.path!==plan.edits[i].path||e.after!==plan.edits[i].after))throw Error("链接解析已变化，请重新生成预览。");
    });
  }
  async runVerified(plan:TransferWrites,preview:ReadonlyMap<string,string>,source:EditorView,
    destinations:Map<string,Set<string>>,verify:(current:Map<string,string>)=>void):Promise<TransferOutcome>{
    if(this.busy||this.needsRecovery)throw Error("已有跨笔记操作或待恢复内容，请先完成恢复。");
    this.busy=true;
    try{
      const current=await this.snapshot(source);
      const equal=(a:ReadonlyMap<string,string>,b:ReadonlyMap<string,string>)=>a.size===b.size&&[...a].every(([path,text])=>b.get(path)===text);
      if(!equal(current,preview))throw Error("预览后笔记库内容已变化，请重新生成预览。");
      verify(current);
      // All changed notes must have a saved, unambiguous working copy before any write.
      const io=this.io(source);
      for(const edit of plan.edits)if(await io.read(edit.path)!==edit.before)throw Error("笔记已变化："+edit.path);
      const guard:LinkGuard={destinations,baseline:new Map()};
      this.countLinks(preview,guard,true);
      const expected=new Map(preview);
      const guarded:TransferIO={read:io.read,write:async edit=>{
        if(plan.choice.mode==="move"&&edit.path===plan.choice.source&&edit.before===plan.sourceGuard.before&&edit.after!==edit.before){
          // A new backlink could have been added in a previously untouched note.
          // Do not remove the source unless the full snapshot still matches.
          const latest=await this.snapshot(source);
          if(!equal(latest,expected))throw Error("写入过程中笔记库发生变化，已阻止删除源子树。");
        }
        // During automatic rollback the destination is removed last.
        if(guard.destinations.has(edit.path)&&edit.after===preview.get(edit.path))
          await this.checkRecovery(guard,plan.edits,source);
        await io.write(edit);expected.set(edit.path,edit.after);
      }};
      const result=await executeTransfer(plan,guarded);
      if(result.pending.length)this.journal={edits:result.pending,failed:!result.ok,guard};
      // A completely rolled-back failure should not erase earlier successful recovery data.
      return result;
    } finally {this.busy=false;}
  }
  private async checkRecovery(guard:LinkGuard,edits:NoteEdit[],source?:EditorView){
    const notes=await this.snapshot(source);
    // Other pending edits may still contain links from this very batch.
    // Only exclude their exact, verified post-transfer content.
    const pending=new Set(edits.filter(e=>notes.get(e.path)===e.after).map(e=>e.path));
    this.countLinks(notes,guard,false,pending);
  }
  async recover():Promise<TransferOutcome> {
    if(this.busy)throw Error("正在执行跨笔记操作。");
    const journal=this.journal;
    if(!journal)throw Error("没有可恢复的跨笔记操作（恢复记录仅保留在当前插件会话）。");
    this.busy=true;
    try{
      const io=this.io();
      // Explicit undo of a successful transfer never starts with a changed note.
      if(!journal.failed)for(const edit of journal.edits)if(await io.read(edit.path)!==edit.after)throw Error("笔记已被修改，不能自动撤销："+edit.path);
      const {guard,edits}=journal;
      // First avoid a partial undo. Check again after restoring source and
      // backlinks, immediately before removing the last copy in destination.
      this.countLinks(await this.snapshot(),guard,false,new Set(edits.map(e=>e.path)));
      const result=await recoverTransfer(edits,{read:io.read,write:async edit=>{
        if(guard.destinations.has(edit.path))await this.checkRecovery(guard,edits);
        await io.write(edit);
      }});
      this.journal=result.pending.length?{edits:result.pending,failed:true,guard}:undefined;
      return result;
    }finally{this.busy=false;}
  }
}
