import {rustCallName} from "./rust-titles";
import { scanRust, rustFlowAt } from "./rust-structure";
// Lightweight C delimiter scan. Preserve UTF-16 column offsets for DOM highlighting.
type Point = {line:number; column:number};
type Pair = {open:Point; close:Point; start:number; functionBody:boolean; uncertain:boolean};
export function scanC(lines:string[]) {
  const clean:string[] = [], pairs:Pair[]=[];
  const stack:{token:string; at:Point; epoch:number}[]=[];
  const closing:Record<string,string>={")":"(","]":"[","}":"{"};
  let comment=false, quote="", continuation=false, epoch=0;
  for (const raw of lines) {
    const line=clean.length+1;
    let text="";
    for (let i=0;i<raw.length;i++) {
      const c=raw[i],next=raw[i+1];
      if (comment) {
        if (c==="*" && next==="/") { comment=false; text+="  "; i++; }
        else text+=" ";
      } else if (quote) {
        text+=" ";
        if (c==="\\" && next) { text+=" ";i++; }
        else if (c===quote) quote="";
      } else if (c==="/" && next==="/") { break; }
      else if (c==="/" && next==="*") {comment=true;text+="  ";i++;}
      else if (c==="'" || c==='"') {quote=c;text+=" ";}
      else text+=c;
    }
    if (quote && !raw.endsWith("\\")) {quote="";epoch++;}
    if (continuation || /^\s*#/.test(text) || raw.endsWith("\\")) {
      continuation=raw.endsWith("\\");epoch++;clean.push("");continue;
    }
    clean.push(text);
    for (let column=0;column<text.length;column++) {
      const c=text[column];
      if ("([{".includes(c)) {stack.push({token:c,at:{line,column},epoch});continue;}
      if (!closing[c]) continue;
      const top=stack.pop();
      if (!top || top.token!==closing[c]) {epoch++;stack.length=0;continue;}
      const open=top.at;
      let start=open.line, functionBody=false;
      if (top.token==="{") {
        let prefix=clean[start-1].slice(0,open.column);
        while(start>1 && open.line-start<24 && !/[;{}]/.test(prefix) &&
          clean[start-2].trim() && !/[;{}]/.test(clean[start-2])) {
          start--;
          prefix=clean[start-1]+" "+prefix;
        }
        const tail=prefix.slice(Math.max(prefix.lastIndexOf(";"),prefix.lastIndexOf("{"),prefix.lastIndexOf("}"))+1).trim();
        functionBody=!stack.length && /^[\w\s*]+\b[a-zA-Z_]\w*\s*\([^;{}]*\)\s*$/.test(tail)
          && !/^(?:(?:for|while|switch|if|else|do)\b|[A-Z0-9_]+\s*\()/.test(tail);
      }
      pairs.push({open,close:{line,column},start,functionBody,uncertain:top.epoch!==epoch});
    }
  }
  return {
    pairs,clean,
    functionAt:(line:number)=>pairs.find(p=>p.functionBody && !p.uncertain && p.start<=line && p.close.line>=line),
    blockAt:(first:number,last:number,expand=false)=>pairs.find(p=>!p.uncertain &&
      lines[p.open.line-1][p.open.column]==="{" && p.start<=first && p.close.line>=last &&
      (!expand || first!==p.start || last!==p.close.line)),
    pairAt:(line:number,col:number)=>pairs.find(p=>!p.uncertain && [p.open,p.close].some(pt=>pt.line===line && pt.column===col))
  };
}

// Only propose contiguous whole lines. A manual multi-line selection always wins.
export function flowAt(lines:string[],line:number,path="") {
  if(/\.rs$/i.test(path))return rustFlowAt(lines,line);
  const {clean,pairs}=scanC(lines);
  const text=clean[line-1]||"";
  const start=/^\s*(?:}\s*)?(else\s+if|if|else|switch|while|for|case|default)\b/.exec(text);
  if(!start)return;
  const keyword=start[1];
  const directive=(n:number)=>/^\s*#/.test(lines[n-1]) || /\\$/.test(lines[n-1]);
  const finish=(end:number,title:string)=>{
    for(let n=line;n<=end;n++)if(directive(n))return;
    return {end,title:title.trim().replace(/\s+/g," ").slice(0,150)};
  };
  if(keyword==="case" || keyword==="default") {
    const outer=pairs.find(p=>!p.uncertain && p.open.line<line && p.close.line>line &&
      clean[p.open.line-1][p.open.column]==="{");
    if(!outer || !text.includes(":"))return;
    let last=line;
    for(let n=line+1;n<outer.close.line;n++) {
      if(directive(n))return;
      const s=clean[n-1].trim();
      if(/^(?:case\b|default\s*:)/.test(s))break;
      if(/[{}]/.test(s))return;
      if(s)last=n;
    }
    // A fall-through case may share a body with the following label.
    if(!/^(?:break|return|goto|continue)\b.*;\s*$/.test(clean[last-1].trim()))return;
    return finish(last,text.split(":")[0]);
  }
  let n=line,col=start[0].length;
  if(keyword!=="else") {
    const open=text.indexOf("(",col);
    if(open<0 || text.slice(col,open).trim())return;
    const condition=pairs.find(p=>!p.uncertain && p.open.line===line && p.open.column===open);
    if(!condition)return;
    n=condition.close.line;col=condition.close.column+1;
  }
  const title=lines.slice(line-1,n-1).concat(lines[n-1].slice(0,col)).join(" ").replace(/^\s*}\s*/,"");
  while(n<=lines.length && !clean[n-1].slice(col).trim()) {
    if(directive(n))return;
    n++;col=0;
  }
  if(n>lines.length || directive(n))return;
  const body=clean[n-1].slice(col);
  if(body.trimStart().startsWith("{")) {
    const block=pairs.find(p=>!p.uncertain && p.open.line===n && p.open.column===col+body.indexOf("{"));
    if(!block)return;
    const tail=clean[block.close.line-1].slice(block.close.column+1).trim();
    if(tail && !/^else\b/.test(tail))return;
    return finish(block.close.line,title);
  }
  if(/^\s*(?:if|else|for|while|do|switch)\b/.test(body))return;
  for(let i=n;i<=Math.min(lines.length,n+12);i++) {
    const s=i===n?body:clean[i-1];
    if(directive(i) || /[{}]/.test(s))return;
    if(s.includes(";"))return /^[^;]*;\s*$/.test(s)?finish(i,title):undefined;
  }
}

