import {DraftWorkbench} from "./draft-workbench";
import {Notice} from "obsidian";
import {context,editor} from "./reading-ui-editor";
import {action,choices,diff} from "./reading-ui-parts";
import {filters,group,kinds,location,ReadingRows,type Row} from "./reading-ui-rows";
import type {Edit,RoundData} from "./reading-types";
import type {ReadingSession} from "./reading-session";

export class ReadingReview {
  private model=new ReadingRows(this.data);
  private readonly writable=this.data.round.status==="finished";
  private list=this.root.createDiv("co-round-list");
  private middle=this.root.createDiv("co-round-middle");
  private right=this.root.createDiv("co-round-right");
  private preview=this.root.createDiv("co-round-preview");
  private footer=this.root.createDiv("co-round-bar co-round-foot");
  private status=this.footer.createSpan({cls:"co-round-grow",attr:{"aria-live":"polite"}});
  private combine?:HTMLButtonElement;
  private inspect?:HTMLButtonElement;
  private reviewNodes?:HTMLButtonElement;
  private write?:HTMLButtonElement;
  private safe?:HTMLButtonElement;
  private report?:HTMLButtonElement;
  private saving=Promise.resolve();
  private dirty=false;
  private failure="";
  private pending=0;
  private focused?:Row;

  constructor(private root:HTMLElement,private session:ReadingSession,private data:RoundData,
    private run:(task:()=>Promise<void>)=>void,private reload:()=>Promise<void>,private exit?:()=>void){}

  show(){
    const {p}=this.model;
    const bar=this.root.createDiv("co-round-bar co-round-tools");
    this.root.prepend(bar);
    this.preview.hidden=true;
    const mode=action(bar,p.grouped?"阅读顺序":"按函数归组",()=>{
      p.grouped=!p.grouped;
      mode.textContent=p.grouped?"阅读顺序":"按函数归组";
      this.changed();
    });
    choices(bar,"筛选批注",filters.map(f=>[f,f]),p.filter||"全部",value=>{p.filter=value;this.changed();});
    const search=bar.createEl("input",{type:"search",value:p.query??"",cls:"co-round-grow",
      attr:{placeholder:"搜索批注、文件或函数","aria-label":"搜索批注"}});
    search.oninput=()=>{p.query=search.value;this.changed();};
    if(this.writable){
      this.report=action(bar,"预览阅读记录",()=>this.run(()=>this.record()));
      this.safe=action(this.footer,"选中无冲突项",()=>{
        this.model.select(this.model.visible().filter(r=>this.model.safe(r)),true);
        this.changed();
      });
      this.safe.title="添加当前筛选结果中无需人工核对的条目";
      action(this.footer,"取消全选",()=>{p.selected=[];this.changed();});
      this.combine=action(this.footer,"合并所选",()=>this.merge(this.model.rows.filter(r=>this.model.selected(r))));
      this.reviewNodes=action(this.footer,"审核节点",()=>this.run(()=>this.workbench()),"mod-cta");
      this.inspect=action(this.footer,"预览差异",()=>this.run(()=>Object.keys(this.model.p.drafts||{}).length?this.workbench():this.compare()));
      this.write=action(this.footer,"写入所选",()=>this.run(()=>this.commit()),"mod-cta");
      this.write.disabled=true;
    }
    if(this.data.issues.length){
      const issue=bar.createEl("details",{cls:"co-round-warning"});
      issue.createEl("summary",{text:"需核对 "+this.data.issues.length+" 项"});
      for(const text of this.data.issues)issue.createDiv({text});
    }
    this.collect();
  }

  // Serialize local progress snapshots. A keystroke arriving during fsync
  // schedules one more snapshot of the latest text, even if the modal closes.
  private persist(notify=true){
    if(!this.writable)return;
    this.dirty=true;
    this.saving=this.saving.then(async()=>{
      if(!this.dirty)return;
      this.dirty=false;
      try{await this.session.save(this.data);this.failure="";}
      catch(e){this.failure="未保存整理进度 · "+String(e);if(notify)new Notice(this.failure,9000);}
    });
  }
  async flush(){
    if(this.failure)this.persist();
    await this.saving;
    if(this.failure)throw Error(this.failure);
  }

  private collect(){
    const model=this.model,current=model.p.current;
    const todo=model.rows.filter(row=>row===model.head(row)&&row.ref&&!row.result&&!row.error);
    const focus=model.byId.get(current??"");
    const first=focus?todo.indexOf(model.head(focus)):-1;
    if(first>0)todo.unshift(...todo.splice(first,1));
    this.pending=todo.length;
    this.draw();
    const worker=async()=>{
      while(todo.length&&this.root.isConnected&&this.model===model){
        const row=todo.shift()!;
        try{row.result=await this.session.suggest(this.data,row.ids);}
        catch(e){row.error=String(e);}
        if(!this.root.isConnected||this.model!==model)return;
        this.pending--;
        const active=this.focused;
        if(active&&model.head(active)===row&&this.preview.hidden)this.detail(active);
        if(!this.pending)this.draw(false);
      }
    };
    for(let i=0;i<4;i++)void worker();
  }

