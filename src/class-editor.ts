import {classRanges} from "./class-ranges";
import type {Entry} from "./formats";
import {declaration} from "./declarations";
import {contains,expanded,fileRange,label,sameFile,rangeKey} from "./ranges";
import {legacyRustName,modulePath,rustSourceRoot} from "./rust-titles";
import {rustClassPlan} from "./definition-search";
import {rustClasses,type ClassDraft,type ClassMember,type RustClass} from "./rust-class";
import type {Ref,SourceStore} from "./source";
import {allocateId} from "./transfer";

function copyPart(host:HTMLElement,ref:Ref,text:string){
  const copy=host.createEl("button",{type:"button",text,attr:{title:"复制永久链接 · "+ref.url}});
  copy.onclick=async()=>{
    try{await navigator.clipboard.writeText(ref.url);copy.textContent="已复制 · "+text;}
    catch{host.createDiv({text:ref.url});}
  };
}

function otherFiles(host:HTMLElement,store:SourceStore,group:RustClass,live:()=>boolean){
  const ref=group.ref,prefix=modulePath(ref.path)?.split("::")[0];
  if(!prefix||!group.name.startsWith(prefix+"::"))return;
  const search=host.createEl("button",{type:"button",text:"查找其他文件的实现"});
  const status=host.createDiv({cls:"co-parent-help",attr:{role:"status"}});
  const results=host.createDiv("co-class-results");
  let plan:Awaited<ReturnType<typeof rustClassPlan>>|undefined;
  search.onclick=async()=>{
    if(search.disabled||!live())return;
    search.disabled=true;
    status.textContent="正在查找 "+group.name+" · "+ref.sha.slice(0,8);
    try{
      plan??=await rustClassPlan(store,ref,group.name);
      const batch=plan;
      const progress=()=>batch.source+" · 已检查 "+batch.done+"/"+batch.total+" 个文件";
      await batch.more(live,()=>{if(live())status.textContent=progress();});
      if(!live())return;
      status.textContent=progress()+" · 找到 "+batch.results.length+" 段"+
        (batch.failed?" · "+batch.failed+" 个文件读取失败":"")+"。"+batch.warning;
      search.hidden=batch.done>=batch.total;
      search.textContent="继续查找";
      results.empty();
      for(const hit of batch.results.sort((a,b)=>a.ref.path.localeCompare(b.ref.path)||a.ref.start-b.ref.start)){
        const row=results.createDiv();
        const path=hit.ref.path.slice(rustSourceRoot(ref.path).length+1);
        row.createEl("strong",{text:hit.label+" · "+path+" "+label(hit.ref)});
        if(hit.methods.length)row.createDiv({text:hit.methods.join("、")});
        copyPart(row,hit.ref,"复制永久链接");
      }
    }catch(e){if(live())status.textContent=e instanceof Error?e.message:String(e);}
    finally{search.disabled=false;}
  };
}

