import type {CanvasData,CanvasTextData,CanvasEdgeData} from "obsidian/canvas";
import {blockLink} from "./archive";
import {relation} from "./excerpt";
import {sameRevision} from "./field-access";
import {literalLines,parseEntries} from "./formats";
import {targetParts} from "./kinds";
import {label} from "./ranges";
import {parseReferences} from "./reference-format";
import type {ReferenceCatalog} from "./reference-catalog";
import {wikiLinks} from "./transfer";
import type {IndexedNode} from "./vault-index";

/** One occurrence per link. Keep a second call to the same function visible. */
export function noteReferences(text:string,from:number,to:number){
  const skip=literalLines(text),entries=parseEntries(text);
  const result:string[]=[];
  // Links in the summary author's prose are not additional flow steps.
  const contexts=parseReferences(text).flatMap(block=>{
    const spans=block.context?[{from:block.from,to:block.context.to}]:[];
    for(const link of block.links)if(link.context)spans.push({from:link.to,to:link.context.to});
    return spans;
  });
  let line=0,offset=0,entry=0,context=0;
  for(const l of wikiLinks(text)){
    if(l.from<from||l.to>to||text[l.from-1]==="!"||!targetParts(l.link))continue;
    while(contexts[context]?.to<=l.from)context++;
    if(contexts[context]?.from<=l.from)continue;
    while(offset<l.from)if(text[offset++]==="\n")line++;
    while(entry<entries.length&&entries[entry].to<=l.from)entry++;
    if(skip.has(line)||entries[entry]?.from<=l.from)continue;
    result.push(l.link);
  }
  return result;
}

/** Reuse the source hierarchy for parallel conditions. All other steps follow
 * the selected order. An arrow is reserved for a verified direct call. */
export function canvasData(catalog:ReferenceCatalog,selected:IndexedNode[]):CanvasData {
  if(!selected.length)throw Error("请先选择节点。");
  const steps=selected.map(n=>catalog.current(n));
  const nodes:CanvasTextData[]=[],edges:CanvasEdgeData[]=[];
  const id=(i:number)=>i.toString(16).padStart(16,"0");
  const children=steps.map(()=>[] as number[]);
  const depth:number[]=[];
  const active:number[]=[];
  for(const [i,node] of steps.entries()){
    const e=node.entry,previous=steps[i-1];
    let parent=i-1;
    if(previous&&e.kind==="flow"&&sameRevision(previous.entry.ref,e.ref)){
      const owner=catalog.ancestors(node)[0],target=catalog.definition(previous);
      if(owner&&sameRevision(owner.entry.ref,e.ref)&&(!target||target!==catalog.owner(node))){
        // Only fork inside the active path. A later return to this function
        // through a different call site must not attach to its earlier visit.
        const at=active.slice().reverse().find(k=>steps[k]===owner);
        if(at!==undefined&&children[at].some(k=>steps[k].entry.kind==="flow"&&steps[k]!==node))parent=at;
      }
    }
    depth.push(parent<0?0:depth[parent]+1);
    active.length=depth[i];active.push(i);
    if(parent>=0)children[parent].push(i);
    const location=e.ref.path+" "+label(e.ref)+" · "+e.ref.sha.slice(0,8);
    const safe=location.replace(/([\\[\]])/g,"\\$1");
    nodes.push({id:id(i+1),type:"text",x:0,y:0,width:340,
      height:112+Math.min(4,Math.floor(e.title.length/28)+Math.floor(location.length/36))*24,
      text:blockLink(node.path,e)+"\n\n["+safe+"]("+e.ref.url+")",
      color:e.kind==="call"?"4":e.kind==="flow"?"2":e.kind==="function"?"6":"5"});
    if(parent<0)continue;
    const prior=steps[parent];
    const direct=sameRevision(prior.entry.ref,e.ref)&&catalog.definition(prior)===node;
    const description=relation(catalog,prior,node,i);
    edges.push({id:id(steps.length+i),fromNode:nodes[parent].id,toNode:nodes[i].id,
      fromSide:"bottom",toSide:"top",fromEnd:"none",toEnd:direct?"arrow":"none",
      label:description.startsWith("按本文顺序")?"讲解顺序":description});
  }
  // Size subtrees bottom up, then allocate non-overlapping columns and center parents.
  const spans=nodes.map(()=>1),left=nodes.map(()=>0);
  for(let i=nodes.length-1;i>=0;i--)if(children[i].length)
    spans[i]=children[i].reduce((total,k)=>total+spans[k],0);
  const pitch=nodes.reduce((h,n)=>Math.max(h,n.height),0)+100;
  for(const [i,box] of nodes.entries()){
    let x=left[i];
    box.x=(x+(spans[i]-1)/2)*440;
    box.y=depth[i]*pitch;
    for(const child of children[i]){left[child]=x;x+=spans[child];}
  }
  return {nodes,edges};
}
