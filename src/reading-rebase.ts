import type {Edit,NodeInput,TextFields} from "./reading-types";
import type {Anchor,Revision} from "./reading-v2";

const keys=["title","note","detail","status","kind"] as const;
type Values=Pick<NodeInput,typeof keys[number]>;

function anchor(a?:Anchor){
  return a&&[a.url,a.ranges.map(r=>[r.start,r.end])];
}
function reference(t:Revision["parentRef"]){
  if(!t)return "";
  return "id" in t?t.id:JSON.stringify([t.path,t.blockId,t.line,anchor(t.source)]);
}
function location(v:Revision){
  const h=v.localHint;
  return JSON.stringify([anchor(v.source)??[h.file,h.start,h.end],reference(v.parentRef)]);
}
function fields(v:Revision):Values{
  const {title,note,detail,status,kind}=v.content;
  // A long quick capture is shown as Markdown in the review form.
  if(v.form==="quick"&&!detail&&(note.length>160||/[\r\n]/.test(note)))return {title,note:"",detail:note,status,kind};
  return {title,note,detail,status,kind};
}
function mergeFields(edit:Edit|undefined,old:Edit,before:Values,draft:NodeInput,incoming:Values):NodeInput{
  const node={...draft};
  for(const k of keys){
    const value=incoming[k],saved=draft[k];
    const suggestion=old.adopted===false&&k==="title"&&!draft.base&&!old.touched?.includes("title");
    if(suggestion||saved===before[k]||saved===value){
      Object.assign(node,{[k]:value});
    }else if(edit&&(value!==before[k]||old.incoming?.[k]!==undefined)){
      (edit.incoming??={})[k]=value;
    }
  }
  return node;
}
export function supplementFields(base:TextFields,kind:NodeInput["kind"],values:Values){
  const add=(prior:string,extra:string,separator:string)=>!extra||prior===extra||prior.split(separator).includes(extra)?prior:[prior,extra].filter(Boolean).join(separator);
  return {...base,kind,note:add(base.note,values.note," · "),detail:add(base.detail,values.detail,"\n\n")};
}

// Rebase an editable draft, never an approval. A new receipt starts a new
// formal edit against the archived result, not another copy of the old draft.
export function rebase(next:Edit,old:Edit,prior:Revision,current:Revision){
  if(prior.base?.receipt!==current.base?.receipt)return;
  if(reference(prior.targetRef)!==reference(current.targetRef)){
    next.prior=old;
    next.recheck="正式目标已变化，请重新核对归属和内容。";
    return;
  }
  const changed=location(prior)!==location(current)||prior.base?.structure!==current.base?.structure;
  if(changed){
    next.prior=old;
    next.recheck="原稿位置或归属已变化，请核对新范围和父级。";
  }else{
    next.prior=old.prior;
    next.recheck=old.recheck;
    next.url=old.url;
    next.path=old.path??next.path;
    next.target=old.target??next.target;
    next.mode=old.mode??next.mode;
  }
  next.adopted=old.adopted;
  next.touched=old.touched;
  const before=fields(prior),incoming=fields(current);
  let draft=old.node;
  if(!draft&&old.text!==undefined){
    const key=before.note?"note":"detail";
    draft={...before,[key]:old.text};
  }
  if(!draft)return;
  if(!current.targetRef&&draft.base){
    // A supplement is a projection onto the existing node. Its status, title
    // and kind belong to that node, even when the capture is a question.
    if(!changed){
      const {base,kind}=draft;
      const project=(v:Values)=>supplementFields(base,kind,v);
      next.node=mergeFields(next,old,project(before),draft,project(incoming));
      if(old.child)next.child=mergeFields(undefined,old,before,old.child,incoming);
      return;
    }
    // Never apply the previous target's prose to a different parent.
    draft=old.child??before;
  }
  const merged=mergeFields(next,old,before,draft,incoming);
  if(changed){
    const node=next.node??{...incoming};
    for(const k of keys)Object.assign(node,{[k]:merged[k]});
    node.style=merged.style;
    next.node=node;
    if(!next.mode)next.mode=old.mode==="line"?"line":"block";
  }else next.node=merged;
  if(next.mode==="line"){
    if(next.node.title||next.node.detail){
      next.mode="block";
      next.prior=old;
      next.recheck="新版含标题或详情，行批注无法容纳。请核对节点内容和归属。";
    }else next.text=next.node.note;
  }
}
