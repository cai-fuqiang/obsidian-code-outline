import type { OrderControls } from "./order";
import { Destination, filePath, resolveTarget } from "./definitions";
import { kinds } from "./kinds";
import { readingState, bookmark, restorePosition, Bookmark } from "./reading-state";
import { App, Modal, Notice, setIcon } from "obsidian";
import { EditorView } from "@codemirror/view";
import { undo, redo } from "@codemirror/commands";
import { Entry, rowsFor, parseEntries, noteRenderer } from "./outline";
import { contains, descendants, label, RangeDraft } from "./ranges";
import { expandedPosition, renderPreview, PreviewPosition } from "./preview";
import type { Navigation } from "./navigation";
import { SourceStore } from "./source";

type Frame=Destination & {
  file:string; mark?:Bookmark; active:string; position?:PreviewPosition; collapsed:Set<string>; sourceHidden:boolean;
  details:Set<string>; past:Bookmark[]; future:Bookmark[]; listTop:number;
};
type Actions = {
  orders:OrderControls;
  link:(entry:Entry)=>void;
  edit:(entry:Entry)=>void;
  remove:(entry:Entry)=>void;
  annotate:(owner:Entry,line:number,text:string)=>boolean;
  apply:(entry:Entry,draft:RangeDraft,more:boolean)=>boolean;
  closed:()=>void;
};
function control(host:HTMLElement,icon:string,title:string,run:()=>void) {
  const b=host.createEl("button",{type:"button",cls:"co-reader-control",attr:{title,"aria-label":title}});
  setIcon(b,icon);
  b.onclick=run;
  return b;
}

export class FunctionReader extends Modal {
  private live=false;
  private numbers!:HTMLButtonElement;
  private trail:Frame[]=[];
  private crumbs!:HTMLElement;
  private origin:EditorView;
  private file:string;
  private navigationId=0;
  private storage:ReturnType<typeof readingState>;
  private resume?:Bookmark;
  private past:Bookmark[]=[];
  private future:Bookmark[]=[];
  private updateButtons=()=>{};
  private returnTop=0;
  private returnLeft=0;
  private dispose?:()=>void;
  private list!:HTMLElement;
  private source!:HTMLElement;
  private title!:HTMLElement;
  private shell!:HTMLElement;
  private nav?:Navigation;
  private code?:HTMLElement;
  private position?:()=>PreviewPosition;
  private state?:PreviewPosition;
  private collapsed=new Set<string>();
  private sourceHidden=false;
  private active:string;
  private path:Entry[]=[];
  private width=26;
  private queued=false;
  private snapshot="";
  private renderTree=()=>{};
  private unloadNotes=()=>{};
  private details=new Set<string>();
  private parents=new Map<string,string|undefined>();
  private hostApp:App;
  constructor(app:App,public view:EditorView,private store:SourceStore,private root:Entry,private actions:Actions) {
    super(app);
    this.origin=view;this.file=filePath(view);
    this.hostApp=app;
    this.storage=readingState(app,view);
    const saved=this.storage.load(root,()=>parseEntries(view.state.doc.toString()));
    this.active=saved?.active || root.id;
    this.state=saved?.position;
    this.width=saved?.width || 26;
    this.collapsed=new Set(saved?.collapsed);
    this.details=new Set(saved?.details);
    this.sourceHidden=saved?.sourceHidden===true;
    this.resume=saved;
  }
  onOpen() {
    this.live=true;
    this.returnTop=this.view.scrollDOM.scrollTop;
    this.returnLeft=this.view.scrollDOM.scrollLeft;
    const host=this.contentEl;
    host.addClass("co-reader","co-entry");
    const bar=host.createDiv({cls:"co-reader-bar"});
    this.crumbs=bar.createDiv({cls:"co-crumbs"});
    const toggle=control(bar,"panel-left","切换大纲",()=>{
      const visible=this.list.ownerDocument.defaultView?.getComputedStyle(this.list).display!=="none";
      this.shell.classList.toggle("co-hide-tree",visible);
      this.shell.classList.toggle("co-show-tree",!visible);
    });
    bar.prepend(toggle);
    bar.createSpan({cls:"co-spacer"});
    const back=control(bar,"arrow-left","后退",()=>this.past.length ? this.travel(this.past,this.future) : this.returnTo(this.trail.length-1));
    const forward=control(bar,"arrow-right","前进",()=>this.travel(this.future,this.past));
    this.updateButtons=()=>{back.disabled=!this.past.length && !this.trail.length;forward.disabled=!this.future.length;};
    this.updateButtons();
    this.numbers=control(bar,"list-ordered","显示编号",()=>{
      this.actions.orders.toggleNumbers(this.view);
      this.renderTree();
    });
    control(bar,"undo-2","撤销笔记修改",()=>undo(this.view));
    control(bar,"redo-2","重做笔记修改",()=>redo(this.view));
    control(bar,"x","退出阅读",()=>this.close());
    const shell=this.shell=host.createDiv({cls:"co-reader-shell"});
    this.list=shell.createDiv({cls:"co-reader-list"});
    const divider=shell.createDiv({cls:"co-divider"});
    divider.setAttribute("role","separator");
    divider.setAttribute("aria-label","调整大纲宽度");
    divider.setAttribute("aria-orientation","vertical");divider.tabIndex=0;
    const resize=(pct:number)=>{
      this.width=Math.max(16,Math.min(52,pct));
      shell.style.setProperty("--co-sidebar",this.width+"%");
      divider.setAttribute("aria-valuenow",String(Math.round(this.width)));
    };
    resize(this.width);
    divider.onpointerdown=e=>divider.setPointerCapture(e.pointerId);
    divider.onpointermove=e=>{
      if (!divider.hasPointerCapture(e.pointerId)) return;
      const box=shell.getBoundingClientRect();
      if (box.width) resize((e.clientX-box.left)*100/box.width);
    };
    divider.onkeydown=e=>{
      if (!e.altKey && (e.key==="ArrowLeft" || e.key==="ArrowRight")) {
        e.preventDefault();resize(this.width+(e.key==="ArrowRight"?2:-2));
      }
    };
    this.source=shell.createDiv({cls:"co-reader-source"});
    host.onkeydown=e=>{
      if (e.isComposing || (e.target as HTMLElement).closest("input,textarea,select,[contenteditable=true]"))return;
      if (e.altKey && (e.key==="ArrowLeft" || e.key==="ArrowRight")) {
        e.preventDefault();e.stopPropagation();
        (e.key==="ArrowLeft"?back:forward).click();return;
      }
      if ((e.ctrlKey||e.metaKey) && e.key.toLowerCase()==="f") {
        e.preventDefault();e.stopPropagation();
        const search=this.source.querySelector<HTMLInputElement>(".co-find");
        if (search?.parentElement?.hidden) this.source.querySelector<HTMLButtonElement>('[title="函数内搜索"]')?.click();
        else search?.focus();
      }
    };
    this.refresh();
  }

