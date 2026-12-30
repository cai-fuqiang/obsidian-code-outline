import {App,Notice,editorLivePreviewField} from "obsidian";
import {EditorView} from "@codemirror/view";
import {editorForFile,filePath} from "./definitions";
import {parseReferences} from "./reference-format";
import type {LinkRecord} from "./vault-links";

// Re-resolve the occurrence in the live document. Offsets and ordinals change on edit.
export async function openLocation(app:App,l:LinkRecord){
  const file=app.vault.getFileByPath(l.source);
  if(!file)throw Error("笔记已移动，请重新检查。");
  if(!l.step)return app.workspace.getLeaf("tab").openFile(file,{active:true,eState:{line:l.line-1}});
  const {flow,id}=l.step;
  if(flow.conflict)throw Error(flow.conflict);
  const view=await editorForFile(app,file);
  const leaf=app.workspace.getLeavesOfType("markdown").find(x=>
    (x.view as {editor?:{cm?:EditorView}}).editor?.cm===view);
  if(leaf)await app.workspace.revealLeaf?.(leaf);
  const doc=view.state.doc;
  const block=parseReferences(doc.toString()).find(b=>b.id===flow.id);
  if(block?.conflict)throw Error(block.conflict);
  const link=block?.links.find(x=>x.id===id);
  if(!block||!link||link.link!==l.link||filePath(view)!==l.source)throw Error("流程步骤已变化，请重新检查。");
  const select=(anchor:number)=>view.dispatch({selection:{anchor},effects:EditorView.scrollIntoView(anchor,{y:"center"})});
  view.focus();
  if(!view.state.field(editorLivePreviewField,false))return select(link.from);
  select(block.from);
  // A virtualized widget may be mounted asynchronously after the first scroll.
  for(let attempt=0;attempt<30;attempt++){
    await new Promise(resolve=>window.setTimeout(resolve,40));
    if(!view.dom.isConnected||view.state.doc!==doc||view.state.selection.main.head!==block.from)return;
    const row=view.dom.querySelector<HTMLElement>('.co-reference[data-flow-id="'+flow.id+'"] .co-ref-step[data-step-id="'+id+'"]');
    if(!row)continue;
    const group=row.closest("details");
    if(group)group.open=true;
    row.scrollIntoView?.({block:"center"});
    for(const prior of view.dom.querySelectorAll(".co-step-selected"))prior.classList.remove("co-step-selected");
    row.classList.add("co-step-selected");
    const token=row.dataset.highlight=String(performance.now());
    window.setTimeout(()=>{
      if(row.dataset.highlight===token)row.classList.remove("co-step-selected");
    },3000);
    return;
  }
  select(link.from);
}

export function linkLocation(app:App,root:HTMLElement,l:LinkRecord){
  const label=l.step?l.step.flow.title+" · 第 "+l.step.ordinal+" 步":l.kind==="链接"?"正文链接":l.kind;
  const b=root.createEl("button",{type:"button",cls:"co-link-location",
    text:l.source+" · L"+l.line+" · "+label+" · "+(l.node?.entry.title||l.link)});
  b.disabled=!!l.step?.flow.conflict;
  b.onclick=()=>void openLocation(app,l).catch(e=>new Notice(String(e)));
  return b;
}
