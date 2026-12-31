import type { FormValue } from "../../modal";
import type { Entry } from "../model";
import { encodeAnnotation, readAnnotation, sameNotes } from "../../annotations";
import { declaration } from "../../declarations";
import { modulePath } from "../../rust-titles";
import { writeHeader } from "./header";

export function nodeText(value: FormValue, id: string, indent: string, original?: string, current?: Entry, fieldIndent?:string): string {
  const text=singleNode(value,id,indent,original,current);
  if(!value.classMembers?.length&&!value.fields?.length)return text;
  const nested=fieldIndent??indent+(indent.includes("\t")?"\t":"  ");
  if(value.classMembers?.length){
    if(!["class","trait","impl"].includes(value.kind??"")||value.fields?.length)throw Error("请将成员添加到 Rust class 节点。");
    const children=value.classMembers.map(member=>nodeText({
      ...member,note:"",detail:"",lineNotes:new Map(),parentId:id
    },member.id,nested));
    return [text,...children].join("\n");
  }
  if(!value.fields?.length)return text;
  const owner=current&&declaration(current)||value.declaration;
  if(!owner||owner.field)throw Error("请选择数据结构作为字段的父节点。");
  const type=value.title.replace(/^struct /,"");
  const prefix=modulePath(value.ref.path);
  const rustOwner=/^(?:\w+::)+\w+$/.test(type)&&type.endsWith("::"+owner.name)?type:
    prefix?prefix+"::"+owner.name:owner.name;
  const children=value.fields.map(({id:childId,field,fieldType,note,ref})=>singleNode({
    title:/\.rs$/i.test(ref.path)?rustOwner+"."+field:field,kind:"block",fieldType,note,ref,detail:"",lineNotes:new Map(),parentId:id,
    declaration:{name:owner.name,root:value.ref,field,ref}
  },childId,nested));
  return [text,...children].join("\n");
}

function singleNode(value: FormValue, id: string, indent: string, original?: string, current?: Entry): string {
  const [oldHeader, ...oldDetails] = original?.split("\n") || [];
  const header = writeHeader(value,id,indent,oldHeader,current);
  const notes = value.lineNotes;
  if (current && current.detail === value.detail && sameNotes(notes, current.lineNotes))
    return [header, ...oldDetails].join("\n");
  const childIndent = oldDetails[0]?.match(/^\s*/)?.[0] ?? indent + (indent.includes("\t") ? "\t" : "  ");
  const prefix = childIndent + "- ";
  // Only touch annotations that actually changed. Legacy bullets and original
  // permalinks may differ from our canonical spelling.
  const remaining=new Map(notes);
  const keepDetails=value.detail===current?.detail;
  const details:string[]=[];
  const annotations:string[]=[];
  let insideDetail=false;
  for (const raw of oldDetails) {
    if (raw.trim()==="<!-- co-detail -->") insideDetail=true;
    const annotation=!insideDetail && current && readAnnotation(raw.replace(/^\s*[-*+]\s+/,"").trimEnd(),current.ref);
    if (annotation) {
      const [line,old]=annotation;
      const next=remaining.get(line);
      if (next!==undefined) {
        const unchanged=next===old && current.ref.url.split("#")[0]===value.ref.url.split("#")[0];
        const updated=unchanged ? raw : prefix+encodeAnnotation(value.ref,line,next);
        (keepDetails?details:annotations).push(updated);
        remaining.delete(line);
      }
    } else if (keepDetails) details.push(raw);
    if (raw.trim()==="<!-- /co-detail -->") insideDetail=false;
  }
  if (!keepDetails && value.detail) {
    for (const line of ["<!-- co-detail -->",...value.detail.split("\n"),"<!-- /co-detail -->"])
      details.push(line ? childIndent+line : "");
  }
  for (const [line,text] of [...remaining].sort(([a],[b])=>a-b))
    annotations.push(prefix+encodeAnnotation(value.ref,line,text));
  return [header,...details,...annotations].join("\n");
}
