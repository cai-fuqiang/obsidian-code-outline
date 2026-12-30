import type {ArchiveSequence} from "./archive-service";
import {IndexModal} from "./index-modal";
import {matchLife,readLife} from "./lifecycle";
import type {IndexedNode} from "./vault-index";
import {CodeOutlineModal} from "./modal-base";
import {App,Notice} from "obsidian";
import type {EditorView} from "@codemirror/view";
import {isolateHistory} from "@codemirror/commands";
import {filePath} from "./definitions";
import type {ExcerptBasket} from "./excerpt-basket";
import {verifyOutlines} from "./reference-boundary";
import {ReferenceCatalog} from "./reference-catalog";
import {parseReferences,stepLine,referenceLink,type ReferenceBlock} from "./reference-format";
import type {VaultIndex} from "./vault-index";

type Step={
  id:string; link:string; source?:IndexedNode;depth:number; raw:string; title:string; note?:string; life?:string;
  added?:{index:number;revision:number;signature:string};
};

// Each row owns its link and quoted lines, stripped of the common list indent.
// Keep the original bytes of quotes and aliases, even for repeated targets.
export class FlowDraft {
  rows:Step[];
  constructor(private text:string,private block:ReferenceBlock,catalog:ReferenceCatalog,path:string){
    if(block.conflict)throw Error(block.conflict);
    if(block.kind!=="flow"||!block.links.length)throw Error("无法定位流程。");
    this.rows=block.links.map(l=>{
      const indent="  ".repeat(l.depth);
      const raw=text.slice(l.from-indent.length-2,l.context?.to??l.lineTo)
        .split("\n").map(line=>line.slice(indent.length)).join("\n");
      const node=catalog.lookup(l.link,path);
      return {raw,source:node,id:l.id!,link:text.slice(l.from,l.to),depth:l.depth,title:node?.entry.title||l.alias.slice(1)||l.link,life:l.context?.life?.raw,note:l.context?.markdown};
    });
  }
  end(i:number){
    let j=i+1;
    while(j<this.rows.length&&this.rows[j].depth>this.rows[i].depth)j++;
    return j;
  }
  sibling(i:number,dir:-1|1){
    const d=this.rows[i].depth;
    let j=dir===1?this.end(i):i-1;
    if(dir===-1)while(j>=0&&this.rows[j].depth>d)j--;
    return this.rows[j]?.depth===d?j:-1;
  }
  move(i:number,dir:-1|1){
    const j=this.sibling(i,dir);
    if(j<0)return i;
    const a=Math.min(i,j),b=Math.max(i,j),end=this.end(b);
    const last=this.rows.splice(b,end-b);
    this.rows.splice(a,0,...last);
    return dir===-1?a:a+last.length;
  }
  remove(i:number,group:boolean){
    const end=this.end(i);
    if(group?end-i===this.rows.length:this.rows.length===1)throw Error("请至少保留一个步骤。");
    if(!group)for(let j=i+1;j<end;j++)this.rows[j].depth--;
    this.rows.splice(i,group?end-i:1);
  }
  indent(i:number,by:1|-1){
    const depth=this.rows[i].depth+by;
    if(!i||depth<0||depth>this.rows[i-1].depth+1)throw Error("首步须为顶层，不能跳级。");
    const end=this.end(i);
    // Outdent a group after its former parent's other children.
    const group=this.rows.splice(i,end-i);
    if(by<0)while(i<this.rows.length&&this.rows[i].depth>depth)i++;
    for(const row of group)row.depth+=by;
    this.rows.splice(i,0,...group);
    return i;
  }
  insert(i:number,where:"before"|"after"|"child",link:string,title:string,source?:IndexedNode){
    const at=where==="before"?i:this.end(i),id="step-"+crypto.randomUUID();
    const depth=this.rows[i].depth+Number(where==="child");
    this.rows.splice(at,0,{id,link,title,source,depth,raw:stepLine(link,id)});
    return at;
  }
  repeat(i:number){
    const r=this.rows[i];
    return this.insert(i,"after",r.link,r.title,r.source);
  }
  replace(i:number,node:IndexedNode,target:string){
    const r=this.rows[i],link=referenceLink(node,target);
    r.raw=stepLine(link,r.id)+r.raw.slice(r.raw.split(/\r?\n/,1)[0].length);
    r.source=node;r.title=node.entry.title;r.link=link;r.added=undefined;
  }
  change(){
    if(this.rows.some((r,i)=>r.depth<0||r.depth>(this.rows[i-1]?.depth??-1)+1))
      throw Error("首步须为顶层，不能跳级。");
    const {text,rows,block}=this,first=block.links[0],last=block.links.at(-1)!;
    const from=first.from-2,to=last.context?.to??last.lineTo!;
    const eol=text.slice(from-2,from)==="\r\n"?"\r\n":"\n";
    const insert=rows.map(r=>r.raw.split("\n").map(s=>"  ".repeat(r.depth)+s).join("\n")).join(eol);
    const next=text.slice(0,from)+insert+text.slice(to);
    const before=parseReferences(text),after=parseReferences(next);
    const updated=after.find(r=>r.from===block.from);
    if(!updated||updated.conflict||updated.id!==block.id||updated.kind!=="flow"||updated.to!==block.to+insert.length-(to-from)||
       updated.context?.markdown!==block.context?.markdown||updated.links.length!==rows.length||
       updated.links.some((l,i)=>l.id!==rows[i].id||l.context?.life?.raw!==rows[i].life||l.depth!==rows[i].depth||l.context?.markdown!==rows[i].note||
         "- "+next.slice(l.from,l.lineTo)!==rows[i].raw.split(/\r?\n/,1)[0])||
       before.length!==after.length||before.some((r,i)=>r.from!==block.from&&
         text.slice(r.from,r.to)!==next.slice(after[i].from,after[i].to)))
      throw Error("步骤或注解结构不完整，未写入。");
    verifyOutlines(text,next,from);
    return {from,to,insert};
  }
}