  private frame():Frame {
    return {view:this.view,file:this.file,entry:this.root,active:this.active,
      mark:this.code?bookmark(this.code,this.active):this.resume,position:this.position?.()||this.state,
      collapsed:this.collapsed,sourceHidden:this.sourceHidden,details:this.details,past:this.past,future:this.future,listTop:this.list.scrollTop};
  }

  private persist() {
    const mark=this.code ? bookmark(this.code,this.active) : this.resume;
    this.storage.save({line:mark?.line||0,offset:mark?.offset||0,top:mark?.top||0,left:mark?.left||0,
      active:this.active,id:this.root.id,url:this.root.ref.url,width:this.width,collapsed:[...this.collapsed],details:[...this.details],
      sourceHidden:this.sourceHidden,position:this.position?.() || this.state},this.path);
  }

  private switchRoot({view,entry}:Destination,prior?:Frame) {
    this.persist();
    this.dispose?.();this.dispose=undefined;this.position=undefined;this.code=undefined;this.nav=undefined;
    this.view=view;this.file=filePath(view);
    this.root=entry;
    this.storage=readingState(this.hostApp,view);
    const saved=this.storage.load(entry,()=>parseEntries(view.state.doc.toString()));
    if(prior?.entry.ref.url!==entry.ref.url)prior=undefined;
    this.state=prior?.position||saved?.position;
    this.resume=prior?.mark||saved;
    this.active=prior?.active||saved?.active||entry.id;
    this.collapsed=prior?.collapsed||new Set(saved?.collapsed);
    this.sourceHidden=prior?.sourceHidden ?? (saved?.sourceHidden===true);
    this.details=prior?.details||new Set(saved?.details);
    this.past=prior?.past||[];this.future=prior?.future||[];
    this.updateButtons();
    this.refresh();
    this.list.scrollTop=prior?.listTop||0;
  }

