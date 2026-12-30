import {parseReferences} from "./reference-format";
import {targetParts} from "./kinds";
import type {Entry} from "./formats";
import {wikiLinks} from "./transfer";
import type {IndexedNode} from "./vault-index";

export type LinkRecord=ReturnType<typeof scanLinks>[number]&{
  path?:string;node?:IndexedNode;error?:string;
};

// Cache positions, never resolved destinations. A rename can change the
// meaning of a short link without changing the note containing that link.
export function scanLinks(text:string,source:string,entries:Entry[]){
  if(!text.includes("#^co-"))return [];
  let offset=0,start=0,line=1,current=0;
  const header=/^[ \t]*---[ \t]*\r?\n/.exec(text);
  let body=0;
  if(header){
    const end=/^(?:---|\.\.\.)[ \t]*\r?$/m.exec(text.slice(header[0].length));
    body=end?header[0].length+end.index+end[0].length:text.length;
  }
  const steps=new Map<number,{to:number;flow:{id:string;title:string;from:number;to:number;line:number;intro:string;conflict?:string};
    id:string;ordinal:number;depth:number;note:string}>();
  for(const b of parseReferences(text)){
    if(!b.id||b.from<body)continue;
    const flow={id:b.id,title:b.title!,from:b.from,to:b.to,line:b.lineStart+1,intro:b.context?.markdown||"",conflict:b.conflict};
    b.links.forEach((l,i)=>steps.set(l.from,{flow,to:l.to,id:l.id!,ordinal:i+1,depth:l.depth,note:l.context?.markdown||""}));
  }
  return wikiLinks(text).flatMap(l=>{
    const part=targetParts(l.link);
    if(!part||l.from<body)return [];
    while(offset<l.from)if(text[offset++]==="\n"){line++;start=offset;}
    while(current<entries.length&&entries[current].to<=l.from)current++;
    const owner=entries[current]?.from<=l.from?entries[current]:undefined;
    const prefix=text.slice(start,l.from);
    const step=steps.get(l.from)?.to===l.to?steps.get(l.from):undefined;
    const kind=step?"流程步骤":prefix.endsWith("!")?"嵌入":owner?.kind==="call"&&owner.target===l.link&&
      /<!--\s*co-type\s+call\s*-->\s*$/.test(prefix)?"调用点":
      /^\s*<!-- co-access /.test(prefix)?"字段":"链接";
    return [{...l,...part,kind,source,line,owner:owner?.id,step}];
  });
}
