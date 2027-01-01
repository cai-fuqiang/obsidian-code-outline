import {archiveEdit,archiveTree,inspectArchive,type ArchiveChoice} from "./archive";
import type {DestinationPlan} from "./archive-service";
import {sameNotes} from "./annotations";
import type {Entry} from "./formats";
import type {FormValue} from "./modal";
import type {Mode,Patch,Proposal} from "./reading-types";
import {contains,sameFile} from "./ranges";
import {analyzeBatch,middleChain} from "./reading-batch";
import {applyInput,siblingImpact} from "./reading-node";
import {allocateId} from "./transfer";
import {label,fileRange} from "./ranges";
import {parseRef,type Ref} from "./source";
import {applyText} from "./transfer";
import {identicalRange} from "./vault-index";

export type Destination={p:Proposal;plan:DestinationPlan;target:string;mode:Mode};

export type BatchInput=Omit<Destination,"plan">&{plan:Pick<DestinationPlan,"path"|"analysis"|"exists"|"parsed"|"existingOnly">};

// Compose exactly once in the normal case. If the Markdown round-trip itself
// fails, narrow the failure using in-memory trials with all dependencies. No
// partial trials become patches or grant a writer permission.
export function planBatch<T extends BatchInput>(input:T[],requested:ReadonlySet<string>){
  const {issues,hierarchy}=analyzeBatch(input);
  const byId=new Map(input.map(r=>[r.p.ids[0],r]));
  const available=(row:T):boolean=>{
    if(issues.has(row.p.ids[0]))return false;
    const id=row.p.node?.parentRecord;
    if(!id)return true;
    const parent=byId.get(id);
    if(parent&&available(parent))return true;
    for(const id of row.p.ids)issues.set(id,"依赖的拟建父级暂不可用");
    return false;
  };
  const order=(roots:T[])=>{
    const group=new Set<T>();
    const add=(row:T)=>{
      if(group.has(row))return;
      const parent=row.p.node?.parentRecord;
      if(parent)add(byId.get(parent)!);
      group.add(row);
    };
    roots.forEach(add);
    return [...group];
  };
  let roots=input.filter(r=>r.p.ids.every(id=>requested.has(id))&&available(r));
  const fails=(subset:T[])=>{
    try{composeReading(order(subset));return false;}catch{return true;}
  };
  while(roots.length){
    const rows=order(roots);
    try{return {rows,patch:composeReading(rows),issues,hierarchy};}
    catch(error){
      let group=roots;
      // A dependency travels with every tested child. If only their
      // combination fails, reduce to that combination, never pick a winner.
      while(group.length>1){
        const mid=group.length>>1,left=group.slice(0,mid),right=group.slice(mid);
        if(fails(left))group=left;
        else if(fails(right))group=right;
        else{
          for(const row of group){
            const rest=group.filter(r=>r!==row);
            if(rest.length&&fails(rest))group=rest;
          }
          break;
        }
      }
      for(const r of group)for(const id of r.p.ids)issues.set(id,String(error));
      roots=roots.filter(available);
    }
  }
  return {rows:[] as T[],patch:undefined,issues,hierarchy};
}

// Independent nodes under one parent can all use the same original gaps.
// Preserve manual order. For auto order, insert equal-gap siblings by line.
function simpleSiblings(rows:BatchInput[]){
  const first=rows[0],fn=first.plan.analysis.fn;
  if(rows.length<2||first.target.startsWith("@")&&(first.target!=="@function"||!fn)||
    !rows.every(({p,plan,target,mode})=>target===first.target&&sameFile(first.p.ref,p.ref)&&
      (target!=="@function"||fn?.ref.url===plan.analysis.fn?.ref.url)&&mode==="block"&&
      p.node&&p.node.kind!=="function"&&!p.node.parentRecord&&!middleChain(p.node).length&&
      !p.node.wrap?.length&&!p.node.placement))return;
  const ordered=rows.slice().sort((a,b)=>a.p.ref.start-b.p.ref.start);
  if(ordered.some((r,i)=>i&&ordered[i-1].p.ref.end>=r.p.ref.start))return;
  return first.plan.analysis.tree.manual.has(first.target)?rows:ordered;
}

