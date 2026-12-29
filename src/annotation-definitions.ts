import type {App,MarkdownView,TFile} from "obsidian";
import type {EditorView} from "@codemirror/view";
import {blockIdLines,parseEntries,type Entry} from "./formats";
import {targetParts} from "./kinds";
import type {LinkedEntry,RangeActions} from "./ranges";
import {sameNotes} from "./annotations";
import {definitionNode} from "./vault-index";

function definitions(entries:Entry[],text:string){
  const ids=blockIdLines(text);
  const result=new Map<string,Entry>();
  for(const entry of entries){
    if(ids.get(entry.id)?.length===1 && definitionNode(entry))result.set(entry.id,entry);
  }
  return result;
}

// Definitions may be outside the displayed subtree or in another source file.
export function localDefinitions(rows:readonly {entry:Entry}[],text:()=>string){
  let byId:Map<string,Entry>|undefined;
  return (target:string)=>{
    const link=targetParts(target);
    if(!link || link.file)return;
    byId??=definitions(rows.map(row=>row.entry),text());
    return byId.get(link.id);
  };
}

// Resolve only linked notes, once per preview, without opening an editor.
export function externalDefinitions(app:App|undefined,source:string){
  const pending=new Map<string,Promise<Map<string,Entry>>>();
  async function read(app:App,file:TFile){
    const live=new Set<string>();
    for(const leaf of app.workspace.getLeavesOfType("markdown")){
      const view=leaf.view as MarkdownView;
      if(view.file?.path!==file.path || view.getMode()!=="source")continue;
      const cm=(view.editor as {cm?:EditorView}).cm;
      if(cm?.dom.isConnected)live.add(cm.state.doc.toString());
    }
    if(live.size>1)return new Map<string,Entry>();
    const text=live.values().next().value??await app.vault.cachedRead(file);
    return definitions(parseEntries(text),text);
  }
  return async (target:string)=>{
    const link=targetParts(target);
    if(!app || !link?.file)return;
    const file=app.metadataCache.getFirstLinkpathDest(link.file,source);
    if(file?.extension!=="md")return;
    let result=pending.get(file.path);
    if(!result){
      result=read(app,file);
      pending.set(file.path,result);
    }
    const entry=(await result).get(link.id);
    if(entry)return {entry,sourcePath:file.path};
  };
}

export function withDefinition(child:LinkedEntry,tools:RangeActions,show:(entry:Entry,sourcePath?:string)=>void){
  if(child.kind!=="call" || !child.target)return;
  if(child.definition)return show(child.definition);
  void tools.externalDefinition?.(child.target).then(result=>{
    if(result)show(result.entry,result.sourcePath);
  },()=>{/* Keep the call site when the linked note cannot be read. */});
}

export function sameDefinition(a?:Entry,b?:Entry){
  return a===b || !!a && !!b && a.id===b.id && a.ref.url===b.ref.url && a.title===b.title &&
    a.style.color===b.style.color && a.status===b.status && a.note===b.note && a.detail===b.detail &&
    sameNotes(a.lineNotes,b.lineNotes);
}
