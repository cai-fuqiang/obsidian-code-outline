import type { EditorView } from "@codemirror/view";
import { Notice } from "obsidian";
import { blockLink, enclosing } from "../archive";
import { ReadingInbox } from "../reading-inbox";
import { DraftBox } from "../draft-box";
import { ReadingSession } from "../reading-session";
import { ReadingFiles } from "../reading-files";
import { CandidateReview } from "../candidate-review";
import { filePath } from "../definitions";
import { IndexModal } from "../index-modal";
import { LocalGit, GitSettings } from "../local-git";
import { LinkReader } from "../note-links";
import { withReuse } from "../reuse";
import { parseRef, type Ref } from "../source";
import { sourceMatches, identicalRange, type IndexedNode } from "../vault-index";
import type CodeOutlinePlugin from "../main";

type Context = Pick<CodeOutlinePlugin,
  "addCommand" | "archives" | "app" | "archiveOnly" | "bridge" | "index" | "openIndexed" |
  "registerObsidianProtocolHandler" | "store" | "transfers" | "tree" | "writes">;

export function createExternalEditor(ctx: Context) {
  function register() {
    const local=ctx.bridge.local=ctx.store.local=new LocalGit(ctx.app,()=>ctx.bridge.publishAnalysis());
    ctx.addCommand({id:"local-git",name:"配置本机 Git 仓库与编辑器",callback:()=>new GitSettings(ctx.app,local).open()});
    ctx.store.openEditor=ref=>void ctx.bridge.jump(local,ref).then(result=>new Notice(result),error=>{
      const message=createFragment();
      message.append(String(error)+" ");
      const copy=createEl("button");copy.textContent="复制源码位置";
      copy.onclick=async()=>{
        try{await navigator.clipboard.writeText(ref.url);new Notice("已复制永久链接。");}
        catch{new Notice(ref.url,15000);}
      };
      message.append(copy);new Notice(message,15000);
    });
    ctx.app.workspace.onLayoutReady?.(()=>ctx.bridge.restore());
    const reading=()=>new ReadingSession(ctx.app,ctx.store,ctx.archives,new ReadingFiles(ctx.bridge.readingId()),()=>ctx.bridge.changed());
    const drafts=()=>new DraftBox(ctx.app,ctx.store,ctx.archives,()=>ctx.bridge.currentReadingId()?reading():undefined,node=>
      void ctx.openIndexed(node).catch(e=>new Notice(String(e)))).open();
    ctx.addCommand({id:"draft-box",name:"节点草稿箱",callback:drafts});
    ctx.addCommand({id:"reading-inbox",name:"整理 Neovim 批注",callback:()=>{
      try{
        new ReadingInbox(ctx.app,reading(),undefined,drafts).open();
      }catch(e){new Notice(String(e));}
    }});
    ctx.addCommand({id:"review-candidates",name:"审核编辑器候选",callback:()=>
      new CandidateReview(ctx.app,ctx.bridge,ctx.index,ctx.store,
        (ref,kind,done)=>ctx.archiveOnly(undefined,{ref,kind},done),
        (view,source,detail)=>writeCandidates(view,source,detail)).open()});
    for(const [id,name,action] of [
      ["enable-vim","启用本机 Vim 联动并复制目录",()=>ctx.bridge.enable()],
      ["disable-vim","停用本机 Vim 联动并清除索引",()=>ctx.bridge.disable()]
    ] as const)ctx.addCommand({id,name,callback:()=>void action().catch(e=>new Notice(String(e)))});
    ctx.registerObsidianProtocolHandler?.("code-outline",data=>{
      const ref=parseRef(data.url||"");
      if(!ref){new Notice("请输入带提交 SHA 和行号的源码永久链接。");return;}
      if(data.mode==="record"){
        const dependency=/^[\w-]+@[\w.+-]{1,80}$/.test(data.dependency||"")?data.dependency:"";
        const originHint=dependency?(data.upstream==="1"?"上游参考 · 来源 ":"当前依赖 · ")+dependency+" → "+ref.repo+" @ "+ref.sha.slice(0,12):undefined;
        ctx.archiveOnly(undefined,{ref,originHint,note:(data.note||"").replace(/[\r\n]/g," ")});
      }
      else if(data.mode==="jump")void jumpSource(ref).catch(e=>new Notice(String(e)));
      else lookupSource(ref,data.mode);
    });
  }

  async function jumpSource(ref:Ref){
    const snapshot=withReuse(await ctx.index.refresh());
    const {matches}=sourceMatches(snapshot.nodes,ref,"find");
    const [first,second]=matches;
    if(!first||snapshot.failed.length||(second&&identicalRange(first.entry.ref,second.entry.ref))){
      lookupSource(ref,"find");return;
    }
    await ctx.openIndexed(first);
  }

  function lookupSource(ref:Ref,mode:string) {
    const title=mode==="copy"?"选择节点复制引用":mode==="references"?"选择节点查看引用":"源码笔记";
    new IndexModal(ctx.app,title+" · "+ref.path+" · "+ref.sha.slice(0,8),async()=>{
      const snapshot=withReuse(await ctx.index.refresh());
      let {matches,historical}=sourceMatches(snapshot.nodes,ref,mode);
      if(mode!=="file"&&!matches.some(n=>n.entry.kind==="function")&&
          snapshot.nodes.some(n=>n.entry.ref.repo===ref.repo&&n.entry.ref.path===ref.path&&n.entry.ref.sha!==ref.sha)){
        const symbol=await ctx.store.get(ref).then(lines=>enclosing(lines,ref)?.title,()=>undefined);
        historical=sourceMatches(snapshot.nodes,ref,mode,symbol).historical;
      }
      const nodes=matches.map(node=>{
        const note=node.entry.lineNotes.get(ref.start);
        return note?{...node,entry:{...node.entry,note:"L"+ref.start+" · "+note+"  "+node.entry.note}}:node;
      });
      for(const node of historical)nodes.push({...node,entry:{...node.entry,title:"历史版本 · "+node.entry.title}});
      return {nodes,failed:snapshot.failed};
    },async choice=>{
      const current=withReuse(await ctx.index.refresh()).nodes.find(n=>n.path===choice.path&&n.entry.id===choice.entry.id&&n.entry.ref.url===choice.entry.ref.url);
      if(!current)throw Error("笔记已变化，请重新查找。");
      if(mode==="references")noteLinks(undefined,current);
      else if(mode==="copy"){await navigator.clipboard.writeText(blockLink(current.path,current.entry));new Notice("已复制节点引用");}
      else await ctx.openIndexed(current);
    }).open();
  }

  function noteLinks(view?:EditorView,node?:IndexedNode) {
    new LinkReader(ctx.app,ctx.transfers,ctx.index,n=>ctx.openIndexed(n,view),view,node).open();
  }

  function writeCandidates(view:EditorView,source:IndexedNode,detail:string){
    const tree=ctx.tree(view),e=source.entry,node=tree.byId.get(e.id);
    if(!node||filePath(view)!==source.path||view.state.readOnly||!view.dom.isConnected||
       node.entry.kind!=="call"||node.entry.target||node.entry.detail!==e.detail||node.entry.ref.url!==e.ref.url)return false;
    const parentId=node.parent?.entry.id??"";
    return ctx.writes.commit(view,tree,()=>tree.edit(node,{...node.entry,detail,parentId}),e.id,parentId,undefined,true);
  }

  return { register, noteLinks, writeCandidates };
}
