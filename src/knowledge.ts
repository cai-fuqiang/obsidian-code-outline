import {rustCaption} from "./rust-titles";
import {EntryService,type EntryVisit} from "./entry-paths";
import type {ReadingGraph,Route} from "./reading-entries";
import type {Branch as CallBranch} from "./call-tree";
import type {LinkRecord} from "./vault-links";
import {BrokenLinksModal} from "./link-report";
import {accessDetail} from "./field-access";
import {declaration} from "./declarations";
import {withReuse} from "./reuse";
import {readingVersionChanged,rowsFor} from "./outline";
import type {EditorView} from "@codemirror/view";
import {App,ItemView,Notice,setIcon,type WorkspaceLeaf} from "obsidian";
import {analysisStatuses,matchesWork,statusLabel,type WorkFilter} from "./analysis-state";
import {kinds} from "./kinds";
import {groupId,pending} from "./archive";
import {readState,writeState} from "./local-state";
import {noteScope} from "./reading-state";
import {label} from "./ranges";
import {Favorites} from "./organize";
import {ReferenceCatalog} from "./reference-catalog";
import {identity,parseIdentity,revision,compare,searchRecord,nodeKind,fileLabels,fileKey,ranked,highlight,type Hit,type RecordData} from "./knowledge-search";
import {openLocation} from "./flow-navigation";
import type {IndexedFlow,IndexedNode,IndexSnapshot,VaultIndex} from "./vault-index";

export const KNOWLEDGE_VIEW="code-outline-knowledge";
type Branch={children:Map<string,Branch>;groups:Map<string,IndexedNode[]>;count:number};
function branch():Branch{return {children:new Map(),groups:new Map(),count:0};}

export function knowledgeTree(nodes:IndexedNode[],flat=false){
  const root=branch();
  for(const node of nodes){
    const {entry}=node;
    let level=root;
    for(const part of flat?[fileKey(node)]:[entry.ref.repo.toLowerCase(),...entry.ref.path.split("/")]){
      if(!level.children.has(part))level.children.set(part,branch());
      level=level.children.get(part)!;
      level.count++;
    }
    const group=entry.kind==="function"&&groupId(entry);
    const key=group?JSON.stringify([node.path,group]):identity(node);
    if(!level.groups.has(key))level.groups.set(key,[]);
    level.groups.get(key)!.push(node);
  }
  return root;
}

// Resolve list depth on the full note before filtering. A nested function is
// still a child, and an independent list may itself start with indentation.
function outlineOwners(nodes:IndexedNode[]){
  const owners=new Map<IndexedNode,IndexedNode>();
  const notes=new Map<string,IndexedNode[]>();
  const shared=new Map<string,IndexedNode>();
  for(const n of nodes){
    if(n.shared){
      const key=JSON.stringify([n.path,n.shared.root,revision(n)]);
      if(n.entry.id===n.shared.root)shared.set(key,n);
      else if(shared.has(key))owners.set(n,shared.get(key)!);
    }else{
      if(!notes.has(n.path))notes.set(n.path,[]);
      notes.get(n.path)!.push(n);
    }
  }
  for(const entries of notes.values()){
    let root:IndexedNode;
    rowsFor(entries.map(n=>n.entry)).forEach((row,i)=>{
      if(!row.depth)root=entries[i];
      else owners.set(entries[i],root);
    });
  }
  return owners;
}

type Layout="list"|"tree"|"entries";
type Matching=Map<IndexedNode,IndexedNode[]>;
const iconButton=(host:HTMLElement,icon:string,title:string,action:()=>void)=>{
  const b=host.createEl("button",{type:"button",cls:"clickable-icon",attr:{title,"aria-label":title}});
  setIcon(b,icon);b.onclick=action;
  return b;
};

const flowKey=(f:IndexedFlow)=>JSON.stringify([f.path,f.id]);
function matchesFlow(f:IndexedFlow,terms:string[]){
  if(!terms.length)return true;
  const text=[f.path,f.title,f.intro,...f.steps.flatMap(l=>[l.alias,l.link,l.node?.entry.title,l.step?.note])].join("\n").toLowerCase();
  return terms.every(term=>text.includes(term));
}

