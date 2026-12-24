import { App, Modal, Notice, setIcon } from "obsidian";
import { EditorView } from "@codemirror/view";
import { undo, redo } from "@codemirror/commands";
import { Entry, rowsFor, parseEntries } from "./outline";
import { contains, descendants, label, RangeDraft } from "./ranges";
import { renderPreview, PreviewPosition } from "./preview";
import type { Navigation } from "./navigation";
import { SourceStore } from "./source";

type Actions = {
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
  private active:string;
  private path:Entry[]=[];
  private width=26;
  private queued=false;
  private snapshot="";
  private renderTree=()=>{};
  constructor(app:App,readonly view:EditorView,private store:SourceStore,private root:Entry,private actions:Actions) {
    super(app);
    this.active=root.id;
  }
  onOpen() {
    this.live=true;
    const host=this.contentEl;
    host.addClass("co-reader","co-entry");
    const bar=host.createDiv({cls:"co-reader-bar"});
    this.title=bar.createEl("strong");
    const toggle=control(bar,"panel-left","切换大纲",()=>{
      const visible=this.list.ownerDocument.defaultView?.getComputedStyle(this.list).display!=="none";
      this.shell.classList.toggle("co-hide-tree",visible);
      this.shell.classList.toggle("co-show-tree",!visible);
    });
    bar.prepend(toggle);
    bar.createSpan({cls:"co-spacer"});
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
      if (e.key==="ArrowLeft" || e.key==="ArrowRight") {
        e.preventDefault();resize(this.width+(e.key==="ArrowRight"?2:-2));
      }
    };
    this.source=shell.createDiv({cls:"co-reader-source"});
    host.onkeydown=e=>{
      if (e.isComposing || (e.target as HTMLElement).closest("input,textarea,select,[contenteditable=true]"))return;
      if ((e.ctrlKey||e.metaKey) && e.key.toLowerCase()==="f") {
        e.preventDefault();e.stopPropagation();
        const search=this.source.querySelector<HTMLInputElement>(".co-find");
        if (search?.parentElement?.hidden) this.source.querySelector<HTMLButtonElement>('[title="函数内搜索"]')?.click();
        else search?.focus();
      }
    };
    this.refresh();
  }

  changed() {
    if (!this.live || this.queued) return;
    this.queued=true;
    queueMicrotask(()=>{this.queued=false;if(this.live)this.refresh();});
  }

  private locate(entry:Entry) {
    const index=this.path.findIndex(e=>e.id===entry.id);
    if (index<0) return;
    this.active=entry.id;
    this.renderTree();
    const row=this.list.querySelector<HTMLElement>('[data-node="'+entry.id+'"]');
    row?.scrollIntoView?.({block:"nearest"});
    if (!contains(this.root.ref,entry.ref)) {
      new Notice("定义在当前函数之外 · "+entry.ref.path+" "+label(entry.ref));return;
    }
    this.nav?.jump(entry.ref.start,entry.ref.end);
  }

  private refresh() {
    if (!this.view.dom.isConnected) { this.close();return; }
    this.snapshot=this.view.state.doc.toString();
    const rows=rowsFor(parseEntries(this.snapshot));
    const at=rows.findIndex(r=>r.entry.id===this.root.id);
    if (at<0) {new Notice("阅读节点已移除，已返回笔记。");this.close();return;}
    const root=rows[at].entry;
    const same=root.ref.url===this.root.ref.url;
    this.state=same ? this.position?.() || this.state : undefined;
    this.root=root;
    this.dispose?.();this.nav=undefined;this.position=undefined;
    const children=descendants(rows,at);
    const scope=rows.slice(at,at+1);
    for(let i=at+1;i<rows.length && rows[i].block===rows[at].block && rows[i].depth>rows[at].depth;i++) scope.push(rows[i]);
    this.path=scope.map(row=>row.entry);
    if (!this.path.some(e=>e.id===this.active)) this.active=root.id;
    this.title.textContent=root.title+" · "+root.ref.path+" "+label(root.ref);
    const parentMap=new Map(scope.map(r=>[r.entry.id,r.parent]));
    const show=(entry:Entry)=>{
      for(let p=parentMap.get(entry.id);p;p=parentMap.get(p)) this.collapsed.delete(p);
      this.locate(entry);
    };
    this.renderTree=()=>{
      const top=this.list.scrollTop;
      this.list.replaceChildren();
      let skip=Infinity;
      for (const row of scope) {
        if (row.depth>skip) continue;
        const entry=row.entry;
        const folded=this.collapsed.has(entry.id);
        skip=folded ? row.depth : Infinity;
        const line=this.list.createDiv({cls:"co-reader-item"});
        line.dataset.node=entry.id;line.dataset.color=entry.style.color;
        line.style.setProperty("--level",String(row.depth-rows[at].depth));
        line.classList.toggle("is-active",this.active===entry.id);
        if (row.hasChildren) {
          const arrow=control(line,folded?"chevron-right":"chevron-down",folded?"展开分支":"收起分支",()=>{
            if (!this.collapsed.delete(entry.id)) this.collapsed.add(entry.id);
            this.renderTree();
          });
          arrow.setAttribute("aria-expanded",String(!folded));
        } else line.createSpan({cls:"co-reader-dot"});
        const name=line.createEl("button",{type:"button",cls:"co-reader-name"});
        const title=name.createSpan();
        if (entry.style.icon!=="none") setIcon(title.createSpan(),entry.style.icon);
        title.createSpan({text:entry.title});
        if (entry.note) name.createSpan({cls:"co-reader-note",text:entry.note});
        const outside=!contains(root.ref,entry.ref);
        name.title=(outside?"范围外 · ":"")+entry.ref.path+" "+label(entry.ref);
        if (outside) name.createSpan({cls:"co-reader-outside",text:"↗ "+entry.ref.path+" "+label(entry.ref)});
        name.onclick=()=>show(entry);
        const actions=line.createDiv({cls:"co-reader-item-tools"});
        control(actions,"pencil","编辑 "+entry.title,()=>this.actions.edit(entry));
        control(actions,"trash-2","删除 "+entry.title,()=>this.actions.remove(entry));
      }
      this.list.scrollTop=top;
    };
    this.renderTree();
    const fresh=()=> {
      if (this.view.state.doc.toString()===this.snapshot && !this.view.state.readOnly) return true;
      new Notice("笔记已变化，请重新确认后保存。");return false;
    };
    this.dispose=renderPreview(this.source,root.ref,this.store,undefined,()=>this.actions.edit(root),{
      position:this.state,notes:root.lineNotes,
      save:(line,text,position,owner)=>{
        this.state=position;
        return fresh() && this.actions.annotate(owner||root,line,text);
      },
      ranges:{
        entry:root,children,inlineOnly:false,toggleLayout:()=>{},reader:true,
        locate:show,edit:this.actions.edit,
        apply:(draft,more,position)=>{
          this.state=position;
          return fresh() && this.actions.apply(root,draft,more);
        },
      },
      ready:(nav,code,position)=>{this.nav=nav;this.code=code;this.position=position;},
    });
  }

  onClose() {
    this.live=false;
    this.dispose?.();
    this.actions.closed();
    this.contentEl.empty();
    if(this.view.dom.isConnected) this.view.focus();
  }
}
