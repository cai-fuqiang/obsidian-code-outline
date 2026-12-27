import {App,Modal,Notice} from "obsidian";
import {StructureGraph,structural} from "./structure-graph";
import {declaration} from "./declarations";
import {ProofModal} from "./proof";
import {fileRange,label} from "./ranges";
import {sameRevision} from "./field-access";
import {relations} from "./relations";
import type {SourceStore} from "./source";
import type {IndexedNode} from "./vault-index";
import type {ReferenceCatalog} from "./reference-catalog";

type Point={x:number;y:number};
const name=(n:IndexedNode)=>declaration(n.entry)!.qualified;
export class StructureGraphView extends Modal{
  private observer?:ResizeObserver;
  constructor(app:App,private model:StructureGraph,private start:IndexedNode,private store:SourceStore,
    private check:()=>Promise<ReferenceCatalog>,private warning:string,private reload:()=>Promise<void>){super(app);}
  onClose(){this.observer?.disconnect();this.contentEl.empty();}
  onOpen(){
    const root=this.contentEl,g=this.model;
    root.addClass("co-modal","co-reading-map","co-structure");
    root.createEl("h2",{text:"结构关系 · "+name(this.start)});
    if(this.warning)root.createDiv({text:this.warning});
    if(g.problems.length){
      const issues=root.createEl("details");
      issues.createEl("summary",{text:g.problems.length+" 条无效关系，返回来源的「源码关系」修复"});
      for(const text of g.problems)issues.createDiv({text});
    }
    const bar=root.createDiv("co-flex");
    bar.createEl("button",{text:"重新检查"}).onclick=()=>void this.reload().then(()=>this.close(),e=>new Notice(String(e)));
    const filter=(title:string,options:string[])=>{
      const select=bar.createEl("select",{attr:{"aria-label":title}});
      for(const text of options)select.createEl("option",{text}).value=text;
      select.onchange=()=>draw();return select;
    };
    const dir=filter("方向",["双向","指出","指入"]),kind=filter("关系类型",["全部关系",...structural]);
    const expanded=new Set([this.start]),excluded=new Set<IndexedNode>(),positions=new Map<IndexedNode,Point>();
    let list=root.clientWidth>0&&root.clientWidth<500,scale=1,x=0,y=0;
    const toggle=bar.createEl("button"),stage=root.createDiv("co-stage"),world=stage.createDiv("co-world");
    const controls:HTMLButtonElement[]=[];
    const action=(text:string,fn:()=>void)=>{
      const b=bar.createEl("button",{text});b.onclick=fn;controls.push(b);
    };
    const transform=()=>world.style.transform=list?"":'translate('+x+'px,'+y+'px) scale('+scale+')';
    const zoom=(k:number)=>{
      const next=Math.min(3,Math.max(.1,scale*k));
      x=(x-stage.clientWidth/2)*next/scale+stage.clientWidth/2;
      y=(y-stage.clientHeight/2)*next/scale+stage.clientHeight/2;
      scale=next;transform();
    };
    toggle.onclick=()=>{list=!list;draw();};
    action("−",()=>zoom(.8));action("+",()=>zoom(1.25));
    const cards=new Map<IndexedNode,HTMLElement>();
    const fit=()=>{
      if(list||!stage.clientWidth)return;
      const all=[...cards.values()],left=Math.min(...all.map(c=>c.offsetLeft)),top=Math.min(...all.map(c=>c.offsetTop));
      const w=Math.max(...all.map(c=>c.offsetLeft+c.offsetWidth))-left+72,h=Math.max(...all.map(c=>c.offsetTop+c.offsetHeight))-top+32;
      scale=Math.min(1,stage.clientWidth/w,stage.clientHeight/h);
      x=(stage.clientWidth-scale*w)/2+scale*(16-left);y=(stage.clientHeight-scale*h)/2+scale*(16-top);transform();
    };
    action("适应窗口",fit);
    action("复位",()=>{positions.clear();scale=1;x=y=0;draw();fit();});
    const links=root.createDiv("co-graph-links");
    const guard=(fn:(c:ReferenceCatalog)=>void)=>void this.check().then(c=>{if(root.isConnected)fn(c);}).catch(e=>new Notice(String(e)));
    let lines=()=>{};
    const draw=()=>{
      this.observer?.disconnect();cards.clear();world.empty();links.empty();
      toggle.textContent=list?"切换图形":"分层列表";
      stage.classList.toggle("is-list",list);controls.forEach(b=>b.hidden=list);
      const {cards:visible,edges}=g.visible(this.start,expanded,["both","out","in"][dir.selectedIndex],kind.selectedIndex?kind.value:"",excluded);
      const svg=root.ownerDocument.createElementNS("http://www.w3.org/2000/svg","svg");
      if(!list)world.append(svg);
      const levels=new Map<number,number>();
      for(const [n,depth] of visible){
        const card=world.createDiv("co-type-card");cards.set(n,card);card.tabIndex=0;
        const title=card.createDiv("co-graph-grip");
        title.textContent=(declaration(n.entry)?.field?"独立字段 ":"struct ")+name(n)+" · "+n.entry.ref.sha.slice(0,8);
        title.title=n.path+" · "+n.entry.ref.url;
        const buttons=card.createDiv("co-flex");
        const expand=(el:HTMLElement,m:IndexedNode)=>{
          const whole=expanded.has(n),open=expanded.has(m)||whole&&!excluded.has(m);
          const text=open?"收起":"展开";
          const b=el.createEl("button",{text,attr:{"aria-label":text+" "+name(m),"aria-expanded":String(open)}});
          b.onclick=()=>{
            if(m===n){
              for(const field of g.fields.get(n)??[]){expanded.delete(field);excluded.delete(field);}
              if(whole)expanded.delete(n);else expanded.add(n);
            }else if(whole){
              if(open)excluded.add(m);else excluded.delete(m);
            }else if(open)expanded.delete(m);else expanded.add(m);
            draw();
            cards.get(n)?.querySelectorAll("button")[index]?.focus({preventScroll:true});
          };
          const index=[...card.querySelectorAll("button")].indexOf(b);
        };
        expand(buttons,n);
        const declarationLink=(container:HTMLElement,m:IndexedNode,text:string)=>{
          const target=container.createEl("button",{text});
          if(m===this.start)target.addClass("mod-cta");
          target.onclick=()=>guard(c=>{
            const fresh=c.current(m);
            if(declaration(fresh.entry)?.qualified!==name(m))throw Error("声明已改绑，请重新选择。");
            new ProofModal(this.app,this.store,m.entry.ref,name(m)+" · "+label(m.entry.ref),fresh.entry.note).open();
          });
        };
        declarationLink(buttons,n,"声明 "+label(n.entry.ref));
        for(const field of g.fields.get(n)??[]){
          const row=card.createDiv("co-flex co-graph-field");
          expand(row,field);declarationLink(row,field,"成员 · "+name(field));
        }
        if(list){card.style.marginLeft=Math.min(6,depth)*.75+"em";continue;}
        const at=positions.get(n)??{x:16+depth*264,y:levels.get(depth)??16};
        positions.set(n,at);levels.set(depth,at.y+card.offsetHeight+30);
        const place=()=>{card.style.left=at.x+"px";card.style.top=at.y+"px";};
        place();title.onpointerdown=e=>drag(e,(dx,dy)=>{at.x+=dx/scale;at.y+=dy/scale;place();lines();});
      }
      lines=()=>{
        if(list)return;
        svg.replaceChildren();
        for(const {from,to} of edges){
          const a=cards.get(from)!,b=cards.get(to)!;
          const sign=a.offsetLeft<=b.offsetLeft?1:-1;
          const ax=a.offsetLeft+(sign>0?a.offsetWidth:0),ay=a.offsetTop+a.offsetHeight/2;
          const bx=b.offsetLeft+(sign>0?0:b.offsetWidth),by=b.offsetTop+b.offsetHeight/2;
          const path=root.ownerDocument.createElementNS(svg.namespaceURI,"path");
          path.setAttribute("d",a===b?
            'M'+ax+' '+(ay-22)+' c54 -24 54 42 0 22 l9 -7 m-9 7 l10 2':
            'M'+ax+' '+ay+' C'+(ax+40*sign)+' '+ay+' '+(bx-40*sign)+' '+by+' '+bx+' '+by+' l'+(-8*sign)+' -5 m'+(8*sign)+' 5 l'+(-8*sign)+' 5');
          svg.append(path);
        }
      };
      links.createEl("h3",{text:"关系与依据 · "+edges.length});
      for(const {source,target,record:r,from,to} of edges){
        const item=links.createDiv("co-flex");
        const revision=sameRevision(source.entry.ref,target.entry.ref)?"":" · 跨版本 "+source.entry.ref.sha.slice(0,8)+" / "+target.entry.ref.sha.slice(0,8);
        const title=name(source)+" —"+r.kind+"→ "+name(target)+(from===to?" ↻":"")+revision;
        item.createDiv({text:title+" · "+r.condition});
        const show=(proof:boolean)=>guard(c=>{
          const a=c.current(source),b=c.current(target);
          if(declaration(a.entry)?.qualified!==name(source)||declaration(b.entry)?.qualified!==name(target))
            throw Error("声明已改绑，请重新检查。");
          const count=relations(a.entry.detail).filter(row=>row.raw===r.raw).length;
          if(count>1)throw Error("关系记录重复，请在来源中修复。");
          if(!count||c.lookup(r.link,a.path)!==b)throw Error("关系或证据已变化，请重新检查。");
          new ProofModal(this.app,this.store,proof?r.evidence!:fileRange(source.entry.ref,r.line,r.line),title,r.condition).open();
        });
        item.createEl("button",{text:"来源 L"+r.line}).onclick=()=>show(false);
        if(r.evidence)item.createEl("button",{text:"依据 "+label(r.evidence)}).onclick=()=>show(true);
      }
      transform();lines();
      if(typeof ResizeObserver!=="undefined"){
        this.observer=new ResizeObserver(()=>lines());
        this.observer.observe(stage);for(const card of cards.values())this.observer.observe(card);
      }
    };
    const drag=(e:PointerEvent,move:(dx:number,dy:number)=>void)=>{
      if(list||e.button!==0)return;
      e.stopPropagation();e.preventDefault();
      const el=e.currentTarget as HTMLElement;el.setPointerCapture(e.pointerId);
      let a=e.clientX,b=e.clientY;
      el.onpointermove=m=>{move(m.clientX-a,m.clientY-b);a=m.clientX;b=m.clientY;};
      el.onlostpointercapture=()=>{el.onpointermove=null;};
    };
    stage.onpointerdown=e=>{if(!(e.target as Element).closest(".co-type-card"))drag(e,(dx,dy)=>{x+=dx;y+=dy;transform();});};
    draw();fit();
  }
}
