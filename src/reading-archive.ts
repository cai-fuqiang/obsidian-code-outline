import {OutlineTree} from "./tree";
import {NodeDraft,type SavedDraft,type DraftSeed,type DraftResult} from "./node-draft";
import {matchDeclaration} from "./archive";
import type {ArchiveService,DestinationPlan} from "./archive-service";
import {accessDetail} from "./field-access";
import type {Entry} from "./formats";
import {contains,label} from "./ranges";
import {structure} from "./reading-snapshot";
import {conflicts,fields,keys} from "./reading-node";
import {composeReading,planBatch,type Destination} from "./reading-merge";
import type {Mode,Patch,Proposal,Suggestion} from "./reading-types";
import {parseRef} from "./source";
import {identicalRange} from "./vault-index";

function snippet({analysis:{lines,ref}}:DestinationPlan) {
  if(!lines)return "";
  const first=Math.max(1,ref.start-5);
  return lines.slice(first-1,ref.end+5).map((text,i)=>{
    const n=first+i;
    return (n>=ref.start&&n<=ref.end?"› ":"  ")+String(n).padStart(String(ref.end+5).length)+"  "+text;
  }).join("\n");
}

function options(plan:DestinationPlan,p:Proposal):Suggestion {
  const {path,paths,analysis:a}=plan,{ref,fn,sameRange,parents,stored}=a;
  const group=fn?fn.title+" · "+label(fn.ref):a.structure?.name||parents.find(e=>e.kind==="function")?.title||"其他";
  const targets:Suggestion["targets"]=[];
  const base={analysis:a,path,paths:paths.length?paths:[path],group,source:snippet(plan),targets};
  const blocked=(reason:string):Suggestion=>({...base,target:"",mode:"detail",reason});
  if(plan.offline)return blocked("固定提交源码不可用，请核对仓库映射后重试。");
  if(plan.other.some(n=>n.shared))return blocked("共享版本，请先核对原分析或建立独立快照。");
  if(a.rustAmbiguous||a.rustConflict||a.classOwners.length>1)return blocked("Rust 方法归属不唯一，请先在 Class 核对。");
  if(plan.parsed?.scan&&plan.parsed.scan.pairs.filter(f=>f.functionBody&&f.start<=ref.start&&f.close.line>=ref.end).length>1)
    return blocked("选区覆盖多个函数，请手动核对定义范围。");
  const add=(e:Entry)=>{
    const notes=[...e.lineNotes].filter(([n])=>n>=ref.start&&n<=ref.end).map(([n,s])=>"L"+n+" · "+s);
    targets.push({id:e.id,title:e.title+" · "+label(e.ref),existing:[e.note,accessDetail(e.detail),...notes].filter(Boolean).join("\n")});
  };
  if(p.path&&p.path!==path)return blocked("目标笔记已变化，请重新选择。");
  if(p.mode==="update"&&p.node?.base&&p.target){
    const n=a.tree.byId.get(p.target);
    if(!n||!contains(n.entry.ref,ref)||p.node.structure&&p.node.structure!==structure(n.entry,n.parent?.entry.id))
      return blocked("正式目标、范围或父级已变化，请重新核对。");
    add(n.entry);
    const now=fields(n.entry,p.node.line),clash=conflicts(p.node,now);
    const clear=keys.some(k=>now[k]&&!p.node![k]&&p.node!.base![k]!==p.node![k]);
    return {...base,target:p.target,mode:"update",reason:clash.length?"字段冲突 · "+clash.join("、"):clear?"清空已有字段，请单独核对":undefined};
  }
  const reasons:string[]=[];
  if(paths.length>1&&!p.path)reasons.push("多个归档笔记，请选目标");
  if(plan.other.length&&!(plan.onlyMixed&&paths.length===1&&fn&&sameRange.length===1))
    reasons.push("其他笔记有相同位置，请核对");
  const declarations=a.declarations.length?a.declarations:stored;
  const ambiguous=a.ambiguous||sameRange.length>1||declarations.length>1;
  if(ambiguous)reasons.push("多个归属，请选节点");
  if(stored.length)reasons.push("已有手动声明，请核对范围");
  if(fn&&sameRange.length!==a.exact.length)reasons.push("已有节点类型不同，请核对归属");
  if(plan.existingOnly.length){
    reasons.push("混排笔记，仅可补充已有步骤，请核对原文");
    for(const id of plan.existingOnly){
      const node=a.tree.byId.get(id);
      if(!node||!identicalRange(node.entry.ref,ref))return blocked("已有步骤发生变化，请重新核对。");
      add(node.entry);
    }
  }else if(declarations.length){
    for(const d of declarations){
      const found=matchDeclaration(a,d).existing;
      if(found)add(found);
      else targets.push({id:"@decl:"+(d.field||""),title:"新建 "+d.name+(d.field?"."+d.field:"")+" · "+label(d.ref),existing:""});
    }
  }else{
    for(const entry of [...sameRange,...parents])add(entry);
    if(!targets.length){
      if(fn)targets.push({id:"@function",title:"新建 "+group,existing:""});
      else if(a.symbol)targets.push({id:"@symbol",title:"新建 "+a.title,existing:""});
      else {
        targets.push({id:"@pending",title:"待归类 · "+label(ref),existing:""});
        reasons.push(p.node?.kind==="function"?"请单独核对人工指定的完整函数范围":"未识别完整定义，仅可保留为待归类代码块");
      }
    }
  }
  if(p.target&&!targets.some(t=>t.id===p.target))return blocked("目标节点已变化，请重新选择。");
  const target=p.target??(ambiguous||plan.existingOnly.length>1?"":targets[0].id);
  const selected=a.tree.byId.get(target)?.entry;
  const exact=selected&&identicalRange(selected.ref,ref);
  const long=p.text.length>160||/[\n\r]/.test(p.text);
  const occupied=targets.some(t=>{
    const e=a.tree.byId.get(t.id)?.entry;
    return e&&[...e.lineNotes.keys()].some(n=>n>=ref.start&&n<=ref.end);
  });
  const hasText=exact&&(selected.note||selected.detail);
  if(occupied||hasText)reasons.push("已有内容，请核对合并方式");
  if(long&&!p.node)reasons.push("长批注，请核对详情");
  let mode:Mode="line";
  if(declarations.length||target==="@symbol")mode=selected||long?"detail":"note";
  else if(target==="@pending")mode="block";
  else if(exact)mode="detail";
  else if(ref.start!==ref.end)mode=fn&&identicalRange(fn.ref,ref)?(long?"detail":"note"):"block";
  else if(occupied||long)mode="detail";
  return {...base,target,mode:p.mode??mode,reason:reasons.join(" · ")||undefined};
}

