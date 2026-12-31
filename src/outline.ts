import {annotationDefinitions,inlineDefinition,expandable} from "./inline-definition";
import {shortRustTitle} from "./rust-titles";
import type {SymbolSelection} from "./symbols";
import {noteRenderer} from "./note-renderer";
export {noteRenderer} from "./note-renderer";
import {externalDefinitions,localDefinitions,sameDefinition} from "./annotation-definitions";
import {hasDispatch} from "./relations";
import {accessDetail,type AccessSelection} from "./field-access";
import {declaration} from "./declarations";
import {renderFieldType} from "./field-groups";
import {bindings} from "./reuse";
import {groupId} from "./archive";
import { styleStatus, statusLabel } from "./analysis-state";
import { OrderControls, orderChanged } from "./order";
import { noteScope } from "./reading-state";
import { loadFolds, saveFolds, sectionFolds } from "./folds";
import {editorRange, label, rangeKey, expanded, descendants, LinkedEntry, RangeDraft } from "./ranges";
import { sameNotes } from "./annotations";
import { EditorState, Extension, Range, StateEffect, StateField } from "@codemirror/state";
import { Decoration, DecorationSet, EditorView, ViewPlugin, WidgetType } from "@codemirror/view";
import { FlowState, FlowView, renderFlow } from "./flow";
import {bindBasket,type BasketControls} from "./excerpt-basket";
import { kinds } from "./kinds";
import { App, editorInfoField, editorLivePreviewField, setIcon } from "obsidian";
import { SourceStore } from "./source";
import { expandedPosition, renderPreview, PreviewPosition } from "./preview";

import {backlinks,linkedBlocks,unannotatedMethods} from "./method-filter";
import {compactRows,rowAppearance,type DisplayRow} from "./compact-rows";
import { Entry, Marker, blockIdLines, scanNote, parseScanned, width } from "./formats";
export { Entry, literalLines, parseEntries, width } from "./formats";

type MethodFilter = "off" | number;
type Toggle = { kind: "group" | "source" | "tree" | "detail" | "inline" | "full" | "filtered"; id: string; unfold?:string };
type ViewState = {
  scope: string;
  group: Set<string>;
  inline: Set<string>;
  raw: Set<string>;
  full: Set<string>;
  filtered: Set<string>;
  backlinks: ReturnType<typeof backlinks>;
  revealed?: string;
  located?: string;
  flow: Map<string,FlowState>;
  versions: Map<string,string>;
  lastSource: Set<string>;
  source: Set<string>;
  tree: Set<string>;
  detail: Set<string>;
  decorations: DecorationSet;
};
const linksResolved=StateEffect.define<null>();
const toggle = StateEffect.define<Toggle>();
export const readingVersionChanged=StateEffect.define<null>();
export const revealParents = StateEffect.define<string[]>();
export const locateRow = StateEffect.define<string[]>();
export const allRows = StateEffect.define<"raw" | "outline" | "restoreSource" | "hideSource" | "expand" | "fold" | "details" | "hideDetails">();

const showFlow = StateEffect.define<{block:string; state:FlowState}>();
const blockAction = StateEffect.define<{block:string; action:Parameters<typeof allRows.of>[0]}>();
type Row = { ordinal:string; block:string; first: boolean; entry: Entry; depth: number; parent?: string; hasChildren: boolean; hidden: boolean };
export function rowsFor(entries: Entry[], folded: Set<string> = new Set()): Row[] {
  const rows: Row[] = [];
  const stack: Row[] = [];
  const counters:number[]=[];
  for (const entry of entries) {
    const prev = rows[rows.length - 1];
    // A blank line or unrelated Markdown ends the structured list.
    const first = !prev || entry.from > prev.entry.to + 1;
    if (first) counters.length = stack.length = 0;
    while (stack.length && width(stack[stack.length - 1].entry.indent) >= width(entry.indent)) stack.pop();
    const parent = stack[stack.length - 1];
    if (parent) parent.hasChildren = true;
    counters.length=stack.length+1;
    counters[stack.length]=(counters[stack.length] || 0)+1;
    const row: Row = {
      ordinal:counters.join("."),
      block:first ? entry.id : prev.block, first, entry, depth: stack.length, parent: parent?.entry.id,
      hasChildren: false, hidden: !!parent && (parent.hidden || folded.has(parent.entry.id)),
    };
    rows.push(row);
    stack.push(row);
  }
  return rows;
}

