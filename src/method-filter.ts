import type {App} from "obsidian";
import type {Entry} from "./formats";
import {plain} from "./compact-rows";
import {targetParts} from "./kinds";
import type {rowsFor} from "./outline";
import {contains} from "./ranges";
import {wikiLinks} from "./transfer";

// Read the live document for same-note links, including calls outside the
// current outline. Never match an incoming call by method name alone.
export function linkedBlocks(text:string,app?:App,path?:string) {
  const ids=new Set<string>();
  if(text.includes("#^co-"))for(const {link} of wikiLinks(text)){
    const target=targetParts(link);
    if(!target)continue;
    const dest=target.file&&path&&app?.metadataCache?.getFirstLinkpathDest?.(target.file,path);
    if(!dest||dest.path===path)ids.add(target.id);
  }
  return ids;
}

// Lazily inspect only referring notes, once per metadata resolution cycle.
// A toggle or a local edit must not read vault files or rescan the vault.
export function backlinks(app:App|undefined,path?:string) {
  let ids:Set<string>|undefined;
  return ()=>{
    if(ids)return ids;
    ids=new Set<string>();
    const cache=app?.metadataCache;
    if(path&&cache?.resolvedLinks)for(const source in cache.resolvedLinks){
      if(source===path||!cache.resolvedLinks[source][path])continue;
      const note=cache.getCache(source);
      for(const {link} of [...(note?.links??[]),...(note?.embeds??[])]){
        const target=targetParts(link);
        if(target?.file&&cache.getFirstLinkpathDest(target.file,source)?.path===path)ids.add(target.id);
      }
    }
    return ids;
  };
}

export function unannotatedMethods(rows:ReturnType<typeof rowsFor>,keep:(id:string)=>boolean) {
  const classes=new Map<string,Entry>();
  const methods=new Set<string>();
  for(const {entry,parent,hasChildren} of rows){
    if(entry.kind==="class"&&!entry.unsafeMetadata&&/\.rs$/i.test(entry.ref.path))classes.set(entry.id,entry);
    if(!parent||entry.kind!=="function"||hasChildren||entry.note||!plain(entry))continue;
    const owner=classes.get(parent);
    if(owner&&contains(owner.ref,entry.ref)&&!keep(entry.id))methods.add(entry.id);
  }
  return methods;
}
