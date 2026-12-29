import type {Article,Analysis,Step,Source} from "./share-data";
import {Lexer,type Token} from "marked";
import {notes,noteTokens} from "./inline-note";

// This script runs in a standalone HTML document, without Obsidian globals.
const doc=window.document;
const raw=doc.getElementById("article")?.textContent;
if(!raw)throw Error("缺少分享内容。");
const data=JSON.parse(raw) as Article;
if(data?.version!==1||!Array.isArray(data.steps)||!data.steps.length||!Array.isArray(data.nodes)||!Array.isArray(data.sources))
  throw Error("分享内容损坏或版本不支持。");
const nodes=new Map(data.nodes.map(n=>[n.nodeId,n]));
const files=new Map(data.sources.map(s=>[s.sourceId,s]));
const steps=new Map(data.steps.map(s=>[s.stepId,s]));
const occurrences=new Map<string,Step[]>();
const parent=new Map<Step,Step>(),parents:Step[]=[];
for(const s of data.steps){
  if(!occurrences.has(s.nodeId))occurrences.set(s.nodeId,[]);
  occurrences.get(s.nodeId)!.push(s);
  parents.length=s.depth;
  if(s.depth)parent.set(s,parents.at(-1)!);
  parents.push(s);
}
const analysis=(s:Step)=>nodes.get(s.nodeId)!;
const range=(n:Analysis)=>"L"+n.start+(n.start===n.end?"":"–"+n.end);
function el<K extends keyof HTMLElementTagNameMap>(root:HTMLElement,tag:K,cls="",text=""){
  const child=root.ownerDocument.createElement(tag);
  child.className=cls;child.textContent=text;root.append(child);return child;
}
function button(root:HTMLElement,name:string,action:()=>void,cls=""){
  const b=el(root,"button",cls,name);
  b.onclick=action;return b;
}
function external(root:HTMLElement,name:string,url:string){
  if(!/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/blob\/[0-9a-f]{40}\/[^?#]+#L\d+(?:-L\d+)?$/.test(url)){
    root.append(name);return;
  }
  const a=el(root,"a","",name);a.href=url;a.target="_blank";a.rel="noopener noreferrer";
}
// Allow only text and a small vocabulary of generated DOM nodes. Never parse author HTML.
function render(root:HTMLElement,tokens:Token[]){
  for(const t of noteTokens(tokens)){
    switch(t.type){
      case "space":break;
      case "br":el(root,"br");break;
      case "strong":case "em":case "del":case "mark":case "blockquote":
        render(el(root,t.type),t.tokens);break;
      case "heading":case "paragraph":render(el(root,t.type==="heading"?"h3":"p"),t.tokens);break;
      case "code":el(el(root,"pre"),"code","",t.text);break;
      case "codespan":el(root,"code","",t.text);break;
      case "list":{
        const list=el(root,t.ordered?"ol":"ul");
        for(const item of t.items)render(el(list,"li"),item.tokens);
        break;
      }
      case "escape":root.append(t.text);break;
      case "text":if(t.tokens)render(root,t.tokens);else root.append(t.text);break;
      case "link":{
        const id=t.href.slice(6);
        if(t.href.startsWith("#node=")&&nodes.has(id))button(root,t.text,()=>jump(id),"link");
        else external(root,t.text,t.href);
        break;
      }
      default:root.append(t.raw);
    }
  }
}
function markdown(root:HTMLElement,value:string,cls=""){
  if(!value)return;
  const box=el(root,"div","md "+cls);
  try{render(box,Lexer.lex(value,notes.defaults));}catch{box.textContent=value;}
}

const bar=el(doc.body,"header");
const toggle=button(bar,"☰",()=>drawer(!doc.body.classList.contains("open")),"icon");
toggle.title="切换大纲";toggle.setAttribute("aria-label",toggle.title);
el(bar,"b","brand","Code Outline");
const back=button(bar,"←",()=>travel(-1),"icon"),forward=button(bar,"→",()=>travel(1),"icon");
back.title="后退";forward.title="前进";
el(bar,"h1","",data.title);
const theme=button(bar,"◐",()=>{
  const dark=getComputedStyle(doc.documentElement).colorScheme==="dark";
  doc.documentElement.dataset.theme=dark?"light":"dark";
},"icon");
theme.title="切换明暗主题";
const copy=button(bar,"复制定位",()=>void copyPosition(),"copy");
const shell=el(doc.body,"main"),nav=el(shell,"nav"),pane=el(shell,"article");
button(shell,"关闭大纲",()=>drawer(false),"shade");
const small=()=>matchMedia("(max-width: 760px)").matches;
function drawer(open:boolean){
  if(!small()){doc.body.classList.toggle("hide");return;}
  doc.body.classList.toggle("open",open);
  if(open)items.get(current)?.name.focus();else toggle.focus();
}
const head=el(nav,"section","intro");
el(head,"h2","",data.title);
markdown(head,data.intro);markdown(head,data.scene,"scene");
const treeBar=el(nav,"div","treebar");
el(treeBar,"strong","","分析大纲 · "+data.steps.length);
const foldAll=button(treeBar,"折叠全部",()=>{
  const close=!folded.size;
  folded.clear();
  if(close)for(const [s,item] of items)if(item.arrow)folded.add(s);
  refreshTree();
},"link");
const tree=el(nav,"div","tree");
const items=new Map<Step,{row:HTMLElement;name:HTMLButtonElement;arrow?:HTMLButtonElement}>();
const folded=new Set<Step>();
let current=data.steps[0],line:number|undefined;
for(const [i,s] of data.steps.entries()){
  const n=analysis(s),row=el(tree,"div","item");
  row.style.paddingLeft=Math.min(s.depth*14,100)+"px";
  let arrow:HTMLButtonElement|undefined;
  if(data.steps[i+1]?.depth>s.depth){
    arrow=button(row,"⌄",()=>{if(folded.has(s))folded.delete(s);else folded.add(s);refreshTree();},"fold");
    arrow.setAttribute("aria-label","展开或折叠 "+n.title);
  }else el(row,"span","dot","·");
  const name=button(row,"",()=>go(s),"name");
  el(name,"span","caption",n.title);
  el(name,"small","",range(n)+(n.note?"  "+n.note:""));
  if(n.lines.length)el(name,"small","","批注 · "+n.lines.map(([l])=>"L"+l).join("、"));
  items.set(s,{row,name,arrow});
}
function refreshTree(){
  let hidden=Infinity;
  for(const [s,{row,arrow,name}] of items){
    if(s.depth<=hidden)hidden=Infinity;
    row.hidden=s.depth>hidden;
    if(!row.hidden&&folded.has(s))hidden=s.depth;
    if(arrow){arrow.textContent=folded.has(s)?"›":"⌄";arrow.setAttribute("aria-expanded",String(!folded.has(s)));}
    const active=s===current&&!error.textContent;
    row.classList.toggle("current",active);
    if(active)name.setAttribute("aria-current","true");else name.removeAttribute("aria-current");
  }
  foldAll.textContent=folded.size?"展开全部":"折叠全部";
}
const error=el(pane,"div","error"),summary=el(pane,"section","summary");
const fileBar=el(pane,"div","file"),code=el(pane,"div","code");
code.tabIndex=0;code.setAttribute("aria-label","源码");
function jump(id:string){const s=occurrences.get(id)?.[0];if(s)go(s);}
function describe(){
  summary.replaceChildren();fileBar.replaceChildren();
  const n=analysis(current),src=files.get(n.sourceId)!;
  const meta=el(summary,"div","meta");
  el(meta,"span","badge",n.kind);
  el(meta,"span","",range(n));
  if(n.status!=="未标记")el(meta,"span","status",n.status);
  if(n.field)el(meta,"span","",n.field);
  const siblings=occurrences.get(n.nodeId)!;
  if(siblings.length>1)for(const [i,s] of siblings.entries())button(meta,"引用 "+(i+1),()=>go(s),s===current?"active":"");
  el(summary,"h2","",n.title);
  markdown(summary,n.note);
  markdown(summary,current.context,"context");
  for(const obj of current.objects)el(summary,"p","context",obj);
  if(n.detail){
    const details=el(summary,"details");details.open=true;
    el(details,"summary","","详细笔记");markdown(details,n.detail);
  }
  function target(box:HTMLElement,id:string|undefined,name:string){
    if(id)button(box,name+" ↗",()=>jump(id),"link");else el(box,"small",""," · 未随本页分享");
  }
  if(n.lines.length){
    const links=el(summary,"div","choices");
    el(links,"small","","行批注");
    for(const [l] of n.lines)button(links,"L"+l,()=>go(current,l));
  }
  if(n.call!==undefined)target(summary,n.call,"进入定义");
  if(current.via!==undefined)target(summary,current.via,"进入路径 · 调用点");
  for(const e of n.evidence){
    const box=el(summary,"div","evidence");
    el(box,"strong","","L"+e.line+" · "+e.kind+" "+e.label);
    target(box,e.target,"查看关联");
    if(e.url)external(box,"查看依据 ↗",e.url);
    markdown(box,e.note);
  }
  if(line){
    const at=covering(src,line);
    if(at.length>1){
      const choices=el(summary,"div","choices");
      el(choices,"small","","L"+line+" 的分析");
      for(const other of at)button(choices,other.title,()=>go(other===n?current:occurrences.get(other.nodeId)![0],line),other===n?"active":"");
    }
  }
  el(fileBar,"b","",src.path);
  const repo=el(fileBar,"span","",src.repo+" @ "+src.sha.slice(0,8));repo.title=src.sha;
  if(n.url)external(fileBar,"GitHub ↗",n.url);
  summary.scrollTop=0;
}

// Sorted intervals and prefix maxima avoid expanding a long function for each child.
type Index={ranges:Analysis[];max:number[];notes:Map<number,[Analysis,string][]>;offsets:number[];size:number};
const indexes=new Map<Source,Index>();
for(const src of data.sources)indexes.set(src,{ranges:[],max:[],notes:new Map(),offsets:[],size:0});
for(const n of data.nodes){
  const idx=indexes.get(files.get(n.sourceId)!)!;
  idx.ranges.push(n);
  for(const [l,text] of n.lines){
    if(!idx.notes.has(l))idx.notes.set(l,[]);
    idx.notes.get(l)!.push([n,text]);
  }
}
for(const [src,idx] of indexes){
  idx.ranges.sort((a,b)=>a.start-b.start);
  for(const n of idx.ranges)idx.max.push(Math.max(n.end,idx.max.at(-1)??0));
  for(const p of src.segments){idx.offsets.push(idx.size);idx.size+=p.lines.length+1;}
  idx.size--;
}
function covering(src:Source,l:number){
  const idx=indexes.get(src)!,found:Analysis[]=[];
  let lo=0,hi=idx.ranges.length;
  while(lo<hi){
    const mid=(lo+hi)>>1;
    if(idx.ranges[mid].start<=l)lo=mid+1;else hi=mid;
  }
  for(let i=lo-1;i>=0&&idx.max[i]>=l;i--)if(idx.ranges[i].end>=l)found.push(idx.ranges[i]);
  return found.sort((a,b)=>(a.end-a.start)-(b.end-b.start));
}
function paint(root:HTMLElement,value:string){
  const tokens=/(\/\/.*|\/\*.*?(?:\*\/|$)|"(?:\\.|[^"\\])*"|\b(?:if|else|for|while|switch|case|break|return|static|const|struct|enum|unsigned|int|void|char|bool|long|let|fn|mut|pub|impl|match|true|false|NULL)\b|\b\d+\b|\b\w+(?=\())/g;
  let pos=0;
  for(const m of value.matchAll(tokens)){
    const i=m.index;root.append(value.slice(pos,i));pos=i+m[0].length;
    el(root,"span",m[0][0]==="/"?"comment":m[0][0]==='"'?"string":value[pos]==="("?"function":"keyword",m[0]);
  }
  root.append(value.slice(pos));
}
let visible:Source|undefined,from=0,to=0;
const rendered=new Map<number,HTMLElement>();
function showCode(offset?:number){
  const n=analysis(current),src=files.get(n.sourceId)!,idx=indexes.get(src)!,at=line??n.start;
  const seg=src.segments.findIndex(p=>p.start<=at&&p.start+p.lines.length>at);
  const focus=idx.offsets[seg]+at-src.segments[seg].start;
  if(offset!==undefined||src!==visible||!rendered.has(at)){
    code.style.setProperty("--digits",(String(src.segments.at(-1)!.start+src.segments.at(-1)!.lines.length-1).length+3)+"ch");
    visible=src;rendered.clear();code.replaceChildren();
    from=Math.max(0,Math.min(idx.size-400,offset??focus-90));to=Math.min(idx.size,from+400);
    if(from)button(code,"↑ 上一段源码",()=>showCode(from-380),"load");
    for(const [i,p] of src.segments.entries()){
      const base=idx.offsets[i];
      if(base>to)break;
      if(base>from&&base<=to)el(code,"div","gap","⋯  未分享的行  ⋯");
      for(let j=Math.max(0,from-base);j<Math.min(to-base,p.lines.length);j++){
        const l=p.start+j,row=el(code,"div","row");
        rendered.set(l,row);
        const num=button(row,String(l),()=>{
          const chosen=analysis(current);
          go(chosen.start<=l&&chosen.end>=l?current:occurrences.get(covering(src,l)[0].nodeId)![0],l);
        },"number");
        num.setAttribute("aria-label","定位 L"+l);
        paint(el(row,"code"),p.lines[j]);
        for(const [owner,text] of idx.notes.get(l)??[]){
          row.classList.add("annotated");
          const note=el(row,"aside");
          button(note,owner.title,()=>go(occurrences.get(owner.nodeId)![0],l),"link");
          markdown(note,text);
        }
      }
    }
    if(to<idx.size)button(code,"下一段源码 ↓",()=>showCode(to-20),"load");
  }
  for(const [l,row] of rendered){
    row.classList.toggle("selected",l>=n.start&&l<=n.end);
    row.classList.toggle("target",at===l);
    if(at===l)row.setAttribute("aria-current","location");else row.removeAttribute("aria-current");
  }
  if(offset!==undefined){code.scrollTop=0;return;}
  const row=rendered.get(at)!;
  code.scrollTop+=row.getBoundingClientRect().top-code.getBoundingClientRect().top-Math.min(120,code.clientHeight*.28);
  code.scrollLeft=0;
}
function fragment(s:Step,l?:number){
  const n=analysis(s);
  return "#node="+s.nodeId+"&source="+n.sourceId+"&step="+s.stepId+(l?"&line="+l:"");
}
function go(s:Step,l?:number){
  if(small()&&doc.body.classList.contains("open"))drawer(false);
  const hash=fragment(s,l);
  if(location.protocol==="about:"){
    if(previewHistory[cursor]!==hash)previewHistory.splice(++cursor,Infinity,hash);
    restore();
  }else if(location.hash===hash)restore();else location.hash=hash;
}
const previewHistory=[""];
let cursor=0;
function travel(delta:number){
  if(location.protocol!=="about:"){history.go(delta);return;}
  if(previewHistory[cursor+delta]!==undefined){cursor+=delta;restore();}
}
function restore(){
  const params=new URLSearchParams((previewHistory[cursor]||location.hash).slice(1)),key=params.get("node"),step=params.get("step");
  const s=step?steps.get(step):key?occurrences.get(key)?.[0]:!location.hash?data.steps[0]:undefined;
  const l=params.has("line")?Number(params.get("line")):undefined;
  const fail=(message:string)=>{
    error.textContent=message;
    summary.hidden=fileBar.hidden=code.hidden=true;copy.disabled=true;
    refreshTree();
  };
  if(!s||key&&s.nodeId!==key)return fail("此节点或步骤已移除，请从大纲重新选择。");
  const n=analysis(s);
  if(params.has("source")&&params.get("source")!==n.sourceId)return fail("源码版本已变化，旧定位已失效。");
  if(l!==undefined&&(!params.has("source")||!Number.isSafeInteger(l)||l<n.start||l>n.end))
    return fail("行号已失效或缺少原始版本信息。");
  summary.hidden=fileBar.hidden=code.hidden=false;copy.disabled=false;error.textContent="";
  current=s;line=l;
  for(let p=parent.get(s);p;p=parent.get(p))folded.delete(p);
  refreshTree();describe();showCode();
  items.get(current)!.row.scrollIntoView?.({block:"nearest"});
}
async function copyPosition(){
  const hash=fragment(current,line);
  const url=location.protocol==="https:"&&window.top===window.self?location.origin+location.pathname+hash:hash;
  try{await navigator.clipboard.writeText(url);copy.textContent="已复制";window.setTimeout(()=>copy.textContent="复制定位",1500);}
  catch{
    const fallback=el(bar,"input");fallback.value=url;fallback.setAttribute("aria-label","复制定位");
    fallback.select();fallback.onblur=()=>fallback.remove();
  }
}
window.addEventListener("hashchange",restore);
window.addEventListener("pageshow",restore);
window.addEventListener("keydown",e=>{
  if(e.altKey&&["ArrowLeft","ArrowRight"].includes(e.key)){
    e.preventDefault();travel(e.key==="ArrowLeft"?-1:1);return;
  }
  if(e.key==="Escape"&&small()){drawer(false);return;}
  if(!nav.contains(e.target as Node)||!e.key.startsWith("Arrow"))return;
  e.preventDefault();
  const list=[...items.keys()].filter(s=>!items.get(s)!.row.hidden);
  const s=list.find(s=>items.get(s)!.row.contains(e.target as Node))??current;
  const i=list.indexOf(s);
  if(e.key==="ArrowRight"||e.key==="ArrowLeft"){
    const right=e.key==="ArrowRight";
    if(items.get(s)?.arrow&&folded.has(s)===right){items.get(s)!.arrow!.click();return;}
    const dest=right?list[i+1]:parent.get(s);
    if(dest)items.get(dest)!.name.focus();
  }else{
    const dst=list[i+(e.key==="ArrowDown"?1:-1)];
    if(dst)items.get(dst)!.name.focus();
  }
});
history.scrollRestoration="manual";
restore();
