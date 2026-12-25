import {isReuse} from "./reuse";
import { nodeText } from "./formats";
import { OutlineTree } from "./tree";
import { allocateId, applyText } from "./transfer";
import type { MigrationChoice } from "./version-modal";
import { sameNotes } from "./annotations";
import { styleMarker } from "./style";

/** Build and verify a new independent outline without modifying the original text. */
export function versionCopy(tree:OutlineTree,id:string,choices:MigrationChoice[]){
  return versionCopies(tree,[{id,choices}],"","todo");
}

export function versionCopies(tree:OutlineTree,copies:{id:string;choices:MigrationChoice[]}[],alias:string,changedStatus:"todo"|"review"="review"){
  const used=new Set(Array.from(tree.text.matchAll(/\^(co-[a-zA-Z0-9-]+)\s*$/gm),m=>m[1]));
  const plans=copies.map(c=>prepareCopy(tree,c.id,c.choices,alias,used,changedStatus));
  const change={...plans[0].change};
  for(const plan of plans.slice(1))change.insert+="\n"+plan.change.insert.trimStart();
  const nextText=applyText(tree.text,[change]),next=new OutlineTree(nextText);
  tree.verifyProtected(next);
  if(!nextText.startsWith(tree.text)||next.nodes.length!==tree.nodes.length+copies.reduce((n,c)=>n+c.choices.length,0))
    throw Error("复制将改变原分析或节点边界，已取消。");
  const parents=new Map<string,string>();
  for(const plan of plans)plan.verify(next,parents);
  return {change,id:plans[0].id,parents};
}

function prepareCopy(tree:OutlineTree,id:string,choices:MigrationChoice[],alias:string,used:Set<string>,changedStatus:"todo"|"review"){
  const exported=tree.exportSubtree(id),root=exported.root;
  if(choices.length!==exported.nodes.length||choices.some((c,i)=>c.entry!==exported.nodes[i].entry))
    throw Error("迁移计划与原节点不一致，请重新生成。");
  const ids=new Map<string,string>();
  const changes=exported.nodes.map((n,i)=>{
    const e=n.entry,c=choices[i],nextId=allocateId(used);used.add(nextId);ids.set(e.id,nextId);
    const raw=tree.text.slice(e.from,e.to);
    const value={...e,ref:c.ref,lineNotes:c.notes,status:c.changed?changedStatus:e.status,parentId:n.parent?.entry.id||""};
    const serialized=nodeText(value,e.id,e.indent,raw,e);
    // Change just the header block ID; leave any literal links and body Markdown untouched.
    const split=serialized.indexOf("\n"),head=split<0?serialized:serialized.slice(0,split);
    if(!head.match(/\^co-[a-zA-Z0-9-]+\s*$/))throw Error("无法确认节点块 ID。");
    const clean=head.replace(/[ \t]+<!--\s*co-reuse\s(?:(?!-->).)*-->/g,"");
    const insert=clean.replace(/\^co-[a-zA-Z0-9-]+(\s*)$/,"^"+nextId+"$1")+(split<0?"":serialized.slice(split));
    return {from:e.from-root.entry.from,to:e.to-root.entry.from,insert};
  });
  const content=applyText(exported.text,changes);
  // Do not duplicate an unrelated native block ID embedded in copied body text.
  const allocated=new Set(ids.values());
  for(const match of content.matchAll(/\s\^([a-zA-Z0-9-]+)[ \t]*$/gm))
    if(!allocated.has(match[1]))throw Error("子树正文包含其他块 ID，请先单独整理后迁移。");
  const title=root.entry.title+" · "+(alias||choices[0].ref.sha.slice(0,8));
  const {change}=tree.insertSubtree(content,root.entry.indent,title);
  function verify(next:OutlineTree,parents:Map<string,string>){
    for(const [i,n] of exported.nodes.entries()){
      const c=choices[i],id=ids.get(n.entry.id)!,copy=next.byId.get(id),parent=n===root?"":ids.get(n.parent!.entry.id)!;
      if(!copy||copy.entry.unsafeMetadata||(copy.parent?.entry.id||"")!==parent||copy.entry.ref.url!==c.ref.url||
         copy.entry.title!==n.entry.title||copy.entry.note!==n.entry.note||copy.entry.detail!==n.entry.detail||
         copy.entry.kind!==n.entry.kind||copy.entry.target!==n.entry.target||
         styleMarker(copy.entry.style)!==styleMarker(n.entry.style)||copy.entry.status!==(c.changed?changedStatus:n.entry.status)||
         JSON.stringify(copy.entry.unknownMetadata)!==JSON.stringify(n.entry.unknownMetadata.filter(t=>!isReuse(t)))||!sameNotes(copy.entry.lineNotes,c.notes))
        throw Error("复制后节点校验失败："+n.entry.title);
      parents.set(id,parent);
    }
  }
  return {change,id:ids.get(root.entry.id)!,verify};
}
