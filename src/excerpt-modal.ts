import {App,Modal,Notice} from "obsidian";
import type {Excerpt} from "./excerpt";
import {label} from "./ranges";
import type {ReferenceCatalog} from "./reference-catalog";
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
  constructor(app:App,private session:Excerpt,private load:()=>Promise<ReferenceCatalog>,private done:()=>void){super(app);}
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
    root.createEl("h2",{text:"预览摘录 · "+rows.length+" 步"});
    const list=root.createDiv("co-excerpt-list");
    const change=(fn:()=>void)=>{if(!this.busy){fn();void this.render();}};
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
    const copy=actions.createEl("button",{text:"复制摘录",cls:"mod-cta"});
    copy.disabled=!rows.length||rows.some(row=>row.error);
    copy.onclick=async()=>{
      if(this.busy||token!==this.generation)return;
      this.busy=true;copy.disabled=true;
      try{
        const current=session.review(await this.load());
        if(!this.live||token!==this.generation)return;
        if(current.some(r=>r.error)||flowText(current)!==flowText(rows)||current.some((r,i)=>r.label!==rows[i].label||r.context!==rows[i].context)){
          new Notice("节点或调用关系已变化，请核对摘录。");await this.render();return;
        }
        await navigator.clipboard.writeText(flowText(current));
        if(this.live){session.markCopied();new Notice("已复制摘录，请粘贴到专题笔记空行。");this.close();}
      }catch(e){if(this.live)new Notice("未能复制，已保留选择。"+String(e));}
      finally{this.busy=false;copy.disabled=false;}
    };
    actions.createEl("button",{text:"继续选择"}).onclick=()=>this.close();
    actions.createEl("button",{text:"清空"}).onclick=()=>change(()=>session.clear());
  }
}
