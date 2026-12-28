import { readState, writeState } from "./local-state";
import { App, editorInfoField } from "obsidian";
import type { EditorView } from "@codemirror/view";
import type { PreviewPosition } from "./preview";
import type { Entry } from "./outline";

export type Bookmark = {active:string; line:number; offset:number; top:number; left:number};
export type PanelKey = {id:string; url:string};
type Session = Bookmark & {grouped?:boolean;closedGroups?:string[];listTop?:number;panel?:PanelKey; id:string; url:string; width:number; collapsed:string[]; details:string[]; sourceHidden?:boolean; refs?:Record<string,string>; position?:PreviewPosition};
const ids=(value:unknown):string[]=>Array.isArray(value) ? value.filter(s=>typeof s==="string") : [];
const pixel=(v:number)=>Number.isFinite(v)?v:0;

// Store coordinates only. A vault rename or note move invalidates the old key.
export function noteScope(app:App|undefined,path?:string) {
  if (!app || !path) return "";
  const adapter=app.vault?.adapter as {getBasePath?:()=>string}|undefined;
  const vault=adapter?.getBasePath?.() ?? app.vault?.getName?.();
  return JSON.stringify([vault,path]);
}

const lastKey=(app:App)=>"reader-vault:"+noteScope(app,"last");
export function lastReading(app:App):{path:string;id:string;url:string}|undefined {
  try{
    const saved=JSON.parse(readState(window.localStorage,lastKey(app))||"null") as Record<string,unknown>|null;
    if(typeof saved?.path==="string"&&saved.path.endsWith(".md")&&
       typeof saved.id==="string"&&/^co-[a-zA-Z0-9-]+$/.test(saved.id)&&typeof saved.url==="string")return {path:saved.path,id:saved.id,url:saved.url};
  }catch{/* No usable local history. */}
}

export function readingState(app:App,view:EditorView) {
  const path=view.state.field(editorInfoField,false)?.file?.path;
  const key="reader:"+noteScope(app,path)+":";
  const storage=()=>path ? view.dom.ownerDocument.defaultView?.localStorage : undefined;
  return {
    last() {
      try { return readState(storage(),key+"last"); } catch {return null;}
    },
    load(entry:Entry,entries:()=>Entry[]):Session|undefined {
      try {
        const s=JSON.parse(readState(storage(),key+entry.id)||"null") as Session|null;
        if (s?.id!==entry.id || s.url!==entry.ref.url) return;
        const p=s.position;
        const urls=s.refs && new Map(entries().map(e=>[e.id,e.ref.url]));
        const matching=(id:string)=>!urls || (urls.has(id) && urls.get(id)===s.refs?.[id]);
        return {...s,grouped:s.grouped===true,closedGroups:ids(s.closedGroups),listTop:pixel(s.listTop??0),width:pixel(s.width)||26,collapsed:ids(s.collapsed).filter(matching),details:ids(s.details).filter(matching),
          top:pixel(s.top),left:pixel(s.left),line:pixel(s.line),offset:pixel(s.offset),
          position:p && {top:pixel(p.top),left:pixel(p.left),folded:ids(p.folded).filter(matching),
            before:Math.max(0,Math.floor(pixel(p.before))),after:Math.max(0,Math.floor(pixel(p.after))),
            contextOpen:p.contextOpen===true}};
      } catch {return;}
    },
    save(s:Session,entries:Entry[]) {
      try {
        const hidden=new Set([...s.collapsed,...s.details,...(s.position?.folded || [])]);
        const refs=Object.fromEntries(entries.filter(e=>hidden.has(e.id)).map(e=>[e.id,e.ref.url]));
        writeState(storage(),key+s.id,JSON.stringify({...s,refs}));
        writeState(storage(),key+"last",s.id);
        if(path)writeState(storage(),lastKey(app),JSON.stringify({path,id:s.id,url:s.url}));
      } catch { /* Storage disabled or full. Reading still works. */ }
    },
  };
}

export function bookmark(code:HTMLElement,active:string):Bookmark {
  const top=code.getBoundingClientRect().top;
  const rows=code.querySelectorAll<HTMLElement>(".co-preview-row:not([hidden])");
  // Visible rows are ordered. Avoid a synchronous layout read for every source line.
  let lo=0,hi=rows.length;
  while(lo<hi) {
    const mid=(lo+hi)>>>1;
    if(rows[mid].getBoundingClientRect().bottom<=top) lo=mid+1;
    else hi=mid;
  }
  const row=rows[lo];
  return {active,line:Number(row?.dataset.line)||0,offset:row?row.getBoundingClientRect().top-top:0,
    top:code.scrollTop,left:code.scrollLeft};
}
export function restorePosition(code:HTMLElement,mark:Bookmark) {
  code.scrollTop=mark.top;
  code.scrollLeft=mark.left;
  const row=code.querySelector<HTMLElement>('.co-preview-row[data-line="'+mark.line+'"]');
  if (row && !row.hidden && row.offsetHeight)
    code.scrollTop+=row.getBoundingClientRect().top-code.getBoundingClientRect().top-mark.offset;
}