  private returnTo(index:number) {
    ++this.navigationId;
    const prior=this.trail[index];
    if(!prior)return;
    const {view,file}=prior;
    const entry=view.dom.isConnected && filePath(view)===file &&
      parseEntries(view.state.doc.toString()).find(n=>n.id===prior.entry.id);
    if(!entry) {new Notice("原笔记已关闭或阅读节点已删除。");return;}
    this.trail.length=index;
    this.switchRoot({view,entry},prior);
  }

  async follow(call:Entry) {
    if(!this.live || !this.path.some(e=>e.id===call.id))return;
    if(call.kind==="call" && !call.target) {this.actions.link(call);return;}
    const token=++this.navigationId;
    const snapshot=this.snapshot;
    try {
      const dest=call.kind==="call" ? await resolveTarget(this.hostApp,this.view,call.target!) : {view:this.view,entry:call};
      if(!this.live || token!==this.navigationId || this.view.state.doc.toString()!==snapshot)return;
      if(dest.view===this.view && dest.entry.id===this.root.id) {
        this.locate(this.root);return;
      }
      const index=this.trail.findIndex(frame=>frame.view===dest.view && frame.entry.id===dest.entry.id);
      if(index>=0){this.returnTo(index);return;}
      this.trail.push(this.frame());
      this.switchRoot(dest);
    } catch(error) {
      if(this.live && token===this.navigationId)new Notice(error instanceof Error?error.message:"无法进入函数定义，请检查关联。");
    }
  }

  revealOrder(id:string,parentId:string) {
    this.collapsed.delete(parentId);
    this.active=id;
  }

  changed() {
    if (!this.live || this.queued) return;
    this.queued=true;
    queueMicrotask(()=>{this.queued=false;if(this.live)this.refresh();});
  }

  private record() {
    if (!this.code) return;
    this.past.push(bookmark(this.code,this.active));
    if(this.past.length>100)this.past.shift();
    this.future=[];
    this.updateButtons();
  }

  private travel(from:Bookmark[],to:Bookmark[]) {
    if(!this.code || !this.nav || !from.length) return;
    to.push(bookmark(this.code,this.active));
    const target=from.pop()!;
    this.nav.restore();
    const entry=this.path.find(n=>n.id===target.active) || this.root;
    this.locate(entry,false);
    restorePosition(this.code,target);
    this.updateButtons();
  }

  private locate(entry:Entry,record=true) {
    const index=this.path.findIndex(e=>e.id===entry.id);
    if (index<0) return;
    if (record) this.record();
    for(let p=this.parents.get(entry.id);p;p=this.parents.get(p)) this.collapsed.delete(p);
    const old=this.active;
    this.active=entry.id;
    if(!this.list.querySelector('[data-node="'+entry.id+'"]')) this.renderTree();
    else {
      this.list.querySelector('[data-node="'+old+'"]')?.classList.remove("is-active");
      this.list.querySelector('[data-node="'+entry.id+'"]')?.classList.add("is-active");
    }
    const row=this.list.querySelector<HTMLElement>('[data-node="'+entry.id+'"]');
    row?.scrollIntoView?.({block:"nearest"});
    if (!contains(this.root.ref,entry.ref)) {
      new Notice("定义在当前函数之外 · "+entry.ref.path+" "+label(entry.ref));return;
    }
    this.nav?.jump(entry.ref.start,entry.ref.end,false);
  }

