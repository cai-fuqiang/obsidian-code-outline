import type {CanvasData,CanvasTextData,CanvasEdgeData} from "obsidian/canvas";
import {blockLink} from "./archive";
import {relation} from "./excerpt";
import {sameRevision} from "./field-access";
import {literalLines,parseEntries} from "./formats";
import {targetParts} from "./kinds";
import {label} from "./ranges";
import {parseReferences,type ReferenceLink} from "./reference-format";
import type {ReferenceCatalog} from "./reference-catalog";
import {wikiLinks} from "./transfer";
import type {IndexedNode} from "./vault-index";

/** One occurrence per link. Keep a second call to the same function visible. */
export function canvasNote(path:string,flow:string,l:ReferenceLink){
  const key=encodeURIComponent(JSON.stringify([path,flow,l.id])).replaceAll("-","%2D");
  return "<!-- co-occurrence "+key+" -->"+(l.context?.markdown?"\n"+l.context.markdown:"");
}
export function noteReferences(text:string,from:number,to:number,path="",notes:(string|undefined)[]=[]){
  const skip=literalLines(text),entries=parseEntries(text);
  const result:string[]=[];
  // Links in the summary author's prose are not additional flow steps.
  const steps=new Map<number,string>();
  const contexts=parseReferences(text).flatMap(block=>{
    if(block.id)for(const l of block.links){
      if(l.from<from||l.to>to)continue;
      if(block.conflict)throw Error(block.conflict);
      steps.set(l.from,canvasNote(path,block.id,l));
    }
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
    result.push(l.link);notes.push(steps.get(l.from));
  }
  return result;
}

/** Sibling control-flow nodes do not establish mutually exclusive paths. */
export function canvasData(catalog:ReferenceCatalog,selected:IndexedNode[],notes:(string|undefined)[]=[]):CanvasData {
  if(!selected.length)throw Error("请先选择节点。");
  const steps=selected.map(n=>catalog.current(n));
  const nodes:CanvasTextData[]=[],edges:CanvasEdgeData[]=[];
  const id=(i:number)=>i.toString(16).padStart(16,"0");
  for(const [i,node] of steps.entries()){
    const e=node.entry,parent=i-1;
    const location=e.ref.path+" "+label(e.ref)+" · "+e.ref.sha.slice(0,8);
    const safe=location.replace(/([\\[\]])/g,"\\$1");
    nodes.push({id:id(i+1),type:"text",x:0,y:0,width:340,
      height:112+Math.min(4,Math.floor(e.title.length/28)+Math.floor(location.length/36))*24,
      text:blockLink(node.path,e,undefined,"native")+"\n\n["+safe+"]("+e.ref.url+")"+(notes[i]?"\n\n"+notes[i]:""),
      color:e.kind==="call"?"4":e.kind==="flow"?"2":e.kind==="function"?"6":"5"});
    if(parent<0)continue;
    const prior=steps[parent];
    const direct=sameRevision(prior.entry.ref,e.ref)&&catalog.definition(prior)===node;
    const description=relation(catalog,prior,node,i);
    edges.push({id:id(steps.length+i),fromNode:nodes[parent].id,toNode:nodes[i].id,
      fromSide:"bottom",toSide:"top",fromEnd:"none",toEnd:direct?"arrow":"none",
      label:description.startsWith("按本文顺序")?"讲解顺序":description});
  }
  let y=0;
  for(const box of nodes){box.y=y;y+=box.height+100;}
  return {nodes,edges};
}

// A generated card embeds both a native block link and a fixed source URL.
// Match occurrences in file order. A card with a changed or missing anchor
// is user content and must never be rewritten.
export function extendCanvas(raw:string,flow:CanvasData){
  const data=JSON.parse(raw) as CanvasData;
  if(!Array.isArray(data?.nodes)||!Array.isArray(data.edges))throw Error("白板格式无法识别。");
  const used=new Set<string>(),mapping=new Map<string,string>(),added=new Set<string>();
  const available=new Map<string,string[]>();
  let bottom=0,serial=0;
  const key=(n:CanvasData["nodes"][number])=>{
    if(n.type!=="text"||typeof n.text!=="string")return;
    const link=wikiLinks(n.text)[0]?.link;
    const url=n.text.match(/\]\(((?:https:\/\/github\.com\/|co-git:\/\/)[^\s)]+#L\d+(?:-L\d+)?)\)/)?.[1];
    if(link&&url)return JSON.stringify([link,url,n.text.match(/<!-- co-occurrence (\S+) -->/)?.[1]]);
  };
  for(const item of [...data.nodes,...data.edges]){
    if(typeof item?.id!=="string"||used.has(item.id))throw Error("白板 ID 无效或重复。");
    used.add(item.id);
  }
  for(const n of data.nodes){
    if(![n.x,n.y,n.width,n.height].every(Number.isFinite))throw Error("白板坐标无效。");
    bottom=Math.max(bottom,n.y+n.height);
    const id=key(n);
    if(!id)continue;
    if(!available.has(id))available.set(id,[]);
    available.get(id)!.push(n.id);
  }
  const allocate=()=>{
    let id:string;
    do{id=(++serial).toString(16).padStart(16,"0");}while(used.has(id));
    used.add(id);return id;
  };
  for(const n of flow.nodes){
    const k=key(n);
    if(!k)throw Error("无法识别源码卡片。");
    const previous=available.get(k)?.shift();
    if(previous){mapping.set(n.id,previous);continue;}
    const id=allocate();mapping.set(n.id,id);added.add(id);
    const y=bottom+100;
    data.nodes.push({...n,id,y});bottom=y+n.height;
  }
  const count=data.edges.length;
  for(const edge of flow.edges){
    const fromNode=mapping.get(edge.fromNode),toNode=mapping.get(edge.toNode);
    if(!fromNode||!toNode)throw Error("白板连线缺少端点。");
    if(added.has(fromNode)||added.has(toNode))data.edges.push({...edge,id:allocate(),fromNode,toNode});
  }
  return {text:added.size?JSON.stringify(data,null,2):raw,nodes:added.size,edges:data.edges.length-count};
}