export class FlowEditModal extends CodeOutlineModal {
  private live=false;
  private busy=false;
  private dirty=false;
  private draft:FlowDraft;
  private originalDoc;
  private path;
  constructor(private host:App,private view:EditorView,block:ReferenceBlock,private catalog:ReferenceCatalog,
    private index:VaultIndex,private basket:ExcerptBasket,private revision:()=>number,private closed:()=>void,private archive?:(sequence:ArchiveSequence)=>void){
    super(host);
    this.shouldRestoreSelection=false;
    this.originalDoc=view.state.doc;this.path=filePath(view);
    this.draft=new FlowDraft(this.originalDoc.toString(),block,catalog,this.path);
  }
  onOpen(){
    this.live=true;
    this.contentEl.addClass("co-modal","co-excerpt-modal","co-flow-editor");
    this.render();
  }
  onClose(){this.live=false;this.closed();this.contentEl.empty();}
  private async apply(anchor?:number){
    if(this.busy||!this.live)return;
    this.busy=true;
    const {view,path,originalDoc:doc,index,basket,draft}=this;
    const version=basket.revision,notes=this.revision();
    try{
      const isInsert=anchor!==undefined;
      const snap=await index.refresh(view);
      if(snap.failed.includes(path))throw Error("窗口内容不一致，已保留草稿。");
      const fresh=new ReferenceCatalog(this.host,snap.nodes,snap.failed,snap.conflicts);
      for(const row of draft.rows)if(row.source){
        const node=fresh.current(row.source);
        const dest=row.link.slice(2,-2).split("|")[0];
        if(node.entry.ref.url!==row.source.entry.ref.url||fresh.lookup(dest,path)!==node)
          throw Error("来源已变化，请重新选择。");
      }
      if(isInsert||draft.rows.some(r=>r.added)){
        if(!this.live)return;
        if(basket.revision!==version||notes!==this.revision())throw Error("摘录篮或笔记已变化，请重新核对。");
        const catalog=new ReferenceCatalog(this.host,snap.nodes,snap.failed);
        const current=basket.review(catalog);
        const make=(i:number)=>{
          const row=current[i],node=row?.node;
          if(!node)throw Error("摘录篮第 "+(i+1)+" 步失效 · "+(row?.error||"选择已变化"));
          const target=index.target(node,path);
          if(!target)throw Error("无法确认引用位置 · "+node.path);
          const id="step-"+crypto.randomUUID(),link=referenceLink(node,target),raw=stepLine(link,id);
          const signature=JSON.stringify([target,row.depth,row.label,row.context,node.entry.title,node.entry.note]);
          return {raw,id,link,source:node,title:node.entry.title,depth:row.depth,added:{index:i,revision:version,signature}};
        };
        for(const {added} of draft.rows)if(added&&(version!==added.revision||make(added.index).added.signature!==added.signature))
          throw Error("摘录篮或来源已变化，请移除新增项后重新插入。");
        if(isInsert){
          if(!current.length)throw Error("请先选择摘录。");
          const at=anchor<0?0:draft.end(anchor),level=anchor<0?0:draft.rows[anchor].depth;
          const steps=current.map((_,i)=>make(i));
          for(const s of steps)s.depth+=level;
          draft.rows.splice(at,0,...steps);this.dirty=true;this.render(at);return;
        }
      }
      if(!this.live)return;
      if(!view.dom.isConnected||view.state.readOnly||filePath(view)!==path||!view.state.doc.eq(doc))
        throw Error("总结笔记已变化或不可编辑，请重新打开。");
      const changes=draft.change();
      if(doc.sliceString(changes.from,changes.to)!==changes.insert)
        view.dispatch({changes,annotations:isolateHistory.of("full")});
      this.close();
    }catch(e){if(this.live)new Notice(e instanceof Error?e.message:String(e));}
    finally{this.busy=false;}
  }
  private render(focus?:number){
    const {contentEl:root,draft,basket}=this,rows=draft.rows;
    const scroll=root.querySelector(".co-excerpt-list")?.scrollTop??0;
    root.empty();
    root.createEl("h2",{text:"编辑步骤 · "+rows.length+" 步"});
    const add=(el:HTMLElement,text:string,fn:()=>void,disabled=false,cls="")=>{
      const b=el.createEl("button",{type:"button",text,cls});
      b.disabled=disabled;b.onclick=()=>{if(this.live&&!this.busy)fn();};
      return b;
    };
    const head=root.createDiv("co-ref-actions");
    if(basket.size)add(head,"在开头插入",()=>void this.apply(-1));
    head.createSpan({cls:"co-parent-help",text:basket.size?"摘录篮 "+basket.size+" 步 · 插入到所选步骤及其子项之后":"摘录篮为空，可先在阅读窗口勾选步骤。"});
    root.createDiv({cls:"co-parent-help",text:"移动时带上注解和全部子项。保存前仅预览，取消可放弃全部调整。"});
    const list=root.createDiv("co-excerpt-list");
    rows.forEach((r,i)=>{
      const row=list.createDiv("co-excerpt-row");
      row.style.setProperty("--step-depth",String(Math.min(6,r.depth)));
      row.tabIndex=-1;
      const tools=row.createDiv("co-ref-actions");
      tools.createEl("strong",{text:(i+1)+". "+(r.added?"新增 · ":"")+r.title});
      for(const dir of [-1,1] as const)add(tools,dir<0?"上移":"下移",()=>{
        this.dirty=true;this.render(draft.move(i,dir));
      },draft.sibling(i,dir)<0);
      const changed=(at:number)=>{this.dirty=true;this.render(at);};
      add(tools,"缩进",()=>changed(draft.indent(i,1)),!i||r.depth>rows[i-1].depth);
      add(tools,"提升",()=>changed(draft.indent(i,-1)),!r.depth);
      add(tools,"重复步骤",()=>changed(draft.repeat(i)));
      const pick=(where:"before"|"after"|"child"|"replace",archive=false)=>{
        const use=(node:IndexedNode)=>{
          if(!this.live||rows[i]!==r)return;
          const target=this.index.target(node,this.path);
          if(node.shared||!target)throw Error("无法确认来源，请选择原分析。");
          if(where==="replace"){draft.replace(i,node,target);changed(i);}
          else changed(draft.insert(i,where,referenceLink(node,target),node.entry.title,node));
        };
        if(archive){
          let anchor=r;
          this.archive?.({
            check:()=>{
              if(!this.live||this.busy||!rows.includes(anchor)||!this.view.dom.isConnected||
                 this.view.state.readOnly||filePath(this.view)!==this.path||!this.view.state.doc.eq(this.originalDoc))
                throw Error("流程已关闭、改变或插入位置失效，请重新打开。");
            },
            insert:node=>{
              const target=this.index.target(node,this.path);
              if(node.shared||!target)throw Error("无法确认来源，请选择原分析。");
              const at=draft.insert(rows.indexOf(anchor),"after",referenceLink(node,target),node.entry.title,node);
              anchor=rows[at];changed(at);
            }
          });
        }else new IndexModal(this.host,"搜索添加源码",()=>this.index.refresh(this.view),use).open();
      };
      for(const [name,where] of [["前插","before"],["后插","after"],["子步骤","child"],["替换目标","replace"]] as const)
        add(tools,name,()=>pick(where));
      if(this.archive)add(tools,"归档源码并后插",()=>pick("after",true));
      if(r.life&&r.source&&readLife(r.life).records.some(l=>!matchLife(l,this.catalog.accesses(r.source!))))
        row.createDiv({text:"字段访问与新来源不符 · 待核对",cls:"is-error"});
      if(basket.size)add(tools,"从篮中插入",()=>void this.apply(i));
      add(tools,"移除",()=>{
        root.querySelector(".co-basket-confirm")?.remove();
        const end=draft.end(i),count=end-i-1;
        const panel=row.createDiv("co-basket-confirm");
        const notes=rows.slice(i,end).filter(s=>s.note!==undefined).length;
        panel.createDiv({text:"第 "+(i+1)+" 步"+(r.note!==undefined?"含本文注解":"无注解")+"，有 "+count+" 个子项。整组共 "+notes+" 条注解，移除的步骤会一并移除其注解。"});
        const actions=panel.createDiv("co-ref-actions");
        const remove=(group:boolean)=>{draft.remove(i,group);this.dirty=true;this.render(Math.min(i,rows.length-1));};
        add(actions,"返回",()=>panel.remove()).focus();
        add(actions,"仅移除本步",()=>remove(false));
        if(count)add(actions,"移除整组",()=>remove(true),count+1===rows.length);
      },rows.length===1);
      if(r.note!==undefined)row.createDiv({cls:"co-excerpt-note",text:r.note});
      for(const b of tools.querySelectorAll("button"))b.setAttribute("aria-label",b.textContent+" · 第 "+(i+1)+" 步");
    });
    list.scrollTop=scroll;
    const actions=root.createDiv("co-form-actions");
    add(actions,"取消",()=>this.close());
    add(actions,"保存步骤",()=>void this.apply(),!this.dirty,"mod-cta");
    if(focus!==undefined)(list.children[focus] as HTMLElement)?.focus();
  }
}
