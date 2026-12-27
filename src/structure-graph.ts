import {declaration} from "./declarations";
import {contains} from "./ranges";
import type {ReferenceCatalog} from "./reference-catalog";
import {relationIndex,type Relation} from "./relations";
import type {IndexedNode} from "./vault-index";

export const structural=["内嵌","指针","保护","依赖"];
type Edge={source:IndexedNode;target:IndexedNode;from:IndexedNode;to:IndexedNode;record:Relation};
export class StructureGraph {
  private owners=new Map<IndexedNode,IndexedNode>();
  private adjacent=new Map<IndexedNode,Edge[]>();
  fields=new Map<IndexedNode,IndexedNode[]>();
  invalid=0;
  constructor(nodes:IndexedNode[],catalog:ReferenceCatalog){
    const valid=(n:IndexedNode)=>!n.shared&&!n.duplicateId&&!n.entry.unsafeMetadata&&declaration(n.entry);
    for(const n of nodes){
      const d=valid(n);
      if(!d||!d.field)continue;
      const parent=catalog.ancestors(n).find(a=>declaration(a.entry));
      const type=parent&&valid(parent);
      if(!parent||!type||type.field||type.name!==d.name||!contains(parent.entry.ref,n.entry.ref))continue;
      this.owners.set(n,parent);
      if(!this.fields.has(parent))this.fields.set(parent,[]);
      this.fields.get(parent)!.push(n);
    }
    for(const {source,target,record,error} of relationIndex(nodes,catalog)){
      if(!structural.includes(record.kind))continue;
      if(error||!target||!valid(source)||!valid(target)){this.invalid++;continue;}
      const from=this.card(source),to=this.card(target);
      const edge={source,target,record,from,to};
      for(const card of new Set([from,to])){
        if(!this.adjacent.has(card))this.adjacent.set(card,[]);
        this.adjacent.get(card)!.push(edge);
      }
    }
  }
  card(n:IndexedNode){return this.owners.get(n)??n;}
  visible(root:IndexedNode,expanded:Set<IndexedNode>,direction:string,kind=""){
    const cards=new Map([[this.card(root),0]]),edges=new Set<Edge>();
    for(const [node,depth] of cards){
      if(!expanded.has(node))continue;
      for(const e of this.adjacent.get(node)??[]){
        if((kind&&kind!==e.record.kind)||(direction==="out"&&e.from!==node)||(direction==="in"&&e.to!==node))continue;
        const next=e.from===node?e.to:e.from;
        if(!cards.has(next))cards.set(next,depth+1);
        edges.add(e);
      }
    }
    return {cards,edges:[...edges]};
  }
}
