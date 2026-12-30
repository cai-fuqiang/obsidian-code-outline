import {relationIndex} from "./relations";
import {sameRevision} from "./field-access";
import {declaration} from "./declarations";
import type {Kind} from "./kinds";
import {ReferenceCatalog} from "./reference-catalog";
import type {IndexedNode} from "./vault-index";

export type Arrival={call:IndexedNode;definition:IndexedNode};
export type Pin={path:string;id:string;url:string;kind?:Kind;target?:string;qualified?:string};
export type Choice={depth?:number;canvasNote?:string;node:Pin;via?:{call:Pin;definition:Pin};lastTitle?:string};
export const pin=({path,entry:e}:IndexedNode):Pin=>({
  path,id:e.id,url:e.ref.url,kind:e.kind,target:e.target,qualified:declaration(e)?.qualified
});
const choice=(node:IndexedNode,via?:Arrival):Choice=>({
  node:pin(node),via:via&&{call:pin(via.call),definition:pin(via.definition)},lastTitle:node.entry.title
});
const key=(p:Pin)=>p.path+"#^"+p.id;
const choiceKey=({node,via}:Choice)=>JSON.stringify([key(node),via&&key(via.call)]);
function verify(p:Pin,current:Pin){
  if(key(current)!==key(p)||current.url!==p.url)throw Error("节点已更换源码");
  if(current.kind!==p.kind||current.target!==p.target)throw Error("节点类型或调用关系已变化");
  if(current.qualified!==p.qualified)throw Error("字段或结构体已变化");
}
function resolve(catalog:ReferenceCatalog,p:Pin){
  const node=catalog.locate(p.path,p.id);
  verify(p,pin(node));
  return node;
}
function verifyArrival(catalog:ReferenceCatalog,node:IndexedNode,via:NonNullable<Choice["via"]>){
  const call=resolve(catalog,via.call),definition=resolve(catalog,via.definition);
  if(catalog.definition(call)!==definition||
     (node!==definition&&!catalog.ancestors(node).includes(definition)))throw Error("调用关系已变化");
}
const uncertain="按本文顺序 · 当前无可验证的调用关系";

export function relation(catalog:ReferenceCatalog,previous:IndexedNode|undefined,node:IndexedNode|undefined,index:number){
  if(!node)return "引用失效";
  if(!index)return "本段入口";
  if(!previous)return "关联待确认";
  if(!sameRevision(previous.entry.ref,node.entry.ref))return "跨版本 · 按本文顺序";
  const impl=relationIndex([previous],catalog).find(r=>!r.error&&r.record.kind==="条件实现"&&r.target===node);
  if(impl)return "条件实现 · "+impl.record.condition+" · 依据 "+impl.record.evidence!.path+" L"+impl.record.evidence!.start;
  const target=catalog.definition(previous);
  const ancestors=catalog.ancestors(node);
  if(target){
    const line="L"+previous.entry.ref.start;
    if(target===node)return "调用 · "+line;
    if(catalog.owner(node)===target)return "进入 "+target.entry.title+" · "+line+" · 已省略中间节点";
  }
  const distance=ancestors.indexOf(previous);
  if(distance>=0)return distance===0?"包含":"包含 · 已省略中间层级";
  if(previous.entry.kind==="call")return uncertain;
  if(previous!==node&&ancestors[0]&&ancestors[0]===catalog.ancestors(previous)[0]){
    return previous.entry.kind==="flow"&&node.entry.kind==="flow"?"同级控制流 · 按本文顺序":"同级 · 按本文顺序";
  }
  return uncertain;
}

export function stepContext(catalog:ReferenceCatalog,node:IndexedNode){
  const owner=catalog.owner(node);
  const parts=owner?[owner.entry.title]:[];
  if(node.entry.kind==="call"){
    const target=catalog.definition(node);
    parts.push("L"+node.entry.ref.start);
    parts.push(target?"已关联 "+target.entry.title+(sameRevision(node.entry.ref,target.entry.ref)?"":"（跨版本）"):
      node.entry.target?"调用目标失效":node.entry.implementations?"条件实现 · "+node.entry.implementations:"未关联定义");
  }
  return parts.join(" · ");
}