export function classEditor(form:HTMLElement,store:SourceStore,existing:{title:string;ref:Ref}|undefined,descendants:Entry[],refresh:()=>void,
  extend:(from:string,next:Ref)=>boolean){
  const existingTitle=existing?.title;
  const panel=form.createDiv("co-class-editor");
  const ranges=classRanges(panel,next=>{
    const name=selected()?.name??locked;
    if(name)preferred={url:rangeKey(next),name};
    if(!extend(current,next))preferred=undefined;
  });
  const toggle=panel.createEl("label");
  const split=toggle.createEl("input",{type:"checkbox",cls:"co-class-split"});
  split.checked=existingTitle===undefined;
  toggle.createSpan({text:"自动拆分为子节点"});
  const picker=panel.createEl("select",{cls:"co-class-picker",attr:{"aria-label":"要拆分的 Rust 类型"}});
  const hint=panel.createDiv({cls:"co-parent-help",attr:{"aria-live":"polite"}});
  const related=panel.createDiv("co-class-related");
  const list=panel.createDiv("co-class-members");
  const search=panel.createDiv("co-class-related");
  let groups:RustClass[]=[],all:RustClass[]=[],selection:Ref|null=null,current="",loaded=false;
  let preferred:{url:string;name:string}|undefined,locked:string|undefined,conflict="";
  let role:"trait"|"impl"|undefined;
  const selected=()=>groups[picker.selectedIndex];
  const saved=new Map<string,Entry[]>();
  for(const e of descendants){
    const prior=saved.get(e.ref.url)??[];
    prior.push(e);saved.set(e.ref.url,prior);
  }
  const structures=descendants.filter(e=>declaration(e)?.field==="");
  const unchecked=new Set<string>();
  const choices=new Map<HTMLInputElement,ClassMember>();
  const show=()=>{
    picker.hidden=groups.length<2;
    list.hidden=!split.checked;
    choices.clear();
    list.empty();
    related.empty();
    search.empty();
    const group=selected();
    const owner=all.find(g=>g.name===(group?.name??locked));
    ranges.render(role?null:selection,owner);
    if(group&&!role){
      const host=search.createDiv();
      otherFiles(host,store,group,()=>host.isConnected&&!panel.hidden&&selected()===group);
    }
    if(!split.checked){hint.textContent="仅保存父节点，保留已有子节点。";return;}
    const offer=(owner:RustClass,ref:Ref,text:string)=>{
      const from=current;
      const next=expanded(selection!,ref);
      const button=related.createEl("button",{type:"button",text:text+" · "+label(next)});
      button.onclick=()=>{
        preferred={url:rangeKey(next),name:owner.name};
        if(!extend(from,next))preferred=undefined;
      };
    };
    if(!group){
      if(conflict){hint.textContent=conflict;return;}
      hint.textContent=!loaded?"请等待源码加载，或取消自动拆分。":"未识别到完整的 Rust 类型或实现。请选到结束括号，或取消自动拆分。";
      if(selection)for(const owner of all)for(const part of owner.parts){
        if(part.members.length&&contains(part.ref,selection))offer(owner,part.ref,"选取完整 "+part.label);
      }
      if(related.childElementCount)hint.textContent="未识别到完整选区。可扩展到下列声明或实现，再勾选需要的成员。";
      return;
    }
    if(!role&&owner&&owner.parts.some(p=>!contains(selection!,p.ref))){
      const rest=owner.parts.filter(p=>!contains(selection!,p.ref));
      if(!selection?.ranges)offer(owner,owner.ref,"扩展到同文件全部定义和实现");
      const details=related.createEl("details");
      details.createEl("summary",{text:"同文件另有 "+rest.length+" 段 · 复制链接单独归档"});
      for(const p of rest)copyPart(details,p.ref,p.label+" "+label(p.ref));
    }
    const headers=new Map(group.parts.map(p=>[p.members[0],p]));
    for(const member of group.members){
      const part=headers.get(member);
      if(part)list.createDiv({cls:"co-class-part",text:part.label+" · "+label(part.ref)});
      const prior=saved.get(member.ref.url)?.some(e=>e.kind===member.kind&&
        (member.kind==="function"?e.rustMethod===member.method?.qualified:legacyRustName(e.title,member.title,e.ref.path)))||
        (!!member.declaration&&structures.some(e=>declaration(e)?.name===member.declaration?.name&&
          sameFile(e.ref,member.ref)&&e.ref.start<=member.ref.end&&e.ref.end>=member.ref.start));
      const row=list.createEl("label");
      const box=row.createEl("input",{type:"checkbox"});
      box.disabled=prior;
      const key=member.ref.url+" "+member.title;
      box.checked=!prior&&!unchecked.has(key);
      box.onchange=()=>{if(box.checked)unchecked.delete(key);else unchecked.add(key);};
      choices.set(box,member);
      const name=row.createSpan({text:member.title+(prior?"（已有）":"")});
      if(member.fields?.length)name.createEl("small",{text:member.fields.map(f=>f.field+" "+label(f.ref)).join("、")});
      row.createEl("small",{text:label(member.ref)});
    }
    hint.textContent=role&&!choices.size?"此段没有可拆分的成员，可直接保存。":"按源码顺序添加勾选项。已记录的声明和方法会跳过。";
  };
  split.onchange=show;
  picker.onchange=()=>{show();refresh();};
  const update=(enabled:boolean,ref:Ref|null,lines?:string[],nextRole?:"trait"|"impl")=>{
    if(role!==nextRole){current="";role=nextRole;}
    panel.hidden=!enabled;
    if(!enabled)return;
    const url=ref?rangeKey(ref):"";
    if(current===url&&loaded===!!lines&&picker.options.length)return;
    current=url;
    loaded=!!lines;
    selection=ref;
    all=ref&&lines?.length&&ref.end<=lines.length?rustClasses(lines,fileRange(ref,1,lines.length)):[];
    groups=[];
    if(ref)for(const owner of all){
      const parts=owner.parts.filter(p=>contains(ref,p.ref));
      const members=parts.flatMap(p=>p.members);
      if(role?parts.length===1&&parts[0].role===role&&parts[0].ref.url===ref.url:members.length)groups.push({...owner,parts,members});
    }
    groups.sort((a,b)=>a.parts[0].ref.start-b.parts[0].ref.start);
    conflict="";locked=undefined;
    if(existing&&ref&&loaded){
      // The selection can be expanded, but it cannot change the owning type.
      const original=all.filter(g=>g.parts.some(p=>contains(existing.ref,p.ref)));
      const exact=original.filter(g=>g.name===existing.title);
      const named=exact.length?exact:original.filter(g=>legacyRustName(existing.title,g.name,ref.path));
      const owners=new Set<string>();
      for(const g of original)for(const m of g.members){
        if(saved.get(m.ref.url)?.some(e=>e.kind===m.kind&&
          (m.method?e.rustMethod===m.method.qualified:legacyRustName(e.title,m.title,ref.path))))owners.add(g.name);
      }
      if(named.length===1)owners.add(named[0].name);
      if(!owners.size&&original.length===1)owners.add(original[0].name);
      if(owners.size===1)locked=[...owners][0];
      groups=groups.filter(g=>g.name===locked);
      if(!groups.length)conflict="无法核对原 Class 的唯一归属。请保留原范围，在「Rust 成员与归属」中检查。";
    }
    picker.empty();
    const target=preferred?.url===url?preferred.name:existingTitle;
    if(loaded)preferred=undefined;
    const prior=target&&groups.filter(g=>legacyRustName(target,g.name,g.ref.path));
    for(const group of groups){
      const option=picker.createEl("option",{text:group.name+" · "+label(group.parts[0].ref)});
      if(group.name===target||prior&&prior.length===1&&group===prior[0])option.selected=true;
    }
    show();
  };
  const read=(ref:Ref):ClassDraft[]|undefined=>{
    if(panel.hidden)return;
    if(!/\.rs$/i.test(ref.path))throw Error("Rust class 仅支持 .rs 源码。");
    if(ranges.pending())throw Error("请先应用或取消正在编辑的范围。");
    if(!split.checked)return;
    if(current!==rangeKey(ref)||!selected())throw Error(hint.textContent||"请先核对拆分预览。");
    if(existing&&selected().name!==locked)throw Error("成员与原 Class 不匹配。");
    const ids=new Set<string>();
    const fresh=()=>{const id=allocateId(ids);ids.add(id);return id;};
    const members:ClassDraft[]=[];
    for(const [box,member] of choices){
      if(box.checked)members.push({...member,id:fresh(),fields:member.fields?.map(field=>({...field,id:fresh()}))});
    }
    if(!members.length&&role&&[...choices.keys()].every(box=>box.disabled))return;
    if(!members.length)throw Error("请勾选要添加的成员，或取消自动拆分。");
    return members;
  };
  return {panel,update,read,pending:ranges.pending,title:()=>panel.hidden?undefined:role?selected()?.parts[0]?.info?.header:selected()?.name};
}
