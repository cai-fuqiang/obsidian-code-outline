import {annotationDefinitions,inlineDefinition,expandable} from "./inline-definition";
import {breadcrumbs,continuation,flowPath} from "./reader-path";
import {shortRustTitle} from "./rust-titles";
import type {SymbolSelection} from "./symbols";
import {drawRoute,type EntryService} from "./entry-paths";
import type {KnowledgeLibrary} from "./knowledge";
import {identity} from "./knowledge-search";
import type {Route} from "./reading-entries";
import type {IndexedNode} from "./vault-index";
import {fieldHover} from "./field-hover";
import {annotationButton} from "./annotation-window";
import {CodeOutlineModal} from "./modal-base";
import {externalDefinitions,localDefinitions} from "./annotation-definitions";
import {hasDispatch} from "./relations";
import type {Arrival} from "./excerpt";
import {blockIdLines,checkBlockId} from "./formats";
import {bindBasket,basketCheck,type BasketControls} from "./excerpt-basket";
import {fieldLayout,fieldDescription,FieldGroupModal,renderFieldType,type TypeJump} from "./field-groups";
import { ComparisonPane } from "./comparison";
import { analysisStatuses,styleStatus,statusLabel } from "./analysis-state";
import type { OrderControls } from "./order";
import { Destination, filePath, resolveTarget } from "./definitions";
import {compactRows as projectRows,rowAppearance,type DisplayRow} from "./compact-rows";
import { kinds } from "./kinds";
import {accesses,accessDetail,proseEditor,type AccessSelection} from "./field-access";
import {declaration} from "./declarations";
import { readingState, bookmark, restorePosition, Bookmark, PanelKey } from "./reading-state";
import { App, Notice, setIcon } from "obsidian";
import { EditorView } from "@codemirror/view";
import { undo, redo } from "@codemirror/commands";
import { Entry, rowsFor, parseEntries, noteRenderer } from "./outline";
import {editorRange, rangeKey, contains, descendants, label, RangeDraft } from "./ranges";
import { expandedPosition, renderPreview, PreviewPosition } from "./preview";
import type { Navigation } from "./navigation";
import { SourceStore } from "./source";

