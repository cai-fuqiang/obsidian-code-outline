import { Notice, setIcon } from "obsidian";
import type { Ref } from "./source";
import { scanSource, supportsStructure } from "./structure";

export type Navigation = {
  jump:(line:number,end?:number,record?:boolean)=>void;
  highlight:(line:number,end:number)=>void;
  line:()=>number;
  restoreFocus:(line:number)=>void;
  restore:()=>void;
  folds:()=>string[];
};
type Hit = {line:number; col:number; size:number};
type Options = {
  rows:Map<number,HTMLElement>; ref:Ref; lines:string[]; code:HTMLElement; actions:HTMLElement;
  folded:Set<string>; refresh?:(reveal?:boolean)=>void;
  select:(a:number,b:number)=>void; selected:()=>Ref|undefined;
  onJump?:(line:number)=>void;
};

export function navigation({rows,ref,lines,code,actions,folded,refresh,select,selected,onJump}:Options):Navigation {
  const doc=code.ownerDocument;
  let focus=ref.start, hits:Hit[]=[], current=-1, revealed=false;
  let syntax:ReturnType<typeof scanSource>|undefined;
  const scan=()=>syntax ??= scanSource(lines,ref.path);
  const isC=supportsStructure(ref.path);
  const tools=createDiv();
  tools.className="co-search";tools.hidden=true;
  code.before(tools);
  const icon=(parent:HTMLElement,name:string,title:string,act:()=>void)=>{
    const button=parent.createEl("button",{type:"button",cls:"co-preview-icon",attr:{title,"aria-label":title}});
    setIcon(button,name);button.onclick=act;return button;
  };
  const input=tools.createEl("input",{type:"search",cls:"co-find",attr:{placeholder:"查找或 :行号","aria-label":"函数内搜索"}});
  const count=tools.createSpan({cls:"co-hit-count",attr:{"aria-live":"polite"}});
  const clear=()=>{
    for(const mark of code.querySelectorAll("mark.co-match")) {
      const host=mark.parentNode;
      mark.replaceWith(doc.createTextNode(mark.textContent || ""));
      host?.normalize();
    }
    for(const r of code.querySelectorAll(".co-current,.co-target")) r.classList.remove("co-current","co-target");
  };
  // A token may be nested in multiple Prism spans. Mark only its text fragments.
  function paint(found:Hit[]) {
    clear();
    const grouped=new Map<number,{hit:Hit;i:number}[]>();
    found.forEach((hit,i)=>{
      const list=grouped.get(hit.line)||[];list.push({hit,i});grouped.set(hit.line,list);
    });
    for (const [line,group] of grouped) {
      const cell=rows.get(line)?.querySelector(".co-preview-text");
      if (!cell) continue;
      const walker=doc.createTreeWalker(cell,4);
      const texts:Text[]=[];
      while(walker.nextNode()) texts.push(walker.currentNode as Text);
      let offset=0;
      for (const node of texts) {
        const text=node.data;
        const fragment=createFragment();
        let last=0;
        for(const {hit,i} of group) {
          const a=Math.max(0,hit.col-offset), b=Math.min(text.length,hit.col+hit.size-offset);
          if (b<=a) continue;
          fragment.append(text.slice(last,a));
          const mark=createEl("mark");mark.className="co-match";
          mark.dataset.match=String(i);mark.textContent=text.slice(a,b);
          fragment.append(mark);last=b;
        }
        if (last) {fragment.append(text.slice(last));node.replaceWith(fragment);}
        offset+=text.length;
      }
    }
  }
  function restore() {
    if (revealed) {revealed=false;refresh?.();}
  }
  function highlight(line:number,end:number) {
    code.querySelectorAll(".co-target").forEach(el=>el.classList.remove("co-target"));
    for(let n=line;n<=Math.min(end,ref.end);n++) rows.get(n)?.classList.add("co-target");
  }
  function jump(line:number,end=line,record=true) {
    const row=rows.get(line);
    if (!row) {new Notice("行号超出当前函数范围");return;}
    if (record) onJump?.(line);
    focus=line;
    if (row.hidden || row.classList.contains("co-folded-code")) {
      // Search temporarily reveals code without mutating the user's folds.
      revealed=true;refresh?.(true);
    }
    highlight(line,end);
    code.scrollTop+=row.getBoundingClientRect().top-code.getBoundingClientRect().top-code.clientHeight/3;
  }
  function close() {
    searched=false;restore();clear();tools.hidden=true;hits=[];current=-1;input.value="";count.textContent="";
  }
  function move(step:number,record=true) {
    if (!hits.length) return;
    current=(current+step+hits.length)%hits.length;
    jump(hits[current].line,undefined,record);
    code.querySelectorAll(".co-current").forEach(el=>el.classList.remove("co-current"));
    code.querySelectorAll('[data-match="'+current+'"]').forEach(el=>el.classList.add("co-current"));
    const mark=code.querySelector(".co-current");
    if (mark) {
      const box=mark.getBoundingClientRect(),viewport=code.getBoundingClientRect();
      if (box.left<viewport.left+90 || box.right>viewport.right) code.scrollLeft+=box.left-viewport.left-100;
    }
    count.textContent=(current+1)+" / "+hits.length;
  }
  let searched=false;
  function find(word=false,at?:Hit) {
    hits=[];current=-1;
    const query=input.value;
    const line=/^:(\d+)$/.exec(query);
    if (line) {
      if (rows.has(+line[1])) hits.push({line:+line[1],col:0,size:0});
    } else if (query) {
      for(const n of rows.keys()) {
        const text=word && isC ? scan().clean[n-1] : lines[n-1];
        for (let col=text.indexOf(query);col!==-1;col=text.indexOf(query,col+query.length)) {
          if (word && (/\w/.test(text[col-1]||"") || /\w/.test(text[col+query.length]||""))) continue;
          hits.push({line:n,col,size:query.length});
        }
      }
    }
    restore();paint(hits);count.textContent=query ? "0 / "+hits.length : "";
    if (hits.length) {
      if (at) current=hits.findIndex(h=>h.line===at.line && h.col===at.col)-1;
      move(1,!searched);searched=true;
    }
  }
  const open=()=>{tools.hidden=false;input.focus({preventScroll:true});input.select();};
  icon(actions,"search","函数内搜索",()=>tools.hidden ? open() : close());
  const prev=icon(tools,"chevron-up","上一个",()=>move(-1));
  icon(tools,"chevron-down","下一个",()=>move(1));
  icon(tools,"x","关闭搜索",close);
  tools.insertBefore(count,prev);
  input.oninput=()=>find();
  tools.onkeydown=e=>{
    e.stopPropagation();
    if(e.isComposing)return;
    if(e.key==="Escape"){e.preventDefault();close();}
    if(e.key==="Enter" && e.target===input){e.preventDefault();move(e.shiftKey?-1:1);}
  };
  code.tabIndex=0;
  code.onkeydown=e=>{
    if (e.target!==code) return;
    if ((e.metaKey||e.ctrlKey) && e.key.toLowerCase()==="f") {e.preventDefault();e.stopPropagation();open();}
    if (e.key==="Escape"){e.stopPropagation();close();}
  };
  function point(e:MouseEvent) {
    const cell=(e.target as Element).closest<HTMLElement>(".co-preview-text");
    if (!cell) return;
    const line=Number(cell.closest<HTMLElement>(".co-preview-row")?.dataset.line);
    if (!rows.has(line)) return;
    const caret=doc.caretPositionFromPoint?.(e.clientX,e.clientY);
    const prefix=doc.createRange();prefix.selectNodeContents(cell);
    if (caret && cell.contains(caret.offsetNode)) prefix.setEnd(caret.offsetNode,caret.offset);
    else prefix.collapse(true);
    return {line,col:prefix.toString().length};
  }
  code.onclick=e=>{
    const at=point(e);if(!at)return;
    focus=at.line;
    if (!isC) return;
    const pair=scan().pairAt(focus,at.col) || scan().pairAt(focus,at.col-1);
    if(pair) {
      close();paint([pair.open,pair.close].map(p=>({line:p.line,col:p.column,size:1})));
      count.textContent="L"+pair.open.line+" ↔ L"+pair.close.line;tools.hidden=false;
    }
  };
  code.ondblclick=e=>{
    const at=point(e);if(!at)return;
    const word=Array.from(lines[at.line-1].matchAll(/[A-Za-z_]\w*/g)).find(m=>m.index<=at.col && m.index+m[0].length>=at.col);
    if (!word) return;
    input.value=word[0];tools.hidden=false;
    find(true,{line:at.line,col:word.index,size:word[0].length});
  };
  if (isC) icon(actions,"braces","选择代码块，再点扩大",()=>{
    const range=selected(),first=range?.start??focus,last=range?.end??focus;
    const block=scan().blockAt(first,last,!!range);
    if (!block || block.start<ref.start || block.close.line>ref.end) {
      new Notice("没有可确认的更大代码块，请手动选行。");return;
    }
    select(block.start,block.close.line);
  });
  function restoreFocus(line:number){
    const row=rows.get(line);
    if(!row||line===focus)return;
    focus=line;
    // An active field or block can already highlight a multi-line range.
    if(!row.classList.contains("co-target"))highlight(line,line);
  }
  return {jump,highlight,line:()=>focus,restoreFocus,restore:close,folds:()=>[...folded]};
}