export class KnowledgePanel {
  private live=false;
  private token=0;
  private timer?:number;
  private snapshot:IndexSnapshot={nodes:[],failed:[]};
  private graph?:ReadingGraph;
  private records:RecordData[]=[];
  private byId=new Map<string,IndexedNode>();
  private labels=new Map<string,string>();
  private owners=new Map<IndexedNode,IndexedNode>();
  private query="";
  private mode="tree";
  private layout:Layout;
  private status:WorkFilter="all";
  private kind="";
  private get version(){return this.library.version;}
  private get source(){return this.mode==="tree";}
  private get searching(){return this.source&&!!this.query;}
  private get scope(){return JSON.stringify([this.mode,this.layout,this.version,this.status,this.kind]);}
  private scroll=new Map<string,number>();
  private lastScope="";
  private lastEntries=false;
  private byType=false;
  private expand=new Map<string,boolean>();
  private favorites=new Set<string>();
  private selected=0;
  private lastSearch="";
  private hits:Hit[]=[];
  private pageSizes=new Map<string,number>();
  private nextPage?:()=>void;
  private reveal="";
  private currentRow?:HTMLElement;
  private search!:HTMLInputElement;
  private result!:HTMLElement;
  private message!:HTMLElement;
  private filters!:HTMLElement;
  private tools!:HTMLElement;
  private options!:HTMLElement;
  private picker!:HTMLSelectElement;
  private typePicker!:HTMLSelectElement;
  private filterButton!:HTMLButtonElement;
  constructor(private root:HTMLElement,private library:KnowledgeLibrary){
    this.byType=library.preference("fileOrder")==="type";
    const layout=library.preference("layout");
    this.layout=layout==="tree"||layout==="entries"?layout:"list";
    try{
      const entries:unknown=JSON.parse(library.preference("folds")||"[]");
      if(Array.isArray(entries))for(const item of entries){
        if(Array.isArray(item)&&typeof item[0]==="string"&&typeof item[1]==="boolean")this.expand.set(item[0],item[1]);
      }
    }catch{/* Ignore damaged layout state. */}
  }
  mount(){
    this.live=true;
    const root=this.root;
    root.empty();root.addClass("co-knowledge");
    const head=root.createDiv({cls:"co-k-head"});
    const search=this.search=head.createEl("input",{type:"search",attr:{placeholder:"搜索节点、路径、注释…","aria-label":"搜索源码知识库"}});
    search.oninput=()=>this.applyQuery();
    search.onkeydown=e=>this.keydown(e);
    iconButton(head,"refresh-cw","重建索引",()=>{this.library.index.clear();void this.reload();});
    this.filters=root.createDiv({cls:"co-k-filters"});
    const selects=root.createDiv({cls:"co-k-selects"});
    this.picker=selects.createEl("select",{attr:{"aria-label":"版本"}});
    this.picker.onchange=()=>this.library.select(this.picker.value);
    this.filterButton=iconButton(selects,"list-filter","筛选",()=>{
      this.options.hidden=!this.options.hidden;
      this.filterButton.setAttribute("aria-expanded",String(!this.options.hidden));
    });
    this.filterButton.setAttribute("aria-expanded","false");
    this.options=root.createDiv("co-k-selects");this.options.hidden=true;
    const status=this.options.createEl("select",{attr:{"aria-label":"分析状态"}});
    for(const [value,text] of [["all","全部状态"],...Object.entries(analysisStatuses).map(([id,item])=>[id,item.label]),["unlinked","未关联调用"],["broken","失效调用"],["unset","未标记"]])
      status.createEl("option",{text}).value=value;
    status.onchange=()=>{this.status=status.value as WorkFilter;this.render();};
    const kind=this.typePicker=this.options.createEl("select",{attr:{"aria-label":"节点类型"}});
    for(const [value,text] of [["","全部类型"],...Object.entries(kinds).map(([id,k])=>[id,k.label]),["field","字段"],["plain","普通节点"]])
      kind.createEl("option",{text}).value=value;
    kind.onchange=()=>{this.kind=kind.value;this.render();};
    this.tools=root.createDiv("co-k-tools");
    this.message=root.createDiv({cls:"co-k-message",attr:{"aria-live":"polite"}});
    this.result=root.createDiv({cls:"co-k-results"});
    this.result.id=this.panelId;
    search.setAttribute("aria-controls",this.panelId);
    this.library.panels.add(this);
    void this.reload();
  }
  private toolbar(){
    const bar=this.tools;
    bar.empty();
    this.typePicker.hidden=!this.source;
    const flows=this.mode==="flows";
    this.search.placeholder=flows?"搜索流程、步骤、场景注解…":"搜索节点、路径、注释…";
    this.picker.hidden=this.filterButton.hidden=flows;
    if(flows){
      this.options.hidden=true;
      this.filterButton.setAttribute("aria-expanded","false");
      bar.hidden=false;
      bar.createEl("button",{text:"新建流程笔记"}).onclick=()=>this.library.compose?.();
      bar.createEl("button",{text:"检查失效引用"}).onclick=()=>this.library.review();
      return;
    }
    if(this.source&&!this.query){
      for(const id of ["list","tree","entries"] as const){
        const b=bar.createEl("button",{type:"button",text:id==="list"?"列表":id==="tree"?"目录树":"调用入口",attr:{"aria-pressed":String(id===this.layout)}});
        b.dataset.layout=id;
        b.onclick=()=>{this.layout=id;this.library.save("layout",id);this.render();};
      }
      if(this.layout!=="entries"){
        const order=bar.createEl("select",{cls:"co-file-order",attr:{"aria-label":"文件内排序"}});
        order.createEl("option",{text:"源码顺序"}).value="line";
        order.createEl("option",{text:"类型分组"}).value="type";
        order.value=this.byType?"type":"line";
        order.onchange=()=>{this.byType=order.value==="type";this.library.save("fileOrder",order.value);this.render();};
      }
      bar.createSpan("co-k-spacer");
      iconButton(bar,"locate-fixed","定位当前节点",()=>this.locate(true));
      iconButton(bar,"fold-vertical","全部折叠",()=>{
        this.reveal="";
        this.expand.set(this.scope,false);
        for(const key of this.expand.keys())if(key.startsWith(this.scope+"/"))this.expand.delete(key);
        this.persistFolds();this.render();
      });
    }
    const chips:HTMLSelectElement[]=[];
    if(this.status!=="all")chips.push(this.options.querySelector("select")!);
    if(this.source&&this.kind)chips.push(this.typePicker);
    this.filterButton.classList.toggle("is-active",!!chips.length);
    for(const sel of chips){
      const text=sel.selectedOptions[0].text;
      const chip=bar.createEl("button",{type:"button",cls:"co-k-chip",text:text+" ×",attr:{"aria-label":"移除筛选 "+text}});
      chip.onclick=()=>{sel.selectedIndex=0;sel.dispatchEvent(new window.Event("change"));};
    }
    bar.hidden=!bar.children.length;
  }
  focusSearch(){
    this.mode="tree";this.render();this.search.focus();this.search.select();
  }
  private applyQuery(){
    this.library.entries.invalidate();
    this.query=this.search.value.trim();
    this.selected=0;
    this.render();
  }
  private keydown(e:KeyboardEvent){
    if(e.isComposing||e.key==="Process")return;
    if(e.key==="Escape"&&this.search.value){
      e.preventDefault();e.stopPropagation();this.search.value="";this.applyQuery();return;
    }
    if(!this.searching){
      if(e.key==="Enter")this.result.querySelector<HTMLButtonElement>(".co-k-node")?.click();
      return;
    }
    if(!["ArrowUp","ArrowDown","Enter"].includes(e.key))return;
    e.preventDefault();e.stopPropagation();
    const buttons=this.result.getElementsByClassName("co-k-node");
    if(e.key==="Enter"){(buttons[this.selected] as HTMLButtonElement|undefined)?.click();return;}
    if(!buttons.length)return;
    buttons[this.selected]?.classList.remove("is-selected");
    if(e.key==="ArrowDown"&&this.selected===buttons.length-1)this.nextPage?.();
    this.selected=Math.max(0,Math.min(buttons.length-1,this.selected+(e.key==="ArrowDown"?1:-1)));
    const row=buttons[this.selected] as HTMLElement;
    row.addClass("is-selected");row.scrollIntoView?.({block:"nearest"});
    this.search.setAttribute("aria-activedescendant",row.id);
  }
  dispose(){
    this.saveScroll();
    this.live=false;this.token++;window.clearTimeout(this.timer);
    this.library.panels.delete(this);this.root.empty();
  }
  schedule(){
    window.clearTimeout(this.timer);
    this.timer=window.setTimeout(()=>void this.reload(),350);
  }
  async reload(){
    const token=++this.token;
    this.message.textContent="正在读取本库笔记…";
    try{
      const physical=await this.library.index.refresh();
      if(!this.live||token!==this.token)return;
      const graph=this.graph=this.library.entries.build(physical);
      const snapshot=this.snapshot=withReuse(physical);
      this.owners=outlineOwners(snapshot.nodes);
      this.records=snapshot.nodes.map(n=>searchRecord(n,graph.manual.has(n)?this.library.entries.marks.get(identity(n)):undefined));
      this.byId=new Map(this.records.map(r=>[r.id,r.node]));
      this.labels=fileLabels(snapshot.nodes);
      const versions=new Map<string,string>();
      for(const node of snapshot.nodes){
        const key=revision(node);
        if(!versions.has(key)||node.version)versions.set(key,(node.version?node.version+" · ":"")+node.entry.ref.sha.slice(0,8)+" · "+node.entry.ref.repo);
      }
      this.picker.empty();
      this.picker.createEl("option",{text:"全部版本"}).value="";
      for(const [key,text] of versions)this.picker.createEl("option",{text}).value=key;
      this.render();
    }catch(e){if(this.live&&token===this.token)this.message.textContent=String(e);}
  }
  private node(host:HTMLElement,node:IndexedNode,versionOnly=false,hit?:Hit){
    const {entry:e,path}=node;
    const rev=e.ref.sha.slice(0,8),alias=node.version;
    const version=(node.shared?"共享 · ":"")+(alias&&alias!==rev?alias+" · "+rev:rev);
    const row=host.createDiv("co-k-row co-k-node-row");
    const b=row.createEl("button",{type:"button",cls:"co-k-node"});
    const decl=declaration(e);
    const type=decl?"struct "+decl.qualified:e.kind?kinds[e.kind].label:"普通节点";
    const kind=nodeKind(node);
    b.dataset.kind=kind;
    const id=identity(node);
    if(this.library.current===id&&!node.duplicateId&&!host.closest(".co-k-quick")){
      row.addClass("co-k-current");
      b.setAttribute("aria-current","true");
      if(host.closest(".co-k-catalog"))this.currentRow=b;
    }
    const g=this.graph!,service=this.library.entries;
    const manual=g.manual.has(node),business=manual?service.marks.get(id):"";
    const caption=rustCaption(e);
    const title=versionOnly?version:caption?.name??e.title;
    const description=[type,path,e.ref.path+" "+label(e.ref),version,e.ref.sha,
      node.linkError,e.status&&statusLabel(e.status),e.note,accessDetail(e.detail)].filter(Boolean).join("\n");
    b.title=e.title+"\n"+description;
    b.setAttribute("aria-description",description);
    if(this.source){
      const icon=kind==="field"?"list-tree":kind==="plain"?"dot":kinds[kind].icon;
      const flag=e.kind==="function"&&(manual||g.role(node)==="推测入口");
      const glyph=b.createSpan({cls:"co-k-type",attr:{title:flag?g.role(node):type}});
      if(flag){glyph.textContent=manual?"⚑":"⚐";glyph.setAttribute("aria-label",g.role(node));}
      else setIcon(glyph,icon);
    }
    const body=b.createSpan("co-k-body");
    const offset=caption?.module?caption.module.length+2:0;
    const prefix=title.match(/^(?:struct |trait |enum |type |<)/)?.[0].length||0;
    const positions=hit?.positions.filter(i=>i<prefix||i>=prefix+offset).map(i=>i<prefix?i:i-offset)||[];
    highlight(body.createSpan("co-k-text"),title,positions);
    if(business&&!hit)body.querySelector(".co-k-text")!.append(" · "+business);
    if(hit){
      const context=body.createSpan("co-k-context");
      const owner=this.owners.get(node);
      if(owner)context.createSpan({cls:"co-k-owner",text:owner.entry.title});
      const file=this.labels.get(fileKey(node))!;
      const details=[caption?.module,business,!this.version&&version,file+":"+e.ref.start,path].filter(Boolean).join(" · ");
      const terms=this.query.toLowerCase().split(/\s+/);
      const extra=terms.some(term=>hit.excerpt.toLowerCase().includes(term)&&!details.toLowerCase().includes(term));
      const text=extra?hit.excerpt+" · "+details:details;
      const positions:number[]=[];
      for(const term of terms){
        const start=text.toLowerCase().indexOf(term);
        if(start>=0)for(let i=0;i<term.length;i++)positions.push(start+i);
      }
      highlight(context.createSpan(),text,positions);
      b.setAttribute("aria-label",title+" · "+context.textContent);
    }
    if(!hit&&!versionOnly&&caption?.module)body.createSpan({cls:"co-k-context",text:caption.module});
    if(this.source&&e.status){
      const status=statusLabel(e.status);
      b.createSpan({cls:"co-k-state",attr:{title:status,"aria-label":status,"data-status":e.status}});
    }
    b.onclick=()=>void this.library.open(node).catch(err=>new Notice(String(err)));
    if(this.source&&(e.kind==="function"||e.kind==="call")){
      const info=g.info(node),fn=e.kind==="function";
      const summary=fn?[g.role(node),info.up+" 个调用函数",info.down+" 个下游",...info.issues].join(" · "):"调用现场 L"+e.ref.start;
      const trace=row.createEl("button",{type:"button",cls:"co-k-trace",text:info.up?"↑ "+info.up:info.down?"↓ "+info.down:"↑",
        attr:{title:summary,"aria-label":"追溯入口 "+e.title+" · "+summary}});
      trace.onclick=()=>service.show(node,trace);
      row.oncontextmenu=e=>{e.preventDefault();e.stopPropagation();service.show(node,trace,true);};
      b.onkeydown=e=>{
        if(e.key==="ContextMenu"||e.shiftKey&&e.key==="F10"){e.preventDefault();service.show(node,b,true);}
      };
    }
    if(this.source&&!node.shared&&!node.duplicateId){
      const saved=this.favorites.has(id);
      const toggle=async()=>{
        star.disabled=true;
        try{await this.library.toggleFavorite(node);}
        catch(err){new Notice(String(err));}
        finally{star.disabled=false;}
      };
      const star=iconButton(row,"star",(saved?"取消收藏 ":"收藏 ")+e.title,()=>void toggle());
      star.addClass("co-k-star");star.setAttribute("aria-pressed",String(saved));
    }
    return b;
  }
  private entryView(host:HTMLElement,visible:Set<IndexedNode>,target?:IndexedNode){
    const graph=this.graph!,service=this.library.entries,tree=graph.tree;
    host.addClass("co-k-entries");
    const sections=graph.sections();
    const marked=new Set([...graph.manual].map(identity));
    for(const [id,name] of service.marks)if(!marked.has(id)){
      const [path,block,url]=parseIdentity(id);
      const row=host.createDiv("co-k-row");
      row.createSpan({cls:"co-k-label",text:"失效入口 · "+(name||block)+" · "+path,attr:{title:path+"#^"+block+"\n"+url}});
      iconButton(row,"link","重新绑定入口",()=>service.repair(id));
      iconButton(row,"x","移除失效入口",()=>service.remove(id));
    }
    const pinned=target&&visible.has(target)&&!Array.from(sections.values()).some(nodes=>nodes.includes(target));
    if(pinned){host.createDiv({cls:"co-k-owner",text:"当前节点"});this.node(host,target);}
    const draw=(box:HTMLElement,branch:CallBranch,route:Route,back=false)=>{
      const {node}=branch,key=this.scope+"/"+branch.key;
      const b=this.node(box,node),row=b.parentElement!;
      const last=route.edges.at(-1);
      if(last){
        const line=last.record?.line??last.site.entry.ref.start;
        const go=(to:IndexedNode,line?:number)=>void service.visit(to,route,line).catch(e=>new Notice(String(e)));
        b.onclick=()=>go(node);
        const site=row.createEl("button",{type:"button",cls:"co-k-trace co-k-site"});
        if(back)site.createSpan({text:"循环"});
        if(last.record)site.createSpan({text:"条件"});
        site.createSpan({text:"L"+line});
        site.title=[last.site.entry.ref.path,last.record?.condition,last.record?.evidence?.url].filter(Boolean).join("\n");
        site.onclick=()=>go(last.site,line);
      }
      const count=tree.group(branch).total;
      if(back||!count)return;
      const children=box.createDiv("co-k-indent co-k-downstream");
      // The section already indents the route root by one level.
      children.style.setProperty("--co-k-depth",String(route.edges.length+2));
      const toggle=iconButton(row,"chevron-right","展开下游 "+node.entry.title,()=>{
        this.expand.set(key,!!children.hidden);this.persistFolds();update();
      });
      row.prepend(toggle);
      const update=()=>{
        const open=this.expand.get(key)===true;
        children.hidden=!open;toggle.setAttribute("aria-expanded",String(open));
        setIcon(toggle,open?"chevron-down":"chevron-right");
        if(!open||children.childElementCount)return;
        let limit=0;
        const more=children.createEl("button",{cls:"co-k-more"});
        const load=()=>{
          more.remove();
          const next=tree.children(branch,limit+40).slice(limit);limit+=next.length;
          for(const child of next)draw(children,child,{root:route.root,edges:[...route.edges,child.edge]},!!child.back);
          if(limit<count){more.textContent="继续加载 · 剩余 "+(count-limit);children.append(more);}
        };
        more.onclick=load;load();
      };
      update();
    };
    for(const [title,all] of sections){
      const nodes=all.filter(n=>visible.has(n));
      if(!nodes.length)continue;
      const key=this.scope+"/"+title,index=target?nodes.indexOf(target):-1;
      this.folder(host,key,title,"flag",nodes.length,title.endsWith("入口"),
        body=>this.batch(body,nodes,n=>draw(body,tree.root(n,"out"),{root:n,edges:[]}),index,key),title,index>=0);
    }
    if(!host.childElementCount)host.createDiv({cls:"co-k-owner",text:"当前筛选下没有入口。清除筛选或搜索函数名。"});
  }
  private saveScroll(){
    if(!this.lastScope)return;
    this.scroll.set(this.lastScope,this.result.scrollTop);
    if(this.lastEntries)this.library.save("scroll:"+this.lastScope,String(this.result.scrollTop));
  }
  private persistFolds(){
    this.library.save("folds",JSON.stringify([...this.expand].slice(-500)));
  }
  private folder(parent:HTMLElement,key:string,title:string,icon:string,count:number,defaultOpen:boolean,
      fill:(container:HTMLElement)=>void,full=title,force=false){
    const d=parent.createEl("details");
    const summary=d.createEl("summary");
    setIcon(summary.createSpan({cls:"co-k-chevron"}),"chevron-right");
    setIcon(summary.createSpan({cls:"co-k-glyph"}),icon);
    summary.createSpan({cls:"co-k-label",text:title});
    summary.createSpan({cls:"co-k-count",text:String(count)});
    summary.title=full;
    if(key.startsWith("quick:"))d.addClass("co-k-quick");
    let built=false;
    const expand=()=>{if(d.open&&!built){built=true;fill(d.createDiv({cls:"co-k-indent"}));}};
    const catalog=key.startsWith(this.scope+"/");
    const initial=force||(this.expand.get(key)??(catalog?this.expand.get(this.scope):undefined)??defaultOpen);
    d.open=initial;expand();
    let prior=initial;
    d.ontoggle=()=>{
      if(!d.isConnected||prior===d.open)return;
      prior=d.open;
      if(force&&!d.open)this.reveal="";
      this.expand.delete(key);this.expand.set(key,d.open);expand();
      if(catalog||key.startsWith("quick:"))this.persistFolds();
    };
    return d;
  }
  private tree(parent:HTMLElement,branch:Branch,parts:string[],filtered:boolean,matching:Matching,target?:IndexedNode){
    const flat=this.layout==="list";
    const root=target&&(this.owners.get(target)||target);
    const targetPath=root&&fileKey(root);
    const entries=[...branch.children].sort(([a],[b])=>compare(a,b));
    const draw=([name,child]:[string,Branch])=>{
      const path=[...parts,name],chain=[name];
      let next=child;
      while(!flat&&parts.length&&!next.groups.size&&next.children.size===1){
        const [part,only]=next.children.entries().next().value!;
        if(only.groups.size)break;
        path.push(part);chain.push(part);next=only;
      }
      const full=path.join("/");
      const title=flat?this.labels.get(name)!:chain.length>3?name+"/…/"+chain.at(-1):chain.join("/");
      const key=this.scope+"/"+JSON.stringify(path);
      const icon=flat||next.groups.size?"file-code":!parts.length?"library":"folder";
      const force=targetPath===full||!!targetPath?.startsWith(full+"/");
      this.folder(parent,key,title,icon,next.count,flat||filtered||(!parts.length&&branch.children.size===1),
        body=>this.tree(body,next,path,filtered,matching,force?target:undefined),flat?full:path.slice(1).join("/")||full,force);
    };
    if(flat&&entries.length)this.batch(parent,entries,draw,entries.findIndex(([name])=>name===targetPath),
      this.scope+"/files",([,file])=>Math.min(80,file.count));
    else entries.forEach(draw);
    const groups=[...branch.groups].sort(([,a],[,b])=>a[0].entry.ref.start-b[0].entry.ref.start);
    const render=(host:HTMLElement,owner:IndexedNode,versionOnly=false)=>{
      const hits=matching.get(owner)!;
      const children=hits.filter(n=>n!==owner);
      if(hits.includes(owner))this.node(host,owner,versionOnly);
      else host.createDiv({cls:"co-k-owner",text:versionOnly?owner.version||owner.entry.ref.sha.slice(0,8):owner.entry.title});
      if(children.length){
        const group=host.createDiv({cls:"co-k-indent co-k-matches",attr:{role:"group","aria-label":owner.entry.title}});
        for(const child of children)this.node(group,child);
      }
    };
    if(this.byType&&groups.length){
      const categories=new Map<string,IndexedNode[]>();
      for(const [,versions] of groups)for(const node of versions){
        const e=node.entry;
        const kind=pending(e)||!e.kind?"待归类":kinds[e.kind].label;
        const name=kind+(!this.version?" · "+e.ref.sha.slice(0,8):"");
        const list=categories.get(name)??[];
        list.push(node);categories.set(name,list);
      }
      for(const [name,nodes] of categories){
        const key=this.scope+"/types/"+JSON.stringify([parts,name]);
        this.folder(parent,key,name,"layers",nodes.length,true,body=>
          this.batch(body,nodes,node=>render(body,node),root?nodes.indexOf(root):-1,key),name,!!root&&nodes.includes(root));
      }
      return;
    }
    if(groups.length)this.batch(parent,groups,([key,nodes])=>{
      if(nodes.length===1)render(parent,nodes[0]);
      else this.folder(parent,this.scope+"/"+JSON.stringify([parts,key]),nodes[0].entry.title,"square-function",nodes.length,filtered,
        body=>nodes.forEach(n=>render(body,n,true)),nodes[0].entry.title,!!root&&nodes.includes(root));
    },groups.findIndex(([,nodes])=>!!root&&nodes.includes(root)),this.scope+"/groups/"+JSON.stringify(parts));
  }
  private batch<T>(parent:HTMLElement,rows:T[],draw:(row:T,i:number)=>void,through=-1,
      key="",weight:(row:T)=>number=()=>1){
    let pos=0;
    const more=parent.createEl("button",{type:"button",cls:"co-k-more"});
    const next=()=>{
      more.remove();
      const minimum=Math.max(through+1,this.pageSizes.get(key)||0);
      let budget=80;
      while(pos<rows.length&&(pos<minimum||budget>0)){
        const row=rows[pos];draw(row,pos++);budget-=weight(row);
      }
      if(key&&(pos<rows.length||minimum>0))this.pageSizes.set(key,pos);
      if(pos<rows.length){more.textContent="继续显示 · 剩余 "+(rows.length-pos);parent.append(more);}
    };
    more.onclick=next;next();
    return next;
  }
  private shortcuts(matches:Set<IndexedNode>,recent:IndexedNode[]){
    const saved:IndexedNode[]=[];
    const missing:string[]=[];
    for(const id of this.favorites){
      const n=this.byId.get(id);
      if(!n||n.duplicateId||n.shared)missing.push(id);
      else if(matches.has(n))saved.push(n);
    }
    if(saved.length||missing.length){
      this.folder(this.result,"quick:saved","收藏","star",saved.length+missing.length,true,body=>{
        for(const n of saved)this.node(body,n);
        for(const id of missing){
          const [path,block,url]=parseIdentity(id);
          const row=body.createDiv("co-k-row");
          const label=row.createSpan({cls:"co-k-label",text:"待核对 · "+path+"#^"+block});
          label.title="运行「查看收藏的分析节点」修复\n"+url;
          iconButton(row,"x","移除失效收藏",()=>{
            try{this.library.favorites.replace({path,id:block,url});}catch(err){new Notice(String(err));}
          });
        }
      });
    }
    const last=recent.filter(n=>!this.favorites.has(identity(n)));
    if(last.length)this.folder(this.result,"quick:recent","最近访问","history",last.length,false,body=>{
      for(const node of last.slice(0,5))this.node(body,node);
      if(last.length>5)body.createEl("button",{text:"查看全部最近访问",cls:"co-k-more"}).onclick=()=>{
        this.mode="recent";this.render();
      };
    });
  }
  locate(explicit=false){
    const id=this.library.current;
    const node=this.byId.get(id);
    if(!explicit&&(!this.source||this.query||this.options.contains(this.root.ownerDocument.activeElement))){
      this.render();return;
    }
    const reason=!id?"本次会话尚未打开节点":!node||node.duplicateId?"节点已变化或块 ID 重复，请重新查找":
      this.version&&this.version!==revision(node)?"请在版本选择器中选择 "+node.entry.ref.repo+" · "+node.entry.ref.sha.slice(0,8):
      !matchesWork(node.entry,this.status,node.linkError)?"请移除状态筛选":
      this.kind&&nodeKind(node)!==this.kind?"请移除类型筛选":"";
    if(reason){
      if(explicit)new Notice(reason);
      this.render();return;
    }
    this.reveal=id;this.render();
    this.currentRow?.scrollIntoView?.({block:"nearest"});
  }
  private renderFlows(flows:IndexedFlow[]){
    const groups=new Map<string,IndexedFlow[]>(),favorites=new Set(this.library.flowList("favorites"));
    const byKey=new Map<string,IndexedFlow>();
    for(const f of flows){
      if(!groups.has(f.path))groups.set(f.path,[]);
      groups.get(f.path)!.push(f);
      if(!f.conflict)byKey.set(flowKey(f),f);
    }
    const failures=this.snapshot.failed.map(p=>p+(this.snapshot.conflicts?.includes(p)?" 多窗口冲突":" 读取失败"));
    this.message.textContent=[...failures,flows.length?flows.length+" 个流程":this.query?"没有匹配的流程":"选择源码步骤后保存流程，或先新建一篇笔记。"].join(" · ");
    const go=(l:LinkRecord)=>void this.library.visitFlow(l).catch(e=>new Notice(String(e)));
    const shortcut=(keys:Iterable<string>,title:string,icon:string)=>{
      const list=Array.from(keys,k=>byKey.get(k)).filter((f):f is IndexedFlow=>!!f);
      if(list.length)this.folder(this.result,"quick:flow:"+icon,title,icon,list.length,false,body=>{
        for(const f of list)body.createEl("button",{cls:"co-k-node",text:f.title+" · "+f.path+" · L"+f.line})
          .onclick=()=>go(f.steps[0]);
      });
    };
    shortcut(favorites,"收藏","star");
    shortcut(this.library.flowList("recent"),"最近访问","history");
    for(const [path,list] of [...groups].sort(([a],[b])=>compare(a,b))){
      this.folder(this.result,"flows:"+path,path,"list-tree",list.length,!!this.query||groups.size===1,body=>{
        for(const f of list){
          const key=flowKey(f),bad=f.steps.filter(l=>l.error).length;
          const row=body.createDiv("co-k-flow-title");
          const title=row.createEl("button",{cls:"co-k-node",text:f.title+" · "+f.steps.length+" 步 · L"+f.line+(bad&&!f.conflict?" · "+bad+" 处失效":"")});
          if(f.conflict){
            title.disabled=true;
            body.createDiv({text:f.conflict}).addClass("co-k-owner");
            continue;
          }
          title.onclick=()=>go(f.steps[0]);
          iconButton(row,"star",favorites.has(key)?"取消收藏流程":"收藏流程",()=>this.library.starFlow(key))
            .setAttribute("aria-pressed",String(favorites.has(key)));
          if(f.intro)body.createDiv({cls:"co-k-owner",text:f.intro});
          for(const l of f.steps){
            const step=l.step!;
            const button=body.createEl("button",{cls:"co-k-node co-k-step",text:step.ordinal+". "+(l.alias.slice(1)||l.node?.entry.title||l.link)+
              (l.error?" · "+l.error:"")+(step.note?" · "+step.note:"")});
            button.style.paddingInlineStart=(10+Math.min(step.depth,5)*10)+"px";
            button.title=(l.node?.entry.title||l.link)+" · L"+l.line;
            button.onclick=()=>go(l);
          }
        }
      });
    }
  }
  render(){
    if(!this.live)return;
    if(this.version&&![...this.picker.options].some(o=>o.value===this.version))
      this.picker.createEl("option",{text:"当前版本无记录 · "+this.version.slice(-40,-32)}).value=this.version;
    this.picker.value=this.version;
    const result=this.result;
    const searchKey=this.searching?JSON.stringify([this.scope,this.query]):"";
    const sameSearch=!!searchKey&&this.lastSearch===searchKey;
    const anchor=sameSearch?this.hits[this.selected]?.record.id:undefined;
    this.lastSearch=searchKey;
    this.saveScroll();
    this.lastScope=this.query?"":this.scope;
    this.lastEntries=this.layout==="entries";
    const scroll=sameSearch?result.scrollTop:this.scroll.get(this.lastScope)||Number(this.library.preference("scroll:"+this.lastScope))||0;
    this.currentRow=undefined;this.nextPage=undefined;
    this.search.removeAttribute("aria-activedescendant");
    result.empty();this.filters.empty();this.toolbar();
    let warning="";
    try{this.favorites=new Set(this.library.favorites.read().map(f=>JSON.stringify([f.path,f.id,f.url])));}
    catch{this.favorites.clear();warning="收藏读取失败 · ";}
    const terms=this.query.toLowerCase().split(/\s+/).filter(Boolean);
    const records=this.records.filter(r=>(!this.version||r.revision===this.version)&&matchesWork(r.node.entry,this.status,r.node.linkError));
    const flows=(this.snapshot.flows||[]).filter(f=>matchesFlow(f,terms));
    const base=(terms.length?records.filter(r=>terms.every(term=>r.fields.some(f=>f.lower.includes(term)))):records).map(r=>r.node);
    const scoped=this.kind?records.filter(r=>r.kind===this.kind):records;
    const hits=this.query?ranked(scoped,terms,this.favorites,this.library.recent):undefined;
    this.hits=this.searching&&hits?hits:[];
    const searching=!!this.query||this.status!=="all";
    const filtered=searching||!!this.version||this.source&&!!this.kind;
    const target=this.reveal===this.library.current?this.byId.get(this.reveal):undefined;
    const matching:Matching=new Map();
    const matches=new Set(base);
    const catalogue=new Set<IndexedNode>();
    if(!hits)for(const {node} of scoped){
      catalogue.add(node);
      const owner=this.owners.get(node);
      if(owner&&!searching&&!this.kind&&node!==target)continue;
      const root=owner||node;
      if(!matching.has(root))matching.set(root,[]);
      matching.get(root)!.push(node);
    }
    const recent=this.library.recent.map(key=>this.byId.get(key)).filter((n):n is IndexedNode=>!!n&&matches.has(n)&&!n.duplicateId);
    const topics=new Map<string,LinkRecord[]>();
    const query=this.query.toLowerCase();
    for(const l of this.snapshot.links||[]){
      if(l.step||l.owner||l.kind==="字段")continue;
      if(!l.node){
        if(this.version||this.status!=="all"||!(l.source+" "+l.link+l.alias).toLowerCase().includes(query))continue;
      }else if(!matches.has(l.node)){
        if(!l.source.toLowerCase().includes(query)&&!l.alias.toLowerCase().includes(query))continue;
        if(this.version&&revision(l.node)!==this.version||!matchesWork(l.node.entry,this.status,l.node.linkError))continue;
      }
      if(!topics.has(l.source))topics.set(l.source,[]);
      topics.get(l.source)!.push(l);
    }
    const entryLayout=this.layout==="entries"&&this.graph;
    const views:Record<string,IndexedNode[]>={
      tree:hits?hits.map(hit=>hit.record.node):entryLayout?entryLayout.functions.filter(n=>catalogue.has(n)):[...matching.keys()],
      recent,pending:base.filter(n=>matchesWork(n.entry,"pending",n.linkError)),question:base.filter(n=>n.entry.status==="question")
    };
    for(const [name,text] of [["tree","源码"],["flows","流程"],["topics","专题"],["recent","最近"],["pending","待办"],["question","疑问"]]){
      const b=this.filters.createEl("button",{type:"button",text:text+" "+(name==="flows"?flows.length:name==="topics"?topics.size:views[name].length)});
      b.dataset.mode=name;
      b.setAttribute("aria-pressed",String(this.mode===name));
      b.onclick=()=>{this.mode=name;this.selected=0;this.render();};
    }
    const rows=views[this.mode];
    const failed=this.snapshot.failed.length;
    if(this.mode==="flows"){
      this.renderFlows(flows);
      result.scrollTop=scroll;
      return;
    }
    if(this.mode==="topics"){
      this.message.textContent=(failed?failed+" 篇读取失败 · ":"")+
        (topics.size?topics.size+" 篇引用笔记":"在正文中引用源码节点后，笔记会在这里显示。");
      for(const [path,links] of [...topics].sort(([a],[b])=>compare(a,b))){
        this.folder(result,"topic:"+path,path,"book-open",links.length,searching||topics.size===1,body=>{
          const open=body.createEl("button",{text:"打开专题笔记",cls:"co-k-node"});
          open.onclick=()=>this.library.openTopic(path);
          for(const l of links){
            if(l.node)this.node(body,l.node);
            else body.createEl("button",{text:"L"+l.line+" · "+l.error+" · "+l.link,cls:"co-k-node"})
              .onclick=()=>this.library.review(path);
          }
        });
      }
      result.scrollTop=scroll;return;
    }
    if(this.mode==="pending"){
      result.createEl("button",{text:"检查全库失效引用",cls:"co-k-more"}).onclick=()=>this.library.review();
    }
    this.message.textContent=warning+(failed?failed+" 篇笔记读取失败 · ":"")+
      (rows.length?(!this.source?rows.length+" 条记录":hits?hits.length+" 条匹配":
        rows.length+(entryLayout?" 个函数定义":" 个主节点")+(searching||this.kind?" · "+catalogue.size+" 条匹配":"")):
      !this.snapshot.nodes.length?"暂无记录，粘贴源码永久链接开始":"没有符合条件的记录"+(filtered?"，请检查关键词、版本和筛选":""));
    if(this.source&&this.graph){
      if(this.graph.catalog.warning)this.message.append(" · "+this.graph.catalog.warning);
      if(!hits&&!this.graph.targets.size&&this.graph.functions.length&&!this.graph.manual.size)
        this.message.append(" · 暂无已确认调用，点 ↑ 标记阅读入口或关联调用点。");
    }
    if(this.source&&hits){
      this.selected=anchor?Math.max(0,hits.findIndex(hit=>hit.record.id===anchor)):0;
      this.nextPage=this.batch(result,hits,(hit,i)=>{
        const button=this.node(result,hit.record.node,false,hit);
        button.id=this.panelId+"-"+i;
        if(i===this.selected){
          button.addClass("is-selected");
          this.search.setAttribute("aria-activedescendant",button.id);
        }
      },this.selected);
    }else if(this.source){
      if(this.layout!=="entries")this.shortcuts(catalogue,recent.filter(n=>catalogue.has(n)));
      const catalog=result.createDiv("co-k-catalog");
      if(this.layout==="entries"&&this.graph)this.entryView(catalog,catalogue,target);
      else this.tree(catalog,knowledgeTree(rows,this.layout==="list"),[],filtered&&catalogue.size<=120,matching,
        target&&catalogue.has(target)?target:undefined);
    }else this.batch(result,rows,n=>this.node(result,n));
    result.scrollTop=scroll;
    if(anchor&&this.hits[this.selected]?.record.id===anchor&&this.root.ownerDocument.activeElement===this.search)
      result.querySelector(".is-selected")?.scrollIntoView?.({block:"nearest"});
  }
  private static count=0;
  private panelId="co-k-result-"+(++KnowledgePanel.count);
}

