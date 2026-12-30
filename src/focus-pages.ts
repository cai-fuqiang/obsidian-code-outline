import {relationIndex} from "./relations";
import {accessDetail} from "./field-access";
import {bucket,FocusIndex,isType,shortName,sourceFile,type Page} from "./focus-index";
import {compare,identity,nodeKind,revision} from "./knowledge-search";
import {label} from "./ranges";
import type {Edge} from "./call-tree";
import type {IndexedNode as Node} from "./vault-index";

type Actions={
  row:(host:HTMLElement,n:Node,caption?:string,viaCall?:boolean)=>HTMLButtonElement;
  open:(n:Node,edge?:Edge,line?:number)=>void;
  enter:(page:Page)=>void;
  group:(host:HTMLElement,title:string,count:number,fill:(body:HTMLElement)=>void,open:boolean)=>void;
  batch:(host:HTMLElement,items:Node[],draw:(n:Node)=>void)=>void;
  repair:(host:HTMLElement)=>void;
  visited:(n:Node)=>boolean;
};
const button=(host:HTMLElement,text:string,click:()=>void,cls="co-k-link")=>{
  const b=host.createEl("button",{type:"button",text,cls});b.onclick=click;return b;
};
const heading=(host:HTMLElement,text:string)=>host.createDiv({cls:"co-k-heading",text});
const line=(e:Edge)=>e.record?.line??e.site.entry.ref.start;
const order=(a:Node,b:Node)=>a.entry.ref.start-b.entry.ref.start||compare(a.entry.title,b.entry.title);