// Resolve newly suggested parents once per physical definition, then apply
// all textual changes to each node at once. Nothing here accesses the vault.
export function composeReading(rows:BatchInput[]):Patch{
  const {path,exists,analysis:{tree:original}}=rows[0].plan;
  const before=original.text;
  let tree=original;
  const blocks:Record<string,string>=Object.create(null);
  const created=new Map<string,string>(),edits=new Map<string,BatchInput[]>();
  const siblings=simpleSiblings(rows);
  const additions=new Map<string,string>(),pending:ReturnType<typeof tree.add>=[];
  const titles=new Map<string,string>();
  for(const r of rows)if(r.target==="@function"&&!r.p.node?.parentRecord&&r.plan.analysis.fn){
    const node=r.p.node,title=node?.functionTitle?.trim()||(node?.kind==="function"&&node.title.trim());
    if(title)titles.set(r.plan.analysis.fn.ref.url,title);
  }
  function create(row:BatchInput,ref:Ref,choice:ArchiveChoice,kind?:FormValue["kind"],title=""){
    const {plan}=row;
    const a=inspectArchive(tree.text,ref,plan.analysis.lines,undefined,undefined,{tree,source:plan.parsed});
    const value:FormValue={ref,kind,title,parentId:"",note:"",detail:"",lineNotes:new Map()};
    const result=archiveEdit(a,value,{group:a.group,...choice});
    if(tree.byId.has(result.entry.id))throw Error("该位置已有节点，请选中原节点追加内容。");
    tree=archiveTree(result.text,original.manual);
    return result.entry.id;
  }
  function child(parentId:string,ref:Ref,title:string,kind:FormValue["kind"],row?:BatchInput){
    const parent=tree.byId.get(parentId);
    if(!parent||!contains(parent.entry.ref,ref)||contains(ref,parent.entry.ref))
      throw Error("父节点必须完整包含选区，且范围不能相同。");
    if(kind&&!["block","flow","call"].includes(kind))throw Error("请选择局部节点类型。");
    const used=new Set(tree.byId.keys());
    let id=allocateId(used);
    while(additions.has(id))id=allocateId(used);
    const value:FormValue={parentId,ref,title:title.trim()||label(ref),note:"",detail:"",lineNotes:new Map(),kind,placement:row?.p.node?.placement};
    const {peers,conflict}=siblingImpact(tree,parentId,ref);
    if(conflict)throw Error("选区与「"+conflict.entry.title+"」"+label(conflict.entry.ref)+" 冲突，请调整归属或范围。");
    const changes=peers.length?tree.wrap(value,id,row?.p.node?.wrap??[]):tree.add(value,id,
      {from:parent.entry.from,to:parent.entry.to,text:""},parent);
    if(tree.text.includes("\r\n"))for(const c of changes)c.insert=c.insert.replace(/\r?\n/g,"\r\n");
    if(siblings){
      additions.set(id,parentId);pending.push(...changes);return id;
    }
    const next=archiveTree(applyText(tree.text,changes),original.manual);
    tree.verifyProtected(next);
    if(next.nodes.length!==tree.nodes.length+1||next.byId.get(id)?.parent?.entry.id!==parentId||
      tree.nodes.some(n=>next.byId.get(n.entry.id)?.parent?.entry.id!==(peers.includes(n)?id:n.parent?.entry.id)))
      throw Error("请核对新增节点的归属和范围。");
    tree=next;
    return id;
  }
  for(const row of siblings??rows){
    const {plan,p,mode,target}=row,{fn,sameRange,symbol,declarations,stored}=plan.analysis;
    if(plan.path!==path||plan.exists!==exists||plan.analysis.tree.text!==before)
      throw Error("同一批次需要使用同一篇笔记的同一版本。");
    if(plan.existingOnly.length&&(!plan.existingOnly.includes(target)||mode==="block"))
      throw Error("混排笔记只能补充已有步骤。");
    const input=p.node;
    let id=target;
    if(input?.parentRecord){
      id=blocks[input.parentRecord];
      if(!id)throw Error("缺少拟建父级，请一并选择。");
    }else if(target==="@function"&&fn){
      id=created.get(fn.ref.url)??create(row,fn.ref,{},"function",titles.get(fn.ref.url));
      created.set(fn.ref.url,id);
    }else if(target.startsWith("@decl:")){
      const d=[...declarations,...stored].find(d=>(d.field??"")===target.slice(6));
      if(!d)throw Error("声明已变化，请重新核对字段。");
      const key=d.ref.url+":"+d.name+"."+d.field;
      id=created.get(key)??create(row,p.ref,{manual:d});
      created.set(key,id);
    }else if(target==="@symbol"&&symbol){
      id=created.get(p.ref.url)??create(row,p.ref,{},symbol);
      created.set(p.ref.url,id);
    }
    for(const m of middleChain(input)){
      const r=parseRef(m.url);
      if(!r||!contains(r,p.ref))throw Error("中间父级未包含选区。");
      const key=JSON.stringify([id,m.url,m.kind,m.title]);
      id=created.get(key)??child(id,r,m.title,m.kind);
      created.set(key,id);
    }
    if(input&&mode==="block"&&input.kind==="function"){
      if(!fn&&target==="@pending"&&input.manualDefinition===p.ref.url&&!input.parentRecord&&
         !middleChain(input).length&&!sameRange.length&&!plan.analysis.parents.length){
        id=create(row,p.ref,{},"function",input.title);
      }else if(!fn||!identicalRange(fn.ref,p.ref)||target!=="@function"||input.parentRecord)
        throw Error("请选取尚未归档的完整函数。");
    }else if(target==="@pending"&&!input?.parentRecord){
      if(mode!=="block")throw Error("待归类片段只能新建代码块。");
      id=create(row,p.ref,{inbox:true},"block");
    }else if(mode==="block"){
      const parent=tree.byId.get(id)?.entry;
      if(!parent||sameRange.length||identicalRange(parent.ref,p.ref)||!contains(parent.ref,p.ref))
        throw Error("该选区已有步骤或缺少父节点，请改为追加到已有节点。");
      id=input?child(id,p.ref,input.title,input.kind||undefined,row):create(row,p.ref,{parent:id},"block");
      if(!siblings&&tree.byId.get(id)?.parent?.entry.id!==parent.id)throw Error("父节点已变化，请重新核对。");
    }
    const entry=tree.byId.get(id)?.entry;
    if(!siblings&&(!entry||!contains(entry.ref,p.ref)))throw Error("目标与固定版本或选区不符。");
    const changes=edits.get(id)??[];
    changes.push(row);edits.set(id,changes);
    for(const item of p.ids){
      if(!item||blocks[item])throw Error("同一条批注不能重复写入。");
      blocks[item]=id;
    }
  }
  if(pending.length){
    const next=archiveTree(applyText(tree.text,pending),original.manual);
    tree.verifyProtected(next);
    if(next.nodes.length!==tree.nodes.length+additions.size||
      tree.nodes.some(n=>next.byId.get(n.entry.id)?.parent?.entry.id!==n.parent?.entry.id)||
      [...additions].some(([id,parent])=>next.byId.get(id)?.parent?.entry.id!==parent||
        !identicalRange(next.byId.get(id)!.entry.ref,edits.get(id)![0].p.ref)))
      throw Error("请核对新增节点的归属和范围。");
    tree=next;
  }
  const expected=new Map<string,Entry>();
  const changes=[...edits].flatMap(([id,items])=>{
    const node=tree.byId.get(id)!;
    const value={...node.entry,lineNotes:new Map(node.entry.lineNotes)};
    // An explicit function definition and a quick capture may share the
    // generated owner. Apply the definition first so it cannot erase prose.
    const ordered=items.slice().sort((a,b)=>Number(b.mode==="block")-Number(a.mode==="block"));
    for(const {p,mode} of ordered){
      const text=(mode==="line"&&p.node?p.node.note:p.text).trim();
      if(p.node&&(mode==="block"||mode==="update")){
        if(mode==="block"&&items.filter(r=>r.mode==="block").length>1)throw Error("同范围拟建多个节点，请先核对或合并。");
        if(mode==="update"&&(!original.byId.has(id)||p.node.line&&!contains(value.ref,fileRange(value.ref,p.node.line,p.node.line))))throw Error("请核对正式节点。");
        if(mode==="block"&&value.kind!==(p.node.kind||undefined))throw Error("节点类型与归档位置不符。");
        applyInput(value,p.node,mode==="block");
      }else if(mode==="detail"||mode==="block"&&/[\r\n]/.test(text)){
        value.detail=[value.detail,text].filter(Boolean).join("\n\n");
      }else if(mode==="note"||mode==="block"){
        if(/[\r\n]/.test(text))throw Error("多行内容请追加到详情。");
        value.note=[value.note,text].filter(Boolean).join(" · ");
      }else if(mode==="line"){
        const line=p.ref.start;
        if(line!==p.ref.end)throw Error("多行选区请新建代码块或追加到详情。");
        value.lineNotes.set(line,[value.lineNotes.get(line),text].filter(Boolean).join(" · "));
      }else throw Error("请选择整理方式。");
    }
    expected.set(id,value);
    if(items.every(r=>r.mode==="update")&&value.title===node.entry.title&&value.note===node.entry.note&&
      value.detail===node.entry.detail&&value.status===node.entry.status&&sameNotes(value.lineNotes,node.entry.lineNotes))return [];
    return tree.edit(node,{...value,parentId:node.parent?.entry.id??""});
  });
  if(tree.text.includes("\r\n"))for(const c of changes)c.insert=c.insert.replace(/\r?\n/g,"\r\n");
  const after=applyText(tree.text,changes);
  const result=archiveTree(after);
  tree.verifyProtected(result);
  if(tree.nodes.length!==result.nodes.length)throw Error("整理后大纲结构发生变化，请检查批注格式。");
  for(const node of tree.nodes){
    const e=expected.get(node.entry.id)??node.entry;
    const next=result.byId.get(e.id),actual=next?.entry;
    if(!actual||next?.parent?.entry.id!==node.parent?.entry.id||actual.ref.url!==e.ref.url||
      actual.title!==e.title||actual.style.icon!==e.style.icon||actual.style.color!==e.style.color||actual.note!==e.note||actual.detail!==e.detail||!sameNotes(actual.lineNotes,e.lineNotes)||
      actual.kind!==e.kind||actual.target!==e.target||actual.status!==e.status||
      JSON.stringify(actual.unknownMetadata)!==JSON.stringify(e.unknownMetadata))
      throw Error("无法完整保留原分析，请检查批注格式。");
  }
  const lines=Object.fromEntries(rows.flatMap(({mode,p})=>{
    const line=mode==="line"?p.ref.start:mode==="update"?p.node?.line:undefined;
    return line?p.ids.map(id=>[id,line]):[];
  }));
  return {before,after,path,exists,blocks,...(Object.keys(lines).length?{lines}:{})};
}