// Each occurrence is scoped to the call site used to enter the definition.
export class Excerpt {
  protected items:Choice[];
  private positions=new Map<string,number>();
  private counts=new Map<string,number>();
  revision=0;
  constructor(nodes:(IndexedNode&{via?:Arrival})[]=[],notes:(string|undefined)[]=[]){
    this.items=nodes.map((n,i)=>notes[i]?{...choice(n,n.via),canvasNote:notes[i]}:choice(n,n.via));
    this.reindex();
  }
  protected reindex(){
    this.positions.clear();this.counts.clear();
    this.items.forEach((item,i)=>{
      this.positions.set(choiceKey(item),i);
      const id=key(item.node);
      this.counts.set(id,(this.counts.get(id)??0)+1);
    });
  }
  protected changed(){this.reindex();this.revision++;}
  get size(){return this.items.length;}
  status(node:IndexedNode,via?:Arrival){
    const next=choice(node,via);
    const count=this.counts.get(key(next.node))??0;
    const i=this.positions.get(choiceKey(next));
    if(i===undefined)return {checked:false,count,stale:false};
    const old=this.items[i];
    try{
      verify(old.node,next.node);
      if(old.via&&next.via){
        verify(old.via.call,next.via.call);
        verify(old.via.definition,next.via.definition);
      }
      return {checked:true,count,stale:false};
    }catch{return {checked:false,count,stale:true,item:old};}
  }
  addAgain(node:IndexedNode,via?:Arrival){this.items.push(choice(node,via));this.changed();}
  append(nodes:IndexedNode[]){this.items.push(...nodes.map(n=>choice(n)));this.changed();}
  again(i:number){
    if(!this.items[i])return;
    this.items.splice(i+1,0,{...this.items[i]});this.changed();
  }
  arrange(depths:number[],silent=false){
    if(depths.length!==this.items.length||depths.some((d,i)=>!Number.isInteger(d)||d<0||d>(depths[i-1]??-1)+1))
      throw Error("流程层级不能跳级。");
    this.items.forEach((item,i)=>item.depth=depths[i]);if(!silent)this.changed();
  }
  toggle(node:IndexedNode,via?:Arrival){
    const item=choice(node,via),i=this.positions.get(choiceKey(item));
    if(i===undefined)this.items.push(item);
    else if(this.status(node,via).stale)return false;
    else this.items.splice(i,1);
    this.changed();
    return true;
  }
  move(i:number,by:number){
    if(i<0||i>=this.size||i+by<0||i+by>=this.size)return;
    const [item]=this.items.splice(i,1);this.items.splice(i+by,0,item);
    this.changed();
  }
  remove(i:number){if(this.items[i]){this.items.splice(i,1);this.changed();}}
  clear(){this.items=[];this.changed();}
  replacement(i:number,node:IndexedNode,catalog:ReferenceCatalog){
    const current=catalog.current(node);
    verify(pin(node),pin(current));
    const next=choice(current),old=this.items[i];
    if(old.via){
      try{verifyArrival(catalog,current,old.via);next.via=old.via;}
      catch{/* Confirm dropping the old call context before writing. */}
    }
    next.depth=old.depth;
    return next;
  }
  replace(i:number,next:Choice){this.items[i]=next;this.changed();}
  review(catalog:ReferenceCatalog){
    const stack:IndexedNode[]=[];
    let previous:IndexedNode|undefined,priorDepth=-1;
    return this.items.map((item,i)=>{
      let node:IndexedNode;
      try{
        node=resolve(catalog,item.node);
        if(item.via)verifyArrival(catalog,node,item.via);
      }catch(e){
        const error=e instanceof Error?e.message:String(e);
        stack.length=0;previous=undefined;priorDepth=0;
        return {item,node:undefined,depth:0,error,label:error,context:""};
      }
      const chain=catalog.ancestors(node);
      while(stack.length&&(!chain.includes(stack.at(-1)!)||!sameRevision(stack.at(-1)!.entry.ref,node.entry.ref)))stack.pop();
      const depth=priorDepth=Math.min(priorDepth+1,item.depth??stack.length);
      const label=relation(catalog,previous,node,i);
      previous=node;
      stack.push(node);
      return {item,node,depth,error:"",label,context:stepContext(catalog,node)};
    });
  }
}
