import {Notice,setIcon,type App} from "obsidian";
import {fillStatusSelect,type AnalysisStatus} from "./analysis-state";
import {encodeAnnotation} from "./annotations";
import {enclosing} from "./archive";
import {parseRange} from "./declaration-picker";
import {proseEditor} from "./field-access";
import {kinds,kindSelector,type Kind} from "./kinds";
import {CodeOutlineModal} from "./modal-base";
import {nodeTextFields,styleControls} from "./node-controls";
import {NodeDraft,type DraftResult,type DraftSeed,type SavedDraft,type PendingOp} from "./node-draft";
import {renderPreview} from "./preview";
import {contains,label} from "./ranges";
import {action,ask,diff} from "./reading-ui-parts";
import {shortRustTitles} from "./rust-titles";
import {parseRef,type Ref,type SourceStore} from "./source";
import type {Move} from "./tree";

export type DraftCache=Record<string,SavedDraft>;
type Options={
  seeds:DraftSeed[];cache:DraftCache;warnings?:string[];sources?:Map<string,string>;
  persist?:()=>Promise<void>;exit?:()=>void;prepare?:(results:DraftResult[])=>Promise<void>;
  write:(results:DraftResult[])=>Promise<void>;done:()=>void;
};
type Point={book:NodeDraft;state:ReturnType<NodeDraft["checkpoint"]>;id:string;folds:Set<string>};
type Row=NodeDraft["rows"][number];

