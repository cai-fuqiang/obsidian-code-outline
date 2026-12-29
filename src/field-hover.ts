import {annotationContent} from "./annotation-window";
import {statusLabel,styleStatus} from "./analysis-state";
import type {Entry} from "./formats";
import type {noteRenderer} from "./note-renderer";
import {label} from "./ranges";

// Keep the card outside the scrolling list while open. Its controls belong to
// the row, but only the current card needs a live Markdown renderer.
export function fieldHover(host:HTMLElement,list:HTMLElement,renderer:()=>ReturnType<typeof noteRenderer>,edit:(entry:Entry)=>void){
  const doc=host.ownerDocument,win=doc.defaultView!;
  let timer:number|undefined,release:(()=>void)|undefined;
  const close=()=>{
    win.clearTimeout(timer);
    release?.();release=undefined;
  };
  list.addEventListener("scroll",close);
  const bind=(row:HTMLElement,name:HTMLButtonElement,entry:Entry,caption:string,summary?:string)=>{
    row.addClass("co-declaration-row");
    if(summary){
      const text=summary.replace(/\[\[(?:[^\]|]+\|)?([^\]]+)\]\]/g,"$1").replace(/\[([^\]]+)\]\([^)]+\)/g,"$1")
        .replace(/(`+|\*\*|~~)(.+?)\1/g,"$2");
      name.createSpan({cls:"co-field-summary",text});
    }
    const trigger=row.createEl("button",{type:"button",cls:"co-field-trigger",attr:{
      "aria-label":"查看详情 · "+caption+" · "+statusLabel(entry.status),"aria-expanded":"false","aria-haspopup":"dialog"
    }});
    const dot=trigger.createSpan({cls:"co-field-status",attr:{"aria-hidden":"true"}});
    if(entry.status)styleStatus(dot,entry.status);
    const panel=doc.adoptNode(createDiv());
    panel.className="co-field-card";panel.tabIndex=-1;
    panel.setAttribute("role","dialog");
    panel.setAttribute("aria-label",caption+" 详情");
    const head=panel.createDiv("co-field-head");
    head.createEl("strong",{text:caption});
    if(caption!==entry.title)head.createSpan({text:entry.title});
    const meta=panel.createDiv("co-field-meta");
    meta.createDiv({text:entry.ref.path+" · "+label(entry.ref)});
    const notes=panel.createDiv("co-field-notes");
    const links=panel.createDiv("co-field-links");
    const tools=panel.createDiv("co-reader-item-tools");
    const position=()=>{
      const bounds=host.getBoundingClientRect(),rect=row.getBoundingClientRect();
      const edge=rect.right-bounds.left+6;
      panel.style.maxWidth=Math.max(240,bounds.width-edge-8)+"px";
      const left=Math.min(edge,bounds.width-panel.offsetWidth-8);
      const top=Math.min(rect.top-bounds.top,bounds.height-panel.offsetHeight-8);
      panel.style.left=Math.max(8,left)+"px";
      panel.style.top=Math.max(8,top)+"px";
    };
    const outside=(e:Event)=>{
      if(!panel.contains(e.target as Node)&&!trigger.contains(e.target as Node))close();
    };
    const escape=(e:KeyboardEvent)=>{
      if(e.key!=="Escape"||e.isComposing)return;
      e.preventDefault();e.stopPropagation();
      const restore=panel.contains(doc.activeElement);
      close();
      if(restore)trigger.focus({preventScroll:true});
    };
    const open=()=>{
      if(!row.isConnected||panel.isConnected)return;
      close();
      host.append(panel);panel.scrollTop=0;
      trigger.setAttribute("aria-expanded","true");
      row.addClass("co-field-open");
      const render=renderer();
      if(entry.note||entry.detail||entry.lineNotes.size)annotationContent(notes,entry,render);
      position();
      const observer=typeof ResizeObserver!=="undefined"?new ResizeObserver(position):undefined;
      observer?.observe(panel);observer?.observe(list);
      doc.addEventListener("keydown",escape,true);
      doc.addEventListener("pointerdown",outside,true);
      doc.addEventListener("focusin",outside,true);
      release=()=>{
        observer?.disconnect();
        doc.removeEventListener("keydown",escape,true);
        doc.removeEventListener("pointerdown",outside,true);
        doc.removeEventListener("focusin",outside,true);
        render.unload();notes.replaceChildren();
        panel.remove();
        trigger.setAttribute("aria-expanded","false");
        row.classList.remove("co-field-open");
      };
    };
    const leave=()=>{
      win.clearTimeout(timer);
      if(release&&!panel.contains(doc.activeElement))timer=win.setTimeout(close,180);
    };
    row.addEventListener("mouseenter",()=>{
      // A diagonal path to the card can briefly cross another row.
      win.clearTimeout(timer);
      if(!panel.isConnected)timer=win.setTimeout(open,300);
    });
    row.addEventListener("mouseleave",leave);
    panel.onmouseenter=()=>win.clearTimeout(timer);
    panel.onmouseleave=leave;
    panel.addEventListener("focusin",()=>win.clearTimeout(timer));
    panel.addEventListener("click",e=>{
      if((e.target as Element).closest("button,a"))close();
    },true);
    trigger.onclick=event=>{
      if(panel.isConnected){close();return;}
      open();
      if(!event.detail)panel.focus({preventScroll:true});
    };
    row.addEventListener("click",event=>{
      if(!trigger.contains(event.target as Node))close();
    },true);
    notes.ondblclick=event=>{
      if(!(event.target as Element).closest("a,button,input")){close();edit(entry);}
    };
    return {head,meta,links,tools};
  };
  return {bind,dispose:()=>{close();list.removeEventListener("scroll",close);}};
}
