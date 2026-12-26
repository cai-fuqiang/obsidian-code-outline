import type { App } from "obsidian";
import type { EditorView } from "@codemirror/view";
import { editorInfoField } from "obsidian";
import { parseScanned, scanNote, type Entry } from "./formats";
import { targetParts } from "./kinds";
import {declaration,hasDeclaration} from "./declarations";
import type { Ref } from "./source";

export type IndexedNode = { path:string; entry:Entry; duplicateId?:boolean; version?:string; shared?:{origin:Ref;root:string} };
function indexedEntries(path:string,text:string):IndexedNode[]{
  const note=scanNote(text);
  const entries=parseScanned(note);
  if(!entries.length)return [];
  // The editor keeps only the first entry per ID. Native block links can
  // still collide with a later entry or an ordinary paragraph in this note.
  const counts=new Map<string,number>();
  for(const [i,line] of note.lines.entries()){
    if(note.skip.has(i)||!line.text.includes("^co-"))continue;
    const id=/(?:^|[ \t])\^(co-[a-zA-Z0-9-]+)[ \t]*$/.exec(line.text)?.[1];
    if(id)counts.set(id,(counts.get(id)??0)+1);
  }
  const titles=new Map(note.markers.map(m=>[m.first,m.heading?.title]));
  let prior:Entry|undefined,version:string|undefined;
  return entries.map(entry=>{
    if(!prior||entry.from>prior.to+1||!entry.indent||prior.ref.sha!==entry.ref.sha){
      const alias=titles.get(entry.from)?.split(" · ").slice(1).join(" · ");
      version=alias&&alias!==entry.ref.sha.slice(0,8)?alias:undefined;
    }
    prior=entry;
    const node:IndexedNode={path,entry};
    if(version)node.version=version;
    if((counts.get(entry.id)??0)>1)node.duplicateId=true;
    return node;
  });
}
export type IndexSnapshot = { nodes:IndexedNode[]; failed:string[] };
type CachedNote = { stamp:string; entries:IndexedNode[] };
const norm=(s:string)=>s.toLowerCase();
export function definitionNode(entry:Entry) {return (!entry.kind || entry.kind==="function")&&!hasDeclaration(entry);}
export function identicalRange(a:Ref,b:Ref) {
  return norm(a.repo)===norm(b.repo) && a.sha===b.sha && a.path===b.path && a.start===b.start && a.end===b.end;
}
export function identicalSource(a:Entry,b:Entry) {return identicalRange(a.ref,b.ref);}
export function searchNodes(nodes:IndexedNode[],query:string,definitions=false) {
  const terms=norm(query.trim()).split(/\s+/).filter(Boolean);
  return nodes.filter(({path,entry,version})=>{
    if(definitions && !definitionNode(entry))return false;
    const decl=declaration(entry);
    const corpus=norm([path,version,decl&&"struct "+decl.qualified,entry.fieldGroup,entry.title,entry.note,entry.detail,entry.ref.repo,entry.ref.path,entry.ref.sha,entry.ref.url,entry.id,entry.kind||"",...entry.lineNotes.values()].join("\n"));
    return terms.every(term=>corpus.includes(term));
  });
}
export function incomingNodes(nodes:IndexedNode[],path:string,id:string,resolve:(link:string,source:string)=>string|undefined) {
  return nodes.filter(node=>{
    const parts=node.entry.kind==="call" && node.entry.target && targetParts(node.entry.target);
    return !!parts && parts.id===id && (parts.file?resolve(parts.file,node.path):node.path)===path;
  });
}

