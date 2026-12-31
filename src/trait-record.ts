import {blockIdLines,scanNote} from "./formats/detect";
import {isAnalysisStatus,type AnalysisStatus} from "./analysis-state";
import {targetParts} from "./kinds";
import {parseRef} from "./source";

export type TraitLink={role:"定义"|"父项"|"实现"|"子项";link:string;url:string};
export type TraitData={title:string;note:string;detail:string;status?:AnalysisStatus;links:TraitLink[]};
export type TraitRecord=TraitData&{path:string;id:string;from:number;to:number;raw:string;duplicate:boolean};
const encode=(text:string)=>encodeURIComponent(text).replaceAll("-","%2D");
export const unnamed="未命名 Trait";
export function traitText(id:string,data:TraitData){
  const {title,note,detail,status,links}=data;
  if(/[\r\n\0]|<!--/.test(title+note)||detail.includes("\0")||status&&!isAnalysisStatus(status))
    throw Error("请核对标题、简注和分析状态。");
  const meta=encode(JSON.stringify({title,note,detail,status,refs:links.map(t=>[t.role,t.url])}));
  const refs=links.map(({link,role})=>" [["+link+"|"+(role==="定义"?role:"待核对"+role)+"]]").join("");
  return "- "+(title||unnamed).replace(/[[\]\\]/g,"\\$&")+" · "+
    (links.some(t=>t.role==="定义")?"已关联定义":"待关联定义")+" <!-- co-trait "+meta+" -->"+refs+" ^"+id;
}

// Independent records deliberately have no Ref. Native links stay outside comments
// so a vault rename can update paths without changing the pinned identity.
export function traitRecords(path:string,text:string){
  const result:TraitRecord[]=[];
  if(!text.includes("<!-- co-trait "))return result;
  const ids=blockIdLines(text),{lines,skip}=scanNote(text);
  for(const [i,line] of lines.entries()){
    if(skip.has(i))continue;
    const match=/^- .+ <!-- co-trait (\S+) -->((?: \[\[[^[\]]+\]\])*) \^(co-[\w-]+)$/.exec(line.text);
    if(!match)continue;
    try{
      const [,meta,body,id]=match,{title,note,detail,status,refs}=JSON.parse(decodeURIComponent(meta));
      if(![title,note,detail].every(v=>typeof v==="string")||!Array.isArray(refs))continue;
      const links=[...body.matchAll(/ \[\[([^|]+)\|([^\]]+)\]\]/g)].map(([,link],j)=>{
        const [role,url]=refs[j];
        if(!["定义","父项","实现","子项"].includes(role)||!targetParts(link)||!parseRef(url))throw Error();
        return {role,link,url};
      });
      const data={title,note,detail,status,links};
      if(links.length!==refs.length||traitText(id,data)!==line.text)continue;
      result.push({...data,id,path,raw:line.text,from:line.from,to:line.to,duplicate:ids.get(id)?.length!==1});
    }catch{/* Leave damaged or newer records visible as raw Markdown. */}
  }
  return result;
}

export function pendingTrait(title:string,id:string,url:string,role:"trait"|"impl"){
  return traitText("co-"+crypto.randomUUID(),{title,note:"",detail:"",
    links:[{role:role==="trait"?"子项":"实现",link:"#^"+id,url}]});
}
