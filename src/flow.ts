import { setIcon } from "obsidian";
import { Excerpt } from "./excerpt";
import type { Entry } from "./formats";
import { kinds } from "./kinds";
import { label, sameFile } from "./ranges";

type FlowRow = {entry:Entry; parent?:string};
// An omitted focus follows the initial chain. "" explicitly selects the root list.
export type FlowState = {focus?:string; byLine?:boolean; excerpt?:Excerpt; selecting?:boolean};
export type FlowView = {rows:FlowRow[]; state:FlowState};

function level({rows,state}:FlowView) {
  const index=new Map<string,FlowRow>();
  const children=new Map<string,Entry[]>();
  for (const row of rows) {
    index.set(row.entry.id,row);
    const parent=row.parent ?? "";
    if (!children.has(parent)) children.set(parent,[]);
    children.get(parent)!.push(row.entry);
  }
  let focus=state.focus ?? "";
  if (state.focus===undefined || !children.has(focus)) {
    focus="";
    while (true) {
      const list=children.get(focus)!;
      if (list.length!==1 || !children.has(list[0].id)) break;
      focus=list[0].id;
    }
  }
  const path:Entry[]=[];
  for (let id=focus;id;id=index.get(id)!.parent ?? "") path.push(index.get(id)!.entry);
  const steps=children.get(focus)!;
  const sortable=steps.length>1 && steps.every(e=>sameFile(e.ref,steps[0].ref));
  // Each array is local to this projection. Never reorder the editor's rows.
  if (sortable && state.byLine) steps.sort((a,b)=>a.ref.start-b.ref.start);
  return {path:path.reverse(),steps,children,sortable};
}

type Actions = {
  navigate:(state:FlowState)=>void;
  markdown:(el:HTMLElement,text:string)=>void;
  read?:(entry:Entry)=>void;
  excerpt?:{path:string; preview:(session:Excerpt)=>void};
};

