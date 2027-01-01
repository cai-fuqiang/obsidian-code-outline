import {sameNotes} from "./annotations";
import {declaration} from "./declarations";
import {nodeText,type Entry} from "./formats";
import {kindStyle,type Kind} from "./kinds";
import {groupId,pending,verifyPlacement} from "./ownership";
import {contains,fileRange,includesLine,label,rangeKey} from "./ranges";
import type {Patch} from "./reading-types";
import {parseRef,type Ref} from "./source";
import {allocateId,applyText,type TextChange} from "./transfer";
import {OutlineTree,retab,type Move} from "./tree";

export type DraftSeed=Patch & {root?:string; manual?:ReadonlySet<string>; restricted?:boolean; itemRefs?:Record<string,Ref>};
type Node=OutlineTree["nodes"][number];
type Fields=Pick<Entry,"title"|"note"|"detail"|"status"|"style"> & {notes:[number,string][]};
type Add={type:"add";id:string;parent:string;after?:string;url:string;kind:"block"|"call"|"flow"|"function";title:string};
type Retype={type:"kind";id:string;kind:Kind|"";wrapper?:string};
type Op=Add|Retype|{type:"move";id:string;move:Move}|{type:"delete"|"toggle";id:string}|{type:"edit";id:string;fields:Fields};
export type PendingLine={line:number;draft:string};
export type PendingOp=PendingLine & {type:"pending";id:string;file:string};
export type SavedDraft={sources?:string[];ops:(Op|PendingOp)[]; keys:Record<string,string>;updatedAt?:number;focus?:string};
type State={tree:OutlineTree; edits:Map<string,Fields>; off:Set<string>; added:Set<string>; moved:Set<string>; ops:Op[]};
export type DraftResult=Patch & {manual:string[];added:number;updated:number;moved:number;ref:Ref};
const fields=(e:Entry):Fields=>({title:e.title,note:e.note,detail:e.detail,status:e.status,style:e.style,notes:[...e.lineNotes]});
const parentId=(n:Node)=>n.parent?.entry.id||"";
const fragments=["block","flow","call",""] as const;
function identity(key:string){
  const [id,ref,kind,method,decl,title,note,detail,notes,status,style,items]=JSON.parse(key);
  const original:Fields={title,note,detail,notes,status:status??undefined,style};
  return {source:JSON.stringify([id,ref,kind,method,decl]),original,items:items as string[]};
}
// An edit stores a complete snapshot. Replay only the fields changed by the
// author so that adding another item to a function keeps its new annotations.
function mergeFields(base:Fields,draft:Fields,current:Fields,explicit=false):Fields{
  function merge<T>(old:T,edited:T,fresh:T){
    if(edited===old)return fresh;
    if(!explicit&&fresh!==old&&fresh!==edited)throw Error("同一字段已变化。");
    return edited;
  }
  const notes=new Map(current.notes),before=new Map(base.notes),after=new Map(draft.notes);
  for(const line of new Set([...before.keys(),...after.keys()])){
    const value=merge(before.get(line),after.get(line),notes.get(line));
    if(value===undefined)notes.delete(line);else notes.set(line,value);
  }
  return {title:merge(base.title,draft.title,current.title),note:merge(base.note,draft.note,current.note),
    detail:merge(base.detail,draft.detail,current.detail),status:merge(base.status,draft.status,current.status),
    style:{color:merge(base.style.color,draft.style.color,current.style.color),icon:merge(base.style.icon,draft.style.icon,current.style.icon)},
    notes:[...notes]};
}
// Earlier progress files contain one full snapshot per focus change.
function snapshots(ops:SavedDraft["ops"]){
  const seen=new Set<string>();
  return ops.slice().reverse().filter(op=>{
    if(op.type==="kind")seen.delete(op.id);
    if(op.type!=="edit")return true;
    if(seen.has(op.id))return false;
    seen.add(op.id);return true;
  }).reverse();
}
function withGroup(text:string,entry:Entry){
  const group=groupId(entry);
  return group?text.replace(/ \^co-[\w-]+(?=\n|$)/," <!-- co-group "+group+" -->$&"):text;
}
function change(tree:OutlineTree,changes:TextChange[],manual=tree.manual){
  if(tree.text.includes("\r\n"))changes=changes.map(c=>({...c,insert:c.insert.replace(/\r?\n/g,"\r\n")}));
  const next=new OutlineTree(applyText(tree.text,changes),manual);
  tree.verifyProtected(next);
  if(next.nodes.length!==next.byId.size)throw Error("块 ID 重复，请重新审核。");
  return next;
}

