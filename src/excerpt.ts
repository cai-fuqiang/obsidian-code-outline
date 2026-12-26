import {sameRevision} from "./field-access";
import {nodeKey,ReferenceCatalog} from "./reference-catalog";
import type {IndexedNode} from "./vault-index";

export type Arrival={call:IndexedNode;definition:IndexedNode};
type Choice={node:IndexedNode;via?:Arrival};
const choiceKey=({node,via}:Choice)=>JSON.stringify([nodeKey(node),via&&nodeKey(via.call)]);
const uncertain="按本文顺序 · 当前无可验证的调用关系";

export function relation(catalog:ReferenceCatalog,previous:IndexedNode|undefined,node:IndexedNode|undefined,index:number){
  if(!node)return "引用失效";
  if(!index)return "本段入口";
  if(!previous)return "关联待确认";
  if(!sameRevision(previous.entry.ref,node.entry.ref))return "跨版本 · 按本文顺序";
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
    return previous.entry.kind==="flow"&&node.entry.kind==="flow"?"并列分支":"同级 · 按本文顺序";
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
      node.entry.target?"调用目标失效":"未关联定义");
  }
  return parts.join(" · ");
}

// Each occurrence is scoped to the call site used to enter the definition.
export class Excerpt {
  private items:Choice[];
  constructor(nodes:IndexedNode[]=[]){this.items=nodes.map(node=>({node}));}
  private copied=false;
  get size(){return this.items.length;}
  get dirty(){return !!this.size&&!this.copied;}
  markCopied(){this.copied=true;}
  has(node:IndexedNode,via?:Arrival){return this.items.some(item=>choiceKey(item)===choiceKey({node,via}));}
  toggle(node:IndexedNode,via?:Arrival){
    const key=choiceKey({node,via});
    const i=this.items.findIndex(item=>choiceKey(item)===key);
    if(i<0)this.items.push({node,via});else this.items.splice(i,1);
    this.copied=false;
  }
  move(i:number,by:number){
    if(i<0||i>=this.size||i+by<0||i+by>=this.size)return;
    const [item]=this.items.splice(i,1);this.items.splice(i+by,0,item);
    this.copied=false;
  }
  remove(i:number){this.items.splice(i,1);this.copied=false;}
  clear(){this.items=[];this.copied=false;}
  review(catalog:ReferenceCatalog){
    const stack:IndexedNode[]=[];
    let previous:IndexedNode|undefined;
    return this.items.map(({node:chosen,via},i)=>{
      let node=chosen,error="";
      try{
        node=catalog.current(chosen);
        if(node.entry.kind!==chosen.entry.kind||node.entry.target!==chosen.entry.target)
          throw Error("调用关系已变化");
        if(via){
          const call=catalog.current(via.call),definition=catalog.current(via.definition);
          if(call.entry.target!==via.call.entry.target||catalog.definition(call)!==definition||
            (node!==definition&&!catalog.ancestors(node).includes(definition)))throw Error("调用关系已变化");
        }
      }catch(e){error=e instanceof Error?e.message:String(e);}
      if(error)stack.length=0;
      const chain=catalog.ancestors(node);
      while(stack.length&&(!chain.includes(stack.at(-1)!)||!sameRevision(stack.at(-1)!.entry.ref,node.entry.ref)))stack.pop();
      const depth=stack.length;
      const label=error||relation(catalog,previous,node,i);
      previous=error?undefined:node;
      if(previous)stack.push(previous);
      return {node,depth,error,label,context:error?"":stepContext(catalog,node)};
    });
  }
}
