import {sameNotes} from "./annotations";
import {declaration} from "./declarations";
import type {Entry} from "./formats";
import {kindStyle} from "./kinds";
import {verifyPlacement} from "./ownership";
import {contains,label,rangeKey} from "./ranges";
import type {Patch} from "./reading-types";
import {parseRef,type Ref} from "./source";
import {allocateId,applyText,type TextChange} from "./transfer";
import {OutlineTree,type Move} from "./tree";

export type DraftSeed=Patch & {root?:string; manual?:ReadonlySet<string>; restricted?:boolean};
type Node=OutlineTree["nodes"][number];
type Fields=Pick<Entry,"title"|"note"|"detail"|"status"|"style"> & {notes:[number,string][]};
type Add={type:"add";id:string;parent:string;after?:string;url:string;kind:"block"|"call"|"function";title:string};
type Op=Add|{type:"move";id:string;move:Move}|{type:"delete"|"toggle";id:string}|{type:"edit";id:string;fields:Fields};
export type SavedDraft={ops:Op[]; keys:Record<string,string>};
type State={tree:OutlineTree; edits:Map<string,Fields>; off:Set<string>; added:Set<string>; moved:Set<string>; ops:Op[]};
export type DraftResult=Patch & {manual:string[];added:number;updated:number;moved:number;ref:Ref};
const fields=(e:Entry):Fields=>({title:e.title,note:e.note,detail:e.detail,status:e.status,style:e.style,notes:[...e.lineNotes]});
const parentId=(n:Node)=>n.parent?.entry.id||"";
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
  add(parent:string,ref:Ref,kind:Add["kind"],title:string,after?:string){
    const id=allocateId(new Set(this.tree.byId.keys()));
    this.apply({type:"add",parent,id,url:ref.url,kind,title,after});
    return id;
  }
  private insert(op:Add){
    const {id,parent,kind,after}=op,tree=this.tree,ref=parseRef(op.url);
    if(!ref||!/^co-[\w-]+$/.test(id)||tree.byId.has(id)||this.seed.restricted||
      !["block","call","function"].includes(kind)||!op.title.trim()||/[\r\n]/.test(op.title))throw Error("请核对新节点与目标笔记。");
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
      if(n.parent?.entry.kind==="class"||declaration(n.entry)||!parent)throw Error("请保留原定义或声明归属。");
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
      if(op.type==="edit"){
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
  save():SavedDraft{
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
    return {keys,ops:this.state.ops};
  }
  resume(saved:SavedDraft){
    const lookup=new Map<string,string>(),unmatched:Op[]=[];
    for(const n of this.base.nodes){
      if(!this.scope.has(n.block))continue;
      const key=this.key(n);
      lookup.set(key,lookup.has(key)?"":n.entry.id);
    }
    const map=(id:string)=>{
      if(!id)return id;
      if(!Object.hasOwn(saved.keys,id)){
        if(this.base.byId.has(id))throw Error("该节点已经写入，请核对原文。");
        return id;
      }
      const next=lookup.get(saved.keys[id]);
      if(!next)throw Error("来源已变化。");
      return next;
    };
    for(const op of saved.ops){
      try{
        const id=map(op.id);
        if(op.type==="add")this.apply({...op,id,parent:map(op.parent),after:op.after&&map(op.after)});
        else if(op.type==="move")this.apply({...op,id,move:{...op.move,target:op.move.target&&map(op.move.target)}});
        else this.apply({...op,id});
      }catch{unmatched.push(op);}
    }
    return unmatched;
  }
  result():DraftResult|undefined{
    const s=this.state,blocks:Record<string,string>={},changes:TextChange[]=[],expected:Entry[]=[];
    const recipients=new Set(Object.values(this.seed.blocks));
    let added=0,updated=0,moved=0;
    for(const [item,id] of Object.entries(this.seed.blocks))if(!this.disabled(this.node(id)))blocks[item]=id;
    for(const n of s.tree.nodes){
      const id=n.entry.id,old=this.before.byId.get(id),off=this.disabled(n);
      if(off&&!old){
        if(!n.parent||!this.disabled(n.parent)||this.before.byId.has(parentId(n))){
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
      if(!off&&recipients.has(id)&&e.note.trim()===(old?.entry.note??"")&&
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
        a.kind!==e.kind||a.target!==e.target||a.status!==e.status||a.rustMethod!==e.rustMethod||a.note!==e.note||
        a.style.color!==e.style.color||a.style.icon!==e.style.icon||a.detail!==e.detail||!sameNotes(a.lineNotes,e.lineNotes)||
        a.fieldType!==e.fieldType||a.fieldGroup!==e.fieldGroup||a.unsafeMetadata!==e.unsafeMetadata||
        JSON.stringify(a.unknownMetadata)!==JSON.stringify(e.unknownMetadata))throw Error("无法完整保留节点 · "+e.title+" "+label(e.ref));
    });
    const manual=[...s.tree.manual].filter(id=>!this.seed.manual?.has(id)&&next.byId.has(id));
    const {path,before,exists}=this.seed;
    return {path,before,exists,blocks,after:next.text,manual,added,updated,moved,ref:this.rows[0].entry.ref};
  }
}