export function renderFlow(body:HTMLElement,view:FlowView,actions:Actions) {
  const {path,steps,children,sortable}=level(view);
  const focus=path.at(-1);
  const go=(id:string)=>actions.navigate({...view.state,focus:id});
  const control=(parent:HTMLElement,cls:string,text:string,title:string,run:()=>void)=>{
    const button=parent.createEl("button",{cls,text,attr:{type:"button",title,"aria-label":title}});
    button.onmousedown=e=>e.preventDefault();
    button.onclick=e=>{e.stopPropagation();run()};
    return button;
  };
  const code=(parent:HTMLElement,entry:Entry)=>{
    const cls="co-flow-code";
    const read=actions.read;
    return read ? control(parent,cls,entry.title,"进入函数阅读 · "+entry.title,()=>read(entry))
      : parent.createSpan({cls,text:entry.title});
  };
  const frame=body.createDiv({cls:"co-flow-view"});
  const head=frame.createDiv({cls:"co-flow-head"});
  const session=view.state.excerpt;
  const selecting=view.state.selecting && session && actions.excerpt;
  let update=()=>{};
  const checkbox=(parent:HTMLElement,entry:Entry)=>{
    if(!selecting)return;
    const node={path:selecting.path,entry};
    const box=parent.createEl("input",{type:"checkbox",cls:"co-excerpt-check",
      attr:{"aria-label":"摘录 "+entry.title+" · "+label(entry.ref)}});
    box.checked=session.has(node);
    box.onchange=()=>{session.toggle(node);update();};
  };
  const trail=head.createEl("nav",{cls:"co-flow-path",attr:{"aria-label":"流程路径"}});
  const crumb=(id:string,text:string,title:string)=>{
    const back=control(trail,"co-flow-crumb",text,"返回 "+title,()=>go(id));
    back.dataset.crumb=id;
    setIcon(trail.createSpan({attr:{"aria-hidden":"true"}}),"chevron-right");
  };
  if (focus && (selecting || children.get("")!.length>1)) crumb("","顶层","顶层");
  for (const [i,e] of path.slice(0,-1).entries()) {
    // A call and its nested definition often share the same display name.
    const text=e.kind==="call" && e.title===path[i+1].title ? "调用 "+label(e.ref) : e.title;
    crumb(e.id,text,e.title+" · "+label(e.ref));
  }
  if (focus && selecting) checkbox(trail,focus);
  if (focus) code(trail,focus).setAttribute("aria-current","location");
  else trail.createSpan({text:"顶层"});
  const meta=head.createDiv({cls:"co-flow-meta"});
  meta.createSpan({text:steps.length+" 项"});
  const byLine=sortable && !!view.state.byLine;
  if (sortable) {
    const order=control(meta,"co-flow-order",byLine?"源码行号":"笔记顺序",
      byLine?"恢复笔记顺序":"临时按源码行号排列",()=>actions.navigate({...view.state,focus:focus?.id ?? "",byLine:!byLine}));
    setIcon(order.createSpan(),"arrow-up-down");
  } else meta.createSpan({text:"笔记顺序"});
  if(actions.excerpt){
    const toggle=control(meta,"co-flow-select",selecting?"收起选择":"摘录流程"+(session?.size?" · "+session.size:""),
      selecting?"收起并保留选择":"选择节点，复制到总结笔记",()=>actions.navigate({...view.state,
        selecting:!selecting,excerpt:session??new Excerpt()}));
    toggle.setAttribute("aria-pressed",String(!!selecting));
  }
  if (focus?.note) actions.markdown(head.createDiv({cls:"co-flow-intro"}),focus.note);
  if(selecting){
    const bar=head.createDiv("co-flow-selection");
    const count=bar.createSpan({attr:{"aria-live":"polite"}});
    const clear=control(bar,"co-flow-clear","清空","清空已选步骤",()=>{
      session.clear();
      for(const box of frame.querySelectorAll<HTMLInputElement>(".co-excerpt-check"))box.checked=false;
      update();
    });
    const preview=control(bar,"co-flow-review","预览摘录","调整顺序、复制或新建总结笔记",()=>selecting.preview(session));
    update=()=>{
      count.textContent="已选 "+session.size+" 步 · 按勾选顺序";
      clear.disabled=preview.disabled=!session.size;
    };
  }

  const list=frame.createEl("ol",{cls:"co-flow-list",attr:{"aria-label":"本层节点"}});
  for (const [i,entry] of steps.entries()) {
    const row=list.createEl("li",{cls:"co-flow-step"});
    row.dataset.step=entry.id;
    const number=row.createSpan({cls:"co-flow-number",text:selecting?"":String(i+1)});
    if(selecting)checkbox(number,entry);
    else number.setAttribute("aria-hidden","true");
    if (entry.kind) {
      row.dataset.kind=entry.kind;
      number.title=kinds[entry.kind].label;
    }
    const main=row.createDiv({cls:entry.note?"co-flow-main":"co-flow-main co-flow-title-only"});
    if (entry.kind && entry.kind!=="block") {
      main.createSpan({cls:"co-flow-kind",text:entry.kind==="flow"?"控制流":entry.kind==="call"?"调用":"定义"});
    }
    if (entry.note) actions.markdown(main.createDiv({cls:"co-flow-summary"}),entry.note);
    code(entry.note ? row : main,entry);
    const count=children.get(entry.id)?.length;
    if (count) {
      const next=control(row,"co-flow-next",count+" 项","查看子流程 · "+entry.title,()=>go(entry.id));
      setIcon(next.createSpan(),"chevron-right");
    }
    const ref=row.createEl("a",{cls:"co-flow-ref",text:label(entry.ref),attr:{
      href:entry.ref.url,target:"_blank",rel:"noopener noreferrer",title:entry.ref.path+" · 在 GitHub 打开",
    }});
    ref.onclick=e=>e.stopPropagation();
  }
  update();
}
