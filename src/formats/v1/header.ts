import {segmentedRange,rangeText} from "../../ranges";
import type {Ref} from "../../source";
import { isAnalysisStatus, statusMarker, type AnalysisStatus } from "../../analysis-state";
import { kindStyle, kinds, Kind, targetParts, typeMarker } from "../../kinds";
import { parseStyle, Style, styleMarker } from "../../style";
import type { FormValue } from "../../modal";
import type { Entry } from "../model";
import {correctedMarker,declaration,declarationMarker,hasDeclaration,validateDeclaration} from "../../declarations";

export const heading = /^(?<start>(?<indent>\s*)[-*+]\s+\[)(?<title>(?:\\.|[^\]\\\n])+)\]\((?<url>(?:https|co-git):\/\/[^\s)]+)\)(?<body>(?:[ \t].*?)?)(?<end>[ \t]+\^(?<id>co-[A-Za-z0-9-]+)\s*)$/;
const metadata = /[ \t]+<!--\s*co-([\w.-]+)\b((?:(?!-->).)*)-->(?:[ \t]+\[\[([^[\]|]+)\|函数定义\]\])?/g;

// Keep the exact suffix (including separators) around a changed note. Only
// complete trailing metadata tokens belong to the plugin.
function parts(body:string) {
  const tokens=Array.from(body.matchAll(metadata));
  let start=body.length, first=tokens.length;
  while(first>0) {
    const t=tokens[first-1];
    if(t.index+t[0].length!==start) break;
    start=t.index!;
    first--;
  }
  return {rawNote:body.slice(0,start),tokens:tokens.slice(first)};
}

function canSegment(kind:Kind|undefined,ref:Ref){
  return kind==="class"?/\.rs$/i.test(ref.path):!kind||kind==="block";
}

export function parseMetadata(body:string,ref?:Ref) {
  const {rawNote,tokens}=parts(body);
  let rustInfo:Entry["rustInfo"];
  let rustMethod:string|undefined, fieldGroup:string|undefined, fieldType:string|undefined;
  let kind:Kind|undefined, target:string|undefined, style:Style|undefined, status:AnalysisStatus|undefined;
  const unknownMetadata:string[]=[];
  let unsafeMetadata=/<!--\s*co-/.test(rawNote);
  for (const [raw,key,payload,link] of tokens) {
    const value=payload.trim();
    if(key==="type") {
      if (kind || !Object.hasOwn(kinds,value) || (link && (value!=="call" || !targetParts(link)))) unsafeMetadata=true;
      else {kind=value as Kind;target=link;}
    } else if(key==="ranges"){
      try{
        if(!ref||link||ref.ranges)throw Error();
        const parsed=segmentedRange(ref,value.split(",").map(s=>{
          const [start,end]=s.split("-").map(Number);
          return {start,end};
        }));
        if(!parsed.ranges||parsed.url!==ref.url||rangeText(parsed)!==value)throw Error();
        ref.ranges=parsed.ranges;
      }catch{unsafeMetadata=true;}
    } else if(key==="rust-part"){
      try{
        const data=JSON.parse(decodeURIComponent(value));
        if(rustInfo||link||!ref||data.url!==ref.url||!["impl","trait"].includes(data.role)||
           ![data.owner,data.header].every(v=>typeof v==="string"&&v&&!/[\r\n]/.test(v))||
           !Array.isArray(data.excluded)||data.excluded.some((x:unknown)=>typeof x!=="string")||
           !Array.isArray(data.bounds)||data.bounds.some((b:import("../../rust-class").RustBound)=>
             typeof b.text!=="string"||!Number.isInteger(b.line)||b.line<ref.start||b.line>ref.end||
             b.qualified!==undefined&&typeof b.qualified!=="string"))throw Error();
        rustInfo=data;
      }catch{unsafeMetadata=true;}
    } else if(key==="rust-method"){
      try{
        const name=decodeURIComponent(value);
        if(rustMethod||link||!name.endsWith("()")||!name.includes("::")||/[\r\n\0]/.test(name))unsafeMetadata=true;
        else rustMethod=name;
      }catch{unsafeMetadata=true;}
    } else if(key==="fieldset"||key==="datatype") {
      try {
        const name=decodeURIComponent(value);
        if((key==="fieldset"?fieldGroup:fieldType) || link || !name.trim() || /[\r\n]/.test(name)||name.includes("\0"))unsafeMetadata=true;
        else if(key==="fieldset")fieldGroup=name;
        else fieldType=name;
      }catch{unsafeMetadata=true;}
    } else if(key==="status") {
      if(status || link || !isAnalysisStatus(value))unsafeMetadata=true;
      else status=value;
    } else if(key==="style") {
      const parsed=parseStyle(raw.trim());
      if (style || parsed.note || link) unsafeMetadata=true;
      else style=parsed.style;
    } else {
      if(link) unsafeMetadata=true;
      unknownMetadata.push(raw.trimStart());
    }
  }
  if(ref?.ranges&&!canSegment(kind,ref))unsafeMetadata=true;
  if(rustInfo&&rustInfo.role!==kind||(kind==="trait"||kind==="impl")&&ref&&!/\.rs$/i.test(ref.path))unsafeMetadata=true;
  return {kind,target,status,rustInfo,rustMethod,fieldGroup,fieldType,style:style || kindStyle(kind),note:rawNote.trim(),unknownMetadata,unsafeMetadata};
}

