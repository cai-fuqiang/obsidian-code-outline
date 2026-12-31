import {parseRange} from "./declaration-picker";
import {classRange,contains,fileRange,label,mergedRanges,rangeKey} from "./ranges";
import type {Ref} from "./source";
import type {RustClass} from "./rust-class";

// Keep the applied selection separate from an unfinished line-number edit.
export function classRanges(host:HTMLElement,apply:(ref:Ref)=>void){
  const panel=host.createDiv("co-class-ranges");
  let pending:HTMLInputElement|undefined;
  const render=(ref:Ref|null,owner?:RustClass)=>{
    panel.empty();
    pending=undefined;
    panel.hidden=!ref;
    if(!ref)return;
    const parts=ref.ranges??[ref];
    const bar=panel.createDiv("co-class-range-bar");
    bar.createEl("strong",{text:"源码范围 · "+parts.length+" 段"});
    const rows=panel.createDiv("co-class-range-rows");
    const editor=panel.createDiv("co-class-range-edit");
    const message=panel.createDiv({cls:"co-parent-help",attr:{role:"alert"}});
    const button=(row:HTMLElement,text:string,action:()=>void,cls:string)=>{
      const b=row.createEl("button",{type:"button",text,cls});
      b.onclick=action;
      return b;
    };
    const accept=(next:Ref)=>{
      if(rangeKey(next)===rangeKey(ref)){render(ref,owner);return;}
      apply(next);
    };
    const edit=(index:number)=>{
      editor.empty();
      message.textContent="";
      const part=parts[index];
      editor.createSpan({text:part?"第 "+(index+1)+" 段":"新范围"});
      const input=pending=editor.createEl("input",{type:"text",attr:{"aria-label":part?"修改第 "+(index+1)+" 段":"新范围",placeholder:"如 42-58, 76-92"}});
      input.value=part?label(part):"";
      const submit=()=>{
        try{
          const next=[...parts];
          const selected=input.value.split(/[,，、]/).map(text=>parseRange(ref,text));
          next.splice(index,part?1:0,...selected);
          accept(classRange(ref,next));
        }catch(e){message.textContent=e instanceof Error?e.message:String(e);input.focus();}
      };
      const cancel=()=>{pending=undefined;editor.empty();message.textContent="";};
      button(editor,part?"应用修改":"添加",submit,"co-class-range-apply");
      button(editor,"取消",cancel,"co-class-range-cancel");
      input.onkeydown=e=>{
        if(e.isComposing)return;
        if(e.key==="Enter"||e.key==="Escape"){
          e.preventDefault();e.stopPropagation();
          if(e.key==="Enter")submit();else cancel();
        }
      };
      input.focus();input.select();
    };
    button(bar,"＋ 添加范围",()=>edit(parts.length),"co-class-range-add");
    for(const [i,part] of parts.entries()){
      const row=rows.createDiv("co-class-range-row");
      const names=owner?.parts.filter(p=>part.start<=p.ref.start&&p.ref.end<=part.end).map(p=>p.label);
      row.createSpan({text:label(part)});
      row.createEl("small",{text:names?.join("、")||""});
      button(row,"修改",()=>edit(i),"co-class-range-modify").setAttribute("aria-label","修改 "+label(part));
      if(parts.length>1)button(row,"删除",()=>accept(classRange(ref,parts.filter((_,j)=>i!==j))),
        "co-class-range-remove").setAttribute("aria-label","删除 "+label(part));
    }
    const tools=panel.createDiv("co-class-range-tools");
    if(owner){
      const spans=mergedRanges(owner.parts.map(p=>p.ref));
      const all=classRange(ref,spans);
      if(spans.length>1&&rangeKey(all)!==rangeKey(ref))
        button(tools,"按定义分段 · 全部 "+spans.length+" 段",()=>accept(all),"co-class-range-all")
          .title="用 "+owner.name+" 在同文件的声明和实现替换当前范围";
      const rest=owner.parts.filter(p=>!contains(ref,p.ref)&&!parts.some(r=>p.ref.start<=r.end&&p.ref.end>=r.start));
      if(rest.length){
        const menu=tools.createEl("details");
        menu.createEl("summary",{text:"选择其他声明或实现 · "+rest.length+" 段"});
        for(const p of rest)button(menu,"＋ "+p.label+" · "+label(p.ref),
          ()=>accept(classRange(ref,[...parts,p.ref])),"co-class-range-include");
      }
    }
    if(ref.ranges)button(tools,"合为连续范围",()=>accept(fileRange(ref,ref.start,ref.end)),"co-class-range-join")
      .title="包含各段之间的全部源码";
  };
  return {render,pending:()=>pending};
}