  private refresh() {
    if (!this.view.dom.isConnected || filePath(this.view)!==this.file) { this.close();return; }
    this.snapshot=this.view.state.doc.toString();
    const rows=rowsFor(parseEntries(this.snapshot));
    const at=rows.findIndex(r=>r.entry.id===this.root.id);
    if (at<0) {new Notice("阅读节点已移除，已返回笔记。");this.close();return;}
    const root=rows[at].entry;
    const same=root.ref.url===this.root.ref.url;
    if (!same) {
      this.past=[];this.future=[];this.updateButtons();this.collapsed.clear();this.details.clear();
      this.resume=undefined;this.active=root.id;this.sourceHidden=false;
    }
    const previous=this.position?.() || this.state;
    const grows=!same && contains(root.ref,this.root.ref);
    this.state=same ? previous : grows && previous ? expandedPosition(previous,this.root.ref,root.ref) : undefined;
    this.root=root;
    this.dispose?.();this.nav=undefined;this.position=undefined;this.code=undefined;
    const children=descendants(rows,at);
    const scope=rows.slice(at,at+1);
    for(let i=at+1;i<rows.length && rows[i].block===rows[at].block && rows[i].depth>rows[at].depth;i++) scope.push(rows[i]);
    this.path=scope.map(row=>row.entry);
    if (!this.path.some(e=>e.id===this.active)) this.active=root.id;
    this.crumbs.replaceChildren();
    this.trail.forEach((frame,i)=>{
      const crumb=this.crumbs.createEl("button",{type:"button",cls:"co-crumb",text:frame.entry.title});
      crumb.title=frame.file+" · "+label(frame.entry.ref);
      crumb.onclick=()=>this.returnTo(i);
      this.crumbs.createSpan({text:"›"});
    });
    this.title=this.crumbs.createEl("strong");
    this.title.textContent=root.title+" · "+root.ref.path+" "+label(root.ref);
    this.parents=new Map(scope.map(r=>[r.entry.id,r.parent]));
    const branches=new Set(scope.filter(r=>r.hasChildren).map(r=>r.entry.id));
    for (const id of this.collapsed) if (!branches.has(id)) this.collapsed.delete(id);
    const rootClosed=()=>this.sourceHidden || this.collapsed.has(root.id);
    const initiallyClosed=rootClosed();
    let refreshRanges:(()=>void)|undefined, toggleRange:((id:string)=>void)|undefined;
    const updateFolds=()=>{
      if (rootClosed() !== initiallyClosed) {
        if (this.code) this.resume=bookmark(this.code,this.active);
        this.refresh();
      } else {
        refreshRanges?.();
        this.renderTree();
      }
      this.persist();
    };
    const revealRoot=()=>{
      this.collapsed.delete(root.id);
      this.sourceHidden=false;
      updateFolds();
    };
    const show=(entry:Entry)=>{
      if (rootClosed() && contains(root.ref,entry.ref)) {
        this.resume={active:entry.id,line:entry.ref.start,offset:0,top:0,left:0};
        this.active=entry.id;
        revealRoot();
      } else this.locate(entry);
    };
    this.renderTree=()=>{
      const orders=this.actions.orders;
      const numbered=orders.settings(orders.scope(this.view)).numbered;
      this.numbers.title=numbered?"隐藏编号":"显示编号";
      this.numbers.setAttribute("aria-label",this.numbers.title);
      this.numbers.setAttribute("aria-pressed",String(numbered));
      this.unloadNotes();
      const {markdown,unload}=noteRenderer(this.hostApp,this.view);
      this.unloadNotes=unload;
      const top=this.list.scrollTop;
      this.list.replaceChildren();
      const hiddenRanges=new Set(this.nav?.folds() || this.state?.folded);
      let skip=Infinity;
      for (const row of scope) {
        if (row.depth>skip) continue;
        const entry=row.entry;
        const folded=this.collapsed.has(entry.id);
        skip=folded ? row.depth : Infinity;
        const line=this.list.createDiv({cls:"co-reader-item"});
        if(entry.kind)line.dataset.kind=entry.kind;
        line.dataset.node=entry.id;line.dataset.color=entry.style.color;
        line.style.setProperty("--level",String(row.depth-rows[at].depth));
        line.classList.toggle("is-active",this.active===entry.id);
        orders.bind(this.view,row,line,line,numbered,root.id);
        if (row.hasChildren) {
          const arrow=control(line,folded?"chevron-right":"chevron-down",folded?"展开分支":"收起分支",()=>{
            if (!this.collapsed.delete(entry.id)) this.collapsed.add(entry.id);
            updateFolds();
          });
          arrow.setAttribute("aria-expanded",String(!folded));
        } else line.createSpan({cls:"co-reader-dot"});
        const body=line.createDiv({cls:"co-reader-caption"});
        const name=body.createEl("button",{type:"button",cls:"co-reader-name"});
        const title=name.createSpan();
        if (entry.style.icon!=="none") setIcon(title.createSpan(),entry.style.icon);
        title.createSpan({text:entry.title});
        const render=(cls:string,text:string)=>{
          const el=body.createDiv({cls});
          markdown(el,text);
          el.ondblclick=e=>{
            if(!(e.target as HTMLElement).closest("a,button,input"))this.actions.edit(entry);
          };
        };
        if (entry.note) render("co-reader-note",entry.note);
        const outside=!contains(root.ref,entry.ref);
        name.title=(outside?"范围外 · ":"")+entry.ref.path+" "+label(entry.ref);
        if (outside) name.createSpan({cls:"co-reader-outside",text:"↗ "+entry.ref.path+" "+label(entry.ref)});
        if(entry.kind)name.title=kinds[entry.kind].label+" · "+name.title;
        name.onclick=()=>{
          if(entry.kind==="call" || (entry.kind==="function" && entry.id!==root.id))void this.follow(entry);
          else show(entry);
        };
        if(entry.kind==="call") {
          const go=body.createEl("button",{type:"button",cls:"co-call-target",text:entry.target?"进入定义":"关联定义"});
          go.onclick=()=>void this.follow(entry);
        }
        const isRoot=entry.id===root.id;
        if (isRoot || (!outside && !rootClosed())) {
          const hidden=isRoot ? rootClosed() : folded || hiddenRanges.has(entry.id);
          const source=control(line,"code-xml",hidden?"展开本节点源码":"收起本节点源码",()=>{
            if (!isRoot) {toggleRange?.(entry.id);return;}
            if (hidden) revealRoot();
            else {this.sourceHidden=true;updateFolds();}
          });
          source.addClass("co-source-toggle");
          source.setAttribute("aria-expanded",String(!hidden));
          source.disabled=!isRoot && !toggleRange;
        }
        const actions=line.createDiv({cls:"co-reader-item-tools"});
        if(entry.kind==="call"){
          control(actions,"crosshair","定位调用点 "+entry.title,()=>show(entry));
          if(entry.target)control(actions,"link","更改定义关联 "+entry.title,()=>this.actions.link(entry));
        }
        if(entry.detail) {
          const expanded=this.details.has(entry.id);
          const toggle=control(line,"message-square-text",(expanded?"隐藏详情 ":"显示详情 ")+entry.title,()=>{
            if(!this.details.delete(entry.id))this.details.add(entry.id);
            this.renderTree();
            this.persist();
          });
          toggle.addClass("co-detail-toggle");
          line.insertBefore(toggle,actions);
          toggle.setAttribute("aria-expanded",String(expanded));
          if(expanded)render("co-reader-detail",entry.detail);
        }
        control(actions,"pencil","编辑 "+entry.title,()=>this.actions.edit(entry));
        control(actions,"trash-2","删除 "+entry.title,()=>this.actions.remove(entry));
      }
      this.list.scrollTop=top;
    };
    this.renderTree();
    this.source.replaceChildren();
    if (rootClosed()) {
      const reopen=this.source.createEl("button",{type:"button",cls:"co-reader-reopen",text:"展开源码 · "+root.title});
      reopen.onclick=revealRoot;
      return;
    }
    const fresh=()=> {
      if (this.view.state.doc.toString()===this.snapshot && !this.view.state.readOnly) return true;
      new Notice("笔记已变化，请重新确认后保存。");return false;
    };
    this.dispose=renderPreview(this.source,root.ref,this.store,undefined,()=>this.actions.edit(root),{
      editor:this.view,position:this.state,notes:root.lineNotes,
      save:(line,text,position,owner)=>{
        this.state=position;
        return fresh() && this.actions.annotate(owner||root,line,text);
      },
      ranges:{
        entry:root,children,inlineOnly:false,toggleLayout:()=>{},reader:true,
        tree:{closed:this.collapsed,expand:ids=>{
          for(const id of ids) this.collapsed.delete(id);
          updateFolds();
        }},
        controls:(refresh,toggle)=>{refreshRanges=refresh;toggleRange=toggle;},
        onFold:()=>{this.renderTree();this.persist();},
        locate:show,edit:this.actions.edit,follow:e=>void this.follow(e),
        apply:(draft,more,position)=>{
          this.state=position;
          return fresh() && this.actions.apply(root,draft,more);
        },
      },
      onJump:()=>this.record(),
      ready:(nav,code,position)=>{
        this.nav=nav;this.code=code;this.position=position;
        this.renderTree();
        if (this.resume) {
          restorePosition(code,this.resume);
          this.list.querySelector<HTMLElement>(".is-active")?.scrollIntoView?.({block:"nearest"});
          this.resume=undefined;
        }
      },
    });
  }

  onClose() {
    this.live=false;
    this.persist();
    this.dispose?.();
    this.unloadNotes();
    this.actions.closed();
    this.contentEl.empty();
    if(this.origin.dom.isConnected) {
      this.origin.focus();
      this.origin.scrollDOM.scrollTop=this.returnTop;
      this.origin.scrollDOM.scrollLeft=this.returnLeft;
    }
  }
}
