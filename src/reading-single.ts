import {supplementFields} from "./reading-rebase";
import {Notice} from "obsidian";
import {statusLabel} from "./analysis-state";
import {kindStyle,type Kind} from "./kinds";
import {typedTitle} from "./node-title";
import {renderStructure} from "./reading-structure";
import {middleChain} from "./reading-batch";
import {nodeTextFields,styleControls,preserveEditorPosition,nodeStatus,nodeType,placementControls} from "./node-controls";
import {renderPreview,type PreviewPosition} from "./preview";
import {contains,fileRange,label} from "./ranges";
import {keys as textKeys,childInput,fields,siblingImpact,conflicts} from "./reading-node";
import type {ReadingSession} from "./reading-session";
import type {Edit,NodeInput,Suggestion} from "./reading-types";
import {initial} from "./reading-v2";
import {action,choices,ask} from "./reading-ui-parts";
import type {ReadingRows,Row} from "./reading-ui-rows";
import {parseRef,type Ref} from "./source";
import {flowAt} from "./structure";

type Exit="judge"|"back"|"prev"|"next"|"add"|"advance"|"only"|"all"|"later"|"ignore";
type Actions={queue:Row[];context:Map<string,{ref:Ref;position:PreviewPosition}>;persist:()=>Promise<void>;leave:(op:Exit)=>void};
const pathOf=(s:Suggestion,id:string)=>{
  const names:string[]=[];
  for(let n=s.analysis?.tree.byId.get(id);n;n=n.parent)names.unshift(n.entry.title);
  return names.join(" › ");
};

