import {parser as rustParser} from "@lezer/rust";
import {parser as cParser} from "@lezer/cpp";
import type {SyntaxNode,Tree} from "@lezer/common";
import {requestUrl} from "obsidian";
import {gitDefinitionFiles} from "./local-git";
import {fileRange} from "./ranges";
import {parseRef,type Ref,type SourceStore} from "./source";
import {ambiguousRustRange,rustClasses,rustFunctionNodes,type MethodEvidence} from "./rust-class";
import {modulePath,rustSourceRoot} from "./rust-titles";
import {identicalRange,type IndexedNode} from "./vault-index";
import {sameRevision} from "./field-access";

export type SourceDefinition={ref:Ref; owner:string; declaration:boolean; preview:string;
  qualified?:string; method?:MethodEvidence; needsChoice?:boolean};

export const methodHelp="无法唯一确定 Rust 方法。请选择明确的已有定义，或从 Class 补录对应方法。";

export function matchesDefinition(hit:SourceDefinition,node:IndexedNode){
  const e=node.entry;
  if(node.duplicateId||e.unsafeMetadata||!identicalRange(e.ref,hit.ref))return false;
  if(!/\.rs$/i.test(hit.ref.path))return true;
  if(hit.declaration||!hit.qualified||e.kind!=="function")return false;
  return hit.method?e.rustMethod===hit.method.qualified:!hit.needsChoice&&!e.rustMethod;
}

// A URL carries no syntax position. Even one saved peer requires a choice.
export function uniqueRustDefinition(ref:Ref,hits:SourceDefinition[],saved:IndexedNode[]){
  const possible=hits.filter(h=>h.ref.start<=ref.start&&h.ref.end>=ref.end);
  const hit=possible[0];
  return !ambiguousRustRange(possible.length,saved.map(n=>n.entry),true)&&
    !!hit?.qualified&&!hit.needsChoice&&identicalRange(hit.ref,ref)&&saved.every(n=>matchesDefinition(hit,n));
}
export function coversCall(ref:Ref,call:Ref){
  return sameRevision(ref,call)&&ref.path===call.path&&ref.start<=call.start&&ref.end>=call.end;
}

function header(text:string,node:SyntaxNode){
  return text.slice(node.from,node.getChild("DeclarationList")?.from??node.to).trim().replace(/\s+/g," ");
}