function validate(p:Proposal){
  const ref=parseRef(p.ref.url);
  if(!ref||!identicalRange({...p.ref,ranges:undefined},ref)||p.ref.repo!==ref.repo||p.ref.url!==ref.url)
    throw Error("请核对固定提交和行号。");
  if(!p.ids.length||!p.node&&!p.text.trim()||/\0|<!--\s*\/?co-|<!--\s*code-outline/i.test(p.text))
    throw Error("批注为空或含有保留的格式标记。");
}

type Prepare=ReturnType<ArchiveService["prepareBatch"]>;
async function resolve(prepare:Prepare,p:Proposal):Promise<Destination>{
  validate(p);
  const plan=await prepare(p.ref,p.path);
  const {target,mode,reason,targets}=options(plan,p);
  if(plan.ambiguous||p.path&&plan.path!==p.path||!target||!targets.some(t=>t.id===target))
    throw Error(reason||"请选择有效目标。");
  return {p,plan,target,mode};
}

// One instance belongs to one open inbox. Only a fresh, unmodified preview
// from this instance can enter the serialized archive writer, at most once.
export class ReadingArchive {
  private readonly suggestions:Prepare;
  private readonly contributions=new WeakMap<Patch,Destination[]>();
  private readonly seeds=new WeakMap<Patch,DraftSeed>();
  private readonly previews=new WeakMap<Patch,()=>Promise<void>>();
  constructor(private service:ArchiveService){
    this.suggestions=service.prepareBatch(undefined,true);
  }
  async suggest(p:Proposal):Promise<Suggestion>{
    try{
      validate(p);
      return options(await this.suggestions(p.ref,p.path),p);
    }catch(error){
      return {path:"",paths:[],target:"",targets:[],group:"待确认",mode:"detail",source:"",
        reason:error instanceof Error?error.message:String(error)};
    }
  }
  async preview(group:Proposal[],scope?:{requested:ReadonlySet<string>;skip:(id:string,reason:string)=>void}):Promise<Patch>{
    if(!group.length)throw Error("请选择要写入的批注。");
    const prepare=this.service.prepareBatch(undefined,true);
    const approved=JSON.stringify(group);
    const resolved=await Promise.all(group.map(async p=>{
      try{return await resolve(prepare,p);}
      catch(e){
        if(!scope)throw e;
        for(const id of p.ids)scope.skip(id,String(e));
      }
    }));
    const original=resolved.filter((r):r is Destination=>!!r);
    if(approved!==JSON.stringify(group))throw Error("选择已变化，请重新预览。");
    const batch=scope&&planBatch(original,scope.requested);
    if(scope)batch?.issues.forEach((reason,id)=>scope.skip(id,reason));
    const rows=batch?.rows??original;
    if(!rows.length)throw Error("本篇没有独立可写入的项目。");
    const patch=batch?.patch??composeReading(rows);
    const itemRefs=Object.fromEntries(rows.flatMap(({p})=>p.ids.map(id=>[id,p.ref])));
    this.contributions.set(patch,rows);
    this.seeds.set(patch,{...patch,itemRefs,manual:rows[0].plan.analysis.tree.manual,
      restricted:rows.some(r=>!!r.plan.existingOnly.length)});
    if(patch.lines)Object.freeze(patch.lines);
    Object.freeze(patch.blocks);Object.freeze(patch);
    this.previews.set(patch,async()=>{
      if(approved!==JSON.stringify(group))throw Error("选择已变化，请重新预览。");
      const check=this.service.prepareBatch(undefined,true);
      const checked=new Set<string[]>();
      for(const {p,plan,target,mode} of rows){
        const current=await resolve(check,p),next=current.plan;
        const source=plan.analysis.lines!,fresh=next.analysis.lines!;
        if(!checked.has(source)){
          if(source.length!==fresh.length||source.some((line,i)=>line!==fresh[i]))throw Error("源码已变化，请重新预览。");
          checked.add(source);
        }
        if(next.path!==patch.path||next.exists!==patch.exists||next.analysis.tree.text!==patch.before||
          current.target!==target||current.mode!==mode||next.paths.length!==plan.paths.length||
          next.paths.some(path=>!plan.paths.includes(path)))
          throw Error("归档笔记或目标已变化，请重新预览。");
      }
      if(approved!==JSON.stringify(group))throw Error("选择已变化，请重新预览。");
    });
    return patch;
  }
  seed(patch:Patch){
    const seed=this.seeds.get(patch);
    if(!seed)throw Error("请重新生成草稿。");
    return seed;
  }
  // Rebuild from the approved proposal and saved actions, never accept a
  // replacement Markdown document from the UI or progress file.
  reviewed(base:Patch,saved:SavedDraft|undefined,shown:DraftResult){
    const draft=new NodeDraft(this.seed(base)),verify=this.previews.get(base);
    if(!verify||saved&&draft.resume(saved).length)throw Error("请重新核对未匹配的草稿。");
    const patch=draft.result();
    if(!patch||JSON.stringify(patch)!==JSON.stringify(shown))throw Error("节点草稿已变化，请重新预览。");
    // Editing invalidates the reviewed patch in ReadingSession. The base may be previewed again.
    if(patch.lines)Object.freeze(patch.lines);
    Object.freeze(patch.blocks);Object.freeze(patch.manual);Object.freeze(patch);
    this.previews.set(patch,verify);
    // Use the verified replay, including generated IDs and manual children,
    // to retain only operations on excluded nodes. They can be resumed later
    // without reapplying an already committed manual addition.
    const after=new OutlineTree(patch.after);
    // A recipient can combine independent sources. Keeping one line of a
    // block must not acknowledge a different line erased in the workbench.
    for(const {p,mode} of this.contributions.get(base)??[]){
      const source=p.ids[0],id=patch.blocks[source];
      if(!id)continue;
      const line=patch.lines?.[source];
      const old=draft.before.byId.get(id)?.entry;
      const planned=fields(draft.base.byId.get(id)!.entry,line);
      const current=fields(after.byId.get(id)!.entry,line);
      const contributed=line?["note"] as const:mode==="note"||mode==="detail"?[mode] as const:
        mode==="update"?keys.filter(k=>p.node?.base&&p.node[k]!==p.node.base[k]):[];
      const before=old&&fields(old,line);
      const changed=contributed.filter(k=>planned[k]!==(before?.[k]??""));
      // A shared paragraph may still have text from other appenders.
      // Detect the exact undo of one append without requiring verbatim
      // retention of prose that the reviewer intentionally rewrote.
      const removed=(mode==="detail"||mode==="note")&&(()=>{
        const separator=mode==="detail"?"\n\n":" · ";
        const whole=separator+planned[mode]+separator;
        const contribution=separator+p.text.trim();
        const index=whole.lastIndexOf(contribution+separator);
        return index>=0&&whole.slice(0,index)+whole.slice(index+contribution.length)===
          separator+current[mode]+separator;
      })();
      if(removed||changed.length&&changed.every(k=>current[k]===(before?.[k]??"")||!!planned[k]&&!current[k]))
        throw Error((line?"行批注 L"+line:"来源的新增字段")+" 已清空，请恢复内容或返回列表调整选择。");
    }
    const leftover=draft.save();
    leftover.ops=leftover.ops.filter(op=>{
      const n=draft.tree.byId.get(op.id);
      return op.type!=="toggle"&&n&&(draft.disabled(n)||!after.byId.has(op.id));
    });
    leftover.sources=Object.keys(base.blocks).filter(id=>!patch.blocks[id]);
    return {patch,leftover:leftover.ops.length?leftover:undefined};
  }
  async write(patch:Patch,beforeWrite?:()=>Promise<void>){
    const verify=this.previews.get(patch);
    if(!verify)throw Error("确认已失效，请重新预览。");
    this.previews.delete(patch);
    await this.service.saveReading(patch,verify,beforeWrite);
    if("manual" in patch)this.service.remember(patch.path,(patch as DraftResult).manual);
  }
}
