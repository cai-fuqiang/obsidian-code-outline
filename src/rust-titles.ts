import {sameFile} from "./ranges";
import type {Entry} from "./formats";

// A file-based reading hint, not resolution of Rust types or trait dispatch.
function modulePath(path:string){
  if(!/\.rs$/i.test(path))return;
  const parts=path.slice(0,-3).split("/");
  const src=parts.lastIndexOf("src");
  if(src<0)return;
  const modules=parts.slice(src+1);
  if(modules.at(-1)==="mod" || (modules.length===1 && /^(main|lib)$/.test(modules[0])))modules.pop();
  if(src>0)modules.unshift(parts[src-1].replaceAll("-","_"));
  if(modules.every(s=>/^[a-z_][a-z0-9_]*$/.test(s)))return modules.join("::");
}

export function rustCallName(text:string,path:string){
  const declaration=/^\s*(?:(?:pub(?:\s*\([^)]*\))?|async|unsafe|const|extern)\s+)*fn\s+([A-Za-z_]\w*)\s*[<(]/.exec(text);
  const qualify=(name:string)=>{
    const prefix=modulePath(path);
    return prefix?prefix+"::"+name:name;
  };
  if(declaration)return qualify(declaration[1]);
  const calls=/\b(?:self\s*\.\s*)?[A-Za-z_]\w*(?:\s*::\s*[A-Za-z_]\w*)*(?=\s*(?:::\s*<[^;{}()]+>)?\s*\()/g;
  for(const match of text.matchAll(calls)){
    const name=match[0].replace(/\s+/g,"");
    if(/^(?:if|for|while|return|match|pub|fn|let)$/.test(name))continue;
    const before=text.slice(0,match.index);
    const receiver=/^(?:self\.|Self::)([A-Za-z_]\w*)$/.exec(name);
    if(receiver || /\bfn\s+$/.test(before)){
      return qualify(receiver?.[1]??name);
    }
    // Keep explicit paths. Other receivers and imports may come from anywhere.
    return name;
  }
}

// Only strip a file-derived prefix for local lookup. A different module
// may have a function with the same name in this file.
export function localTitle(entry:Entry){
  const short=shortRustTitle(entry);
  if(!short)return entry.title;
  const prefix=modulePath(entry.ref.path);
  return prefix && entry.title===prefix+"::"+short?short:entry.title;
}

export function sameFunctionTitle(call:Entry,fn:Entry){
  return call.title===fn.title || (sameFile(call.ref,fn.ref) && localTitle(call)===localTitle(fn));
}

// Keep type names (Vm::run), dispatch arrows and descriptive titles intact.
export function shortRustTitle(entry:Entry){
  if((entry.kind==="call"||entry.kind==="function")&&/\.rs$/i.test(entry.ref.path))
    return /^(?:[a-z_][a-z0-9_]*::)+([A-Za-z_]\w*\(\))$/.exec(entry.title)?.[1];
}

// Compare only siblings. An unqualified title also reserves its visible name.
export function shortRustTitles(rows:{entry:Entry;parent:string|number;displayTitle?:string}[]){
  const titles=new Map<string,string|null>();
  const candidates:{entry:Entry;key:string;short:string}[]=[];
  for(const {entry,parent,displayTitle} of rows){
    const title=displayTitle??entry.title;
    const short=title===entry.title?shortRustTitle(entry):undefined;
    const key=parent+":"+(short??title);
    if(!titles.has(key))titles.set(key,title);
    else if(titles.get(key)!==title)titles.set(key,null);
    if(short)candidates.push({entry,key,short});
  }
  const result=new Map<Entry,string>();
  for(const {entry,key,short} of candidates){
    if(titles.get(key)!==null)result.set(entry,short);
  }
  return result;
}
