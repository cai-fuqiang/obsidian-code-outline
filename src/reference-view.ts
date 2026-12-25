import {App,editorInfoField,editorLivePreviewField,MarkdownRenderChild,Notice,type MarkdownPostProcessorContext} from "obsidian";
import {StateField,type EditorState} from "@codemirror/state";
import {Decoration,WidgetType,type DecorationSet,EditorView} from "@codemirror/view";
import {editorForFile,filePath} from "./definitions";
import {proseEditor} from "./field-access";
import {repairLink} from "./note-links";
import {renderPreview} from "./preview";
import {label} from "./ranges";
import {ReferenceCatalog} from "./reference-catalog";
import {parseReferences,type ReferenceBlock,type ReferenceLink} from "./reference-format";
import type {SourceStore} from "./source";
import type {IndexedNode,VaultIndex} from "./vault-index";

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
  eq(other:ReferenceWidget){return this.path===other.path&&this.raw===other.raw&&this.block.from===other.block.from;}
  toDOM(view:EditorView){
    const el=view.dom.ownerDocument.createElement("div");
    this.service.mount({el,view,path:this.path,block:this.block,raw:this.raw,disposers:new Set()});
    return el;
  }
  destroy(el:HTMLElement){this.service.remove(el);}
}

export class ReferenceView {
  private mounts=new Map<HTMLElement,Mount>();
  private timer?:ReturnType<typeof setTimeout>;
  private generation=0;
  constructor(private app:App,private index:VaultIndex,private store:SourceStore,
    private open:(node:IndexedNode,source?:EditorView)=>Promise<void>){}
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
        return [Decoration.replace({block:true,widget}).range(from,to)];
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
    const section=ctx.getSectionInfo(el);
    if(!section||!section.text.includes("<!-- co-ref "))return;
    const text=section.text.replace(/\r\n/g,"\n");
    const blocks=parseReferences(text).filter(r=>r.lineStart+1>=section.lineStart&&r.lineEnd-1<=section.lineEnd);
    if(!blocks.length)return;
    const candidates=el.matches("p,ul")?[el]:Array.from(el.querySelectorAll<HTMLElement>("p,ul"));
    for(const block of blocks){
      const matches=candidates.filter(p=>{
        if(!el.contains(p)||p.closest("pre,blockquote,.co-reference,li")||p.tagName!=="P")return false;
        const links=p.querySelectorAll("a.internal-link[data-href]");
        if(links.length!==block.links.length||!Array.from(links).every((a,i)=>a.getAttribute("data-href")===block.links[i].link))return false;
        const copy=p.cloneNode(true) as HTMLElement;
        copy.querySelectorAll("a.internal-link").forEach(a=>a.remove());
        return !copy.textContent?.trim()&&!copy.querySelector("img,code,button,.internal-embed");
      });
      if(matches.length!==1)continue;
      const root=el.ownerDocument.createElement("div");
      if(matches[0]===el)el.replaceChildren(root);else matches[0].replaceWith(root);
      const service=this;
      ctx.addChild(new class extends MarkdownRenderChild {onunload(){service.remove(root);}}(root));
      this.mount({el:root,path:ctx.sourcePath,raw:text.slice(block.from,block.to),block,disposers:new Set()});
    }
  }
  mount(m:Mount){
    this.mounts.set(m.el,m);m.el.addClass("co-reference","co-entry");
    m.el.textContent=m.block.links.map(l=>l.alias.slice(1)||l.link).join(" · ");
    this.changed(0);
  }
  remove(el:HTMLElement){
    const m=this.mounts.get(el);
    if(m)cleanup(m);
    this.mounts.delete(el);
  }
  close(){
    this.generation++;clearTimeout(this.timer);
    for(const el of this.mounts.keys())this.remove(el);
  }
  changed(delay=90){
    if(!this.mounts.size)return;
    const generation=++this.generation;
    clearTimeout(this.timer);
    this.timer=setTimeout(async()=>{
      try{
        if(!this.mounts.size)return;
        const {nodes}=await this.index.refresh();
        if(generation!==this.generation)return;
        const catalog=new ReferenceCatalog(this.app,nodes);
        for(const m of this.mounts.values())this.draw(m,catalog);
      }catch(e){if(generation===this.generation)new Notice("无法刷新源码引用 · "+String(e));}
    },delay);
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
  private draw(m:Mount,catalog:ReferenceCatalog){
    const {el,view,block}=m;
    const nodes=block.links.map(l=>catalog.lookup(l.link,m.path));
    const signature=JSON.stringify(nodes.map(n=>n&&[n,Array.from(n.entry.lineNotes),catalog.definition(n),
      catalog.owner(n)?.entry.title,catalog.accesses(n).map(r=>[r.error,r.target?.path,r.target?.entry.ref.url])]));
    if(signature===m.signature)return;
    m.signature=signature;cleanup(m);el.empty();
    if(view)button(el,"编辑引用",()=>{
      view.dispatch({selection:{anchor:block.from+1}});view.focus();
    },"co-ref-edit");
    this.card(m,el,block.links[0],nodes[0],catalog);
    view?.requestMeasure();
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
    body.createEl("a",{cls:"co-ref-location",text:e.ref.path+" "+label(e.ref)+" · "+e.ref.sha.slice(0,8),
      attr:{href:e.ref.url,target:"_blank",rel:"noopener",title:e.ref.repo+" · "+e.ref.sha}});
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
    if(definition)button(actions,"进入定义",()=>open(definition));
    else if(e.kind==="call")actions.createSpan({text:e.target?"调用目标失效":"未关联定义"});
  }
}