  private closePreview(){
    if(this.write)this.write.disabled=true;
    this.preview.empty();
    this.preview.hidden=true;
    this.middle.hidden=this.right.hidden=false;
  }
  private changed(){
    this.closePreview();
    this.persist();
    this.draw();
  }
  private rebuild(ids:string[]){
    this.closePreview();
    this.persist();
    const prior=this.model;
    this.model=new ReadingRows(this.data);
    for(const row of this.model.rows){
      if(!ids.includes(row.item.id))row.result=prior.byId.get(row.item.id)?.result;
    }
    this.collect();
  }
  private merge(rows:Row[]){
    if(this.model.combine(rows))this.rebuild(rows.map(row=>row.item.id));
  }
  private detail(row:Row){
    const model=this.model,{p}=model;
    context(this.middle,model,row);
    const update=(patch:Edit,recheck=false)=>{
      p.edits[row.ids[0]]={...model.edit(row),...patch};
      if(patch.state||patch.url)model.select([row],false);
      if(recheck)this.rebuild(row.ids);
      else if("text" in patch){
        this.closePreview();
        this.persist();
        this.summary(model.visible());
      }else this.changed();
    };
    editor(this.right,model,row,{
      update,
      merge:rows=>this.merge(rows),
      split:()=>{model.split(row);this.rebuild(row.ids);},
      review:()=>{
        for(const id of row.ids)p.edits[id]={...p.edits[id],reviewed:true};
        this.changed();
      },
      resolve:()=>this.run(async()=>{await this.session.resolve(this.data,row.item.id);await this.reload();})
    });
  }
  private draw(refreshDetail=true){
    const model=this.model,{p}=model,visible=model.visible();
    const current=visible.find(r=>r.item.id===p.current)??visible[0];
    const previous=this.focused;
    this.focused=current;
    const scroll=this.list.scrollTop;
    this.list.empty();
    const groups=new Map<string,Row[]>();
    if(p.grouped&&this.writable&&!this.pending)for(const row of visible){
      if(!model.safe(row))continue;
      const key=group(model.head(row)),list=groups.get(key)??[];
      list.push(row);groups.set(key,list);
    }
    let last="";
    for(const row of visible){
      const {item}=row,head=model.head(row),key=group(head);
      if(p.grouped&&key!==last){
        const title=this.list.createDiv("co-round-group");
        title.createSpan({text:key.replace(row.ref?.sha??"",row.ref?.sha.slice(0,8)??""),attr:{title:key}});
        if(this.writable&&!this.pending){
          const rows=groups.get(key)??[];
          if(rows.length)action(title,"选本组 "+rows.length,()=>{model.select(rows,true);this.changed();});
        }
        last=key;
      }
      const line=this.list.createDiv("co-round-row");
      const state=model.state(row),issue=model.warning(row);
      if(this.writable){
        const check=line.createEl("input",{type:"checkbox",attr:{"aria-label":"选择第 "+item.seq+" 条"}});
        check.checked=model.selected(row);
        check.disabled=state!=="未处理"||!row.ref||model.check(row);
        check.onchange=()=>{
          model.select([row],check.checked);
          this.changed();
          this.list.querySelector<HTMLInputElement>('input[aria-label="选择第 '+item.seq+' 条"]')?.focus({preventScroll:true});
        };
      }
      const open=action(line,"",()=>{
        p.current=item.id;
        this.closePreview();
        this.persist();
        this.list.querySelector('[aria-current=true]')?.setAttribute("aria-current","false");
        open.setAttribute("aria-current","true");
        this.focused=row;
        this.detail(row);
        open.focus({preventScroll:true});
      },"co-round-link");
      open.onkeydown=e=>{
        if(e.key===" "&&this.writable){
          e.preventDefault();
          line.querySelector<HTMLInputElement>("input")?.click();
          this.list.querySelector<HTMLButtonElement>('[aria-current=true]')?.focus({preventScroll:true});
        }
        if(e.key!=="ArrowUp"&&e.key!=="ArrowDown")return;
        e.preventDefault();
        const links=[...this.list.querySelectorAll<HTMLButtonElement>(".co-round-link")];
        const next=links[links.indexOf(open)+(e.key==="ArrowDown"?1:-1)];
        next?.click();
        next?.scrollIntoView?.({block:"nearest"});
      };
      open.setAttribute("aria-current",String(row===current));
      open.createSpan({text:"#"+item.seq+"  "+location(row),cls:"co-round-meta"});
      const tag=state!=="未处理"?state:issue?"待确认":row.ids.length>1?"已合并":kinds[item.kind];
      open.createSpan({text:tag+" · "+item.text,cls:issue&&state==="未处理"?"co-round-warning":""});
      open.title=issue||item.text;
    }
    if(!visible.length)this.list.createDiv({text:"没有匹配的批注。"});
    this.list.scrollTop=scroll;
    if(this.preview.hidden){
      if(!current){this.middle.empty();this.right.empty();}
      else if(refreshDetail||previous!==current)this.detail(current);
    }
    this.summary(visible);
  }
  private summary(visible:Row[]){
    const model=this.model;
    const selected=model.rows.filter(r=>model.selected(r));
    const paths=new Set(selected.map(r=>model.head(r).result?.path).filter(Boolean));
    const count=model.rows.filter(r=>model.state(r)==="写入中断"||model.state(r)==="未处理"&&model.warning(r)).length;
    const merged=model.singleMerge(selected);
    if(this.combine){
      const reason=model.mergeReason(selected);
      this.combine.disabled=!!reason;
      this.combine.title=reason||"按阅读顺序合成一份整理稿，保留原始批注。";
    }
    this.status.textContent=visible.length+"/"+model.rows.length+" 条"+(this.writable?
      " · 已选 "+selected.length+" 条"+(merged?"（已合并为 1 组）":"")+" · "+paths.size+" 篇 · 待确认 "+count:" · 只读")+(this.pending?" · 核对中":"");
    if(this.inspect){
      this.inspect.disabled=!selected.length;
      this.inspect.hidden=!!Object.keys(this.model.p.drafts||{}).length;
    }
    if(this.reviewNodes)this.reviewNodes.disabled=!selected.length;
    if(this.report)this.report.disabled=!!this.pending;
    if(this.safe)this.safe.disabled=!!this.pending||!visible.some(r=>model.safe(r));
  }
  private openPreview(){
    this.closePreview();
    this.preview.hidden=false;
    this.middle.hidden=this.right.hidden=true;
    action(this.preview,"返回整理",()=>{
      this.closePreview();
      if(this.focused)this.detail(this.focused);
    });
  }
  async workbench(){
    this.closePreview();
    const review=await this.session.workbench(this.data);
    if(!this.root.isConnected)return;
    if(!review.seeds.length)throw Error(review.errors.join("\n")||"请先选择可归档的批注。");
    const cache=this.data.progress.drafts??{};
    const sources=new Map(this.data.items.map(item=>[item.id,"#"+item.seq+" · "+item.text]));
    new DraftWorkbench(this.session.app,this.session.store,{
      seeds:review.seeds,warnings:review.errors.map(msg=>"本次跳过 · "+msg),cache,sources,
      persist:async()=>{
        this.data.progress.drafts=cache;
        this.persist(false);
        this.summary(this.model.visible());
        await this.saving;
        if(this.failure)throw Error(this.failure);
      },
      exit:()=>this.exit?.(),
      prepare:async results=>{await this.flush();review.prepare(results);},
      write:async()=>{const messages=await this.session.confirm(this.data);new Notice(messages.join("\n"),10000);},
      done:()=>this.run(()=>this.reload())
    }).open();
  }
  private async compare(){
    this.closePreview();
    const {patches,errors}=await this.session.preview(this.data);
    if(!this.root.isConnected)return;
    this.openPreview();
    this.preview.createSpan({text:"  将写入 "+patches.length+" 篇 · "+patches.reduce((n,p)=>n+Object.keys(p.blocks).length,0)+" 条批注"});
    for(const text of errors)this.preview.createDiv({text:"本次跳过 · "+text,cls:"co-round-warning"});
    for(const patch of patches){
      const row=this.model.byId.get(Object.keys(patch.blocks)[0]);
      diff(this.preview,patch,row?.ref);
    }
    this.write!.disabled=!patches.length;
  }
  private async commit(){
    if(this.write?.disabled||this.preview.hidden||!this.root.isConnected)return;
    this.closePreview();
    const messages=await this.session.confirm(this.data);
    new Notice(messages.join("\n"),10000);
    await this.reload();
  }
  private async record(){
    this.closePreview();
    const {path,text}=this.session.record(this.data);
    this.openPreview();
    const panel=this.preview;
    panel.createEl("h3",{text:path});
    panel.createDiv({text:"独立新建阅读记录，不改来源笔记和收件箱。"});
    panel.createEl("pre",{text});
    action(panel,"新建阅读记录",()=>this.run(async()=>{
      this.closePreview();
      await this.session.createRecord(this.data);
      new Notice("已新建 "+path);
    }),"mod-cta");
  }
}
