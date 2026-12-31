import {Notice,type App} from "obsidian";
import type {ArchiveService} from "./archive-service";
import {classDrafts,discardClassDraft,resumeClass} from "./class-draft";
import {CodeOutlineModal} from "./modal-base";
import type {SavedDraft} from "./node-draft";
import {ReadingInbox} from "./reading-inbox";
import type {ReadingSession} from "./reading-session";
import {action,ask} from "./reading-ui-parts";
import type {SourceStore} from "./source";
import type {IndexedNode} from "./vault-index";

type Row={title:string;source:string;drafts:Record<string,SavedDraft>;time:number;original?:string;
  resume:()=>Promise<void>;remove:()=>Promise<void>};

export class DraftBox extends CodeOutlineModal {
  private busy=false;
  constructor(app:App,private store:SourceStore,private archives:ArchiveService,
    private reading:()=>ReadingSession|undefined,private openNode:(node:IndexedNode)=>void){super(app);}
  onOpen(){
    this.contentEl.addClass("co-modal","co-inbox","co-draft-box");
    void this.run(()=>this.draw());
  }
  close(){if(!this.busy)super.close();}
  onClose(){this.contentEl.empty();}
  private async run(task:()=>Promise<void>){
    if(this.busy)return;
    this.busy=this.contentEl.inert=true;
    try{await task();}catch(e){new Notice(String(e),9000);}
    finally{this.busy=this.contentEl.inert=false;}
  }
  private async draw(){
    const root=this.contentEl;
    root.empty();
    const header=root.createDiv("co-round-bar");
    header.createEl("h2",{text:"节点草稿箱",cls:"co-round-grow"});
    action(header,"刷新",()=>this.run(()=>this.draw()));
    root.createDiv({cls:"co-round-meta",text:"仅保存在本机。继续审核后需重新预览，确认写入成功后清除对应草稿。"});
    const list=root.createDiv("co-round-scroll"),rows:Row[]=[];
    try{
      for(const r of classDrafts(this.app))rows.push({
        title:r.form.title||r.form.ref.path,source:"Rust class",time:r.draft.updatedAt??0,drafts:{[r.path]:r.draft},
        original:[r.form.ref.url,r.form.note,r.form.detail,...r.notes.map(([line,text])=>"L"+line+" · "+text)].filter(Boolean).join("\n"),
        resume:()=>resumeClass(this.app,this.store,this.archives,r,this.openNode),
        remove:async()=>discardClassDraft(this.app,r)
      });
    }catch(e){list.createDiv({cls:"co-round-warning",text:String(e)});}
    // A vault without the Vim bridge still has a working class draft box.
    try{
      const session=this.reading();
      if(session){
        for(const {round,progress} of await session.list()){
          const drafts=progress.drafts;
          if(!drafts||!Object.keys(drafts).length)continue;
          rows.push({title:round.title,source:"Neovim",drafts,
            time:Math.max(...Object.values(drafts).map(d=>d.updatedAt??round.updatedAt)),
            resume:async()=>new ReadingInbox(this.app,session,round.id,()=>
              new DraftBox(this.app,this.store,this.archives,this.reading,this.openNode).open()).open(),
            remove:async()=>{
              const data=await session.load(round.id);
              if(JSON.stringify(data.progress.drafts)!==JSON.stringify(drafts))throw Error("草稿已变化，请刷新。");
              data.progress.drafts={};
              await session.save(data);
            }
          });
        }
        for(const text of session.errors)list.createDiv({cls:"co-round-warning",text});
      }
    }catch(e){list.createDiv({cls:"co-round-warning",text:String(e)});}
    if(!rows.length)list.createDiv({text:"暂无暂存草稿。在节点草稿工作台修改内容，或选择「暂存并退出」。"});
    for(const row of rows.sort((a,b)=>b.time-a.time)){
      const card=list.createDiv("co-round-card"),bar=card.createDiv("co-round-bar");
      bar.createSpan({cls:"co-round-badge",text:row.source});
      bar.createEl("strong",{cls:"co-round-grow",text:row.title});
      bar.createSpan({cls:"co-round-meta",text:new Date(row.time).toLocaleString()});
      for(const [path,draft] of Object.entries(row.drafts)){
        const pending=draft.ops.filter(op=>op.type==="pending");
        card.createDiv({cls:"co-round-meta",text:path+(pending.length?" · "+pending.length+" 条行批注待提交":"")});
        const text=draft.ops.flatMap(op=>op.type==="pending"?["L"+op.line+" · "+op.draft]:
          op.type==="edit"?[[op.fields.title,op.fields.note,op.fields.detail,...op.fields.notes.map(([line,text])=>"L"+line+" · "+text)].filter(Boolean).join("\n")]:[]);
        if(row.original)text.unshift(row.original);
        if(text.length){
          const detail=card.createEl("details");
          detail.createEl("summary",{text:"查看暂存内容"});
          detail.createDiv({cls:"co-draft-original",text:text.join("\n\n")});
        }
      }
      const actions=card.createDiv("co-round-bar");
      action(actions,"继续审核",()=>this.run(async()=>{await row.resume();super.close();}),"mod-cta");
      action(actions,"删除草稿",()=>ask(card,"删除此草稿及未提交的行批注？原稿和正式笔记将保留。","确认删除",
        ()=>this.run(async()=>{await row.remove();await this.draw();})));
    }
  }
}
