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
  problems:string[]=[];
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
      if(error||!target||!valid(source)||!valid(target)){
        this.problems.push(source.entry.title+" L"+record.line+" · "+(error??"来源或目标声明无效"));
        continue;
      }
      const from=this.card(source),to=this.card(target);
      const edge={source,target,record,from,to};
      for(const card of new Set([from,to])){
        if(!this.adjacent.has(card))this.adjacent.set(card,[]);
        this.adjacent.get(card)!.push(edge);
      }
    }
  }
  card(n:IndexedNode){return this.owners.get(n)??n;}
  visible(root:IndexedNode,expanded:Set<IndexedNode>,direction:string,kind="",excluded=new Set<IndexedNode>()){
    const cards=new Map([[this.card(root),0]]),edges=new Set<Edge>();
    for(const [node,depth] of cards){
      // A card groups declarations for layout. Direction is relative to the
      // selected endpoint, even for two different fields on the same card.
      const open=(endpoint:IndexedNode)=>expanded.has(endpoint)||expanded.has(node)&&!excluded.has(endpoint);
      for(const e of this.adjacent.get(node)??[]){
        if(kind&&kind!==e.record.kind)continue;
        const outgoing=direction!=="in"&&e.from===node&&open(e.source);
        const incoming=direction!=="out"&&e.to===node&&open(e.target);
        if(!outgoing&&!incoming)continue;
        const next=e.from===node?e.to:e.from;
        if(!cards.has(next))cards.set(next,depth+1);
        edges.add(e);
      }
    }
    return {cards,edges:[...edges]};
  }
}
