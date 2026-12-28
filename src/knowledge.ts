import type {LinkRecord} from "./vault-links";
import {BrokenLinksModal} from "./link-report";
import {accessDetail} from "./field-access";
import {declaration} from "./declarations";
import {withReuse} from "./reuse";
import {readingVersionChanged,rowsFor} from "./outline";
import type {EditorView} from "@codemirror/view";
import {App,ItemView,Notice,setIcon,type WorkspaceLeaf} from "obsidian";
import {matchesWork,statusLabel,type WorkFilter} from "./analysis-state";
import {kinds} from "./kinds";
import {groupId} from "./archive";
import {readState,writeState} from "./local-state";
import {noteScope} from "./reading-state";
import {label} from "./ranges";
import {searchNodes,type IndexedNode,type IndexSnapshot,type VaultIndex} from "./vault-index";

export const KNOWLEDGE_VIEW="code-outline-knowledge";
const identity=(n:IndexedNode)=>JSON.stringify([n.path,n.entry.id,n.entry.ref.url]);
const revision=(n:IndexedNode)=>n.entry.ref.repo.toLowerCase()+"@"+n.entry.ref.sha;
const compare=(a:string,b:string)=>a.localeCompare(b,undefined,{numeric:true});
type Branch={children:Map<string,Branch>;groups:Map<string,IndexedNode[]>;count:number};
function branch():Branch{return {children:new Map(),groups:new Map(),count:0};}

