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
