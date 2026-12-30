import {sameFile} from "./ranges";
import type {Entry} from "./formats";

export function rustSourceRoot(path:string){
  const parts=path.split("/");
  return parts.slice(0,parts.lastIndexOf("src")+1).join("/");
}

// A file-based reading hint, not resolution of Rust types or trait dispatch.
export function modulePath(path:string){
  if(!/\.rs$/i.test(path))return;
  const parts=path.slice(0,-3).split("/");
  const src=parts.lastIndexOf("src");
  if(src<0)return;
  const modules=parts.slice(src+1);
  if(modules.at(-1)==="mod" || (modules.length===1 && /^(main|lib)$/.test(modules[0])))modules.pop();
  modules.unshift(src>0?parts[src-1].replaceAll("-","_"):"crate");
  if(modules.every(s=>/^[a-z_][a-z0-9_]*$/.test(s)))return modules.join("::");
}

export function rustCallName(text:string,path:string,owner?:string){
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
    if(receiver&&owner)return owner+"::"+receiver[1];
    if(receiver || /\bfn\s+$/.test(before)){
      return qualify(receiver?.[1]??name);
    }
    // Keep explicit paths. Other receivers and imports may come from anywhere.
    return name;
  }
}

// Strip only the file prefix for lookup. Keep explicit receivers distinct.
export function localTitle(entry:Entry){
  const prefix=modulePath(entry.ref.path);
  return prefix && entry.title.startsWith(prefix+"::")?entry.title.slice(prefix.length+2):entry.title;
}

export function sameFunctionTitle(call:Entry,fn:Entry){
  return call.title===fn.title || (sameFile(call.ref,fn.ref) && localTitle(call)===localTitle(fn));
}

type SymbolTitle=Pick<Entry,"title"|"kind">;

// Split only conventional Rust names. Prose, dispatch arrows and arbitrary
// analysis blocks must survive literally, including any embedded "::".
function rustName({title,kind}:SymbolTitle,member=false){
  const trait=/^<((?:[a-z_]\w*::)+)([A-Za-z_]\w* as [\w:]+>::\w+(?:\(\))?)$/.exec(title);
  if(trait&&(kind==="function"||kind==="global"||member))
    return {name:"<"+trait[2],module:trait[1].slice(0,-2)};
  const m=/^((?:struct |trait |enum |type )?)((?:[a-z_]\w*::)*)([A-Za-z_]\w*(?:::\w+|(?:\.\w+)+)?(?:\(\))?)$/.exec(title);
  if(!m)return;
  if(!kind||kind==="call"||kind==="function"){
    if(m[1]||!m[3].endsWith("()"))return;
  }else if(kind==="block"){
    if(!member)return;
  }else if(kind!=="class"&&kind!=="struct"&&kind!=="global"&&kind!=="macro")return;
  return {name:m[1]+m[3],module:m[2].slice(0,-2)};
}

function structure(entry:Entry){
  return entry.kind==="struct"||entry.unknownMetadata.some(t=>t.startsWith("<!-- co-decl struct "));
}

export function rustCaption(entry:Entry){
  if(!/\.rs$/i.test(entry.ref.path))return;
  if(entry.unknownMetadata.includes("<!-- co-definition-ref -->"))return rustName({kind:"function",title:entry.title});
  if(structure(entry))return rustName({kind:"struct",title:entry.title});
  return rustName(entry,entry.unknownMetadata.some(t=>t.startsWith("<!-- co-field ")));
}

export function shortRustTitle(entry:Entry,owner?:Entry){
  if(!/\.rs$/i.test(entry.ref.path))return;
  const cls=owner?.kind==="class"&&sameFile(entry.ref,owner.ref);
  const member=cls&&entry.kind==="block"&&/^(?:enum |type |<|(?:\w+::)*[A-Z]\w*::\w+$)/.test(entry.title);
  const parsed=member?rustName(entry,true):rustCaption(entry);
  if(!parsed)return;
  let {name}=parsed;
  if(cls&&entry.kind!=="call"){
    const parent=rustName(owner);
    const type=parent?.name.replace(/^trait /,"");
    if(type&&name.startsWith(type+"::")&&(!parent?.module||!parsed.module||parent.module===parsed.module))
      name=name.slice(type.length+2);
  }
  if(owner&&structure(owner)&&sameFile(owner.ref,entry.ref)){
    const type=rustCaption(owner)?.name.replace(/^struct /,"");
    if(type&&name.startsWith(type+"."))name=name.slice(type.length+1);
  }
  return name===entry.title?undefined:name;
}

// An unqualified title also reserves its visible name. On a collision
// restore both originals, including any titles that fallback would obscure.
export function shortRustTitles(rows:{entry:Entry;parent:string|number;owner?:Entry;displayTitle?:string}[]){
  const result=new Map<Entry,string>();
  const reserved=new Map<string,string|null>();
  const candidates:{entry:Entry;key:string;short:string}[]=[];
  const reserve=(key:string,title:string)=>{
    if(!reserved.has(key))reserved.set(key,title);
    else if(reserved.get(key)!==title)reserved.set(key,null);
  };
  for(const {entry,parent,owner,displayTitle} of rows){
    const title=displayTitle??entry.title;
    const short=title===entry.title?shortRustTitle(entry,owner):undefined;
    reserve(parent+":"+title,title);
    if(!short)continue;
    const key=parent+":"+short;
    reserve(key,title);
    candidates.push({entry,key,short});
  }
  for(const {entry,key,short} of candidates)if(reserved.get(key)!==null)result.set(entry,short);
  return result;
}

// Recognize the exact spellings emitted by earlier versions. Do not turn
// unrelated, explicitly scoped names into aliases by matching their suffix.
export function legacyRustName(old:string,title:string,path:string){
  if(old===title)return true;
  const prefix=modulePath(path);
  // Before root crates were labelled "crate", src/vm.rs suggested vm::f().
  const oldPrefix=prefix?.replace(/^crate::/,"");
  const local=prefix?title.replace(/^(<|struct |trait |enum |type )?([\w:]+)/,(_,tag,body)=>
    (tag||"")+(body.startsWith(prefix+"::")?body.slice(prefix.length+2):body)):title;
  if(old===local||title==="crate::"+old)return true;
  const method=/^(?:<([\w:]+) as [\w:]+>|([\w:]+))::(\w+\(\))$/.exec(title);
  if(method){
    const receiver=(method[1]||method[2]).split("::").at(-1)!;
    const name=method[3];
    return old===name||old===name.slice(0,-2)||old===receiver+"::"+name||
      !!prefix&&(old===prefix+"::"+name||old===oldPrefix+"::"+name)||
      !!method[1]&&old===title.replace("<"+method[1]+" ","<"+receiver+" ");
  }
  const field=/([A-Za-z_]\w*)\.(\w+)$/.exec(title);
  if(field)return old===field[0]||old===field[2];
  const symbol=/^(struct |enum |trait |type )?(?:\w+::)*(\w+)$/.exec(title);
  if(!symbol)return false;
  return old===(symbol[1]||"")+symbol[2]||old===symbol[2]||
    !symbol[1]&&old===title.split("::").slice(-2).join("::");
}
