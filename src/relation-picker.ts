import {symbolTarget} from "./symbols";
import {declaration} from "./declarations";
import {sameRevision} from "./field-access";
import {typeName} from "./field-type";
import {kinds} from "./kinds";
import {label} from "./ranges";
import {nodeKey} from "./reference-catalog";
import {searchNodes,type IndexedNode} from "./vault-index";

export function relationPicker(form:HTMLElement,source:IndexedNode,nodes:IndexedNode[],kind:HTMLSelectElement,
  changed:(target?:IndexedNode)=>void,inferred?:string){
  const e=source.entry,field=declaration(e)?.field;
  const hint=typeName(e.fieldType||inferred||e.title);
  const input=form.createEl("label",{text:"搜索目标节点"}).createEl("input",{type:"search"});
  input.placeholder="输入名称、源码路径或行号";
  const info=form.createDiv("co-relation-info");
  const count=info.createSpan({attr:{"aria-live":"polite"}});
  const scope=info.createEl("button",{type:"button"});
  const list=form.createDiv("co-quick-picks");
  const available=nodes.filter(n=>!n.shared&&!n.duplicateId&&!n.entry.unsafeMetadata&&nodeKey(n)!==nodeKey(source));
  const definitions=available.filter(n=>sameRevision(n.entry.ref,e.ref)&&declaration(n.entry)?.field==="");
  const isType=()=>!!field&&(kind.value==="内嵌"||kind.value==="指针");
  const pageSize=5;
  let all=false,limit=pageSize,choice:IndexedNode|undefined;
  const sourceLabel=(n:IndexedNode)=>n.entry.ref.repo+" · "+n.entry.ref.path+" · "+label(n.entry.ref)+" · "+n.entry.ref.sha.slice(0,8);
  function render(){
    const symbol=symbolTarget(kind.value),narrow=isType()&&!all,q=input.value.trim().toLowerCase();
    const terms=q.split(/\s+/);
    const pool=symbol?available.filter(n=>n.entry.kind===symbol&&(all||sameRevision(n.entry.ref,e.ref))):
      narrow?definitions:kind.value==="条件实现"?available.filter(n=>n.entry.kind==="function"):available;
    const matches=narrow?pool.filter(n=>{
      const text=[declaration(n.entry)?.name,n.entry.title,sourceLabel(n),n.entry.id].join(" ").toLowerCase();
      return terms.every(t=>text.includes(t));
    }):searchNodes(pool,q);
    const ranked=matches.map(n=>{
      const d=declaration(n.entry),title=n.entry.title.toLowerCase(),name=d?.qualified.toLowerCase()||title;
      const same=sameRevision(n.entry.ref,e.ref);
      const exact=narrow&&!!hint&&d?.name===hint;
      const rank=(q&&(name===q||title===q)?32:q&&(name.startsWith(q)||title.startsWith(q))?16:0)
        +(exact?8:0)+(same?4:0)+(n.entry.ref.path===e.ref.path?2:0)+(d?.field===""?1:0);
      return {n,d,exact,same,rank};
    }).sort((a,b)=>Number(b.n===choice)-Number(a.n===choice)||b.rank-a.rank);
    const preferred=!q&&limit===pageSize?ranked.filter(r=>r.exact):[];
    const shown=(preferred.length?preferred:ranked).slice(0,limit);
    const range=symbol?(all?"所有版本的":"同仓库、同提交的")+kinds[symbol].label:narrow?"同仓库、同提交的类型定义":"可选目标";
    count.textContent=range+" · "+(preferred.length?"同名 "+preferred.length+" 项":matches.length+" 项");
    scope.hidden=!isType()&&!symbol;
    scope.textContent=symbol?(all?"只看同仓库、同提交":"包含其他仓库和提交"):narrow?"搜索全部节点":"只看同版本类型定义";
    list.empty();
    if(!shown.length)list.createDiv({cls:"co-parent-help",text:symbol?
      "没有匹配的"+kinds[symbol].label+"。请更换搜索词，或先将定义保存为「"+kinds[symbol].label+"」。":narrow?
      "没有匹配的类型定义。请检查名称，或先将定义保存为同一提交的「数据结构」。":"没有匹配的目标，请更换搜索词。"});
    for(const {n,d,exact,same} of shown){
      const row=list.createEl("button",{type:"button",cls:"co-quick-pick",attr:{"aria-pressed":String(n===choice)}});
      const tag=d?.field?"字段":d?"类型定义":n.entry.kind?kinds[n.entry.kind].label:"普通节点";
      row.createEl("strong",{text:(exact?"同名定义 · ":tag+" · ")+(d?.qualified||n.entry.title)});
      row.createSpan({text:sourceLabel(n)+(same?"":" · 其他仓库或提交")});
      row.createSpan({text:(d&&d.qualified!==n.entry.title?n.entry.title+" · ":"")+n.path});
      if(n.entry.note)row.createSpan({cls:"co-relation-note",text:n.entry.note});
      if(isType()&&!definitions.includes(n))row.createSpan({text:"仅记录关系，字段的 ↗ 无法跳转到此节点。"});
      row.onclick=()=>{
        choice=n;
        for(const item of list.querySelectorAll(".co-quick-pick"))item.setAttribute("aria-pressed",String(item===row));
        changed(choice);
      };
    }
    if(shown.length<ranked.length){
      const more=list.createEl("button",{type:"button",cls:"co-relation-more",text:"再显示 "+Math.min(10,ranked.length-shown.length)+" 项"});
      more.onclick=()=>{limit=shown.length+10;render();};
    }
    changed(choice);
  }
  function reset(target?:IndexedNode,query=""){
    const required=symbolTarget(kind.value);
    choice=target&&available.includes(target)&&(!required||target.entry.kind===required)?target:undefined;
    all=!!choice&&(required?!sameRevision(choice.entry.ref,e.ref):!definitions.includes(choice));
    input.value=choice?(declaration(choice.entry)?.qualified||choice.entry.title):query;
    limit=pageSize;list.scrollTop=0;
    render();
  }
  const filter=()=>{choice=undefined;limit=pageSize;list.scrollTop=0;render();};
  input.oninput=filter;
  input.onkeydown=event=>{
    if(event.isComposing||event.key!=="Enter")return;
    event.preventDefault();
    const first=list.querySelector<HTMLButtonElement>(".co-quick-pick");
    first?.focus();
  };
  scope.onclick=()=>{all=!all;filter();input.focus();};
  reset();
  return {reset,isType,query:()=>input.value,focus:()=>input.focus(),target:()=>choice};
}
