import {CodeOutlineModal} from "./modal-base";
import {App,Notice,setIcon} from "obsidian";
import type {Entry} from "./formats";
import {declaration} from "./declarations";
import {relations} from "./relations";
import {label} from "./ranges";

// Project complete child subtrees. The reader never reorders the Markdown.
export function fieldLayout<T extends {entry:Entry;depth:number}>(scope:T[]) {
  const sections:T[][]=[];
  for(const row of scope.slice(1)){
    if(row.depth===scope[0].depth+1)sections.push([]);
    sections.at(-1)!.push(row);
  }
  const fields=sections.filter(([r])=>declaration(r.entry)?.field)
    .sort(([a],[b])=>a.entry.ref.start-b.entry.ref.start);
  const other=sections.filter(([r])=>!declaration(r.entry)?.field).flat();
  const groups=new Map<string,T[][]>();
  for(const section of fields){
    const key=section[0].entry.fieldGroup||"";
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key)!.push(section);
  }
  const ordered=[...groups].sort(([a],[b])=>Number(!a)-Number(!b));
  return {fields:fields.map(([r])=>r.entry),groups:ordered,other,flat:[scope[0],...fields.flat(),...other]};
}

export function fieldDescription(entry:Entry,lines:string[]){
  const raw=lines.slice(entry.ref.start-1,entry.ref.end).join("\n").trim();
  const text=raw.replace(/\/\*[\s\S]*?\*\//g," ").replace(/\/\/[^\n]*/g," ").replace(/\s+/g," ").trim();
  const match=/^([a-zA-Z_][\w\s*]*?[\s*])([a-zA-Z_]\w*)\s*((?:\[[\w ]*\]\s*)*);$/.exec(text);
  const rust=entry.ref.path.endsWith(".rs")&&/^(?:pub(?:\([^)]*\))?\s+)?([A-Za-z_]\w*)\s*:\s*([A-Za-z_]\w*)\s*,?$/.exec(text);
  if(rust&&rust[1]===declaration(entry)?.field)return {raw,type:rust[2]};
  const type=match&&match[2]===declaration(entry)?.field?match[1].trim()+match[3].trim():undefined;
  return {raw,type};
}

export type TypeJump=(field:Entry,inferred?:string)=>void;
export function renderFieldType(host:HTMLElement,entry:Entry,jump?:TypeJump,description?:ReturnType<typeof fieldDescription>,associate?:TypeJump){
  const type=entry.fieldType||description?.type;
  const caption=type||description?.raw;
  const builtin=type&&/^(?:(?:const|volatile|unsigned|signed|short|long)\s+)*(?:void|bool|char|short|int|long|float|double|_Bool)(?:\s*[*]|\s*\[\w*\])*$/.test(type);
  const cls=host.classList.contains("co-left")&&caption?"co-outline-field-type":"";
  if(!jump||builtin){
    if(caption)host.createEl("code",{text:caption,cls}).title=description?.raw||caption;
    return;
  }
  const label="跳转到类型定义 · "+(type||declaration(entry)?.qualified);
  const button=host.createEl("button",{type:"button",cls:"co-type-jump "+cls,
    attr:{"aria-label":label,title:label+(description?.raw?"\n"+description.raw:"")}});
  if(caption)button.createEl("code",{text:caption});
  setIcon(button.createSpan(),"arrow-up-right");
  button.onclick=event=>{event.stopPropagation();jump(entry,description?.type);};
  if(associate){
    const linked=relations(entry.detail).some(r=>r.kind==="内嵌"||r.kind==="指针");
    const action=linked?"类型关系":"关联类型";
    const link=host.createEl("button",{type:"button",cls:"co-link-type",text:action,
      attr:{title:action+" · "+declaration(entry)?.qualified}});
    link.onclick=event=>{event.stopPropagation();associate(entry,description?.type);};
  }
}

export class FieldGroupModal extends CodeOutlineModal {
  constructor(app:App,private all:Entry[],private affected:Entry[],private rename:boolean,
    private save:(name:string)=>boolean){super(app);}
  onOpen(){
    const root=this.contentEl;
    root.addClass("co-modal","co-field-group-modal");
    const previous=this.affected[0].fieldGroup||"";
    root.createEl("h2",{text:this.rename?"重命名分组 · "+previous:"设置字段分组"});
    root.createDiv({cls:"co-parent-help",text:"仅修改当前结构体中的 "+this.affected.length+" 个字段"});
    const list=root.createEl("ul");
    for(const e of this.affected)list.createEl("li",{text:declaration(e)!.qualified+" · "+label(e.ref)});
    const form=root.createEl("form");
    const input=form.createEl("label",{text:this.rename?"新分组名称":"分组名称 · 留空移出分组"}).createEl("input",{type:"text"});
    input.value=previous;
    const names=new Set(this.all.map(e=>e.fieldGroup).filter(Boolean));
    if(!this.rename){
      const choices=form.createDiv({cls:"co-group-options"});
      for(const name of [...names,""])if(name!==undefined&&name!==previous){
        choices.createEl("button",{type:"button",text:name||"移出分组"}).onclick=()=>{input.value=name;input.focus();};
      }
    }
    const actions=form.createDiv({cls:"co-form-actions"});
    actions.createEl("button",{type:"button",text:"取消"}).onclick=()=>this.close();
    actions.createEl("button",{type:"submit",text:this.rename?"确认重命名":"保存分组",cls:"mod-cta"});
    form.onsubmit=e=>{
      e.preventDefault();
      const next=input.value.trim();
      if(this.rename&&(!next||names.has(next)&&next!==previous)){new Notice("请使用非空且未占用的分组名。");return;}
      if(next===previous||this.save(next))this.close();
    };
    input.select();
  }
  onClose(){this.contentEl.empty();}
}
