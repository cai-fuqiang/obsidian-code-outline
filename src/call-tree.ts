import {relationIndex,relations,type Relation} from "./relations";
import {ReferenceCatalog,nodeKey} from "./reference-catalog";
import type {IndexedNode,IndexSnapshot} from "./vault-index";
import {sameRevision} from "./field-access";
import type {Ref} from "./source";
import {contains,label} from "./ranges";
export function caller(c:ReferenceCatalog,site:IndexedNode){
  const owner=c.owner(site);
  return owner&&contains(owner.entry.ref,site.entry.ref)?owner:site;
}
export type Edge={from:IndexedNode;site:IndexedNode;to:IndexedNode;record?:Relation};
export function callEdges(catalog:ReferenceCatalog,snapshot:IndexSnapshot,issue?:(site:IndexedNode,message:string,to?:IndexedNode)=>void){
  const problems=new Set<string>();
  const incoming=new Map<IndexedNode,Edge[]>(),outgoing=new Map<IndexedNode,Edge[]>();
  const add=(map:Map<IndexedNode,Edge[]>,node:IndexedNode,edge:Edge)=>{
    const list=map.get(node)??[];list.push(edge);map.set(node,list);
  };
  const invalid=(site:IndexedNode,from:IndexedNode,to?:IndexedNode)=>{
    const reason=from.duplicateId?"块 ID 重复":"元数据损坏";
    problems.add(nodeKey(from)+" "+reason);issue?.(site,reason,to);
  };
  for(const site of snapshot.nodes){
    if(site.shared||site.entry.kind!=="call")continue;
    if(site.duplicateId||site.entry.unsafeMetadata){invalid(site,site,catalog.definition(site));continue;}
    const to=catalog.definition(site);
    if(site.linkError||!to||to.entry.unsafeMetadata){
      const link=site.entry.target;
      if(link){
        const reason="目标 · "+(!catalog.lookup(link,site.path)?catalog.missing(link,site.path):
          site.linkError||(to?"元数据损坏":"不是函数定义"));
        problems.add(nodeKey(site)+" 的"+reason);issue?.(site,reason,to);
      }
      continue;
    }
    // A free-standing call has no known caller. Show the actual site.
    const from=caller(catalog,site);
    if(from.duplicateId||from.entry.unsafeMetadata){invalid(site,from,to);continue;}
    const edge={from,site,to};
    add(incoming,to,edge);add(outgoing,from,edge);
  }
  const candidates:Edge[]=[];
  for(const {source:site,target:to,record,error} of relationIndex(snapshot.nodes,catalog)){
    if(site.entry.kind!=="call"||!["待确认","条件实现"].includes(record.kind))continue;
    if(error||!to){issue?.(site,error??"目标缺失",to);problems.add(nodeKey(site)+" · "+(error??"目标缺失"));continue;}
    const from=caller(catalog,site);
    if(from.duplicateId||from.entry.unsafeMetadata){invalid(site,from,to);continue;}
    const edge={from,site,to,record};
    if(record.kind==="待确认"){candidates.push(edge);continue;}
    add(incoming,to,edge);add(outgoing,from,edge);
  }
  return {incoming,outgoing,candidates,problems};
}

type Direction="in"|"out";
export type Branch={node:IndexedNode;dir:Direction;key:string;parent?:Branch};
type Child=Branch&{edge:Edge;pending:boolean;back?:string};
const identity=(n:IndexedNode)=>[nodeKey(n),n.entry.ref.url];

export class CallTree {
  private edges:ReturnType<typeof callEdges>;
  private pending={in:new Map<IndexedNode,Edge[]>(),out:new Map<IndexedNode,Edge[]>()};
  constructor(catalog:ReferenceCatalog,snap:IndexSnapshot,edges=callEdges(catalog,snap)){
    this.edges=edges;
    for(const e of this.edges.candidates){
      for(const dir of ["in","out"] as const){
        const map=this.pending[dir],key=dir==="in"?e.to:e.from;
        if(!map.has(key))map.set(key,[]);
        map.get(key)!.push(e);
      }
    }
  }
  get problems(){return [...this.edges.problems].join(" · ");}
  root(node:IndexedNode,dir:Direction):Branch{return {node,dir,key:JSON.stringify([dir,...identity(node)])};}
  group({node,dir}:Branch){
    const confirmed=(dir==="in"?this.edges.incoming:this.edges.outgoing).get(node)??[];
    const pending=this.pending[dir].get(node)??[];
    return {confirmed,pending,total:confirmed.length+pending.length};
  }
  children(parent:Branch,limit=Infinity):Child[]{
    const {confirmed,pending}=this.group(parent),dir=parent.dir;
    return confirmed.slice(0,limit).concat(pending.slice(0,Math.max(0,limit-confirmed.length))).map(edge=>{
      const node=dir==="in"?edge.from:edge.to;
      let back:string|undefined;
      for(let p:Branch|undefined=parent;p;p=p.parent)if(p.node===node){back=p.key;break;}
      const key=parent.key+JSON.stringify([identity(edge.site),identity(node),edge.record?.raw??edge.site.entry.target]);
      return {parent,dir,node,key,edge,back,pending:edge.record?.kind==="待确认"};
    });
  }
}