export class DraftWorkbench extends CodeOutlineModal {
  private books:NodeDraft[];
  private book:NodeDraft;
  private id:string;
  private folds=new Set<string>();
  private undo:Point[]=[];
  private redo:Point[]=[];
  private field="";
  private list!:HTMLElement;
  private source!:HTMLElement;
  private fields!:HTMLElement;
  private panel!:HTMLElement;
  private notice!:HTMLElement;
  private query!:HTMLInputElement;
  private back!:HTMLButtonElement;
  private forward!:HTMLButtonElement;
  private previousNode!:HTMLButtonElement;
  private nextNode!:HTMLButtonElement;
  private position!:HTMLElement;
  private inspect!:HTMLButtonElement;
  private confirmWrite!:HTMLButtonElement;
  private status!:HTMLElement;
  private pending=new Map<string,PendingOp>();
  private indicator!:HTMLElement;
  private saving?:Promise<void>;
  private failed=false;
  private dispose?:()=>void;
  private ready?:DraftResult[];
  private busy=false;
  private finished=false;
  private drag?:{book:NodeDraft;id:string};
  private issues=new Map<NodeDraft,SavedDraft["ops"]>();
  constructor(app:App,private store:SourceStore,private opt:Options){
    super(app);
    let focus:{book:NodeDraft;id:string;at:number}|undefined;
    this.books=opt.seeds.map(seed=>{
      const book=new NodeDraft(seed),saved=opt.cache[seed.path];
      if(saved){
        const lost=book.resume(saved,(id,item)=>{
          const key=seed.path+"#"+id;
          if(this.pending.has(key))throw Error("已有未提交的行批注。");
          this.pending.set(key,{...item,type:"pending",id,file:book.node(id).entry.ref.url.split("#")[0]});
        },id=>{
          const at=saved.updatedAt??0;
          if(!focus||at>focus.at)focus={book,id,at};
        });
        if(lost.length)this.issues.set(book,lost);
      }
      return book;
    });
    this.book=focus?.book??this.books[0];
    this.id=focus?.id||this.book.seed.root||[...this.book.targets][0];
  }
  onOpen(){
    this.modalEl.addClass("co-draft-dialog");
    const root=this.contentEl;
    root.addClass("co-modal","co-workbench");
    const header=root.createDiv("co-draft-bar");
    header.createEl("h2",{text:"节点草稿工作台"});
    this.back=action(header,"撤销",()=>this.history(false));
    this.forward=action(header,"重做",()=>this.history(true));
    this.previousNode=action(header,"上一项",()=>this.step(-1));
    this.position=header.createSpan({cls:"co-draft-position",attr:{"aria-live":"polite"}});
    this.nextNode=action(header,"下一项",()=>this.step(1));
    this.notice=root.createDiv({cls:"co-draft-notice",attr:{"aria-live":"polite"}});
    const grid=root.createDiv("co-draft-grid"),left=grid.createDiv("co-draft-left");
    const top=left.createDiv("co-draft-bar");
    top.createEl("strong",{text:"待写入节点"});
    action(top,"＋ 添加",()=>this.create("top")).title="在所选笔记添加函数或代码片段";
    this.query=left.createEl("input",{type:"search",attr:{placeholder:"搜索标题、路径、简注或行号","aria-label":"搜索草稿"}});
    this.query.oninput=()=>this.draw();
    this.list=left.createDiv("co-draft-list");
    this.source=grid.createDiv("co-editor-source");
    this.fields=grid.createDiv("co-editor-fields");
    this.panel=grid.createDiv("co-draft-diff");
    this.panel.hidden=true;
    const footer=root.createDiv("co-draft-bar co-draft-foot");
    this.status=footer.createSpan({attr:{"aria-live":"polite"}});
    this.indicator=footer.createSpan({cls:"co-draft-save",attr:{role:"status"}});
    this.indicator.textContent=Object.keys(this.opt.cache).length?"已暂存":"";
    action(footer,"返回",()=>this.close());
    if(this.opt.persist)action(footer,"暂存并退出",()=>this.run(async()=>{
      this.changed(true);
      await this.saving;
      if(this.failed)return;
      super.close();
      this.opt.exit?.();
      new Notice("已暂存。可从命令面板打开「节点草稿箱」继续审核。");
    }));
    this.inspect=action(footer,"预览差异",()=>this.run(()=>this.preview()));
    this.confirmWrite=action(footer,"确认写入",()=>this.run(()=>this.commit()),"mod-cta");
    root.onkeydown=e=>{
      if(e.isComposing||!(e.metaKey||e.ctrlKey)||e.key.toLowerCase()!=="z"||
        (e.target as Element).closest("input,textarea,[contenteditable=true]"))return;
      e.preventDefault();e.stopPropagation();this.history(e.shiftKey);
    };
    this.render();
  }
  close(){
    if(this.busy&&!this.finished)return;
    if(!this.finished&&this.opt.persist){
      if(this.saving){
        void this.run(async()=>{await this.saving;if(!this.failed)super.close();});
        return;
      }
      if(this.failed){
        ask(this.notice,"最新修改未保存。可点「暂存并退出」重试。","放弃未保存的修改",()=>super.close());
        return;
      }
    }
    super.close();
  }
  onClose(){this.dispose?.();this.contentEl.empty();}
  private error(e:unknown){new Notice(e instanceof Error?e.message:String(e),6500);}
  private async run(task:()=>Promise<void>){
    if(this.busy)return;
    this.busy=this.contentEl.inert=true;
    try{await task();}catch(e){this.error(e);}
    finally{this.busy=this.contentEl.inert=false;}
  }
  private get key(){return this.book.seed.path+"#"+this.id;}
  private point():Point{return {book:this.book,id:this.id,folds:new Set(this.folds),state:this.book.checkpoint()};}
  private history(forward:boolean){
    const from=forward?this.redo:this.undo,to=forward?this.undo:this.redo;
    const p=from.pop();
    if(!p)return;
    if(!this.validLines(p.book,p.state)){from.push(p);return;}
    to.push({...this.point(),book:p.book,state:p.book.checkpoint(),id:p.book===this.book?this.id:p.id});
    this.book=p.book;this.book.restore(p.state);this.id=p.id;this.folds=p.folds;
    if(!this.book.tree.byId.has(this.id))this.id=[...this.book.targets][0];
    this.changed();this.render();
  }
  private lines(d:NodeDraft){
    return [...this.pending].flatMap(([key,op])=>key===d.seed.path+"#"+op.id?[op]:[]);
  }
  private validLines(d:NodeDraft,state=d.checkpoint()){
    const current=d.checkpoint();
    d.restore(state);
    const lost=this.lines(d).find(op=>!d.canResumeLine(op.id,op));
    d.restore(current);
    if(lost)this.error("此操作将移除未提交的行批注，请先保存或取消 L"+lost.line+"。");
    return !lost;
  }
  private snapshot(d:NodeDraft){
    return {...d.save(this.lines(d),d===this.book?this.id:undefined),updatedAt:Date.now()};
  }
  private persist(){
    if(!this.opt.persist)return;
    this.indicator.textContent="保存中…";this.failed=false;
    this.indicator.classList.remove("is-error");
    const saved=this.opt.persist().then(()=>{
      if(this.saving!==saved)return;
      this.indicator.textContent=Object.keys(this.opt.cache).length?"已暂存":"";
    }).catch(error=>{
      if(this.saving!==saved)return;
      this.failed=true;
      this.indicator.textContent="保存失败";
      this.indicator.classList.add("is-error");
      this.error(error);
    }).finally(()=>{if(this.saving===saved)this.saving=undefined;});
    this.saving=saved;
  }
  private changed(force=false){
    const d=this.book;
    if(!this.issues.has(d)){
      if(force||d.changes||this.lines(d).length)this.opt.cache[d.seed.path]=this.snapshot(d);
      else delete this.opt.cache[d.seed.path];
    }
    this.persist();
    this.resetPreview();
  }
  private update(fn:(join:boolean)=>void,field="",refresh=true){
    if(this.issues.has(this.book)){this.error("请先处理未匹配的草稿。");return;}
    const before=this.point(),join=!!field&&this.field===field;
    try{fn(join);}catch(e){this.error(e);return;}
    if(before.state===this.book.checkpoint())return;
    if(!this.validLines(this.book)){
      this.book.restore(before.state);this.id=before.id;return;
    }
    if(!join)this.undo.push(before);
    this.field=field;this.redo=[];
    this.changed();
    if(refresh)this.render();
    else if(!field||this.query.value||field==="title")this.draw();
    else{
      this.back.disabled=!this.undo.length;this.forward.disabled=true;
      if(field==="note"){
        const caption=this.list.querySelector("button[aria-current=true] small");
        const e=this.book.value(this.id);
        if(caption)caption.textContent=[this.tag(this.book,this.id),label(e.ref),e.note].filter(Boolean).join(" · ");
      }
    }
  }
  private resetPreview(){
    this.ready=undefined;
    this.confirmWrite.hidden=this.confirmWrite.disabled=true;
    this.inspect.classList.add("mod-cta");
    this.panel.hidden=true;this.panel.empty();this.inspect.textContent="预览差异";
    this.source.hidden=this.fields.hidden=false;
  }
  private focus(book:NodeDraft,id:string){
    this.book=book;this.id=id;
    for(let p=book.node(id).parent;p;p=p.parent)this.folds.delete(book.seed.path+"#"+p.entry.id);
    this.render();
  }
  private step(by:1|-1){
    const rows=this.books.flatMap(book=>book.rows.filter(n=>book.editable(n.entry.id)&&!book.disabled(n)).map(n=>({book,id:n.entry.id})));
    const i=rows.findIndex(r=>r.id===this.id&&r.book===this.book);
    if(!rows.length||rows.length===1&&i===0)return;
    const index=i<0?(by===1?0:rows.length-1):(i+by+rows.length)%rows.length;
    this.query.value="";this.focus(rows[index].book,rows[index].id);
  }
  private move(book:NodeDraft,id:string,move:Move){
    const row=book.node(id);
    const commit=()=>{
      if(this.book!==book||this.id!==id)this.focus(book,id);
      this.update(()=>{
        book.apply({type:"move",id,move});
        for(let p=book.node(id).parent;p;p=p.parent)this.folds.delete(book.seed.path+"#"+p.entry.id);
      });
      this.list.querySelector<HTMLElement>('[aria-current="true"]')?.focus({preventScroll:true});
    };
    if(row.count&&book.before.byId.has(id)){
      const names=book.tree.nodes.slice(row.index+1,row.index+row.count+1).map(n=>book.value(n.entry.id).title);
      ask(this.notice,"同时移动 "+names.join("、"),"移动子树",commit);
    }else commit();
  }
  private grip(line:HTMLElement,d:NodeDraft,n:Row){
    const id=n.entry.id;
    const grip=action(line,"",()=>this.menu(d,n),"co-draft-grip");
    setIcon(grip,"grip-vertical");
    grip.title="节点操作 · 拖动排序 · Shift 跨层级";
    grip.setAttribute("aria-label","节点操作 "+n.entry.title);
    grip.draggable=d.editable(id)&&!d.disabled(n)&&id!==d.seed.root&&!d.seed.restricted;
    grip.ondragstart=e=>{
      if(!grip.draggable||!e.dataTransfer)return;
      this.drag={book:d,id};e.dataTransfer.effectAllowed="move";e.dataTransfer.setData("application/x-code-outline-draft",id);
    };
    grip.ondragend=()=>{this.drag=undefined;this.clearDrop();};
    const drop=(e:DragEvent)=>{
      const drag=this.drag;
      if(!drag)return;
      e.preventDefault();this.clearDrop();
      const box=line.getBoundingClientRect(),y=(e.clientY-box.top)/Math.max(box.height,1);
      const move:Move={type:e.shiftKey&&y>=.25&&y<=.75?"inside":y<.5?"before":"after",target:id,cross:e.shiftKey};
      try{
        if(drag.book!==d)throw Error("不能跨笔记移动。");
        d.destination(drag.id,move);
        if(e.dataTransfer)e.dataTransfer.dropEffect="move";
        if(e.type==="drop")this.move(d,drag.id,move);
        else line.dataset.coDrop=move.type;
      }catch(err){
        if(e.dataTransfer)e.dataTransfer.dropEffect="none";
        this.status.textContent=err instanceof Error?err.message:String(err);
      }
    };
    line.ondragover=drop;line.ondrop=drop;line.ondragleave=()=>delete line.dataset.coDrop;
    line.oncontextmenu=e=>{e.preventDefault();this.menu(d,n);};
    line.onkeydown=e=>{
      if(e.isComposing||!grip.draggable)return;
      const type=e.altKey&&e.key==="ArrowUp"?"up":e.altKey&&e.key==="ArrowDown"?"down":
        e.target===grip&&e.key==="Tab"?(e.shiftKey?"outdent":"indent"):undefined;
      if(type){e.preventDefault();this.move(d,id,{type});}
    };
  }
  private clearDrop(){
    this.list.querySelectorAll<HTMLElement>("[data-co-drop]").forEach(el=>delete el.dataset.coDrop);
  }
  private tag(d:NodeDraft,id:string){
    const kind=d.node(id).entry.kind;
    const change=!d.editable(id)?"已有":d.before.byId.has(id)?"更新":"新增";
    const line=this.pending.get(d.seed.path+"#"+id);
    return (line?"L"+line.line+" 待提交 · ":"")+change+" · "+(kind?kinds[kind].label:"普通节点");
  }
  private draw(){
    const pos=this.list.scrollTop,q=this.query.value.trim().toLowerCase();
    this.list.empty();
    this.back.disabled=!this.undo.length;this.forward.disabled=!this.redo.length;
    let count=0,current=0;
    for(const d of this.books){
      const path=d.seed.path;
      this.list.createDiv({cls:"co-draft-path",text:path});
      const rows=d.rows.map(n=>({n,entry:d.value(n.entry.id),parent:n.parent?.entry.id||n.block,owner:n.parent&&d.value(n.parent.entry.id)}));
      const titles=shortRustTitles(rows);
      let block="";
      for(const {n,entry:e} of rows){
        const id=e.id,key=path+"#"+id,selected=this.key===key,editable=d.editable(id),off=d.disabled(n);
        if(editable&&!off){
          count++;
          if(selected)current=count;
        }
        if(q&&![e.title,e.note,e.ref.path,label(e.ref),path].join(" ").toLowerCase().includes(q))continue;
        let hidden=false;
        if(!q)for(let p=n.parent;p;p=p.parent)if(this.folds.has(path+"#"+p.entry.id)){hidden=true;break;}
        if(hidden)continue;
        const line=this.list.createDiv("co-draft-row");
        if(block!==n.block){line.addClass("is-first");block=n.block;}
        line.classList.toggle("is-active",selected);line.classList.toggle("is-off",off);
        line.style.paddingInlineStart=Math.min(8,n.depth)*12+"px";
        this.grip(line,d,n);
        const fold=action(line,n.count?(this.folds.has(key)?"▸":"▾"):"",()=>{
          if(this.folds.has(key))this.folds.delete(key);else this.folds.add(key);
          this.draw();
        },"co-draft-fold");
        fold.disabled=!n.count;fold.title="展开或折叠子树";
        if(d.auto(id)&&id!==d.seed.root){
          const check=line.createEl("input",{type:"checkbox",attr:{"aria-label":"写入 "+e.title}});
          check.checked=!off;check.disabled=off&&!d.checkpoint().off.has(id);
          check.onchange=()=>{
            check.checked=!off;
            const apply=()=>{
              if(this.book!==d||this.id!==id)this.focus(d,id);
              this.update(()=>d.apply({type:"toggle",id}));
            };
            if(!off&&n.count&&!d.before.byId.has(id))ask(this.notice,"同时排除 "+n.count+" 个子节点，重新勾选可恢复。","排除子树",apply);
            else apply();
          };
        }
        const button=action(line,"",()=>this.focus(d,id),"co-draft-name");
        button.setAttribute("aria-current",String(selected));button.title=e.title+" · "+e.ref.path+" "+label(e.ref);
        button.createSpan({text:titles.get(e)||e.title||"未命名"});
        const tag=this.tag(d,id);
        button.createEl("small",{text:[tag,label(e.ref),e.note].filter(Boolean).join(" · ")});
      }
    }
    this.list.scrollTop=pos;
    this.previousNode.hidden=count<2;
    this.nextNode.hidden=!count||count===1&&current===1;
    this.nextNode.textContent=count===1&&!current?"定位选中项":"下一项";
    this.position.textContent=!count?"未选中节点":count===1?"仅选中 1 个节点":
      current?current+" / "+count:"已选 "+count+" 项";
    this.status.textContent=this.books.length+" 篇 · 选中 "+count+" 个节点"+(this.pending.size?" · "+this.pending.size+" 条行批注未完成":"");
  }
  private menu(d:NodeDraft,n:Row){
    this.focus(d,n.entry.id);
    const bar=this.notice.createDiv("co-draft-bar");
    bar.createSpan({text:d.value(this.id).title});
    action(bar,"添加子节点",()=>this.create("child"));
    action(bar,"添加同级",()=>this.create(n.parent?"sibling":"top"));
    if(d.editable(this.id)){
      if(!d.disabled(n))action(bar,"修改父节点",()=>this.fields.querySelector<HTMLElement>(".co-draft-structure")?.focus());
      if(d.hand(this.id))action(bar,"删除草稿",()=>ask(bar,"移除该草稿及 "+n.count+" 个子节点？","删除",()=>{
        this.update(()=>{
          d.apply({type:"delete",id:this.id});
          this.id=n.parent?.entry.id||[...d.targets][0];
        });
      }));
    }
    action(bar,"关闭",()=>bar.remove());
  }
  private create(mode:"top"|"child"|"sibling",ref?:Ref,kind="block"){
    if(this.ready)this.resetPreview();
    const d=this.book,n=d.node(this.id),top=mode==="top";
    if(d.seed.restricted){this.error("混排笔记仅可补充已有步骤。");return;}
    const box=this.source.createDiv("co-draft-add");
    this.source.querySelectorAll(".co-draft-add").forEach(el=>{if(el!==box)el.remove();});
    this.source.prepend(box);
    box.createEl("strong",{text:top?"添加节点":mode==="child"?"添加子节点":"添加同级节点"});
    const destination=box.createEl("select",{attr:{"aria-label":"目标笔记"}});
    for(const b of this.books)destination.createEl("option",{text:b.seed.path}).value=b.seed.path;
    destination.value=d.seed.path;destination.hidden=!top;
    const input=box.createEl("input",{type:"text",value:ref?label(ref):"",attr:{"aria-label":"源码范围",placeholder:"行号、范围（12–36）或源码永久链接"}});
    const types=box.createEl("label",{text:"节点类型"}).createEl("select",{attr:{"aria-label":"新增节点类型"}});
    for(const key of ["block","flow","call","function"] as const)types.createEl("option",{text:kinds[key].label}).value=key;
    types.value=top?"function":kind;
    const parents=box.createEl("label",{text:"父节点"}).createEl("select",{attr:{"aria-label":"新增节点父节点"}});
    const fill=()=>{
      const book=this.books.find(b=>b.seed.path===destination.value)!;
      const selected=parents.value;
      let range:Ref|undefined;
      try{range=parseRef(input.value.trim())||parseRange(book===d?n.entry.ref:book.rows[0].entry.ref,input.value);}
      catch{/* Still typing the range. Validate it again when adding. */}
      parents.empty();
      if(types.value==="function")parents.createEl("option",{text:"顶层（无父节点）"}).value="";
      else{
        const candidates:Row[]=[];
        for(const p of book.rows){
          if(range&&!contains(p.entry.ref,range))continue;
          if(book.disabled(p)&&!book.before.byId.has(p.entry.id))continue;
          candidates.push(p);
          parents.createEl("option",{text:book.value(p.entry.id).title+" · "+label(p.entry.ref)}).value=p.entry.id;
        }
        const anchor=mode==="sibling"?n.parent:n;
        if(range&&mode==="child"&&book===d&&candidates.includes(n)){
          const nested=candidates.filter(p=>p===n||p.index>n.index&&p.index<=n.index+n.count);
          const ranked=book.tree.rankParents(nested);
          if(nested.length&&!ranked.id)parents.createEl("option",{text:"请选择父节点"}).value="";
          parents.value=ranked.id;
        }
        else if(selected&&[...parents.options].some(o=>o.value===selected))parents.value=selected;
        else if(book===d&&anchor&&[...parents.options].some(o=>o.value===anchor.entry.id))parents.value=anchor.entry.id;
        if(!parents.options.length)parents.createEl("option",{text:"没有包含此范围的父节点"}).value="";
      }
      parents.disabled=parents.options.length<2;
    };
    input.oninput=types.onchange=destination.onchange=fill;fill();
    const title=box.createEl("input",{type:"text",attr:{placeholder:"节点标题，留空使用源码建议","aria-label":"新节点标题"}});
    const bar=box.createDiv("co-draft-bar");
    action(bar,"取消",()=>box.remove());
    action(bar,"加入草稿",()=>this.run(async()=>{
      const book=this.books.find(b=>b.seed.path===destination.value)!;
      const range=parseRef(input.value.trim())||parseRange(book===d?n.entry.ref:book.rows[0].entry.ref,input.value);
      const lines=await this.store.get(range,false);
      if(!lines||range.end>lines.length)throw Error("请核对固定提交和源码范围。");
      const type=types.value as "function"|"block"|"call"|"flow";
      const parent=parents.value;
      let suggested=lines[range.start-1]?.trim().slice(0,80);
      if(type==="function"){
        const fn=enclosing(lines,range);
        if(!fn)throw Error("未识别到唯一完整函数，请从定义中选取。");
        if(fn.ref.url!==range.url){input.value=fn.ref.url;throw Error("已扩展到完整函数 "+fn.title+" · "+label(fn.ref)+"，请核对后再次添加。");}
        suggested=fn.title;
      }
      this.book=book;
      if(book!==d)this.id=[...book.targets][0];
      this.update(()=>{
        this.id=book.add(parent,range,type,title.value.trim()||suggested||label(range),parent&&mode==="sibling"&&n.parent?.entry.id===parent?n.entry.id:undefined);
        this.query.value="";this.folds.delete(book.seed.path+"#"+parent);
      });
      if(box.isConnected){this.book=d;this.id=n.entry.id;return;}
      const edit=this.fields.querySelector<HTMLInputElement>("input[type=text]");
      edit?.focus();edit?.select();
    }),"mod-cta");
    this.source.scrollTop=0;
    (ref?title:input).focus();
  }
  private render(){
    this.drag=undefined;this.field="";this.resetPreview();this.dispose?.();this.notice.empty();this.draw();
    this.list.querySelector('[aria-current=true]')?.scrollIntoView?.({block:"nearest"});
    for(const msg of this.opt.warnings||[])this.notice.createDiv({text:msg});
    for(const path of Object.keys(this.opt.cache))if(!this.books.some(b=>b.seed.path===path))
      this.notice.createDiv({text:"本次未选择，仍保留草稿 · "+path});
    for(const [book,ops] of this.issues){
      const row=this.notice.createEl("details");
      row.open=true;
      row.createEl("summary",{text:book.seed.path+" · "+ops.length+" 项草稿待核对"});
      row.createDiv({text:"所选原稿或节点内容已变化。请重新勾选原稿，或在左侧选中目标节点后应用修改。"});
      for(const op of ops){
        const item=row.createDiv();
        item.createSpan({text:op.type==="edit"?[op.fields.title,op.fields.note,op.fields.detail,...op.fields.notes.map(a=>a.join(" "))].join(" · "):
          op.type==="pending"?"未提交行批注 L"+op.line+" · "+op.draft:op.type==="add"?op.title+" "+op.url:op.type+" · "+op.id});
        const remove=()=>{
          ops.splice(ops.indexOf(op),1);
          if(!ops.length)this.issues.delete(book);
          if(!ops.length)this.opt.cache[book.seed.path]=this.snapshot(book);
          else{
            const prior=this.opt.cache[book.seed.path],current=this.snapshot(book);
            this.opt.cache[book.seed.path]={...current,keys:{...prior.keys,...current.keys},ops:[...current.ops,...ops]};
          }
          this.persist();this.render();
        };
        if(op.type==="pending")action(item,"恢复到当前节点",()=>{
          this.pending.set(this.key,{...op,id:this.id});remove();
        }).disabled=this.book!==book||this.pending.has(this.key)||!book.canResumeLine(this.id,op);
        if(op.type==="edit")action(item,"应用到当前节点",()=>{
          try{book.applySnapshot(this.id,op,this.opt.cache[book.seed.path].keys[op.id]);remove();}catch(e){this.error(e);}
        }).disabled=this.book!==book||!book.editable(this.id)||book.disabled(book.node(this.id));
        if(op.type==="add")action(item,"改挂到当前节点",()=>{
          try{book.apply({...op,parent:op.kind==="function"?"":this.id,after:undefined});remove();}catch(e){this.error(e);}
        }).disabled=this.book!==book;
        action(item,"放弃此项",remove);
      }
    }
    this.source.empty();this.fields.empty();
    const d=this.book,id=this.id,key=this.key,n=d.node(id),e=d.value(id);
    const active=d.editable(id)&&!d.disabled(n)&&!this.issues.has(d);
    this.source.createEl("strong",{text:e.ref.path+" · "+label(e.ref)});
    this.source.createDiv({cls:"co-parent-help",text:e.ref.repo+" · "+e.ref.sha.slice(0,10)+" · 拖选行号添加节点"});
    const tools=this.source.createDiv("co-draft-bar");
    const range=tools.createSpan({text:"选择源码行"});
    const preview=this.source.createDiv("co-form-preview");
    let picked:Ref|undefined;
    const add=action(tools,"＋ 逻辑块",()=>this.create("child",picked));
    const call=action(tools,"＋ 调用点",()=>this.create("child",picked,"call"));
    const fn=action(tools,"＋ 函数定义",()=>this.create("top",picked));
    add.disabled=call.disabled=fn.disabled=true;
    const dispose=renderPreview(preview,e.ref,this.store,undefined,undefined,{
      notes:e.lineNotes,readOnly:!active,pending:this.pending.get(key),
      onPending:item=>{
        if(item)this.pending.set(key,{...item,type:"pending",id,file:e.ref.url.split("#")[0]});
        else if(!this.pending.delete(key))return;
        this.changed();this.draw();
      },
      draftRange:r=>{
        picked=r;range.textContent=label(r);
        add.disabled=call.disabled=fn.disabled=false;
      },
      save:(line,text)=>{
        const notes=new Map(d.value(id).lineNotes);
        if(text){encodeAnnotation(e.ref,line,text);notes.set(line,text);}else notes.delete(line);
        this.update(()=>d.edit(id,{notes:[...notes]}),"",false);
        return true;
      }
    });
    const original=d.before.byId.get(id)?.entry;
    if(active)this.structure(d,n);
    else this.fields.createEl("strong",{text:e.kind?kinds[e.kind].label:"普通节点"});
    if(original&&active){
      const old=this.fields.createEl("details",{cls:"co-draft-original"});
      old.createEl("summary",{text:"对照原节点 · "+original.title});
      old.createDiv({text:[original.note,proseEditor(original.detail).prose,...[...original.lineNotes].map(([l,t])=>"L"+l+" "+t)].filter(Boolean).join("\n")||"原节点无注释"});
    }
    for(const [item,block] of Object.entries(d.seed.blocks))if(block===id)
      this.fields.createDiv({cls:"co-parent-help",text:this.opt.sources?.get(item)||item});
    if(!active){
      this.fields.createEl("h3",{text:e.title});
      this.fields.createDiv({text:d.disabled(n)?"已排除本次修改":this.issues.has(d)?"请先核对上方草稿":"已有节点 · 仅供定位"});
      this.fields.createDiv({text:e.note+"\n"+proseEditor(e.detail).prose});
      this.dispose=dispose;return;
    }
    const prose=proseEditor(e.detail);
    const {title,note,details}=nodeTextFields(this.fields,this.app,{...e,detail:prose.prose},()=>d.seed.path);
    this.dispose=()=>{dispose();details.dispose();};
    for(const [name,el] of [["title",title],["note",note],["detail",details.input]] as const){
      el.addEventListener("input",()=>this.update(join=>d.edit(id,{[name]:name==="detail"?prose.merge(el.value):el.value},join),name,false));
      el.onblur=()=>{this.field="";};
    }
    const style={...e.style};
    styleControls(this.fields,style,()=>this.update(()=>d.edit(id,{style:{...style}}),"",false));
    const status=this.fields.createEl("label",{text:"分析状态"}).createEl("select");
    fillStatusSelect(status,e.status);
    status.onchange=()=>this.update(()=>d.edit(id,{status:(status.value||undefined) as AnalysisStatus|undefined}),"",false);
    this.fields.scrollTop=this.source.scrollTop=0;
  }
  private structure(d:NodeDraft,n:Row){
    const id=n.entry.id,choices=d.typeChoices(id),kind=n.entry.kind||"";
    const box=this.fields.createDiv("co-draft-structure");
    box.tabIndex=-1;
    const type=kindSelector(box.createEl("label",{text:"节点类型"}),n.entry.kind,"co-draft-kind");
    for(const option of [...type.options])if(option.value!==kind&&!choices.includes(option.value))option.remove();
    type.disabled=type.options.length<2;
    type.onchange=()=>{
      const value=type.value as Kind|"";
      type.value=kind;
      this.update(()=>d.retype(id,value));
    };
    const select=box.createEl("label",{text:"父节点"}).createEl("select",{attr:{"aria-label":"父节点"}});
    let hint="";
    if(!n.parent){
      select.createEl("option",{text:"顶层（无父节点）"}).value="";
      select.disabled=true;
      hint=kind==="function"&&choices.length?"切换为片段时，保留此函数作为父节点。":"当前节点位于顶层。";
    }else{
      const search=box.createEl("input",{type:"search",cls:"co-parent-search",attr:{"aria-label":"搜索父节点",placeholder:"搜索父节点或行号"}});
      const fill=()=>{
        select.empty();
        for(const p of d.rows){
          if(p.block!==n.block)continue;
          const target=p.entry.id;
          if(p!==n.parent)try{d.destination(id,{type:"inside",target,cross:true});}catch{continue;}
          const names:string[]=[];
          for(let a:Row|undefined=p;a;a=a.parent)names.unshift(d.value(a.entry.id).title);
          const text=names.join(" › ")+" · "+label(p.entry.ref);
          if(p!==n.parent&&!text.toLowerCase().includes(search.value.toLowerCase()))continue;
          select.createEl("option",{text}).value=target;
        }
        select.value=n.parent!.entry.id;
        select.disabled=select.options.length<=1;
      };
      search.oninput=fill;fill();
      search.hidden=select.options.length<3;
      if(select.disabled)hint=n.parent.entry.kind==="class"?"Rust 成员须保留所属 Class。":"当前只有一个符合源码范围和归属的父节点。";
      select.onchange=()=>{
        const target=select.value;select.value=n.parent!.entry.id;
        this.move(d,id,{type:"inside",target,cross:true});
      };
    }
    if(type.disabled&&d.before.byId.has(id))hint+=" 已有节点保留原类型。";
    if(hint)this.fields.createDiv({cls:"co-parent-help",text:hint});
  }
  private async preview(){
    if(this.ready){this.resetPreview();return;}
    await this.saving;
    if(this.issues.size)throw Error("还有草稿未匹配，请先核对。");
    for(const d of this.books)for(const n of d.rows)
      if(!d.disabled(n)&&this.pending.has(d.seed.path+"#"+n.entry.id)){
        this.focus(d,n.entry.id);throw Error("请先保存或取消未完成的行批注。");
      }
    const results=this.books.flatMap(d=>d.result()??[]);
    if(!results.length)throw Error("尚未选择要写入的节点。");
    const sources=new Map<string,string[]>();
    for(const d of this.books)for(const n of d.rows){
      if(d.disabled(n)||!d.hand(n.entry.id))continue;
      const ref=n.entry.ref,file=ref.url.split("#")[0];
      if(!sources.has(file))sources.set(file,await this.store.get(ref,false));
      const lines=sources.get(file);
      if(!lines||ref.end>lines.length||n.entry.kind==="function"&&enclosing(lines,ref)?.ref.url!==ref.url)
        throw Error("请重新核对手动节点 "+n.entry.title);
    }
    await this.opt.prepare?.(results);
    this.source.hidden=this.fields.hidden=true;this.panel.hidden=false;
    this.panel.createEl("h3",{text:"写入前核对 · "+results.length+" 篇笔记"});
    for(const r of results){
      const items=Object.keys(r.blocks).length;
      this.panel.createDiv({text:"新增 "+r.added+" · 更新 "+r.updated+" · 移动 "+r.moved+(items?" · "+items+" 条原稿":this.opt.sources?" · 仅手动添加，不生成批注回执":"")});
      for(const id of Object.keys(r.blocks))this.panel.createDiv({cls:"co-round-meta",text:this.opt.sources?.get(id)??id});
      diff(this.panel,r,r.ref);
    }
    this.ready=results;
    this.inspect.classList.remove("mod-cta");
    this.inspect.textContent="返回编辑";
    this.confirmWrite.hidden=this.confirmWrite.disabled=false;
  }
  private async commit(){
    if(!this.ready)return;
    const results=this.ready;
    this.resetPreview();
    await this.opt.write(results);
    this.finished=true;this.close();this.opt.done();
  }
}
