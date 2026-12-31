import {shortRustTitle} from "./rust-titles";
import {annotationButton,annotationContent} from "./annotation-window";
import {withDefinition} from "./annotation-definitions";
import {noteRenderer} from "./note-renderer";
import { bookmark, restorePosition } from "./reading-state";
import { styleStatus } from "./analysis-state";
import { kinds } from "./kinds";
import type { Entry } from "./outline";
import type { AnnotationTree } from "./annotation-tree";
import { readState, writeState } from "./local-state";
import { includesLine, label, sameFile, type RangeActions } from "./ranges";

export type AnnotationRenderer=()=>ReturnType<typeof noteRenderer>;

export function initialMode(host:HTMLElement){
  try{return readState(host.ownerDocument.defaultView?.localStorage,"annotation-mode")==="simple"?"simple":"detailed";}
  catch{return "detailed";}
}
export type AnnotationMode=ReturnType<typeof initialMode>;

export function modeSwitch(actions:HTMLElement,code:HTMLElement,mode:AnnotationMode,onChange:(next:AnnotationMode)=>void){
  const group=actions.createDiv({cls:"co-annotation-mode",attr:{role:"group","aria-label":"注释显示模式"}});
  const buttons=new Map<AnnotationMode,HTMLButtonElement>();
  const update=(value:AnnotationMode)=>{
    code.dataset.annotationMode=value;
    buttons.forEach((b,k)=>b.setAttribute("aria-pressed",String(k===value)));
  };
  for(const [id,text] of [["simple","简洁"],["detailed","详细"]] as const){
    const b=group.createEl("button",{type:"button",text});
    buttons.set(id,b);
    b.onclick=event=>{
      event.stopPropagation();
      if(code.dataset.annotationMode===id)return;
      const mark=bookmark(code,"");
      update(id);onChange(id);
      restorePosition(code,mark);
      try{writeState(code.ownerDocument.defaultView?.localStorage,"annotation-mode",id);}catch{/* Private storage. */}
    };
  }
  update(mode);
  return group;
}

export function initialRanges(host:HTMLElement){
  try{return readState(host.ownerDocument.defaultView?.localStorage,"show-ranges")==="true";}
  catch{return false;}
}

// Three independent brackets fit beside the line number without moving the code.
// The range label remains visible even when more intervals share a line.
function drawBrackets(children:RangeActions["children"],rows:ReadonlyMap<number,HTMLElement>){
  const ends=[0,0,0];
  const spans=children.flatMap(child=>(child.ref.ranges??[child.ref]).map(ref=>({ref,style:child.style})));
  const lastLines=new Set(spans.map(child=>child.ref.end));
  const ordered=spans.sort((a,b)=>a.ref.start-b.ref.start || b.ref.end-a.ref.end);
  for(const {ref,style} of ordered){
    // A shared edge needs a divider even if the bracket lanes are full.
    if(lastLines.has(ref.start-1))rows.get(ref.start)?.classList.add("co-range-boundary");
    const lane=ends.findIndex(end=>end<ref.start);
    if(lane<0)continue;
    ends[lane]=ref.end;
    for(let n=ref.start;n<=ref.end;n++){
      const number=rows.get(n)?.querySelector<HTMLElement>(".co-preview-number");
      if(!number)continue;
      const rail=number.createSpan({cls:"co-range-bracket",attr:{"aria-hidden":"true"}});
      rail.dataset.color=style.color;
      rail.style.setProperty("--co-lane",String(lane));
      if(n===ref.start)rail.addClass("co-range-start");
      if(n===ref.end)rail.addClass("co-range-end");
    }
  }
}

export function rangeSwitch(actions:HTMLElement,code:HTMLElement,children:RangeActions["children"],
  rows:ReadonlyMap<number,HTMLElement>,marked:ReadonlyMap<number,string>,enabled:boolean,onChange:(next:boolean)=>void){
  const button=actions.createEl("button",{type:"button",cls:"co-toggle-ranges",text:"代码范围"});
  button.title="常显所有节点的代码范围";
  let drawn=false;
  const update=()=>{
    button.setAttribute("aria-pressed",String(enabled));
    code.classList.toggle("co-show-ranges",enabled);
    if(!enabled&&!drawn)return;
    if(!drawn){
      drawBrackets(children,rows);
      drawn=true;
    }
    // Match the gutter's shortest interval, including its tie-breaking order.
    for(const [line,color] of marked){
      const row=rows.get(line);
      if(!row)continue;
      if(enabled)row.dataset.color=color;
      else delete row.dataset.color;
    }
  };
  button.onclick=event=>{
    event.stopPropagation();
    const mark=bookmark(code,"");
    enabled=!enabled;
    update();onChange(enabled);
    restorePosition(code,mark);
    try{writeState(code.ownerDocument.defaultView?.localStorage,"show-ranges",String(enabled));}catch{/* Private storage. */}
  };
  update();
}

