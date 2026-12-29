import {width,type Entry} from "./formats";
import {contains,fileRange} from "./ranges";
import {parseRef,type Ref} from "./source";
import type {IndexedNode,IndexSnapshot} from "./vault-index";

type Binding={ref:Ref;version?:string};
const encode=(s:string)=>encodeURIComponent(s).replaceAll("-","%2D");
export function reuseMarker(source:Ref,target:Ref,alias:string){
  return "<!-- co-reuse "+encode(source.url)+" "+target.sha+" "+target.start+(alias?" "+encode(alias):"")+" -->";
}
export const isReuse=(token:string)=>/^<!--\s*co-reuse\s/.test(token);

// Bind to the entire original anchor. A manual range/path edit invalidates the mapping.
export function bindings(e:Entry):Binding[]{
  if(e.kind!=="function"||e.unsafeMetadata)return [];
  const result:Binding[]=[];
  for(const token of e.unknownMetadata){
    const m=/^<!-- co-reuse (\S+) ([0-9a-f]{40}) ([1-9]\d*)(?: (\S+))? -->$/.exec(token);
    if(!m||m[1]!==encode(e.ref.url)||m[2]===e.ref.sha)continue;
    try{
      const target=parseRef(e.ref.url.replace("/blob/"+e.ref.sha+"/","/blob/"+m[2]+"/"));
      const start=Number(m[3]);
      if(target)result.push({ref:fileRange(target,start,start+(e.ref.end-e.ref.start)),version:m[4]?decodeURIComponent(m[4]):undefined});
    }catch{/* Malformed extension, keep the source untouched. */}
  }
  return result.filter(b=>result.filter(t=>t.ref.sha===b.ref.sha).length===1);
}
export function offsetEntry(e:Entry,source:Ref,target:Ref){
  const delta=target.start-source.start;
  const lineNotes=new Map<number,string>();
  for(const [line,note] of e.lineNotes)lineNotes.set(line+delta,note);
  return {...e,implementations:undefined,ref:fileRange(target,e.ref.start+delta,e.ref.end+delta),lineNotes};
}

// Keep edit and link resolution on physical entries. Only reading queries expand shared versions.
export function withReuse(snapshot:IndexSnapshot):IndexSnapshot{
  const nodes:IndexedNode[]=[];
  let root:IndexedNode|undefined,prior:IndexedNode|undefined,targets:Binding[]=[];
  for(const n of snapshot.nodes){
    const e=n.entry;
    if(e.kind==="function"||!prior||prior.path!==n.path||prior.entry.to+1!==e.from||!root||width(e.indent)<=width(root.entry.indent)){
      root=n;targets=bindings(e);
    }
    prior=n;
    nodes.push(n);
    if(!root||!targets.length||e.unsafeMetadata||!contains(root.entry.ref,e.ref))continue;
    for(const target of targets){
      nodes.push({...n,entry:offsetEntry(e,root.entry.ref,target.ref),version:target.version,
        shared:{origin:e.ref,root:root.entry.id}});
    }
  }
  return {...snapshot,nodes};
}
