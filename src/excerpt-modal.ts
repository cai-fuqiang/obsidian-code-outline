import {App,Modal,Notice} from "obsidian";
import {Excerpt} from "./excerpt";
import {label} from "./ranges";
import type {ReferenceCatalog} from "./reference-catalog";
import {saveCanvas} from "./reference-canvas";
import {flowText} from "./reference-format";

export class DiscardExcerpt extends Modal {
  constructor(app:App,private discard:()=>void,private done:()=>void){super(app);}
  onOpen(){
    const root=this.contentEl;root.addClass("co-modal");
    root.createEl("h2",{text:"摘录尚未复制"});
    root.createDiv({text:"退出阅读会清空本次选择。"});
    const actions=root.createDiv("co-ref-actions");
    actions.createEl("button",{text:"继续选择",cls:"mod-cta"}).onclick=()=>this.close();
    actions.createEl("button",{text:"放弃并退出"}).onclick=()=>{this.close();this.discard();};
  }
  onClose(){this.contentEl.empty();this.done();}
}

export class ExcerptModal extends Modal {
  private live=false;
  private busy=false;
  private generation=0;
  constructor(private host:App,private session:Excerpt,private load:()=>Promise<ReferenceCatalog>,private done:()=>void,
    private path:string,private finishReader?:()=>void){super(host);}
  onOpen(){
    this.live=true;
    this.contentEl.addClass("co-modal","co-excerpt-modal");
    void this.render();
  }
  onClose(){this.live=false;this.contentEl.empty();this.done();}
  private async render(){
    const root=this.contentEl,session=this.session,token=++this.generation;
    const catalog=await this.load().catch(e=>{if(this.live)new Notice(String(e));});
    if(!this.live||!catalog||token!==this.generation)return;
    root.empty();
    const rows=session.review(catalog);
    root.createEl("h2",{text:(this.finishReader?"预览摘录":"白板流程图")+" · "+rows.length+" 步"});
    root.createDiv({cls:"co-parent-help",text:"将新建独立白板，可拖动节点和编辑连线。箭头表示已确认的直接调用。"});
    const list=root.createDiv("co-excerpt-list");
    const change=(fn:()=>void)=>{if(!this.busy&&token===this.generation){fn();void this.render();}};
    for(const [i,{node:{entry:e,path},label:relation,context,error}] of rows.entries()){
      const row=list.createDiv("co-excerpt-row");
      const heading=row.createDiv("co-ref-actions");
      heading.createEl("strong",{text:(i+1)+". "+e.title});
      for(const [text,by] of [["上移",-1],["下移",1],["移除",0]] as const){
        const b=heading.createEl("button",{type:"button",text,attr:{"aria-label":text+"第 "+(i+1)+" 步"}});
        b.disabled=i+by<0||i+by>=rows.length;
        b.onclick=()=>change(()=>by?session.move(i,by):session.remove(i));
      }
      row.createDiv({cls:"co-ref-relation"+(error?" is-error":""),text:relation});
      if(context)row.createDiv({text:context});
      row.createDiv({cls:"co-parent-help",text:[path,e.ref.path,label(e.ref),e.ref.sha.slice(0,8)].join(" · ")});
    }
    const actions=root.createDiv("co-ref-actions");
    const board=actions.createEl("button",{text:"生成白板流程图",cls:"mod-cta"});
    const copy=actions.createEl("button",{text:"复制摘录"});
    board.disabled=copy.disabled=!rows.length||rows.some(row=>row.error);
    const submit=async(canvas:boolean)=>{
      if(this.busy||token!==this.generation)return;
      this.busy=true;board.disabled=copy.disabled=true;
      try{
        const snapshot=await this.load(),current=session.review(snapshot);
        if(!this.live||token!==this.generation)return;
        if(current.some(r=>r.error)||flowText(current)!==flowText(rows)||current.some((r,i)=>r.label!==rows[i].label||r.context!==rows[i].context)){
          new Notice("节点或调用关系已变化，请核对摘录。");await this.render();return;
        }
        if(canvas){
          const open=await saveCanvas(this.host,this.path,snapshot,current.map(r=>r.node));
          session.markCopied();
          if(this.live){this.close();this.finishReader?.();}
          await open();
        }else{
          await navigator.clipboard.writeText(flowText(current));
          if(this.live){session.markCopied();new Notice("已复制摘录，请粘贴到专题笔记空行。");this.close();}
        }
      }catch(e){if(this.live)new Notice((canvas?"未能创建白板":"未能复制")+"，已保留选择。"+String(e));}
      finally{this.busy=false;board.disabled=copy.disabled=false;}
    };
    board.onclick=()=>submit(true);
    copy.onclick=()=>submit(false);
    actions.createEl("button",{text:this.finishReader?"继续选择":"取消"}).onclick=()=>this.close();
    if(this.finishReader)actions.createEl("button",{text:"清空"}).onclick=()=>change(()=>session.clear());
  }
}

export async function previewReferences(app:App,path:string,links:string[],load:()=>Promise<ReferenceCatalog>){
  try{
    if(!links.length)throw Error("请选中源码节点引用，或在函数阅读窗口点「摘录 / 白板流程图」。");
    const catalog=await load();
    const nodes=links.map(link=>{
      const node=catalog.lookup(link,path);
      if(!node)throw Error("请先修复失效或有歧义的引用 · "+link);
      return node;
    });
    new ExcerptModal(app,new Excerpt(nodes),load,()=>{},path).open();
  }catch(e){new Notice(e instanceof Error?e.message:String(e));}
}
