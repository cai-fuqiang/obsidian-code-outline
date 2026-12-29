import {hash,type Pages,type Publication} from "./share-pages";
import type {App} from "obsidian";
import {OutlineTree} from "./tree";
import {ReferenceCatalog,nodeKey} from "./reference-catalog";
import {parseReferences,type ReferenceBlock} from "./reference-format";
import {Excerpt,type Choice,type Pin} from "./excerpt";
import {noteScope} from "./reading-state";
import {readState,writeState} from "./local-state";
import type {IndexedNode} from "./vault-index";
import type {Life} from "./lifecycle";

export const publicId=()=>crypto.randomUUID();
export type Origin={type:"tree"|"single";path:string;id:string}|{type:"basket";choices:Choice[]}
  |{type:"flow";path:string;from:number;signature:string;block?:string};
export type Binding={key:string;stepId:string;signature:string;url:string;digest:string;selected:boolean};
export type Manifest={shareId:string;title:string;intro:string;origin:Origin;bindings:Binding[]};
export type Registry={version:1;pages?:Pages;publications?:Record<string,Publication>;nodes:Record<string,string>;sources:Record<string,string>;shares:Record<string,Manifest>};
export const emptyRegistry=():Registry=>({version:1,nodes:{},sources:{},shares:{}});
export type Row={node?:IndexedNode;key:string;depth:number;error?:string;context?:string;life?:Life[];
  via?:string;stepId:string;selected:boolean;change:string;signature:string};
export type Selection={rows:Row[];scene:string;removed:string[];origin:Origin};
export const identify=(ids:Record<string,string>,key:string)=>ids[key]??=publicId();

function fingerprint(value:unknown){
  return hash(JSON.stringify(value));
}
export function digest(n:IndexedNode){
  const e=n.entry;
  return fingerprint([e.title,e.note,e.status,e.kind,e.target,e.detail,e.fieldGroup,e.fieldType,e.unknownMetadata,[...e.lineNotes]]);
}
export function flowOrigin(path:string,b:ReferenceBlock):Extract<Origin,{type:"flow"}>{
  return {type:"flow",path,from:b.from,signature:fingerprint(b.links.map(l=>l.link)),
    block:fingerprint([b.context?.markdown,b.links.map(l=>[l.link,l.depth,l.context?.markdown,l.context?.life?.raw])])};
}
class SavedBasket extends Excerpt {
  constructor(items:Choice[]){super();this.items=items;this.reindex();}
}

export function selectRecords(origin:Origin,catalog:ReferenceCatalog,text="",previous?:Binding[]):Selection{
  let scene="";
  const list:Omit<Row,"stepId"|"selected"|"change">[]=[];
  if(origin.type==="basket"){
    for(const {node,item,depth,error} of new SavedBasket(origin.choices).review(catalog)){
      const call=item.via?.call,via=call&&call.path+"#^"+call.id;
      list.push({node,key:item.node.path+"#^"+item.node.id,via,depth,error,signature:via??""});
    }
  }else if(origin.type==="flow"){
    const {path,signature,from,block:priorBlock}=origin;
    const flows=parseReferences(text).filter(b=>b.kind==="flow");
    const exact=flows.filter(b=>fingerprint(b.links.map(l=>l.link))===signature);
    const same=exact.filter(b=>flowOrigin(path,b).block===priorBlock);
    const block=same.length===1?same[0]:exact.length===1?exact[0]:!previous?exact.find(b=>b.from===from):
      flows.length===1?flows[0]:undefined;
    if(!block)throw Error("流程已变化或不能唯一识别，请从原流程重新选择。");
    origin=flowOrigin(path,block);
    scene=block.context?.markdown??"";
    for(const l of block.links){
      const node=catalog.lookup(l.link,path),ctx=l.context;
      list.push({node,depth:l.depth,key:node?nodeKey(node):l.link,context:ctx?.markdown,life:ctx?.life?.records,
        signature:fingerprint([ctx?.markdown,ctx?.life?.raw]),error:!node?catalog.missing(l.link,path):ctx?.life?.error});
    }
  }else{
    const tree=new OutlineTree(text),root=tree.byId.get(origin.id);
    if(!root)throw Error("分享根节点已移除或移动，请重新绑定。");
    const end=root.index+1+(origin.type==="tree"?root.count:0);
    for(const item of tree.nodes.slice(root.index,end)){
      const key=origin.path+"#^"+item.entry.id,depth=item.depth-root.depth;
      try{
        const node=catalog.current({path:origin.path,entry:item.entry});
        list.push({node,key,depth,signature:""});
      }catch(e){list.push({key,depth,signature:"",error:String(e)});}
    }
  }
  // Preserve each occurrence across reorder. Never guess between edited duplicates.
  const buckets=new Map<string,Binding[]>(),counts=new Map<string,number>();
  for(const b of previous??[]){
    if(!buckets.has(b.key))buckets.set(b.key,[]);
    buckets.get(b.key)!.push(b);
  }
  for(const r of list)counts.set(r.key,1+(counts.get(r.key)??0));
  const matched=new Set<Binding>();
  const rows=list.map(r=>{
    const group=buckets.get(r.key)??[];
    const old=group.length===1&&counts.get(r.key)===1?group[0]:group.find(b=>!matched.has(b)&&b.signature===r.signature);
    if(old)matched.add(old);
    const change=!previous?"":!old?"新增候选":!r.node?"失效":old.url!==r.node.entry.ref.url?"源码变化":
      old.digest!==digest(r.node)||old.signature!==r.signature?"改写":"";
    return {...r,stepId:old?.stepId??publicId(),selected:old?.selected??!previous,change};
  });
  return {rows,scene,origin,removed:previous?.filter(b=>b.selected&&!matched.has(b)).map(b=>b.key)??[]};
}
export function shareBindings(rows:Row[]):Binding[]{
  return rows.map(r=>({stepId:r.stepId,key:r.key,signature:r.signature,selected:r.selected,
    url:r.node?.entry.ref.url??"",digest:r.node?digest(r.node):""}));
}