export function outlineExtension(
  store: SourceStore,
  edit: (entry: Entry, view: EditorView) => void,
  add: (view: EditorView, after?: Entry, top?: boolean, separate?:boolean) => void,
  remove?: (entry: Entry, view: EditorView) => void,
  annotate?: (entry: Entry, view: EditorView, line: number, text: string) => boolean,
  app?: App,
  extract?: (entry:Entry, view:EditorView, draft:RangeDraft, more:boolean,
    preserve:(commit:()=>boolean)=>boolean) => boolean,
  read?: (entry:Entry,view:EditorView)=>void,
  definition?: (owner:Entry,view:EditorView,call:Entry,link:boolean)=>void,
  rename?: (entry:Entry,view:EditorView,title:string)=>void,
  orders?:OrderControls,
  references?: (entry:Entry,view:EditorView)=>void,
  status?: (entry:Entry,view:EditorView)=>void,
  version?: (entry:Entry,view:EditorView)=>void,
  perspective?:()=>string,
  shared?:(entry:Entry,view:EditorView,sha:string)=>void,
  access?:(entry:Entry,view:EditorView,selection?:AccessSelection)=>void,
  excerpts?:BasketControls,
  relations?:(entry:Entry,view:EditorView,selection?:SymbolSelection|string)=>void,
  favorite?:(entry:Entry,view:EditorView)=>void,
  typeJump?:(entry:Entry,view:EditorView)=>void,
): Extension {
  const inlineOpen=new WeakMap<EditorView,Set<string>>();
  const positions = new WeakMap<EditorView, Map<string,()=>PreviewPosition>>();
  const cleanup = new WeakMap<HTMLElement, () => void>();
  const refreshRow = new WeakMap<HTMLElement, (open:boolean,any:boolean,numbered:boolean,methods?:MethodFilter)=>void>();
  class OutlineWidget extends WidgetType {
    constructor(
      readonly scope: string,
      readonly row: DisplayRow,
      readonly sourceOpen: boolean,
      readonly treeClosed: boolean,
      readonly detailOpen: boolean,
      readonly markdown: string | null,
      readonly toolbarState: string,
      readonly groupTitle: string,
      readonly groupClosed: boolean,
      readonly anyDetail: boolean,
      readonly children: LinkedEntry[],
      readonly inlineOnly: boolean,
      readonly collapsed: ReadonlySet<string>,
      readonly numbered:boolean,
      readonly flow?:FlowView,
      readonly tabs?:{entry:Entry;label:string}[],
      readonly reading="",
      readonly methods?:MethodFilter,
      readonly located=false,
    ) { super(); }
    eq(other: WidgetType): boolean {
      return other instanceof OutlineWidget && this.located===other.located && this.methods===other.methods && this.numbered===other.numbered && this.detailOpen===other.detailOpen && this.anyDetail===other.anyDetail && this.sameContent(other);
    }
    updateDOM(dom:HTMLElement,_view:EditorView,previous?:WidgetType) {
      // A detail toggle must not rebuild the code panel or discard an input draft.
      const refresh=refreshRow.get(dom);
      if (!refresh || !(previous instanceof OutlineWidget) || !this.sameContent(previous)) return false;
      dom.classList.toggle("co-located",this.located);
      refresh(this.detailOpen,this.anyDetail,this.numbered,this.methods);
      return true;
    }
    private sameContent(other:OutlineWidget) {
      // Parsed entries are shared until the document changes. A flow widget
      // covers its whole block, so a change to any descendant must refresh it.
      if (this.flow || other.flow) {
        if (this.flow?.state!==other.flow?.state || this.row.entry!==other.row.entry) return false;
      }
      if(expandable(this.row.entry)&&this.row.entry!==other.row.entry)return false;
      if(this.reading!==other.reading||this.tabs?.length!==other.tabs?.length || this.tabs?.some((t,i)=>t.entry!==other.tabs?.[i].entry))return false;
      return this.row.site===other.row.site && this.row.snippet===other.row.snippet &&
        this.row.ordinal===other.row.ordinal && this.row.displayTitle===other.row.displayTitle &&
        this.row.parent===other.row.parent && this.row.block===other.row.block &&
        this.groupTitle===other.groupTitle && this.groupClosed===other.groupClosed &&
        this.scope === other.scope && this.inlineOnly === other.inlineOnly && this.children.length === other.children.length && this.children.every((entry,i) => {
        const prior = other.children[i];
        return this.collapsed.has(entry.id)===other.collapsed.has(entry.id) && entry.kind===prior.kind && entry.target===prior.target && entry.id === prior.id && entry.from === prior.from && rangeKey(entry.ref) === rangeKey(prior.ref) &&
          sameDefinition(entry.definition,prior.definition) && entry.path === prior.path && entry.rangePath===prior.rangePath && entry.ancestors.every((id,k)=>id===prior.ancestors[k]) &&
          entry.fieldType===prior.fieldType && entry.note === prior.note && entry.detail===prior.detail && entry.status===prior.status && sameNotes(entry.lineNotes,prior.lineNotes) &&
          entry.style.color === prior.style.color && entry.style.icon === prior.style.icon;
      }) && this.markdown === other.markdown && this.toolbarState === other.toolbarState &&
        this.row.entry.kind===other.row.entry.kind && this.row.entry.target===other.row.entry.target && this.row.entry.status===other.row.entry.status &&
        this.row.entry.style.icon === other.row.entry.style.icon && this.row.entry.style.color === other.row.entry.style.color &&
        this.row.first === other.row.first && this.row.entry.id === other.row.entry.id &&
        this.row.entry.from === other.row.entry.from && this.row.entry.to === other.row.entry.to &&
        this.row.entry.fieldType===other.row.entry.fieldType && this.row.entry.title === other.row.entry.title && this.row.entry.note === other.row.entry.note &&
        sameNotes(this.row.entry.lineNotes,other.row.entry.lineNotes) &&
        this.row.entry.detail === other.row.entry.detail && rangeKey(this.row.entry.ref) === rangeKey(other.row.entry.ref) &&
        this.row.depth === other.row.depth && this.row.hasChildren === other.row.hasChildren &&
        this.sourceOpen === other.sourceOpen && this.treeClosed === other.treeClosed;
    }
    toDOM(view: EditorView): HTMLElement {
      const { entry, depth, hasChildren, site, snippet } = this.row;
      const host = createDiv();
      host.className = "co-entry";
      if(this.located)host.classList.add("co-located");
      host.style.setProperty("--co-depth", String(depth));
      host.dataset.coId = entry.id;
      if(site)host.dataset.coSite=site.id;
      if(snippet)host.dataset.coSnippet=snippet.id;
      const body = host.createDiv({cls: "co-body"});
      const row = body.createDiv({ cls: this.sourceOpen ? "co-row co-open" : "co-row" });
      const left = row.createDiv({ cls: depth ? "co-left co-child" : "co-left" });
      const button = (parent: HTMLElement, cls: string, text: string, title: string, action: () => void): HTMLButtonElement => {
        const b = parent.createEl("button", { cls, text, attr: { type: "button", title, "aria-label": title } });
        b.addEventListener("mousedown", e => e.preventDefault());
        b.addEventListener("click", e => { e.preventDefault(); e.stopPropagation(); action(); });
        return b;
      };
      const change = (kind: Toggle["kind"]) => {
        const unfold=site&&site.id===this.row.parent&&this.collapsed.has(site.id)?site.id:undefined;
        view.dispatch({effects:toggle.of({kind,id:entry.id,unfold})});
      };
      const navigate=(state:FlowState)=>{
        const effects:StateEffect<unknown>[]=[showFlow.of({block:this.row.block,state})];
        if (!this.row.first || this.flow) {
          const root=entriesFor(view.state).find(e=>e.id===this.row.block);
          if (root) effects.push(EditorView.scrollIntoView(root.from,{y:"nearest"}));
        }
        const focused=host.contains(host.ownerDocument.activeElement);
        const active=host.ownerDocument.activeElement;
        const nextFocus=active?.classList.contains("co-flow-order")?".co-flow-order":
          active?.classList.contains("co-flow-select")?".co-flow-select":".co-flow-path button:last-child";
        view.dispatch({effects});
        if (focused) {
          const target=view.dom.querySelector<HTMLElement>('[data-co-id="'+this.row.block+'"]');
          const button=target?.querySelector<HTMLElement>(nextFocus)
            ?? target?.querySelector<HTMLElement>(".co-tab[title='逻辑浏览']");
          button?.focus({preventScroll:true});
        }
      };
      let detailTool:HTMLButtonElement|undefined,numberTool:HTMLButtonElement|undefined;
      let methodTool:HTMLButtonElement|undefined;
      let unbindBasket:(()=>void)|undefined;
      if (this.row.first) {
        const toolbar = host.createDiv({cls:"co-toolbar"});
        host.prepend(toolbar);
        const heading=toolbar.createDiv({cls:"co-outline-heading"});
        const fold=button(heading,"co-group-toggle","",this.groupClosed?"展开大纲":"收起大纲",()=>change("group"));
        setIcon(fold,this.groupClosed?"chevron-right":"chevron-down");
        fold.setAttribute("aria-expanded",String(!this.groupClosed));
        const name=heading.createSpan({cls:"co-outline-title",text:this.groupTitle===entry.title?shortRustTitle(entry)||this.groupTitle:this.groupTitle});
        name.title=this.groupTitle;
        if (rename) {
          const editName=()=>rename(entry,view,this.groupTitle);
          name.ondblclick=editName;
          setIcon(button(heading,"co-rename-outline","","重命名大纲",editName),"pencil");
        }
        if(this.tabs) {
          const tabs=heading.createDiv({cls:"co-snapshots"});
          for(const tab of this.tabs) {
            const node=tab.entry;
            const b=button(tabs,"co-snapshot",tab.label,node.ref.sha,()=>{
              view.dispatch({selection:{anchor:node.from},scrollIntoView:true});
            });
            b.setAttribute("aria-pressed",String(node.id===entry.id));
          }
          if(version)button(tabs,"co-snapshot","＋","对比并迁移到新版本",()=>version(entry,view));
        }
        if(shared&&entry.kind==="function"){
          const aliases=bindings(entry);
          for(const alias of aliases){
            const b=button(heading,"co-snapshot co-shared-tab","共享 · "+(alias.version||alias.ref.sha.slice(0,8)),
              "查看共享版本 "+alias.ref.sha,()=>shared(entry,view,alias.ref.sha));
            b.setAttribute("aria-pressed",String(this.reading===alias.ref.sha));
          }
          if(this.reading&&entry.ref.sha!==this.reading&&!aliases.some(b=>b.ref.sha===this.reading))
            heading.createSpan({cls:"co-version-fallback",text:"其他版本 · "+entry.ref.sha.slice(0,8)});
        }
        if (this.groupClosed) {body.remove();return host;}
        const [hasSource, folded, canRestore, layout] = this.toolbarState.split(",");
        const raw = this.markdown !== null;
        const tool = (label: string, icon: string, action: () => void, cls = "") => {
          const b = button(toolbar, "co-tool " + cls, "", label, action);
          setIcon(b.createSpan(), icon);
          b.createSpan({cls:"co-tool-label", text:label});
          return b;
        };
        const select = (action: Parameters<typeof allRows.of>[0]) => () =>
          view.dispatch({effects: blockAction.of({block:this.row.block,action})});
        tool("大纲", "list", select("outline"), "co-tab").setAttribute("aria-pressed", String(!raw && !this.flow));
        tool("逻辑浏览", "list-tree", ()=>navigate({...this.flow?.state,focus:undefined,byLine:false}), "co-tab").setAttribute("aria-pressed", String(!!this.flow));
        tool("Markdown", "file-code-2", select("raw"), "co-tab").setAttribute("aria-pressed", String(raw));
        if(excerpts){
          const basket=tool("摘录篮","shopping-basket",excerpts.open,"co-basket");
          unbindBasket=bindBasket(basket,excerpts.basket);
          cleanup.set(host,unbindBasket);
        }
        toolbar.createSpan({cls:"co-spacer"});
        if (!raw && !this.flow) {
          if(layout)tool(layout==="full"?"合并重复节点":"显示完整大纲","list-tree",()=>change("full"),"co-icon co-layout-toggle");
          if(orders) numberTool=tool("显示编号","list-ordered",()=>orders.toggleNumbers(view),"co-icon");
          detailTool=tool("显示详情", "message-square-text",
            ()=>select(detailTool?.getAttribute("aria-pressed")==="true" ? "hideDetails" : "details")(), "co-icon");
          tool(hasSource ? "收起源码" : canRestore ? "恢复源码" : "预览首项",
            "code-xml", select(hasSource ? "hideSource" : "restoreSource"));
          toolbar.createSpan({cls:"co-separator"});
          tool(folded ? "展开层级" : "折叠层级", "layers", select(folded ? "expand" : "fold"));
          if(this.methods!==undefined)methodTool=tool("隐藏未分析方法","list-filter",()=>change("filtered"),"co-method-filter");
        }
        tool("按源码归档", "list-plus", () => add(view, entry, true, true), "co-new-outline");
        tool("添加源码", "plus", () => add(view, entry, true), "co-new");
      }
      if (this.flow) {
        body.replaceChildren();
        const renderer=noteRenderer(app,view);
        const path=view.state.field(editorInfoField,false)?.file?.path;
        const excerpt=path&&excerpts?{path,...excerpts}:undefined;
        const unsubscribe=renderFlow(body,this.flow,{navigate,excerpt,openEditor:store.openEditor,markdown:renderer.markdown,read:read ? item=>read(item,view) : undefined});
        cleanup.set(host,()=>{unbindBasket?.();unsubscribe?.();renderer.unload();});
        return host;
      }
      if (this.markdown !== null) {
        body.replaceChildren();
        body.createEl("pre", {cls:"co-markdown", text:this.markdown});
        return host;
      }
      for (let i = 0; i < Math.min(depth, 8); i++) {
        const guide = body.createSpan({cls:"co-guide"});
        guide.style.setProperty("--co-i", String(i));
        guide.setAttribute("aria-hidden", "true");
      }
      const showNumber=orders?.bind(view,this.row,row,left,this.numbered,undefined,!!site||!!snippet);
      if (hasChildren||this.treeClosed) {
        const arrow = button(left, "co-arrow", this.treeClosed ? "›" : "⌄", this.treeClosed ? "展开子树" : "折叠子树", () => change("tree"));
        setIcon(arrow, this.treeClosed ? "chevron-right" : "chevron-down");
        arrow.setAttribute("aria-expanded", String(!this.treeClosed));
      } else if(!app||!expandable(entry))left.createSpan({ cls: "co-dot" });
      const inlineSlot=app&&expandable(entry)?left.createSpan("co-inline-slot"):undefined;
      const decl=declaration(entry);
      const {kind,color,icon}=rowAppearance(this.row);
      if(decl){left.dataset.kind=decl.field?"field":"struct";left.title="struct "+decl.qualified;}
      else if(kind) {left.dataset.kind=kind;row.dataset.kind=kind;left.title=kinds[kind].label;}
      left.dataset.color = color;
      if (icon !== "none") setIcon(left.createSpan({cls:"co-node-icon"}),icon);
      const title = button(left, "co-title", this.row.displayTitle??entry.title, "切换源码预览", () => change("source"));
      if(decl?.field)renderFieldType(left,entry,typeJump?field=>typeJump(field,view):undefined,
        undefined,relations?field=>relations(field,view):undefined);
      title.setAttribute("aria-expanded", String(this.sourceOpen));
      title.title = entry.ref.repo + " · " + entry.ref.path + " · " + entry.ref.sha.slice(0, 8);
      if(this.row.displayTitle && this.row.displayTitle!==entry.title)title.title=entry.title+"\n"+title.title;
      if(site && site.title!==entry.title && shortRustTitle(site))title.title=site.title+"\n"+title.title;
      if(entry.status) {
        const badge= status ? button(left,"co-analysis-status","","修改分析状态 · "+statusLabel(entry.status),()=>status(entry,view)) : left.createSpan();
        styleStatus(badge,entry.status);
      }
      let unloadNote:(()=>void)|undefined;
      const editOnDoubleClick = (el:HTMLElement) => el.addEventListener("dblclick", e => {
        if ((e.target as Element).closest("a,button,input")) return;
        e.preventDefault(); e.stopPropagation(); edit(entry,view);
      });
      if (entry.note || site?.note) {
        const {markdown,unload}=noteRenderer(app,view);
        unloadNote=unload;
        const note = row.createDiv({cls:"co-note",attr:{tabindex:"0",title:"双击编辑注释"}});
        if(site?.note){
          const callNote=note.createDiv({cls:"co-site-note",attr:{title:"双击编辑调用点注释"}});
          markdown(callNote,site.note);
          callNote.ondblclick=e=>{
            e.stopPropagation();
            if(!(e.target as Element).closest("a,button,input"))edit(site,view);
          };
        }
        if (entry.note) markdown(site?.note?note.createDiv():note,entry.note);
        editOnDoubleClick(note);
        note.onkeydown = e => {
          if (e.target === note && e.key === "Enter") {e.preventDefault(); edit(site?.note&&!entry.note?site:entry,view);}
        };
      } else row.addClass("co-row-empty-note");
      const actions = row.createDiv({ cls: "co-actions" });
      const detailButton=entry.detail ? button(actions,"co-action co-detail-toggle","","显示详情",()=>change("detail")) : undefined;
      if(detailButton) setIcon(detailButton,"message-square-text");
      const extras = actions.createDiv({cls:"co-extras"});
      if(status && !entry.status)setIcon(button(extras,"co-action co-set-status","","设置分析状态",()=>status(entry,view)),"list-checks");
      if(favorite)setIcon(button(extras,"co-action co-favorite","","收藏或取消收藏",()=>favorite(entry,view)),"bookmark");
      if(relations)setIcon(button(extras,"co-action co-relations-open","","源码关系",()=>relations(entry,view)),"network");
      if(store.openEditor)setIcon(button(extras,"co-action co-open-editor","","在编辑器中打开",()=>store.openEditor!(editorRange(entry))),"terminal");
      const sourceButton = button(actions, "co-source-toggle", "",
        this.sourceOpen ? "收起本节点源码" : "展开本节点源码", () => change("source"));
      setIcon(sourceButton, "code-xml");
      sourceButton.setAttribute("aria-expanded", String(this.sourceOpen));
      const link = actions.createEl("a", {
        cls: "co-ref", text: entry.ref.ranges?entry.ref.ranges.length+" 段":label(entry.ref),
        attr: { href: entry.ref.url, target: "_blank", rel: "noopener noreferrer", title: "在 GitHub 打开" },
      });
      setIcon(link.createSpan(), "arrow-up-right");
      if(entry.ref.repo.startsWith("local:")){
        link.title="在编辑器中打开";
        link.onclick=e=>{e.preventDefault();store.openEditor?.(editorRange(entry));};
      }
      if(entry.ref.ranges)link.title=label(entry.ref)+" · "+link.title+"（连续范围）";
      link.addEventListener("click", e => e.stopPropagation());
      const call=site??(entry.kind==="call"?entry:undefined);
      if(call&&definition){
        const dispatch=!call.target&&relations&&hasDispatch(call.detail);
        const action=call.target?"进入定义":dispatch?"源码关系":"关联定义";
        const go=button(left,"co-call-target","",action,()=>dispatch?relations(call,view):definition(call,view,call,false));
        setIcon(go,call.target?"arrow-up-right":dispatch?"network":"link");
        go.title=call.target?"进入定义 · "+call.target:dispatch?"查看条件实现与候选":"关联已有节点或粘贴函数定义";
        if(call.target||dispatch)setIcon(button(extras,"co-action co-relink","","更改定义关联",()=>definition(call,view,call,true)),"link");
      }
      if(site){
        title.title+="\n调用点 · "+site.ref.path+" "+label(site.ref);
        if(read)button(left,"co-site-location",label(site.ref),"查看调用点 "+label(site.ref),()=>read(site,view));
        setIcon(button(extras,"co-action","","编辑调用点",()=>edit(site,view)),"pencil-line");
      }
      if(snippet&&read)setIcon(button(extras,"co-action","","查看逻辑块 "+label(snippet.ref),()=>read(snippet,view)),"locate");
      if(references)setIcon(button(extras,"co-action co-references","","查看反向引用",()=>references(entry,view)),"git-merge");
      setIcon(button(extras, "co-action", "+", "添加源码", () => add(view, entry)), "plus");
      setIcon(button(extras, "co-action", "", "编辑节点", () => edit(entry, view)), "pencil");
      if(access&&(!decl||decl.field)){
        const incoming=!!decl?.field;
        setIcon(button(extras,"co-action co-fields","",incoming?"已记录访问":"关联字段",()=>access(entry,view)),incoming?"list-tree":"list-plus");
      }
      if(version)setIcon(button(extras,"co-action co-version","","对比源码版本",()=>version(entry,view)),"git-compare");
      if (hasChildren) setIcon(button(extras,"co-action co-show-flow","","查看逻辑层级",()=>navigate({focus:entry.id})),"list-tree");
      if (read) setIcon(button(extras,"co-action co-read","","进入函数阅读",()=>read(entry,view)),"book-open");
      if (remove) setIcon(button(extras, "co-action co-delete", "", "删除节点", () => remove(entry, view)), "trash-2");
      let dispose: (() => void) | undefined;
      if (this.sourceOpen) {
        const saved=positions.get(view)||new Map<string,()=>PreviewPosition>();
        positions.set(view,saved);
        const sections=sectionFolds(this.scope,entry,this.children);
        const key=this.scope+"@"+entry.id+"@"+rangeKey(entry.ref);
        const position=saved.get(key)?.() ?? {
          top:0,left:0,before:0,after:0,contextOpen:false,folded:sections.load(),
        };
        const preserve = (scroll:PreviewPosition, commit:()=>boolean,next=entry.ref) => {
          const target=this.scope+"@"+entry.id+"@"+next.url;
          const last=saved.get(target);
          const position=expandedPosition(scroll,entry.ref,next);
          saved.set(target,()=>position);
          const result=commit();
          if(!result) {
            if(last)saved.set(target,last);
            else saved.delete(target);
          }
          return result;
        };
        let current:(()=>PreviewPosition)|undefined;
        dispose = renderPreview(body, entry.ref, store, undefined, () => edit(entry, view), {
          editor:view,notes:entry.lineNotes, position,annotationRenderer:()=>noteRenderer(app,view),
          ready:(_nav,_code,read)=>{current=read;saved.set(key,read);},
          save:(line,text,scroll,owner) => preserve(scroll,()=>annotate?.(owner || entry,view,line,text) ?? false),
          ranges:extract ? {
            mountDefinition:annotationDefinitions(app,view,store,excerpts),
            externalDefinition:externalDefinitions(app,view.state.field(editorInfoField,false)?.file?.path||""),
            entry, children:this.children, onFold:sections.save, inlineOnly:this.inlineOnly, toggleLayout:()=>change("inline"),
            tree:{closed:this.collapsed,expand:ids=>view.dispatch({effects:revealParents.of([entry.id,...ids])})},
            edit:child=>edit(child,view),status:status?child=>status(child,view):undefined,
            addField:orders?line=>orders.addField(view,entry,line):undefined,
            symbol:relations?(e,s)=>relations(e,view,s):undefined,
            access:access?(e,selection)=>access(e,view,selection):undefined,
            follow:definition?child=>definition(entry,view,child,false):undefined,
            relink:definition?child=>definition(entry,view,child,true):undefined,
            locate:child=>{
              view.dispatch({effects:[revealParents.of([child.id,...this.children.find(e=>e.id===child.id)?.ancestors || [entry.id]]),
                EditorView.scrollIntoView(child.from,{y:"center"})]});
              view.requestMeasure({read:() => view.dom.querySelector<HTMLElement>('[data-co-id="'+child.id+'"],[data-co-site="'+child.id+'"],[data-co-snippet="'+child.id+'"]'),
                write:target=>target?.querySelector<HTMLElement>(".co-title")?.focus({preventScroll:true})});
            },
            apply:(draft,more,scroll)=>extract(entry,view,draft,more,commit=>preserve(scroll,commit,
              entry.ref)),
          } : undefined,
        });
        const stop=dispose;
        dispose=()=>{
          if(current && saved.get(key)===current) {
            const pos=current();saved.set(key,()=>pos);
          }
          stop();
        };
      }
      let detail:HTMLElement|undefined, unloadDetail:(()=>void)|undefined;
      const refresh=(open:boolean,any:boolean,numbered:boolean,methods?:MethodFilter)=>{
        if(methodTool&&methods!==undefined){
          const active=methods!=="off";
          const label=active?"已隐藏 "+methods+" 个方法":"隐藏未分析方法";
          methodTool.setAttribute("aria-pressed",String(active));
          methodTool.title=active?"显示全部方法":"隐藏没有子节点、注释、状态或关联的 Rust 方法";
          methodTool.setAttribute("aria-label",active?label+"，显示全部方法":label);
          methodTool.querySelector(".co-tool-label")!.textContent=label;
          methodTool.dataset.count=active?String(methods):"";
        }
        showNumber?.(numbered);
        if(numberTool) {
          const label=numbered?"隐藏编号":"显示编号";
          numberTool.title=label;
          numberTool.setAttribute("aria-label",label);
          numberTool.setAttribute("aria-pressed",String(numbered));
          numberTool.querySelector(".co-tool-label")!.textContent=label;
        }
        if (detailTool) {
          const label=any?"隐藏详情":"显示详情";
          detailTool.title=label;
          detailTool.setAttribute("aria-label",label);
          detailTool.setAttribute("aria-pressed",String(any));
          detailTool.querySelector(".co-tool-label")!.textContent=label;
        }
        if (!detailButton) return;
        detailButton.title=open?"隐藏详情":"显示详情";
        detailButton.setAttribute("aria-label",detailButton.title);
        detailButton.setAttribute("aria-expanded",String(open));
        if(open && !detail) {
          detail=body.createDiv({cls:"co-detail"});
          const renderer=noteRenderer(app,view);
          unloadDetail=renderer.unload;
          renderer.markdown(detail,accessDetail(entry.detail));
          editOnDoubleClick(detail);
        } else if(!open && detail) {
          unloadDetail?.();unloadDetail=undefined;
          detail.remove();detail=undefined;
        }
      };
      refresh(this.detailOpen,this.anyDetail,this.numbered,this.methods);
      refreshRow.set(host,refresh);
      let release:(()=>void)|undefined;
      if(app&&inlineSlot){
        const open=inlineOpen.get(view)??new Set<string>();
        inlineOpen.set(view,open);
        release=inlineDefinition({app,view,store,open,actions:excerpts},body,inlineSlot,entry,depth+1);
      }
      cleanup.set(host, () => { release?.();unbindBasket?.(); dispose?.(); unloadDetail?.(); unloadNote?.(); });
      return host;
    }
    destroy(dom: HTMLElement): void {
      cleanup.get(dom)?.();
      cleanup.delete(dom);
      refreshRow.delete(dom);
    }
    ignoreEvent(): boolean { return true; }
  }

  // A native Live Preview callout can extend past the closing detail marker
  // into the next list item. CM still paints the whole native widget if even
  // a single character of its range escapes a replacement. Give an outline
  // containing a callout one continuous replacement, including all newlines.
  // Other outlines retain per-row viewport rendering.
  class CalloutOutline extends WidgetType {
    constructor(readonly items: OutlineWidget[]) { super(); }
    eq(other: WidgetType): boolean {
      return other instanceof CalloutOutline && this.items.length === other.items.length &&
        this.items.every((item,i) => item.eq(other.items[i]));
    }
    toDOM(view: EditorView): HTMLElement {
      const root = createDiv();
      root.className = "co-callout-outline";
      for (const item of this.items) root.appendChild(item.toDOM(view));
      return root;
    }
    updateDOM(root: HTMLElement, view: EditorView, previous?: WidgetType): boolean {
      // Reuse unaffected rows so toggling details does not reset scroll or
      // discard a pending line annotation in a different source preview.
      if (!(previous instanceof CalloutOutline) || root.children.length !== previous.items.length) return false;
      const old = new Map(previous.items.map((item,i) =>
        [item.row.entry.id, {item, dom:root.children[i] as HTMLElement}]));
      let next = root.firstElementChild;
      for (const item of this.items) {
        const prior = old.get(item.row.entry.id);
        if (prior && (item.eq(prior.item) || item.updateDOM(prior.dom,view,prior.item))) {
          old.delete(item.row.entry.id);
          if (prior.dom !== next) root.insertBefore(prior.dom,next);
          next = prior.dom.nextElementSibling;
        } else {
          root.insertBefore(item.toDOM(view),next);
        }
      }
      for (const {item,dom} of old.values()) { item.destroy(dom); dom.remove(); }
      return true;
    }
    destroy(root: HTMLElement): void {
      this.items.forEach((item,i) => item.destroy(root.children[i] as HTMLElement));
    }
  }

  class FormatWarning extends WidgetType {
    constructor(readonly version?:string) {super();}
    eq(other:FormatWarning) {return other.version===this.version;}
    toDOM() {
      const span=createSpan();
      span.className="co-format-warning";
      span.textContent="Code Outline · "+(this.version ? "不支持格式 "+this.version : "格式标记异常")+"，插件只读";
      return span;
    }
  }
  const parsed = new WeakMap<EditorState["doc"], {entries:Entry[];markers:Marker[];targets?:Set<string>;ids?:ReturnType<typeof blockIdLines>}>();
  function snapshot(state: EditorState) {
    let result=parsed.get(state.doc);
    if (!result) {
      const text=state.doc.toString();
      const note=text.includes("^co-") || /code-outline/i.test(text) ? scanNote(text) : undefined;
      result=note ? {entries:parseScanned(note),markers:note.markers} : {entries:[],markers:[]};
      parsed.set(state.doc,result);
    }
    return result;
  }
  const entriesFor=(state:EditorState)=>snapshot(state).entries;

  function decorate(state: EditorState, ui: Omit<ViewState, "decorations">): DecorationSet {
    const numbered=orders?.settings(ui.scope).numbered ?? false;
    if (!state.field(editorLivePreviewField, false)) return Decoration.none;
    const note=snapshot(state);
    const {entries,markers}=note;
    const ids=()=>note.ids??=blockIdLines(state.doc.toString());
    const rows = rowsFor(entries, ui.tree);
    const targets=()=>note.targets??=linkedBlocks(state.doc.toString(),app,state.field(editorInfoField,false)?.file?.path);
    const ranges: Range<Decoration>[] = [];
    const starts=new Map<number,Marker>();
    for (const m of markers) {
      if (!m.supported) {
        ranges.push(Decoration.widget({widget:new FormatWarning(m.version),side:1}).range(m.headerEnd));
      } else if (m.first!==undefined) starts.set(m.first,m);
    }
    const closed = (row:Row) => row.hasChildren && ui.tree.has(row.entry.id);
    const showSource = (row:Row) => !ui.group.has(row.block) && !ui.flow.has(row.block) && !row.hidden && !closed(row) && ui.source.has(row.entry.id);
    const collapsed = new Set(rows.filter(closed).map(r=>r.entry.id));
    const linked = new Map<string,LinkedEntry[]>();
    const embedded = new Set<string>();
    if (extract && ui.source.size) {
      const localDefinition=localDefinitions(rows,()=>state.doc.toString());
      rows.forEach((row,index) => {
        const {entry}=row;
        if (embedded.has(entry.id) || !showSource(row)) return;
        const matches = descendants(rows,index,localDefinition);
        linked.set(entry.id,matches);
        if (ui.inline.has(entry.id)) for (const item of matches) embedded.add(item.id);
      });
    }
    // Never hide mixed lists, nested definitions or two independent analyses of one commit.
    const groups=new Map<string,{entry:Entry;label:string}[]>();
    const mixed=new Set(rows.filter(r=>!r.first&&!r.depth).map(r=>r.block));
    for(const {entry,first,block} of rows){
      if(!first||entry.kind!=="function"||mixed.has(block))continue;
      const key=groupId(entry);
      if(!key)continue;
      const tabs=groups.get(key)??[];
      const title=starts.get(entry.from)?.heading?.title;
      tabs.push({entry,label:title?.split(" · ").slice(1).join(" · ")||entry.ref.sha.slice(0,8)});
      groups.set(key,tabs);
    }
    for(const [key,tabs] of groups){
      if(tabs.length<2 || new Set(tabs.map(t=>t.entry.ref.sha)).size!==tabs.length)groups.delete(key);
      else if(new Set(tabs.map(t=>t.label)).size!==tabs.length)
        for(const tab of tabs)tab.label=tab.entry.ref.sha.slice(0,12);
    }
    for (let start = 0; start < rows.length;) {
      const block = rows[start].block;
      const raw = ui.raw.has(block);
      let detail = false, source = false, folded = false, restore = false, callout = false;
      let end = start;
      do {
        const row = rows[end++];
        const {id,detail:content} = row.entry;
        detail ||= ui.detail.has(id);
        source ||= ui.source.has(id);
        folded ||= closed(row);
        restore ||= ui.lastSource.has(id);
        callout ||= /^\s*>[ \t>]*\[!/m.test(content);
      } while (rows[end]?.block === block);
      const groupClosed=ui.group.has(block);
      const root=rows[start].entry;
      const marker=starts.get(root.from);
      const selected=perspective?.()||"",prefix=root.ref.repo.toLowerCase()+"@";
      const reading=selected.startsWith(prefix)?selected.slice(prefix.length):"";
      const key=groupId(root),tabs=key&&groups.get(key);
      if(tabs && tabs.some(t=>t.entry===root)){
        const active=tabs.find(t=>t.entry.id===ui.versions.get(key))??
          tabs.find(t=>t.entry.ref.sha===reading)??tabs.find(t=>bindings(t.entry).some(b=>b.ref.sha===reading))??tabs[0];
        if(active.entry!==root){
          ranges.push(Decoration.replace({block:true}).range(marker?.from??root.from,rows[end-1].entry.to));
          start=end;continue;
        }
      }
      const title=marker?.heading?.title || root.title;

      const flowState=ui.flow.get(block);
      const flow=flowState && !groupClosed ? {state:flowState,rows:rows.slice(start,end)} : undefined;
      // Keep the physical tree for source ownership and CodeMirror ranges.
      // Only the rows used to draw this block are compacted.
      const scope=rows.slice(start,end);
      const compact=raw||flow||groupClosed||numbered?scope:compactRows(scope,ids,e=>ui.source.has(e.id));
      const layout=compact===scope?"":ui.full.has(block)?"full":"compact";
      const projected=layout==="compact"?new Map(compact.map(r=>[r.entry,r])):undefined;
      const display=(i:number):DisplayRow|undefined=>projected?projected.get(rows[i].entry):rows[i];
      // Filter only the outline projection. Source ranges, calls, numbering
      // and the Markdown/flow views still use the original physical tree.
      const filtering=ui.filtered.has(block);
      const methods=!raw&&!flow&&!groupClosed&&scope.some(r=>r.entry.kind==="class")
        ?unannotatedMethods(scope,id=>ui.source.has(id)||(filtering&&ui.revealed===id)||ids().get(id)?.length!==1||
          targets().has(id)||ui.backlinks().has(id)):undefined;
      const methodState=methods&&(filtering?methods.size:methods.size?"off":undefined);
      const toolbar=[source?"open":"",folded?"folded":"",restore?"restore":"",layout,methodState!==undefined?"methods":""].join(",");
      const items: OutlineWidget[] = [];
      for (let i = start; i < end; i++) {
        const row = display(i)!, entry = row.entry;
        if (groupClosed || flow) i=end-1;
        else if (!raw) while(i+1<end){
          const next=display(i+1);
          if(next&&!next.hidden&&!embedded.has(next.entry.id)&&!(filtering&&methods?.has(next.entry.id)))break;
          i++;
        }
        const from=row.first && marker ? marker.from : entry.from;
        const folded=ui.tree.has(entry.id)||!!(row.site&&row.site.id===row.parent&&ui.tree.has(row.site.id));
        const widget = new OutlineWidget(ui.scope, row, !folded&&showSource(row), folded, ui.detail.has(entry.id),
          raw ? state.doc.sliceString(from, entry.to) : null, row.first ? toolbar : "",
          row.first ? title : "",groupClosed,row.first && detail,linked.get(entry.id) || [],ui.inline.has(entry.id),collapsed,numbered,flow,tabs||undefined,reading,row.first?methodState:undefined,
          !!ui.located && (entry.id===ui.located || row.site?.id===ui.located || row.snippet?.id===ui.located));
        if (callout) items.push(widget);
        else ranges.push(Decoration.replace({block:true,widget}).range(from,rows[i].entry.to));
      }
      if (callout) {
        ranges.push(Decoration.replace({block:true,widget:new CalloutOutline(items)})
          .range(marker?.from ?? root.from, rows[end-1].entry.to));
      }
      start = end;
    }
    return Decoration.set(ranges, true);
  }

  const scopeFor = (state:EditorState) => noteScope(app,state.field(editorInfoField,false)?.file?.path);
  const incoming=(state:EditorState)=>backlinks(app,state.field(editorInfoField,false)?.file?.path);
  function initial(state:EditorState,scope:string):Omit<ViewState,"decorations"> {
    const ui = {scope,filtered:new Set<string>(),backlinks:incoming(state),full:new Set<string>(),versions:new Map<string,string>(),flow:new Map<string,FlowState>(),group:new Set<string>(),inline:new Set<string>(),raw:new Set<string>(),lastSource:new Set<string>(),
      source:new Set<string>(),tree:new Set<string>(),detail:new Set<string>()};
    loadFolds(scope,entriesFor(state),ui);
    return ui;
  }
  const field = StateField.define<ViewState>({
    create(state) {
      const ui = initial(state,scopeFor(state));
      return { ...ui, decorations: decorate(state, ui) };
    },
    update(value, tr) {
      const scope = scopeFor(tr.state);
      const loading = value.scope !== scope || (tr.docChanged && !tr.startState.doc.length);
      const resolved=tr.effects.some(e=>e.is(linksResolved));
      if(resolved||loading)snapshot(tr.state).targets=undefined;
      let changed = loading || resolved || tr.docChanged || tr.effects.some(e=>e.is(orderChanged)||e.is(readingVersionChanged)) ||
        tr.startState.field(editorLivePreviewField, false) !== tr.state.field(editorLivePreviewField, false);
      const focus=tr.selection && entriesFor(tr.state).find(e=>e.from<=tr.selection!.main.head&&e.to>=tr.selection!.main.head);
      if(focus)changed=true;
      if (!changed && !tr.effects.some(e => e.is(showFlow) || e.is(toggle) || e.is(allRows) || e.is(blockAction) || e.is(revealParents) || e.is(locateRow))) return value;
      const ui = loading ? initial(tr.state,scope) : {scope,
        filtered:new Set(value.filtered),backlinks:resolved?incoming(tr.state):value.backlinks,revealed:value.revealed,
        located:tr.docChanged?undefined:value.located,
        full:new Set(value.full), versions:new Map(value.versions),flow:new Map(value.flow), group:new Set(value.group), inline:new Set(value.inline), raw: new Set(value.raw), lastSource: new Set(value.lastSource), source: new Set(value.source), tree: new Set(value.tree), detail: new Set(value.detail) };
      const activate=(id:string)=>{
        const rows=rowsFor(entriesFor(tr.state));
        const block=rows.find(r=>r.entry.id===id)?.block;
        const root=rows.find(r=>r.entry.id===block)?.entry;
        const key=root&&groupId(root);
        if(key&&root)ui.versions.set(key,root.id);
        return block;
      };
      if(focus)activate(focus.id);
      if(focus&&ui.filtered.size)ui.revealed=focus.id;
      if (tr.docChanged && ui.tree.size) {
        // A parent promoted to a leaf has no arrow to reopen it.
        for (const row of rowsFor(entriesFor(tr.state))) if (!row.hasChildren) ui.tree.delete(row.entry.id);
      }
      for (const effect of tr.effects) {
        if(effect.is(readingVersionChanged))ui.versions.clear();
        if (effect.is(showFlow)) {
          const {block,state}=effect.value;
          ui.raw.delete(block);
          ui.flow.set(block,state);
          changed=true;
        }
        if (effect.is(revealParents) || effect.is(locateRow)) {
          const block=activate(effect.value[0]);
          if(effect.is(locateRow))ui.located=effect.value[0];
          if(ui.filtered.size)ui.revealed=effect.value[0];
          for (const id of effect.value.slice(1)) { ui.tree.delete(id); ui.inline.delete(id); }
          if (block) { ui.group.delete(block);ui.raw.delete(block);ui.flow.delete(block); }
          changed = true;
        }
        if (effect.is(allRows) || effect.is(blockAction)) {
          changed = true;
          const block = effect.is(blockAction) ? effect.value.block : undefined;
          const action = effect.is(blockAction) ? effect.value.action : effect.value;
          const rows = rowsFor(entriesFor(tr.state)).filter(r => !block || r.block === block);
          const remember = rows.some(r => ui.source.has(r.entry.id));
          const parents = new Map(rows.map(r=>[r.entry.id,r.parent]));
          const restore = rows.some(r => ui.lastSource.has(r.entry.id));
          for (const row of rows) {
            const id = row.entry.id;
            switch (action) {
              case "raw": ui.flow.delete(row.block); ui.raw.add(row.block); break;
              case "outline": ui.flow.delete(row.block); ui.raw.delete(row.block); break;
              case "restoreSource":
                if (restore ? ui.lastSource.has(id) : row.first) {
                  ui.source.add(id);
                  for (let p:string|undefined=id; p; p=parents.get(p)) ui.tree.delete(p);
                }
                break;
              case "hideSource":
                if (remember) {
                  if (ui.source.has(id)) ui.lastSource.add(id); else ui.lastSource.delete(id);
                }
                ui.source.delete(id);
                break;
              case "expand": ui.tree.delete(id); ui.inline.delete(id); break;
              case "fold":
                if (!row.depth && row.hasChildren) ui.tree.add(id); else ui.tree.delete(id);
                break;
              case "details": if (row.entry.detail) ui.detail.add(id); break;
              case "hideDetails": ui.detail.delete(id); break;
            }
          }
        }
        if (!effect.is(toggle)) continue;
        const {kind,id,unfold} = effect.value;
        if(kind==="filtered")ui.revealed=undefined;
        // A folded node can have a remembered open panel. Explicitly opening it
        // should reveal the panel in one click, whatever the remembered state.
        if(unfold&&(kind==="source"||kind==="tree")){
          ui.tree.delete(unfold);ui.tree.delete(id);
          if(kind==="source")ui.source.add(id);
        }else if (kind === "source" && ui.tree.delete(id)) ui.source.add(id);
        else if (!ui[kind].delete(id)) ui[kind].add(id);
        changed = true;
      }
      if (!changed) return value;
      return { ...ui, decorations: decorate(tr.state, ui) };
    },
    provide: f => EditorView.decorations.from(f, value => value.decorations),
  });
  const persist = EditorView.updateListener.of(update => {
    if (!update.transactions.some(tr => tr.effects.some(e =>
      e.is(toggle) || e.is(allRows) || e.is(blockAction) || e.is(revealParents) || e.is(locateRow)))) return;
    const ui = update.state.field(field);
    saveFolds(ui.scope,entriesFor(update.state),ui);
  });
  const watchLinks=ViewPlugin.define(view=>{
    const cache=app?.metadataCache;
    const ref=cache?.on?.("resolved",()=>{
      if(entriesFor(view.state).some(e=>e.kind==="class"))view.dispatch({effects:linksResolved.of(null)});
    });
    return {destroy(){if(ref)cache?.offref(ref);}};
  });
  return [field, persist, watchLinks, EditorView.atomicRanges.of(view => view.state.field(field).decorations)];
}
