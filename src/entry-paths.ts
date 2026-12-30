import {App,Notice} from "obsidian";
import {CodeOutlineModal} from "./modal-base";
import {IndexModal} from "./index-modal";
import {identity,parseIdentity} from "./knowledge-search";
import {noteScope} from "./reading-state";
import {readState,writeState} from "./local-state";
import {definition,ReadingGraph,type Route} from "./reading-entries";
import type {Edge} from "./call-tree";
import type {IndexedNode,IndexSnapshot,VaultIndex} from "./vault-index";

export type EntryVisit={node:IndexedNode;route?:Route;line?:number;action?:"tree"|"link";valid:()=>boolean;target?:IndexedNode};
type Navigate=(visit:EntryVisit)=>Promise<void>;
const location=(n:IndexedNode)=>n.entry.ref.path+" · "+n.entry.ref.sha.slice(0,8)+" · "+n.path+"#^"+n.entry.id;
const lineOf=(e:Edge)=>e.record?.line??e.site.entry.ref.start;
const button=(host:HTMLElement,text:string,run:()=>void,cls="")=>{
  const b=host.createEl("button",{type:"button",text,cls});b.onclick=run;return b;
};

export class EntryService {
  readonly marks=new Map<string,string>();
  readonly listeners=new Set<()=>void>();
  private key:string;
  private temporary=false;
  private epoch=0;
  private revision=0;
  changed(){this.revision++;}
  constructor(readonly app:App,private index:VaultIndex,readonly navigate:Navigate){
    this.key="reading-entries:"+noteScope(app,"library");
    try{
      const entries:unknown=JSON.parse(readState(window.localStorage,this.key)||"[]");
      if(!Array.isArray(entries))throw Error("无效的阅读入口列表。");
      for(const item of entries as unknown[]){
        if(!item||typeof item!=="object"||!("path" in item)||!("id" in item)||!("url" in item)||!("name" in item))continue;
        const {path,id,url,name}=item;
        if(typeof path==="string"&&typeof id==="string"&&typeof url==="string"&&typeof name==="string")
          this.marks.set(JSON.stringify([path,id,url]),name);
      }
    }catch{this.temporary=true;}
  }
  invalidate(){this.epoch++;}
  guard(){
    const epoch=this.epoch;
    return ()=>this.epoch===epoch;
  }
  build(snapshot:IndexSnapshot){return new ReadingGraph(this.app,snapshot,this.marks);}
  async fresh(){
    const revision=this.revision;
    const snapshot=await this.index.refresh();
    if(revision!==this.revision)throw Error("读取期间笔记已变化，请刷新。");
    return this.build(snapshot);
  }
  private save(){
    try{
      if(this.temporary||!window.localStorage)throw Error();
      writeState(window.localStorage,this.key,JSON.stringify([...this.marks].map(([key,name])=>{
        const [path,id,url]=parseIdentity(key);return {path,id,url,name};
      })));
    }catch{new Notice("本机入口存储不可用，修改仅在本次会话有效。");}
    this.listeners.forEach(f=>f());
  }
  remove(id:string){this.marks.delete(id);this.save();}
  async set(node:IndexedNode,name:string,old?:string,valid=()=>true){
    definition(node);
    const graph=await this.fresh();
    if(!valid())return;
    const id=identity(definition(graph.catalog.current(node)));
    if(old&&old!==id){
      if(!this.marks.has(old)||this.marks.has(id))throw Error("入口已变化或目标已有标记，请重新选择。");
      this.marks.delete(old);
    }
    this.marks.set(id,name.trim());this.save();
  }
  repair(id:string){
    new IndexModal(this.app,"重新绑定阅读入口 · "+(this.marks.get(id)||parseIdentity(id)[1]),async()=>{
      const snap=await this.index.refresh();
      return {...snap,nodes:snap.nodes.filter(n=>n.entry.kind==="function"&&!n.duplicateId&&!n.entry.unsafeMetadata)};
    },n=>this.set(n,this.marks.get(id)||"",id)).open();
  }
  show(node:IndexedNode,trigger:HTMLElement,menu=false){
    new EntryPaths(this,node,trigger,menu).open();
  }
  async visit(node:IndexedNode,route?:Route,line?:number,valid=this.guard(),action?:EntryVisit["action"],target?:IndexedNode){
    const graph=await this.fresh();
    if(!valid())return;
    if(route)graph.verify(route);
    const fresh=graph.catalog.current(node);
    if(fresh.entry.kind!==node.entry.kind||fresh.entry.rustMethod!==node.entry.rustMethod||fresh.entry.unsafeMetadata)throw Error("节点角色或元数据已变化，请刷新。");
    const revision=this.revision;
    await this.navigate({node:fresh,route,line,action,target,valid:()=>{
      if(!valid())return false;
      if(revision!==this.revision)throw Error("笔记已变化，请重新选择。");
      return true;
    }});
  }
}

// The picker and the reader share the selected edge array even when the
// picker attaches a call site. A new trace gets its own disclosure state.
const expandedRoutes=new WeakSet<Route["edges"]>();

