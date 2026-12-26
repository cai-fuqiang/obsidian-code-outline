import {literalLines} from "./formats";
import {parseReferences} from "./reference-format";
import {OutlineTree} from "./tree";

export function inProse(text:string,pos:number){
  const tree=new OutlineTree(text);
  return !tree.blocked(pos)&&!literalLines(text).has(text.slice(0,pos).split("\n").length-1)&&
    !tree.nodes.some(({entry:e})=>e.from<=pos&&pos<=e.to)&&
    !parseReferences(text).some(r=>r.kind==="inline"?r.from<pos&&pos<r.to:r.from<=pos&&pos<=r.to);
}

// Changes to prose must preserve every outline, including its heading and first item.
export function verifyOutlines(text:string,next:string,from:number,before=new OutlineTree(text)){
  const after=new OutlineTree(next);
  before.verifyProtected(after);
  const shifted=(pos?:number)=>pos===undefined||pos<from?pos:pos+next.length-text.length;
  if(before.markers.length!==after.markers.length||before.markers.some((m,i)=>{
    const nextMarker=after.markers[i];
    return shifted(m.from)!==nextMarker.from||shifted(m.heading?.from)!==nextMarker.heading?.from||
      shifted(m.first)!==nextMarker.first;
  }))throw Error("此处会影响大纲标题或格式标记，请换一个正文位置。");
  if(before.nodes.length!==after.nodes.length||before.nodes.some(({entry:e,parent},i)=>{
    const n=after.nodes[i];
    return parent?.entry.id!==n.parent?.entry.id||text.slice(e.from,e.to)!==next.slice(n.entry.from,n.entry.to);
  }))throw Error("此处会影响大纲，请换一个正文位置。");
}

export function verifyLinkInsert(text:string,pos:number,insert:string){
  if(!inProse(text,pos))throw Error("请在大纲外的普通正文中插入。");
  const next=text.slice(0,pos)+insert+text.slice(pos);
  verifyOutlines(text,next,pos);
  return next;
}
