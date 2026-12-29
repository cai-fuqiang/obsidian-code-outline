import type {Kind} from "./kinds";
import {label} from "./ranges";
import {rustClasses,type ClassDraft,type ClassMember,type RustClass} from "./rust-class";
import type {Ref} from "./source";
import {allocateId} from "./transfer";

export function classEditor(form:HTMLElement,existingTitle:string|undefined,descendants:{ref:Ref;title:string;kind?:Kind}[],refresh:()=>void){
  const panel=form.createDiv("co-class-editor");
  const toggle=panel.createEl("label");
  const split=toggle.createEl("input",{type:"checkbox",cls:"co-class-split"});
  split.checked=existingTitle===undefined;
  toggle.createSpan({text:"自动拆分为子节点"});
  const picker=panel.createEl("select",{cls:"co-class-picker",attr:{"aria-label":"要拆分的 Rust 类型"}});
  const hint=panel.createDiv({cls:"co-parent-help",attr:{"aria-live":"polite"}});
  const list=panel.createDiv("co-class-members");
  let groups:RustClass[]=[],current="",loaded=false;
  const selected=()=>groups[picker.selectedIndex];
  const key=(item:{ref:Ref;title:string;kind?:Kind})=>JSON.stringify([item.ref.url,item.kind,item.title]);
  const saved=new Set(descendants.map(key));
  const choices=new Map<HTMLInputElement,ClassMember>();
  const show=()=>{
    picker.hidden=groups.length<2;
    list.hidden=!split.checked;
    choices.clear();
    list.empty();
    const group=selected();
    if(!split.checked){hint.textContent="仅保存父节点，保留已有子节点。";return;}
    if(!group){
      hint.textContent=!loaded?"请等待源码加载，或取消自动拆分。":"未识别到完整的 Rust 类型或实现。请选到结束括号，或取消自动拆分。";
      return;
    }
    for(const member of group.members){
      const prior=saved.has(key(member));
      const row=list.createEl("label");
      const box=row.createEl("input",{type:"checkbox"});
      box.disabled=prior;
      box.checked=!prior;
      choices.set(box,member);
      const name=row.createSpan({text:member.title+(prior?"（已有）":"")});
      if(member.fields?.length)name.createEl("small",{text:member.fields.map(f=>f.field+" "+label(f.ref)).join("、")});
      row.createEl("small",{text:label(member.ref)});
    }
    hint.textContent="按源码顺序添加勾选项。已有的同名同类型、同范围成员会跳过。";
  };
  split.onchange=show;
  picker.onchange=()=>{show();refresh();};
  const update=(enabled:boolean,ref:Ref|null,lines?:string[])=>{
    panel.hidden=!enabled;
    if(!enabled)return;
    const url=ref?.url||"";
    if(current===url&&loaded===!!lines&&picker.options.length)return;
    current=url;
    loaded=!!lines;
    groups=ref&&lines?rustClasses(lines,ref):[];
    picker.empty();
    for(const group of groups){
      const option=picker.createEl("option",{text:group.name+" · "+label(group.members[0].ref)});
      if(group.name===existingTitle)option.selected=true;
    }
    show();
  };
  const read=(ref:Ref):ClassDraft[]|undefined=>{
    if(panel.hidden)return;
    if(!/\.rs$/i.test(ref.path))throw Error("Rust class 仅支持 .rs 源码。");
    if(!split.checked)return;
    if(current!==ref.url||!selected())throw Error(hint.textContent||"请先核对拆分预览。");
    const ids=new Set<string>();
    const fresh=()=>{const id=allocateId(ids);ids.add(id);return id;};
    const members:ClassDraft[]=[];
    for(const [box,member] of choices){
      if(box.checked)members.push({...member,id:fresh(),fields:member.fields?.map(field=>({...field,id:fresh()}))});
    }
    if(!members.length)throw Error("请勾选要添加的成员，或取消自动拆分。");
    return members;
  };
  return {panel,update,read,title:()=>panel.hidden?undefined:selected()?.name};
}
