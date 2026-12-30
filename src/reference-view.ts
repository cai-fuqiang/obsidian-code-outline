import type {ArchiveSequence} from "./archive-service";
import {canvasNote} from "./reference-canvas";
import {LifeView} from "./lifecycle-view";
import {copyFlow} from "./reference-format";
import {FlowEditModal} from "./flow-edit";
import {insertFlowCitation} from "./flow-citation-modal";
import {citationParts,citationPath,citationSteps,selectFlow,type CitationPart} from "./flow-citation";
import {openLocation} from "./flow-navigation";
import type {ExcerptBasket} from "./excerpt-basket";
import {App,editorInfoField,editorLivePreviewField,MarkdownRenderChild,Notice,type MarkdownPostProcessorContext} from "obsidian";
import {StateField,type EditorState} from "@codemirror/state";
import {Decoration,WidgetType,type DecorationSet,EditorView} from "@codemirror/view";
import {editorForFile,filePath} from "./definitions";
import {FlowContextModal} from "./flow-context";
import {noteRenderer} from "./outline";
import {previewReferences} from "./excerpt-modal";
import {relation,stepContext} from "./excerpt";
import {proseEditor} from "./field-access";
import {repairLink} from "./note-links";
import {renderPreview} from "./preview";
import {wikiLinks} from "./transfer";
import {editorRange,label} from "./ranges";
import {ReferenceCatalog} from "./reference-catalog";
import {parseReferences,type ReferenceBlock,type ReferenceLink} from "./reference-format";
import type {SourceStore} from "./source";
import type {IndexedNode,IndexSnapshot,VaultIndex} from "./vault-index";

type Mount={el:HTMLElement;path:string;block:ReferenceBlock;raw:string;view?:EditorView;
  signature?:string; disposers:Set<()=>void>};
function button(el:HTMLElement,text:string,action:()=>void,cls=""){
  const b=el.createEl("button",{cls,type:"button",text});
  b.onclick=event=>{event.stopPropagation();action();};
  return b;
}
function cleanup(m:Mount){
  for(const dispose of m.disposers)dispose();
  m.disposers.clear();
}
class ReferenceWidget extends WidgetType {
  constructor(private service:ReferenceView,private path:string,private block:ReferenceBlock,private raw:string){super();}
  eq(other:ReferenceWidget){return this.block.conflict===other.block.conflict&&this.block.title===other.block.title&&this.path===other.path&&this.raw===other.raw&&this.block.from===other.block.from;}
  toDOM(view:EditorView){
    const el=createEl(this.block.kind==="inline"?"span":"div");
    this.service.mount({el,view,path:this.path,block:this.block,raw:this.raw,disposers:new Set()});
    return el;
  }
  destroy(el:HTMLElement){this.service.remove(el);}
}

