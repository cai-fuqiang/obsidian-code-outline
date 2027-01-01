import {setIcon,type App} from "obsidian";
import {detailEditor} from "./detail-editor";
import {colors,icons,type Style} from "./style";
import type {FormValue} from "./modal";
import {fillStatusSelect,type AnalysisStatus} from "./analysis-state";
import {kindSelector,type Kind} from "./kinds";
import {label} from "./ranges";
import type {Ref} from "./source";
import type {Placement} from "./tree";

export function nodeTextFields(fields:HTMLElement,app:App,initial:Partial<FormValue>,path:()=>string,newBlock=false){
    const field=(text:string)=>fields.createDiv("co-form-field").createEl("label",{text});
    const title = field(newBlock ? "节点标题" : "标题").createEl("input", { type: "text" });
    title.value = initial.title || "";
    title.placeholder = "根据源码自动建议";
    const note = field("简注").createEl("input", { type: "text" });
    note.value = initial.note || "";
    note.placeholder = "支持 **重点**、行内代码和 [[双向链接]]";
    const details=detailEditor(fields,app,initial.detail||"",path);
    return {title,note,details};
}

export function styleControls(fields:HTMLElement,style:Style,changed?:()=>void){
    const controls = fields.createDiv({cls:"co-style-controls"});
    for (const kind of ["color","icon"] as const) {
      const group = controls.createDiv({cls:"co-choice"});
      group.createSpan({text:kind === "color" ? "颜色" : "图标"});
      for (const [key,label] of Object.entries(kind === "color" ? colors : icons)) {
        const option = group.createEl("button",{type:"button",attr:{title:label,"aria-label":label}});
        option.dataset.choice=key;option.dataset.group=kind;
        option.setAttribute("aria-pressed",String(style[kind] === key));
        if (kind === "color") option.createSpan({cls:"co-swatch"}).dataset.color = key;
        else setIcon(option,key === "none" ? "minus" : key);
        option.onclick = () => {
          Object.assign(style,{[kind]:key});
          changed?.();
          group.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed",String(b === option)));
        };
      }
    }
    return controls;
}


export function nodeStatus(host:HTMLElement,status?:AnalysisStatus){
  const select=host.createEl("select",{cls:"co-status-select",attr:{"aria-label":"分析状态"}});
  fillStatusSelect(select,status);
  return select;
}
export function nodeType(host:HTMLElement,kind?:Kind,allowed?:readonly string[]){
  const select=kindSelector(host,kind,"co-type");
  if(allowed)for(const opt of [...select.options])if(opt.value!==kind&&!allowed.includes(opt.value))opt.remove();
  return select;
}
export function placementControls(host:HTMLElement,parent:HTMLSelectElement,
  candidates:{parentId:string;id:string;title:string;ref:Ref}[],initial?:Placement,editing=false,
  changed?:(value:Placement|undefined)=>void){
  const field=(text:string,cls:string)=>host.createDiv("co-form-field").createEl("label",{text})
    .createEl("select",{cls,attr:{"aria-label":text}});
  const position=field("插入位置","co-insert-at"),reference=field("参考节点","co-insert-ref");
  for(const [value,text] of [
    ["",editing?"保持位置，换父节点时遵循排序策略":"遵循父节点的排序策略"],
    ["auto","按源码行号"],["first","最前面"],["last","最后面"],
    ["before","指定节点之前"],["after","指定节点之后"]
  ])position.createEl("option",{text}).value=value;
  const read=():Placement|undefined=>position.value?{at:position.value as Placement["at"],ref:reference.value}:undefined;
  const refresh=(prior=reference.value)=>{
    const siblings=candidates.filter(n=>n.parentId===parent.value);
    for(const opt of [...position.options])opt.disabled=opt.value==="auto"?!parent.value:
      ["before","after"].includes(opt.value)&&!siblings.length;
    if(position.selectedOptions[0]?.disabled)position.value="";
    const relative=["before","after"].includes(position.value);
    reference.closest<HTMLElement>(".co-form-field")!.hidden=!relative;
    reference.replaceChildren();
    if(relative){
      for(const n of siblings)reference.createEl("option",{text:n.title+" · "+n.ref.path+" "+label(n.ref)}).value=n.id;
      if(siblings.some(n=>n.id===prior))reference.value=prior;
    }
  };
  position.value=initial?.at??"";
  refresh(initial?.ref);
  position.onchange=()=>{refresh();changed?.(read());};
  reference.onchange=()=>changed?.(read());
  parent.addEventListener("change",()=>refresh());
  return read;
}

export function preserveEditorPosition(panel:HTMLElement){
  const active=panel.ownerDocument.activeElement as HTMLInputElement|null;
  const name=active&&panel.contains(active)&&active.getAttribute("aria-label");
  const top=panel.scrollTop,fieldTop=active?.scrollTop,start=active?.selectionStart,end=active?.selectionEnd;
  const mode=panel.querySelector<HTMLElement>(".co-detail-body")?.dataset.mode;
  const more=panel.querySelector<HTMLDetailsElement>(".co-more-settings")?.open;
  return ()=>{
    if(mode&&mode!=="edit")panel.querySelector<HTMLButtonElement>('[data-mode="'+mode+'"]')?.click();
    const details=panel.querySelector<HTMLDetailsElement>(".co-more-settings");
    if(details&&more)details.open=true;
    const target=name&&[...panel.querySelectorAll<HTMLInputElement>("[aria-label]")].find(el=>el.getAttribute("aria-label")===name);
    if(target){
      target.focus({preventScroll:true});
      if(start!=null&&end!=null&&target.setSelectionRange)target.setSelectionRange(start,end);
      target.scrollTop=fieldTop??0;
    }
    panel.scrollTop=top;
    return !!target;
  };
}
