import {rustSourceRoot} from "./rust-titles";
import {symbolRelations,symbolTarget,type SymbolRelation} from "./symbols";
import type {Entry} from "./formats";
import {contains} from "./ranges";
import {parseRef,type Ref} from "./source";
import {targetParts} from "./kinds";
import {wikiLinks} from "./transfer";
import type {IndexedNode} from "./vault-index";
import type {ReferenceCatalog} from "./reference-catalog";

export const relationKinds=["条件实现","待确认","宏定义","内嵌","指针","保护","依赖",...Object.keys(symbolRelations) as SymbolRelation[]] as const;
export const rustKinds=["Rust类型定义","Rust固有实现","RustTrait实现","Rust成员方法","RustTrait声明","Rust所属类型","Rust父Trait","Rust实现所属类型"] as const;
export type RustKind=typeof rustKinds[number];
type Kind=typeof relationKinds[number]|RustKind;
export const rustRelation=(kind:string):kind is RustKind=>rustKinds.some(k=>k===kind);
export type RelationInput={kind:Kind;line:number;condition:string;evidence?:Ref};
export type Relation=RelationInput&{row:number;raw:string;origin:string;destination:string;link:string};
const encode=(ref:Ref)=>encodeURIComponent(ref.url).replaceAll("-","%2D");

export function relations(detail:string){
  const rows:Relation[]=[];
  if(!detail.includes("<!-- co-relation "))return rows;
  const links=new Map(wikiLinks(detail).map(l=>[l.from,l.link]));
  let offset=0;
  for(const [row,raw] of detail.split("\n").entries()){
    const start=offset;offset+=raw.length+1;
    const m=/^<!-- co-relation (\S+) (\S+) --> L([1-9]\d*) (\S+) (\[\[[^[\]]+\]\])(?: \[依据\]\((\S+)\))? · (.+)$/.exec(raw);
    if(!m||!rustRelation(m[4])&&!relationKinds.some(k=>k===m[4]))continue;
    const link=links.get(start+raw.indexOf("[["));
    if(!link)continue;
    const evidence=m[6]?parseRef(m[6]):undefined;
    if(evidence===null)continue;
    rows.push({row,raw,link,origin:m[1],destination:m[2],line:Number(m[3]),kind:m[4] as Kind,evidence,condition:m[7]});
  }
  return rows;
}

function changed(encoded:string,ref:Ref){
  try{
    const old=parseRef(decodeURIComponent(encoded));
    if(old&&old.repo!==ref.repo)return "仓库已改绑";
    if(old&&old.sha!==ref.sha)return "提交已变化";
  }catch{return "位置编码损坏";}
  return "文件或范围已变化";
}

function problem(source:IndexedNode,r:Relation,target?:IndexedNode,catalog?:ReferenceCatalog){
  const e=source.entry;
  if(source.duplicateId)return "来源块 ID 重复";
  if(source.shared||e.unsafeMetadata)return "来源元数据无效或非原始节点";
  if(encode(e.ref)!==r.origin)return "来源"+changed(r.origin,e.ref);
  if(r.line<e.ref.start||r.line>e.ref.end)return "来源行已超出节点范围";
  if(!target)return "目标 · "+(catalog?.missing(r.link,source.path)??"不存在");
  if(target.duplicateId)return "目标块 ID 重复";
  if(target.shared||target.entry.unsafeMetadata)return "目标元数据无效或非原始节点";
  if(encode(target.entry.ref)!==r.destination)return "目标"+changed(r.destination,target.entry.ref);
  if(rustRelation(r.kind)){
    const dest=target.entry,reverse=r.kind==="Rust所属类型";
    if(!/\.rs$/i.test(e.ref.path)||!/\.rs$/i.test(dest.ref.path)||
       e.ref.repo.toLowerCase()!==dest.ref.repo.toLowerCase()||e.ref.sha!==dest.ref.sha)
      return "Rust 归属需要同仓库、同提交的 Rust 源码";
    if(source.path===target.path&&e.id===dest.id)return "不能关联自身";
    if((e.kind==="trait"||e.kind==="impl"||dest.kind==="impl"||dest.kind==="trait")&&
       rustSourceRoot(e.ref.path)!==rustSourceRoot(dest.ref.path))return "Rust 归属跨越了 crate 目录";
    const type=(node:Entry)=>node.kind==="class"||node.kind==="struct";
    if(r.kind==="Rust父Trait")
      return e.kind==="trait"&&dest.kind==="trait"?undefined:"父 Trait 必须连接两个 Trait 定义";
    if(r.kind==="Rust实现所属类型")
      return e.kind==="impl"&&type(dest)?undefined:"实现需要指向 Class 或结构体";
    if(r.kind==="RustTrait声明"&&e.kind==="impl")
      return (dest.kind==="trait"||dest.kind==="class")&&e.rustInfo?.bounds.length!==0?undefined:"请选择对应的 Trait 实现和声明";
    if((r.kind==="Rust固有实现"||r.kind==="RustTrait实现")&&type(e)&&dest.kind==="impl")return;
    if(r.kind==="RustTrait声明"&&type(e)&&dest.kind==="trait")return;
    if(reverse?e.kind!=="function"||!type(dest):!type(e)||
       (r.kind==="Rust成员方法"?dest.kind!=="function":r.kind==="Rust类型定义"?!type(dest):dest.kind!=="class"))
      return "Rust 节点类型已变化，请重新核对";
  }
  const required=symbolTarget(r.kind);
  if(required&&target.entry.kind!==required)return required==="macro"?"宏引用需要指向宏定义":"变量访问需要指向全局变量";
  if(r.kind==="条件实现"&&(!r.evidence||target.entry.kind!=="function"||e.kind!=="call"))return "条件实现需要调用点、函数定义和赋值依据";
  if(r.evidence&&(r.evidence.repo.toLowerCase()!==e.ref.repo.toLowerCase()||r.evidence.sha!==e.ref.sha))return "依据须与来源同仓库同提交";
}