export function verifyBranch(c:ReferenceCatalog,branch:Branch){
  for(let p:Branch|undefined=branch;p;p=p.parent){
    const fresh=c.current(p.node);
    if(fresh.entry.kind!==p.node.entry.kind||fresh.entry.unsafeMetadata)throw Error("节点角色或元数据已变化，请重新选择。");
    if(!p.parent)continue;
    verifyEdge(c,(p as Child).edge);
  }
}
export function verifyEdge(c:ReferenceCatalog,{site,from,to,record}:Edge){
  const current=c.current(site),target=c.current(to),owner=c.current(from);
  if(current.entry.kind!=="call"||current.entry.unsafeMetadata||target.entry.unsafeMetadata||
    target.entry.kind!==to.entry.kind||owner.entry.unsafeMetadata||caller(c,current)!==owner)throw Error("调用角色或归属已变化，请刷新并重选。");
  if(record){
    const matches=relations(current.entry.detail).filter(r=>r.raw===record.raw);
    if(matches.length>1)throw Error("关系记录重复，证据不唯一。");
    if(!matches.length||c.lookup(record.link,current.path)!==target)throw Error("调用关系或证据已变化，请刷新并重选。");
  }else if(current.linkError||current.entry.target!==site.entry.target||c.definition(current)!==target)
    throw Error("调用关系已变化，请刷新并重选。");
}
export class TreeState {
  center?:IndexedNode;
  dir:Direction|"both"="both";
  open=new Set<string>();
  limits=new Map<string,number>();
  focus="";
  scroll=0;
}