export class ReferenceView {
  private mounts=new Map<HTMLElement,Mount>();
  private timer?:number;
  private generation=0;
  private sections=new WeakMap<MarkdownPostProcessorContext,{source:string;text:string;blocks:ReferenceBlock[];lines:number[]}>();
  private pendingMount=false;
  private editor?:FlowEditModal;
  constructor(private app:App,private index:VaultIndex,private store:SourceStore,
    private basket:()=>ExcerptBasket,private revision:()=>number,
    private open:(node:IndexedNode,source?:EditorView)=>Promise<void>,private share?:(path:string,b:ReferenceBlock,v?:EditorView)=>void,private archive?:(sequence:ArchiveSequence)=>void){}
  extension(){
    const cache=new WeakMap<EditorState["doc"],ReferenceBlock[]>();
    const render=(state:EditorState)=>{
      const path=state.field(editorInfoField,false)?.file?.path;
      if(!path||!state.field(editorLivePreviewField,false))return Decoration.none;
      let blocks=cache.get(state.doc);
      if(!blocks){blocks=parseReferences(state.doc.toString());cache.set(state.doc,blocks);}
      return Decoration.set(blocks.flatMap(block=>{
        const {from,to}=block;
        if(state.selection.ranges.some(r=>r.to>from&&r.from<to))return [];
        const widget=new ReferenceWidget(this,path,block,state.sliceDoc(from,to));
        return [Decoration.replace({block:block.kind!=="inline",widget}).range(from,to)];
      }));
    };
    return StateField.define<DecorationSet>({
      create:render,
      update:(value,tr)=>tr.docChanged||tr.selection||
        tr.state.field(editorInfoField,false)?.file?.path!==tr.startState.field(editorInfoField,false)?.file?.path||
        tr.state.field(editorLivePreviewField,false)!==tr.startState.field(editorLivePreviewField,false)?render(tr.state):value,
      provide:f=>EditorView.decorations.from(f)
    });
  }
  // Obsidian may split the two HTML comments from the paragraph. Match the link
  // section against the complete source, and never replace unrelated siblings.
  reading(el:HTMLElement,ctx:MarkdownPostProcessorContext){
    if(!el.querySelector("a.internal-link[data-href]"))return;
    const section=ctx.getSectionInfo(el);
    if(!section||!section.text.includes("<!-- co-ref "))return;
    let cached=this.sections.get(ctx);
    if(!cached||cached.source!==section.text){
      const text=section.text.replace(/\r\n/g,"\n");
      const lines=[0];
      for(const m of text.matchAll(/\n/g))lines.push(m.index+1);
      cached={source:section.text,text,blocks:parseReferences(text),lines};
      this.sections.set(ctx,cached);
    }
    const {text,lines}=cached;
    const start=lines[section.lineStart]??0,end=lines[section.lineEnd+1]??text.length;
    const inline=cached.blocks.filter(r=>r.kind==="inline"&&r.from>=start&&r.to<=end);
    if(inline.length){
      // Pair occurrences in source order so an ordinary link to the same ID stays native.
      const anchors=Array.from(el.querySelectorAll<HTMLElement>("a.internal-link[data-href]"))
        .filter(a=>!a.closest("code,pre,.internal-embed,.co-reference"));
      const links=wikiLinks(text.slice(start,end)).filter(l=>text[start+l.from-1]!=="!");
      const byOffset=new Map(inline.map(r=>[r.from,r]));
      const counts=new Map<string,number>();
      for(const link of links)counts.set(link.link,(counts.get(link.link)||0)+1);
      const seen=new Map<string,number>();
      for(const link of links){
        const i=seen.get(link.link)||0;
        seen.set(link.link,i+1);
        const ref=byOffset.get(start+link.from);
        if(!ref)continue;
        const matches=anchors.filter(a=>a.getAttribute("data-href")===link.link);
        if(matches.length!==counts.get(link.link))continue;
        const root=createSpan();
        matches[i].replaceWith(root);
        this.attach(root,ctx,ref,text);
      }
    }
    const blocks=cached.blocks.filter(r=>r.kind!=="inline"&&r.lineStart+1>=section.lineStart&&r.lineEnd-1<=section.lineEnd);
    if(!blocks.length)return;
    const candidates=el.matches("p,ul")?[el]:Array.from(el.querySelectorAll<HTMLElement>("p,ul"));
    // Two equal links can appear as ordinary prose and as a card. Only pair
    // repeated paragraphs when every candidate has an explicit source block.
    const groups=new Map<string,ReferenceBlock[]>();
    for(const block of blocks){
      const key=JSON.stringify([block.kind,!!block.context,block.links.map(l=>[l.link,!!l.context])]);
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key)!.push(block);
    }
    for(const group of groups.values()){
      const [block]=group;
      const matches=candidates.filter(p=>{
        if(!el.contains(p)||p.closest("pre,blockquote,.co-reference,li")||p.tagName!==(block.kind==="flow"?"UL":"P"))return false;
        const copy=p.cloneNode(true) as HTMLElement;
        if(block.kind==="flow"){
          // Quoted prose can contain its own lists, code and internal links.
          // Check its position before considering the remaining list a flow.
          const expected=block.links.map(l=>!!l.context);
          if(block.context)expected.unshift(true);
          const quotes=Array.from(copy.querySelectorAll("blockquote,.callout"))
            .filter(q=>!q.parentElement?.closest("blockquote,.callout"));
          const owners=new Set(quotes.map(q=>q.closest("li")));
          for(const q of quotes)q.remove();
          const items=Array.from(copy.querySelectorAll("li"));
          if(items.length!==expected.length||quotes.length!==expected.filter(Boolean).length||
            items.some((li,i)=>expected[i]!==owners.has(li)))return false;
        }
        const links=copy.querySelectorAll("a.internal-link[data-href]");
        if(links.length!==block.links.length||!Array.from(links).every((a,i)=>a.getAttribute("data-href")===block.links[i].link))return false;
        copy.querySelectorAll("a.internal-link,.list-bullet,.list-collapse-indicator").forEach(a=>a.remove());
        return !copy.textContent?.trim()&&!copy.querySelector("img,code,button,.internal-embed");
      });
      if(matches.length!==group.length)continue;
      for(const [i,paragraph] of matches.entries()){
        const ref=group[i],root=createDiv();
        if(paragraph===el)el.replaceChildren(root);else paragraph.replaceWith(root);
        this.attach(root,ctx,ref,text);
      }
    }
  }
  private attach(el:HTMLElement,ctx:MarkdownPostProcessorContext,block:ReferenceBlock,text:string){
    const dispose=()=>this.remove(el);
    ctx.addChild(new class extends MarkdownRenderChild {onunload(){dispose();}}(el));
    this.mount({el,path:ctx.sourcePath,raw:text.slice(block.from,block.to),block,disposers:new Set()});
  }
  mount(m:Mount){
    this.mounts.set(m.el,m);m.el.addClass("co-reference",m.block.kind==="flow"?"co-entry":"co-ref-compact");
    m.el.textContent=m.block.links.map(l=>l.alias.slice(1)||l.link).join(" · ");
    this.pendingMount=true;
    this.changed(0);
  }
  remove(el:HTMLElement){
    const m=this.mounts.get(el);
    if(m)cleanup(m);
    this.mounts.delete(el);
  }
  close(){
    this.editor?.close();
    this.generation++;window.clearTimeout(this.timer);
    for(const el of this.mounts.keys())this.remove(el);
  }
  changed(delay=90){
    if(!this.mounts.size)return;
    const generation=++this.generation;
    window.clearTimeout(this.timer);
    this.timer=window.setTimeout(async()=>{
      try{
        this.pendingMount=false;
        if(!this.mounts.size)return;
        const snapshot=await this.index.refresh();
        if(generation!==this.generation)return;
        const catalog=new ReferenceCatalog(this.app,snapshot.nodes,snapshot.failed,snapshot.conflicts);
        for(const m of this.mounts.values()){
          if(m.block.cite)this.citation(m,catalog,snapshot);
          else this.draw(m,catalog);
        }
      }catch(e){if(generation===this.generation)new Notice("无法刷新源码引用 · "+String(e));}
    },this.pendingMount?0:delay);
  }
  private async repair(m:Mount,link:ReferenceLink){
    try{
      const file=this.app.vault.getFileByPath(m.path);
      const source=m.view||(file&&await editorForFile(this.app,file));
      if(!source||!source.dom.isConnected||filePath(source)!==m.path||source.state.readOnly||
        source.state.sliceDoc(m.block.from,m.block.to)!==m.raw)throw Error("原文已变化，请重新打开。");
      repairLink(this.app,this.index,source,source.state.doc.toString(),link,()=>this.changed(0));
    }catch(e){new Notice(String(e));}
  }
  private citation(m:Mount,catalog:ReferenceCatalog,snapshot:IndexSnapshot){
    const {el,block,view}=m,ref=block.cite!,link=block.links[0];
    const path=citationPath(this.app,link.link,m.path);
    let parts:CitationPart[]=[],error="",title="";
    try{
      const flow=selectFlow(snapshot,path,ref.flow);
      title=flow.title;
      parts=citationParts(catalog,citationSteps(flow,ref));
    }catch(e){error=e instanceof Error?e.message:String(e);}
    const signature=JSON.stringify([path,title,error,parts.map(({record,node,separator,call})=>[
      record.step!.id,record.link,record.step!.ordinal,record.step!.note,separator,call,
      node,node&&Array.from(node.entry.lineNotes),node&&catalog.definition(node),
      node&&catalog.accesses(node).map(r=>[r.error,r.target?.path,r.target?.entry.ref.url])
    ])]);
    if(signature===m.signature)return;
    const active=el.querySelector<HTMLElement>('[aria-expanded="true"][data-occurrence]')?.dataset.occurrence;
    cleanup(m);el.empty();m.signature=signature;
    el.addClass("co-citation");
    const change=(host:HTMLElement)=>{
      if(view&&!view.state.readOnly)button(host,"更改引用",()=>{
        if(!this.mounts.has(el)||filePath(view)!==m.path||view.state.sliceDoc(block.from,block.to)!==m.raw){
          new Notice("引用已变化，请重新打开。");return;
        }
        insertFlowCitation(this.app,this.index,view,block);
      },"co-cite-change");
    };
    if(error){
      el.onkeydown=null;
      const broken=button(el,(link.alias.slice(1)||link.link)+" · "+error,()=>{
        void this.app.workspace.openLinkText(link.link,m.path,true);
      },"co-ref-trigger is-unresolved");
      broken.disabled=!path;
      change(el);view?.requestMeasure();return;
    }
    const panel=el.createSpan("co-ref-expanded co-entry");
    const triggers:HTMLButtonElement[]=[];
    let selected=-1;
    const show=(index:number)=>{
      cleanup(m);panel.empty();panel.hidden=index<0;selected=index;
      triggers.forEach((b,i)=>b.setAttribute("aria-expanded",String(i===index)));
      if(index>=0){
        const {node,record}=parts[index],step=record.step!;
        const actions=panel.createDiv("co-cite-actions");
        actions.createSpan({text:title+" · 第 "+step.ordinal+" 步"});
        button(actions,"完整分析",()=>void openLocation(this.app,record).catch(e=>new Notice(String(e))));
        change(actions);
        button(actions,"收起",()=>{show(-1);triggers[index].focus();});
        if(step.note){
          const renderer=noteRenderer(this.app,record.source);
          m.disposers.add(renderer.unload);
          renderer.markdown(panel.createDiv("co-ref-local"),step.note);
        }
        if(node)this.card(m,panel,{...record,depth:step.depth},node,catalog);
        else panel.createDiv({cls:"is-error",text:"源码引用失效，请在完整分析中修复。"});
      }
      view?.requestMeasure();
    };
    for(const [i,{record,node,title,call,separator}] of parts.entries()){
      if(separator)el.createSpan({cls:"co-cite-separator",text:separator});
      const trigger=button(el,title,()=>show(selected===i?-1:i),"co-ref-trigger");
      trigger.dataset.occurrence=record.step!.id;
      trigger.classList.toggle("co-cite-call",call);
      trigger.classList.toggle("is-unresolved",!node);
      trigger.title="第 "+record.step!.ordinal+" 步 · "+(node?node.entry.ref.path+" "+label(node.entry.ref):"源码引用失效");
      if(call)trigger.setAttribute("aria-label","调用位置 "+title);
      triggers.push(trigger);
    }
    el.append(panel);
    el.onkeydown=e=>{
      if(e.key==="Escape"&&selected>=0){
        e.stopPropagation();e.preventDefault();
        const previous=selected;show(-1);triggers[previous].focus();
      }
    };
    show(parts.findIndex(p=>p.record.step!.id===active));
  }
  private draw(m:Mount,catalog:ReferenceCatalog){
    const {el,view,block}=m;
    const nodes=block.links.map(l=>catalog.lookup(l.link,m.path));
    const labels=block.kind==="flow"?nodes.map((n,i)=>relation(catalog,nodes[i-1],n,i)):[];
    const signature=JSON.stringify(nodes.map((n,i)=>n&&[labels[i],n,Array.from(n.entry.lineNotes),catalog.definition(n),
      catalog.owner(n)?.entry.title,catalog.accesses(n).map(r=>[r.error,r.target?.path,r.target?.entry.ref.url])]));
    if(signature===m.signature)return;
    const folded=el.querySelector<HTMLDetailsElement>(".co-ref-flow")?.open===false;
    const expanded=Array.from(el.querySelectorAll<HTMLDetailsElement>(".co-ref-step-body > details"),d=>d.open);
    const shown=el.querySelector(".co-ref-trigger")?.getAttribute("aria-expanded")==="true";
    m.signature=signature;cleanup(m);el.empty();
    if(block.kind!=="flow"){
      const node=nodes[0],link=block.links[0];
      const trigger=button(el,node?.entry.title||link.alias.slice(1)||link.link,()=>toggle(!panel.hidden),"co-ref-trigger");
      trigger.title=node?"展开节点 · "+node.entry.ref.path+" "+label(node.entry.ref):"引用失效，点击修复";
      trigger.classList.toggle("is-unresolved",!node);
      const panel=el.createSpan("co-ref-expanded co-entry");
      const toggle=(hide:boolean)=>{
        panel.hidden=hide;
        trigger.setAttribute("aria-expanded",String(!hide));
        if(hide){
          cleanup(m);panel.empty();
        }else{
          if(view)this.editButton(panel,view,block);
          this.card(m,panel,link,node,catalog);
        }
        view?.requestMeasure();
      };
      el.onkeydown=e=>{
        if(e.key==="Escape"&&!panel.hidden){e.stopPropagation();e.preventDefault();toggle(true);trigger.focus();}
      };
      toggle(!shown);
      return;
    }
    this.flow(m,catalog,nodes,labels,folded,expanded);
    view?.requestMeasure();
  }
  private editButton(el:HTMLElement,view:EditorView,block:ReferenceBlock){
    button(el,"编辑引用",()=>{
      view.dispatch({selection:{anchor:block.from+1}});view.focus();
    },"co-ref-edit");
  }
  private flow(m:Mount,catalog:ReferenceCatalog,nodes:(IndexedNode|undefined)[],labels:string[],folded:boolean,expanded:boolean[]){
    const {el,block,view}=m;
    if(block.conflict){el.createDiv({cls:"is-error",text:block.conflict+"，请在源码模式修复。"});return;}
    const tools=el.createDiv("co-ref-tools");
    const edit=(index:number|null,title="")=>{
      if(!view||!this.mounts.has(el)||!view.dom.isConnected||view.state.readOnly||filePath(view)!==m.path||
        view.state.sliceDoc(block.from,block.to)!==m.raw){
        new Notice("摘录已变化或不可编辑，请重新打开。");return;
      }
      new FlowContextModal(this.app,view,block,index,title,this.index,catalog).open();
    };
    const renderer=noteRenderer(this.app,m.path);
    m.disposers.add(renderer.unload);
    const writable=view&&!view.state.readOnly;
    button(tools,"按对象查看",()=>new LifeView(this.app,block,m.path,this.index,this.store,i=>{
      if(!this.mounts.has(el)||!el.isConnected||view&&view.state.sliceDoc(block.from,block.to)!==m.raw)
        throw Error("流程步骤已变化，请重新打开时间线。");
      const step=el.querySelectorAll<HTMLDetailsElement>(".co-ref-step-body > details")[i];
      if(!step)throw Error("来源步骤不存在，请重新定位。");
      group.open=step.open=true;
      el.ownerDocument.defaultView?.requestAnimationFrame(()=>{
        const title=step.querySelector("summary");
        title?.focus();title?.scrollIntoView?.({block:"center"});
      });
    }).open());
    if(view&&writable)button(tools,"编辑步骤",()=>{
      if(block.links.some(l=>l.context?.life?.error)){new Notice("有损坏或未知的对象标记，流程仅可读取。");return;}
      if(this.editor)return;
      if(!this.mounts.has(el)||!view.dom.isConnected||view.state.readOnly||filePath(view)!==m.path||
        view.state.sliceDoc(block.from,block.to)!==m.raw){new Notice("摘录已变化，请重新打开。");return;}
      this.editor=new FlowEditModal(this.app,view,block,catalog,this.index,this.basket(),this.revision,()=>{this.editor=undefined;},this.archive);
      this.editor.open();
    },"co-ref-edit");
    if(writable)button(tools,block.context?"编辑引言":"＋ 引言",()=>edit(null),"co-ref-intro-edit");
    button(tools,"复制流程",()=>void navigator.clipboard.writeText(copyFlow(m.raw)).catch(e=>new Notice(String(e))));
    if(this.share)button(tools,"分享此流程",()=>this.share!(m.path,block,view));
    button(tools,"白板流程图",()=>void previewReferences(this.app,m.path,block.links.map(l=>l.link),async()=>{
      const snapshot=await this.index.refresh(m.view);
      if(!this.mounts.has(el))throw Error("摘录已变化，请重新打开。");
      return new ReferenceCatalog(this.app,snapshot.nodes);
    },block.links.map(l=>canvasNote(m.path,block.id!,l))),"co-ref-board");
    if(view)this.editButton(tools,view,block);
    const group=el.createEl("details",{cls:"co-ref-flow"});group.open=!folded;
    group.createEl("summary",{text:(block.title||"未命名流程")+" · "+nodes.length+" 步"});
    group.ontoggle=()=>m.view?.requestMeasure();
    if(block.context)renderer.markdown(group.createDiv("co-ref-intro"),block.context.markdown);
    for(const [i,link] of block.links.entries()){
      const node=nodes[i],row=group.createDiv("co-ref-step");
      row.dataset.stepId=link.id;el.dataset.flowId=block.id;
      row.style.setProperty("--step-depth",String(Math.min(4,link.depth)));
      row.createSpan({cls:"co-ref-number",text:String(i+1)});
      const content=row.createDiv("co-ref-step-body");
      const header=content.createDiv("co-ref-step-head");
      header.createDiv({cls:"co-ref-relation",text:labels[i]});
      if(writable){
        const title=node?.entry.title||link.alias.slice(1)||link.link;
        const annotate=button(header,link.context?"编辑注解":"＋ 注解",()=>edit(i,title),"co-ref-annotate");
        annotate.setAttribute("aria-label","第 "+(i+1)+" 步后"+(link.context?"编辑":"添加")+"本文注解");
      }
      const step=content.createEl("details");
      if(link.context?.life?.error)content.createDiv({text:link.context.life.error});
      if(link.context?.markdown)renderer.markdown(content.createDiv("co-ref-local"),link.context.markdown);
      if(!node){step.open=true;step.createEl("summary",{text:link.alias.slice(1)||link.link});this.card(m,step,link,node,catalog);continue;}
      step.open=!!expanded[i];
      const summary=step.createEl("summary");
      summary.createSpan({cls:"co-ref-step-title",text:link.alias.slice(1)||node.entry.title});
      if(node.entry.note)summary.createSpan({cls:"co-ref-step-note",text:node.entry.note});
      const context=stepContext(catalog,node);
      if(context)summary.createSpan({cls:"co-ref-context",text:context});
      step.ontoggle=()=>{
        if(!this.mounts.has(el)||!el.contains(step))return;
        if(step.open&&!step.querySelector(".co-ref-card"))this.card(m,step,link,node,catalog);
        m.view?.requestMeasure();
      };
    }
  }
  private card(m:Mount,parent:HTMLElement,link:ReferenceLink,node:IndexedNode|undefined,catalog:ReferenceCatalog){
    const body=parent.createDiv("co-ref-card");
    if(!node){
      const a=body.createEl("a",{cls:"internal-link",text:link.alias.slice(1)||link.link,attr:{"data-href":link.link,href:link.link}});
      a.onclick=ev=>{ev.preventDefault();void this.app.workspace.openLinkText(link.link,m.path,true);};
      button(body,"修复失效引用",()=>void this.repair(m,link));
      return;
    }
    const open=(n:IndexedNode)=>void this.open(n,m.view).catch(e=>new Notice(String(e)));
    const e=node.entry,fields=catalog.accesses(node),definition=catalog.definition(node);
    const title=button(body,e.title,()=>open(node),"co-ref-title");
    title.title="打开原分析 · "+node.path;
    if(e.note){
      const note=button(body,e.note,()=>{
        note.setAttribute("aria-expanded",String(note.classList.toggle("is-expanded")));
      },"co-ref-note");
      note.setAttribute("aria-expanded","false");note.title="展开或收起简注";
    }
    const location=body.createEl("a",{cls:"co-ref-location",text:e.ref.path+" "+label(e.ref)+" · "+e.ref.sha.slice(0,8),
      attr:{href:e.ref.url,target:"_blank",rel:"noopener",title:e.ref.repo+" · "+e.ref.sha}});
    if(e.ref.repo.startsWith("local:"))location.onclick=ev=>{ev.preventDefault();this.store.openEditor?.(editorRange(e));};
    const actions=body.createDiv("co-ref-actions");
    const panel=(text:string,render:(host:HTMLElement)=>(()=>void)|void)=>{
      let dispose:(()=>void)|void;
      const host=body.createDiv("co-ref-panel");host.hidden=true;
      const toggle=button(actions,text,()=>{
        host.hidden=!host.hidden;
        toggle.setAttribute("aria-expanded",String(!host.hidden));
        if(host.hidden){
          if(dispose){dispose();m.disposers.delete(dispose);}
          host.empty();
        }else{
          dispose=render(host);
          if(dispose)m.disposers.add(dispose);
        }
        m.view?.requestMeasure();
      });
      toggle.setAttribute("aria-expanded","false");
    };
    panel("查看源码",host=>renderPreview(host,e.ref,this.store,undefined,undefined,{
      notes:e.lineNotes,readOnly:true,save:()=>false,fieldEntry:e,openField:raw=>{
        const row=fields.find(r=>r.access.raw===raw);
        if(row?.target&&!row.error)open(row.target);else new Notice(row?.error||"关联字段已失效");
      }}));
    const prose=proseEditor(e.detail).prose.trim();
    if(prose)panel("详细分析",host=>{host.createDiv({cls:"co-ref-prose",text:prose});});
    if(fields.length)panel("关联字段 "+fields.length,host=>{
      for(const {access:a,target,error} of fields){
        const text=["L"+a.line,a.operation,a.object,a.qualified,a.note,error].filter(Boolean).join(" · ");
        if(target&&!error)button(host,text,()=>open(target),"co-ref-field");
        else host.createDiv({text});
      }
    });
    if(this.store.openEditor)button(actions,"在编辑器中打开",()=>this.store.openEditor!(editorRange(e)));
    if(definition)button(actions,"进入定义",()=>open(definition));
    else if(e.implementations)button(actions,"查看条件实现 · "+e.implementations,()=>open(node));
    else if(e.kind==="call")actions.createSpan({text:e.target?"调用目标失效":"未关联定义"});
  }
}
