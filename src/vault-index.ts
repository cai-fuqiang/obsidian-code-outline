import {relationIndex} from "./relations";
import {ReferenceCatalog} from "./reference-catalog";
import {scanLinks,type LinkRecord} from "./vault-links";
import type { App } from "obsidian";
import type { EditorView } from "@codemirror/view";
import { editorInfoField } from "obsidian";
import { blockIdLines,parseScanned, scanNote, type Entry } from "./formats";
import { targetParts } from "./kinds";
import {declaration,hasDeclaration} from "./declarations";
import type { Ref } from "./source";

export type IndexedNode = { path:string; entry:Entry; linkError?:string; duplicateId?:boolean; duplicateLines?:number[]; version?:string; shared?:{origin:Ref;root:string} };
export function indexedEntries(path:string,text:string):IndexedNode[]{
  const note=scanNote(text);
  const entries=parseScanned(note);
  if(!entries.length)return [];
  const ids=blockIdLines(text);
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
    const rows=ids.get(entry.id);
    if(rows&&rows.length>1){node.duplicateId=true;node.duplicateLines=rows;}
    return node;
  });
}
export type IndexSnapshot = { requestedText?:string; nodes:IndexedNode[]; failed:string[]; conflicts?:string[]; links?:LinkRecord[] };
type CachedNote = { stamp:string; entries:IndexedNode[]; links:ReturnType<typeof scanLinks> };
const norm=(s:string)=>s.toLowerCase();
export function definitionNode(entry:Entry) {return (!entry.kind || entry.kind==="function")&&!hasDeclaration(entry);}
export function identicalRange(a:Ref,b:Ref) {
  return norm(a.repo)===norm(b.repo) && a.sha===b.sha && a.path===b.path && a.start===b.start && a.end===b.end;
}
export function identicalSource(a:Entry,b:Entry) {return identicalRange(a.ref,b.ref);}
export function searchFields({path,entry,version}:IndexedNode){
  const decl=declaration(entry);
  return [path,version,decl&&"struct "+decl.qualified,entry.fieldGroup,entry.fieldType,entry.title,entry.note,entry.detail,entry.ref.repo,entry.ref.path,entry.ref.sha,entry.ref.url,entry.id,entry.kind||"",...entry.lineNotes.values()];
}
export function searchNodes(nodes:IndexedNode[],query:string,definitions=false) {
  const terms=norm(query.trim()).split(/\s+/).filter(Boolean);
  return nodes.filter(node=>{
    if(definitions && !definitionNode(node.entry))return false;
    const corpus=norm(searchFields(node).join("\n"));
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
  refresh(current?:EditorView,requestedPath?:string):Promise<IndexSnapshot> {
    const task=this.tail.then(()=>this.read(current,requestedPath));
    this.tail=task.catch(()=>{});
    return task;
  }
  private async read(current?:EditorView,requestedPath?:string):Promise<IndexSnapshot> {
    const links:LinkRecord[]=[];
    const result:IndexSnapshot={nodes:[],failed:[],links};
    const scan=(path:string,text:string,stamp=""):CachedNote=>{
      if(path===requestedPath)result.requestedText=text;
      const entries=indexedEntries(path,text);
      return {stamp,entries,links:scanLinks(text,path,entries.map(n=>n.entry))};
    };
    const append=(note:CachedNote)=>{
      // Resolution and call diagnostics belong to this snapshot, not to the cache.
      for(const n of note.entries)result.nodes.push(n.entry.kind==="call"?{...n}:n);
      for(const l of note.links)links.push({...l,path:l.file?
        this.app.metadataCache?.getFirstLinkpathDest(l.file,l.source)?.path:l.source});
    };
    const live=new Map<string,string>();
    const conflicts=new Set<string>();
    const capture=(cm?:EditorView)=>{
      const path=cm?.state.field(editorInfoField,false)?.file?.path;
      if(!path||!cm?.dom.isConnected||conflicts.has(path))return;
      const text=cm.state.doc.toString();
      if(live.has(path)&&live.get(path)!==text){
        conflicts.add(path);(result.conflicts??=[]).push(path);live.delete(path);result.failed.push(path);
      }else live.set(path,text);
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
      if(conflicts.has(path))continue;
      if(live.has(path)){append(scan(path,live.get(path)!));live.delete(path);continue;}
      const stamp=`${file.stat.mtime}:${file.stat.size}`;
      const cached=this.cache.get(path);
      if(path!==requestedPath&&cached?.stamp===stamp){append(cached);continue;}
      const generation=this.generation;
      try {
        const entries=scan(path,await this.app.vault.cachedRead(file),stamp);
        if(generation===this.generation){this.cache.set(path,entries);}
        append(entries);
      } catch {result.failed.push(path);this.cache.delete(path);}
    }
    for(const [path,text] of live)append(scan(path,text));
    const byKey=new Map(result.nodes.map(n=>[n.path+"#^"+n.entry.id,n]));
    const failed=new Set(result.failed);
    for(const l of links){
      const target=l.path?byKey.get(l.path+"#^"+l.id):undefined;
      if(l.path&&failed.has(l.path))l.error="读取失败";
      else if(!target)l.error="目标缺失";
      else if(target.duplicateId)l.error="块 ID 重复";
      else if(l.kind==="调用点"&&!definitionNode(target.entry))l.error="目标不是函数定义";
      else l.node=target;
      if(l.kind==="调用点"&&l.error&&l.owner){
        const call=byKey.get(l.source+"#^"+l.owner);
        if(call)call.linkError=l.error;
      }
    }
    if(result.nodes.some(n=>n.entry.kind==="call"&&n.entry.detail.includes("<!-- co-relation "))){
      const catalog=new ReferenceCatalog(this.app,result.nodes,result.failed,result.conflicts);
      for(const {source,record,error} of relationIndex(result.nodes,catalog)){
        if(!error&&record.kind==="条件实现"){
          // Keep resolution on this snapshot. Cached entries must not retain a count after a target moves.
          source.entry={...source.entry,implementations:(source.entry.implementations??0)+1};
        }
      }
    }
    return result;
  }
  incoming(snapshot:IndexSnapshot,path:string,id:string) {
    return incomingNodes(snapshot.nodes,path,id,(link,from)=>this.app.metadataCache?.getFirstLinkpathDest(link,from)?.path);
  }
  /** Use an unambiguous full native link path, verifying it with the host. */
  target(node:IndexedNode,from:string):string|undefined {
    if(node.duplicateId)return;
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
  const structures=new Set(matches.filter(({entry})=>declaration(entry)?.field==="").map(n=>n.entry.ref.url));
  const rank=(e:Entry)=>{
    if(e.lineNotes.has(ref.start))return 0;
    const decl=declaration(e);
    if(decl?.field&&e.ref.start!==e.ref.end&&structures.has(e.ref.url))return 3;
    return e.kind==="function"||decl?.field===""?2:1;
  };
  if(mode!=="file")matches.sort(({entry:a},{entry:b})=>rank(a)-rank(b)||(a.ref.end-a.ref.start)-(b.ref.end-b.ref.start));
  const name=matches.find(n=>n.entry.kind==="function")?.entry.title||symbol;
  const historical=samePath.filter(({entry:e})=>e.ref.sha!==ref.sha&&e.kind==="function"&&(mode==="file"||name===e.title));
  return {matches,historical};
}