export class KnowledgeLibrary {
  panels=new Set<KnowledgePanel>();
  recent:string[]=[];
  version="";
  current="";
  private preferences=new Map<string,string>();
  preference(name:string){
    if(!this.preferences.has(name)){
      try{this.preferences.set(name,readState(window.localStorage,"nav:"+name+":"+this.key)||"");}
      catch{/* session only */}
    }
    return this.preferences.get(name);
  }
  save(name:string,value:string){
    this.preferences.set(name,value);
    try{writeState(window.localStorage,"nav:"+name+":"+this.key,value);}catch{/* session only */}
  }
  async toggleFavorite(node:IndexedNode){
    const snapshot=await this.index.refresh();
    this.favorites.toggle(new ReferenceCatalog(this.app,snapshot.nodes,snapshot.failed,snapshot.conflicts).current(node));
  }
  select(value:string){
    this.entries.invalidate();
    this.version=value;
    try{writeState(window.localStorage,"version:"+this.key,value);}catch{/* session only */}
    this.panels.forEach(p=>p.render());
    for(const leaf of this.app.workspace.getLeavesOfType?.("markdown")||[]){
      const view=(leaf.view as {editor?:{cm?:EditorView}}).editor?.cm;
      if(view?.dom.isConnected)view.dispatch({effects:readingVersionChanged.of(null)});
    }
  }
  async reading(view?:EditorView){
    const snapshot=withReuse(await this.index.refresh(view));
    if(this.version)snapshot.nodes=snapshot.nodes.filter(n=>revision(n)===this.version);
    return snapshot;
  }
  private key:string;
  readonly entries:EntryService;
  constructor(private app:App,readonly index:VaultIndex,readonly open:(node:IndexedNode)=>Promise<void>,
    readonly favorites=new Favorites(app),navigate?:(request:EntryVisit)=>Promise<void>,readonly compose?:()=>void){
    this.entries=new EntryService(app,index,navigate??(request=>open(request.node)));
    this.entries.listeners.add(()=>this.panels.forEach(p=>void p.reload()));
    favorites.onChange=()=>this.panels.forEach(panel=>panel.render());
    this.key="recent:"+noteScope(app,"library");
    try{
      this.version=readState(window.localStorage,"version:"+this.key)||"";
      const ids:unknown=JSON.parse(readState(window.localStorage,this.key)||"[]");
      if(Array.isArray(ids))this.recent=ids.filter(id=>typeof id==="string").slice(0,30);
    }catch{/* keep this session in memory */}
  }
  flowList(kind:"favorites"|"recent"):string[]{
    try{
      const keys=JSON.parse(this.preference("flows:"+kind)||"[]");
      if(Array.isArray(keys))return keys.filter(k=>typeof k==="string");
    }catch{/* damaged local state */}
    return [];
  }
  private saveFlows(kind:"favorites"|"recent",keys:string[]){
    this.save("flows:"+kind,JSON.stringify([...new Set(keys)]));
    this.panels.forEach(panel=>panel.render());
  }
  starFlow(key:string){
    const keys=this.flowList("favorites");
    this.saveFlows("favorites",keys.includes(key)?keys.filter(k=>k!==key):[key,...keys]);
  }
  async visitFlow(l:LinkRecord){
    await openLocation(this.app,l);
    const key=JSON.stringify([l.source,l.step!.flow.id]);
    this.saveFlows("recent",[key,...this.flowList("recent").filter(k=>k!==key)].slice(0,30));
  }
  renameFlows(old:string,path:string){
    for(const kind of ["favorites","recent"] as const){
      const keys=this.flowList(kind);
      const next=keys.map(key=>{
        try{
          const [from,id]=JSON.parse(key);
          if(from===old||from.startsWith(old+"/"))return JSON.stringify([path+from.slice(old.length),id]);
        }catch{/* ignore malformed key */}
        return key;
      });
      if(next.some((v,i)=>v!==keys[i]))this.saveFlows(kind,next);
    }
  }
  openTopic(path:string){
    const file=this.app.vault.getFileByPath(path);
    if(!file){new Notice("专题笔记已移动，请刷新索引。");return;}
    void this.app.workspace.getLeaf("tab").openFile(file).catch(e=>new Notice(String(e)));
  }
  review(path?:string){new BrokenLinksModal(this.app,this.index,()=>this.changed(),path).open();}
  remember(node:IndexedNode){
    const id=identity(node);
    this.current=id;
    this.recent=[id,...this.recent.filter(r=>r!==id)].slice(0,30);
    try{writeState(window.localStorage,this.key,JSON.stringify(this.recent));}catch{/* session only */}
    this.panels.forEach(panel=>panel.locate());
  }
  changed(){this.entries.changed();this.panels.forEach(panel=>panel.schedule());}
  create(leaf:WorkspaceLeaf){
    return new class extends ItemView {
      constructor(leaf:WorkspaceLeaf,private library:KnowledgeLibrary){super(leaf);}
      private panel?:KnowledgePanel;
      getViewType(){return KNOWLEDGE_VIEW;}
      getDisplayText(){return "源码知识库";}
      getIcon(){return "library";}
      focusSearch(){this.panel?.focusSearch();}
      async onOpen(){
        this.panel=new KnowledgePanel(this.contentEl,this.library);
        this.panel.mount();
      }
      async onClose(){this.panel?.dispose();}
    }(leaf,this);
  }
  async show(search=false){
    const workspace=this.app.workspace;
    let leaf=workspace.getLeavesOfType(KNOWLEDGE_VIEW)[0];
    if(!leaf){
      const side=workspace.getLeftLeaf(false);
      if(!side)throw Error("无法打开左侧栏");
      await side.setViewState({type:KNOWLEDGE_VIEW,active:true});
      leaf=side;
    }
    await workspace.revealLeaf(leaf);
    if(search)(leaf.view as {focusSearch?:()=>void}).focusSearch?.();
  }
}
