import type {FieldDraft,FormValue} from "./modal";
import type {Ref} from "./source";
import {validateDeclaration,type Declaration} from "./declarations";
import {parseRange} from "./declaration-picker";
import {allocateId} from "./transfer";

export function structureEditor(form:HTMLElement,initial:Partial<FormValue>) {
  const panel=form.createDiv("co-structure-editor");
  const existing=initial.declaration;
  const input=(parent:HTMLElement,cls:string,label:string,placeholder:string)=>{
    const el=parent.createEl("input",{type:"text",cls,attr:{"aria-label":label}});
    el.placeholder=placeholder;
    return el;
  };
  if(existing?.field){
    const type=input(panel.createEl("label",{text:"字段类型"}),"co-field-type","字段类型","留空时从源码推断");
    type.value=initial.fieldType||"";
    return {panel,update:()=>{},read:(ref:Ref)=>({fieldType:type.value.trim(),declaration:{...existing,ref}})};
  }
  const name=input(panel.createEl("label",{text:"结构名"}),"co-struct-name","结构名","留空使用标题中的标识符，如 dentry");
  const prior=initial.existingFields||[];
  if(prior.length)panel.createDiv({cls:"co-parent-help",text:"已定义 "+prior.join("、")+"。编辑或删除请打开对应字段节点。"});
  const rows=panel.createDiv("co-field-drafts");
  const add=panel.createEl("button",{type:"button",cls:"co-add-field",text:"＋ 添加字段"});
  panel.createDiv({cls:"co-parent-help",text:"字段名支持点分路径，如 d_u.d_alias。行号留空时沿用整个结构的范围。"});
  const drafts=new Map<HTMLElement,{field:HTMLInputElement;type:HTMLInputElement;range:HTMLInputElement;note:HTMLInputElement}>();
  add.onclick=()=>{
    const row=rows.createDiv("co-field-draft");
    const field=input(row,"co-field-name","字段名","字段名");
    const type=input(row,"co-field-type","字段类型","类型（选填）");
    const range=input(row,"co-field-range","字段行号","行号或范围");
    const note=input(row,"co-field-note","字段说明","说明（选填）");
    const remove=row.createEl("button",{type:"button",text:"移除",attr:{"aria-label":"移除字段"}});
    drafts.set(row,{field,type,range,note});
    remove.onclick=()=>{drafts.delete(row);row.remove();add.focus();};
    field.focus();
  };
  let owner=existing;
  let manualName="";
  const update=(enabled:boolean,selected?:Declaration)=>{
    owner=existing||selected;
    panel.hidden=!enabled||!!owner?.field;
    if(!name.readOnly)manualName=name.value;
    name.value=owner?.name??manualName;
    name.readOnly=!!owner;
  };
  const read=(ref:Ref,title:string)=>{
    if(panel.hidden)return {};
    const local=/\.rs$/i.test(ref.path)?title.replace(/^(struct )?(?:\w+::)+/,"$1"):title;
    const identifier=name.value.trim()||/^(?:(?:struct|class|enum|union|interface)\s+)?([A-Za-z_]\w*)$/.exec(local)?.[1];
    if(!identifier){name.focus();throw Error("请填写结构名，例如 dentry。标题可以使用中文。");}
    const declaration=existing?{...existing,root:ref,ref}:owner||{name:identifier,root:ref,ref};
    validateDeclaration(declaration,ref);
    const fields:FieldDraft[]=[], used=new Set(prior), ids=new Set<string>();
    for(const row of drafts.values()){
      const field=row.field.value.trim();
      if(!field||used.has(field)){
        row.field.focus();
        throw Error(field?"字段名重复："+field:"请填写字段名或移除空行。");
      }
      const range=row.range.value.trim();
      const target=range?parseRange(declaration.root,range):declaration.root;
      validateDeclaration({...declaration,field,ref:target},target);
      const id=allocateId(ids);
      ids.add(id);used.add(field);
      fields.push({id,field,fieldType:row.type.value.trim(),note:row.note.value.trim(),ref:target});
    }
    return {declaration,fields};
  };
  return {panel,update,read};
}
