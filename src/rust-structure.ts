// Lightweight Rust lexical scan; suggestions deliberately avoid unresolved syntax.
type Point={line:number;column:number};
type Pair={open:Point;close:Point;start:number;functionBody:boolean;uncertain:boolean;name?:string;flow?:string};
const closes:Record<string,string>={")":"(","]":"[","}":"{"};
export function scanRust(lines:string[]){
  const clean:string[]=[],pairs:Pair[]=[];
  const stack:{token:string;at:Point;epoch:number;opaque:boolean}[]=[];
  let comment=0,quote="",rawEnd="",epoch=0;
  for(const raw of lines){
    let text="";
    const line=clean.length+1;
    for(let i=0;i<raw.length;i++){
      const c=raw[i],next=raw[i+1];
      if(rawEnd){
        if(raw.startsWith(rawEnd,i)){text+=" ".repeat(rawEnd.length);i+=rawEnd.length-1;rawEnd="";}
        else text+=" ";
      }else if(comment){
        if(c==="/"&&next==="*"){comment++;text+="  ";i++;}
        else if(c==="*"&&next==="/"){comment--;text+="  ";i++;}
        else text+=" ";
      }else if(quote){
        text+=" ";
        if(c==="\\"&&next){text+=" ";i++;}
        else if(c===quote)quote="";
      }else if(c==="/"&&next==="/"){text+=" ".repeat(raw.length-i);break;}
      else if(c==="/"&&next==="*"){comment++;text+="  ";i++;}
      else {
        const rawStart=/^(?:br|cr|r)(#*)"/.exec(raw.slice(i));
        if(rawStart && (i===0||!/\w/.test(raw[i-1]))){
          rawEnd='"'+rawStart[1];text+=" ".repeat(rawStart[0].length);i+=rawStart[0].length-1;
        }else if(c==='"'){quote=c;text+=" ";}
        // Apostrophe starts a char literal only when a closing quote follows a single char/escape;
        // lifetimes and loop labels remain visible.
        else if(c==="'"){
          const literal=/^'(?:\\(?:u\{[0-9a-fA-F]+\}|x[0-9a-fA-F]{2}|.)|[^'\\])'/u.exec(raw.slice(i));
          if(literal){text+=" ".repeat(literal[0].length);i+=literal[0].length-1;}else text+=c;
        }else text+=c;
      }
    }
    clean.push(text);
    for(let column=0;column<text.length;column++){
      const c=text[column];
      if("([{".includes(c)){stack.push({token:c,at:{line,column},epoch,opaque:!!stack.at(-1)?.opaque||/(?:\b\w+!|macro_rules!\s+\w+)\s*$/.test(text.slice(0,column))});continue;}
      if(!closes[c])continue;
      const top=stack.pop();
      if(!top||top.token!==closes[c]){stack.length=0;epoch++;continue;}
      const open=top.at;
      let start=open.line,name:string|undefined,flow:string|undefined;
      let uncertain=top.epoch!==epoch||top.opaque;
      if(top.token==="{"){
        // Find the declaration/control header, not a surrounding impl or trait.
        let first=open.line,head=clean[first-1].slice(0,open.column);
        while(first>1&&open.line-first<40&&!/[;{}]/.test(head)&&clean[first-2].trim()&&!/[;{}]/.test(clean[first-2])){
          first--;head=clean[first-1]+"\n"+head;
        }
        const boundary=Math.max(head.lastIndexOf(";"),head.lastIndexOf("{"),head.lastIndexOf("}"));
        const lead=head.slice(boundary+1);
        const prefix=lead.trim();
        const fn=/(?:^|\n)\s*(?:(?:pub(?:\([^)]*\))?|async|unsafe|const|extern)\s+)*fn\s+([A-Za-z_]\w*)\s*(?:<[^{};]*?>\s*)?\(/.exec(lead);
        const closedParams=fn&&prefix.includes(")")&&!/=>|!\s*\(|=\s*$/.test(prefix);
        if(fn&&closedParams){name=fn[1];start=first+head.slice(0,boundary+1+fn.index).split("\n").length-1+(fn[0].startsWith("\n")?1:0);}
        else {
          const branch=/^(?:\s*}\s*)?(else\s+if|if|else|match|while|for|loop)\b/.exec(prefix);
          const arm=/^([^{};]+?)\s*=>\s*$/.exec(prefix);
          if(branch||arm){flow=(arm?arm[1]+" =>":prefix).trim().replace(/\s+/g," ").slice(0,150);start=first+head.slice(0,boundary+1).split("\n").length-1;}
          else if(/^(?:pub\s+)?(?:impl|trait)\b/.test(prefix)){start=first+head.slice(0,boundary+1).split("\n").length-1;}
        }
        // Macro token trees and const-generic expressions cannot be inferred as item bodies.
        if(stack.some(p=>p.token!=="{")||/\b\w+!\s*$/.test(prefix))uncertain=true;
      }
      pairs.push({open,close:{line,column},start,functionBody:!!name,uncertain,name,flow});
    }
  }
  return {clean,pairs,
    functionAt:(line:number)=>pairs.find(p=>p.functionBody&&!p.uncertain&&p.start<=line&&p.close.line>=line),
    blockAt:(first:number,last:number,expand=false)=>pairs.find(p=>!p.uncertain&&clean[p.open.line-1][p.open.column]==="{"&&p.start<=first&&p.close.line>=last&&(!expand||p.start!==first||p.close.line!==last)),
    pairAt:(line:number,col:number)=>pairs.find(p=>!p.uncertain&&[p.open,p.close].some(pt=>pt.line===line&&pt.column===col))};
}
export function rustFlowAt(lines:string[],line:number){
  const scan=scanRust(lines);
  const matches=scan.pairs.filter(p=>!p.uncertain&&p.flow&&p.start===line&&scan.clean[p.open.line-1][p.open.column]==="{");
  if(matches.length!==1)return;
  const p=matches[0];
  if(!/^[,;]?\s*$/.test(scan.clean[p.close.line-1].slice(p.close.column+1).trim()))return;
  return {end:p.close.line,title:p.flow!};
}