export class FocusPages{
  constructor(private index:FocusIndex,private actions:Actions){}
  private rows(host:HTMLElement,rows:Node[],caption?:(n:Node)=>string){
    this.actions.batch(host,rows,n=>this.actions.row(host,n,caption?.(n)));
  }
  private group(host:HTMLElement,title:string,items:Node[],open=false,caption?:(n:Node)=>string){
    if(items.length)this.actions.group(host,title,items.length,body=>this.rows(body,items,caption),open);
  }
  private typeRow(host:HTMLElement,id:string,collision:boolean,example:Node){
    const name=this.index.names.get(id)!;
    const ref=example.entry.ref;
    const short=name.split("::").at(-1)!;
    const b=button(host,(collision?name+" · "+ref.sha.slice(0,8):short)+"  ›",()=>this.actions.enter({type:id}),"co-k-node co-k-file");
    b.title=name+" · "+ref.path+" · "+ref.sha;
  }
  definitions(host:HTMLElement,nodes:Node[],file=false){
    const groups=new Map<string,Node[]>(),virtual=new Map<string,Node>();
    const visible=new Set(nodes);
    for(const n of nodes){
      const id=this.index.parents.get(n);
      if(id){
        const primary=this.index.types.get(id)?.[0];
        if(!primary||!visible.has(primary))virtual.set(id,n);
        continue;
      }
      const section=this.index.section(n);
      if(section)bucket(groups,section,n);
      else if(file){
        const kind=n.entry.kind;
        const name=kind==="function"?this.index.visibility(n):"其他已记录节点";
        bucket(groups,name,n);
      }
    }
    for(const key of ["类型","公开函数","函数","其他定义","受限函数","内部函数","可见性未知","其他已记录节点"]){
      const list=groups.get(key)??[];
      list.sort(file?order:(a,b)=>compare(shortName(a),shortName(b))||order(a,b));
      if(key==="类型"&&virtual.size){
        const counts=new Map<string,number>();
        const short=(id:string)=>this.index.names.get(id)!.split("::").at(-1)!;
        for(const id of virtual.keys())counts.set(short(id),(counts.get(short(id))??0)+1);
        this.actions.group(host,key,list.length+virtual.size,body=>{
          this.rows(body,list);
          for(const [id,n] of virtual)this.typeRow(body,id,counts.get(short(id))!>1,n);
        },true);
      }else this.group(host,key,list,["类型","公开函数","函数","其他定义"].includes(key));
    }
    if(!host.childElementCount)heading(host,"暂无可展示的定义，请按文件浏览或搜索。");
  }
  files(host:HTMLElement,nodes:Node[]){
    const files=new Map<string,Node>();
    for(const n of nodes)files.set(sourceFile(n),n);
    const paths=new Map<string,Set<string>>();
    for(const n of files.values()){
      const path=n.entry.ref.repo+"/"+n.entry.ref.path;
      const versions=paths.get(path)??new Set();
      versions.add(revision(n));paths.set(path,versions);
    }
    const draw=(parent:HTMLElement,items:Node[],depth:number)=>{
      const folders=new Map<string,Node[]>();
      for(const n of items){
        const parts=[n.entry.ref.repo,...n.entry.ref.path.split("/")];
        if(parts.length===depth+1){
          const count=paths.get(n.entry.ref.repo+"/"+n.entry.ref.path)!.size;
          const name=parts[depth]+(count>1?" · "+n.entry.ref.sha.slice(0,8):"");
          const b=button(parent,name+"  ›",()=>this.actions.enter({file:sourceFile(n)}),"co-k-node co-k-file");
          b.dataset.identity=sourceFile(n);
          b.title=n.entry.ref.path+" · "+n.entry.ref.sha;
        }else bucket(folders,parts[depth],n);
      }
      for(const [part,list] of folders){
        const names=[part],paths=list.map(n=>[n.entry.ref.repo,...n.entry.ref.path.split("/")]);
        let i=depth+1;
        while(paths.every(p=>i<p.length-1&&p[i]===paths[0][i]))names.push(paths[0][i++]);
        this.actions.group(parent,names.join("/"),list.length,body=>draw(body,list,i),folders.size===1||list.length<=8);
      }
    };
    draw(host,[...files.values()].sort((a,b)=>compare(a.entry.ref.path,b.entry.ref.path)),0);
  }
  entries(host:HTMLElement,visible:Set<Node>,stale:number){
    const graph=this.index.graph,sections=graph.sections();
    const mains=graph.functions.filter(n=>visible.has(n)&&!graph.manual.has(n)&&shortName(n)==="main()"&&!this.index.parents.has(n));
    const roots=new Set(mains);
    const get=(title:string)=>sections.get(title)!.filter(n=>visible.has(n)&&!roots.has(n));
    this.group(host,"手动入口",get("手动入口"),true);
    this.group(host,"程序入口",mains,true);
    this.group(host,"推测入口",get("推测入口"),true);
    if(!host.childElementCount)heading(host,"暂无入口，可搜索函数后右键设为阅读入口。");
    const pending=get("待核对或循环"),missing=get("未建立关系");
    const total=pending.length+missing.length+stale;
    if(total)this.actions.group(host,"关系检查",total,body=>{
      this.actions.repair(body);
      this.group(body,"待核对或循环",pending);
      this.group(body,"未建立关系",missing);
    },false);
  }
  detail(host:HTMLElement,page:Page){
    const idx=this.index;
    if("file" in page){
      const nodes=idx.files.get(page.file)!;
      const first=nodes[0].entry.ref;
      heading(host,first.path+" · "+first.sha.slice(0,8));
      this.definitions(host.createDiv(),nodes,true);return;
    }
    if("type" in page){
      const types=idx.types.get(page.type)??[],methods=idx.methods.get(page.type)??[];
      const name=idx.names.get(page.type)!;
      this.title(host,name,types[0],methods[0]);
      const saved=idx.links.get(page.type)??[];
      if(saved.length)this.actions.group(host,"已保存的 Rust 关联",saved.length,body=>{
        for(const {target,kind,manual} of saved){
          const e=target.entry;
          button(body,(manual?"人工确认 · ":"")+kind+" · "+e.title+" · "+e.ref.path+" "+label(e.ref),()=>this.actions.open(target));
        }
      },false);
      const groups=new Map<string,Node[]>();
      const multiple=new Set([...types,...methods].map(sourceFile)).size>1;
      const location=(n:Node)=>(multiple?n.entry.ref.path.split("/").slice(-2).join("/")+" ":"")+label(n.entry.ref);
      for(const n of methods)bucket(groups,idx.methodGroup(n),n);
      const rank=(key:string)=>key==="公开方法"?0:key.startsWith("impl ")?1:key==="受限方法"?2:3;
      for(const [key,list] of [...groups].sort(([a],[b])=>rank(a)-rank(b)||compare(a,b))){
        list.sort((a,b)=>compare(a.entry.ref.path,b.entry.ref.path)||order(a,b));
        this.actions.group(host,key,list.length,body=>this.actions.batch(body,list,n=>{
          const row=this.actions.row(body,n,shortName(n).replace(/^<.+ as .+>::|^(?:\w+::)+/,""));
          if(multiple)row.querySelector(".co-k-body")?.createSpan({cls:"co-k-context",text:location(n)});
        }),true);
      }
      const children=types.flatMap(n=>idx.children.get(n)??[]).filter(n=>!idx.parents.has(n));
      this.group(host,"字段",children.filter(n=>nodeKind(n)==="field"),false,n=>shortName(n).replace(/^.*\./,""));
      const links=relationIndex([...types,...children],idx.graph.catalog);
      const related=new Set<Node>();
      for(const {target,error,record} of links){
        if(!error&&target&&isType(target)&&revision(target)===revision(types[0])&&
          (record.kind==="内嵌"||record.kind==="指针"))related.add(target);
      }
      this.group(host,"关联类型",[...related]);
      this.group(host,"其他成员",children.filter(n=>nodeKind(n)!=="field"));
      if(types.length>1)this.actions.group(host,"其他定义位置",types.length-1,body=>{
        for(const n of types.slice(1)){
          const parts=idx.evidence.get(n)?.symbol.parts;
          const part=parts?.find(p=>p.ref.url===n.entry.ref.url);
          button(body,(part?.label??n.entry.title)+" · "+location(n),()=>this.actions.open(n));
        }
      },false);
      this.notes(host,types);return;
    }
    const fn=idx.byId.get(page.node)!;
    this.title(host,shortName(fn),fn);
    const type=idx.parents.get(fn);
    if(type)button(host,"所属类型 · "+idx.names.get(type),()=>this.actions.enter({type}));
    const graph=idx.graph;
    const incoming=[...new Set(graph.incoming.get(fn)?.map(e=>e.from))];
    this.group(host,"上游调用",incoming);
    const targets=new Map<string,Edge[]>();
    for(const edge of graph.outgoing.get(fn)??[])bucket(targets,identity(edge.to),edge);
    heading(host,targets.size?"直接调用 · "+targets.size:"暂无已确认的直接调用");
    for(const edges of targets.values())this.call(host,edges);
    const children=idx.children.get(fn)??[];
    this.group(host,"待确认调用",children.filter(n=>n.entry.kind==="call"&&(!graph.targets.has(n)||graph.info(n).issues.length>0)));
    this.group(host,"内部逻辑",children.filter(n=>n.entry.kind!=="call"));
    this.notes(host,[fn]);
  }
  private title(host:HTMLElement,name:string,n?:Node,example?:Node){
    const head=host.createDiv("co-k-detail-title");
    head.createSpan({text:name});
    if(n)button(head,"定位定义",()=>this.actions.open(n));
    const ref=(n??example)!.entry.ref;
    heading(host,ref.path+(n?" · L"+ref.start:"")+" · "+ref.sha.slice(0,8));
  }
  private notes(host:HTMLElement,nodes:Node[]){
    const notes=nodes.flatMap(({entry:e})=>[e.note,accessDetail(e.detail),...[...e.lineNotes].map(([l,t])=>"L"+l+"  "+t)]).filter(Boolean);
    if(notes.length)this.actions.group(host,"分析与批注",notes.length,body=>{
      for(const text of notes)body.createDiv({cls:"co-k-note",text});
    },false);
  }
  private call(host:HTMLElement,edges:Edge[]){
    const target=edges[0].to;
    const b=this.actions.row(host,target,undefined,true);
    const row=b.parentElement!;
    const choices=host.createDiv("co-k-sites");
    const cycle=this.actions.visited(target);
    if(cycle)b.setAttribute("aria-description","循环，返回已访问函数");
    const open=(edge:Edge)=>this.actions.open(target,edge);
    const site=(parent:HTMLElement,e:Edge)=>button(parent,"L"+line(e),()=>this.actions.open(e.site,e,line(e)));
    if(edges.length===1){
      b.onclick=()=>open(edges[0]);
      site(row,edges[0]);
      if(edges[0].record)choices.createDiv({cls:"co-k-note",text:edges[0].record.condition});
    }else{
      choices.hidden=true;
      const toggle=button(row,edges.length+" 处",()=>{choices.hidden=!choices.hidden;toggle.setAttribute("aria-expanded",String(!choices.hidden));});
      toggle.setAttribute("aria-expanded","false");
      b.onclick=()=>toggle.click();
      for(const e of edges){
        const option=choices.createDiv("co-k-row");
        site(option,e);
        button(option,e.record?.condition||"从此处进入定义",()=>open(e));
      }
    }
    if(cycle)row.createSpan({cls:"co-k-count",text:"循环"});
  }
}
