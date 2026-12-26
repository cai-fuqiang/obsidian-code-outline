import {App,Modal,Notice} from "obsidian";
import {Excerpt} from "./excerpt";
import {label} from "./ranges";
import type {ReferenceCatalog} from "./reference-catalog";
import {canvasData} from "./reference-canvas";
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

async function saveExcerptFile(app:App,source:string,format:"canvas"|"summary",content:string){
  const canvas=format==="canvas";
  const name=source.replace(/\.md$/i,"")+(canvas?" - 源码流程图":" - 流程总结");
  const ext=canvas?".canvas":".md";
  let path=name+ext;
  for(let i=2;app.vault.getAbstractFileByPath(path);i++)path=name+" "+i+ext;
  // Creation only. A failed open must never cause a second write.
  const file=await app.vault.create(path,content);
  return async()=>{
    try{await app.workspace.getLeaf("tab").openFile(file,{active:true});}
    catch{new Notice("已保存 "+path+(canvas?"，请启用 Obsidian 白板核心插件后打开。":"，请在文件列表中打开。"),9000);}
  };
}

export class ExcerptModal extends Modal {
  private live=false;
  private busy=false;
  private generation=0;
  constructor(private host:App,private session:Excerpt,private load:()=>Promise<ReferenceCatalog>,private done:()=>void,
    private path:string,private options:{finishReader?:()=>void;fromReferences?:boolean}={}){super(host);}
  onOpen(){
    this.live=true;
    this.contentEl.addClass("co-modal","co-excerpt-modal");
    void this.render();
  }
  onClose(){this.live=false;this.contentEl.empty();this.done();}
  private async render(){
    const root=this.contentEl,session=this.session,token=++this.generation;
    const catalog=await this.load().catch(e=>{if(this.live)new Notice(String(e));});
    if(!this.live||token!==this.generation)return;
    if(!catalog){this.close();return;}
    root.empty();
    const rows=session.review(catalog);
    const picking=!this.options.fromReferences;
    root.createEl("h2",{text:(picking?"预览摘录":"白板流程图")+" · "+rows.length+" 步"});
    root.createDiv({cls:"co-parent-help",text:picking?
      "复制后可粘贴到任意笔记的空行。新建总结笔记会在来源笔记旁保存一份实时引用。":
      "将新建独立白板，可拖动节点和编辑连线。箭头表示已确认的直接调用。"});
    const list=root.createDiv("co-excerpt-list");
    const change=(fn:()=>void)=>{if(!this.busy&&token===this.generation){fn();void this.render();}};
    for(const [i,{node:{entry:e,path},depth,label:relation,context,error}] of rows.entries()){
      const row=list.createDiv("co-excerpt-row");
      row.style.setProperty("--step-depth",String(Math.min(4,depth)));
      const heading=row.createDiv("co-ref-actions");
      heading.createEl("strong",{text:(i+1)+". "+e.title});
      for(const [text,by] of [["上移",-1],["下移",1],["移除",0]] as const){
        const b=heading.createEl("button",{type:"button",text,attr:{"aria-label":text+"第 "+(i+1)+" 步"}});
        b.disabled=i+by<0||i+by>=rows.length;
        b.onclick=()=>change(()=>by?session.move(i,by):session.remove(i));
      }
      if(e.note)row.createDiv({cls:"co-excerpt-note",text:e.note});
      row.createDiv({cls:"co-ref-relation"+(error?" is-error":""),text:relation});
      if(context)row.createDiv({text:context});
      row.createDiv({cls:"co-parent-help",text:[path,e.ref.path,label(e.ref),e.ref.sha.slice(0,8)].join(" · ")});
    }
    const actions=root.createDiv("co-ref-actions");
    const buttons:HTMLButtonElement[]=[];
    const submit=async(format:"copy"|"canvas"|"summary")=>{
      if(!this.live||this.busy||token!==this.generation)return;
      this.busy=true;
      for(const button of buttons)button.disabled=true;
      try{
        const snapshot=await this.load(),current=session.review(snapshot);
        if(!this.live||token!==this.generation)return;
        if(current.length!==rows.length||current.some(r=>r.error)||flowText(current)!==flowText(rows)||
          current.some((r,i)=>r.label!==rows[i].label||r.context!==rows[i].context||r.node.entry.note!==rows[i].node.entry.note)){
          new Notice("节点或调用关系已变化，请核对摘录。");await this.render();return;
        }
        if(format!=="copy"){
          const content=format==="canvas"?JSON.stringify(canvasData(snapshot,current.map(r=>r.node)),null,2):flowText(current)+"\n\n";
          const open=await saveExcerptFile(this.host,this.path,format,content);
          session.markCopied();
          if(this.live){this.close();this.options.finishReader?.();}
          await open();
        }else{
          await navigator.clipboard.writeText(flowText(current));
          if(this.live){session.markCopied();new Notice("已复制摘录，请粘贴到专题笔记空行。");this.close();}
        }
      }catch(e){
        const error={canvas:"未能创建白板",summary:"未能新建总结笔记",copy:"未能复制"};
        if(this.live)new Notice(error[format]+"，已保留选择。"+String(e));
      }finally{
        this.busy=false;
        for(const button of buttons)button.disabled=false;
      }
    };
    const add=(text:string,format:Parameters<typeof submit>[0],primary=false)=>{
      const b=actions.createEl("button",{text,cls:primary?"mod-cta":""});
      b.disabled=!rows.length||rows.some(row=>row.error);
      b.onclick=()=>submit(format);
      buttons.push(b);
    };
    if(!picking)add("生成白板流程图","canvas",true);
    add("复制摘录","copy",picking);
    if(picking){
      add("新建总结笔记","summary");
      add("生成白板流程图","canvas");
    }
    actions.createEl("button",{text:picking?"继续选择":"取消"}).onclick=()=>this.close();
    if(picking)actions.createEl("button",{text:"清空"}).onclick=()=>change(()=>session.clear());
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
    new ExcerptModal(app,new Excerpt(nodes),load,()=>{},path,{fromReferences:true}).open();
  }catch(e){new Notice(e instanceof Error?e.message:String(e));}
}
