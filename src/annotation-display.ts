import { bookmark, restorePosition } from "./reading-state";
import { styleStatus } from "./analysis-state";
import { kinds } from "./kinds";
import { readState, writeState } from "./local-state";
import { label, type RangeActions } from "./ranges";

export type AnnotationRenderer=()=>{markdown:(el:HTMLElement,text:string)=>void;unload:()=>void};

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

// One card per preview. The top layer avoids being clipped by the code scroller.
export function annotationHover(root:HTMLElement,code:HTMLElement,tools:RangeActions,renderer?:AnnotationRenderer){
  const doc=root.ownerDocument;
  const entries=new Map([tools.entry,...tools.children].map(e=>[e.id,e]));
  const trigger=(node:EventTarget|null)=>{
    const el=node as Element|null;
    if(!el?.closest || el.closest(".co-embedded-actions,.co-call-target"))return null;
    return el.closest<HTMLElement>(".co-embedded,.co-line-note-text,.co-track");
  };
  let card:HTMLElement|undefined,anchor:HTMLElement|undefined;
  let timer:ReturnType<typeof setTimeout>|undefined;
  let release:(()=>void)|undefined,observer:ResizeObserver|undefined;
  const close=()=>{
    clearTimeout(timer);
    observer?.disconnect();observer=undefined;
    release?.();release=undefined;
    card?.remove();card=undefined;anchor=undefined;
    doc.removeEventListener("keydown",escape,true);
  };
  function escape(e:KeyboardEvent){
    if(e.key==="Escape"&&!e.isComposing){e.preventDefault();e.stopPropagation();close();}
  }
  const leave=()=>{clearTimeout(timer);timer=setTimeout(close,180);};
  const show=(target:HTMLElement)=>{
    if(!target.isConnected||target.closest("[hidden]"))return;
    const owner=target.closest<HTMLElement>(".co-embedded,.co-line-note,.co-track");
    const entry=entries.get(owner?.dataset.node||owner?.dataset.owner||"");
    if(!entry)return;
    close();
    anchor=target;
    const panel=card=root.createDiv({cls:"co-annotation-card",attr:{role:"group","aria-description":"注释详情"}});
    panel.dataset.color=entry.style.color;
    const meta=panel.createDiv({cls:"co-annotation-meta"});
    meta.createSpan({text:entry.kind?kinds[entry.kind].label:"普通节点"});
    meta.createSpan({text:label(entry.ref)});
    if(entry.status)styleStatus(meta.createSpan(),entry.status);
    const render=renderer?.();release=render?.unload;
    const section=(cls:string,text:string)=>{
      const part=panel.createDiv({cls});
      if(render)render.markdown(part,text);else part.textContent=text;
    };
    if(entry.note)section("co-annotation-brief",entry.note);
    if(entry.detail)section("co-annotation-detail",entry.detail);
    if(entry.lineNotes.size){
      const list=panel.createDiv({cls:"co-annotation-lines"});
      const line=Number(owner?.closest<HTMLElement>("[data-line]")?.dataset.line);
      for(const [n,note] of [...entry.lineNotes].sort(([a],[b])=>a-b)){
        const row=list.createDiv();
        if(n===line)row.classList.add("is-current");
        row.createSpan({text:"L"+n});row.createSpan({text:note});
      }
    }
    if(entry.target)panel.createDiv({cls:"co-annotation-link",text:"关联定义 · "+entry.target});
    if(!entry.note&&!entry.detail&&!entry.lineNotes.size&&!entry.target)
      panel.createDiv({cls:"co-annotation-link",text:entry.ref.path+" · "+entry.ref.sha.slice(0,8)});
    panel.onmouseenter=()=>clearTimeout(timer);
    panel.onmouseleave=leave;
    panel.addEventListener("focusin",()=>clearTimeout(timer));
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
    doc.addEventListener("keydown",escape,true);
  };
  const enter=(event:Event)=>{
    const target=trigger(event.target);
    if(!target)return;
    clearTimeout(timer);
    if(anchor===target)return;
    close();
    if(event.type==="focusin")show(target);
    else timer=setTimeout(()=>show(target),240);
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
    root.removeEventListener("click",closeOnAction,true);
    code.removeEventListener("mouseover",enter);
    code.removeEventListener("mouseout",exit);
    code.removeEventListener("focusin",enter);
    code.removeEventListener("focusout",exit);
    code.removeEventListener("scroll",close);
  };
}
