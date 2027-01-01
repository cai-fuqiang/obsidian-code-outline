import {statusLabel} from "./analysis-state";
import {kinds} from "./kinds";
import {intersects,label} from "./ranges";
import {action} from "./reading-ui-parts";
import type {ReadingRows,Row} from "./reading-ui-rows";
import type {Edit,Suggestion} from "./reading-types";
import type {Ref} from "./source";
import {OutlineTree} from "./tree";

// Render the parsed result of the same dry run as the queue. Generated block
// IDs live for a single render, so only source IDs may link back to the queue.
export function renderStructure(box:HTMLElement,model:ReadingRows,row:Row,edit:Edit,ref:Ref,s:Suggestion,scope:readonly string[]=model.p.selected){
  const {patch,issues}=model.structure(row,edit,ref,s,scope);
  const tree=patch?new OutlineTree(patch.after):s.analysis?.tree;
  if(!tree)return;
  const original=s.analysis!.tree,targets=new Set(Object.values(patch?.blocks??{}));
  const active=patch?.blocks[row.ids[0]];
  const main=active&&tree.byId.get(active);
  const roots=new Set(tree.nodes.filter(n=>targets.has(n.entry.id)||intersects(n.entry.ref,ref)).map(n=>{
    while(n.parent)n=n.parent;
    return n.entry.id;
  }));
  const oldTop=box.scrollTop;
  const open=new Set([...box.querySelectorAll<HTMLDetailsElement>("details[open]")].map(d=>d.dataset.id));
  box.empty();
  box.createDiv({cls:"co-plan-heading",text:"结构预览 · "+(scope.some(id=>!row.ids.includes(id))?"本条与已选":"本条及依赖")});
  for(const [id,reason] of issues){
    const r=model.byId.get(id);
    box.createDiv({cls:"co-round-warning",text:"冲突 · #"+r?.item.seq+" "+(r===row?edit.node?.title:r&&model.edit(r).node?.title||"")+" · "+reason});
  }
  let visible=false;
  for(const n of tree.nodes){
    const e=n.entry,id=e.id,old=original.byId.get(id);
    if(!n.parent)visible=roots.has(id);
    if(!visible)continue;
    const changed=old&&(targets.has(id)||old.parent?.entry.id!==n.parent?.entry.id);
    const status=!old?"新增":changed?"修改":"已有";
    const line=box.createEl("details",{cls:"co-plan-row"});
    line.dataset.id=id;line.dataset.state=status;line.open=open.has(id);
    line.style.paddingInlineStart=(n.depth*1.05)+"em";
    const title=line.createEl("summary",{cls:id===active?"co-single-insert":""});
    title.createSpan({text:!old?"＋":changed?"改":"·",attr:{"aria-label":status}});
    title.createSpan({text:e.title});
    title.createSpan({cls:"co-round-meta",text:label(e.ref)});
    if(id===active)title.setAttribute("aria-current","true");
    line.ontoggle=()=>{
      if(line.open&&!line.querySelector("pre"))line.createEl("pre",{text:[
        status+" · "+(e.kind?kinds[e.kind].label:"普通节点")+" · "+statusLabel(e.status),e.ref.path+" "+label(e.ref),
        e.note,e.detail,...[...e.lineNotes].map(([l,t])=>"L"+l+" · "+t)].filter(Boolean).join("\n")});
    };
  }
  box.scrollTop=oldTop;
  if(main){
    const selected=box.querySelector<HTMLElement>('[aria-current=true]');
    if(selected&&selected.offsetTop>box.scrollTop+box.clientHeight)box.scrollTop=selected.offsetTop-box.clientHeight/2;
  }
  if(!active&&issues.size&&scope.some(id=>!row.ids.includes(id))){
    action(box,"查看本条与必要父级",()=>{
      renderStructure(box,model,row,edit,ref,s,[]);
    });
  }
}
