import type {Kind} from "./kinds";
import {rustSuggestion} from "./rust-class";
import {snippet,type Ref} from "./source";
import {callName} from "./structure";
import {definitionName} from "./symbols";

export function typedTitle(lines:string[],ref:Ref,kind?:Kind,flow?:string){
  if(!kind)return "";
  const rust=rustSuggestion(lines,ref,kind);
  if(rust)return rust;
  if(kind==="macro"||kind==="global")return definitionName(kind,snippet(lines,ref))??"";
  if(kind==="struct")return /\b(?:struct|class|enum|union|interface)\s+([A-Za-z_]\w*)/.exec(lines[ref.start-1]??"")?.[1]??"";
  const name=(kind==="call"||kind==="function")&&callName(lines,ref.start,ref.end,ref.path);
  if(name)return name+"()";
  return kind==="flow"?flow||(lines[ref.start-1]??"").trim().replace(/\s*\{\s*$/,"").slice(0,150):"";
}
