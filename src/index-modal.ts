import {rustCaption} from "./rust-titles";
import {CodeOutlineModal} from "./modal-base";
import { analysisStatuses, matchesWork, styleStatus, type WorkFilter } from "./analysis-state";
import { App, Notice } from "obsidian";
import {declaration} from "./declarations";
import { kinds } from "./kinds";
import { label } from "./ranges";
import { type IndexedNode, type IndexSnapshot, searchNodes } from "./vault-index";

export class IndexModal extends CodeOutlineModal {
  private live=false;
  private busy=false;
  constructor(app:App,private title:string,private load:()=>Promise<IndexSnapshot>,private pick:(node:IndexedNode,active:()=>boolean)=>void|Promise<void>,private query="",private definitions=false,private workFilter?:WorkFilter,private markStatus?:(node:IndexedNode,refresh:()=>void)=>void|Promise<void>,private context?:(node:IndexedNode)=>string|undefined,
    private extras?:{header?:(root:HTMLElement,refresh:()=>void)=>void;
      repair?:(node:IndexedNode,refresh:()=>void)=>Promise<void>}){super(app);}
  onOpen(){
    this.live=true;
    const root=this.contentEl;root.addClass("co-modal","co-index-modal");
    root.createEl("h2",{text:this.title});
    this.extras?.header?.(root,()=>reload());
    const input=root.createEl("input",{type:"search",cls:"co-index-search",attr:{placeholder:"搜索标题、源码路径、笔记或注释","aria-label":"搜索源码节点"}});input.value=this.query;
    const filter=this.definitions?undefined:root.createEl("select",{cls:"co-index-filter",attr:{"aria-label":"筛选节点类型"}});
    if(filter){
      filter.createEl("option",{text:"全部节点类型"}).value="";
      filter.createEl("option",{text:"普通节点"}).value="plain";
      filter.createEl("option",{text:"字段"}).value="field";
      for(const [kind,item] of Object.entries(kinds))filter.createEl("option",{text:item.label}).value=kind;
    }
    const work=this.workFilter===undefined?undefined:root.createEl("select",{cls:"co-index-work-filter",attr:{"aria-label":"筛选分析状态"}});
    if(work){
      for(const [value,text] of [["all","全部状态"],["pending","待处理（含未关联调用点）"],["unset","未标记"],["unlinked","未关联调用点"],["broken","失效调用"],...Object.entries(analysisStatuses).map(([id,item])=>[id,item.label])])work.createEl("option",{text}).value=value;
      work.value=this.workFilter!;
    }
    const status=root.createDiv({cls:"co-parent-help",text:"正在读取笔记索引…"});
    const results=root.createDiv({cls:"co-index-results"});
    let snapshot:IndexSnapshot|undefined;
    let loadGeneration=0,edits=0;
    let rows:HTMLButtonElement[]=[];
    const choose=async(node:IndexedNode)=>{
      if(!this.live||this.busy)return;
      this.busy=true;
      const generation=loadGeneration,revision=edits;
      const active=()=>this.live&&generation===loadGeneration&&revision===edits;
      try {await this.pick(node,active);if(active())this.close();}
      catch(e){if(active())new Notice(e instanceof Error?e.message:"无法打开节点");}
      finally{this.busy=false;}
    };
    const render=()=>{
      if(!snapshot||!this.live)return;
      const base=searchNodes(snapshot.nodes,input.value,this.definitions).filter(n=>{
        if(!filter?.value)return true;
        const decl=declaration(n.entry);
        return filter.value===(decl?(decl.field?"field":"struct"):n.entry.kind||"plain");
      });
      const matches=work?base.filter(n=>matchesWork(n.entry,work.value as WorkFilter,n.linkError)):base;
      if(work)for(const option of Array.from(work.options)){
        const key=option.value as WorkFilter;
        const labels={all:"全部状态",pending:"待处理（含未关联调用点）",unset:"未标记",unlinked:"未关联调用点",broken:"失效调用"};
        const label=key in labels?labels[key as keyof typeof labels]:analysisStatuses[key as keyof typeof analysisStatuses].label;
        option.textContent=label+" · "+base.filter(n=>matchesWork(n.entry,key,n.linkError)).length;
      }
      results.empty();rows=[];
      status.textContent=`${matches.length} 个节点${matches.length>100?"（显示前 100 个，请缩小搜索范围）":""}${snapshot.failed.length?` · ${snapshot.failed.length} 篇笔记读取失败，结果可能不完整`:""}`;
      for(const node of matches.slice(0,100)){
        const {entry,path}=node;
        const row=this.markStatus?results.createDiv({cls:"co-index-result-row"}):results;
        const item=row.createEl("button",{type:"button",cls:"co-index-result"});
        const heading=item.createDiv({cls:"co-index-heading"});
        const caption=rustCaption(entry);
        heading.createSpan({cls:"co-index-title",text:caption?.name??entry.title,attr:{title:entry.title}});
        if(this.definitions)item.createSpan({cls:"co-index-meta",text:[entry.rustMethod,entry.id].filter(Boolean).join(" · ")});
        if(node.shared)heading.createSpan({cls:"co-index-meta",text:"共享分析"});
        if(entry.status)styleStatus(heading.createSpan(),entry.status);
        if(node.linkError)heading.createSpan({cls:"co-index-unlinked",text:node.linkError});
        if(entry.implementations)heading.createSpan({cls:"co-index-meta",text:"条件实现 · "+entry.implementations});
        else if(entry.kind==="call"&&!entry.target)heading.createSpan({cls:"co-index-unlinked",text:"未关联"});
        const decl=declaration(entry);
        const type=decl?"struct "+decl.qualified:entry.kind?kinds[entry.kind].label:"普通节点";
        item.createSpan({cls:"co-index-meta",text:[caption?.module,type,this.context?.(node),path].filter(Boolean).join(" · ")});
        item.createSpan({cls:"co-index-meta",text:`${entry.ref.repo} · ${entry.ref.path} ${label(entry.ref)} · ${entry.ref.sha.slice(0,8)}`});
        if(entry.note)item.createSpan({cls:"co-index-note",text:entry.note});
        item.onclick=()=>void choose(node);rows.push(item);
        if(this.markStatus&&!node.shared){
          if(node.linkError&&node.linkError!=="读取失败"&&this.extras?.repair){
            const fix=row.createEl("button",{type:"button",cls:"co-index-mark",text:"修复"});
            fix.onclick=async()=>{
              if(this.busy||!this.live)return;
              this.busy=true;
              try{await this.extras?.repair?.(node,reload);}
              catch(e){if(this.live)new Notice(String(e));}
              finally{this.busy=false;}
            };
          }
          const mark=row.createEl("button",{type:"button",cls:"co-index-mark",text:"状态",attr:{title:"修改分析状态 · "+entry.title}});
          mark.onclick=async()=>{
            if(!this.live||this.busy)return;this.busy=true;
            try{await this.markStatus?.(node,reload);}catch(e){if(this.live)new Notice(e instanceof Error?e.message:String(e));}
            finally{this.busy=false;}
          };
        }
      }
    };
    input.oninput=()=>{edits++;render();};
    if(filter)filter.onchange=render;
    if(work)work.onchange=render;
    input.onkeydown=e=>{
      if(e.isComposing)return;
      if(e.key==="Enter"&&rows.length){e.preventDefault();if(this.definitions&&rows.length>1)rows[0].focus();else rows[0].click();}
      if(e.key==="ArrowDown"&&rows.length){e.preventDefault();rows[0].focus();}
    };
    results.onkeydown=e=>{
      const i=rows.indexOf(e.target as HTMLButtonElement);
      if(i<0)return;
      if(e.key==="ArrowDown"||e.key==="ArrowUp"){
        e.preventDefault();const next=i+(e.key==="ArrowDown"?1:-1);if(next<0)input.focus();else rows[Math.min(rows.length-1,next)]?.focus();
      }
    };
    const reload=()=>{
      if(!this.live)return;
      const generation=++loadGeneration;
      status.textContent="正在读取笔记索引…";
      void this.load().then(value=>{if(this.live&&generation===loadGeneration){snapshot=value;render();}},err=>{if(this.live&&generation===loadGeneration)status.textContent=err instanceof Error?err.message:"索引读取失败";});
    };
    reload();
    input.focus();
  }
  onClose(){this.live=false;this.contentEl.empty();}
}
