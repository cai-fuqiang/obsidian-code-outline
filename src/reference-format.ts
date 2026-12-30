import {readLife,encodeLife,type Life} from "./lifecycle";
import {blockLink} from "./archive";
import {literalLines} from "./formats";
import {targetParts} from "./kinds";
import {wikiLinks} from "./transfer";
import type {IndexedNode} from "./vault-index";

type FlowContext={markdown:string;to:number;life?:ReturnType<typeof readLife>};
// A citation points to a flow occurrence, never to a position in its current list.
export type FlowCitation={flow:string;first?:string;last?:string};
export type ReferenceLink=ReturnType<typeof wikiLinks>[number]&{depth:number;id?:string;lineTo?:number;context?:FlowContext};
export type ReferenceBlock={
  cite?:FlowCitation;
  id?:string;title?:string;headerTo?:number;conflict?:string;
  kind:"inline"|"card"|"flow"; from:number; to:number; lineStart:number; lineEnd:number; links:ReferenceLink[];
  context?:FlowContext;
};
const inline="<!-- co-ref inline v=1 -->";
const cite="<!-- co-ref cite v=1 ";
export function citationText(file:string,alias:string,ref:FlowCitation){
  if(!file||/[#|[\]\r\n]/.test(file))throw Error("无法生成流程笔记链接。");
  const title=alias.replace(/[[\]|\r\n]/g," ").trim()||"流程";
  const range=ref.first?" from="+ref.first+(ref.last?" to="+ref.last:""):"";
  return "[["+file+"|"+title+"]]"+cite+"flow="+ref.flow+range+" -->";
}
const start="<!-- co-ref card v=1 -->",flow="<!-- co-ref flow v=2 id=",end="<!-- /co-ref -->";
export function referenceLink(node:IndexedNode,target?:string){
  // Cards and flow steps require one complete link at a fixed offset.
  return blockLink(node.path,node.entry,target,"native");
}
export function cardText(node:IndexedNode,target?:string){
  return referenceLink(node,target)+inline;
}

export const stepLine=(link:string,id="step-"+crypto.randomUUID())=>"- "+link+" <!-- co-step id="+id+" -->";
export function flowText(steps:{node:IndexedNode;depth:number;target?:string}[],intro=""){
  if(!steps.length)throw Error("请先选择摘录节点。");
  const raw=[flow+"flow-"+crypto.randomUUID()+" -->",...steps.map(({node,depth,target})=>
    "  ".repeat(depth)+stepLine(referenceLink(node,target))),end].join("\n");
  const [block]=parseReferences(raw);
  if(!block||block.links.length!==steps.length)throw Error("流程层级不能跳级。");
  if(!intro.trim())return raw;
  const c=flowContextChange(raw,block,null,intro);
  return raw.slice(0,c.from)+c.insert+raw.slice(c.to);
}

export function copyFlow(text:string){
  const [block]=parseReferences(text);
  if(!block?.id||block.conflict||block.from||block.to!==text.length)throw Error("流程 ID 冲突或内容不完整。");
  let result=text;
  for(const l of [...block.links].reverse()){
    result=result.slice(0,l.to)+" <!-- co-step id=step-"+crypto.randomUUID()+" -->"+result.slice(l.lineTo);
  }
  return flow+"flow-"+crypto.randomUUID()+" -->"+result.slice(block.headerTo);
}

// An introduction is a quoted first list item. A step owns the quote immediately
// beneath its link, so repeated occurrences never share an annotation.
export function flowContextChange(text:string,block:ReferenceBlock,index:number|null,value:string,records?:Life[]){
  if(block.conflict)throw Error(block.conflict);
  const link=index===null?undefined:block.links[index];
  if(block.kind!=="flow"||(index!==null&&!link))throw Error("无法定位流程步骤。");
  const owner=link??block;
  const from=link?.lineTo??block.headerTo!,to=owner.context?.to??from;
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
  if(!text.includes(start)&&!text.includes(flow)&&!text.includes(inline)&&!text.includes(cite))return [];
  const skip=literalLines(text.replace(/\r\n/g,"\n"));
  const probe=text.replace(/^<!-- \/?co-ref(?: [^>\r\n]*)? -->$/gm,s=>"[[x]]".padEnd(s.length));
  const visible=new Map(wikiLinks(probe).map(l=>[l.from,l]));
  const result:ReferenceBlock[]=[];
  const byId=new Map<string,ReferenceBlock>();
  let offset=0,nested=0,open:ReferenceBlock|undefined,title="未命名流程";
  for(const [i,raw] of text.split("\n").entries()){
    const from=offset,line=raw.replace(/\r$/,"");
    offset+=raw.length+1;
    if(skip.has(i)){open=undefined;continue;}
    if(!nested&&/^#{1,6}\s+\S/.test(line))title=line.replace(/^#+\s+/,"").trim();
    if(visible.has(from)&&/^<!-- co-ref\b.* -->$/.test(line)){
      const id=/^<!-- co-ref flow v=2 id=([\w-]+) -->$/.exec(line)?.[1];
      open=(!nested&&(line===start||id))?{id,title,headerTo:from+line.length,kind:line===start?"card":"flow",from,to:0,lineStart:i,lineEnd:0,links:[]}:undefined;
      nested++;
    }else if(line===end&&visible.has(from)){
      if(nested)nested--;
      if(open&&open.links.length&&(open.kind==="flow"||open.links.length===1)){
        open.lineEnd=i;open.to=from+line.length;
        if(open.id){
          const old=byId.get(open.id);
          if(old)old.conflict=open.conflict="流程 ID 重复 · "+open.id;
          byId.set(open.id,open);
          if(new Set(open.links.map(l=>l.id)).size!==open.links.length)open.conflict="步骤 ID 重复 · "+open.id;
        }
        result.push(open);
      }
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
      const suffix=link&&line.slice(link.to-from);
      const id=suffix&&/^ <!-- co-step id=([\w-]+) -->$/.exec(suffix)?.[1];
      if(!link||!targetParts(link.link)||(open.kind==="flow"?!id:suffix!==""))open=undefined;
      else open.links.push({...link,depth,id:id||undefined,lineTo:from+line.length});
    }else if(!nested&&(line.includes(inline)||line.includes(cite))){
      for(const match of line.matchAll(/\[\[/g)){
        const at=from+match.index,link=visible.get(at);
        if(!link||text[at-1]==="!")continue;
        const base={kind:"inline" as const,from:at,lineStart:i,lineEnd:i,links:[{...link,depth:0}]};
        if(targetParts(link.link)&&text.startsWith(inline,link.to)){
          result.push({...base,to:link.to+inline.length});
        }else if(!link.link.includes("#")&&text.startsWith(cite,link.to)){
          const m=/^flow=([\w-]+)(?: from=([\w-]+)(?: to=([\w-]+))?)? -->/.exec(line.slice(link.to-from+cite.length));
          if(m)result.push({...base,to:link.to+cite.length+m[0].length,cite:{flow:m[1],first:m[2],last:m[3]}});
        }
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
