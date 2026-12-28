import {operations,type Operation,type AccessRow} from "./field-access";
import {parseRef} from "./source";

export const categories=["源码推断","实测","待验证"] as const;
export type Life={
  source:string;line:number;qualified:string;declaration:string;operation:Operation;object:string;
  alias:string;before:string;after:string;trigger:string;category:typeof categories[number];
};
export function pinAccess({source,target,access:a}:AccessRow){
  return {source:source.entry.ref.url,line:a.line,qualified:a.qualified,declaration:target!.entry.ref.url,operation:a.operation,object:a.object};
}
export function matchLife(record:Life,rows:AccessRow[]){
  const matched=rows.filter(r=>{
    if(r.error||!r.target||r.source.duplicateId||r.source.entry.unsafeMetadata)return false;
    const pin=pinAccess(r);
    return (Object.keys(pin) as (keyof typeof pin)[]).every(k=>record[k]===pin[k]);
  });
  return matched.length===1?matched[0]:undefined;
}
function validate(rows:Life[]){
  const seen=new Set<string>();
  for(const r of rows){
    if(!r||Object.keys(r).length!==11||![r.alias,r.object,r.before,r.after,r.trigger,r.qualified].every(s=>
      typeof s==="string"&&s.length<=256&&!/[\r\n\0]|(?:^|\s)(?:\/|~\/|[a-z]:[\\/])/i.test(s))||
      !r.alias.trim()||!r.qualified||!operations.includes(r.operation)||!categories.includes(r.category)||
      typeof r.source!=="string"||typeof r.declaration!=="string"||parseRef(r.source)?.url!==r.source||
      parseRef(r.declaration)?.url!==r.declaration||!Number.isSafeInteger(r.line)||r.line<1)
      throw Error("对象记录无效，请填写别名和简短的单行说明，勿写入本机路径。");
    const key=JSON.stringify([r.source,r.line,r.qualified,r.declaration,r.operation,r.object]);
    if(seen.has(key))throw Error("同一步的访问记录重复，请重新选择。");
    seen.add(key);
  }
}
export function encodeLife(records:Life[]){
  validate(records);
  return records.map(r=>"<!-- co-life v=1 "+encodeURIComponent(JSON.stringify(r)).replaceAll("-","%2D")+" -->").join("\n");
}
export function readLife(text:string){
  const lines=text.split("\n"),records:Life[]=[];
  let count=0,error="";
  while(/^<!-- co-life\b/.test(lines[count]??"")){
    const m=/^<!-- co-life v=1 (\S+) -->$/.exec(lines[count++]);
    try{
      if(!m)throw Error();
      const json=decodeURIComponent(m[1]);
      if(encodeURIComponent(json).replaceAll("-","%2D")!==m[1])throw Error();
      records.push(JSON.parse(json) as Life);
    }catch{error="对象标记损坏或版本未知，仅可读取。";}
  }
  try{validate(records);}catch{error="对象记录重复或损坏，仅可读取。";}
  return {raw:lines.slice(0,count).join("\n"),records:error?[]:records,markdown:lines.slice(count).join("\n"),error};
}

export function lifeProblem(record:Life,node:AccessRow["source"],rows:AccessRow[]){
  if(node.entry.ref.url!==record.source){
    return node.entry.ref.sha!==parseRef(record.source)?.sha?"来源提交已变化":"来源位置已改绑";
  }
  if(matchLife(record,rows))return "";
  const matches=rows.filter(row=>matchLife(record,[row]));
  if(matches.length>1)return "访问匹配不唯一";
  const related=rows.filter(r=>r.access.line===record.line&&r.access.qualified===record.qualified);
  if(related.length===1&&related[0].error)return related[0].error;
  return rows.length?"访问或声明证据已变化":"访问记录不存在";
}
