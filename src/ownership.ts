import {declaration,hasDeclaration} from "./declarations";
import type {Entry} from "./formats";
import {contains,intersects,label,rangeKey,rangeText,includesLine} from "./ranges";
import type {Ref} from "./source";
import type {OutlineTree} from "./tree";

export const sameFileIdentity=(a:Ref,b:Ref)=>a.repo.toLowerCase()===b.repo.toLowerCase()&&a.path===b.path;
export function groupId(e:Entry) {
  return e.unknownMetadata.map(s=>/^<!-- co-group ([\w-]+) -->$/.exec(s)?.[1]).find(Boolean);
}
export const pending=(e:Entry)=>!["class","trait","impl","struct","function"].includes(e.kind??"")&&e.unknownMetadata.includes("<!-- co-inbox pending -->");
export const managed=(e:Entry)=>!e.indent&&["class","trait","impl","function","struct","macro","global"].includes(e.kind||"")||!!groupId(e)||pending(e)||hasDeclaration(e)||e.unknownMetadata.includes("<!-- co-archive symbol -->");

const sourceName=(r:Ref)=>r.repo+"/"+r.path;
export const definitionReference=(e:Entry)=>e.kind==="block"&&e.unknownMetadata.includes("<!-- co-definition-ref -->")&&
  /^\[\[[^\[\]|]+#?\^co-[\w-]+\|函数定义\]\]/.test(e.note);

export const conflictsWith=(e:Entry,ref:Ref)=>!definitionReference(e)&&!sameFileIdentity(e.ref,ref);
export function verifyIdentity(entries:Entry[],ref:Ref,path=""){
  const conflict=entries.find(e=>conflictsWith(e,ref));
  if(conflict){
    const reason=conflict.ref.repo.toLowerCase()===ref.repo.toLowerCase()?"跨越源码文件":"属于另一个仓库";
    throw Error((path?path+" · ":"")+"目标已被其他源码占用，"+reason+"："+sourceName(conflict.ref)+" 与 "+sourceName(ref)+" 冲突，请更换归档目录。");
  }
}

type Node=OutlineTree["nodes"][number];
export type OwnershipCheck={
  path?:string;
  rustMethods?:ReadonlyMap<string,ReadonlySet<string>>;
  verifiedMembers?:boolean;
  intermediate?:boolean;
  transferred?:ReadonlyMap<string,Node>;
};
type PlacementCheck={original?:Node;verifiedMembers?:boolean;transfer?:boolean};
function definitionKey({entry:e,parent}:Node){
  const d=declaration(e),r=e.ref;
  if(!d&&!["function","class","trait","impl","struct","macro","global"].includes(e.kind||""))return;
  return JSON.stringify([r.repo.toLowerCase(),r.path,r.sha,r.start,r.end,rangeText(r),e.kind,d?.qualified,d?.field?parent?.entry.id:undefined]);
}

export const fragmentKind=(kind?:Entry["kind"])=>!kind||kind==="block"||kind==="flow"||kind==="call";
export const analysisNode=(e:Entry)=>fragmentKind(e.kind)&&!hasDeclaration(e)&&!pending(e)&&!definitionReference(e);

function functionOwner(parent?:Node){
  for(let n=parent;n;n=n.parent){
    if(n.entry.kind==="function")return n.entry;
    if(hasDeclaration(n.entry)||definitionReference(n.entry)||pending(n.entry)||
       n.entry.kind&&!["call","flow","block"].includes(n.entry.kind))return;
  }
}

// The source node is available before allocating transfer IDs. A wider interval
// (even in the same revision) is not evidence of the same defining function.
export function verifyPlacement(entry:Entry,parent:Node|undefined,{original,verifiedMembers,transfer}:PlacementCheck){
  if(definitionReference(entry))return;
  const p=parent?.entry;
  if(p&&!contains(p.ref,entry.ref))throw Error("选区跨越所属范围、文件或版本，请独立归档或重新选择。");
  const d=declaration(entry);
  if(d?.field){
    if(!p||declaration(p)?.qualified!==d.name||
       original?.parent&&original.parent.entry.ref.url!==p.ref.url&&(transfer||original.parent.entry.id!==p.id))
      throw Error("字段须保留在所属结构体下，跨笔记转移时请移动整个结构体。");
    return;
  }
  // Analysis follows the selected source range. Moving an existing function
  // fragment still requires the same defining function, including same-line methods.
  if(original&&(original.parent?.entry.kind==="trait"||original.parent?.entry.kind==="impl")&&
     (original.entry.kind==="function"||original.entry.kind==="global")&&
     (p?.id!==original.parent.entry.id||entry.kind!==original.entry.kind||entry.ref.url!==original.entry.ref.url)&&!verifiedMembers)
    throw Error("请保留已核对成员的原始范围与所属声明或实现。");
  if(analysisNode(entry)){
    const prior=functionOwner(original?.parent),owner=functionOwner(parent);
    const changedFunction=prior&&(!owner||(transfer||owner.id!==prior.id)&&
      (owner.ref.url!==prior.ref.url||owner.rustMethod!==prior.rustMethod));
    if((!p&&entry.kind)||(!verifiedMembers&&changedFunction))
      throw Error("片段须保留在所属节点内，不能更换所属函数。专题请使用普通引用、卡片或流程步骤。");
    return;
  }
  if(p?.kind==="class"||p?.kind==="trait"||p?.kind==="impl"){
    if(p.kind!=="class"&&entry.kind==="struct")throw Error("结构体不能归入 Trait 或 Impl。");
    if(original?.parent?.entry.id===p.id&&original.entry.kind==="function"&&
       entry.ref.url!==original.entry.ref.url&&!verifiedMembers)
      throw Error("更换方法范围前请重新核对 Rust 成员归属。");
    if(!/\.rs$/i.test(entry.ref.path)||entry.kind&&!["function","struct","global","block"].includes(entry.kind)||
       !verifiedMembers&&(transfer||original?.parent?.entry.id!==p.id))
      throw Error("请使用按所属 Class 整理，核对实际成员。");
    return;
  }
  if(p&&["function","class","trait","impl","macro","global"].includes(entry.kind||""))
    throw Error("完整定义请独立归档，通过调用点关联。");
  if(p?.kind==="struct")throw Error("结构体下只允许所属字段和分析节点。");
}

// Identity comes from the original evidence even when replacing the only root.
// Prose and native link rewrites do not change ownership.
export function verifyOwnership(before:OutlineTree,next:OutlineTree,{verifiedMembers,path="",transferred,rustMethods}:OwnershipCheck){
  const changed=new Set<Node>();
  for(const node of next.nodes){
    const {entry,parent}=node,old=before.byId.get(entry.id);
    if(old&&old.entry.rustMethod!==entry.rustMethod&&entry.kind==="function")
      throw Error("Rust 方法来源已变化，请从 Class 重新选择。");
    if(!old||old.parent?.entry.id!==parent?.entry.id||rangeKey(old.entry.ref)!==rangeKey(entry.ref)||
       old.entry.kind!==entry.kind||old.parent?.entry.kind!==parent?.entry.kind||
       (parent&&changed.has(parent)&&functionOwner(old.parent)?.id!==functionOwner(parent)?.id)||
       (old.parent&&(!parent||rangeKey(old.parent.entry.ref)!==rangeKey(parent.entry.ref))&&contains(old.parent.entry.ref,old.entry.ref))||definitionReference(old.entry)!==definitionReference(entry))
      changed.add(node);
  }
  if(changed.size){
    const original=before.nodes.find(n=>managed(n.entry))?.entry;
    const owner=original??next.nodes.find(n=>managed(n.entry))?.entry;
    if(owner){
      if(original)verifyIdentity(before.nodes.map(n=>n.entry),owner.ref,path);
      verifyIdentity(next.nodes.map(n=>n.entry),owner.ref,path);
    }
    // Grandfather existing layouts. Text edits, sorting and a move of an
    // entire subtree must not force a rewrite of legacy overlapping ranges.
    const siblings=new Map<Node,Node[]>();
    for(const n of next.nodes){
      if(!n.parent||pending(n.entry)||definitionReference(n.entry))continue;
      const peers=siblings.get(n.parent)??[];
      peers.push(n);siblings.set(n.parent,peers);
    }
    for(const n of changed){
      if(!n.parent||pending(n.entry)||definitionReference(n.entry))continue;
      const old=before.byId.get(n.entry.id);
      if(old?.parent?.entry.id===n.parent.entry.id&&rangeKey(old.entry.ref)===rangeKey(n.entry.ref))continue;
      for(const other of siblings.get(n.parent)??[]){
        const a=n.entry.ref,b=other.entry.ref;
        if(n!==other&&intersects(a,b)&&!contains(a,b)&&!contains(b,a))
          throw Error("选区与「"+other.entry.title+"」"+label(b)+" 部分交叉，请调整范围。");
      }
    }
    const seen=new Map<string,Node[]>();
    // A transfer of an entire Class preserves an existing sibling pair.
    // Introducing a new pair requires proof for BOTH names from this parse.
    const distinct=(left:Node,right:Node)=>{
      const a=left.entry,b=right.entry;
      if(a.kind!=="function"||!a.rustMethod||!b.rustMethod||a.rustMethod===b.rustMethod||
        a.ref.url!==b.ref.url||!/\.rs$/i.test(a.ref.path))return false;
      const peers=rustMethods?.get(a.ref.url);
      if(peers?.has(a.rustMethod)&&peers.has(b.rustMethod))return true;
      const x=transferred?.get(a.id),y=transferred?.get(b.id);
      return !!x?.parent&&["class","trait","impl"].includes(x.parent.entry.kind??"")&&x.parent===y?.parent&&
        x.entry.rustMethod===a.rustMethod&&y.entry.rustMethod===b.rustMethod;
    };
    for(const n of next.nodes){
      const old=before.byId.get(n.entry.id);
      if(old&&old.entry.ref.sha!==n.entry.ref.sha)
        throw Error("请通过版本复制或迁移切换提交。");
      if(old&&rangeKey(old.entry.ref)!==rangeKey(n.entry.ref)){
        for(const [line,note] of old.entry.lineNotes){
          if(includesLine(n.entry.ref,line))continue;
          // A split may carry this annotation to a newly created sibling.
          if(!next.nodes.some(s=>!before.byId.has(s.entry.id)&&s.parent===n.parent&&
             contains(old.entry.ref,s.entry.ref)&&s.entry.lineNotes.get(line)===note))
            throw Error("新范围不包含「"+old.entry.title+"」的行批注 L"+line+"。");
        }
      }
      const key=definitionKey(n);
      if(!key)continue;
      const others=seen.get(key)??[];
      for(const other of others){
        const moved=(node:Node)=>{
          const prior=before.byId.get(node.entry.id);
          return !prior||definitionKey(prior)!==key;
        };
        if((moved(n)||moved(other))&&!distinct(n,other)){
          const existing=moved(n)?other.entry:n.entry;
          throw Error("已有相同定义："+path+"#^"+existing.id+" · "+existing.title+" "+label(existing.ref));
        }
      }
      others.push(n);seen.set(key,others);
    }
  }
  for(const node of next.nodes){
    const {entry,parent}=node;
    const old=before.byId.get(entry.id);
    if(changed.has(node)){
      const origin=transferred?.get(entry.id);
      const carried=origin?.parent&&parent&&transferred?.get(parent.entry.id)===origin.parent;
      verifyPlacement(entry,parent,{original:origin??old,transfer:!!origin,
        verifiedMembers:verifiedMembers||!!carried&&["class","trait","impl"].includes(parent?.entry.kind??"")});
    }
    if(!hasDeclaration(entry))continue;
    if(old&&old.parent?.entry.id===parent?.entry.id&&rangeKey(old.entry.ref)===rangeKey(entry.ref)&&
      old.parent?.entry.ref.url===parent?.entry.ref.url&&
      before.text.slice(old.entry.from,old.entry.to)===next.text.slice(entry.from,entry.to))continue;
    const d=declaration(entry);
    if(!d)throw Error("声明标记与源码范围不符，请检查 "+entry.title+" 的永久链接。");
    if(d.field&&!changed.has(node))verifyPlacement(entry,parent,{original:old});
    if(!d.field&&parent&&entry.kind!=="struct")
      throw Error("字段须保留在所属结构体下，跨笔记转移时请移动整个结构体。");
  }
}
