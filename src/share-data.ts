import {statusLabel} from "./analysis-state";
import {kinds} from "./kinds";
import {declaration} from "./declarations";
import {proseEditor} from "./field-access";
import {relationIndex} from "./relations";
import {ReferenceCatalog,nodeKey} from "./reference-catalog";
import {parseRef,type Ref,type SourceStore} from "./source";
import {identify,type Selection,type Registry} from "./share-selection";
import type {IndexedNode} from "./vault-index";

export type Segment={start:number;lines:string[]};
export type Source={sourceId:string;repo:string;sha:string;path:string;segments:Segment[]};
export type Evidence={line:number;kind:string;label:string;note:string;target?:string;url?:string};
export type Analysis={nodeId:string;sourceId:string;start:number;end:number;title:string;kind:string;status:string;
  note:string;detail:string;field:string;lines:[number,string][];evidence:Evidence[];call?:string;url?:string};
export type Step={stepId:string;nodeId:string;depth:number;context:string;via?:string;objects:string[]};
export type Article={version:1;shareId:string;title:string;intro:string;scene:string;nodes:Analysis[];steps:Step[];sources:Source[]};
export type Preview={article:Article;warnings:string[];external:number;local:string[]};
const sourceKey=(r:Ref)=>JSON.stringify([r.repo.toLowerCase(),r.sha,r.path]);
export function union(refs:Ref[]){
  const ranges:{start:number;end:number}[]=[];
  for(const {start,end} of [...refs].sort((a,b)=>a.start-b.start)){
    const last=ranges.at(-1);
    if(last&&start<=last.end+1)last.end=Math.max(end,last.end);
    else ranges.push({start,end});
  }
  return ranges;
}