export function singleReview(host:HTMLElement,session:ReadingSession,model:ReadingRows,row:Row,actions:Actions){
  const {p}=model,{item,ids}=row;
  const originals=ids.map(id=>model.byId.get(id)!.item);
  const refs=originals.flatMap(i=>parseRef(i.url??"")??[]);
  const original=refs.length>1?fileRange(refs[0],Math.min(...refs.map(r=>r.start)),Math.max(...refs.map(r=>r.end))):refs[0];
  const edit:Edit=structuredClone(model.edit(row));
  const originalText=ids.map(id=>model.byId.get(id)!.item.text).join("\n\n");
  const raw=edit.text??originalText;
  let input:NodeInput=edit.node?structuredClone(edit.node):childInput(raw,item.kind==="question");
  let viewport:(()=>PreviewPosition)|undefined;
  const contextKey=(r:Ref)=>r.url.split("#")[0]+"#"+(row.result?.group??"");
  const remember=()=>{if(viewport&&ref)actions.context.set(contextKey(ref),{ref,position:viewport()});};
  const undo:NonNullable<NodeInput["middles"]>[] = [],redo:typeof undo=[];
  function setParents(chain:NonNullable<NodeInput["middles"]>,history=true){
    if(history){undo.push(structuredClone(middleChain(input)));redo.length=0;}
    input.middles=chain;delete input.middle;input.placement=undefined;picking=false;
    touch("middles");save();render();
  }
  const suggested=!edit.node||edit.adopted===false;
  const touch=(...names:string[])=>{edit.touched=[...new Set([...(edit.touched??[]),...names])];};
  let manual=!!input.title&&(!suggested||!!edit.touched?.includes("title")),ref=ids.length>1?model.span(ids.map(id=>model.byId.get(id)!)):row.ref,s:Suggestion|undefined,revision=0,disposed=false,picking=false;
  let sourceDispose:(()=>void)|undefined,fieldDispose:(()=>void)|undefined;
  let lines:string[]|undefined,problem="",first=!edit.node,version=0;
  const root=host.createDiv("co-modal co-node-editor co-single");
  const header=root.createDiv("co-round-bar co-editor-header");
  const visible=actions.queue;
  const index=visible.indexOf(row);
  const leave=(op:Exit)=>{
    if(["add","advance","only"].includes(op)||op==="all"&&model.selected(row)){
      if(problem||!ref||!s?.target){new Notice(problem||"请先核对源码和归属。");return;}
      if(edit.mode==="line"&&(!input.note.trim()||input.detail||input.title)){
        new Notice("行批注只保存一句简注，请将标题和详情移入节点。");return;
      }
      if(edit.mode==="line")edit.text=input.note;
      if(model.check(row)){new Notice("请先核对旧稿。");return;}
      edit.adopted=true;
      if(!edit.path&&s.paths.length===1)edit.path=s.path;
      save();
    }
    if(op==="later"||op==="ignore")p.edits[ids[0]]={...model.edit(row),state:op==="later"?"later":"ignored"};
    actions.leave(op);
  };
  action(header,"‹ 返回待审",()=>leave("back"));
  header.createEl("strong",{text:"审核节点 · #"+item.seq,cls:"co-round-grow"});
  header.createSpan({text:(index+1)+" / "+visible.length});
  action(header,"上一条",()=>leave("prev")).disabled=index<=0;
  action(header,"下一条",()=>leave("next")).disabled=index>=visible.length-1;
  action(header,"下一条待判断",()=>leave("judge")).disabled=!visible.some(r=>r!==row&&!model.selected(r)&&!model.safe(r));
  const originalBox=root.createEl("details",{cls:"co-single-raw"});
  originalBox.createEl("summary",{text:"原稿 · "+originalText.split("\n")[0]});
  originalBox.createDiv({text:originalText+"\n"+originals.map(i=>i.url||i.file).join("\n"),cls:"co-round-text"});
  originalBox.ontoggle=async()=>{
    if(!originalBox.open||originalBox.dataset.loaded)return;
    originalBox.dataset.loaded="true";
    try{
      for(const id of ids){
        const source=model.byId.get(id)!.item;
        const history=await source.readHistory?.()??source.history??[];
        if(disposed)return;
        for(const text of history)originalBox.createEl("pre",{text});
      }
    }catch(e){originalBox.createDiv({cls:"co-round-warning",text:String(e)});}
  };
  if(item.record&&ids.length===1)action(originalBox,"恢复 Nvim 原稿",()=>ask(originalBox,"放弃本条的审核调整并移出待写入？","恢复原稿",()=>{
    p.edits[item.id]=initial(item.record!,model.data.receipts);
    model.select([row],false);actions.leave("back");
  }));
  const body=root.createDiv("co-editor-body"),source=body.createDiv("co-editor-source");
  const pathBar=root.createDiv("co-round-bar co-single-path");
  body.before(pathBar);
  const where=source.createDiv("co-round-bar co-single-url");
  const url=where.createEl("input",{type:"text",value:ref?.url??"",cls:"co-round-grow",attr:{"aria-label":"核对永久链接",placeholder:"粘贴固定提交链接"}});
  action(where,"核对永久链接",()=>{
    const next=parseRef(url.value.trim());
    if(!next){new Notice("请粘贴包含完整提交与行号的链接。");return;}
    changeRange(next,true);
  });
  action(where,"恢复原选区",()=>{if(original)changeRange(original,true);}).disabled=!original;
  const preview=source.createDiv("co-form-preview");
  const tools=source.createDiv("co-round-bar co-single-tools");
  tools.tabIndex=0;
  const panel=body.createDiv("co-editor-fields");
  const destination=panel.createDiv(),controls=panel.createDiv(),effects=panel.createDiv();
  const result=source.createDiv("co-single-tree");
  let treeTimer:number|undefined;
  const paint=()=>{
    if(!ref||!s?.analysis||disposed)return;
    try{renderStructure(result,model,row,{...edit,node:input,text:edit.mode==="line"?input.note:raw},ref,s);}
    catch(e){result.textContent="暂时无法生成结构预览 · "+String(e);}
  };
  const footer=root.createDiv("co-round-bar co-round-foot");
  const indicator=footer.createSpan({cls:"co-round-grow",text:(suggested?"建议 · 尚未采用":"本机审核稿")+" · 已选 "+p.selected.length+" 条"});
  function save(){
    if(suggested&&edit.adopted===undefined)edit.adopted=false;
    edit.node=input;
    if(edit.mode==="line")edit.text=input.note;
    // Keep a detached snapshot. Source analysis and title suggestions may
    // finish after the keystroke that scheduled this save.
    p.edits[ids[0]]=structuredClone(edit);
    const token=++version;
    indicator.textContent="暂存中…";
    void actions.persist().then(()=>{
      if(version===token)indicator.textContent="已暂存到本机 · 已选 "+p.selected.length+" 条";
    },e=>{indicator.textContent="暂存失败 · "+String(e);});
  }
  action(footer,"暂留",()=>leave("later"));
  action(footer,"忽略",()=>leave("ignore"));
  action(footer,"加入待写入",()=>leave("add"));
  action(footer,"加入并下一条",()=>leave("advance"),"mod-cta");
  action(footer,ids.length>1?"仅预览本合并组":"仅预览本条",()=>leave("only"));
  if(p.selected.some(id=>!ids.includes(id)))action(footer,"预览已选",()=>leave("all"));
  if(item.recovery)originalBox.before(root.createDiv({cls:"co-round-warning",text:item.recovery}));
  if(model.check(row))action(header,item.recovery?"已核对原稿，仅处理行文字":"已核对旧稿与笔记",()=>{
    for(const id of ids)p.edits[id]={...p.edits[id],reviewed:true};
    edit.reviewed=true;save();render();
  });
  function summary(){
    effects.empty();window.clearTimeout(treeTimer);
    if(!s?.analysis)result.empty();
    else if(p.selected.length>25)treeTimer=window.setTimeout(paint,140);
    else paint();
    const a=s?.analysis,target=edit.target??s?.target??"",owner=a?.tree.byId.get(target);
    const issue=(message:string,block=true)=>{
      if(block)problem=message;
      effects.createDiv({cls:"co-round-warning",text:message});
    };
    problem="";
    if(edit.recheck){
      issue(edit.recheck);
      const prior=edit.prior;
      if(prior){
        const old=effects.createEl("details");
        old.createEl("summary",{text:"查看上次审核稿与归属"});
        old.createEl("pre",{text:[prior.path,prior.target,prior.url,prior.text,prior.node?.title,prior.node?.note,
          prior.node?.detail,prior.node?.kind,prior.node?.status].filter(Boolean).join("\n")});
      }
      if(s?.path&&s.target)action(effects,"已核对新位置与归属",()=>{
        edit.path=s!.path;delete edit.recheck;save();summary();
      });
    }
    if(edit.incoming)for(const [field,value] of Object.entries(edit.incoming)){
      const k=field as keyof typeof edit.incoming;
      const name=({title:"标题",note:"简注",detail:"详情",status:"状态",kind:"类型"})[k];
      issue("新修订与审核稿同时修改了"+name);
      effects.createEl("pre",{text:"Nvim  "+value+"\n审核稿  "+input[k]});
      const choose=(accept:boolean)=>{
        if(accept)Object.assign(input,{[k]:value});
        delete edit.incoming![k];
        if(!Object.keys(edit.incoming!).length)delete edit.incoming;
        save();render();
      };
      action(effects,"采用 Nvim "+name,()=>choose(true));
      action(effects,"保留审核稿"+name,()=>choose(false));
    }
    if(suggested&&edit.adopted!==true){
      const hint=effects.createDiv({cls:"co-parent-help",text:"当前为建议。加入或预览本条时采用。"});
      action(hint,"采用建议",()=>{edit.adopted=true;save();summary();});
    }
    if(input.parentRecord)treeParent();
    function treeParent(){
      const parent=model.byId.get(input.parentRecord!);
      if(!parent?.ref||!ref||!contains(parent.ref,ref)||model.state(parent)!=="未处理")issue("拟建父级缺失或越界，请重新选择。");
    }
    if(!s?.target||!a||!ref){issue(s?.reason||item.reason||"正在核对位置…");return;}
    if(s.reason)issue(s.reason,false);
    if(s.paths.length>1&&!edit.path)issue("请选择目标笔记。");
    if(original&&!item.record?.targetRef&&!contains(ref,original)&&!input.relocated){
      issue("当前范围不含完整原选区 "+label(original));
      action(effects,"确认改挂到 "+label(ref),()=>{input.relocated=true;save();summary();});
    }
    if(input.parentRecord)effects.createDiv({cls:"co-parent-help",text:"本条将同时加入必要父级 #"+model.byId.get(input.parentRecord)?.item.seq});
    for(const m of middleChain(input)){
      const outer=parseRef(m.url);
      if(!outer||!contains(outer,ref)||contains(ref,outer))issue("中间父级需要严格包含当前选区。");
    }
    if(edit.mode==="update"&&owner){
      const now=fields(owner.entry,input.line);
      for(const k of conflicts(input,now)){
        issue("冲突 · "+({title:"标题",note:"简注",detail:"详情",status:"状态"})[k]);
        effects.createEl("pre",{text:"原值  "+input.base![k]+"\n草稿  "+input[k]+"\n正式  "+now[k]});
        const resolve=(keep:boolean)=>{
          if(keep)Object.assign(input,{[k]:now[k]});
          Object.assign(input.base!,{[k]:now[k]});save();render();
        };
        action(effects,"保留正式",()=>resolve(true));
        action(effects,"采用编辑值",()=>resolve(false));
      }
      const changes=textKeys.filter(k=>input[k]!==input.base![k]&&input[k]!==now[k]);
      for(const key of changes){
        const label=({title:"标题",note:"简注",detail:"详情",status:"理解状态"})[key];
        const value=(v:string)=>v||"（空）";
        effects.createDiv({text:label+" · "+value(now[key])+" → "+value(input[key]),cls:"co-round-text co-field-diff"});
      }
      if(!changes.length&&!problem)action(effects,"内容已存在，仅标记已核对",()=>leave("only"));

      return;
    }
    if(edit.mode==="line"){
      if(ref.start!==ref.end)issue("行批注只能选择一行。");
      const old=owner?.entry.lineNotes.get(ref.start);
      effects.createDiv({text:label(ref)+"  "+[old,input.note].filter(Boolean).join(" · ")+" · 理解状态仅本机保留"});
      return;
    }
    if(a.sameRange.length){
      issue("这里已有「"+a.sameRange.map(e=>e.title).join("、")+"」，请补充已有节点。");
      for(const e of a.sameRange)action(effects,"补充「"+e.title+"」",()=>supplement(e.id));
    }
    if(input.kind==="function"&&!a.fn&&target==="@pending"&&input.manualDefinition!==ref.url){
      issue("未识别函数边界，请核对完整范围。");
      action(effects,"已人工核对完整函数",()=>{input.manualDefinition=ref!.url;save();void resolve();});
    }
    if(target==="@function"&&a.fn&&contains(ref,a.fn.ref)!==(input.kind==="function"))issue("请选择完整函数作为函数定义，或缩小子节点范围。");
    if(owner){
      const {peers,conflict}=siblingImpact(a.tree,target,ref);
      if(conflict)issue("与「"+conflict.entry.title+"」"+label(conflict.entry.ref)+" 冲突，请调整范围或归属。");
      else if(peers.length&&JSON.stringify(input.wrap)!==JSON.stringify(peers.map(n=>n.entry.id))){
        issue("将移入 "+peers.map(n=>n.entry.title+" "+label(n.entry.ref)).join("、"));
        action(effects,"确认包裹",()=>{input.wrap=peers.map(n=>n.entry.id);input.placement=undefined;save();summary();});
      }
    }
  }
  function setKind(kind:Kind|""){
    if(input.base){new Notice("补充已有节点时保留原类型。");return;}
    edit.mode="block";edit.adopted=true;touch("kind","mode");input.kind=kind;input.style=kindStyle(kind||undefined);
    if(ref&&lines){
      if(kind==="flow"&&ref.start===ref.end){
        const flow=flowAt(lines,ref.start,ref.path);
        if(flow){
          if(!manual)input.title=flow.title;
          changeRange(fileRange(ref,ref.start,flow.end),true);return;
        }
      }
      if(kind==="call"){
        const name=typedTitle(lines,ref,kind);
        if(name&&!manual)input.title=name;
      }
    }
    save();render();
  }
  const keys:Record<string,()=>void>={b:()=>setKind("block"),f:()=>setKind("flow"),c:()=>setKind("call"),n:()=>{
    if(input.base)return;
    edit.mode="line";edit.adopted=true;touch("mode");if(!manual)input.title="";save();render();
  }};
  for(const [key,name] of Object.entries({b:"逻辑块",f:"控制流",c:"函数调用",n:"行批注"}))
    action(tools,name,keys[key]).title=key.toUpperCase();
  action(tools,"编辑文字",()=>{
    const target=controls.querySelector<HTMLInputElement>(input.line?'[aria-label="节点简注"]':'[aria-label="节点标题"]');
    target?.focus();target?.scrollIntoView?.({block:"center"});
  },"co-single-focus");
  source.onkeydown=e=>{
    if(e.isComposing||e.ctrlKey||e.metaKey||e.altKey||(e.target as HTMLElement).matches("input,textarea,select"))return;
    const fn=keys[e.key.toLowerCase()];if(fn){e.preventDefault();fn();}
  };
  root.onkeydown=e=>{
    if(e.key==="Enter"&&(e.ctrlKey||e.metaKey)&&!e.isComposing){e.preventDefault();leave("advance");}
  };
  function render(){
    const active=root.ownerDocument.activeElement;
    const restore=preserveEditorPosition(panel);
    pathBar.empty();
    fieldDispose?.();controls.empty();destination.empty();
    const a=s?.analysis,owner=a?.tree.byId.get(edit.target??s?.target??"")?.entry;
    if(s?.paths.length){
      const paths:[string,string][]=s.paths.map(p=>[p,p]);
      const moved=!!edit.path&&!s.paths.includes(edit.path);
      if(moved)destination.createDiv({text:"原笔记 "+edit.path+" 已变化，请确认新的归档位置。",cls:"co-round-warning"});
      if(paths.length>1||moved)paths.unshift(["","选择目标笔记"]);
      pathBar.createSpan({text:"归档到",cls:"co-round-meta"});
      choices(pathBar,"归档到",paths,moved?"":edit.path??(paths.length===1?s.path:""),path=>{
        edit.path=path;touch("path");if(!input.base)edit.target=undefined;save();void resolve();
      });
      const fnUrl=a?.fn?.ref.url;
      const similar=model.rows.filter(r=>r!==row&&fnUrl&&r.result?.analysis?.fn?.ref.url===fnUrl&&!model.edit(r).incoming&&!model.edit(r).recheck&&r.result.group===s!.group&&r.ref&&ref&&r.ref.url.split("#")[0]===ref.url.split("#")[0]&&
        !model.edit(r).path&&!model.edit(r).target&&!model.edit(r).node?.parentRecord&&r.result.paths.length===s!.paths.length&&r.result.paths.every(path=>s!.paths.includes(path))&&model.state(r)==="未处理"&&r.ids.length===1);
      if((edit.path||paths.length===1)&&similar.length)action(pathBar,"将此笔记应用到另外 "+similar.length+" 条",()=>{
        const box=pathBar.createDiv({text:similar.map(r=>"#"+r.item.seq+" "+r.item.text).join("、")});
        action(box,"确认应用",()=>{
          for(const r of similar){
            p.edits[r.item.id]={...model.edit(r),path:s!.path,target:undefined};r.result=undefined;
          }
          void actions.persist().catch(e=>new Notice(String(e)));box.remove();
        });
      });
      const sharedChains=new Map<string,NonNullable<NodeInput["middles"]>>();
      const targets:[string,string][]=s.targets.map(t=>[t.id,pathOf(s!,t.id)?pathOf(s!,t.id)+" · "+label(a!.tree.byId.get(t.id)!.entry.ref):t.title]);
      if(ref&&!input.base)for(const r of model.rows){
        const other=model.edit(r);
        if(r===row||model.state(r)!=="未处理"||other.adopted===false||other.recheck||other.incoming||r.ids.length>1)continue;
        if(other.mode==="block"&&r.result?.path===s.path&&r.result.target===s.target&&!other.node?.parentRecord){
          const prefix:NonNullable<NodeInput["middles"]>=[];
          for(const m of middleChain(other.node)){
            const outer=parseRef(m.url);
            if(!outer||!contains(outer,ref)||contains(ref,outer))break;
            prefix.push(m);
            const key="chain:"+JSON.stringify(prefix);
            if(!sharedChains.has(key))targets.push([key,"沿用 › "+prefix.map(n=>n.title).join(" › ")+" · "+label(outer)]);
            sharedChains.set(key,[...prefix]);
          }
        }
        if(other.mode==="block"&&r.ref&&contains(r.ref,ref)&&!contains(ref,r.ref)&&
           (!other.path||other.path===s.path))targets.push(["draft:"+r.item.id,"拟建 › "+(other.node?.title||r.item.text)+" · "+label(r.ref)]);
      }
      if(!s.target)targets.unshift(["","请选择归属"]);
      const selector=choices(destination.createEl("label",{text:input.base?"目标节点":"父节点"}),"父节点",targets,input.parentRecord?"draft:"+input.parentRecord:edit.target??s.target,target=>{
        input.placement=undefined;
        const chain=sharedChains.get(target);
        if(chain){
          input.parentRecord=undefined;input.wrap=undefined;edit.target=s!.target;
          setParents(structuredClone(chain));return;
        }
        if(target.startsWith("draft:")){
          touch("parentRecord","target");input.parentRecord=target.slice(6);input.wrap=undefined;edit.target=undefined;save();void resolve();return;
        }
        touch("parentRecord","target");edit.target=target;input.wrap=undefined;input.parentRecord=undefined;
        if(input.base)return;
        save();void resolve();
      });
      selector.disabled=!!input.base;
      if(selector.selectedOptions[0])pathBar.createSpan({text:"› "+selector.selectedOptions[0].text,cls:"co-round-meta co-plan-path"});
    }
    if(!input.parentRecord&&a?.fn&&s?.target==="@function"&&input.kind!=="function"){
      const shared=model.rows.find(r=>r!==row&&r.result?.analysis?.fn?.ref.url===a.fn!.ref.url&&r.result?.path===s!.path&&
        model.state(r)==="未处理"&&model.edit(r).node?.functionTitle&&model.edit(r).adopted!==false);
      if(shared&&!input.functionTitle)input.functionTitle=model.edit(shared).node?.functionTitle;
      const fn=destination.createEl("label",{text:"同时建立父函数 · 同函数共享 · "+label(a.fn.ref)}).createEl("input",{type:"text",value:input.functionTitle??a.fn.title});
      fn.oninput=()=>{input.functionTitle=fn.value;save();summary();};
    }
    if(owner&&!input.base)action(destination,"补充已有节点",()=>supplement(owner.id));
    if(input.base&&owner){
      const old=destination.createEl("details");old.createEl("summary",{text:"对照原节点 · "+owner.title});
      const now=fields(owner,input.line);
      old.createEl("pre",{text:[now.note,now.detail,statusLabel(now.status||undefined)].join("\n")});
      if(!input.line&&!item.record?.targetRef){
        action(destination,"追加到详情",()=>{if(input.detail!==raw&&!input.detail.split("\n\n").includes(raw))input.detail=[input.detail,raw].filter(Boolean).join("\n\n");save();render();});
        action(destination,"补入简注",()=>{if(input.note!==raw&&!input.note.split(" · ").includes(raw))input.note=[input.note,raw].filter(Boolean).join(" · ");save();render();}).disabled=/[\r\n]/.test(raw);
      }
      if(!item.record?.targetRef)action(destination,"改建子节点",()=>{input=edit.child??childInput(raw,item.kind==="question");edit.mode="block";manual=!!input.title;edit.target=undefined;save();void resolve();});
    }
    if(!input.base&&(edit.mode==="block"||middleChain(input).length)){
      const bar=destination.createDiv("co-round-bar co-parents");
      action(bar,picking?"取消框选":"插入中间父节点",()=>{picking=!picking;render();});
      const step=(from:typeof undo,to:typeof undo)=>{
        if(!from.length)return;
        to.push(structuredClone(middleChain(input)));setParents(from.pop()!,false);
      };
      action(bar,"撤销层级",()=>step(undo,redo)).disabled=!undo.length;
      action(bar,"重做层级",()=>step(redo,undo)).disabled=!redo.length;
      if(picking)destination.createDiv({text:"请拖行号框选包含子节点的更大范围。",cls:"co-parent-help"});
      for(const [i,m] of middleChain(input).entries()){
        const row=destination.createDiv("co-round-bar co-parent-edit");
        row.createSpan({text:parseRef(m.url)?label(parseRef(m.url)!):"范围无效"});
        const name=row.createEl("input",{type:"text",value:m.title,cls:"co-round-grow",attr:{"aria-label":"中间父级标题"}});
        name.oninput=()=>{m.title=name.value;save();summary();};
        choices(row,"中间父级类型",[["flow","控制流"],["block","逻辑块"]],m.kind,k=>{m.kind=k as typeof m.kind;save();summary();});
        action(row,"移除",()=>setParents(middleChain(input).filter((_,index)=>index!==i)));
      }
    }
    const {title,note,details}=nodeTextFields(controls,session.app,{title:input.title,note:input.note,detail:input.detail},()=>s?.path??"");
    fieldDispose=details.dispose;
    title.setAttribute("aria-label","节点标题");note.setAttribute("aria-label","节点简注");
    title.disabled=!!input.line;details.input.disabled=!!input.line;
    const update=()=>{
      if(title.value!==input.title)touch("title");
      if(note.value!==input.note)touch("note");
      if(details.input.value!==input.detail)touch("detail");
      input.title=title.value;input.note=note.value;input.detail=details.input.value;
      save();summary();
    };
    title.oninput=()=>{manual=true;update();};note.oninput=update;details.input.addEventListener("input",update);
    if(!input.line){
      action(title.parentElement!.parentElement!,"取首行",()=>{
        title.value=(ref&&lines?.[ref.start-1]?.trim())||raw.split("\n")[0];manual=true;update();
      });
      const bar=controls.createDiv("co-round-bar");
      controls.querySelector(".co-detail-editor")?.before(bar);
      bar.createSpan({text:"节点类型"});
      const type=nodeType(bar,input.kind||undefined,["","block","flow","call","function"]);
      type.disabled=!!input.base;type.onchange=()=>setKind(type.value as Kind|"");
      bar.createSpan({text:"理解状态"});
      const status=nodeStatus(bar,input.status||undefined);
      status.onchange=()=>{touch("status");input.status=status.value as NodeInput["status"];save();summary();};
      if(!input.base){
        const more=controls.createEl("details",{cls:"co-more-settings"});more.createEl("summary",{text:"更多设置 · 插入位置、颜色与图标"});
        const parent=destination.querySelector<HTMLSelectElement>('[aria-label="父节点"]');
        if(parent)placementControls(more,parent,(a?.tree.nodes??[]).map(n=>({id:n.entry.id,title:n.entry.title,
          parentId:n.parent?.entry.id??"",ref:n.entry.ref})),input.placement,false,value=>{
          input.placement=value;save();summary();
        });
        styleControls(more,input.style??=kindStyle(input.kind||undefined),save);
      }
    }
    summary();
    for(const button of tools.querySelectorAll("button")){
      const key=button.title.toLowerCase();
      if(!keys[key])continue;
      button.disabled=!!input.base;
      button.setAttribute("aria-pressed",String(!input.base&&(edit.mode==="line"?key==="n":
        ({block:"b",flow:"f",call:"c"} as Record<string,string>)[input.kind]===key)));
    }
    if(!restore()&&(active===root.ownerDocument.body||active?.classList.contains("co-round-link")))
      (input.line?note:title).focus({preventScroll:true});
  }
  function supplement(id:string,automatic=false){
    const e=s?.analysis?.tree.byId.get(id)?.entry;
    if(!e)return;
    const base=fields(e);
    edit.child=structuredClone(input);
    input={...supplementFields(base,e.kind??"",input),base};
    edit.mode="update";edit.target=id;edit.path=s?.path;
    manual=true;
    if(!automatic){edit.adopted=true;touch("mode","target","path");save();}
    render();void resolve();
  }
  async function resolve(){
    const token=++revision;
    s=undefined;summary();
    if(!ref)return;
    try{
      const next=await session.inspect(ref,{...edit,node:input},ids,raw);
      if(disposed||token!==revision)return;
      s=next;
      if(input.base&&edit.mode==="update"){
        const e=next.analysis?.tree.byId.get(edit.target??"")?.entry;
        if(e){
          const now=fields(e,input.line);
          for(const k of ["title","note","detail","status"] as const)if(input[k]===input.base[k]){
            Object.assign(input,{[k]:now[k]});Object.assign(input.base,{[k]:now[k]});
          }
        }
      }
      if(first&&!edit.touched?.length&&edit.adopted!==true){
        first=false;
        if(next.analysis?.sameRange.length===1&&next.target===next.analysis.sameRange[0].id){
          supplement(next.target,true);return;
        }
      }
      if(!manual&&!input.base&&edit.mode==="block")input.title=(next.analysis?.lines&&typedTitle(next.analysis.lines,ref,input.kind||undefined))||next.analysis?.title||"";

      render();
    }catch(e){if(token===revision)effects.createDiv({text:problem=String(e),cls:"co-round-warning"});}
  }
  function changeRange(next:Ref,reload=false){
    if(input.base){new Notice("修改已有节点时保留原始范围。");return false;}
    if(picking){
      if(!ref||!contains(next,ref)||contains(ref,next)){new Notice("请完整包含子节点并扩大范围。");return false;}
      const chain=[...middleChain(input),{url:next.url,title:label(next),kind:"flow" as const}];
      chain.sort((a,b)=>{const x=parseRef(a.url)!,y=parseRef(b.url)!;return x.start-y.start||y.end-x.end;});
      const owner=input.parentRecord?model.byId.get(input.parentRecord)?.ref:s?.analysis?.tree.byId.get(s.target)?.entry.ref??s?.analysis?.fn?.ref;
      let parent=owner;
      for(const m of chain){
        const r=parseRef(m.url);
        if(!r||parent&&(!contains(parent,r)||contains(r,parent))){new Notice("中间父级需逐层包含且范围不能相同。");return false;}
        parent=r;
      }
      setParents(chain);return false;
    }
    first=false;touch("url");delete input.manualDefinition;input.placement=undefined;ref=next;edit.url=url.value=next.url;
    edit.target=undefined;input.wrap=undefined;input.relocated=false;input.parentRecord=undefined;
    if(reload)showSource();
    save();void resolve();return true;
  }
  function showSource(){
    sourceDispose?.();preview.empty();viewport=undefined;
    if(!ref){preview.createDiv({text:item.reason||"待定位，请核对永久链接。"});return;}
    const last=actions.context.get(contextKey(ref));
    const position=last?{...last.position,before:Math.max(12,last.position.before+ref.start-last.ref.start),
      after:Math.max(12,last.position.after+last.ref.end-ref.end)}:{before:12,after:12,top:0,left:0,contextOpen:true};
    sourceDispose=renderPreview(preview,ref,session.store,(_title,_selected,all)=>{lines=all;},undefined,{
      notes:new Map(),readOnly:true,origin:original??undefined,
      position,viewport:(code,read)=>{
        viewport=read;
        const selected=code.querySelector<HTMLElement>(".co-preview-selected");
        if(selected&&last){
          const line=selected.getBoundingClientRect(),view=code.getBoundingClientRect();
          if(line.top<view.top||line.bottom>view.bottom)code.scrollTop+=line.top-view.top-view.height/2;
        }
      },
      selectRange:(next,whole)=>{
        if(whole&&!input.base&&!picking){input.kind="function";input.style=kindStyle("function");}
        return changeRange(next);
      },save:()=>false
    });
  }
  if(!edit.node)edit.mode="block";
  render();showSource();void resolve();
  window.setTimeout(()=>{
    if(!disposed&&(!root.contains(root.ownerDocument.activeElement)||root.ownerDocument.activeElement===url))
      controls.querySelector<HTMLInputElement>('[aria-label="节点标题"]')?.focus({preventScroll:true});
  },0);
  return ()=>{remember();window.clearTimeout(treeTimer);disposed=true;sourceDispose?.();fieldDispose?.();root.remove();};
}