type Stop=Bookmark & {panel?:PanelKey;position?:PreviewPosition};
type Frame=Destination & {
  focusLine?:number;
  routeSite?:string;
  via?:Arrival;
  branch:Entry[];
  route?:Route;
  restoreList?:()=>void;
  grouped:boolean;closedGroups:Set<string>;
  panel?:PanelKey;
  file:string; mark?:Bookmark; active:string; position?:PreviewPosition; collapsed:Set<string>; sourceHidden:boolean;
  details:Set<string>; past:Stop[]; future:Stop[]; listTop:number;
};
type Actions = {
  library?:KnowledgeLibrary;
  entries?:EntryService;
  saveFlow?:()=>void;
  excerpts?:BasketControls;
  orders:OrderControls;
  group?:(entries:Entry[],name:string)=>boolean;
  typeJump?:TypeJump;
  visited?:(view:EditorView,entry:Entry)=>void;
  favorite?:(entry:Entry)=>void;
  relations?:(entry:Entry,inferred?:string,selection?:SymbolSelection|string)=>void;
  access?:(entry:Entry,selection?:AccessSelection)=>void;
  link:(entry:Entry)=>void;
  references?:(entry:Entry)=>void;
  status?:(entry:Entry)=>void;
  version?:(entry:Entry)=>void;
  chooseComparison?:()=>void;
  overview?:(entry:Entry)=>void;
  compareEdit?:(view:EditorView,entry:Entry)=>void;
  compareStatus?:(view:EditorView,entry:Entry)=>void;
  compareAnnotate?:(view:EditorView,entry:Entry,line:number,text:string)=>boolean;
  compareApply?:(view:EditorView,entry:Entry,draft:RangeDraft,more:boolean)=>boolean;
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

export class FunctionReader extends CodeOutlineModal {
  private live=false;
  private selecting=false;
  private treePreference?:boolean;
  private floatButton?:HTMLElement;
  toggleFloating(){
    if(this.live)this.actions.library?.toggleFloating(this.shell,this.floatButton,identity(this.currentNode()),this.scope);
  }
  private via?:Arrival;
  private unsubscribe?:()=>void;
  private checkUpdates:(()=>void)[]=[];
  private comparison?:ComparisonPane;
  private compareHost?:HTMLElement;
  private compareDivider?:HTMLElement;
  private compareButton?:HTMLButtonElement;
  private compact=true;
  private compactButton!:HTMLButtonElement;
  private itemById=new Map<string,HTMLElement>();
  private numbers!:HTMLButtonElement;
  private trail:Frame[]=[];
  private ahead:Frame[]=[];
  private crumbs!:HTMLElement;
  private route?:Route;
  private routeSite?:string;
  private routeTarget?:IndexedNode;
  private routeBox?:HTMLElement;
  private pathObserver?:ResizeObserver;
  private routeToggle?:HTMLButtonElement;
  private traceButton?:HTMLButtonElement;
  private origin:EditorView;
  private file:string;
  private navigationId=0;
  private storage:ReturnType<typeof readingState>;
  private resume?:Bookmark;
  private resumeFocus?:number;
  // The left outline stays anchored to root. Only the right pane follows
  // an out-of-range branch to its containing definition.
  private panel?:PanelKey;
  private pendingJump=false;
  private accessLine?:number;
  private past:Stop[]=[];
  private future:Stop[]=[];
  private updateButtons=()=>{};
  private returnTop=0;
  private returnLeft=0;
  private dispose?:()=>void;
  private list!:HTMLElement;
  private source!:HTMLElement;
  private branch:Entry[]=[];
  private pathRows=new Map<string,DisplayRow>();
  private shell!:HTMLElement;
  private nav?:Navigation;
  private code?:HTMLElement;
  private position?:()=>PreviewPosition;
  private state?:PreviewPosition;
  private grouped=false;
  private closedGroups=new Set<string>();
  private restoreListTop?:number;
  private collapsed=new Set<string>();
  private sourceHidden=false;
  private active:string;
  private path:Entry[]=[];
  private byId=new Map<string,Entry>();
  private width=26;
  private queued=false;
  private snapshot="";
  private renderTree=()=>{};
  private inlineOpen=new Set<string>();
  private unloadNotes=()=>{};
  private details=new Set<string>();
  private parents=new Map<string,string|undefined>();
  private hostApp:App;
  constructor(app:App,public view:EditorView,private store:SourceStore,private root:Entry,private actions:Actions) {
    super(app,"reader");
    this.origin=view;this.file=filePath(view);
    this.hostApp=app;
    this.storage=readingState(app,view);
    const saved=this.storage.load(root,()=>parseEntries(view.state.doc.toString()));
    this.active=saved?.active || root.id;
    this.panel=saved?.panel;
    this.state=saved?.position;
    this.width=saved?.width || 26;
    this.collapsed=new Set(saved?.collapsed);
    this.details=new Set(saved?.details);
    this.sourceHidden=saved?.sourceHidden===true;
    this.grouped=!!saved?.grouped;
    this.closedGroups=new Set(saved?.closedGroups);
    this.restoreListTop=saved?.listTop;
    this.resume=saved;
  }
  onOpen() {
    this.live=true;
    this.actions.visited?.(this.view,this.root);
    this.returnTop=this.view.scrollDOM.scrollTop;
    this.returnLeft=this.view.scrollDOM.scrollLeft;
    const host=this.contentEl;
    host.addClass("co-reader","co-entry");
    const bar=host.createDiv({cls:"co-reader-bar"});
    this.crumbs=bar.createDiv({cls:"co-crumbs"});
    if(this.actions.library){
      this.floatButton=control(bar,"panel-left-open","浮动大纲",()=>this.toggleFloating());
      this.floatButton.setAttribute("aria-expanded","false");bar.prepend(this.floatButton);
      const pinned=this.actions.library.preference("readerPinned");
      this.treePreference=pinned==="true"?true:undefined;
    }
    const toggle=control(bar,"panel-left","切换大纲",()=>{
      const visible=this.actions.library?this.shell.classList.contains("co-show-tree"):
        this.list.ownerDocument.defaultView?.getComputedStyle(this.list).display!=="none";
      this.treePreference=!visible;
      if(!this.selecting)this.actions.library?.save("readerPinned",String(this.treePreference));
      this.showTree(this.treePreference);
    });
    const back=control(bar,"arrow-left","后退",()=>this.past.length ? this.travel(this.past,this.future) : this.returnTo(this.trail.length-1));
    const forward=control(bar,"arrow-right","前进",()=>this.future.length ? this.travel(this.future,this.past) : this.forwardRoot());
    this.updateButtons=()=>{back.disabled=!this.past.length && !this.trail.length;forward.disabled=!this.future.length && !this.ahead.length;};
    this.updateButtons();
    const more=bar.createEl("details",{cls:"co-reader-options"});
    more.createEl("summary",{text:"更多",attr:{"aria-label":"更多阅读操作"}});
    const tools=more.createDiv("co-reader-options-list");
    tools.onclick=()=>{more.open=false;};
    if(this.actions.library){
      toggle.setAttribute("aria-label","固定左侧大纲");
      tools.prepend(toggle);
    }else bar.prepend(toggle);
    more.onkeydown=event=>{
      if(more.open&&event.key==="Escape"){
        event.preventDefault();event.stopPropagation();more.open=false;more.querySelector("summary")?.focus();
      }
    };
    host.addEventListener("pointerdown",event=>{if(!more.contains(event.target as Node))more.open=false;});
    this.compactButton=control(tools,"list-tree","显示完整大纲",()=>{
      this.compact=!this.compact;
      this.renderTree();
      this.itemById.get(this.active)?.scrollIntoView?.({block:"nearest"});
    });
    this.numbers=control(tools,"list-ordered","显示编号",()=>{
      this.actions.orders.toggleNumbers(this.view);
      this.renderTree();
    });
    const overview=()=>this.actions.overview?.(this.currentEntry());
    if(this.actions.overview)control(bar,"network","分析目录、调用树与调用关系 · Alt+G",overview);
    if(this.actions.chooseComparison){
      this.compareButton=control(tools,"columns-2","并排源码对照",()=>this.actions.chooseComparison?.());
      this.compareButton.setAttribute("aria-pressed","false");
    }
    if(this.actions.version)control(tools,"git-compare","对比源码版本",()=>this.actions.version?.(this.byId.get(this.panel?.id||this.active)||this.root));
    control(tools,"undo-2","撤销笔记修改",()=>undo(this.view));
    control(tools,"redo-2","重做笔记修改",()=>redo(this.view));
    const service=this.actions.entries;
    if(service){
      const trace=this.traceButton=control(bar,"route","追溯入口",()=>service.show(this.currentNode(),trace));
      this.routeToggle=control(bar,"waypoints","入口路径",()=>{
        box.hidden=!box.hidden;this.drawEntryRoute();
      });
      const box=this.routeBox=host.createDiv("co-reader-route");box.hidden=true;
      service.listeners.add(this.drawEntryRoute);
    }
    const Observer=host.ownerDocument.defaultView?.ResizeObserver;
    if(Observer){
      this.pathObserver=new Observer(()=>{
        this.revealCrumb();
        this.revealRouteStep();
      });
      this.pathObserver.observe(this.crumbs);
      if(this.routeBox)this.pathObserver.observe(this.routeBox);
    }
    const shell=this.shell=host.createDiv({cls:"co-reader-shell"});
    if(this.actions.saveFlow)control(bar,"list-plus","保存当前阅读路径为流程",this.actions.saveFlow);
    if(this.actions.excerpts)this.excerptControls(bar,this.actions.excerpts);
    control(bar,"x","退出阅读",()=>this.close());
    shell.classList.toggle("co-floating-default",!!this.actions.library);
    this.showTree(this.treePreference);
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
      if(e.altKey&&!e.ctrlKey&&!e.metaKey&&e.key.toLowerCase()==="g"&&this.actions.overview){
        e.preventDefault();e.stopPropagation();overview();return;
      }
      if (e.altKey && (e.key==="ArrowLeft" || e.key==="ArrowRight")) {
        e.preventDefault();e.stopPropagation();
        (e.key==="ArrowLeft"?back:forward).click();return;
      }
      if ((e.ctrlKey||e.metaKey) && e.key.toLowerCase()==="f") {
        e.preventDefault();e.stopPropagation();
        const pane=(e.target as HTMLElement).closest(".co-compare-pane")?this.compareHost||this.source:this.source;
        const search=pane.querySelector<HTMLInputElement>(".co-find");
        if (search?.parentElement?.hidden) pane.querySelector<HTMLButtonElement>('[title="函数内搜索"]')?.click();
        else search?.focus();
      }
    };
    this.refresh();
  }

  private currentNode(){return {path:this.file,entry:this.currentEntry()};}
  selectRoute(route?:Route,target?:IndexedNode,line?:number,focus?:Entry){
    // An entry can have several routes. Opening that entry alone selects none.
    this.route=target?undefined:route;
    this.routeTarget=target??route?.edges.at(-1)?.to??route?.root;
    if(this.routeBox)this.routeBox.hidden=!this.routeTarget;
    if(focus){
      this.routeSite=line!==undefined&&focus.kind==="call"?focus.id:undefined;
      this.accessLine=line;this.locate(focus,undefined,false);
      if(focus.id!==this.root.id)this.actions.visited?.(this.view,focus);
    }
    this.drawEntryRoute();
  }
  // Use the same projection as the compact outline, keeping a selected
  // call site addressable even when it shares a row with its definition.
  private outlinePath(end:Entry){
    const path:Entry[]=[];
    const seen=new Set<string>();
    for(let e:Entry|undefined=end;e&&!seen.has(e.id);e=this.byId.get(this.parents.get(e.id)??"")){
      seen.add(e.id);
      const row=this.pathRows.get(e.id);
      if(e===end||e===this.root||row){
        const title=row?.site&&row.displayTitle;
        path.push(title&&title!==e.title?{...e,title}:e);
      }
      if(e===this.root)break;
    }
    return path.reverse();
  }

  // The bookmark selects one node. Keep the rest of the branch until the
  // selection diverges, and recheck the saved leaf after edits to the note.
  private drawPaths(){
    // A field selection stays within its structure's single source panel.
    const active=declaration(this.root)?.field===""?this.root:this.currentEntry();
    const leaf=this.branch.at(-1);
    const saved=leaf&&this.byId.get(leaf.id);
    const path=saved&&saved.ref.url===leaf.ref.url?this.outlinePath(saved):[];
    this.branch=path.some(e=>e.id===active.id)?path:this.outlinePath(active);
    this.drawEntryRoute();
    this.crumbs.replaceChildren();
    const panel=this.panel?.id??this.root.id;
    for(const {path,entry,index} of breadcrumbs(this.pathFrames(),this.trail.length)){
      if(this.crumbs.childElementCount)this.crumbs.createSpan({text:"›"});
      const local=index===this.trail.length;
      const text=entry.title+" · "+entry.ref.path+" "+label(entry.ref);
      const current=local&&entry.id===active.id;
      const crumb=current?this.crumbs.createSpan():this.crumbs.createEl("button",{type:"button",cls:"co-crumb"});
      const caption=local&&this.compact?this.pathRows.get(entry.id)?.displayTitle??entry.title:entry.title;
      if(local&&entry.id===panel)crumb.createEl("strong",{text:caption+" · "+entry.ref.path+" "+label(entry.ref)});
      else crumb.textContent=caption;
      crumb.title=path+" · "+text;
      if(current)crumb.setAttribute("aria-current","location");
      else crumb.onclick=()=>this.visitStep(index,entry);
    }
    this.crumbs.setAttribute("aria-label","阅读路径");
    this.revealCrumb();
  }

  private revealCrumb(){
    const active=this.crumbs.querySelector<HTMLElement>("[aria-current]");
    if(active)this.crumbs.scrollLeft=active.offsetLeft-(this.crumbs.clientWidth-active.offsetWidth)/2;
  }

  flowNodes(){
    const frames=this.pathFrames().slice(0,this.trail.length+1);
    frames.at(-1)!.branch=this.outlinePath(this.currentEntry());
    return flowPath(frames,this.route);
  }

  private pathFrames(){
    const current={file:this.file,entry:this.root,via:this.via,branch:this.branch,route:this.route};
    return [...this.trail,current,...this.ahead.slice().reverse()];
  }

  private visitStep(index:number,entry:Entry){
    if(index<this.trail.length){
      // A structure breadcrumb restores its selected field.
      this.returnTo(index,undefined,declaration(entry)?.field===""?undefined:entry);
      return;
    }
    if(index>this.trail.length){
      while(index>this.trail.length)if(!this.forwardRoot())return;
      if(this.active!==entry.id)this.focusStep(entry);
      return;
    }
    if(entry.id===this.root.id&&this.panel){
      const prior=[...this.past].reverse().find(p=>!p.panel&&p.active===entry.id);
      if(prior){this.record(entry);this.locate(this.root,prior);return;}
    }
    const node=this.byId.get(entry.id);
    if(node&&node.id!==this.active)this.locate(node);
  }

  private focusStep(entry:Entry){
    const node=this.byId.get(entry.id);
    if(node?.ref.url===entry.ref.url)this.locate(node,undefined,false);
    else new Notice("阅读节点已移除或源码已变化，请重新打开。");
  }

  private revealRouteStep(){
    const list=this.routeBox?.querySelector<HTMLElement>(".co-entry-route");
    const active=list?.querySelector<HTMLElement>("[aria-current]");
    if(list&&active&&list.scrollHeight>list.clientHeight)
      list.scrollTop=active.offsetTop-(list.clientHeight-active.offsetHeight)/2;
  }

  private drawEntryRoute=()=>{
    const service=this.actions.entries,box=this.routeBox,toggle=this.routeToggle;
    if(!service||!box||!toggle)return;
    const current=this.currentNode(),mark=service.marks.get(identity(current));
    this.traceButton!.title="追溯入口"+(mark===undefined?"":" · 手动入口 "+mark);
    this.traceButton!.setAttribute("aria-description",this.traceButton!.title);
    toggle.setAttribute("aria-pressed",String(!box.hidden));
    box.empty();if(box.hidden)return;
    const route=this.route;
    const name=route&&service.marks.get(identity(route.root));
    const header=box.createDiv();
    header.createEl("strong",{text:route?"入口路径 · 已选路线"+(name?" · "+name:""):"入口路径 · 尚未选择路线"});
    const choose=header.createEl("button",{text:route?"选择其他路径":"选择路径",type:"button"});
    choose.onclick=()=>service.show(this.routeTarget??current,choose);
    if(route){
      const tail=continuation(this.pathFrames(),this.trail.length,route,current);
      drawRoute(box.createDiv(),route,(n,line)=>{
        const token=++this.navigationId,guard=service.guard();
        void service.visit(n,route,line,()=>this.live&&this.navigationId===token&&guard()).catch(e=>new Notice(String(e)+" 请重新选择路径。"));
      },current,tail.map(n=>({...n,visit:()=>this.visitStep(n.index,n.entry)})));
      if(!box.querySelector("[aria-current]"))box.createDiv({text:"当前位置 · "+current.entry.title});
      this.revealRouteStep();
    }
  };

  // Without a manual preference, let the responsive layout decide outside selection.
  private showTree(visible:boolean|undefined){
    this.contentEl.querySelector('[title="切换大纲"]')?.setAttribute("aria-pressed",String(visible===true));
    this.shell.classList.toggle("co-hide-tree",visible===false);
    this.shell.classList.toggle("co-show-tree",visible===true);
  }

  private excerptControls(bar:HTMLElement,controls:BasketControls){
    const toggle=bar.createEl("button",{type:"button",cls:"co-excerpt-toggle",text:"选择步骤",attr:{"aria-pressed":"false"}});
    const review=bar.createEl("button",{type:"button",cls:"co-basket",text:"摘录篮"});
    review.onclick=()=>controls.open();
    const stopCount=bindBasket(review,controls.basket);
    const stopChecks=controls.basket.subscribe(()=>this.checkUpdates.forEach(update=>update()));
    this.unsubscribe=()=>{stopCount();stopChecks();};
    toggle.onclick=()=>{
      this.selecting=!this.selecting;
      this.showTree(this.selecting||this.treePreference);
      toggle.textContent=this.selecting?"收起选择":"选择步骤";
      toggle.setAttribute("aria-pressed",String(this.selecting));
      this.renderTree();
    };
  }

  /** A pinned second pane never navigates or replaces the primary reader. */
  openComparison(destination:Destination) {
    if(!this.live||!this.actions.compareEdit||!this.actions.compareAnnotate||!this.actions.compareApply)return;
    const primary=this.code;
    const scroll=primary && {top:primary.scrollTop,left:primary.scrollLeft};
    this.closeComparison();
    this.shell.classList.add("co-compare-active");
    this.compareDivider=this.shell.createDiv({cls:"co-compare-divider"});
    this.compareHost=this.shell.createDiv({cls:"co-reader-source co-compare-pane"});
    this.compareButton?.setAttribute("aria-pressed","true");
    this.comparison=new ComparisonPane(this.hostApp,this.compareHost,destination,this.store,{
      choose:()=>this.actions.chooseComparison?.(),close:()=>this.closeComparison(),
      edit:this.actions.compareEdit,status:this.actions.compareStatus,
      annotate:this.actions.compareAnnotate,apply:this.actions.compareApply,
    });
    if(primary&&scroll){primary.scrollTop=scroll.top;primary.scrollLeft=scroll.left;}
  }
  closeComparison() {
    const primary=this.code;
    const scroll=primary&&{top:primary.scrollTop,left:primary.scrollLeft};
    this.comparison?.close();this.comparison=undefined;
    this.compareHost?.remove();this.compareHost=undefined;
    this.compareDivider?.remove();this.compareDivider=undefined;
    this.shell?.classList.remove("co-compare-active");
    this.compareButton?.setAttribute("aria-pressed","false");
    if(primary&&scroll){primary.scrollTop=scroll.top;primary.scrollLeft=scroll.left;}
  }
  editorChanged(view:EditorView){
    if(view===this.view)this.changed();
    this.comparison?.changed(view);
  }

  private frame(via?:Arrival):Frame {
    const site=via?.call.path===this.file&&this.byId.get(via.call.entry.id);
    const branch=site&&site!==this.root?this.outlinePath(site).slice(0,-1)
      .filter(e=>e.id===this.root.id||e.kind!=="flow"&&e.kind!=="block"):this.branch;
    return {branch,route:this.route,view:this.view,file:this.file,entry:this.root,via:this.via,routeSite:this.routeSite,focusLine:this.nav?.line()??this.resumeFocus,active:this.active,panel:this.panel,
      grouped:this.grouped,closedGroups:this.closedGroups,
      mark:this.code?bookmark(this.code,this.active):this.resume,position:this.position?.()||this.state,
      collapsed:this.collapsed,sourceHidden:this.sourceHidden,details:this.details,past:this.past,future:this.future,listTop:this.list.scrollTop};
  }

  private persist() {
    const mark=this.code ? bookmark(this.code,this.active) : this.resume;
    this.storage.save({line:mark?.line||0,offset:mark?.offset||0,top:mark?.top||0,left:mark?.left||0,
      grouped:this.grouped,closedGroups:[...this.closedGroups],listTop:this.list.scrollTop,
      active:this.active,panel:this.panel,id:this.root.id,url:this.root.ref.url,width:this.width,collapsed:[...this.collapsed],details:[...this.details],
      sourceHidden:this.sourceHidden,position:this.position?.() || this.state},this.path);
  }

  private switchRoot({view,entry}:Destination,prior?:Frame,via?:Arrival) {
    this.persist();
    this.dispose?.();this.dispose=undefined;this.position=undefined;this.code=undefined;this.nav=undefined;
    this.view=view;this.file=filePath(view);
    this.root=entry;
    this.via=via;
    this.actions.visited?.(view,entry);
    this.storage=readingState(this.hostApp,view);
    const saved=this.storage.load(entry,()=>parseEntries(view.state.doc.toString()));
    if(prior?.entry.ref.url!==entry.ref.url)prior=undefined;
    this.routeSite=prior?.routeSite;
    this.branch=prior?.branch??[];
    this.panel=prior ? prior.panel : saved?.panel;
    this.pendingJump=false;this.accessLine=undefined;
    this.state=prior ? prior.position : saved?.position;
    this.resume=prior ? prior.mark : saved;
    this.resumeFocus=prior?.focusLine;
    this.grouped=prior?.grouped??!!saved?.grouped;
    this.closedGroups=prior?.closedGroups??new Set(saved?.closedGroups);
    this.restoreListTop=prior?.listTop??saved?.listTop??0;
    this.active=prior?.active||saved?.active||entry.id;
    this.collapsed=prior?.collapsed||new Set(saved?.collapsed);
    this.sourceHidden=prior?.sourceHidden ?? (saved?.sourceHidden===true);
    this.details=prior?.details||new Set(saved?.details);
    this.past=prior?.past||[];this.future=prior?.future||[];
    this.updateButtons();
    this.refresh();

  }

  private checked(frame:Frame,focus?:Entry) {
    const {view,file}=frame;
    if(!view.dom.isConnected||filePath(view)!==file)throw Error("原笔记已关闭或移动，请重新打开。");
    const text=view.state.doc.toString();
    checkBlockId(text,file,frame.entry.id);
    const entries=parseEntries(text);
    const entry=entries.find(n=>n.id===frame.entry.id);
    if(!entry||entry.ref.url!==frame.entry.ref.url)throw Error("阅读节点已移除或源码已变化，请重新打开。");
    if(focus&&focus.id!==entry.id){
      checkBlockId(text,file,focus.id);
      if(entries.find(n=>n.id===focus.id)?.ref.url!==focus.ref.url)
        throw Error("阅读节点已移除或源码已变化，请重新打开。");
    }
    return {view,entry};
  }

  private returnTo(index:number,arrival?:Pick<Frame,"via">,focus?:Entry) {
    ++this.navigationId;
    const prior=this.trail[index];
    if(!prior)return;
    let dest:Destination;
    try{dest=this.checked(prior,focus);}
    catch(e){new Notice(String(e));return;}
    // A breadcrumb can skip several functions. Keep all intervening frames
    // so a forward click advances exactly one function at a time.
    if(arrival)this.ahead=[];
    else {
      this.ahead.push(this.frame());
      for(let i=this.trail.length-1;i>index;i--)this.ahead.push(this.trail[i]);
    }
    this.trail.length=index;
    this.switchRoot(dest,prior,(arrival??prior).via);
    if(focus&&focus.id!==prior.active)this.focusStep(focus);
    prior.restoreList?.();
  }

  private forwardRoot(){
    ++this.navigationId;
    const next=this.ahead.at(-1);
    if(!next)return;
    try{
      const dest=this.checked(next);
      const site=next.via?.call;
      if(site){
        const call=this.byId.get(site.entry.id);
        checkBlockId(this.view.state.doc.toString(),this.file,site.entry.id);
        if(this.file!==site.path||call?.ref.url!==site.entry.ref.url||call.target!==site.entry.target)
          throw Error("原调用点已变化，请重新进入定义。");
      }
      this.ahead.pop();
      this.trail.push(this.frame(next.via));
      this.switchRoot(dest,next,next.via);
      return true;
    }catch(e){
      this.ahead=[];this.updateButtons();this.drawPaths();new Notice(String(e));
    }
  }

  openAccess(dest:Destination,focus:Entry,line:number|undefined,restoreList?:()=>void) {
    if(!this.live)throw Error("原阅读窗口已关闭。");
    ++this.navigationId;
    this.ahead=[];
    this.trail.push({...this.frame(),restoreList});
    this.switchRoot(dest);
    this.focusSource(focus,line);
  }

  focusSource(focus:Entry,line?:number) {
    this.accessLine=line;
    this.locate(focus,undefined,false);
    this.actions.visited?.(this.view,focus);
  }

  /** Reverse references enter the selected call site, not the function it calls. */
  openDestination(dest:Destination,via?:Arrival,keepHistory=false) {
    if(!this.live)return;
    ++this.navigationId;
    const next=this.ahead.at(-1);
    if(via&&next?.via&&dest.view===next.view&&identity(via.call)===identity(next.via.call)&&
       identity(via.definition)===identity(next.via.definition)){
      this.forwardRoot();return;
    }
    this.ahead=[];
    if(!keepHistory&&dest.view===this.view && dest.entry.id===this.root.id){
      this.via=via;this.renderTree();this.locate(this.root);return;
    }
    const index=this.trail.findIndex(frame=>frame.view===dest.view && frame.entry.id===dest.entry.id);
    if(!keepHistory&&index>=0){this.returnTo(index,{via});return;}
    this.trail.push(this.frame(via));
    this.switchRoot(dest,undefined,via);
  }

  async follow(call:Entry) {
    if(!this.live || !this.byId.has(call.id))return;
    if(call.kind==="call" && !call.target) {
      if(this.actions.relations&&hasDispatch(call.detail))this.actions.relations(call);
      else this.actions.link(call);
      return;
    }
    const token=++this.navigationId;
    const snapshot=this.snapshot;
    try {
      const dest=call.kind==="call" ? await resolveTarget(this.hostApp,this.view,call.target!) : {view:this.view,entry:call};
      if(!this.live || token!==this.navigationId || this.view.state.doc.toString()!==snapshot)return;
      if(call.kind==="call" && dest.view===this.view && dest.entry.id===this.root.id)
        new Notice("已定位到当前定义 "+dest.entry.title+"。如需修改，请在调用点选择「更改定义关联」。");
      this.openDestination(dest,call.kind==="call"?{
        call:{path:this.file,entry:call},definition:{path:filePath(dest.view),entry:dest.entry}
      }:undefined);
    } catch(error) {
      if(this.live && token===this.navigationId)new Notice(error instanceof Error?error.message:"无法进入函数定义，请检查关联。");
    }
  }

  navigationGuard(){
    const id=++this.navigationId;
    return ()=>this.live&&this.navigationId===id;
  }

  isSelecting(){return this.selecting;}
  currentEntry(){return this.byId.get(this.active)??this.root;}

  openSection(dest:Destination){
    if(this.view===dest.view&&this.includesNode(dest.entry.id))this.locate(dest.entry);
    else this.openDestination(dest);
  }

  includesNode(id:string) {
    return this.byId.has(id);
  }

  focusField(entry:Entry) {
    this.actions.visited?.(this.view,entry);
    this.locate(entry);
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

  private stop():Stop {
    const mark=this.code ? bookmark(this.code,this.active) : this.resume;
    return {line:0,offset:0,top:0,left:0,...mark,active:this.active,panel:this.panel,
      position:this.position?.() || this.state};
  }

  private record(entry?:Entry) {
    this.past.push(this.stop());
    if(this.past.length>100)this.past.shift();
    this.future=[];
    if(!entry||!this.ahead.at(-1)?.via||!this.branch.some(e=>e.id===entry.id))this.ahead=[];
    this.updateButtons();
  }

  private travel(from:Stop[],to:Stop[]) {
    while(from.length) {
      const target=from.pop()!;
      const entry=this.byId.get(target.active);
      if(!entry)continue;
      to.push(this.stop());
      this.nav?.restore();
      this.locate(entry,target);
      break;
    }
    this.updateButtons();
  }

  private panelFor(entry:Entry) {
    if(contains(this.root.ref,entry.ref))return this.root;
    // A logical parent can be a call site in a different file. Only use
    // ancestors with a matching permalink base and a fully enclosing range.
    let candidate=entry;
    for(let n:Entry|undefined=entry;n;n=this.byId.get(this.parents.get(n.id) || "")) {
      if(!contains(n.ref,entry.ref))continue;
      candidate=n;
      if(n.kind==="function")break;
    }
    return candidate;
  }

  private jump(nav:Navigation,entry:Entry,owner:Entry) {
    const {start,end}=entry.ref;
    const accessLine=this.accessLine;
    this.accessLine=undefined;
    if(accessLine!==undefined&&accessLine>=start&&accessLine<=end){nav.jump(accessLine,accessLine,false);return;}
    nav.jump(start,entry.id===owner.id && (entry.kind==="function"||declaration(entry)?.field==="") ? start : end,false);
  }

  private locate(entry:Entry,target?:Stop,record=true) {
    if(!this.byId.has(entry.id))return;
    ++this.navigationId;
    if(record)this.accessLine=undefined;
    if(!target&&record)this.record(entry);
    const owner=this.panelFor(entry);
    const next=owner.id===this.root.id ? undefined : {id:owner.id,url:owner.ref.url};
    const switchPane=next?.id!==this.panel?.id;
    const returning=target && target.panel?.id===next?.id && target.panel?.url===next?.url ? target : undefined;
    const old=this.active;
    this.active=entry.id;this.resumeFocus=undefined;
    this.sourceHidden=false;
    const wasClosed=this.collapsed.delete(owner.id);
    if(this.grouped)for(let e:Entry|undefined=entry;e;e=this.byId.get(this.parents.get(e.id)||"")){
      if(declaration(e)?.field)this.closedGroups.delete(e.fieldGroup||"");
    }
    for(let p=this.parents.get(entry.id);p;p=this.parents.get(p)) this.collapsed.delete(p);
    if(switchPane || !this.nav) {
      if(switchPane) {
        this.panel=next;
        this.position=undefined;
        this.state=returning?.position || [...this.past].reverse().find(p=>
          p.panel?.id===next?.id && p.panel?.url===next?.url)?.position;
      }
      this.resume=returning;
      this.pendingJump=!returning || entry.id!==owner.id;
      if(switchPane || !this.source.querySelector(".co-preview"))this.refresh();
      else {this.drawPaths();this.renderTree();}
      return;
    }
    this.drawPaths();
    if(wasClosed||this.routeSite===old||this.routeSite===entry.id||!this.itemById.has(entry.id)) this.renderTree();
    else {
      this.itemById.get(old)?.classList.remove("is-active");
      this.itemById.get(entry.id)?.classList.add("is-active");
    }
    this.list.querySelector<HTMLElement>(".co-reader-item.is-active")?.scrollIntoView?.({block:"nearest"});
    this.jump(this.nav,entry,owner);
    if(returning && this.code)restorePosition(this.code,returning);
  }

  private refresh() {
    if (!this.view.dom.isConnected || filePath(this.view)!==this.file) { this.close();return; }
    this.snapshot=this.view.state.doc.toString();
    const rows=rowsFor(parseEntries(this.snapshot));
    const at=rows.findIndex(r=>r.entry.id===this.root.id);
    if (at<0) {new Notice("阅读节点已移除，已返回笔记。");this.close();return;}
    const outline=rows[at].entry;
    const scope=rows.slice(at,at+1);
    for(let i=at+1;i<rows.length && rows[i].block===rows[at].block && rows[i].depth>rows[at].depth;i++) scope.push(rows[i]);
    const oldEntries=this.byId;
    this.path=scope.map(row=>row.entry);
    this.byId=new Map(this.path.map(e=>[e.id,e]));
    this.parents=new Map(scope.map(r=>[r.entry.id,r.parent]));
    const same=rangeKey(outline.ref)===rangeKey(this.root.ref);
    const selected=this.panel && this.byId.get(this.panel.id);
    const invalid=this.panel && selected?.ref.url!==this.panel.url;
    const previous=this.position?.() || this.state;
    const priorPanel=this.panel && oldEntries.get(this.panel.id);
    if(same && invalid && selected && priorPanel && priorPanel.ref.url===this.panel?.url && contains(selected.ref,priorPanel.ref)) {
      // Expanding the visible definition is an edit to this panel, not
      // navigation away from it. Never reuse coordinates from a stale session.
      this.panel={id:selected.id,url:selected.ref.url};
      this.state=previous && expandedPosition(previous,priorPanel.ref,selected.ref);
    } else if (!same || invalid) {
      const grows=!this.panel && contains(outline.ref,this.root.ref);
      this.state=grows && previous ? expandedPosition(previous,this.root.ref,outline.ref) : undefined;
      this.past=[];this.future=[];this.ahead=[];this.updateButtons();
      if(!same){this.collapsed.clear();this.details.clear();}
      this.panel=undefined;this.pendingJump=false;
      this.resume=undefined;this.active=outline.id;this.sourceHidden=false;
    } else this.state=previous;
    this.root=outline;
    const root=(this.panel && selected) || outline;
    if(!this.byId.has(this.active))this.active=root.id;
    if(this.code)this.restoreListTop=this.list.scrollTop;
    this.dispose?.();this.dispose=undefined;this.nav=undefined;this.position=undefined;this.code=undefined;
    const children=descendants(scope,scope.findIndex(r=>r.entry.id===root.id),localDefinitions(rows,()=>this.snapshot));
    const childrenById=new Set(children.map(e=>e.id));
    const layout=declaration(outline)?.field===""?fieldLayout(scope):undefined;
    const compactRows=layout?scope:projectRows(scope,()=>blockIdLines(this.snapshot));
    this.pathRows=new Map(compactRows.map(row=>[row.entry.id,row]));
    this.drawPaths();
    const branches=new Set(scope.filter(r=>r.hasChildren).map(r=>r.entry.id));
    for (const id of this.collapsed) if (!branches.has(id)) this.collapsed.delete(id);
    const ancestry:string[]=[];
    for(let id:string|undefined=root.id;id;id=this.parents.get(id))ancestry.push(id);
    const rootClosed=()=>this.sourceHidden || ancestry.some(id=>this.collapsed.has(id));
    const initiallyClosed=rootClosed();
    let sourceLines:string[]=[];
    let expandAll:(()=>void)|undefined;
    const changeGroup=(fields:Entry[],rename=false)=>{
      const snapshot=this.snapshot,view=this.view;
      new FieldGroupModal(this.hostApp,layout!.fields,fields,rename,name=>{
        if(!this.live||this.view!==view||this.root.id!==outline.id||view.state.doc.toString()!==snapshot){
          new Notice("笔记已变化，请重新打开分组。");return false;
        }
        if(!this.actions.group?.(fields,name))return false;
        this.closedGroups.delete(name);
        return true;
      }).open();
    };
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
      for(const id of ancestry)this.collapsed.delete(id);
      this.sourceHidden=false;
      updateFolds();
    };
    const show=(entry:Entry)=>this.locate(entry);
    this.renderTree=()=>{
      const orders=this.actions.orders;
      const numbered=orders.settings(orders.scope(this.view)).numbered;
      this.numbers.title=numbered?"隐藏编号":"显示编号";
      this.numbers.setAttribute("aria-label",this.numbers.title);
      this.numbers.setAttribute("aria-pressed",String(numbered));
      this.unloadNotes();
      const {markdown,unload}=noteRenderer(this.hostApp,this.view);
      const hover=layout?fieldHover(this.contentEl,this.list,()=>noteRenderer(this.hostApp,this.file),entry=>this.actions.edit(entry)):undefined;
      const inlineStops:(()=>void)[]=[];
      this.unloadNotes=()=>{inlineStops.forEach(stop=>stop());hover?.dispose();unload();};
      const top=this.restoreListTop??this.list.scrollTop;
      this.code?.querySelectorAll(".co-field-hover").forEach(r=>r.classList.remove("co-field-hover"));
      this.checkUpdates=[];
      this.itemById.clear();
      this.list.replaceChildren();
      this.list.classList.toggle("co-structure-list",!!layout);
      this.compactButton.hidden=compactRows===scope||this.selecting||numbered;
      this.compactButton.title=this.compact?"显示完整大纲":"合并重复节点";
      this.compactButton.setAttribute("aria-label",this.compactButton.title);
      const display:Array<DisplayRow|(()=>void)>=layout?[...layout.flat]:
        this.compact&&!this.selecting&&!numbered?compactRows:scope;
      if(layout){
        const summary=this.list.createDiv({cls:"co-struct-summary"});
        summary.createEl("strong",{text:"已记录 "+layout.fields.length+" 个字段"});
        const all=summary.createEl("button",{type:"button",text:"查看全部源码"});
        all.onclick=()=>{
          if(this.panel||rootClosed()){
            this.panel=undefined;this.sourceHidden=false;this.collapsed.clear();
            this.state=undefined;this.position=undefined;this.resume=undefined;this.pendingJump=true;this.active=outline.id;
            this.refresh();
          }else{
            expandAll?.();
            if(this.code)this.code.scrollTop=0;
          }
        };
        const modes=summary.createDiv({cls:"co-field-modes"});
        for(const grouped of [false,true]){
          const mode=modes.createEl("button",{type:"button",text:grouped?"按分组":"声明顺序"});
          mode.setAttribute("aria-pressed",String(grouped===this.grouped));
          mode.onclick=()=>{
            if(this.grouped===grouped)return;
            this.grouped=grouped;this.renderTree();this.persist();
          };
        }
        if(this.grouped){
          display.length=1;
          if(!this.collapsed.has(outline.id)){
            for(const [key,sections] of layout.groups){
              const closed=this.closedGroups.has(key);
              // Insert the title independently of its rows, even for collapsed groups.
              display.push(()=>{
                const bar=this.list.createDiv({cls:"co-group-heading"});
                const b=bar.createEl("button",{type:"button",text:(key||"未分组")+" · "+sections.length});
                b.setAttribute("aria-expanded",String(!closed));
                b.onclick=()=>{
                  if(!this.closedGroups.delete(key))this.closedGroups.add(key);
                  this.renderTree();this.persist();
                };
                if(key&&this.actions.group)control(bar,"pencil","重命名分组 "+key,()=>changeGroup(sections.map(s=>s[0].entry),true));
              });
              if(!closed)display.push(...sections.flat());
            }
            if(layout.other.length){
              display.push(()=>this.list.createDiv({cls:"co-group-heading",text:"其他节点"}));
              display.push(...layout.other);
            }
          }
        }
      }
      const hiddenRanges=new Set(this.nav?.folds() || this.state?.folded);
      let skip=Infinity;
      for (const row of display) {
        if(typeof row==="function"){row();continue;}
        if (row.depth>skip) continue;
        const {entry,site,snippet}=row;
        const nested=site&&row.parent===site.id;
        const branch=nested?site:entry;
        // Keep the call line visible in the source. Only the merged definition's
        // children are temporarily hidden, independent of saved tree folds.
        const atSite=row.hasChildren&&site?.id===this.active&&this.routeSite===this.active;
        const folded=atSite||this.collapsed.has(entry.id)||this.collapsed.has(branch.id);
        skip=folded ? row.depth : Infinity;
        const line=this.list.createDiv({cls:"co-reader-item"});
        const {kind,color,icon}=layout?{kind:entry.kind,...entry.style}:rowAppearance(row);
        if(kind)line.dataset.kind=kind;
        line.dataset.node=entry.id;line.dataset.color=color;
        const level=row.depth-rows[at].depth;
        line.style.setProperty("--level",String(level));
        if(level>0)line.addClass("co-nested");
        if(site)line.dataset.site=site.id;
        for(const node of [entry,site,snippet]){
          if(!node)continue;
          this.itemById.set(node.id,line);
          if(node.id===this.active)line.addClass("is-active");
        }
        orders.bind(this.view,row,line,line,numbered,outline.id,!!layout||!!site||!!snippet);
        if(this.selecting&&this.actions.excerpts){
          this.checkUpdates.push(basketCheck(line,this.actions.excerpts,{path:this.file,entry},this.via));
        }
        if (row.hasChildren||folded) {
          const arrow=control(line,folded?"chevron-right":"chevron-down",folded?"展开分支":"收起分支",()=>{
            if(folded){
              if(atSite)this.routeSite=undefined;
              this.collapsed.delete(branch.id);
              this.collapsed.delete(entry.id);
            }else this.collapsed.add(branch.id);
            updateFolds();
          });
          arrow.setAttribute("aria-expanded",String(!folded));
        } else if(!expandable(entry))line.createSpan({cls:"co-reader-dot"});
        if(expandable(entry))inlineStops.push(inlineDefinition({
          app:this.hostApp,view:this.view,store:this.store,open:this.inlineOpen,actions:this.actions.excerpts
        },this.list,line.createSpan("co-inline-slot"),entry,level+1));
        const body=line.createDiv({cls:"co-reader-caption"});
        const decl=declaration(entry);
        const heading=layout?body:body.createDiv({cls:"co-reader-headline"});
        const name=heading.createEl("button",{type:"button",cls:"co-reader-name"});
        const title=name.createSpan();
        if(icon!=="none"&&(layout||entry.kind!=="block"||icon!=="layers")){
          const symbol=title.createSpan();
          if(icon==="square-function")symbol.addClass("co-reader-symbol");
          setIcon(symbol,icon);
        }
        const caption=layout&&decl?.field||row.displayTitle||entry.title;
        title.createSpan({text:caption});
        const precise=layout&&decl?.field&&entry.ref.url!==outline.ref.url&&sourceLines.length&&contains(root.ref,entry.ref);
        const description=precise?fieldDescription(entry,sourceLines):undefined;
        const summary=entry.note||(entry.title!==caption?entry.title:entry.fieldType||description?.type);
        const card=decl&&hover?.bind(line,name,entry,caption,summary);
        const headline=card?.head??heading;
        const render=(cls:string,text:string,owner=entry)=>{
          const brief=cls==="co-reader-note";
          const wrap=brief?body.createDiv("co-reader-brief"):body;
          if(brief)annotationButton(wrap,this.hostApp,this.file,owner);
          const el=wrap.createDiv({cls});
          markdown(el,text);
          el.ondblclick=e=>{
            if(!(e.target as HTMLElement).closest("a,button,input"))this.actions.edit(owner);
          };
        };
        if(entry.status){
          const badge=this.actions.status?headline.createEl("button",{type:"button",attr:{title:"修改分析状态 · "+statusLabel(entry.status)}}):headline.createSpan();
          styleStatus(badge,entry.status);
          if(!layout){
            badge.setAttribute("aria-label",badge.title||statusLabel(entry.status));
            badge.empty();setIcon(badge,analysisStatuses[entry.status].icon);
          }
          if(this.actions.status)badge.onclick=()=>this.actions.status?.(entry);
        }
        if(site?.note)render("co-reader-note",site.note,site);
        if (!card&&entry.note) render("co-reader-note",entry.note);
        name.title=entry.ref.path+" "+label(entry.ref);
        const parent=row.parent && this.byId.get(row.parent);
        const outside=parent&&!contains(parent.ref,entry.ref);
        if(layout&&!card&&outside) {
          name.createSpan({cls:"co-reader-outside",text:"↗ "+label(entry.ref),attr:{title:name.title}});
        }
        if(!layout&&decl?.field)renderFieldType(headline,entry,this.actions.typeJump,undefined,this.actions.relations);
        if(card&&decl?.field){
          line.addClass("co-field-row");
          if(description?.raw&&(entry.fieldType||description.type))card.meta.createEl("code",{text:description.raw});
          renderFieldType(card.meta,entry,this.actions.typeJump,description,this.actions.relations);
          if(description){
            const preview=(on:boolean)=>{
              for(let n=entry.ref.start;n<=entry.ref.end;n++)
                this.code?.querySelector('.co-preview-row[data-line="'+n+'"]')?.classList.toggle("co-field-hover",on);
            };
            line.onmouseenter=()=>preview(true);
            line.onmouseleave=()=>preview(false);
            name.onfocus=()=>preview(true);
            name.onblur=()=>preview(false);
          }
          if(this.actions.group){
            const b=card.links.createEl("button",{type:"button",cls:"co-group-assign",text:entry.fieldGroup||"＋ 分组"});
            b.title="设置分组 "+decl.qualified;b.onclick=()=>changeGroup([entry]);
          }
        }
        if(card)name.removeAttribute("title");
        else if(decl)name.title="struct "+decl.qualified+" · "+name.title;
        else if(kind)name.title=kinds[kind].label+" · "+name.title;
        if(row.displayTitle && row.displayTitle!==entry.title)name.title=entry.title+"\n"+name.title;
        if(site && site.title!==entry.title && shortRustTitle(site))name.title=site.title+"\n"+name.title;
        if(site)name.title+="\n调用点 · "+site.ref.path+" "+label(site.ref);
        name.onclick=()=>{
          if(entry.kind==="call"&&(layout||entry.target))void this.follow(entry);
          else show(entry);
        };
        const call=site??(entry.kind==="call"?entry:undefined);
        const tail=layout?line:line.createDiv("co-reader-tail");
        if(!layout&&(outside||kind==="function"||kind==="call")){
          tail.createSpan({cls:"co-reader-range",text:label(entry.ref),attr:{title:name.title}});
        }
        const buttons=card?.tools??(layout?line:tail.createDiv("co-reader-buttons"));
        if(call) {
          const action=call.target?"进入定义":hasDispatch(call.detail)?"源码关系":"关联定义";
          const go=(layout?headline:buttons).createEl("button",{type:"button",cls:"co-call-target",attr:{title:action,"aria-label":action}});
          if(layout)go.textContent=action;
          else setIcon(go,call.target?"arrow-up-right":hasDispatch(call.detail)?"network":"link");
          go.onclick=()=>void this.follow(call);
        }
        const isRoot=entry.id===root.id;
        if (isRoot || (childrenById.has(entry.id) && !rootClosed())) {
          const hidden=isRoot ? rootClosed() : folded || hiddenRanges.has(entry.id);
          const source=control(buttons,"code-xml",hidden?"展开本节点源码":"收起本节点源码",()=>{
            if (!isRoot) {toggleRange?.(entry.id);return;}
            if (hidden) revealRoot();
            else {this.sourceHidden=true;updateFolds();}
          });
          source.addClass("co-source-toggle");
          source.setAttribute("aria-expanded",String(!hidden));
          source.disabled=!isRoot && !toggleRange;
        }
        const actions=card?.tools??line.createDiv({cls:"co-reader-item-tools"});
        if(!layout){
          const more=control(buttons,"ellipsis","更多操作 "+entry.title,()=>{
            const open=!!actions.hidden;
            for(const other of this.list.querySelectorAll<HTMLElement>(".co-reader-item-tools:not([hidden])")){
              other.hidden=true;
              other.parentElement?.classList.remove("co-tools-open");
              other.parentElement?.querySelector(".co-reader-more")?.setAttribute("aria-expanded","false");
            }
            actions.hidden=!open;
            line.classList.toggle("co-tools-open",open);
            more.setAttribute("aria-expanded",String(open));
          });
          more.addClass("co-reader-more");
          more.setAttribute("aria-expanded","false");
          actions.hidden=true;
          line.appendChild(actions);
          actions.onkeydown=event=>{
            if(event.key==="Escape"){event.stopPropagation();actions.hidden=true;line.classList.remove("co-tools-open");more.setAttribute("aria-expanded","false");more.focus();}
          };
        }
        if(this.actions.favorite)control(actions,"bookmark","收藏或取消收藏 "+entry.title,()=>this.actions.favorite!(entry));
        if(this.actions.relations)control(actions,"network","源码关系 "+entry.title,()=>this.actions.relations!(entry));
        if(this.store.openEditor)control(actions,"terminal","在编辑器中打开 "+entry.title,()=>this.store.openEditor!(editorRange(entry)));
        if(this.actions.access&&(!decl||decl.field)){
          const records=accesses(entry.detail);
          if(decl||records.length){
            const names=[...new Set(records.map(a=>a.qualified))];
            const short=names[0]?.split(".").at(-1)||"字段";
            const link=(card?.links??headline).createEl("button",{type:"button",cls:"co-call-target co-access-open",
              text:decl?"已记录访问":short+(names.length>1?" +"+(names.length-1):"")});
            link.setAttribute("aria-description",records.map(a=>"L"+a.line+" "+a.operation+" "+a.qualified).join("\n"));
            link.title=(decl?"已记录访问 ":"关联字段 ")+entry.title;
            link.onclick=()=>this.actions.access?.(entry);
          }else control(actions,"list-plus","关联字段 "+entry.title,()=>this.actions.access?.(entry));
        }
        if(this.actions.status&&!entry.status)control(actions,"list-checks","设置分析状态 "+entry.title,()=>this.actions.status?.(entry));
        if(call){
          control(actions,"crosshair","定位调用点 "+call.title,()=>show(call));
          if(call.target||hasDispatch(call.detail))control(actions,"link","更改定义关联 "+call.title,()=>this.actions.link(call));
        }
        if(site)control(actions,"pencil-line","编辑调用点 "+site.title,()=>this.actions.edit(site));
        if(snippet)control(actions,"locate","定位逻辑块 "+label(snippet.ref),()=>show(snippet));
        if(this.actions.references)control(actions,"git-merge","查看反向引用 "+entry.title,()=>this.actions.references?.(entry));
        const detail=layout?accessDetail(entry.detail):proseEditor(entry.detail).prose;
        if(card&&(entry.note||detail.trim()||entry.lineNotes.size)){
          annotationButton(actions,this.hostApp,this.file,entry);
        }else if(!entry.note&&(detail.trim()||entry.lineNotes.size)){
          const open=annotationButton(headline,this.hostApp,this.file,entry);
          if(layout)line.insertBefore(open,actions);
        }
        if(!card&&detail.trim()) {
          const expanded=this.details.has(entry.id);
          const toggle=control(line,"message-square-text",(expanded?"隐藏详情 ":"显示详情 ")+entry.title,()=>{
            if(!this.details.delete(entry.id))this.details.add(entry.id);
            this.renderTree();
            this.persist();
          });
          toggle.addClass("co-detail-toggle");
          if(layout)line.insertBefore(toggle,actions);
          else headline.appendChild(toggle);
          toggle.setAttribute("aria-expanded",String(expanded));
          if(expanded)render("co-reader-detail",detail);
        }
        control(actions,"pencil","编辑 "+entry.title,()=>this.actions.edit(entry));
        control(actions,"trash-2","删除 "+entry.title,()=>this.actions.remove(entry));
      }
      this.list.scrollTop=top;
      if(this.code||rootClosed())this.restoreListTop=undefined;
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
      editor:this.view,position:this.state,notes:root.lineNotes,annotationRenderer:()=>noteRenderer(this.hostApp,this.view),
      save:(line,text,position,owner)=>{
        this.state=position;
        return fresh() && this.actions.annotate(owner||root,line,text);
      },
      ranges:{
        mountDefinition:annotationDefinitions(this.hostApp,this.view,this.store,this.actions.excerpts),
        externalDefinition:externalDefinitions(this.hostApp,this.file),
        entry:root,children,inlineOnly:false,toggleLayout:()=>{},reader:true,
        tree:{closed:this.collapsed,expand:ids=>{
          for(const id of ids) this.collapsed.delete(id);
          updateFolds();
        }},
        controls:(refresh,toggle,expand)=>{refreshRanges=refresh;toggleRange=toggle;expandAll=expand;},
        onFold:()=>{this.renderTree();this.persist();},
        addField:line=>{if(fresh())this.actions.orders.addField(this.view,root,line);},
        symbol:this.actions.relations?(e,s)=>this.actions.relations!(e,undefined,s):undefined,
        access:this.actions.access,
        locate:show,edit:this.actions.edit,status:this.actions.status,follow:e=>void this.follow(e),
        relink:this.actions.link,
        apply:(draft,more,position)=>{
          this.state=position;
          return fresh() && this.actions.apply(root,draft,more);
        },
      },
      onJump:()=>this.record(),
      ready:(nav,code,position,lines)=>{
        sourceLines=lines;
        this.nav=nav;this.code=code;this.position=position;
        this.renderTree();
        const active=this.byId.get(this.active);
        if(active && contains(root.ref,active.ref)) {
          if(this.pendingJump)this.jump(nav,active,root);
          else if(active.id!==root.id)nav.highlight(active.ref.start,active.ref.end);
        }
        if(this.pendingJump || this.resume) {
          const jumping=this.pendingJump;
          this.pendingJump=false;
          // The top visible row and the selected source line are independent.
          if(this.resume&&!jumping&&this.resumeFocus!==undefined)nav.restoreFocus(this.resumeFocus);
          if(this.resume)restorePosition(code,this.resume);
          this.resumeFocus=undefined;
          if(jumping)this.list.querySelector<HTMLElement>(".is-active")?.scrollIntoView?.({block:"nearest"});
          this.resume=undefined;
        }
      },
    });
  }

  shutdown(){if(this.live)super.close();}

  onClose() {
    this.live=false;
    this.actions.library?.dismiss(this.shell);
    this.pathObserver?.disconnect();
    this.actions.entries?.listeners.delete(this.drawEntryRoute);
    this.unsubscribe?.();this.checkUpdates=[];
    this.closeComparison();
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
