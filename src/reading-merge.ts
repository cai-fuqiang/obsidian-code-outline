import {archiveEdit,archiveTree,inspectArchive,type ArchiveChoice} from "./archive";
import type {DestinationPlan} from "./archive-service";
import {sameNotes} from "./annotations";
import type {Entry} from "./formats";
import type {FormValue} from "./modal";
import type {Mode,Patch,Proposal} from "./reading-types";
import {contains} from "./ranges";
import type {Ref} from "./source";
import {applyText} from "./transfer";
import {identicalRange} from "./vault-index";

export type Destination={p:Proposal;plan:DestinationPlan;target:string;mode:Mode};

// Resolve newly suggested parents once per physical definition, then apply
// all textual changes to each node at once. Nothing here accesses the vault.
export function composeReading(rows:Destination[]):Patch{
  const {path,exists,analysis:{tree:original}}=rows[0].plan;
  const before=original.text;
  let tree=original;
  const blocks:Record<string,string>=Object.create(null);
  const created=new Map<string,string>(),edits=new Map<string,Destination[]>();
  function create(row:Destination,ref:Ref,choice:ArchiveChoice,kind?:FormValue["kind"]){
    const {plan}=row;
    const a=inspectArchive(tree.text,ref,plan.analysis.lines,undefined,undefined,{tree,source:plan.parsed});
    const value:FormValue={ref,kind,title:"",parentId:"",note:"",detail:"",lineNotes:new Map()};
    const result=archiveEdit(a,value,{group:a.group,...choice});
    if(tree.byId.has(result.entry.id))throw Error("该位置已有节点，请选中原节点追加内容。");
    tree=archiveTree(result.text,original.manual);
    return result.entry.id;
  }
  for(const row of rows){
    const {plan,p,mode,target}=row,{fn,sameRange,symbol,declarations,stored}=plan.analysis;
    if(plan.path!==path||plan.exists!==exists||plan.analysis.tree.text!==before)
      throw Error("同一批次需要使用同一篇笔记的同一版本。");
    if(plan.existingOnly.length&&(!plan.existingOnly.includes(target)||mode==="block"))
      throw Error("混排笔记只能补充已有步骤。");
    let id=target;
    if(target==="@function"&&fn){
      id=created.get(fn.ref.url)??create(row,fn.ref,{},"function");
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
    if(target==="@pending"){
      if(mode!=="block")throw Error("待归类片段只能新建代码块。");
      id=create(row,p.ref,{inbox:true},"block");
    }else if(mode==="block"){
      const parent=tree.byId.get(id)?.entry;
      if(!parent||sameRange.length||identicalRange(parent.ref,p.ref)||!contains(parent.ref,p.ref))
        throw Error("该选区已有步骤或缺少父节点，请改为追加到已有节点。");
      id=create(row,p.ref,{parent:id},"block");
      if(tree.byId.get(id)?.parent?.entry.id!==parent.id)throw Error("父节点已变化，请重新核对。");
    }
    const entry=tree.byId.get(id)?.entry;
    if(!entry||!contains(entry.ref,p.ref))throw Error("目标与固定版本或选区不符。");
    const changes=edits.get(id)??[];
    changes.push(row);edits.set(id,changes);
    for(const item of p.ids){
      if(!item||blocks[item])throw Error("同一条批注不能重复写入。");
      blocks[item]=id;
    }
  }
  const expected=new Map<string,Entry>();
  const changes=[...edits].flatMap(([id,items])=>{
    const node=tree.byId.get(id)!;
    const value={...node.entry,lineNotes:new Map(node.entry.lineNotes)};
    for(const {p,mode} of items){
      const text=p.text.trim();
      if(mode==="detail"||mode==="block"&&/[\r\n]/.test(text)){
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
      actual.note!==e.note||actual.detail!==e.detail||!sameNotes(actual.lineNotes,e.lineNotes)||
      actual.kind!==e.kind||actual.target!==e.target||actual.status!==e.status||
      JSON.stringify(actual.unknownMetadata)!==JSON.stringify(e.unknownMetadata))
      throw Error("无法完整保留原分析，请检查批注格式。");
  }
  return {before,after,path,exists,blocks};
}