export function drawRoute(box:HTMLElement,route:Route,visit:(n:IndexedNode,line?:number)=>void,current?:IndexedNode,
  continuation:(IndexedNode&{visit:()=>void})[]=[]){
  const {root,edges}=route;
  const active=current&&identity(current);
  const selected=active?edges.findIndex(e=>identity(e.site)===active||identity(e.to)===active):-1;
  const draw=()=>{
    const expanded=expandedRoutes.has(edges);
    box.empty();box.addClass("co-entry-route");
    const link=(n:IndexedNode,text:string,line?:number,open=()=>visit(n,line))=>{
      const b=button(box,text,open,line?"co-entry-line":"co-entry-function");
      b.title=location(n)+"\n"+n.entry.ref.url;
      if(active&&active===identity(n)){
        b.setAttribute("aria-current","location");b.prepend("当前 · ");
      }
    };
    link(root,root.entry.title);
    const middle=edges.length>3?edges.length-2:0;
    if(middle){
      const count=middle-Number(selected>=0&&selected<middle);
      const toggle=button(box,(expanded?"收起":"展开")+"中间 "+count+" 级",()=>{
        if(expanded)expandedRoutes.delete(edges);
        else expandedRoutes.add(edges);
        draw();
        box.querySelector<HTMLButtonElement>(".co-route-toggle")?.focus();
      },"co-route-toggle");
      toggle.setAttribute("aria-expanded",String(expanded));
    }
    for(const [i,e] of edges.entries()){
      if(!expanded&&i<middle&&i!==selected)continue;
      const {site,to,record}=e;
      box.createSpan({text:"→"});
      link(site,"L"+lineOf(e),lineOf(e));
      if(record){
        const proof=record.evidence!;
        const detail=box.createEl("details");
        detail.createEl("summary",{text:"条件实现 · "+record.condition});
        detail.createEl("a",{text:"赋值依据 · "+proof.path+" L"+proof.start,attr:{href:proof.url,title:proof.url}});
      }
      link(to,to.entry.title);
    }
    for(const step of continuation){
      box.createSpan({text:"›",attr:{title:"后续阅读路径"}});
      link(step,step.entry.title,undefined,step.visit);
    }
  };
  draw();
}