// Host paths, credentials and private coordinates should never reach a renderer.
const secret=/(?:\b(?:gh[pousr]_|github_pat_|AKIA)[\w-]{8,}|-----BEGIN [\w ]*PRIVATE KEY|(?:password|passwd|api[_-]?key|secret|access[_-]?token|token|authorization)\s*[:=]\s*["']?[^\s"']{4,}|bearer\s+[\w.-]{5,}|https?:\/\/[^/\s]+@|(?:file|obsidian|co-git):\/\/|\b[a-z]:[\\/]|\\\\[^\\\s]+\\|(?<![\w.-])\/(?:Users|Volumes|home|root|private|var|etc|tmp|mnt|opt|usr|srv|data)\/|~\/|(?:^|[\s(="'\x60])\/(?![/*])[\w.-]+\/[\w.-]|#\^|\^co-[\w-]+)/im;
function guard(value:string,where:string){
  if(secret.test(value)||/(?:^|\s)(?:https?:\/\/[^\s]*[?&](?:key|sig|auth|token)=)/i.test(value))throw Error(where+" 可能包含本机路径、凭证或未转换引用，请修订或取消勾选。");
  return value;
}

export async function generate(selection:Selection,meta:{title:string;intro:string;shareId:string},registry:Registry,
  catalog:ReferenceCatalog,store:SourceStore):Promise<Preview>{
  const {origin,rows}=selection;
  const warnings:string[]=[],local:string[]=[];
  const selected=new Map<string,IndexedNode>();
  let external=0;
  for(const [i,r] of rows.entries())if(r.selected){
    if(!r.node||r.error||r.node.entry.unsafeMetadata)throw Error("第 "+(i+1)+" 项 · "+(r.error||"节点元数据不安全，请修复或取消勾选。"));
    selected.set(r.key,catalog.current(r.node));
    identify(registry.nodes,r.key);
  }
  if(!selected.size)throw Error("至少选择一条记录。");
  const id=(key:string)=>selected.has(key)?registry.nodes[key]:undefined;
  const resolve=(n?:IndexedNode)=>n?id(nodeKey(n)):undefined;
  const text=(s:string,where:string,path="")=>{
    const warn=(msg:string)=>warnings.push(where+" · "+msg);
    const cleaned=s.replace(/<!--[\s\S]*?(?:-->|$)|%%[\s\S]*?(?:%%|$)/g,()=>{warn("已排除隐藏标记");return "";})
      .replace(/!\[\[[^\]]*\]\]|!\[[^\]]*\]\([^)\n]*\)/g,()=>{warn("附件或图片已排除");return "〔附件未分享〕";})
      .replace(/\[\[([^|\]\n]+)(?:\|([^\]\n]*))?\]\]/g,(_,link:string,alias:string|undefined)=>{
        const dest=path&&resolve(catalog.lookup(link,path));
        if(dest)return "["+(alias||"查看分析")+"](#node="+dest+")";
        external++;warn("双链目标未随本页分享");
        return (alias||"引用")+"（未随本页分享）";
      })
      .replace(/\[([^\]\n]+)\]\(([^)\n]*)\)/g,(all,label:string,url:string)=>{
        if(/^#node=[a-f0-9-]+$/.test(url))return all;
        const ref=parseRef(url);
        if(ref&&!ref.repo.startsWith("local:")){warn("外部永久链接 "+ref.url);return all;}
        warn("已排除链接地址 · "+label);return label+"（链接未分享）";
      })
      .replace(/<[/!]?[a-zA-Z][^>\n]*>/g,()=>{warn("已排除 HTML 标签");return "";});
    if(/https?:\/\/|(?:javascript|data):/i.test(cleaned))warn("请检查外部地址或协议文本");
    if(cleaned.includes("[["))throw Error(where+" 有未转换双链，请修订或取消勾选。");
    return guard(cleaned,where);
  };
  const flowPath=origin.type==="flow"?origin.path:"";
  const article:Article={version:1,shareId:meta.shareId,title:text(meta.title,"标题"),intro:text(meta.intro,"简介"),
    scene:text(selection.scene,"流程引言",flowPath),nodes:[],steps:[],sources:[]};
  const stack:number[]=[];
  for(const [i,r] of rows.entries()){
    while(stack.length&&stack.at(-1)!>=r.depth)stack.pop();
    if(!r.selected)continue;
    const clean=(s:string)=>text(s,"第 "+(i+1)+" 步",flowPath);
    article.steps.push({nodeId:id(r.key)!,stepId:r.stepId,depth:stack.length,context:clean(r.context??""),
      via:r.via?id(r.via)??"":undefined,objects:(r.life??[]).map(l=>clean("L"+l.line+" · "+l.alias+" · "+l.operation+" "+l.qualified+
        " · "+l.object+" · "+l.before+" → "+l.after+" · "+l.trigger+" · "+l.category))});
    stack.push(r.depth);
  }
  const groups=new Map<string,{refs:Ref[];names:string[]}>();
  for(const [key,node] of selected){
    const e=node.entry,r=e.ref,k=sourceKey(r);
    if(!groups.has(k))groups.set(k,{refs:[],names:[]});
    const group=groups.get(k)!;
    group.refs.push(r);group.names.push(e.title);
    const clean=(s:string)=>text(s,e.title,node.path);
    const target=(n?:IndexedNode)=>{
      const result=resolve(n);
      if(!result){external++;warnings.push(e.title+" · 目标未随本页分享或已失效");}
      return result;
    };
    const evidence:Evidence[]=[];
    for(const {access:a,target:t,error} of catalog.accesses(node)){
      evidence.push({line:a.line,kind:a.operation,label:clean([a.object,a.qualified].filter(Boolean).join(" · ")),note:clean(a.note),target:target(error?undefined:t)});
    }
    for(const {record:a,target:t,error} of relationIndex([node],catalog)){
      const label=/\[\[[^|\]]+\|([^\]]+)\]\]/.exec(a.raw)?.[1]??"关联节点";
      let url=a.evidence?.url;
      if(url?.startsWith("co-git:")){warnings.push(e.title+" · 已排除本地依据地址");url=undefined;}
      if(url)warnings.push(e.title+" · 外部依据 "+guard(url,e.title));
      evidence.push({line:a.line,kind:a.kind,label:clean(label),note:clean(a.condition),target:target(error?undefined:t),url});
    }
    const lines:[number,string][]=[];
    for(const [line,note] of e.lineNotes){
      if(line<r.start||line>r.end)throw Error(e.title+" 行批注越界，请核对。");
      lines.push([line,clean(note)]);
    }
    article.nodes.push({nodeId:id(key)!,sourceId:identify(registry.sources,k),title:clean(e.title),note:clean(e.note),
      detail:clean(proseEditor(e.detail).prose),start:r.start,end:r.end,kind:e.kind?kinds[e.kind].label:"普通节点",
      status:statusLabel(e.status),field:clean([declaration(e)?.qualified,e.fieldType,e.fieldGroup].filter(Boolean).join(" · ")),
      evidence,lines,call:e.target?target(catalog.definition(node))??"":undefined,url:r.repo.startsWith("local:")?undefined:guard(r.url,e.title)});
  }
  const ranges=new Map<string,ReturnType<typeof union>>();
  const failures:string[]=[];
  for(const [key,{refs,names}] of groups){
    const r=refs[0],parts=union(refs);
    ranges.set(key,parts);
    let mapped=r.repo.startsWith("local:")||!!store.local?.mapping(r.repo);
    try{
      const file=await store.get(r,false,info=>{mapped||=info.mapped;});
      if(mapped)local.push(r.repo+" / "+r.path);
      const segments=parts.map(({start,end})=>{
        if(end>file.length)throw Error("超出文件范围 L"+end);
        const lines=file.slice(start-1,end);
        guard(lines.join("\n"),r.path+" L"+start+"–"+end);
        return {start,lines};
      });
      article.sources.push({sourceId:registry.sources[key],repo:guard(r.repo,"仓库"),sha:r.sha,path:guard(r.path,"文件名"),segments});
    }catch(e){failures.push(names.join("、")+" · "+String(e));}
  }
  if(failures.length)throw Error(failures.join("\n")+"。请重试或取消勾选。");
  for(const row of rows)if(!row.selected&&row.node){
    const r=row.node.entry.ref;
    if(ranges.get(sourceKey(r))?.some(p=>p.start<=r.start&&p.end>=r.end))
      warnings.push(row.node.entry.title+" · 源码仍包含这段，子项笔记不会导出");
  }
  return {article,warnings,local,external};
}
