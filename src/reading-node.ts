import {proseEditor} from "./field-access";
import type {Entry} from "./formats";
import {kindStyle} from "./kinds";
import {analysisNode} from "./ownership";
import {contains,intersects,label} from "./ranges";
import type {NodeInput,TextFields} from "./reading-types";
import type {Ref} from "./source";
import type {OutlineTree} from "./tree";

export const keys=["title","note","detail","status"] as const;
export function fields(e:Entry,line?:number):TextFields{
  return line?{title:"",note:e.lineNotes.get(line)??"",detail:"",status:""}:
    {title:e.title,note:e.note,detail:proseEditor(e.detail).prose,status:e.status??""};
}
export function childInput(text:string,question=false):NodeInput{
  const long=text.length>160||/[\r\n]/.test(text);
  return {title:"",note:long?"":text,detail:long?text:"",kind:"block",status:question?"question":""};
}
export function siblingImpact(tree:OutlineTree,parent:string,ref:Ref){
  const peers=tree.nodes.filter(n=>n.parent?.entry.id===parent&&intersects(n.entry.ref,ref));
  const conflict=peers.find(n=>!contains(ref,n.entry.ref)||contains(n.entry.ref,ref)||!analysisNode(n.entry));
  return {peers,conflict};
}
export function conflicts(input:NodeInput,now:TextFields){
  return keys.filter(k=>input.base&&input[k]!==input.base[k]&&now[k]!==input.base[k]&&now[k]!==input[k]);
}
export function applyInput(e:Entry,input:NodeInput,create:boolean){
  const now=fields(e,input.line);
  if(!create&&!input.base)throw Error("缺少正式节点基线。");
  const clash=conflicts(input,now);
  if(clash.length)throw Error("存在字段冲突，请重新核对 "+clash.join("、"));
  for(const k of keys){
    if(typeof input[k]!=="string")throw Error("无效的节点字段 "+k);
    if(!input.base||input[k]!==input.base[k])Object.assign(now,{[k]:input[k]});
  }
  if(/[\n\r\0]/.test(now.title+now.note)||/<!--\s*\/?(?:co-|code-outline)|\0/i.test(now.title+now.note+now.detail))
    throw Error("请检查换行和保留的格式标记。");
  if(input.line){
    if(now.title||now.detail||now.status)throw Error("行批注只能保存一行文字。");
    if(now.note)e.lineNotes.set(input.line,now.note.trim());else e.lineNotes.delete(input.line);
    return;
  }
  e.title=now.title.trim()||(create?label(e.ref):"");
  if(!e.title)throw Error("请填写标题。");
  e.note=now.note.trim();
  e.detail=proseEditor(e.detail).merge(now.detail);
  e.status=now.status||undefined;
  if(create)e.style=input.style??kindStyle(e.kind);
}
