import {CodeOutlineModal} from "./modal-base";
import {App,Notice} from "obsidian";
import {matchDeclaration,type Analysis,type ArchiveChoice} from "./archive";
import {fileRange,label} from "./ranges";
import type {Declaration} from "./declarations";
import type {Ref} from "./source";

export function parseRange(ref:Ref,text:string) {
  const match=/^L?(\d+)(?:\s*[-–]\s*L?(\d+))?$/i.exec(text.trim());
  if(!match)throw Error("请输入行号或范围，例如 12 或 12-36。");
  return fileRange(ref,Number(match[1]),Number(match[2]||match[1]));
}

// Archive and promotion share the same candidate selection and validation.
export function declarationPicker(host:HTMLElement,a:Analysis,update:(title?:string,selected?:Declaration)=>void,promote=false) {
  const {declarations,structure,ref,lines}=a;
  const panel=host.createDiv({cls:"co-declaration"});
  const select=panel.createEl("label",{text:"归档对象"}).createEl("select",{cls:"co-archive-member"});
  const option=(text:string,value:string)=>select.createEl("option",{text}).value=value;
  if(declarations.length>1||a.stored.length)option("请选择具体成员…","");
  for(const [i,d] of declarations.entries())
    option("struct "+d.name+(d.field?"."+d.field:"")+" · "+label(d.ref),String(i));
  for(const [i,d] of a.stored.entries())
    option("复用 struct "+d.name+(d.field?"."+d.field:"")+" · "+label(d.ref),"saved-"+i);
  if(!promote){
    if(!structure||a.parents.length&&!declarations.length)option(a.parents.length?"保存为分析子节点":"沿用节点类型 · 无法定位时待归类","normal");
    option("待归类 · 保留原选区","inbox");
  }
  if(lines)option("手动指定结构体与字段…","manual");
  const manual=panel.createDiv({cls:"co-decl-manual"});
  const input=(caption:string,value:string,placeholder:string)=>{
    const el=manual.createEl("label",{text:caption}).createEl("input",{type:"text"});
    el.value=value;el.placeholder=placeholder;
    return el;
  };
  const name=input("结构体名",structure?.name||"","dentry");
  const root=input("结构体范围",label(structure?.root||ref),"12-36");
  if(promote){name.disabled=true;root.disabled=true;}
  const field=input(promote?"字段路径":"字段路径 · 留空记录结构体","","d_u.d_alias");
  const range=input("字段范围",label(ref),"18-19");
  const summary=panel.createDiv({cls:"co-archive-info"});
  const preview=panel.createEl("details");
  preview.createEl("summary",{text:"查看完整定义"});
  const code=preview.createEl("pre");
  const read=():{choice:ArchiveChoice;selected?:Declaration}=>{
    const key=select.value;
    if(!key)throw Error("请先选择具体成员。");
    if(key.startsWith("saved-")){
      const d=a.stored[Number(key.slice(6))];
      return {choice:{manual:d},selected:d};
    }
    if(key==="normal")return {choice:{}};
    if(key==="inbox")return {choice:{inbox:true}};
    if(key==="manual"){
      const owner=parseRange(ref,root.value);
      const path=field.value.trim()||undefined;
      if(promote&&!path)throw Error("请指定要提升的字段。");
      const d={name:name.value.trim(),root:owner,field:path,ref:path?parseRange(ref,range.value):owner};
      return {choice:{manual:d},selected:d};
    }
    const selected=declarations[Number(key)];
    return {choice:{member:selected.field||""},selected};
  };
  const render=()=>{
    manual.hidden=select.value!=="manual";
    preview.hidden=true;summary.textContent="";
    try{
      const {selected:d}=read();
      if(!d){update();return;}
      const {existing}=matchDeclaration(a,d);
      update(d.field||"struct "+d.name,d);
      summary.textContent="struct "+d.name+" "+label(d.root)+(d.field?"  ›  "+d.field+" "+label(d.ref):"")+
        (existing?"\n已有记录 · "+existing.title+"，新说明将追加到详情":"");
      if(lines){
        preview.hidden=false;
        code.textContent=lines.slice(d.root.start-1,d.root.end).map((s,i)=>String(i+d.root.start)+"  "+s).join("\n");
      }
    }catch(e){summary.textContent=e instanceof Error?e.message:String(e);update();}
  };
  select.onchange=render;
  manual.oninput=render;
  render();
  return read;
}

export class PromoteFieldModal extends CodeOutlineModal {
  constructor(app:App,private analysis:Analysis,private save:(choice:ArchiveChoice)=>boolean,private hasNote:boolean){super(app);}
  onOpen(){
    const root=this.contentEl;
    root.addClass("co-modal");
    root.createEl("h2",{text:this.hasNote?"转为字段":"添加字段"});
    const {ref,lines}=this.analysis;
    if(lines)root.createEl("pre",{text:"L"+ref.start+"  "+lines[ref.start-1].trim()});
    const read=declarationPicker(root,this.analysis,()=>{},true);
    root.createEl("button",{type:"button",text:"保存字段",cls:"mod-cta"}).onclick=()=>{
      try{if(this.save(read().choice))this.close();}
      catch(e){new Notice(String(e));}
    };
  }
  onClose(){this.contentEl.empty();}
}
