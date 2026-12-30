import {Notice} from "obsidian";
import {coversCall,definitionPlan,matchesDefinition,methodHelp} from "./definition-search";
import type {Entry} from "./formats";
import {label} from "./ranges";
import type {Ref,SourceStore} from "./source";
import {sameRevision} from "./field-access";
import {definitionTitle,type IndexedNode} from "./vault-index";

export function definitionReview(host:HTMLElement,call:Pick<Entry,"ref"|"title">){
  const row=host.createEl("label",{cls:"co-range-confirm co-recursion"});
  const box=row.createEl("input",{type:"checkbox"}),caption=row.createSpan();
  let last="";
  row.hidden=true;
  return (ref?:Ref,title="",path="",submit=false)=>{
    const key=ref&&coversCall(ref,call.ref)?JSON.stringify([ref.url,title,path]):"";
    if(key!==last){box.checked=false;last=key;}
    row.hidden=!key;
    if(!key||!ref)return true;
    caption.textContent="目标 "+title+" "+label(ref)+" 包含调用点 "+call.title+" "+label(call.ref)+"。我确认要关联到外层函数（例如递归调用）。";
    if(submit&&!box.checked){new Notice("目标包含调用点，请核对后勾选确认，或选择其他定义。");box.focus();}
    return box.checked;
  };
}

export function definitionPicker(root:HTMLElement,store:SourceStore,call:Entry,
  notes:()=>Promise<IndexedNode[]>,choose:(ref:Ref,node?:IndexedNode)=>void,live:()=>boolean){
  const tools=root.createDiv("co-repo-tools");
  const query=tools.createEl("input",{type:"text",cls:"co-repo-name",attr:{"aria-label":"查找函数名",placeholder:"函数名"}});
  const symbol=(title:string)=>title.match(/([A-Za-z_]\w*)\s*(?:\([^()]*\))?\s*$/)?.[1];
  query.value=symbol(call.title)??"";
  const filter=tools.createEl("input",{type:"text",cls:"co-repo-filter",attr:{"aria-label":"限定源码路径",placeholder:"路径包含（可选）"}});
  const start=tools.createEl("button",{type:"button",cls:"co-repo-search",text:"查找仓库定义"});
  const status=root.createDiv({cls:"co-parent-help",attr:{role:"status"}});
  const list=root.createDiv("co-repo-results");
  const more=root.createEl("button",{type:"button",cls:"co-repo-more",text:"继续查找"});
  let generation=0;
  const reset=()=>{
    generation++;list.empty();more.hidden=true;
    const local=store.local?.mapping(call.ref.repo);
    status.textContent=call.ref.repo+" · "+call.ref.sha.slice(0,8)+" · "+
      (local?local.fallback?"优先本地 Git，允许回退 GitHub":"仅本地 Git":call.ref.repo.startsWith("local:")?"请绑定本机 Git 仓库":"GitHub · 可在「配置本机 Git 仓库与编辑器」绑定本地目录");
  };
  reset();
  query.oninput=filter.oninput=reset;
  query.onkeydown=filter.onkeydown=e=>{if(e.key==="Enter"&&!e.isComposing){e.preventDefault();start.click();}};
  start.onclick=async()=>{
    const name=query.value.trim().replace(/\(\)$/,""),token=++generation;
    const active=()=>live()&&generation===token;
    list.empty();more.hidden=true;
    status.textContent="正在查找 "+name+"()…";
    try{
      const available=(await notes()).filter(n=>sameRevision(n.entry.ref,call.ref));
      if(!active())return;
      const known=available.filter(n=>symbol(n.entry.rustMethod??n.entry.title)===name).map(n=>n.entry.ref.path);
      const plan=await definitionPlan(store,call.ref,name,known,filter.value.trim());
      const draw=()=>{
        list.empty();
        const groups=new Map<string,HTMLElement>();
        const rows=plan.results.map(hit=>{
          const matches=available.filter(n=>matchesDefinition(hit,n));
          const related=plan.hint && new RegExp("\\b(?:impl|trait)\\s+"+plan.hint.type+"\\b").test(hit.owner);
          const group=hit.declaration?"声明":plan.hint?(related?plan.hint.type+" 的实现":"其他同名定义"):"函数定义";
          const rank=hit.declaration?2:!plan.hint||related?0:1;
          return {hit,matches,group,rank};
        }).sort((a,b)=>a.rank-b.rank||b.matches.length-a.matches.length||a.hit.ref.path.localeCompare(b.hit.ref.path));
        for(const {hit,matches,group} of rows){
          let section=groups.get(group);
          if(!section){
            section=list.createDiv();section.createEl("strong",{text:group});groups.set(group,section);
          }
          const row=section.createDiv("co-repo-hit");
          const detail=row.createEl("details");
          detail.createEl("summary",{text:[hit.owner,hit.qualified||name+"()",hit.ref.path].filter(Boolean).join(" · ")+" "+label(hit.ref)});
          detail.createEl("pre",{text:hit.preview+(hit.ref.end-hit.ref.start>=9?"\n…":"")});
          for(const node of matches){
            const reuse=row.createEl("button",{type:"button",text:"复用 "+definitionTitle(node.entry)+" · "+node.path+"#^"+node.entry.id,cls:"co-repo-reuse"});
            reuse.title=node.path;
            reuse.onclick=()=>choose(hit.ref,node);
          }
          if(!matches.length&&hit.needsChoice)row.createSpan({text:hit.declaration?"仅声明，请选择实现。":methodHelp});
          else if(!matches.length)row.createEl("button",{type:"button",text:"选择源码",cls:"co-repo-pick"}).onclick=()=>choose(hit.ref);
        }
      };
      const batch=async()=>{
        if(!active())return;
        more.hidden=true;
        const progress=()=>{if(active())status.textContent=plan.source+" · 已检查 "+plan.done+"/"+plan.total+" 个其他文件";};
        progress();
        await plan.more(active,progress);
        if(!active())return;
        draw();more.hidden=plan.done>=plan.total;
        status.textContent=plan.source+" · "+call.ref.sha.slice(0,8)+" · "+plan.results.length+" 个候选 · 已检查 "+plan.done+"/"+plan.total+" 个其他文件"+
          (plan.failed?" · "+plan.failed+" 个路径读取失败":"")+"。"+plan.warning+" 展开查看源码，选好后点「继续」。";
      };
      more.onclick=()=>void batch();
      await batch();
    }catch(e){if(active())status.textContent=e instanceof Error?e.message:"无法查找仓库定义。";}
  };
}