// Structural operations use the same Markdown boundaries and ownership checks as
// the live outline. Typing only replaces a field overlay, never reparses the note.
export class NodeDraft {
  readonly before:OutlineTree;
  readonly base:OutlineTree;
  readonly targets:Set<string>;
  readonly scope:Set<string>;
  private readonly identities=new Map<string,string>();
  private state:State;
  get tree(){return this.state.tree;}
  get changes(){return this.state.ops.length;}
  constructor(readonly seed:DraftSeed){
    this.before=new OutlineTree(seed.before);
    this.base=new OutlineTree(seed.after,seed.manual);
    this.targets=new Set(Object.values(seed.blocks));
    if(seed.root)this.targets.add(seed.root);
    for(const n of this.base.nodes)if(!this.before.byId.has(n.entry.id))this.targets.add(n.entry.id);
    this.scope=new Set(this.base.nodes.filter(n=>this.targets.has(n.entry.id)).map(n=>n.block));
    this.state={tree:this.base,edits:new Map(),off:new Set(),added:new Set(),moved:new Set(),ops:[]};
  }
  get rows(){return this.tree.nodes.filter(n=>this.scope.has(n.block)||this.state.added.has(n.entry.id)||this.targets.has(n.entry.id));}
  checkpoint(){return this.state;}
  restore(s:State){this.state=s;}
  node(id:string){
    const n=this.tree.byId.get(id);
    if(!n)throw Error("节点已变化，请重新选择。");
    return n;
  }
  auto(id:string){return this.targets.has(id);}
  hand(id:string){return this.state.added.has(id);}
  editable(id:string){return this.auto(id)||this.hand(id);}
  disabled(n:Node):boolean{
    // A generated owner with only an excluded fragment has nothing to save.
    if(n.firstChild&&n.count===n.firstChild.count+1&&this.state.off.has(n.firstChild.entry.id)&&
      this.wrapped(n.firstChild)&&!this.state.edits.has(n.entry.id))return true;
    for(let p:Node|undefined=n;p;p=p.parent)
      if(this.state.off.has(p.entry.id)&&(p===n||!this.before.byId.has(p.entry.id)))return true;
    return false;
  }
  value(id:string):Entry{
    const e=this.node(id).entry,f=this.state.edits.get(id);
    return f?{...e,title:f.title,note:f.note,detail:f.detail,style:f.style,status:f.status,lineNotes:new Map(f.notes)}:e;
  }
  edit(id:string,patch:Partial<Fields>,join=false){
    this.apply({type:"edit",id,fields:{...fields(this.value(id)),...patch}},join);
  }
  private wrapped(n:Node){
    return !!n.parent&&this.state.ops.some(op=>op.type==="kind"&&op.id===n.entry.id&&op.wrapper===parentId(n));
  }
  typeChoices(id:string):readonly string[]{
    const n=this.node(id),e=n.entry;
    if(!this.editable(id)||this.disabled(n)||this.before.byId.has(id)||this.seed.restricted||
      id===this.seed.root||["class","trait","impl"].includes(n.parent?.entry.kind??"")||e.rustMethod||declaration(e)||e.target||
      e.unknownMetadata.some(m=>m!=="<!-- co-group "+groupId(e)+" -->"&&m!=="<!-- co-inbox pending -->")||
      this.state.ops.some(op=>op.type==="kind"&&op.wrapper===id))return [];
    if(pending(e))return fragments;
    if(n.parent)return this.wrapped(n)?[...fragments,"function"]:fragments;
    return e.kind==="function"?["function",...fragments]:[];
  }
  retype(id:string,kind:Retype["kind"]){
    const n=this.node(id);
    const wrapper=!n.parent&&n.entry.kind==="function"?allocateId(new Set(this.tree.byId.keys())):undefined;
    this.apply({type:"kind",id,kind,wrapper});
  }
  private changeType(n:Node,op:Retype){
    const {id,wrapper}=op,kind=op.kind||undefined,e=n.entry,tree=this.tree;
    if(!this.typeChoices(id).includes(op.kind)||kind===e.kind)throw Error("请保留定义、声明或已有节点的类型。");
    const old=kindStyle(e.kind),next=kindStyle(kind),custom=this.value(id).style;
    const style={color:custom.color===old.color?next.color:custom.color,icon:custom.icon===old.icon?next.icon:custom.icon};
    const edits=new Map(this.state.edits),added=new Set(this.state.added);
    const prior=edits.get(id);
    if(prior)edits.set(id,{...prior,style});
    let changes:TextChange[];
    if(!n.parent&&e.kind==="function"){
      // Keep the function and its version group. The annotated child keeps
      // the original ID, including all links from the reading receipts.
      if(!wrapper||!/^co-[\w-]+$/.test(wrapper)||tree.byId.has(wrapper))throw Error("请重新选择函数。");
      const roots=Object.entries(this.seed.blocks).flatMap(([item,target])=>target===id?this.seed.itemRefs?.[item]??[]:[]);
      const lines=[...e.lineNotes.keys(),...this.value(id).lineNotes.keys()];
      const ranges=[...roots,...tree.nodes.slice(n.index+1,n.index+1+n.count).map(c=>c.entry.ref)];
      const ref=roots.length?fileRange(e.ref,Math.min(...ranges.map(r=>r.start),...lines),Math.max(...ranges.map(r=>r.end),...lines)):e.ref;
      if(!contains(e.ref,ref))throw Error("选区不在当前函数中。");
      const parent=withGroup(nodeText({ref:e.ref,title:e.title,kind:"function",note:"",detail:"",lineNotes:new Map(),parentId:""},wrapper,""),e);
      const child=nodeText({...e,kind,style,ref,parentId:wrapper},id,"  ");
      const rest=retab(tree.text.slice(e.to,n.end),"","  ");
      changes=[{from:e.from,to:n.end,insert:parent+"\n"+child+rest}];
      added.add(wrapper);
    }else if(kind==="function"&&n.parent){
      const p=n.parent,root=p.entry;
      if(!this.wrapped(n)||p.count!==n.count+1||edits.has(root.id)||this.state.moved.has(root.id))
        throw Error("父函数已编辑或已有其他子节点，请先核对父函数。");
      const text=withGroup(nodeText({...e,kind,style,ref:root.ref,parentId:""},id,""),root);
      changes=[{from:root.from,to:n.end,insert:text+retab(tree.text.slice(e.to,n.end),e.indent,"")}];
      added.delete(root.id);
    }else{
      changes=tree.edit(n,{...e,kind,style,parentId:parentId(n)});
    }
    const result=change(tree,changes),updated=result.byId.get(id)?.entry;
    if(!updated||updated.kind!==kind||updated.unsafeMetadata||!sameNotes(updated.lineNotes,e.lineNotes)||
      result.nodes.length!==tree.nodes.length+added.size-this.state.added.size||
      updated.detail!==e.detail||updated.note!==e.note||updated.title!==e.title||
      tree.nodes.some(c=>c!==n&&!(kind==="function"&&c===n.parent)&&
        result.byId.get(c.entry.id)?.parent?.entry.id!==c.parent?.entry.id))
      throw Error("修改类型无法完整保留原节点。");
    return {tree:result,edits,added};
  }
  add(parent:string,ref:Ref,kind:Add["kind"],title:string,after?:string){
    const id=allocateId(new Set(this.tree.byId.keys()));
    this.apply({type:"add",parent,id,url:ref.url,kind,title,after});
    return id;
  }
  private insert(op:Add){
    const {id,parent,kind,after}=op,tree=this.tree,ref=parseRef(op.url);
    if(!ref||!/^co-[\w-]+$/.test(id)||tree.byId.has(id)||this.seed.restricted||
      !["block","call","flow","function"].includes(kind)||!op.title.trim()||/[\r\n]/.test(op.title))throw Error("请核对新节点与目标笔记。");
    const anchor=parent?this.node(parent):undefined;
    if(anchor&&(!this.rows.includes(anchor)||this.disabled(anchor)&&!this.before.byId.has(parent)))throw Error("请先启用父节点。");
    if((kind==="function")!==!anchor)throw Error("函数定义须独立归档，逻辑块和调用点需要父节点。");
    if(!anchor&&!this.rows.some(n=>n.entry.ref.url.split("#")[0]===ref.url.split("#")[0]))throw Error("请选择本篇相同文件和提交的函数。");
    if(tree.nodes.some(n=>n.entry.ref.url===ref.url&&n.entry.kind===kind))throw Error("该位置已有同类节点，请选原节点编辑。");
    if(after&&parentId(this.node(after))!==parent)throw Error("请重新选择同级节点。");
    const value={ref,kind,title:op.title.trim(),note:"",detail:"",lineNotes:new Map<number,string>(),parentId:parent,
      style:kindStyle(kind),placement:after?{at:"after" as const,ref:after}:undefined};
    const edits=tree.add(value,id,{from:anchor?.entry.from??tree.text.length,to:tree.text.length,text:""},anchor,!parent);
    const manual=new Set(tree.manual);
    if(after)manual.add(parent);
    const next=change(tree,edits,manual);
    const created=next.byId.get(id);
    if(!created||created.entry.title!==value.title||created.entry.ref.url!==ref.url||parentId(created)!==parent||
      next.nodes.length!==tree.nodes.length+1||created.entry.unsafeMetadata||
      tree.nodes.some(n=>next.byId.get(n.entry.id)?.parent?.entry.id!==n.parent?.entry.id))throw Error("新增节点无法安全解析。");
    return next;
  }
  // All movement affordances resolve to one action, including the parent picker.
  destination(id:string,move:Move){
    const n=this.node(id),tree=this.tree;
    if(!this.editable(id)||this.disabled(n)||this.seed.restricted||id===this.seed.root)throw Error("该节点不能移动。");

    let parent=n.parent;
    if(move.type==="indent"){
      const siblings=tree.nodes.filter(p=>p.block===n.block&&p.parent===n.parent);
      parent=siblings[siblings.indexOf(n)-1];
      if(!parent)throw Error("没有可用的前一项。");
    }else if(move.type==="outdent")parent=n.parent?.parent;
    else if(["before","after","inside"].includes(move.type)){
      const t=this.node(move.target||"");
      if(t.block!==n.block)throw Error("只能在同一大纲内移动。");
      if(t.index>=n.index&&t.index<=n.index+n.count)throw Error("不能移入自身或后代。");
      parent=move.type==="inside"?t:t.parent;
      if(!move.cross&&parent!==n.parent)throw Error("跨层级请按住 Shift。");
    }
    if(parent!==n.parent){
      if(["class","trait","impl"].includes(n.parent?.entry.kind??"")||declaration(n.entry)||!parent)throw Error("请保留原定义或声明归属。");
      if(this.disabled(parent)&&!this.before.byId.has(parent.entry.id))throw Error("请先启用目标父节点。");
      if(!contains(parent.entry.ref,n.entry.ref))throw Error("父节点必须包含选区，且文件和提交相同。");
      verifyPlacement(n.entry,parent,{original:n});
    }
    return parent;
  }
  apply(op:Op,join=false){
    const s=this.state,id=op.id;
    let {tree,off,edits,added,moved}=s;
    if(op.type==="add"){
      tree=this.insert(op);
      added=new Set(added).add(id);
    }else{
      const n=this.node(id);
      if(!this.editable(id))throw Error("已有上下文节点只供定位。");
      if(op.type==="kind"){
        ({tree,edits,added}=this.changeType(n,op));
      }else if(op.type==="edit"){
        const f=op.fields;
        if(!f||![f.title,f.note,f.detail].every(v=>typeof v==="string")||!f.style||!Array.isArray(f.notes)||
          f.notes.some(pair=>!Array.isArray(pair)||typeof pair[1]!=="string"||!Number.isSafeInteger(pair[0])))
          throw Error("草稿内容损坏，请重新核对。");
        edits=new Map(edits).set(id,op.fields);
      }else if(op.type==="toggle"){
        if(id===this.seed.root||added.has(id))throw Error("请保留主节点或删除手动草稿。");
        if(this.before.byId.has(id)&&moved.has(id))throw Error("请先撤销此节点的移动再取消更新。");
        if(!off.has(id)&&!this.before.byId.has(id)&&tree.nodes.slice(n.index+1,n.index+n.count+1).some(c=>this.before.byId.has(c.entry.id)))
          throw Error("请先将已有节点移出这棵子树。");
        off=new Set(off);
        if(off.has(id))off.delete(id);else off.add(id);
      }else if(op.type==="delete"){
        const children=tree.nodes.slice(n.index,n.index+n.count+1);
        if(children.some(c=>!added.has(c.entry.id)))throw Error("请先移出非手动节点。");
        tree=change(tree,tree.remove(n,true));
        added=new Set(added);edits=new Map(edits);moved=new Set(moved);
        for(const c of children){added.delete(c.entry.id);edits.delete(c.entry.id);moved.delete(c.entry.id);}
      }else if(op.type==="move"){
        const parent=this.destination(id,op.move);
        const result=tree.move(n,op.move);
        if(!result)return false;
        const manual=new Set(tree.manual);
        if(parent)manual.add(parent.entry.id);
        tree=change(tree,result.changes,manual);
        if(tree.nodes.length!==s.tree.nodes.length||s.tree.nodes.some(old=>{
          const retained=tree.byId.get(old.entry.id);
          return !retained||parentId(retained)!==(old===n?result.parentId:parentId(old));
        }))
          throw Error("移动会改变其他节点归属。");
        moved=new Set(moved).add(id);
      }else throw Error("无法识别草稿操作。");
    }
    const last=s.ops.at(-1);
    const replace=join&&op.type==="edit"&&last?.type==="edit"&&last.id===id;
    this.state={tree,edits,added,moved,off,ops:[...(replace?s.ops.slice(0,-1):s.ops),op]};
    return true;
  }
  private key(n:Node){
    const e=n.entry;
    let key=this.identities.get(e.id);
    if(!key){
      key=JSON.stringify([this.before.byId.has(e.id)?e.id:"",rangeKey(e.ref),e.kind,e.rustMethod,declaration(e)?.qualified,
        e.title,e.note,e.detail,[...e.lineNotes],e.status,e.style,
        Object.keys(this.seed.blocks).filter(item=>this.seed.blocks[item]===e.id)]);
      this.identities.set(e.id,key);
    }
    return key;
  }
  save(pending:PendingOp[]=[],focus?:string):SavedDraft{
    const keys:Record<string,string>={};
    // Keep only identities referenced by actual edits in local round progress.
    const remember=(id?:string)=>{
      const node=id&&this.base.byId.get(id);
      if(node)keys[node.entry.id]=this.key(node);
    };
    for(const op of this.state.ops){
      remember(op.id);
      if(op.type==="add"){remember(op.parent);remember(op.after);}
      if(op.type==="move")remember(op.move.target);
    }
    for(const item of pending)remember(item.id);
    remember(focus);
    return {keys,sources:Object.keys(this.seed.blocks),ops:[...snapshots(this.state.ops),...pending],...(focus?{focus}:{})};
  }
  applySnapshot(id:string,op:Extract<Op,{type:"edit"}>,key?:string){
    const current=fields(this.value(id));
    this.edit(id,key?mergeFields(identity(key).original,op.fields,current,true):op.fields);
  }
  resume(saved:SavedDraft,line?:(id:string,item:PendingLine)=>void,focus?:(id:string)=>void){
    const lookup=new Map<string,string>(),unmatched:SavedDraft["ops"]=[];
    const sources=new Map<string,string>();
    for(const n of this.base.nodes){
      if(!this.scope.has(n.block))continue;
      const key=this.key(n);
      lookup.set(key,lookup.has(key)?"":n.entry.id);
      const {source}=identity(key);
      sources.set(source,sources.has(source)?"":n.entry.id);
    }
    const map=(id:string,allowMoreItems=false)=>{
      if(!id)return id;
      if(!Object.hasOwn(saved.keys,id)){
        if(this.base.byId.has(id))throw Error("该节点已经写入，请核对原文。");
        return id;
      }
      const key=saved.keys[id],next=lookup.get(key);
      if(next)return next;
      const {source,items}=identity(key),target=sources.get(source);
      if(!allowMoreItems||!target||!items.length||!items.every(item=>this.seed.blocks[item]===target))throw Error("来源已变化。");
      return target;
    };
    for(const op of snapshots(saved.ops)){
      try{
        if(op.type==="edit"&&saved.keys[op.id]&&!lookup.has(saved.keys[op.id])){
          const {source,items,original}=identity(saved.keys[op.id]),id=sources.get(source);
          if(!id||!items.length||!items.every(item=>this.seed.blocks[item]===id))throw Error("选中的原稿已变化。");
          this.edit(id,mergeFields(original,op.fields,fields(this.node(id).entry)));
          continue;
        }
        const id=map(op.id,op.type==="kind"||op.type==="pending");
        if(op.type==="pending"){
          if(!line||!this.canResumeLine(id,op))throw Error("行批注需要核对。");
          line(id,{line:op.line,draft:op.draft});
        }else if(op.type==="add")this.apply({...op,id,parent:map(op.parent),after:op.after&&map(op.after)});
        else if(op.type==="move")this.apply({...op,id,move:{...op.move,target:op.move.target&&map(op.move.target)}});
        else this.apply({...op,id});
      }catch{unmatched.push(op);}
    }
    if(saved.focus&&focus)try{
      const id=map(saved.focus,true);
      if(this.tree.byId.has(id))focus(id);
    }catch{/* Selection is optional when an item was deselected. */}
    return unmatched;
  }
  canResumeLine(id:string,item:PendingOp){
    const n=this.tree.byId.get(id);
    return !!n&&this.editable(id)&&!this.disabled(n)&&typeof item.draft==="string"&&Number.isSafeInteger(item.line)&&
      item.file===n.entry.ref.url.split("#")[0]&&includesLine(n.entry.ref,item.line);
  }
  result():DraftResult|undefined{
    const s=this.state,blocks:Record<string,string>={},changes:TextChange[]=[],expected:Entry[]=[];
    const recipients=new Set(Object.values(this.seed.blocks));
    let added=0,updated=0,moved=0;
    for(const [item,id] of Object.entries(this.seed.blocks))if(!this.disabled(this.node(id)))blocks[item]=id;
    // A generated definition or intermediate block is scaffolding for its
    // recipients. Drop it with the last excluded descendant, including the
    // generated Markdown header. Keep existing nodes and manual additions.
    const needed=new Set(Object.values(blocks));
    if(this.seed.itemRefs){
      for(let i=s.tree.nodes.length-1;i>=0;i--){
        const n=s.tree.nodes[i],id=n.entry.id;
        if(this.before.byId.has(id)||s.added.has(id)&&!this.disabled(n))needed.add(id);
        if(needed.has(id)&&n.parent)needed.add(n.parent.entry.id);
      }
    }
    const omitted=(n:Node)=>this.disabled(n)||!!this.seed.itemRefs&&!needed.has(n.entry.id);
    for(const n of s.tree.nodes){
      const id=n.entry.id,old=this.before.byId.get(id),off=omitted(n);
      if(off&&!old){
        if(!n.parent||!omitted(n.parent)||this.before.byId.has(parentId(n))){
          const [removal]=s.tree.remove(n,true),prior=changes.at(-1);
          // At EOF removeRange consumes the preceding newline. Adjacent
          // exclusions share that newline when the file has no final LF.
          if(prior&&prior.insert===""&&prior.to>removal.from){
            prior.to=removal.to;
            if(prior.from&&s.tree.text[prior.from-1]==="\n")prior.from--;
          }else changes.push(removal);
        }
        continue;
      }
      const e=off&&old?{...old.entry}:this.value(id);
      expected.push(e);
      if(!old)added++;
      else if(!off&&this.editable(id))updated++;
      if(s.moved.has(id))moved++;
      if(e===n.entry)continue;
      if(!off&&recipients.has(id)&&(!old||e.title===old.entry.title&&e.status===old.entry.status)&&e.note.trim()===(old?.entry.note??"")&&
        e.detail===(old?.entry.detail??"")&&sameNotes(e.lineNotes,old?.entry.lineNotes??new Map()))
        throw Error("已清空全部新增批注，请取消勾选或补充内容 · "+e.title);
      if(!e.title.trim()||/[\r\n\0]/.test(e.title+e.note)||/<!--\s*\/?co-/.test(e.note)||
        /^\s*<!--\s*\/?co-detail\s*-->\s*$/m.test(e.detail))throw Error("请检查标题、简注或保留标记 · "+e.title);
      e.title=e.title.trim();e.note=e.note.trim();
      changes.push(...s.tree.edit(n,{...e,parentId:parentId(n)}));
    }
    if(!added&&!updated&&!moved)return;
    if(!this.seed.root&&!Object.keys(blocks).length&&![...s.added].some(id=>!this.disabled(this.node(id))))return;
    const next=change(s.tree,changes);
    if(!Object.keys(blocks).length&&!this.seed.root&&next.text===this.seed.before)return;
    if(next.nodes.length!==expected.length)throw Error("写入会改变其他节点，请检查缩进。");
    expected.forEach((e,i)=>{
      const n=next.nodes[i],a=n.entry;
      if(a.id!==e.id||parentId(n)!==parentId(this.node(e.id))||a.title!==e.title||rangeKey(a.ref)!==rangeKey(e.ref)||
        a.kind!==e.kind||a.target!==e.target||a.status!==e.status||JSON.stringify(a.rustInfo)!==JSON.stringify(e.rustInfo)||a.rustMethod!==e.rustMethod||a.note!==e.note||
        a.style.color!==e.style.color||a.style.icon!==e.style.icon||a.detail!==e.detail||!sameNotes(a.lineNotes,e.lineNotes)||
        a.fieldType!==e.fieldType||a.fieldGroup!==e.fieldGroup||a.unsafeMetadata!==e.unsafeMetadata||
        JSON.stringify(a.unknownMetadata)!==JSON.stringify(e.unknownMetadata))throw Error("无法完整保留节点 · "+e.title+" "+label(e.ref));
    });
    const manual=[...s.tree.manual].filter(id=>!this.seed.manual?.has(id)&&next.byId.has(id));
    const {path,before,exists}=this.seed;
    const lines=Object.fromEntries(Object.entries(this.seed.lines??{}).filter(([item])=>blocks[item]));
    return {path,before,exists,blocks,...(Object.keys(lines).length?{lines}:{}),after:next.text,manual,added,updated,moved,ref:this.rows[0].entry.ref};
  }
}
