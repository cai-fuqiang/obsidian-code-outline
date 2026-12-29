import {parser as rustParser} from "@lezer/rust";
import {parser as cParser} from "@lezer/cpp";
import type {SyntaxNode} from "@lezer/common";
import {requestUrl} from "obsidian";
import {gitDefinitionFiles} from "./local-git";
import {fileRange} from "./ranges";
import {parseRef,type Ref,type SourceStore} from "./source";
import {sameRevision} from "./field-access";

export type SourceDefinition={ref:Ref; owner:string; declaration:boolean; preview:string};
export function coversCall(ref:Ref,call:Ref){
  return sameRevision(ref,call)&&ref.path===call.path&&ref.start<=call.start&&ref.end>=call.end;
}

function header(text:string,node:SyntaxNode){
  return text.slice(node.from,node.getChild("DeclarationList")?.from??node.to).trim().replace(/\s+/g," ");
}

// Only named function items/declarators qualify. Calls, comments, function pointers
// and Rust macro token trees must never become definition candidates.
export function sourceDefinitions(ref:Ref,lines:string[],name:string):SourceDefinition[]{
  const text=lines.join("\n"),rust=/\.rs$/i.test(ref.path);
  if(!text.includes(name))return [];
  const tree=(rust?rustParser:cParser).parse(text),results:SourceDefinition[]=[];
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
    if(rust?cursor.name!=="FunctionItem":cursor.name!=="FunctionDefinition"&&cursor.name!=="Declaration")return;
    const node=cursor.node;
    let id:SyntaxNode|null, owner="";
    if(rust){
      id=node.getChild("BoundIdentifier");
      const container=node.parent?.parent;
      if(container && ["TraitItem","ImplItem"].includes(container.name))owner=header(text,container);
    }else{
      if(node.parent?.name!=="Program")return;
      let item=node;
      while(item.getChild("PointerDeclarator"))item=item.getChild("PointerDeclarator")!;
      id=item.getChild("FunctionDeclarator")?.getChild("Identifier")??null;
    }
    if(!id||text.slice(id.from,id.to).replace(/^r#/,"")!==name)return;
    const body=node.getChild(rust?"Block":"CompoundStatement");
    if(body?text[body.to-1]!=="}":text[node.to-1]!==";")return;
    const start=line(node.from),end=line(node.to-1);
    results.push({ref:fileRange(ref,start,end),owner,declaration:!body,
      preview:lines.slice(start-1,Math.min(end,start+8)).join("\n").slice(0,1400)});
  }});
  return results;
}

// A receiver is a ranking hint only. It cannot resolve runtime dispatch.
export function receiverHint(lines:string[],call:Ref,name:string){
  if(!/\.rs$/i.test(call.path)||!/^\w+$/.test(name))return;
  const expr=lines.slice(call.start-1,call.end).join(" ");
  const field=new RegExp("\\bself\\s*\\.\\s*(\\w+)\\s*\\.\\s*"+name+"\\s*\\(").exec(expr)?.[1];
  if(!field)return;
  const text=lines.join("\n"),types=new Set<string>();
  rustParser.parse(text).iterate({enter(cursor){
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

export async function definitionPlan(store:SourceStore,call:Ref,name:string,known:string[],filter=""){
  if(!/^[A-Za-z_]\w*$/.test(name))throw Error("请输入函数名，例如 save_vm。");
  const map=store.local?.mapping(call.repo),internal=call.repo.startsWith("local:");
  if(internal&&!map)throw Error("请先绑定本机 Git 仓库。");
  const rust=/\.rs$/i.test(call.path);
  const lines=await store.get(call).catch(()=>[]);
  const hint=receiverHint(lines,call,name);
  const dir=call.path.slice(0,call.path.lastIndexOf("/")+1);
  const includes=new Set(lines.flatMap(s=>s.match(/^\s*#\s*include\s*[<"]([^>"]+)/)?.[1]??[]));
  const related=new Set<string>();
  if(!rust)for(const file of includes){
    for(const base of [dir,"include/",""]){
      related.add(base+file);
      related.add(base+file.replace(/\.h$/,".c"));
    }
  }
  let paths:string[]|undefined,warning="",source="本地 Git";
  if(map){
    try{paths=await gitDefinitionFiles(call,map,name);}
    catch(e){if(internal||!map.fallback)throw e;}
  }
  if(!paths){
    source="GitHub";
    try{({paths,warning}=await githubTree(call));}
    catch(e){
      // The public tree API and Raw have independent availability. On a
      // workspace-style Rust import, try the sibling crate's declared modules.
      warning=(e instanceof Error?e.message:"无法读取 GitHub 目录")+"，仅检查已知路径。";
      paths=[...related];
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
  const results=call.path.includes(filter)?sourceDefinitions(call,lines,name).filter(hit=>!coversCall(hit.ref,call)):[];
  let done=0,failed=lines.length?0:1;
  return {source,hint,results,warning,total:files.length,get done(){return done;},get failed(){return failed;},
    async more(active:()=>boolean,progress:()=>void){
      let next=done;
      const limit=Math.min(files.length,done+(source==="GitHub"?24:64));
      const worker=async()=>{
        while(next<limit && active()){
          const ref=sourceFile(call,files[next++]);
          if(ref)try{
            const content=await store.get(ref);
            if(!active())return;
            results.push(...sourceDefinitions(ref,content,name));
          }catch{failed++;}
          done++;progress();
        }
      };
      await Promise.all(Array.from({length:4},worker));
    }};
}