/** Disposable in-memory cache; only Markdown is authoritative. No source downloads. */
export class VaultIndex {
  private cache=new Map<string,CachedNote>();
  private generation=0;
  private tail:Promise<unknown>=Promise.resolve();
  constructor(private app:App){}
  invalidate(path:string) {this.cache.delete(path);this.generation++;}
  clear(){this.cache.clear();this.generation++;}
  refresh(current?:EditorView):Promise<IndexSnapshot> {
    const task=this.tail.then(()=>this.read(current));
    this.tail=task.catch(()=>{});
    return task;
  }
  private async read(current?:EditorView):Promise<IndexSnapshot> {
    const result:IndexSnapshot={nodes:[],failed:[]};
    const live=new Map<string,string>();
    const capture=(cm?:EditorView)=>{
      const path=cm?.state.field(editorInfoField,false)?.file?.path;
      if(path && cm?.dom.isConnected)live.set(path,cm.state.doc.toString());
    };
    for(const leaf of this.app.workspace.getLeavesOfType?.("markdown")||[]) {
      capture((leaf.view as unknown as {editor?:{cm?:EditorView}}).editor?.cm);
    }
    capture(current);
    const files=this.app.vault?.getMarkdownFiles()||[];
    const present=new Set(files.map(f=>f.path));
    for(const path of this.cache.keys())if(!present.has(path))this.cache.delete(path);
    for(const file of files) {
      const path=file.path;
      const append=(entries:IndexedNode[])=>{for(const node of entries)result.nodes.push(node);};
      if(live.has(path)){append(indexedEntries(path,live.get(path)!));live.delete(path);continue;}
      const stamp=`${file.stat.mtime}:${file.stat.size}`;
      const cached=this.cache.get(path);
      if(cached?.stamp===stamp){append(cached.entries);continue;}
      const generation=this.generation;
      try {
        const entries=indexedEntries(path,await this.app.vault.cachedRead(file));
        if(generation===this.generation){this.cache.set(path,{stamp,entries});}
        append(entries);
      } catch {result.failed.push(path);this.cache.delete(path);}
    }
    for(const [path,text] of live)for(const node of indexedEntries(path,text))result.nodes.push(node);
    return result;
  }
  incoming(snapshot:IndexSnapshot,path:string,id:string) {
    return incomingNodes(snapshot.nodes,path,id,(link,from)=>this.app.metadataCache?.getFirstLinkpathDest(link,from)?.path);
  }
  /** Use an unambiguous full native link path, verifying it with the host. */
  target(node:IndexedNode,from:string):string|undefined {
    if(node.path===from)return "#^"+node.entry.id;
    const file=this.app.vault?.getFileByPath(node.path);
    if(!file)return;
    const full=node.path.replace(/\.md$/i,"");
    for(const candidate of [full,node.path]) {
      if(!targetParts(candidate+"#^"+node.entry.id))continue;
      if(this.app.metadataCache?.getFirstLinkpathDest(candidate,from)?.path===node.path)return candidate+"#^"+node.entry.id;
    }
  }
}

/** Match ranges only within the exact revision. Other revisions are reading candidates. */
export function sourceMatches(nodes:IndexedNode[],ref:Ref,mode:string,symbol?:string) {
  const samePath=nodes.filter(n=>n.entry.ref.repo.toLowerCase()===ref.repo.toLowerCase()&&n.entry.ref.path===ref.path);
  const matches=samePath.filter(({entry:e})=>e.ref.sha===ref.sha&&(mode==="file"||
    (e.ref.start<=ref.start&&e.ref.end>=ref.end&&(mode!=="function"||e.kind==="function"))));
  const rank=(e:Entry)=>e.lineNotes.has(ref.start)?0:e.kind==="function"||declaration(e)?.field===""?2:1;
  if(mode!=="file")matches.sort(({entry:a},{entry:b})=>rank(a)-rank(b)||(a.ref.end-a.ref.start)-(b.ref.end-b.ref.start));
  const name=matches.find(n=>n.entry.kind==="function")?.entry.title||symbol;
  const historical=samePath.filter(({entry:e})=>e.ref.sha!==ref.sha&&e.kind==="function"&&(mode==="file"||name===e.title));
  return {matches,historical};
}
