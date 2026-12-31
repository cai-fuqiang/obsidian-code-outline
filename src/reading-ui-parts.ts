import {versionDiff} from "./version";
import type {Patch} from "./reading-types";
import type {Ref} from "./source";

export function action(parent:HTMLElement,text:string,run:()=>void,cls=""){
  const button=parent.createEl("button",{text,cls,type:"button"});
  button.onclick=run;
  return button;
}

export function choices(parent:HTMLElement,name:string,options:[string,string][],value:string,choose:(id:string)=>void){
  const list=parent.createEl("select",{attr:{"aria-label":name}});
  for(const [id,text] of options)list.createEl("option",{text}).value=id;
  list.value=value;
  list.onchange=()=>choose(list.value);
  return list;
}

export function ask(parent:HTMLElement,message:string,confirm:string,run:()=>void){
  parent.querySelector(".co-round-ask")?.remove();
  const box=parent.createDiv("co-round-bar co-round-ask");
  box.createSpan({text:message,cls:"co-round-grow"});
  action(box,confirm,()=>{box.remove();run();},"mod-warning");
  action(box,"取消",()=>box.remove()).focus();
}

export function diff(parent:HTMLElement,patch:Patch,ref?:Ref){
  const {path,before,after,exists}=patch;
  parent.createEl("h3",{text:(exists?"更新 · ":"新建 · ")+path});
  // Reuse the bounded source diff for Markdown. Exclude common outer lines
  // first, so a small change in a large archive still gets a precise diff.
  const a=before.split("\n"),b=after.split("\n");
  let from=0,last=a.length,end=b.length;
  while(from<last&&from<end&&a[from]===b[from])from++;
  while(last>from&&end>from&&a[last-1]===b[end-1]){last--;end--;}
  const start=Math.max(1,from-1);
  const compare=ref&&before&&after?versionDiff({...ref,start,end:Math.min(last+2,a.length)},
    {...ref,start,end:Math.min(end+2,b.length)},a,b):null;
  if(!compare||compare.coarse){
    if(before)parent.createEl("pre",{text:before,cls:"co-round-remove"});
    parent.createEl("pre",{text:after,cls:"co-round-add"});
    return;
  }
  const rows=compare.rows,code=parent.createEl("pre",{cls:"co-round-diff"});
  let omitted=false;
  rows.forEach((row,i)=>{
    if(rows.slice(i-2<0?0:i-2,i+3).every(r=>r.kind==="same")){
      if(!omitted)code.createDiv({text:"    …",cls:"co-round-meta"});
      omitted=true;
      return;
    }
    omitted=false;
    const sign=row.kind==="remove"?"−":row.kind==="add"?"+":" ";
    code.createDiv({text:sign+" "+String(row.next??row.old).padStart(4)+"  "+row.text,cls:"co-round-"+row.kind});
  });
}