// Only named function items/declarators qualify. Calls, comments, function pointers
// and Rust macro token trees must never become definition candidates.
export function sourceDefinitions(ref:Ref,lines:string[],name?:string,parsed?:Tree):SourceDefinition[]{
  const text=lines.join("\n"),rust=/\.rs$/i.test(ref.path);
  if(name&&!text.includes(name))return [];
  const tree=parsed??(rust?rustParser:cParser).parse(text),results:SourceDefinition[]=[];
  const functions=rust?rustFunctionNodes(lines,ref,tree.topNode):undefined;
  const counts=new Map<string,number>();
  const errors=new Set<number>();
  const starts=[0];
  for(let i=0;i<lines.length-1;i++)starts.push(starts[i]+lines[i].length+1);
  const line=(offset:number)=>{
    let lo=0,hi=starts.length;
    while(lo<hi){
      const mid=(lo+hi)>>>1;
      if(starts[mid]<=offset)lo=mid+1;else hi=mid;
    }
    return lo;
  };
  tree.iterate({enter(cursor){
    if(rust&&cursor.type.isError)errors.add(line(cursor.from));
    if(rust?cursor.name!=="FunctionItem":cursor.name!=="FunctionDefinition"&&cursor.name!=="Declaration")return;
    const node=cursor.node;
    let id:SyntaxNode|null, owner="";
    if(rust){
      id=node.getChild("BoundIdentifier");
      const item=node.parent?.name==="AttributeItem"?node.parent:node;
      const container=item.parent?.parent;
      if(container && ["TraitItem","ImplItem"].includes(container.name))owner=header(text,container);
    }else{
      if(node.parent?.name!=="Program")return;
      let item=node;
      while(item.getChild("PointerDeclarator"))item=item.getChild("PointerDeclarator")!;
      id=item.getChild("FunctionDeclarator")?.getChild("Identifier")??null;
    }
    const start=line(node.from),end=line(node.to-1);
    const range=fileRange(ref,start,end);
    if(rust)counts.set(range.url,(counts.get(range.url)??0)+1);
    if(!id||name&&text.slice(id.from,id.to).replace(/^r#/,"")!==name)return;
    const body=node.getChild(rust?"Block":"CompoundStatement");
    if(body?text[body.to-1]!=="}":text[node.to-1]!==";")return;
    const symbol=functions?.get(node.from);
    results.push({ref:range,owner,declaration:!body,qualified:symbol?.title,method:symbol?.method,
      preview:lines.slice(start-1,Math.min(end,start+8)).join("\n").slice(0,1400)});
  }});
  if(rust)for(const hit of results){
    const count=counts.get(hit.ref.url)!;
    const damaged=errors.has(hit.ref.start)||errors.has(hit.ref.end);
    hit.needsChoice=damaged||count!==1||!hit.qualified;
    if(damaged||hit.method?.peers.size!==count)hit.method=undefined;
  }
  return results;
}

// A receiver is a ranking hint only. It cannot resolve runtime dispatch.
export function receiverHint(lines:string[],call:Ref,name:string,parsed?:Tree){
  if(!/\.rs$/i.test(call.path)||!/^\w+$/.test(name))return;
  const expr=lines.slice(call.start-1,call.end).join(" ");
  const field=new RegExp("\\bself\\s*\\.\\s*(\\w+)\\s*\\.\\s*"+name+"\\s*\\(").exec(expr)?.[1];
  if(!field)return;
  const text=lines.join("\n"),types=new Set<string>();
  (parsed??rustParser.parse(text)).iterate({enter(cursor){
    if(cursor.name!=="FieldDeclaration")return;
    const node=cursor.node,id=node.getChild("FieldIdentifier");
    if(!id||text.slice(id.from,id.to)!==field)return;
    const type=text.slice(id.to,node.to);
    const match=/\bdyn\s+([\w:]+)/.exec(type)??/:\s*(?:&\s*)?([\w:]+)/.exec(type);
    if(match)types.add(match[1].split("::").pop()!);
  }});
  if(types.size!==1)return;
  const type=[...types][0];
  const crate=new RegExp("^\\s*use\\s+(\\w+)::"+type+"\\s*;","m").exec(text)?.[1];
  return {type,crate:crate||field};
}

export function sourceFile(call:Ref,path:string){
  if(path.includes("\\")||Array.from(path).some(c=>c.charCodeAt(0)<32))return;
  const base=call.url.split("/blob/")[0]+"/blob/"+call.sha+"/";
  return parseRef(base+path.split("/").map(encodeURIComponent).join("/")+"#L1")??undefined;
}

async function githubTree(call:Ref){
  const response=await requestUrl({url:"https://api.github.com/repos/"+call.repo+"/git/trees/"+call.sha+"?recursive=1",throw:false});
  if(response.status!==200)throw Error("GitHub 目录请求失败（HTTP "+response.status+"）");
  const data=JSON.parse(response.text) as {tree:{type:string;path:string;size:number}[];truncated:boolean};
  const paths=data.tree.filter(row=>row.type==="blob"&&typeof row.path==="string"&&row.size<=1024*1024).map(row=>row.path);
  return {paths,warning:data.truncated?"GitHub 返回的文件列表不完整。":""};
}

async function searchFiles(store:SourceStore,ref:Ref,name:string,kind:"function"|"type"){
  const {value,source,warning}=await store.fromSource<{paths:string[];warning:string;knownOnly?:boolean}>(ref,
    async map=>({paths:await gitDefinitionFiles(ref,map,name,kind),warning:""}),
    async ()=>{
      try{return await githubTree(ref);}
      catch(error){
        if(kind==="type")throw error;
        return {paths:[],knownOnly:true,warning:(error instanceof Error?error.message:"无法读取 GitHub 目录")+"，仅检查已知路径。"};
      }
    });
  return {...value,source,warning:warning+value.warning};
}

export async function definitionPlan(store:SourceStore,call:Ref,name:string,known:string[],filter=""){
  if(!/^[A-Za-z_]\w*$/.test(name))throw Error("请输入函数名，例如 save_vm。");
  const rust=/\.rs$/i.test(call.path);
  let fileWarning="";
  const lines=await store.get(call,true,info=>{fileWarning=info.warning;}).catch(()=>[]);
  const parsed=rust&&lines.length?rustParser.parse(lines.join("\n")):undefined;
  const hint=receiverHint(lines,call,name,parsed);
  const dir=call.path.slice(0,call.path.lastIndexOf("/")+1);
  const includes=new Set(lines.flatMap(s=>s.match(/^\s*#\s*include\s*[<"]([^>"]+)/)?.[1]??[]));
  const related=new Set<string>();
  if(!rust)for(const file of includes){
    for(const base of [dir,"include/",""]){
      related.add(base+file);
      related.add(base+file.replace(/\.h$/,".c"));
    }
  }
  const {paths,source,warning,knownOnly}=await searchFiles(store,call,name,"function");
  if(knownOnly){
    // The public tree API and Raw have independent availability. On a
    // workspace-style Rust import, try the sibling crate's declared modules.
    paths.push(...related);
    const prefix=call.path.match(/^((?:.*\/)?crates\/).+\/src\//)?.[1];
    if(prefix && hint?.crate && !["self","crate","super"].includes(hint.crate)){
      const dir=prefix+hint.crate+"/src/",lib=sourceFile(call,dir+"lib.rs");
      if(lib){
        paths.push(lib.path);
        const root=await store.get(lib).catch(()=>[]);
        for(const match of root.join("\n").matchAll(/^\s*pub\s+mod\s+(\w+)\s*;/gm)){
          paths.push(dir+match[1]+"/mod.rs",dir+match[1]+".rs");
        }
      }
    }
  }
  const knownSet=new Set(known);
  const score=(path:string)=>{
    if(knownSet.has(path))return 0;
    if(hint && path.split("/").includes(hint.crate))return /\/(mod|lib)\.rs$/.test(path)?1:2;
    if(related.has(path))return 2;
    if(path.startsWith(dir)&&!path.slice(dir.length).includes("/"))return 3;
    if(path.includes(name.split("_")[0]))return 5;
    return 6;
  };
  const files=[...new Set([...known,...paths])].filter(path=>path!==call.path&&path.includes(filter)&&(rust?/\.rs$/i:/\.[ch]$/i).test(path))
    .map(path=>({path,rank:score(path)})).sort((a,b)=>a.rank-b.rank).map(x=>x.path);
  const results=call.path.includes(filter)?sourceDefinitions(call,lines,name,parsed).filter(hit=>!coversCall(hit.ref,call)):[];
  const batch=sourceBatch(store,call,files,source,warning||fileWarning,lines.length?0:1,(ref,content)=>{
    results.push(...sourceDefinitions(ref,content,name));
  });
  return Object.assign(batch,{hint,results});
}

export async function rustClassPlan(store:SourceStore,ref:Ref,owner:string){
  const root=rustSourceRoot(ref.path),name=owner.split("::").at(-1)!;
  const prefix=modulePath(ref.path)?.split("::")[0];
  if(!prefix||!owner.startsWith(prefix+"::")||!/^\w+$/.test(name))throw Error("无法确认所属 crate。");
  const {paths,source,warning}=await searchFiles(store,ref,name,"type");
  const dir=root+"/"+owner.split("::").slice(1,-1).join("/");
  const rank=(path:string)=>path===dir+".rs"||path===dir+"/mod.rs"?0:path.startsWith(dir+"/")?1:2;
  const files=paths.filter(path=>path!==ref.path&&path.endsWith(".rs")&&rustSourceRoot(path)===root)
    .sort((a,b)=>rank(a)-rank(b)||a.localeCompare(b));
  const results:{ref:Ref;label:string;methods:string[]}[]=[];
  const batch=sourceBatch(store,ref,files,source,warning,0,(file,lines)=>{
    if(!lines.some(line=>line.includes(name)))return;
    const group=rustClasses(lines,fileRange(file,1,lines.length)).find(g=>g.name===owner);
    for(const part of group?.parts??[]){
      const methods=part.members.filter(m=>m.kind==="function").map(m=>m.title.split("::").at(-1)!);
      results.push({ref:part.ref,label:part.label,methods});
    }
  });
  return Object.assign(batch,{results});
}

function sourceBatch(store:SourceStore,call:Ref,files:string[],source:string,warning:string,failed:number,collect:(ref:Ref,lines:string[])=>void){
  let done=0;
  return {source,total:files.length,get warning(){return warning;},get done(){return done;},get failed(){return failed;},
    async more(active:()=>boolean,progress:()=>void){
      let next=done;
      const limit=Math.min(files.length,done+(source==="GitHub"?24:64));
      const worker=async()=>{
        while(next<limit && active()){
          const ref=sourceFile(call,files[next++]);
          if(ref)try{
            const content=await store.get(ref,true,info=>{warning||=info.warning;});
            if(!active())return;
            collect(ref,content);
          }catch{failed++;}
          done++;progress();
        }
      };
      await Promise.all(Array.from({length:4},worker));
    }};
}
