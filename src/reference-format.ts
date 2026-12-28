import {readLife,encodeLife,type Life} from "./lifecycle";
import {blockLink} from "./archive";
import {literalLines} from "./formats";
import {targetParts} from "./kinds";
import {wikiLinks} from "./transfer";
import type {IndexedNode} from "./vault-index";

type FlowContext={markdown:string;to:number;life?:ReturnType<typeof readLife>};
export type ReferenceLink=ReturnType<typeof wikiLinks>[number]&{depth:number;context?:FlowContext};
export type ReferenceBlock={
  kind:"inline"|"card"|"flow"; from:number; to:number; lineStart:number; lineEnd:number; links:ReferenceLink[];
  context?:FlowContext;
};
const inline="<!-- co-ref inline v=1 -->";
const start="<!-- co-ref card v=1 -->",flow="<!-- co-ref flow v=1 -->",end="<!-- /co-ref -->";
export function referenceLink(node:IndexedNode,target?:string){
  const native=blockLink(node.path,node.entry);
  return target?"[["+target+native.slice(native.indexOf("|")):native;
}
export function cardText(node:IndexedNode,target?:string){
  return referenceLink(node,target)+inline;
}

export function flowText(steps:{node:IndexedNode;depth:number;target?:string}[]){
  if(!steps.length)throw Error("请先选择摘录节点。");
  return [flow,...steps.map(({node,depth,target})=>"  ".repeat(depth)+"- "+referenceLink(node,target)),end].join("\n");
}

// An introduction is a quoted first list item. A step owns the quote immediately
// beneath its link, so repeated occurrences never share an annotation.
export function flowContextChange(text:string,block:ReferenceBlock,index:number|null,value:string,records?:Life[]){
  const link=index===null?undefined:block.links[index];
  if(block.kind!=="flow"||(index!==null&&!link))throw Error("无法定位流程步骤。");
  const owner=link??block;
  const from=link?.to??block.from+flow.length,to=owner.context?.to??from;
  const eol=text.startsWith("\r\n",from)?"\r\n":"\n";
  const indent="  ".repeat((link?.depth??0)+1);
  const markdown=value.trim()?value.replace(/\r\n?/g,"\n"):"";
  const life=link?.context?.life;
  if(life?.error)throw Error(life.error);
  const raw=records?encodeLife(records):life?.raw??"";
  const combined=[raw,markdown].filter(Boolean).join("\n");
  const insert=combined?combined.split("\n").map((line,i)=>
    eol+(!link&&!i?"- ":indent)+">"+(line?" "+line:"")).join(""):"";
  const next=text.slice(0,from)+insert+text.slice(to);
  const parsed=parseReferences(next).find(r=>r.from===block.from&&r.kind==="flow");
  const saved=index===null?parsed?.context:parsed?.links[index]?.context;
  if(!parsed||(saved?.life?.raw??"")!==raw||parsed.to!==block.to+insert.length-(to-from)||(saved?.markdown??"")!==markdown||
    parsed.links.length!==block.links.length||parsed.links.some((l,i)=>l.link!==block.links[i].link))
    throw Error("注解影响了流程结构，请检查代码围栏或 HTML 注释是否闭合。");
  return {from,to,insert};
}

// Probe the marker positions through the same literal/comment scanner as native links.
// Keep every offset intact, including CRLF and non-BMP titles.
export function parseReferences(text:string):ReferenceBlock[]{
  if(!text.includes(start)&&!text.includes(flow)&&!text.includes(inline))return [];
  const skip=literalLines(text.replace(/\r\n/g,"\n"));
  const probe=text.replace(/^<!-- \/?co-ref(?: [^>\r\n]*)? -->$/gm,s=>"[[x]]".padEnd(s.length));
  const visible=new Map(wikiLinks(probe).map(l=>[l.from,l]));
  const result:ReferenceBlock[]=[];
  let offset=0,nested=0,open:ReferenceBlock|undefined;
  for(const [i,raw] of text.split("\n").entries()){
    const from=offset,line=raw.replace(/\r$/,"");
    offset+=raw.length+1;
    if(skip.has(i)){open=undefined;continue;}
    if(visible.has(from)&&/^<!-- co-ref\b.* -->$/.test(line)){
      open=(!nested&&(line===start||line===flow))?{kind:line===start?"card":"flow",from,to:0,lineStart:i,lineEnd:0,links:[]}:undefined;
      nested++;
    }else if(line===end&&visible.has(from)){
      if(nested)nested--;
      if(open&&open.links.length&&(open.kind==="flow"||open.links.length===1))result.push({...open,lineEnd:i,to:from+line.length});
      open=undefined;
    }else if(open){
      if(open.kind==="flow"){
        const step=open.links.at(-1),owner=step??open;
        const prefix=(!step&&!owner.context?"- ":"  ".repeat((step?.depth??0)+1))+">";
        if(line===prefix||line.startsWith(prefix+" ")){
          const prior=owner.context?owner.context.markdown+"\n":"";
          owner.context={markdown:prior+line.slice(prefix.length+1),to:from+line.length};
          continue;
        }
      }
      const prefix=open.kind==="flow"?/^(?: {2})*- /.exec(line)?.[0]:"";
      if(prefix===undefined){open=undefined;continue;}
      const depth=prefix?prefix.length/2-1:0;
      if(depth>(open.links.at(-1)?.depth??-1)+1){open=undefined;continue;}
      const link=visible.get(from+prefix.length);
      if(!link||link.to!==from+line.length||!targetParts(link.link))open=undefined;
      else open.links.push({...link,depth});
    }else if(!nested&&line.includes(inline)){
      for(const match of line.matchAll(/\[\[/g)){
        const at=from+match.index,link=visible.get(at);
        if(!link||text[at-1]==="!"||!targetParts(link.link)||!text.startsWith(inline,link.to))continue;
        result.push({kind:"inline",from:at,to:link.to+inline.length,lineStart:i,lineEnd:i,links:[{...link,depth:0}]});
      }
    }
  }
  for(const block of result)for(const {context} of block.links){
    if(!context?.markdown.startsWith("<!-- co-life"))continue;
    const life=readLife(context.markdown);
    if(life.raw){context.life=life;context.markdown=life.markdown;}
  }
  return result;
}