// One card per preview. The top layer avoids being clipped by the code scroller.
export function annotationHover(root:HTMLElement,code:HTMLElement,tools:RangeActions,rows:ReadonlyMap<number,HTMLElement>,
  tree:AnnotationTree,renderer?:AnnotationRenderer){
  const doc=root.ownerDocument;
  const entries=new Map(tools.children.map(e=>[e.id,e]));
  const trigger=(node:EventTarget|null)=>{
    const el=node as Element|null;
    if(!el?.closest || el.closest(".co-embedded-actions,button.co-embedded-status,.co-call-target,.co-embedded-note a"))return null;
    return el.closest<HTMLElement>(".co-embedded,.co-line-note-text,.co-track");
  };
  let card:HTMLElement|undefined,anchor:HTMLElement|undefined;
  let timer:number|undefined;
  let release:(()=>void)|undefined,observer:ResizeObserver|undefined;
  // Keep this transient layer independent of search, navigation and line selection.
  const highlighted:{row:HTMLElement;color?:string}[]=[];
  const previewFold=(target:HTMLElement,entry:Entry)=>{
    const toggle=target.querySelector(".co-embedded-title");
    if(!toggle)return;
    const {start,end}=entry.ref;
    const expanded=toggle.getAttribute("aria-expanded")==="true";
    const last=expanded?end:start;
    for(let n=start;n<=last;n++){
      const row=rows.get(n);
      if(!row||row.hidden||!includesLine(entry.ref,n))continue;
      highlighted.push({row,color:row.dataset.color});
      row.dataset.color=entry.style.color;
      row.classList.add("co-fold-preview");
    }
    highlighted[0]?.row.classList.add("co-fold-start");
    highlighted[highlighted.length-1]?.row.classList.add("co-fold-end");
    target.classList.add("co-fold-anchor");
    tree?.highlight(entry.id);
    return expanded?"点击折叠":"点击展开";
  };
  const close=()=>{
    window.clearTimeout(timer);
    for(const {row,color} of highlighted){
      row.classList.remove("co-fold-preview","co-fold-start","co-fold-end");
      if(color===undefined)delete row.dataset.color;
      else row.dataset.color=color;
    }
    highlighted.length=0;
    anchor?.classList.remove("co-fold-anchor");
    tree?.highlight();
    observer?.disconnect();observer=undefined;
    release?.();release=undefined;
    card?.remove();card=undefined;anchor=undefined;
    doc.removeEventListener("keydown",escape,true);
  };
  function escape(e:KeyboardEvent){
    if(e.key==="Escape"&&!e.isComposing){e.preventDefault();e.stopPropagation();close();}
  }
  const leave=()=>{
    if(!card)return close();
    window.clearTimeout(timer);timer=window.setTimeout(close,180);
  };
  const show=(target:HTMLElement,entry:Entry,action?:string)=>{
    if(!target.isConnected||target.closest("[hidden]"))return close();
    const panel=card=root.createDiv({cls:"co-annotation-card",attr:{role:"group","aria-description":"注释详情"}});
    panel.dataset.color=entry.style.color;
    const render=renderer?.();release=render?.unload;
    const line=Number(target.closest<HTMLElement>("[data-line]")?.dataset.line)||undefined;
    const linked=entries.get(entry.id);
    const section=(item:Entry,content:typeof render,current?:number)=>{
      const part=panel.createDiv({cls:"co-annotation-section"});
      part.dataset.color=item.style.color;
      const meta=part.createDiv({cls:"co-annotation-meta"});
      meta.createSpan({text:item!==entry?"函数定义":item.kind?kinds[item.kind].label:"普通节点"});
      meta.createSpan({text:label(item.ref)});
      if(item===entry && action)meta.createSpan({text:action});
      if(item.status)styleStatus(meta.createSpan(),item.status);
      if(item===entry && tree && linked){
        meta.createSpan({text:"第 "+linked.ancestors.length+" 层"});
        if(linked.ancestors.length>1)part.createDiv({cls:"co-annotation-path",text:linked.rangePath});
      }
      if(item!==entry && linked && tools.follow){
        // Follow the call so the reader verifies the target and records the return path.
        const isCurrent=item.id===tools.entry.id && content?.sourcePath===render?.sourcePath;
        const actionButton=(text:string,run:(call:Entry)=>void)=>{
          const button=meta.createEl("button",{type:"button",cls:"co-annotation-action",text});
          const activate=(event:MouseEvent)=>{
            event.stopPropagation();
            if(card!==panel)return;
            close();
            run(linked);
          };
          button.onclick=activate;
          return activate;
        };
        const follow=actionButton(isCurrent?"定位当前定义":"进入定义",tools.follow);
        if(isCurrent && tools.relink)actionButton("更改定义关联",tools.relink);
        part.addClass("co-annotation-definition");
        part.onclick=event=>{
          const el=event.target as Element;
          if(el.closest("button,a") || event.defaultPrevented)return;
          if(el!==part && !el.closest(".co-annotation-meta,.co-annotation-name,.co-annotation-path,.co-annotation-link"))return;
          const selection=doc.getSelection();
          if(selection && !selection.isCollapsed && part.contains(selection.anchorNode))return;
          follow(event);
        };
      }
      if(content?.app){
        const open=annotationButton(meta,content.app,content.sourcePath,item,current,()=>{
          if(card===panel)close();
        });
        open.createSpan({text:"独立窗口"});
      }
      if((item!==entry || item.target || shortRustTitle(item)) && item.title.trim() && item.title!==label(item.ref))
        part.createDiv({cls:"co-annotation-name",text:item.title});
      if(!sameFile(item.ref,entry.ref) && (item.note || item.detail || item.lineNotes.size))
        part.createDiv({cls:"co-annotation-path",text:item.ref.path});
      return annotationContent(part,item,content,current);
    };
    const link=section(entry,render,line);
    if(linked)withDefinition(linked,tools,(definition,sourcePath)=>{
      if(card!==panel)return;
      link?.remove();
      const content=sourcePath?noteRenderer(render?.app,sourcePath):render;
      if(content!==render)release=()=>{render?.unload();content?.unload();};
      section(definition,content);
    });
    panel.onmouseenter=()=>window.clearTimeout(timer);
    panel.onmouseleave=leave;
    panel.addEventListener("focusin",()=>window.clearTimeout(timer));
    panel.addEventListener("focusout",leave);
    panel.tabIndex=0;
    let topLayer=false;
    if(typeof panel.showPopover==="function"){
      panel.setAttribute("popover","manual");
      try{panel.showPopover();topLayer=true;}catch{panel.removeAttribute("popover");}
    }
    const position=()=>{
      if(!panel.isConnected)return;
      const rect=target.getBoundingClientRect();
      const box=root.getBoundingClientRect();
      const left=topLayer?0:box.left,top=topLayer?0:box.top;
      const width=topLayer?doc.documentElement.clientWidth:box.width;
      const height=topLayer?doc.documentElement.clientHeight:box.height;
      const below=height-rect.bottom+top,above=rect.top-top;
      const down=below>=Math.min(340,panel.scrollHeight+12)||below>=above;
      panel.style.maxHeight=Math.max(72,Math.min(410,(down?below:above)-14))+"px";
      panel.style.left=Math.max(6,Math.min(rect.left-left,width-panel.offsetWidth-8))+"px";
      panel.style.top=Math.max(4,down?rect.bottom-top+5:rect.top-top-panel.offsetHeight-5)+"px";
    };
    position();
    if(typeof ResizeObserver!=="undefined"){observer=new ResizeObserver(position);observer.observe(panel);}
  };
  const enter=(event:Event)=>{
    const target=trigger(event.target);
    if(!target)return;
    if(anchor===target){
      if(card)window.clearTimeout(timer);
      if(card||event.type!=="focusin")return;
    }
    close();
    const owner=target.closest<HTMLElement>(".co-embedded,.co-line-note,.co-track");
    const id=owner?.dataset.node||owner?.dataset.owner||"";
    const entry=id===tools.entry.id?tools.entry:entries.get(id);
    if(!entry)return;
    anchor=target;
    const action=previewFold(target,entry);
    doc.addEventListener("keydown",escape,true);
    if(event.type==="focusin")show(target,entry,action);
    else timer=window.setTimeout(()=>show(target,entry,action),240);
  };
  const exit=(event:Event)=>{
    const target=trigger(event.target);
    const next=(event as MouseEvent).relatedTarget;
    if(target && target!==trigger(next))leave();
  };
  code.addEventListener("mouseover",enter);
  code.addEventListener("mouseout",exit);
  code.addEventListener("focusin",enter);
  code.addEventListener("focusout",exit);
  code.addEventListener("scroll",close);
  root.addEventListener("click",closeOnAction,true);
  function closeOnAction(e:Event){if(!card?.contains(e.target as Node))close();}
  return ()=>{
    close();
    tree?.dispose();
    root.removeEventListener("click",closeOnAction,true);
    code.removeEventListener("mouseover",enter);
    code.removeEventListener("mouseout",exit);
    code.removeEventListener("focusin",enter);
    code.removeEventListener("focusout",exit);
    code.removeEventListener("scroll",close);
  };
}
