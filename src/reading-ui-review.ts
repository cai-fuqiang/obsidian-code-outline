import {scopeName,scopeOf,type ReviewScope} from "./reading-scope";
import {OutlineTree} from "./tree";
import {singleReview} from "./reading-single";
import {DraftWorkbench} from "./draft-workbench";
import {Notice} from "obsidian";
import {context,editor} from "./reading-ui-editor";
import {action,choices,diff} from "./reading-ui-parts";
import {filters,group,kinds,location,ReadingRows,type Row} from "./reading-ui-rows";
import type {Edit,RoundData} from "./reading-types";
import type {ReadingSession} from "./reading-session";

export class ReadingReview {
  private sourceContext=new Map<string,{ref:import("./source").Ref;position:import("./preview").PreviewPosition}>();
  private model=new ReadingRows(this.data);
  private readonly writable=this.data.round.status==="finished";
  private list=this.root.createDiv("co-round-list");
  private middle=this.root.createDiv("co-round-middle");
  private right=this.root.createDiv("co-round-right");
  private preview=this.root.createDiv("co-round-preview");
  private footer=this.root.createDiv("co-round-bar co-round-foot");
  private status=this.footer.createSpan({cls:"co-round-grow",attr:{"aria-live":"polite"}});
  private batch?:HTMLButtonElement;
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
  private listTop=0;
  private disposePage?:()=>void;
  dispose(){
    if(!this.disposePage)return;
    this.disposePage?.();this.disposePage=undefined;
    this.root.classList.remove("co-single-open");
    this.list.scrollTop=this.listTop;
  }
  private open(row:Row){
    const model=this.model;
    this.listTop=this.list.scrollTop;
    row=model.head(row);
    if(!this.writable||model.state(row)!=="未处理")return;
    this.dispose();this.closePreview();
    model.p.current=row.item.id;
    this.focused=row;
    for(const link of this.list.querySelectorAll<HTMLElement>(".co-round-link"))
      link.setAttribute("aria-current",String(link.dataset.source===row.item.id));
    this.root.classList.add("co-single-open");
    const queue=model.visible().filter(r=>model.head(r)===r&&model.state(r)==="未处理");
    if(!queue.includes(row))queue.unshift(row);
    this.disposePage=singleReview(this.root,this.session,model,row,{
      context:this.sourceContext,queue,
      persist:()=>{this.persist(false);return this.flush();},
      leave:op=>{
        const index=queue.indexOf(row);
        if(["advance","add"].includes(op))model.select([row],true);
        if(["later","ignore"].includes(op))model.select([row],false);
        this.persist(false);
        this.run(async()=>{
          this.dispose();this.rebuild(row.ids);await this.flush();
          if(op==="only"||op==="all"){
            await this.compare(op==="only"?{kind:"single",ids:row.ids}:scopeOf(this.data));
            return;
          }
          const rest=queue.slice(index+1);
          const judge=(r:Row)=>!model.selected(r)&&!model.safe(r);
          const next=op==="judge"?[...rest,...queue.slice(0,index)].find(judge):
            op==="advance"?rest.find(judge)??rest.find(r=>!model.selected(r)):
            op==="prev"?queue[index-1]:op==="next"?queue[index+1]:undefined;
          if(next)this.open(this.model.byId.get(next.item.id)!);
        });
      }
    });
  }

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
    const v2=this.data.round.format===2;
    if(v2){
      this.root.classList.add("co-cross-round");
      choices(bar,"阅读主题",[["","全部轮次"],...(this.data.rounds??[]).map(r=>[r.id,r.title] as [string,string])],p.topic??"",id=>{
        p.topic=id||undefined;this.changed();
      });
      this.batch=action(bar,"预览无冲突项",()=>{
        const rows=this.model.visible().filter(r=>this.model.safe(r));
        const scope=[...new Set(rows.flatMap(r=>r.ids))];
        this.run(()=>this.compare({kind:"safe",ids:scope}));
      },"mod-cta");
    }
    choices(bar,"筛选批注",(v2?[...filters,"需要判断","可批量确认","只读"]:filters).map(f=>[f,f]),p.filter||"全部",value=>{p.filter=value;this.changed();});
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
      if(v2)this.safe.hidden=true;
      action(this.footer,"取消全选",()=>{p.selected=[];this.changed();});
      this.combine=action(this.footer,"合并所选",()=>this.merge(this.model.rows.filter(r=>this.model.selected(r))));
      this.reviewNodes=action(this.footer,"审核节点",()=>{
        const rows=this.model.rows.filter(r=>this.model.selected(r));
        if(v2&&rows.length===1)this.open(rows[0]);
        else if(rows.length||!this.focused)this.run(()=>this.workbench());else this.open(this.focused);
      },"mod-cta");
      this.inspect=action(this.footer,"预览差异",()=>this.run(()=>this.compare(scopeOf(this.data))));
      this.write=action(this.footer,"写入所选",()=>this.run(()=>this.commit()),"mod-cta");
      this.write.disabled=true;if(v2)this.write.hidden=true;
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
    const todo=model.rows.filter(row=>row===model.head(row)&&row.ref&&!row.result&&!row.error&&
      (!row.item.record||model.state(row)==="未处理"));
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
        if(!this.pending)this.draw();
      }
    };
    for(let i=0;i<4;i++)void worker();
  }

  private closePreview(){
    if(this.write){this.write.disabled=true;if(this.data.round.format===2)this.write.hidden=true;}
    this.preview.empty();
    this.preview.hidden=true;
    this.middle.hidden=this.right.hidden=false;
  }
  private changed(){
    this.dispose();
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
    if(this.data.round.format===2&&model.state(row)==="未处理"&&row.ids.length===1){
      this.right.empty();
      const edit=model.edit(row);
      this.right.createEl("h3",{text:edit.mode==="update"?"审核修改":edit.node?"审核节点":"随手记"});
      const reason=model.warning(row);
      if(reason)this.right.createDiv({text:reason,cls:"co-round-warning"});
      if(edit.node)this.right.createDiv({text:[edit.node.title,edit.node.note,edit.node.detail].filter(Boolean).join("\n"),cls:"co-round-text"});
      this.right.createDiv({text:model.head(row).result?.path??"",cls:"co-round-meta"});
      action(this.right,"打开编辑页",()=>this.open(row),"mod-cta");
      action(this.right,"暂留",()=>update({state:"later"}));
      action(this.right,"忽略",()=>update({state:"ignored"}));
      return;
    }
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
    this.model.recheck();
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
    const v2=this.data.round.format===2;
    const section=(r:Row)=>{
      const state=model.state(r);
      if(state==="已写入")return "已处理";
      if(state==="忽略"||state==="暂留"||state==="已撤回")return "暂留与忽略";
      if(state!=="未处理"||!r.ref||r.error||r.result&&!r.result.target)return "暂不可写入";
      return model.safe(r)?"可批量确认":"需要判断";
    };
    if(v2&&!p.grouped){
      const order=["需要判断","可批量确认","暂不可写入","暂留与忽略","已处理"];
      visible.sort((a,b)=>order.indexOf(section(a))-order.indexOf(section(b)));
    }
    let last="";
    for(const row of visible){
      const {item}=row,head=model.head(row),key=group(head);
      if(v2&&!p.grouped&&section(row)!==last){
        last=section(row);
        const rows=visible.filter(r=>section(r)===last);
        const nodes=new Set(rows.map(r=>{
          const receipt=this.data.receipts[r.item.id],result=model.head(r).result;
          if(receipt)return receipt.path+"#"+receipt.blockId;
          return !result||result.mode==="block"?r.ids[0]:result.path+"#"+result.target+"#"+result.group;
        }));
        const notes=new Set(rows.map(r=>r.result?.path??this.data.receipts[r.item.id]?.path).filter(Boolean));
        this.list.createDiv({cls:"co-round-group",text:last+" · "+rows.length+" 条 · "+nodes.size+" 节点 · "+notes.size+" 篇"});
      }
      if(p.grouped&&key!==last){
        const title=this.list.createDiv("co-round-group");
        title.createSpan({text:key.replace(row.ref?.sha??"",row.ref?.sha.slice(0,8)??""),attr:{title:key}});
        if(this.writable&&!this.pending){
          const rows=groups.get(key)??[];
          if(rows.length){
            action(title,"选本组 "+rows.length,()=>{model.select(rows,true);this.changed();});
            action(title,"预览本组",()=>this.run(()=>this.compare({kind:"function",ids:rows.flatMap(r=>r.ids)})));
          }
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
        if(this.disposePage){
          this.run(async()=>{
            const previous=this.model.p.current;
            this.dispose();p.current=item.id;
            this.rebuild(previous?[previous]:[]);
            const next=this.model.byId.get(item.id);
            if(next)this.open(next);
          });
          return;
        }
        this.dispose();
        p.current=item.id;
        this.closePreview();
        this.persist();
        this.list.querySelector('[aria-current=true]')?.setAttribute("aria-current","false");
        open.setAttribute("aria-current","true");
        this.focused=row;
        this.detail(row);
        open.focus({preventScroll:true});
        if(!open.dataset.moving)this.open(row);
      },"co-round-link");
      if(this.writable&&state==="未处理"){
        const b=action(line,model.edit(row).node?"继续编辑":"建为子节点",()=>this.run(async()=>this.open(row)),"co-single-link");
        b.title="直接编辑本条";
      }
      open.onkeydown=e=>{
        if(e.key==="Enter"&&!e.isComposing){e.preventDefault();this.open(row);return;}
        if(e.key===" "&&this.writable){
          e.preventDefault();
          line.querySelector<HTMLInputElement>("input")?.click();
          this.list.querySelector<HTMLButtonElement>('[aria-current=true]')?.focus({preventScroll:true});
        }
        if(e.key!=="ArrowUp"&&e.key!=="ArrowDown")return;
        e.preventDefault();
        const links=[...this.list.querySelectorAll<HTMLButtonElement>(".co-round-link")];
        const next=links[links.indexOf(open)+(e.key==="ArrowDown"?1:-1)];
        if(next){next.dataset.moving="1";next.click();delete next.dataset.moving;}
        next?.scrollIntoView?.({block:"nearest"});
      };
      open.dataset.source=item.id;
      open.setAttribute("aria-current",String(row===current));
      open.createSpan({text:"#"+item.seq+"  "+location(row),cls:"co-round-meta"});
      const tag=state!=="未处理"?state:issue?"待确认":row.ids.length>1?"已合并":kinds[item.kind];
      open.createSpan({text:tag+" · "+(model.edit(row).node?.title||item.text),cls:issue&&state==="未处理"?"co-round-warning":""});
      open.title=issue||item.text;
      model.renderHierarchy(line,row,ids=>this.rebuild(ids));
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
    if(this.batch){
      const n=visible.filter(r=>model.safe(r)).length;
      this.batch.disabled=!!this.pending||!n;
      this.batch.textContent=this.pending?"正在核对…":"预览无冲突项 · "+n+" 条";
      if(this.reviewNodes)this.reviewNodes.textContent=selected.length>1?"整理整棵树":"审核节点";
    }
    if(this.inspect){
      this.inspect.disabled=!selected.length;
      this.inspect.hidden=false;
    }
    if(this.reviewNodes)this.reviewNodes.disabled=!selected.length&&(!this.focused||model.state(this.focused)!=="未处理");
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
  private scopeLabel(scope:ReviewScope,dependencies:string[]){
    const names=dependencies.map(id=>{const r=this.model.byId.get(id)!;return "#"+r.item.seq+" "+(this.model.edit(r).node?.title||r.item.text);});
    return (scope.kind==="single"&&scope.ids.length>1?"本合并组":scopeName[scope.kind])+" · "+scope.ids.length+" 条"+(names.length?" · 同时加入必要父级 "+names.join("、"):"");
  }
  async workbench(scope=scopeOf(this.data)){
    this.closePreview();
    const review=await this.session.workbench(this.data,scope);
    if(!this.root.isConnected)return;
    if(!review.seeds.length)throw Error(review.errors.join("\n")||"请先选择可归档的批注。");
    const cache=review.cache;
    const sources=new Map(this.data.items.map(item=>[item.id,"#"+item.seq+" · "+item.text]));
    new DraftWorkbench(this.session.app,this.session.store,{
      seeds:review.seeds,cache,sources,
      warnings:[this.scopeLabel(scope,review.dependencies),...review.errors.map(msg=>"本次跳过 · "+msg),
        ...review.retained.map(path=>"范围外暂存内容继续保留 · "+path)],
      persist:async()=>{
        review.sync();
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
  private async compare(scope:ReviewScope){
    if(Object.keys(this.data.progress.drafts??{}).length)return this.workbench(scope);
    this.closePreview();
    const {patches,errors,dependencies}=await this.session.preview(this.data,scope);
    if(!this.root.isConnected)return;
    this.openPreview();
    this.preview.createSpan({text:this.scopeLabel(scope,dependencies)+"  将写入 "+patches.length+" 篇 · "+patches.reduce((n,p)=>n+Object.keys(p.blocks).length,0)+" 条批注"});
    for(const text of errors)this.preview.createDiv({text:"本次跳过 · "+text,cls:"co-round-warning"});
    for(const patch of patches){
      const row=this.model.byId.get(Object.keys(patch.blocks)[0]);
      if(this.data.round.format===2){
        const before=new OutlineTree(patch.before),after=new OutlineTree(patch.after);
        const changes=this.preview.createEl("details");changes.open=true;
        changes.createEl("summary",{text:patch.path+" · "+Object.keys(patch.blocks).length+" 条来源"});
        for(const node of after.nodes){
          const e=node.entry,old=before.byId.get(e.id)?.entry;
          if(old&&!Object.values(patch.blocks).includes(e.id))continue;
          changes.createDiv({text:"　".repeat(node.depth)+(old?"更新 ":"＋ ")+e.title+" · L"+e.ref.start+" "+e.note});
        }
        if(patch.before===patch.after)changes.createDiv({text:"内容一致，仅记录已核对。"});
        for(const id of Object.keys(patch.blocks)){
          const source=this.model.byId.get(id)!,edit=this.model.edit(source);
          if(source.item.record?.content.important||edit.mode==="line"||patch.lines?.[id])
            changes.createDiv({text:"#"+source.item.seq+" · 重点、轮次及行批注的理解状态仅在本机保留。",cls:"co-round-meta"});
          if(edit.node?.wrap||edit.node?.relocated||edit.node?.base&&Object.entries(edit.node.base).some(([k,v])=>v&&!edit.node![k as keyof typeof edit.node]))
            changes.createDiv({text:"#"+source.item.seq+" · 请核对清空字段、范围或子树变化",cls:"co-round-warning"});
        }
      }
      diff(this.preview,patch,row?.ref);
    }
    if(this.batch){this.write!.hidden=false;this.write!.textContent="确认写入 "+patches.length+" 篇";}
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
