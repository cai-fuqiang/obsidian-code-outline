import {App,Notice} from "obsidian";
import {CodeOutlineModal} from "./modal-base";
import type {ReadingSession} from "./reading-session";
import type {RoundData} from "./reading-types";
import {action,ask} from "./reading-ui-parts";
import {ReadingReview} from "./reading-ui-review";
import {parseRef} from "./source";

const states={active:"阅读中",paused:"已暂停",finished:"已结束"};

export class ReadingInbox extends CodeOutlineModal {
  private view?:ReadingReview;
  private closed=false;
  private busy=false;
  constructor(app:App,private session:ReadingSession,private resume?:string,private drafts?:()=>void){super(app);}
  onOpen(){
    this.modalEl.addClass("co-round-dialog");
    this.contentEl.addClass("co-modal","co-inbox");
    this.run(async()=>{
      if(!this.resume)return this.home(true);
      await this.openRound(this.resume);
      if(!this.closed)await this.view?.workbench();
    });
  }
  onClose(){
    this.closed=true;
    this.view?.dispose();
    this.session.close();
    this.contentEl.empty();
  }
  private run(task:()=>Promise<void>){
    if(this.closed||this.busy)return;
    this.busy=this.contentEl.inert=true;
    this.contentEl.setAttribute("aria-busy","true");
    const work=async()=>{
      await this.view?.flush();
      if(!this.closed)await task();
    };
    void work().catch(e=>{
      new Notice(String(e),9000);
      if(!this.closed&&!this.contentEl.childElementCount)this.contentEl.createDiv({text:String(e)});
    }).finally(()=>{
      this.busy=this.contentEl.inert=false;
      this.contentEl.removeAttribute("aria-busy");
    });
  }
  private header(title:string,back=true){
    const root=this.contentEl;
    root.empty();
    this.view?.dispose();this.view=undefined;
    const bar=root.createDiv("co-round-bar");
    if(back)action(bar,"全部轮次",()=>this.run(()=>this.home()));
    bar.createEl("h2",{text:title,cls:"co-round-grow"});
    return bar;
  }
  private async home(initial=false){
    if(initial&&await this.session.hasQueue()){
      try{return await this.openRound("queue");}
      catch(e){new Notice(String(e),9000);}
    }
    const rounds=await this.session.list();
    if(this.closed)return;
    const bar=this.header("整理 Neovim 批注",false);
    action(bar,"刷新",()=>this.run(()=>this.home()));
    if(this.drafts)action(bar,"草稿箱",()=>{this.close();this.drafts?.();});
    action(bar,"查看旧草稿",()=>this.run(()=>this.legacy()));
    const list=this.contentEl.createDiv("co-round-scroll");
    for(const error of this.session.errors)list.createDiv({cls:"co-round-warning",text:error});
    if(!rounds.length)list.createDiv({text:"尚无阅读轮次。在 Neovim 按 <leader>cn 写下第一条批注，或查看旧草稿。"});
    for(const data of rounds){
      const {items,round,receipts,progress,issues}=data;
      const ignored=new Set(progress.merges.filter(ids=>progress.edits[ids[0]]?.state==="ignored").flat());
      const pending=items.filter(x=>!x.unavailable&&!x.withdrawn&&!receipts[x.id]&&!ignored.has(x.id)&&progress.edits[x.id]?.state!=="ignored");
      const repos=new Set(items.map(x=>parseRef(progress.edits[x.id]?.url||x.url||"")?.repo||"待定位"));
      const row=list.createDiv("co-round-card");
      const top=row.createDiv("co-round-bar");
      top.createSpan({text:states[round.status],cls:"co-round-badge"});
      const open=action(top,round.title,()=>this.run(()=>this.openRound(round.id)),"co-round-grow co-round-open");
      open.title=round.status==="finished"?"打开整理进度":"只读查看";
      if(Object.keys(progress.drafts??{}).length)top.createSpan({text:"有暂存草稿",cls:"co-round-badge"});
      top.createSpan({cls:"co-round-meta",text:round.format===2?"跨轮次":new Date(round.updatedAt).toLocaleString()});
      const meta=row.createDiv("co-round-bar");
      meta.createSpan({text:pending.length+" 条未处理 · "+pending.filter(x=>x.kind==="question").length+" 个疑问"});
      meta.createSpan({text:[...repos].join(" · "),cls:"co-round-grow co-round-meta"});
      if(round.format===2){
        for(const r of data.rounds??[]){
          const line=row.createDiv("co-round-bar");
          line.createSpan({text:r.title+" · "+states[r.status],cls:"co-round-meta"});
          if(r.status!=="finished")action(line,"结束阅读",()=>ask(line,"确认已退出该轮写入会话？","确认结束",()=>this.run(async()=>{
            await this.session.finishV2(r.id);await this.home();
          })));
        }
      }else{
      action(meta,"导出",()=>this.run(async()=>{new Notice("已导出至 "+await this.session.exportRound(round.id),12000);}));
      if(round.status==="finished"){
        action(meta,"清理",()=>ask(row,"永久删除本机这一轮的原稿、进度与回执，保留已写入的笔记。建议先导出。","确认清理",
          ()=>this.run(async()=>{await this.session.remove(round.id);await this.home();})));
      }else{
        action(meta,"结束阅读",()=>ask(row,"请先关闭对应的 Neovim 写入会话。结束后原稿只读，不会写入笔记。","确认结束",
          ()=>this.run(async()=>{await this.session.finish(round.id);await this.home();})));
      }
      }
      for(const text of issues)row.createDiv({text,cls:"co-round-warning"});
    }
    const foot=this.contentEl.createDiv("co-round-bar");
    foot.createSpan({text:"本机明文原稿 · "+this.session.directory,cls:"co-round-grow co-round-meta"});
    action(foot,"复制目录",()=>this.run(async()=>{await navigator.clipboard.writeText(this.session.directory);new Notice("已复制原稿目录");}));
  }
  private async legacy(){
    const items=await this.session.legacy();
    if(this.closed)return;
    this.header("查看旧草稿 · "+items.length+" 项");
    const list=this.contentEl.createDiv("co-round-scroll");
    list.createDiv({text:"只复制勾选的原稿，旧文件保持原样。中断的投递可能已写入，请在整理时核对笔记。"});
    const selected=new Set<string>();
    for(const item of items){
      const row=list.createDiv("co-round-card");
      const line=row.createEl("label",{cls:"co-round-bar"});
      const check=line.createEl("input",{type:"checkbox"});
      check.disabled=!item.importable;
      check.onchange=()=>{
        if(check.checked)selected.add(item.key);else selected.delete(item.key);
        update();
      };
      line.createSpan({text:item.status,cls:item.needsReview?"co-round-warning":"co-round-badge"});
      line.createSpan({text:item.text});
      if(item.url)row.createDiv({text:item.url,cls:"co-round-meta"});
      row.createDiv({text:item.files.join(" · "),cls:"co-round-meta"});
    }
    const bar=this.contentEl.createDiv("co-round-bar");
    const summary=bar.createSpan("co-round-grow");
    const submit=action(bar,"导入本机收件箱",()=>this.run(async()=>{
      const n=await this.session.importLegacy([...selected]);
      new Notice("已导入 "+n+" 条原稿，未修改笔记。");
      await this.home();
    }),"mod-cta");
    function update(){submit.disabled=!selected.size;summary.textContent="已选 "+selected.size+" 条";}
    update();
  }
  private async openRound(id:string){
    const data=await this.session.load(id);
    if(this.closed)return;
    this.render(data);
  }
  private render(data:RoundData){
    const {round}=data;
    const header=this.header(round.title);
    header.createSpan({text:states[round.status],cls:"co-round-badge"});
    action(header,"刷新",()=>this.run(()=>this.openRound(round.id)));
    const body=this.contentEl.createDiv("co-round-view");
    this.view=new ReadingReview(body,this.session,data,task=>this.run(task),()=>this.openRound(round.id),()=>this.close());
    this.view.show();
  }
}
