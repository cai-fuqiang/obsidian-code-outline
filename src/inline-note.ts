import {Lexer, Marked, type MarkedToken, type Token} from "marked";

// This lexer registers only these two extensions. Narrow Marked's open-ended
// Generic token at this boundary so both renderers get discriminated fields.
type NoteToken=MarkedToken | {type:"wiki";raw:string;href:string;text:string}
  | {type:"mark";raw:string;tokens:Token[]};
export const noteTokens=(tokens:Token[])=>tokens as NoteToken[];

export type OpenLink=(href:string,event:MouseEvent)=>void;

// Only lex inline syntax. Running a full note renderer for each row would also
// start embeds and Markdown post-processors while the source is being laid out.
export const notes=new Marked({extensions:[{
  name:"annotation",level:"inline",
  start:src=>src.search(/==|!?\[\[/),
  tokenizer(src){
    const wiki=/^(!?)\[\[([^[\]|]+)(?:\|([^[\]]*))?\]\]/.exec(src);
    if(wiki){
      const [raw,embed,href,alias]=wiki;
      if(embed)return {type:"text",raw,text:raw};
      return {type:"wiki",raw,href:href.trim(),text:alias||href};
    }
    const highlight=/^==(?![=\s])(.+?)(?<!\s)==(?!=)/.exec(src);
    if(highlight)return {type:"mark",raw:highlight[0],tokens:this.lexer.inlineTokens(highlight[1])};
  }
}]});

export function inlineNote(el:HTMLElement,text:string,openLink?:OpenLink){
  if(!/[`*_~\\[]|==|https?:\/\/|www\./i.test(text)){el.textContent=text;return;}
  function append(parent:HTMLElement,tokens:Token[],inLink=false){
    for(const token of noteTokens(tokens)){
      switch(token.type){
        case "codespan":
          parent.createEl("code",{text:token.text});
          break;
        case "strong":case "em":case "del":case "mark":
          append(parent.createEl(token.type),token.tokens,inLink);
          break;
        case "wiki":case "link":{
          const href=token.href.trim();
          const external=token.type==="link" && /^https?:\/\//i.test(href);
          if(inLink || !href || (!external && (!openLink || /^[a-z][\w+.-]*:/i.test(href)))){
            parent.append(token.raw);
            break;
          }
          const link=parent.createEl("a");
          if(external){
            link.href=href;
            link.target="_blank";
            link.rel="noopener noreferrer";
          }else{
            link.addClass("internal-link");
            link.dataset.href=href;
            link.href="#";
            link.onclick=e=>openLink!(href,e);
          }
          if(token.type==="wiki")link.textContent=token.text;
          else append(link,token.tokens,true);
          break;
        }
        case "escape":case "text":parent.append(token.text);break;
        default:parent.append(token.raw); // HTML and images stay literal.
      }
    }
  }
  try{append(el,Lexer.lexInline(text,notes.defaults));}
  catch{el.textContent=text;}
}