export function writeHeader(value:FormValue,id:string,indent:string,original?:string,current?:Entry) {
  if (current?.unsafeMetadata || /<!--\s*co-/.test(value.note))
    throw Error("节点元数据无法安全写回，请在 Markdown 源码模式检查格式。");
  const title=value.title.replace(/[\\[\]]/g,"\\$&");
  const style=value.style || kindStyle(value.kind);
  const custom=styleMarker(style)!==styleMarker(kindStyle(value.kind)) ? styleMarker(style,true) : "";
  const type=typeMarker(value);
  const part=value.rustInfo;
  const scoped=value.kind==="trait"||value.kind==="impl";
  if(scoped&&(!/\.rs$/i.test(value.ref.path)||part&&(part.url!==value.ref.url||part.role!==value.kind)))
    throw Error("请重新核对 Rust 声明或实现的完整范围。");
  const rust=scoped&&part?" <!-- co-rust-part "+encodeURIComponent(JSON.stringify(part)).replaceAll("-","%2D")+" -->":"";

  const ranges=value.ref.ranges;
  if(ranges){
    const normalized=segmentedRange(value.ref,ranges);
    if(!canSegment(value.kind,value.ref)||!normalized.ranges||normalized.url!==value.ref.url||rangeText(normalized)!==rangeText(value.ref))
      throw Error("分段范围仅支持普通节点、逻辑块和 Rust class。");
  }
  const segments=ranges?" <!-- co-ranges "+rangeText(value.ref)+" -->":"";
  const status=statusMarker(value.status);
  const note=value.note ? " "+value.note : "";
  const fieldType=value.fieldType?.trim();
  const changeType=fieldType!==undefined && fieldType!==(current?.fieldType||"");
  if(changeType&&(!(current?declaration(current)?.field:value.declaration?.field)||/[\r\n\0]/.test(fieldType)))
    throw Error("字段类型无效。");
  const datatype=changeType&&fieldType?" <!-- co-datatype "+encodeURIComponent(fieldType).replaceAll("-","%2D")+" -->":"";
  if (!current || !original) {
    const decl=value.declaration?declarationMarker(value.declaration,value.selection||value.ref):"";
    const method=value.method;
    if(method&&(value.kind!=="function"||method.url!==value.ref.url||!method.peers.has(method.qualified)))
      throw Error("Rust 方法与拆分预览不符，请从 Class 重新选择。");
    const marker=method?" <!-- co-rust-method "+encodeURIComponent(method.qualified).replaceAll("-","%2D")+" -->":"";
    return indent+"- ["+title+"]("+value.ref.url+")"+note+custom+type+status+decl+datatype+marker+segments+rust+" ^"+id;
  }
  if(current.rustMethod&&current.ref.url!==value.ref.url)
    throw Error("请从 Class 重新选择 Rust 方法，不能直接改绑同行方法。");
  const resize=hasDeclaration(current)&&current.ref.url!==value.ref.url;
  if(resize||hasDeclaration(current)&&current.kind!==value.kind){
    const prior=declaration(current),next=value.declaration;
    if(!prior||!next||next.ref.url!==value.ref.url||prior.name!==next.name||prior.field!==(next.field||"")||
       (current.kind!==value.kind&&(prior.field||value.kind!=="struct")))
      throw Error("请在编辑窗口调整声明范围，结构名和字段路径不能修改。");
    validateDeclaration(next,value.ref);
    for(const line of value.lineNotes.keys())if(line<value.ref.start||line>value.ref.end)
      throw Error("新范围不包含「"+current.title+"」的行批注 L"+line+"。");
  }

  const old=heading.exec(original)?.groups;
  if (!old || old.id!==id) throw Error("节点格式已变化，无法安全写回。");
  const {rawNote,tokens}=parts(old.body);
  // Omitting the property in a normal edit preserves the original token verbatim.
  const group=value.fieldGroup?.trim();
  const changeGroup=group!==undefined && group!==(current.fieldGroup||"");
  if(changeGroup&&(!declaration(current)?.field||/[\r\n]/.test(group)||group.includes("\0")))throw Error("字段分组无效。");
  const marker=changeGroup&&group?" <!-- co-fieldset "+encodeURIComponent(group).replaceAll("-","%2D")+" -->":"";
  const keepType=value.kind===current.kind && value.target===current.target;
  const keepStatus=value.status===current.status;
  const keepStyle=value.kind===current.kind && styleMarker(style)===styleMarker(current.style);
  let body=value.note===current.note ? rawNote : value.note ? (rawNote.match(/^\s+/)?.[0]||" ")+value.note : "";
  if (!keepStyle && !tokens.some(t=>t[1]==="style")) body+=custom;
  for(const [raw,key] of tokens) {
    if(key==="rust-part"){
      if(scoped)body+=part?rust:value.ref.url===current.ref.url&&value.kind===current.kind?raw:"";
      continue;
    }
    if(key==="rust-method"&&value.kind!=="function")continue;
    if(key==="ranges"&&rangeText(current.ref)!==rangeText(value.ref))body+=segments;
    else if(key==="type" && !keepType) body+=type;
    else if(key==="style" && !keepStyle) body+=custom;
    else if(key==="datatype" && changeType) body+=datatype;
    else if(key==="fieldset" && changeGroup) body+=marker;
    else if(key==="status" && !keepStatus) body+=status;
    else if(resize&&["decl","field","selected"].includes(key)){
      const token=correctedMarker(current,value.ref,raw.trimStart());
      if(token)body+=raw.slice(0,raw.indexOf("<"))+token;
    }else body+=raw;
  }
  if(!current.rustInfo)body+=rust;
  if(!current.ref.ranges)body+=segments;
  if(changeType&&!current.fieldType)body+=datatype;
  if(changeGroup&&!current.fieldGroup)body+=marker;
  if (!keepType && !tokens.some(t=>t[1]==="type")) body+=type;
  if (!keepStatus && !tokens.some(t=>t[1]==="status")) body+=status;
  if(value.kind==="struct"&&value.declaration&&!hasDeclaration(current))
    body+=declarationMarker(value.declaration,value.ref);
  const url=current.ref.url===value.ref.url ? old.url : value.ref.url;
  return old.start+(value.title===current.title ? old.title : title)+"]("+url+")"+body+old.end;
}