export function drawTree(box:HTMLElement,status:HTMLElement,state:TreeState,catalog:ReferenceCatalog,
  snap:IndexSnapshot,refresh:()=>void,visit:(branch:Branch,node:IndexedNode,line?:number,proof?:Ref)=>Promise<void>){
  const model=new CallTree(catalog,snap),page=40;
  const dispose=()=>{box.onkeydown=null;};
  let error="";
  try{if(state.center)state.center=catalog.current(state.center);}
  catch(e){error=String(e);state.center=undefined;}
  const options=snap.nodes.filter(n=>!n.duplicateId&&!n.shared&&!n.entry.unsafeMetadata&&(n.entry.kind==="function"||n.entry.kind==="call"&&caller(catalog,n)===n));
  const title=(n:IndexedNode)=>n.entry.title+" · "+n.entry.ref.path+" · "+n.entry.ref.sha.slice(0,8)+" · "+nodeKey(n);
  const draw=()=>{
    dispose();box.empty();
    const focus=new Map<string,HTMLButtonElement>();
    const center=state.center;
    status.textContent=[catalog.warning,error,model.problems,"方向键浏览 · Enter 展开或打开"].filter(Boolean).join(" · ");
    const bar=box.createDiv("co-flex");
    const select=bar.createEl("select",{attr:{"aria-label":"重新选根"}});
    select.createEl("option",{text:"重新选根"}).value="";
    const populate=()=>{
      if(select.options.length>1)return;
      options.forEach((n,i)=>select.createEl("option",{text:title(n)}).value=String(i));
    };
    select.onfocus=select.onpointerdown=populate;
    select.onchange=()=>{if(select.value){state.center=options[+select.value];error="";state.open.clear();draw();}};
    const dir=bar.createEl("select",{attr:{"aria-label":"展开方向"}});
    for(const [value,text] of [["both","两侧"],["in","调用者"],["out","调用目标"]])dir.createEl("option",{text}).value=value;
    dir.value=state.dir;dir.onchange=()=>{state.dir=dir.value as TreeState["dir"];draw();};
    bar.createEl("button",{text:"收起全部"}).onclick=()=>{state.open.clear();state.limits.clear();draw();};
    bar.createEl("button",{text:"刷新"}).onclick=()=>{state.scroll=box.scrollTop;refresh();};
    if(!center)return;
    const save=(key:string)=>{state.focus=key;state.scroll=box.scrollTop;};
    const head=box.createEl("button",{cls:"co-map-node",text:title(center)});
    head.onclick=()=>{save("root");void visit(model.root(center,"out"),center);};focus.set("root",head);
    const branch=(p:Branch,depth:number)=>{
      const group=model.group(p),limit=state.limits.get(p.key)??page;
      if(!depth){
        focus.set(p.key,head);
        box.createEl("h3",{text:(p.dir==="in"?"调用者":"调用目标")+" · "+group.confirmed.length+" 已确认"});
      }
      let pending=false;
      for(const r of model.children(p,limit)){
        const {key,edge:{site,to,record},node}=r;
        const line=record?.line??site.entry.ref.start;
        if(r.pending&&!pending){box.createDiv({text:"待确认 · "+group.pending.length,cls:"co-parent-help"});pending=true;}
        const row=box.createDiv("co-call-row");
        row.style.marginLeft=Math.min(depth,8)*0.85+"em";
        const top=row.createDiv("co-flex"),expanded=state.open.has(key),children=model.group(r);
        const can=!r.pending&&!r.back&&children.total;
        const toggle=top.createEl("button",{text:can?(expanded?"▾":"▸"):"·"});
        toggle.disabled=!can;
        if(can){
          toggle.setAttribute("aria-expanded",String(expanded));
          toggle.setAttribute("aria-label",(expanded?"收起":"展开")+node.entry.title+" L"+line);
          toggle.onclick=()=>{save(key);if(expanded)state.open.delete(key);else state.open.add(key);draw();};
        }
        const name=top.createEl("button",{text:node.entry.title,cls:"co-tree-name"});
        name.title=title(node);name.onclick=()=>{save(key+"n");void visit(r,node);};
        focus.set(key,can?toggle:name);focus.set(key+"n",name);
        const call=top.createEl("button",{text:"L"+line});
        call.onclick=()=>{save(key+"l");void visit(r,site,line);};focus.set(key+"l",call);
        const version=sameRevision(site.entry.ref,to.entry.ref)?"":" · 跨版本 "+site.entry.ref.sha.slice(0,8)+" / "+to.entry.ref.sha.slice(0,8);
        row.createDiv({cls:"co-parent-help",text:(record?.kind??"直接调用")+" · "+site.entry.ref.path+(site.entry.ref.path===node.entry.ref.path?"":" · "+node.entry.ref.path)+version+(can?" · 下层 "+children.confirmed.length:"")});
        if(r.back&&!r.pending)top.createEl("button",{text:"回到祖先"}).onclick=()=>focus.get(r.back!)?.focus();
        if(record){
          const info=row.createEl("details");
          info.createEl("summary",{text:"条件与依据"});
          info.createDiv({text:record.condition});
          const proof=record.evidence;
          if(proof)info.createEl("button",{text:proof.path+" "+label(proof)}).onclick=()=>void visit(r,site,line,proof);
        }
        if(can&&expanded)branch(r,depth+1);
      }
      if(group.total>limit)box.createEl("button",{text:"继续加载 · 剩余 "+(group.total-limit)}).onclick=()=>{
        state.limits.set(p.key,limit+page);save(p.key);draw();
      };
    };
    for(const dir of ["in","out"] as const)if(state.dir==="both"||state.dir===dir)branch(model.root(center,dir),0);
    box.onkeydown=e=>{
      if(!(e.target instanceof box.ownerDocument.defaultView!.HTMLElement)||!e.target.closest(".co-call-row"))return;
      const b=e.target,buttons=[...box.querySelectorAll<HTMLButtonElement>(".co-call-row > .co-flex button:enabled")];
      const i=buttons.findIndex(x=>x===b);
      if(i<0||!e.key.startsWith("Arrow"))return;
      e.preventDefault();
      if((e.key==="ArrowLeft"||e.key==="ArrowRight")&&b.getAttribute("aria-expanded")===String(e.key==="ArrowLeft"))b.click();
      else buttons[i+(["ArrowLeft","ArrowUp"].includes(e.key)?-1:1)]?.focus();
    };
    box.scrollTop=state.scroll;focus.get(state.focus)?.focus({preventScroll:true});
  };
  draw();return dispose;
}