class EntryPaths extends CodeOutlineModal {
  private live=false;
  private busy=false;
  private generation=0;
  private valid:()=>boolean;
  constructor(private service:EntryService,private original:IndexedNode,private trigger:HTMLElement,private menu:boolean){
    super(service.app);this.valid=service.guard();
  }
  onOpen(){
    this.live=true;
    const host=this.contentEl;
    host.addClass("co-modal","co-entry-paths");
    host.onkeydown=e=>{
      if(e.key==="Escape"&&!e.isComposing){e.preventDefault();e.stopPropagation();this.close();}
    };
    void this.load();
  }
  onClose(){
    this.live=false;this.contentEl.empty();
    if(this.trigger.isConnected)this.trigger.focus({preventScroll:true});
  }
  private active=()=>this.live&&this.valid();
  private fail(e:unknown){
    if(!this.live)return;
    if(!this.valid()){this.close();return;}
    const host=this.contentEl;host.empty();
    host.createDiv({text:e instanceof Error?e.message:String(e),attr:{role:"alert"}});
    button(host,"刷新",()=>void this.load()).focus();
  }
  private async run(task:()=>Promise<void>){
    if(this.busy||!this.live)return;
    if(!this.active()){this.close();return;}
    this.busy=true;
    try{await task();if(this.live)this.close();}
    catch(e){this.fail(e);}
    finally{this.busy=false;}
  }
  private go=(n:IndexedNode,route?:Route,line?:number,action?:EntryVisit["action"],target?:IndexedNode)=>
    void this.run(()=>this.service.visit(n,route,line,this.active,action,target));
  private async load(){
    const host=this.contentEl,token=++this.generation;
    host.textContent="正在核对调用关系…";
    try{
      const g=await this.service.fresh();
      if(!this.live||token!==this.generation)return;
      if(!this.active()){this.close();return;}
      host.empty();
      const src=this.original;
      if(src.shared){
        const origin=g.catalog.locate(src.path,src.entry.id);
        if(origin.entry.ref.url!==src.shared.origin.url)throw Error("原分析已更换源码");
        host.createDiv({text:g.role(src)+"，共享版本不继承调用路径。"});
        button(host,"返回原分析",()=>this.go(origin)).focus();return;
      }
      let node=g.catalog.current(src);
      if(node.entry.kind!==src.entry.kind||node.entry.unsafeMetadata)throw Error("节点角色已变化或元数据损坏");
      if(node.entry.kind!=="function"&&node.entry.kind!=="call"){
        const owner=g.catalog.owner(node);
        if(!owner)throw Error("当前节点没有所属函数");
        node=owner;
      }
      if(node.entry.kind==="call")this.site(g,node);
      else this.draw(g,node);
      host.querySelector("button")?.focus({preventScroll:true});
    }catch(e){this.fail(e);}
  }
  private site(g:ReadingGraph,node:IndexedNode){
    const host=this.contentEl,options=g.targets.get(node)??[];
    if(options.length!==1)host.createDiv({text:"当前调用现场 · "+node.entry.title+" · "+location(node)+" L"+node.entry.ref.start});
    for(const issue of g.info(node).issues)host.createDiv({text:issue});
    if(!options.length){
      host.createDiv({text:"没有可追溯的已确认目标。"+g.catalog.warning});
      button(host,"关联定义",()=>this.go(node,undefined,undefined,"link"));return;
    }
    if(options.length===1){this.draw(g,options[0].to,options[0]);return;}
    host.createEl("h3",{text:"选择已确认目标"});
    for(const edge of options){
      button(host,edge.to.entry.title+" · "+(edge.record?.condition||"直接调用")+" · "+location(edge.to),()=>{
        host.empty();this.draw(g,edge.to,edge);
        host.querySelector("button")?.focus();
      });
    }
  }
  private draw(g:ReadingGraph,node:IndexedNode,selected?:Edge){
    const host=this.contentEl,service=this.service,id=identity(node),manual=g.manual.has(node);
    const info=g.info(node),incoming=g.incoming.get(node)??[];
    const heading=host.createEl("h2",{text:(this.menu?"节点操作":"追溯入口")+" · "+node.entry.title});
    heading.title=node.entry.ref.url;
    host.createDiv({cls:"co-parent-help",text:[service.marks.get(id),location(node),g.role(node),
      info.up+" 个调用函数 · "+new Set(incoming.map(e=>e.site)).size+" 处调用点 · "+info.down+" 个下游",g.catalog.warning].filter(Boolean).join(" · ")});
    if(selected){
      button(host,"当前调用现场 · "+selected.site.entry.ref.path+" L"+lineOf(selected),()=>this.go(selected.site,{root:node,edges:[],selected},lineOf(selected)));
      if(selected.record)host.createDiv({text:"条件实现 · "+selected.record.condition+" · 依据 "+selected.record.evidence!.url});
    }
    const results=host.createDiv();
    const actions=host.createDiv("co-entry-actions");
    if(this.menu)button(actions,"追溯入口",()=>{this.menu=false;void this.load();});
    button(actions,"查看调用树",()=>this.go(node,selected?{root:node,edges:[],selected}:undefined,undefined,"tree"));
    button(actions,manual?"修改业务名称":"设为阅读入口",()=>{
      actions.empty();
      const input=actions.createEl("input",{type:"text",attr:{placeholder:"业务名称（可选）","aria-label":"业务名称"}});
      input.value=service.marks.get(id)||"";input.focus();
      const save=button(actions,"保存",()=>void this.run(()=>service.set(node,input.value,undefined,this.active)),"mod-cta");
      input.onkeydown=e=>{if(!e.isComposing&&e.key==="Enter"){e.preventDefault();save.click();}};
    });
    if(manual)button(actions,"取消阅读入口",()=>{service.remove(id);this.close();});
    if(this.menu)return;
    const through=new Set<IndexedNode>();
    let search=g.trace(node,g.manual,through);
    const draw=()=>{
      const page=search.next();results.empty();
      results.createDiv({cls:"co-parent-help",text:"按当前版本已记录的调用关系推测"});
      for(const {root,routes} of page.groups){
        const group=results.createDiv("co-entry-group");
        const name=service.marks.get(identity(root));
        group.createEl("strong",{text:[g.role(root),name,root.entry.title,page.partial?"已列 "+routes.length+" 条":routes.length+" 条路径"].filter(Boolean).join(" · ")});
        group.createDiv({cls:"co-parent-help",text:location(root)});
        const route=(r:Route)=>({...r,selected});
        button(group,"从入口阅读",()=>this.go(root,route(routes[0]),undefined,undefined,
          routes.length>1||page.partial?node:undefined),"mod-cta");
        if(g.manual.has(root)&&g.info(root).up)button(group,"继续向上",()=>{
          through.add(root);search=g.trace(node,g.manual,through);draw();
        });
        for(const r of routes){
          const row=group.createDiv();
          drawRoute(row,r,(n,line)=>this.go(n,route(r),line));
          if(routes.length>1||page.partial)button(row,"选此路线",()=>this.go(root,route(r)));
        }
      }
      if(page.partial)button(results,"已展示部分路径 · 继续加载",draw);
      if(page.cycle)results.createDiv({text:"存在循环，可手动指定入口。"});
      if(!page.groups.length&&!page.partial)results.createDiv({text:"暂无可靠入口路径。可手动标记入口或关联调用点。"});
      for(const issue of new Set([...info.issues,...page.blocked]))results.createDiv({cls:"co-parent-help",text:issue});
      for(const site of info.sites){
        const edge=g.targets.get(site)!.find(e=>e.to===node)!;
        button(results,"已知调用现场 · "+site.entry.ref.path+" L"+lineOf(edge),()=>this.go(site,{root:node,edges:[],selected:edge},lineOf(edge)));
      }
    };
    draw();
  }
}
