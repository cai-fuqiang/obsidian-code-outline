import {setIcon,type App} from "obsidian";
import {detailEditor} from "./detail-editor";
import {colors,icons,type Style} from "./style";
import type {FormValue} from "./modal";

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
