import type {App,MarkdownView,TFile} from "obsidian";
import type {EditorView} from "@codemirror/view";
import {blockIdLines,parseEntries,type Entry} from "./formats";
import {targetParts} from "./kinds";
import {label} from "./ranges";
import {definitionNode} from "./vault-index";

function titles(entries:Entry[],text:string){
  const ids=blockIdLines(text);
  const result=new Map<string,string>();
  for(const entry of entries){
    const title=entry.title.trim();
    // Quick entry uses the range itself as a placeholder for an empty title.
    if(title && title!==label(entry.ref) && ids.get(entry.id)?.length===1 && definitionNode(entry))
      result.set(entry.id,title);
  }
  return result;
}

// Definitions may be outside the displayed subtree or in another source file.
export function localTitles(rows:readonly {entry:Entry}[],text:()=>string){
  let byId:Map<string,string>|undefined;
  return (target:string)=>{
    const link=targetParts(target);
    if(!link || link.file)return;
    byId??=titles(rows.map(row=>row.entry),text());
    return byId.get(link.id);
  };
}

// Resolve only linked notes, once per preview, without opening an editor.
export function externalTitles(app:App|undefined,source:string){
  const pending=new Map<string,Promise<Map<string,string>>>();
  async function read(app:App,file:TFile){
    const live=new Set<string>();
    for(const leaf of app.workspace.getLeavesOfType("markdown")){
      const view=leaf.view as MarkdownView;
      if(view.file?.path!==file.path || view.getMode()!=="source")continue;
      const cm=(view.editor as {cm?:EditorView}).cm;
      if(cm?.dom.isConnected)live.add(cm.state.doc.toString());
    }
    if(live.size>1)return new Map<string,string>();
    const text=live.values().next().value??await app.vault.cachedRead(file);
    return titles(parseEntries(text),text);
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
    return (await result).get(link.id);
  };
}
