import {blockLink} from "./archive";
import {literalLines} from "./formats";
import {targetParts} from "./kinds";
import {wikiLinks} from "./transfer";
import type {IndexedNode} from "./vault-index";

export type ReferenceLink=ReturnType<typeof wikiLinks>[number]&{depth:number};
export type ReferenceBlock={
  kind:"card"; from:number; to:number; lineStart:number; lineEnd:number; links:ReferenceLink[];
};
const start="<!-- co-ref card v=1 -->",end="<!-- /co-ref -->";
export function referenceLink(node:IndexedNode,target?:string){
  const native=blockLink(node.path,node.entry);
  return target?"[["+target+native.slice(native.indexOf("|")):native;
}
export function cardText(node:IndexedNode,target?:string){
  return [start,referenceLink(node,target),end].join("\n");
}

// Probe the marker positions through the same literal/comment scanner as native links.
// Keep every offset intact, including CRLF and non-BMP titles.
export function parseReferences(text:string):ReferenceBlock[]{
  if(!text.includes(start))return [];
  const skip=literalLines(text);
  const probe=text.replace(/^<!-- \/?co-ref(?: [^>\r\n]*)? -->$/gm,s=>"[[x]]".padEnd(s.length));
  const visible=new Map(wikiLinks(probe).map(l=>[l.from,l]));
  const result:ReferenceBlock[]=[];
  let offset=0,nested=0,open:ReferenceBlock|undefined;
  for(const [i,raw] of text.split("\n").entries()){
    const from=offset,line=raw.replace(/\r$/,"");
    offset+=raw.length+1;
    if(skip.has(i)){open=undefined;continue;}
    if(visible.has(from)&&/^<!-- co-ref\b.* -->$/.test(line)){
      open=(!nested&&line===start)?{kind:"card",from,to:0,lineStart:i,lineEnd:0,links:[]}:undefined;
      nested++;
    }else if(line===end&&visible.has(from)){
      if(nested)nested--;
      if(open&&open.links.length===1)result.push({...open,lineEnd:i,to:from+line.length});
      open=undefined;
    }else if(open){
      const link=visible.get(from);
      if(!link||link.to!==from+line.length||!targetParts(link.link))open=undefined;
      else open.links.push({...link,depth:0});
    }
  }
  return result;
}
