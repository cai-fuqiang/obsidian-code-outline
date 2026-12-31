import type {App} from "obsidian";
import {describe} from "./rust-members";
import {nodeKey} from "./reference-catalog";
import {proseEditor} from "./field-access";
import type {Relation} from "./relations";
import {rustPart,rustSymbols,type RustInfo} from "./rust-class";
import {applyReview,asSource,reviewProof,boundKey,declarationEdge,eligible,hierarchy,sameRevision,scoped,
  snapshotKey,type Choice,type RustHierarchy} from "./rust-hierarchy";
import type {IndexedNode as Node,VaultIndex} from "./vault-index";
import type {Ref} from "./source";
import type {FormValue} from "./modal";
import {parseRef} from "./source";
import {unnamed} from "./trait-record";

export function action(el:HTMLElement,text:string,run:()=>void,cls=""){
  const button=el.createEl("button",{type:"button",text,cls});
  button.onclick=run;
  return button;
}
export function search(host:HTMLElement,title:string,items:Node[],choose:(n:Node)=>void){
  const field=host.createEl("details",{cls:"co-rust-search"});
  field.createEl("summary",{text:title});
  const input=field.createEl("input",{type:"search",attr:{"aria-label":title,placeholder:"限定名、文件名、笔记路径或块引用"}});
  const list=field.createDiv("co-rust-candidates");
  const draw=()=>{
    list.empty();
    const raw=input.value.trim(),ref=parseRef(raw);
    const query=raw.replace(/^\[\[|\]\]$/g,"").split("|")[0].replace(/\.md#\^/i,"#^").toLowerCase();
    const matches=items.filter(n=>ref?n.entry.ref.url===ref.url:
      [describe(n),nodeKey(n).replace(/\.md#\^/i,"#^"),n.entry.rustInfo?.owner,n.entry.rustInfo?.header].join(" ").toLowerCase().includes(query));
    for(const n of matches.slice(0,40))action(list,describe(n),()=>choose(n));
    if(!matches.length)list.createDiv({text:"暂无匹配的已归档节点"});
    if(matches.length>40)list.createDiv({text:"显示前 40 项，请细化关键词。"});
  };
  input.oninput=draw;
  field.ontoggle=()=>{if(field.open)draw();};
  return {field,input,draw};
}

export function picker(host:HTMLElement,graph:RustHierarchy,ref:Ref,original:RustInfo,source?:Node){
  const {role}=original,impl=role==="impl",excluded=new Set(original.excluded);
  const removed=new Set<Relation>(),selected=new Map<Node,Choice>(),newTraits:string[]=[];
  const own=graph.edges.filter(e=>e.source===source&&(declarationEdge(e.record.kind)||e.record.kind==="Rust实现所属类型"));
  const candidates=graph.nodes.filter(n=>n!==source&&eligible(n)&&sameRevision(ref,n.entry.ref)&&n.entry.ref.url!==ref.url);
  const auto=()=>{
    for(const m of graph.matches(ref,{...original,excluded:[...excluded]},source)){
      if(m.state==="已识别，待保存"&&m.target&&!selected.has(m.target))
        selected.set(m.target,{node:m.target,kind:impl?"RustTrait声明":"Rust父Trait",auto:m.bound});
    }
  };
  auto();
  const draw=()=>{
    host.empty();
    const row=(text:string,remove:()=>void)=>{
      const line=host.createDiv("co-rust-pick");
      line.createSpan({text});action(line,"解除",remove,"co-rust-unlink");
    };
    const section=(kind:Choice["kind"],title:string)=>{
      host.createEl("strong",{text:title});
      const owner=kind==="Rust实现所属类型";
      const saved=own.filter(e=>e.record.kind===kind&&!removed.has(e.record));
      const picked=[...selected.values()].filter(p=>p.kind===kind);
      const old=owner&&graph.edges.find(e=>e.target===source&&["Rust固有实现","RustTrait实现"].includes(e.record.kind));
      if(old)host.createDiv({text:"旧归属 · 请从原 Class 解除 · "+describe(old.source)});
      for(const {record:r,target,error} of saved){
        row((error?"待核对 · "+error+" · ":"")+(target?describe(target):r.link),()=>{
          removed.add(r);
          if(!owner)for(const b of original.bounds)if(impl||!target||b.qualified&&b.qualified===graph.info(target)?.owner)
            excluded.add(boundKey(b));
          draw();
        });
      }
      for(const pick of picked)if(!pick.auto)row("人工指定 · "+describe(pick.node),()=>{selected.delete(pick.node);draw();});
      if(!owner){
        for(const {bound,target,state} of graph.matches(ref,{...original,excluded:[...excluded]},source)){
          if(state==="已关联"&&saved.some(s=>s.target===target))continue;
          const line=host.createEl("label",{cls:"co-rust-match"});
          const active=target&&selected.get(target)?.auto;
          if(target&&(active||state==="已识别，待保存"||state==="已排除")&&!saved.some(s=>s.target===target)){
            const box=line.createEl("input",{type:"checkbox"});
            box.checked=!!active;
            box.onchange=()=>{
              if(box.checked){
                excluded.delete(boundKey(bound));
                selected.set(target,{node:target,kind,auto:bound});
              }else{selected.delete(target);excluded.add(boundKey(bound));}
              draw();
            };
          }
          line.createSpan({text:bound.text+" · L"+bound.line+" · "+(excluded.has(boundKey(bound))?"已排除":state)+
            (target?" · "+describe(target):bound.qualified?" · "+bound.qualified:" · 导入路径未确认")});
        }
        if(original.bounds.length)action(host,impl?"重新识别 Trait":"重新识别父 Trait",()=>{
          excluded.clear();removed.forEach(r=>{if(r.kind===kind)removed.delete(r);});
          auto();draw();
        });
      }
      if(!old&&(kind==="Rust父Trait"||!saved.length&&!picked.length)){
        search(host,"选择"+title,candidates.filter(n=>!selected.has(n)&&!saved.some(s=>s.target===n)&&
          (owner?n.entry.kind==="class"||n.entry.kind==="struct":n.entry.kind==="trait")),node=>{
          if(!owner)for(const b of original.bounds)if(b.qualified&&b.qualified===graph.info(node)?.owner)excluded.delete(boundKey(b));
          selected.set(node,{node,kind});draw();
        });
      }
      if(!owner){
        newTraits.forEach((name,i)=>row((name||unnamed)+" · 待核对",()=>{newTraits.splice(i,1);draw();}));
        if(impl&&newTraits.length)return;
        const add=host.createEl("details");
        add.createEl("summary",{text:"新建 Trait"});
        const name=add.createEl("input",{type:"text",attr:{placeholder:"名称可留空"}});
        name.value=original.bounds.find(b=>!b.qualified||!selected.size)?.text??"";
        action(add,"保存空节点",()=>{newTraits.push(name.value.trim());draw();});
        add.createDiv({cls:"co-parent-help",text:"随本次保存创建，关联定义前保留为待核对。"});
      }
    };
    if(impl)section("Rust实现所属类型","所属 Class");
    if(!impl||original.bounds.length)section(impl?"RustTrait声明":"Rust父Trait",impl?"实现的 Trait":"父 Trait 定义");
    if(removed.size)action(host,"恢复已解除的关联",()=>{
      removed.clear();excluded.clear();for(const key of original.excluded)excluded.add(key);
      selected.clear();auto();draw();
    });
  };
  draw();
  return ()=>({info:{...original,excluded:[...excluded]},remove:[...removed],choices:[...selected.values()],newTraits});
}

// A preview is disposed when the source range or node kind changes.
export function rustPanel(app:App,host:HTMLElement,index?:VaultIndex,prior?:Node){
  let key="",read:ReturnType<typeof picker>|undefined,error="",generation=0;
  const update=(kind:string|undefined,ref:Ref|null,lines?:string[])=>{
    host.hidden=!scoped(kind);
    const next=scoped(kind)&&ref?kind+ref.url+!!lines:"";
    if(next===key)return;
    key=next;read=undefined;error="";host.empty();
    const token=++generation;
    if(!scoped(kind)||!ref)return;
    const saved=prior?.entry.rustInfo;
    const info=lines?rustPart(rustSymbols(lines,ref),ref,kind)?.info:saved?.url===ref.url&&saved.role===kind?saved:undefined;
    if(!info||!index){
      error="请选择唯一、完整的 "+(kind==="trait"?"Trait 声明":"Impl 实现")+"，并等待源码加载。";
      host.createDiv({text:error});return;
    }
    host.createDiv({text:"正在核对归属…"});
    void hierarchy(app,index).then(graph=>{
      if(token!==generation)return;
      const source=prior&&graph.catalog.current(prior);
      if(prior&&snapshotKey(prior)!==snapshotKey(source!))throw Error("原节点已变化。");
      read=picker(host,graph,ref,{...info,excluded:saved?.url===info.url?saved.excluded:[]},source);
    }).catch(e=>{if(token===generation)host.textContent=error=String(e);});
  };
  const prepare=async(value:FormValue,path:string)=>{
    const token=generation;
    if(!read||!index||!path)throw Error(error||"请等待归档与归属预览。");
    const review=read(),fresh=await hierarchy(app,index,true);
    if(token!==generation||value.ref.url!==review.info.url)throw Error("选区已变化。");
    if(prior&&snapshotKey(fresh.catalog.current(prior))!==snapshotKey(prior))throw Error("来源已变化。");
    value.rustInfo=review.info;value.newTraits=review.newTraits;
    const source=asSource(path,value,prior?.entry.id);
    if(!prior&&fresh.nodes.some(n=>n.entry.kind===value.kind&&n.entry.ref.url===value.ref.url&&!n.shared))
      throw Error("该范围已有归档，请从原块编辑或关联。");
    const detail=value.detail;
    // Keep prose separate from managed relations when returning to the editor.
    const full=prior?proseEditor(prior.entry.detail).merge(detail):detail;
    value.rustDetail=applyReview(fresh,index,source,review,full);
    value.rustProof=await reviewProof(index,path,review.choices);
    if(!prior)value.detail=value.rustDetail;
  };
  return {update,prepare};
}