// Skip stale line markers. The catalog rechecks the destination on navigation.
export function lineSymbols(root:Entry,children:Entry[]){
  const lines=new Map<number,{entry:Entry;record:Relation;title:string}[]>();
  for(const entry of [root,...children]){
    if(entry.unsafeMetadata||!contains(root.ref,entry.ref))continue;
    for(const record of relations(entry.detail)){
      if(!symbolTarget(record.kind)&&record.kind!=="宏定义")continue;
      if(record.origin!==encode(entry.ref)||record.line<entry.ref.start||record.line>entry.ref.end)continue;
      const list=lines.get(record.line)??[];
      const title=/\[\[[^|\]]+\|([^\]]+)\]\]/.exec(record.raw)?.[1]||record.link;
      list.push({entry,record,title});
      lines.set(record.line,list);
    }
  }
  return lines;
}

export function hasDispatch(detail:string){
  return relations(detail).some(r=>r.kind==="条件实现"||r.kind==="待确认");
}

export function relationIndex(nodes:IndexedNode[],catalog:ReferenceCatalog){
  return nodes.filter(n=>!n.shared).flatMap(source=>relations(source.entry.detail).map(record=>{
    const target=catalog.lookup(record.link,source.path);
    return {source,record,target,error:problem(source,record,target,catalog)};
  }));
}

export function editRelation(source:IndexedNode,prior?:Relation,next?:{input:RelationInput;link:string;target:IndexedNode}){
  const e=source.entry,lines=e.detail?e.detail.split("\n"):[];
  if(prior&&lines[prior.row]!==prior.raw)throw Error("关系已变化。");
  if(!next){
    if(!prior)throw Error("请选择一条关系。");
    lines.splice(prior.row,1);
    return lines.join("\n");
  }
  const {target,link,input}=next,{kind,line,evidence}=input,condition=input.condition.trim();
  if(!condition||/[\r\n]|<!--|\[\[/.test(condition)||targetParts(link)?.id!==target.entry.id)throw Error("请填写单行条件或说明并选择有效目标。");
  const title=target.entry.title.replace(/[[\]|\r\n]/g," ");
  const row=prior?.row??lines.length;
  const raw="<!-- co-relation "+encode(e.ref)+" "+encode(target.entry.ref)+" --> L"+line+" "+kind+" [["+link+"|"+title+"]]"+
    (evidence?" [依据]("+evidence.url+")":"")+" · "+condition;
  lines[row]=raw;
  const result=lines.join("\n"),records=relations(result),r=records.find(x=>x.row===row);
  if(!r||r.raw!==raw||r.link!==link)throw Error("关系格式或详情中的 Markdown 未闭合。");
  const error=problem(source,r,target);
  if(error)throw Error(error);
  if(symbolTarget(kind)&&records.some(x=>x.row!==row&&x.kind===kind&&x.line===line&&x.link===link))
    throw Error("此行已记录该符号的相同操作，请编辑已有关系。");
  if(records.some(x=>x.row!==row&&x.raw===raw))throw Error("已有相同关系。");
  return result;
}