export function callName(lines:string[],first:number,last:number,path="") {
  const text=scanSource(lines,path).clean.slice(first-1,last).join(" ");
  if(/\.rs$/i.test(path))return rustCallName(text,path);
  const match=Array.from(text.matchAll(/\b([a-zA-Z_]\w*)\s*\(/g))
    .find(m=>!/^(?:if|for|while|switch|return|sizeof|typeof|likely|unlikely)$/.test(m[1]));
  return match?.[1];
}

export function localFunctions(lines:string[],name:string,path="") {
  if(/\.rs$/i.test(path))return scanRust(lines).pairs.filter(p=>p.functionBody&&!p.uncertain&&p.name===name).map(p=>({start:p.start,end:p.close.line}));
  if(!/^[a-zA-Z_]\w*$/.test(name))return [];
  const {clean,pairs}=scanC(lines);
  return pairs.filter(p=>{
    if(!p.functionBody || p.uncertain)return false;
    const header=clean.slice(p.start-1,p.open.line-1).concat(clean[p.open.line-1].slice(0,p.open.column)).join(" ");
    return /\b([a-zA-Z_]\w*)\s*\(/.exec(header)?.[1]===name;
  }).map(p=>({start:p.start,end:p.close.line}));
}

export function supportsStructure(path:string){return /\.(?:c|h|rs)$/i.test(path);}
export function scanSource(lines:string[],path:string){return /\.rs$/i.test(path)?scanRust(lines):scanC(lines);}
