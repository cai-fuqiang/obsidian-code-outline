import { App, Modal, Notice } from "obsidian";
import { kinds, type Kind } from "./kinds";
import { label } from "./ranges";
import { type IndexedNode, type IndexSnapshot, searchNodes } from "./vault-index";

export class IndexModal extends Modal {
  private live=false;
  private busy=false;
  constructor(app:App,private title:string,private load:()=>Promise<IndexSnapshot>,private pick:(node:IndexedNode)=>void|Promise<void>,private query="",private definitions=false){super(app);}
  onOpen(){
    this.live=true;
    const root=this.contentEl;root.addClass("co-modal","co-index-modal");
    root.createEl("h2",{text:this.title});
    const input=root.createEl("input",{type:"search",cls:"co-index-search",attr:{placeholder:"搜索标题、源码路径、笔记或注释","aria-label":"搜索源码节点"}});input.value=this.query;
    const filter=this.definitions?undefined:root.createEl("select",{cls:"co-index-filter",attr:{"aria-label":"筛选节点类型"}});
    if(filter){
      filter.createEl("option",{text:"全部节点类型"}).value="";
      filter.createEl("option",{text:"普通节点"}).value="plain";
      for(const [kind,item] of Object.entries(kinds))filter.createEl("option",{text:item.label}).value=kind;
    }
    const status=root.createDiv({cls:"co-parent-help",text:"正在读取笔记索引…"});
    const results=root.createDiv({cls:"co-index-results"});
    let snapshot:IndexSnapshot|undefined;
    let loadGeneration=0;
    let rows:HTMLButtonElement[]=[];
    const choose=async(node:IndexedNode)=>{
      if(!this.live||this.busy)return;
      this.busy=true;
      try {await this.pick(node);if(this.live)this.close();}
      catch(e){if(this.live)new Notice(e instanceof Error?e.message:"无法打开节点");}
      finally{this.busy=false;}
    };
    const render=()=>{
      if(!snapshot||!this.live)return;
      const matches=searchNodes(snapshot.nodes,input.value,this.definitions).filter(n=>!filter?.value || (filter.value==="plain"?!n.entry.kind:n.entry.kind===filter.value as Kind));
      results.empty();rows=[];
      status.textContent=`${matches.length} 个节点${matches.length>100?"（显示前 100 个，请缩小搜索范围）":""}${snapshot.failed.length?` · ${snapshot.failed.length} 篇笔记读取失败，结果可能不完整`:""}`;
      for(const node of matches.slice(0,100)){
        const {entry,path}=node;
        const item=results.createEl("button",{type:"button",cls:"co-index-result"});
        const heading=item.createDiv({cls:"co-index-heading"});
        heading.createSpan({cls:"co-index-title",text:entry.title});
        item.createSpan({cls:"co-index-meta",text:`${entry.kind?kinds[entry.kind].label:"普通节点"} · ${path}`});
        item.createSpan({cls:"co-index-meta",text:`${entry.ref.repo} · ${entry.ref.path} ${label(entry.ref)} · ${entry.ref.sha.slice(0,8)}`});
        if(entry.note)item.createSpan({cls:"co-index-note",text:entry.note});
        item.onclick=()=>void choose(node);rows.push(item);
      }
    };
    input.oninput=render;
    if(filter)filter.onchange=render;
    input.onkeydown=e=>{
      if(e.isComposing)return;
      if(e.key==="Enter"&&rows.length){e.preventDefault();rows[0].click();}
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