export function knowledgeTree(nodes:IndexedNode[]){
  const root=branch();
  for(const node of nodes){
    const {entry}=node;
    let level=root;
    for(const part of [entry.ref.repo.toLowerCase(),...entry.ref.path.split("/")]){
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

export class KnowledgePanel {
  private live=false;
  private token=0;
  private timer?:number;
  private snapshot:IndexSnapshot={nodes:[],failed:[]};
  private owners=new Map<IndexedNode,IndexedNode>();
  private query="";
  private mode="tree";
  private get version(){return this.library.version;}
  private status:WorkFilter="all";
  private expand=new Map<string,boolean>();
  private result!:HTMLElement;
  private message!:HTMLElement;
  private filters!:HTMLElement;
  private picker!:HTMLSelectElement;
  constructor(private root:HTMLElement,private library:KnowledgeLibrary){}
  mount(){
    this.live=true;
    const root=this.root;
    root.empty();root.addClass("co-knowledge");
    const head=root.createDiv({cls:"co-k-head"});
    const search=head.createEl("input",{type:"search",attr:{placeholder:"搜索函数、结构体、字段、注释…","aria-label":"搜索源码知识库"}});
    search.oninput=()=>{this.query=search.value.trim();this.render();};
    search.onkeydown=e=>{
      if(e.key==="Enter"&&!e.isComposing)this.result.querySelector<HTMLButtonElement>(".co-k-node")?.click();
    };
    const refresh=head.createEl("button",{type:"button",cls:"clickable-icon",attr:{title:"重建索引","aria-label":"重建索引"}});
    setIcon(refresh,"refresh-cw");
    refresh.onclick=()=>{this.library.index.clear();void this.reload();};
    this.filters=root.createDiv({cls:"co-k-filters"});
    const selects=root.createDiv({cls:"co-k-selects"});
    this.picker=selects.createEl("select",{attr:{"aria-label":"版本"}});
    this.picker.onchange=()=>{this.library.select(this.picker.value);};
    const status=selects.createEl("select",{attr:{"aria-label":"分析状态"}});
    for(const [value,text] of [["all","全部状态"],["todo","待分析"],["review","待复审"],["doing","分析中"],["question","有疑问"],["done","已理解"],["unlinked","未关联调用"],["broken","失效调用"],["unset","未标记"]])
      status.createEl("option",{text}).value=value;
    status.onchange=()=>{this.status=status.value as WorkFilter;this.render();};
    this.message=root.createDiv({cls:"co-k-message",attr:{"aria-live":"polite"}});
    this.result=root.createDiv({cls:"co-k-results"});
    this.library.panels.add(this);
    void this.reload();
  }
  dispose(){
    this.live=false;this.token++;window.clearTimeout(this.timer);
    this.library.panels.delete(this);this.root.empty();
  }
  schedule(){
    window.clearTimeout(this.timer);
    this.timer=window.setTimeout(()=>void this.reload(),350);
  }
  private async reload(){
    const token=++this.token;
    this.message.textContent="正在读取本库笔记…";
    try{
      const snapshot=withReuse(await this.library.index.refresh());
      if(!this.live||token!==this.token)return;
      this.snapshot=snapshot;
      this.owners=outlineOwners(snapshot.nodes);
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
  private node(host:HTMLElement,node:IndexedNode,versionOnly=false) {
    const {entry:e,path}=node;
    const rev=e.ref.sha.slice(0,8),alias=node.version;
    const version=(node.shared?"共享 · ":"")+(alias&&alias!==rev?alias+" · "+rev:rev);
    const b=host.createEl("button",{type:"button",cls:"co-k-node"});
    const decl=declaration(e);
    const type=decl?"struct "+decl.qualified:e.kind?kinds[e.kind].label:"";
    b.dataset.kind=decl?(decl.field?"field":"struct"):e.kind||"plain";
    const title=versionOnly?version:e.title;
    const description=[type||"节点",path,e.ref.path+" "+label(e.ref),version,e.ref.sha,
      node.linkError,e.status&&statusLabel(e.status),e.note,accessDetail(e.detail)].filter(Boolean).join("\n");
    b.title=e.title+"\n"+description;
    b.setAttribute("aria-description",description);
    b.createSpan({cls:"co-k-text",text:title});
    b.onclick=()=>void this.library.open(node).catch(err=>new Notice(String(err)));
  }
  private folder(parent:HTMLElement,key:string,title:string,icon:string,count:number,defaultOpen:boolean,fill:(container:HTMLElement)=>void){
    const d=parent.createEl("details");
    const summary=d.createEl("summary");
    setIcon(summary.createSpan({cls:"co-k-chevron"}),"chevron-right");
    setIcon(summary.createSpan({cls:"co-k-glyph"}),icon);
    summary.createSpan({cls:"co-k-label",text:title});
    summary.createSpan({cls:"co-k-count",text:String(count)});
    summary.title=title;
    let built=false;
    const expand=()=>{if(d.open&&!built){built=true;fill(d.createDiv({cls:"co-k-indent"}));}};
    d.open=this.expand.get(key)??defaultOpen;
    expand();
    d.ontoggle=()=>{
      if(!d.isConnected)return;
      this.expand.set(key,d.open);expand();
    };
  }
  private tree(parent:HTMLElement,branch:Branch,parts:string[],filtered:boolean,matching:Map<IndexedNode,IndexedNode[]>){
    for(const [name,next] of [...branch.children].sort(([a],[b])=>compare(a,b))){
      const path=[...parts,name];
      const key=JSON.stringify([filtered,path]);
      const icon=!parts.length?"library":next.groups.size?"file-code":"folder";
      this.folder(parent,key,name,icon,next.count,filtered||(!parts.length&&branch.children.size===1),
        body=>this.tree(body,next,path,filtered,matching));
    }
    for(const [key,nodes] of [...branch.groups].sort(([,a],[,b])=>Number(b[0].entry.kind==="function")-Number(a[0].entry.kind==="function")||a[0].entry.ref.start-b[0].entry.ref.start)){
      const render=(host:HTMLElement,root:IndexedNode,versionOnly=false)=>{
        const hits=matching.get(root)!;
        const children=hits.filter(n=>n!==root);
        if(hits.includes(root))this.node(host,root,versionOnly);
        else host.createDiv({cls:"co-k-owner",text:versionOnly?root.version||root.entry.ref.sha.slice(0,8):root.entry.title});
        if(children.length){
          const group=host.createDiv({cls:"co-k-indent co-k-matches",attr:{role:"group","aria-label":root.entry.title}});
          for(const child of children)this.node(group,child);
        }
      };
      if(nodes.length===1)render(parent,nodes[0]);
      else this.folder(parent,JSON.stringify([filtered,parts,key]),nodes[0].entry.title,"square-function",nodes.length,filtered,
        body=>nodes.forEach(n=>render(body,n,true)));
    }
  }
  render(){
    if(!this.live)return;
    if(this.version&&![...this.picker.options].some(o=>o.value===this.version))
      this.picker.createEl("option",{text:"当前版本无记录 · "+this.version.slice(-40,-32)}).value=this.version;
    this.picker.value=this.version;
    const result=this.result,scroll=result.scrollTop;
    result.empty();this.filters.empty();
    const base=searchNodes(this.snapshot.nodes,this.query).filter(n=>(!this.version||revision(n)===this.version)&&matchesWork(n.entry,this.status,n.linkError));
    const searching=!!this.query||this.status!=="all";
    const filtered=searching||!!this.version;
    const matching=new Map<IndexedNode,IndexedNode[]>();
    for(const node of base){
      const owner=this.owners.get(node);
      if(owner&&!searching)continue;
      const root=owner||node;
      if(!matching.has(root))matching.set(root,[]);
      matching.get(root)!.push(node);
    }
    const indexed=new Map(base.map(n=>[identity(n),n]));
    const recent=this.library.recent.flatMap(key=>indexed.get(key)||[]);
    const topics=new Map<string,LinkRecord[]>();
    const matches=new Set(base),query=this.query.toLowerCase();
    for(const l of this.snapshot.links||[]){
      if(l.owner||l.kind==="字段")continue;
      if(!l.node){
        if(this.version||this.status!=="all"||!(l.source+" "+l.link+l.alias).toLowerCase().includes(query))continue;
      }else if(!matches.has(l.node)){
        if(!l.source.toLowerCase().includes(query)&&!l.alias.toLowerCase().includes(query))continue;
        if(this.version&&revision(l.node)!==this.version||!matchesWork(l.node.entry,this.status,l.node.linkError))continue;
      }
      if(!topics.has(l.source))topics.set(l.source,[]);
      topics.get(l.source)!.push(l);
    }
    const views:Record<string,IndexedNode[]>={
      tree:[...matching.keys()],
      recent,pending:base.filter(n=>matchesWork(n.entry,"pending",n.linkError)),question:base.filter(n=>n.entry.status==="question")
    };
    for(const [name,text] of [["tree","源码"],["topics","专题"],["recent","最近"],["pending","待办"],["question","疑问"]]){
      const b=this.filters.createEl("button",{type:"button",text:text+" "+(name==="topics"?topics.size:views[name].length)});
      b.dataset.mode=name;
      b.setAttribute("aria-pressed",String(this.mode===name));
      b.onclick=()=>{this.mode=name;this.render();};
    }
    const rows=views[this.mode];
    const failed=this.snapshot.failed.length;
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
    this.message.textContent=(failed?failed+" 篇笔记读取失败 · ":"")+
      (rows.length?(this.mode!=="tree"?rows.length+" 条记录":
        rows.length+" 个主节点"+(searching?" · "+base.length+" 条匹配":"")):
      !this.snapshot.nodes.length?"暂无记录，粘贴源码永久链接开始":"没有符合条件的记录");
    if(this.mode==="tree")this.tree(result,knowledgeTree(rows),[],filtered&&(searching?base.length:rows.length)<=120,matching);
    else {
      let pos=0;
      const more=result.createEl("button",{type:"button",cls:"co-k-more"});
      const next=()=>{
        more.remove();
        rows.slice(pos,pos+80).forEach(n=>this.node(result,n));pos+=80;
        if(pos<rows.length){more.textContent="继续显示 · 剩余 "+(rows.length-pos);result.append(more);}
      };
      more.onclick=next;next();
    }
    result.scrollTop=scroll;
  }
}

export class KnowledgeLibrary {
  panels=new Set<KnowledgePanel>();
  recent:string[]=[];
  version="";
  select(value:string){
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
  constructor(private app:App,readonly index:VaultIndex,readonly open:(node:IndexedNode)=>Promise<void>){
    this.key="recent:"+noteScope(app,"library");
    try{
      this.version=readState(window.localStorage,"version:"+this.key)||"";
      const ids:unknown=JSON.parse(readState(window.localStorage,this.key)||"[]");
      if(Array.isArray(ids))this.recent=ids.filter(id=>typeof id==="string").slice(0,30);
    }catch{/* keep this session in memory */}
  }
  openTopic(path:string){
    const file=this.app.vault.getFileByPath(path);
    if(!file){new Notice("专题笔记已移动，请刷新索引。");return;}
    void this.app.workspace.getLeaf("tab").openFile(file).catch(e=>new Notice(String(e)));
  }
  review(path?:string){new BrokenLinksModal(this.app,this.index,()=>this.changed(),path).open();}
  remember(node:IndexedNode){
    const id=identity(node);
    this.recent=[id,...this.recent.filter(r=>r!==id)].slice(0,30);
    try{writeState(window.localStorage,this.key,JSON.stringify(this.recent));}catch{/* session only */}
    this.panels.forEach(panel=>panel.render());
  }
  changed(){this.panels.forEach(panel=>panel.schedule());}
  create(leaf:WorkspaceLeaf){
    return new class extends ItemView {
      constructor(leaf:WorkspaceLeaf,private library:KnowledgeLibrary){super(leaf);}
      private panel?:KnowledgePanel;
      getViewType(){return KNOWLEDGE_VIEW;}
      getDisplayText(){return "源码知识库";}
      getIcon(){return "library";}
      async onOpen(){
        this.panel=new KnowledgePanel(this.contentEl,this.library);
        this.panel.mount();
      }
      async onClose(){this.panel?.dispose();}
    }(leaf,this);
  }
  async show(){
    const workspace=this.app.workspace;
    let leaf=workspace.getLeavesOfType(KNOWLEDGE_VIEW)[0];
    if(!leaf){
      const side=workspace.getLeftLeaf(false);
      if(!side)throw Error("无法打开左侧栏");
      await side.setViewState({type:KNOWLEDGE_VIEW,active:true});
      leaf=side;
    }
    await workspace.revealLeaf(leaf);
  }
}