const record=(value:unknown):value is Record<string,unknown>=>
  typeof value==="object"&&value!==null&&!Array.isArray(value);
const uuid=(v:unknown)=>typeof v==="string"&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(v);
function validOrigin(origin:unknown){
  if(!record(origin))return false;
  if(origin.type==="basket"){
    const pin=(p:unknown)=>record(p)&&typeof p.path==="string"&&typeof p.id==="string"&&typeof p.url==="string";
    return Array.isArray(origin.choices)&&origin.choices.every((choice:unknown)=>record(choice)&&pin(choice.node)&&
      (choice.via===undefined||record(choice.via)&&pin(choice.via.call)&&pin(choice.via.definition)));
  }
  if(typeof origin.path!=="string")return false;
  if(origin.type==="flow")return Number.isInteger(origin.from)&&typeof origin.signature==="string";
  return (origin.type==="tree"||origin.type==="single")&&typeof origin.id==="string";
}

function validPages(value:unknown){
  return record(value)&&typeof value.repo==="string"&&typeof value.branch==="string"&&
    (value.folder==="/"||value.folder==="/docs")&&typeof value.base==="string";
}
function validPublication(value:unknown){
  if(!record(value)||!validPages(value.config)||typeof value.state!=="string"||
    !["待核对","已上传","部署中","已上线","部署失败"].includes(value.state))return false;
  return [value.remote,value.pending,value.live,value.previous].every(v=>v===undefined||
    record(v)&&typeof v.sha==="string"&&/^[a-f0-9]{40}$/.test(v.sha)&&
    typeof v.release==="string"&&/^[a-f0-9]{64}$/.test(v.release));
}

function parseRegistry(raw:string):Registry{
  const data:unknown=JSON.parse(raw);
  if(!record(data)||data.version!==1||!record(data.nodes)||!record(data.sources)||!record(data.shares)||
     !Object.values(data.nodes).every(uuid)||!Object.values(data.sources).every(uuid)||
     (data.pages!==undefined&&!validPages(data.pages))||
     (data.publications!==undefined&&(!record(data.publications)||
       !Object.entries(data.publications).every(([id,p])=>uuid(id)&&validPublication(p))))||
     Object.entries(data.shares).some(([id,m])=>!uuid(id)||!record(m)||m.shareId!==id||
       typeof m.title!=="string"||typeof m.intro!=="string"||!validOrigin(m.origin)||!Array.isArray(m.bindings)||
       !m.bindings.every((b:unknown)=>record(b)&&uuid(b.stepId)&&typeof b.key==="string"&&
         typeof b.signature==="string"&&typeof b.url==="string"&&typeof b.digest==="string"&&typeof b.selected==="boolean")))
    throw Error("分享清单损坏或版本不支持，请恢复本机备份。");
  return data as Registry;
}

export class ShareLibrary {
  private key:string;
  constructor(app:App,private storage=()=>window.localStorage){this.key="shares:"+noteScope(app,"library");}
  load():Registry{
    const raw=readState(this.storage(),this.key);
    if(raw==null)return emptyRegistry();
    return parseRegistry(raw);
  }
  save(data:Registry){writeState(this.storage(),this.key,JSON.stringify(data));}
  restore(raw:string){
    if(Object.keys(this.load().shares).length)throw Error("已有分享，请先核对清单。");
    this.save(parseRegistry(raw));
  }
  rebind(key:string,target:string,pin:Pin){
    const data=this.load();
    if(!data.nodes[key]||(key!==target&&data.nodes[target]))throw Error("原绑定不存在或目标已有公开 ID。");
    if(key!==target){data.nodes[target]=data.nodes[key];delete data.nodes[key];}
    for(const s of Object.values(data.shares)){
      const origin=s.origin;
      if(origin.type==="basket"){
        for(const it of origin.choices){
          for(const p of [it.node,it.via?.call,it.via?.definition]){
            if(p&&p.path+"#^"+p.id===key)Object.assign(p,pin);
          }
        }
      }else if(origin.type!=="flow"&&origin.path+"#^"+origin.id===key){
        origin.path=pin.path;origin.id=pin.id;
      }
      for(const b of s.bindings){
        if(b.key===key)b.key=target;
        if(b.signature===key)b.signature=target;
      }
    }
    this.save(data);
  }
  rename(old:string,next:string){
    const data=this.load();
    if(!Object.keys(data.shares).length)return;
    const move=(p:string)=>p===old||p.startsWith(old+"/")?next+p.slice(old.length):p;
    const key=(k:string)=>{const i=k.lastIndexOf("#^");return i<0?k:move(k.slice(0,i))+k.slice(i);};
    for(const k of Object.keys(data.nodes))if(key(k)!==k){
      if(data.nodes[key(k)])throw Error("分享目标冲突，请重新绑定。");
      data.nodes[key(k)]=data.nodes[k];delete data.nodes[k];
    }
    for(const s of Object.values(data.shares)){
      if(s.origin.type==="basket"){
        for(const item of s.origin.choices)for(const p of [item.node,item.via?.call,item.via?.definition])if(p)p.path=move(p.path);
      }else s.origin.path=move(s.origin.path);
      for(const b of s.bindings){b.key=key(b.key);b.signature=key(b.signature);}
    }
    this.save(data);
  }
}
