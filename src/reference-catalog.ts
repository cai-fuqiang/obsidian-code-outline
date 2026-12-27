import type {App} from "obsidian";
import {accessIndex} from "./field-access";
import {duplicateMessage,width} from "./formats";
import {targetParts} from "./kinds";
import {definitionNode,type IndexedNode} from "./vault-index";

export const nodeKey=(n:IndexedNode)=>n.path+"#^"+n.entry.id;

/** Physical nodes only. Titles, display aliases and the selected library revision are never keys. */
export class ReferenceCatalog {
  private byId=new Map<string,IndexedNode|undefined>();
  private parent=new Map<IndexedNode,IndexedNode>();
  private paths=new Map<string,string|undefined>();
  private fields?:ReturnType<typeof accessIndex>;
  constructor(private app:App,private nodes:IndexedNode[],private failed:readonly string[]=[],private conflicts:readonly string[]=[]){
    const paths=new Set(nodes.filter(n=>!n.shared).map(n=>n.path));
    for(const path of paths){
      this.paths.set(path,path);
      const parts=path.split("/");
      for(let i=1;i<parts.length;i++){
        const suffix=parts.slice(i).join("/");
        if(!paths.has(suffix))this.paths.set(suffix,this.paths.has(suffix)?undefined:path);
      }
    }
    let last:IndexedNode|undefined;
    const stack:IndexedNode[]=[];
    for(const n of nodes){
      if(n.shared)continue;
      const key=nodeKey(n);
      this.byId.set(key,n.duplicateId||this.byId.has(key)?undefined:n);
      if(last?.path!==n.path||last.entry.to+1<n.entry.from)stack.length=0;
      while(stack.length&&width(stack.at(-1)!.entry.indent)>=width(n.entry.indent))stack.pop();
      if(stack.length)this.parent.set(n,stack.at(-1)!);
      stack.push(n);last=n;
    }
  }
  private resolve=(file:string,from:string)=>{
    const full=file.endsWith(".md")?file:file+".md";
    const path=this.paths.get(full);
    const host=this.app.metadataCache?.getFirstLinkpathDest(file,from)?.path;
    if(this.paths.has(full)){
      if(host)return host===path?path:undefined;
      return path===full?path:undefined;
    }
    if(file.startsWith("./")||file.startsWith("../"))return host;
  };
  lookup(link:string,from:string){
    const part=targetParts(link);
    if(!part)return;
    const path=part.file?this.resolve(part.file,from):from;
    return path?this.byId.get(path+"#^"+part.id):undefined;
  }
  get warning(){
    const io=this.failed.filter(p=>!this.conflicts.includes(p));
    return [this.failed.length?"索引不完整":"",io.length?"读取失败 · "+io.slice(0,3).join("、"):"",
      this.conflicts.length?"窗口内容不一致 · "+this.conflicts.slice(0,3).join("、"):""].filter(Boolean).join(" · ");
  }
  missing(link:string,from:string){
    const part=targetParts(link);
    if(!part)return "块引用格式无效，请重新选择";
    const file=part.file,full=file.endsWith(".md")?file:file+".md";
    if(file&&this.paths.has(full)&&!this.paths.get(full))return "笔记路径匹配不唯一，请填写完整路径 · "+file;
    const path=file?this.resolve(file,from)??this.app.metadataCache?.getFirstLinkpathDest(file,from)?.path??full:from;
    try{this.locate(path,part.id);}
    catch(e){return (e as Error).message;}
    return "笔记路径无法唯一确认，请重新定位 · "+link;
  }
  locate(path:string,id:string){
    if(this.conflicts.includes(path))throw Error("窗口内容不一致，请先核对 · "+path);
    if(this.failed.includes(path))throw Error("笔记读取失败，请重试 · "+path);
    const key=path+"#^"+id;
    if(!this.byId.has(key)){
      const similar=this.nodes.filter(n=>!n.shared&&n.entry.id===id);
      const reason=similar.length>1?"同 ID 匹配不唯一":similar.length?"同 ID 节点可能已移动到 "+similar[0].path:
        this.failed.length?"索引不完整，无法确认是否移动":"节点已删除、改 ID 或移动，无法判定";
      throw Error("原位置不存在 · "+key+" · "+reason+"，请重新定位");
    }
    const found=this.byId.get(key);
    if(!found)throw Error(duplicateMessage(path,id,this.nodes.find(n=>nodeKey(n)===key)?.duplicateLines));
    return found;
  }
  current(node:IndexedNode){
    const found=this.locate(node.path,node.entry.id);
    if(found.entry.ref.url!==node.entry.ref.url){
      const ref=found.entry.ref,old=node.entry.ref;
      const why=ref.repo!==old.repo?"仓库已改绑":ref.sha!==old.sha?"提交已变化 "+old.sha.slice(0,8)+" → "+ref.sha.slice(0,8):"文件或范围已改绑";
      throw Error("节点更换源码 · "+why+" · "+nodeKey(node)+"，请重新选择。");
    }
    return found;
  }
  ancestors(node:IndexedNode){
    const chain:IndexedNode[]=[];
    for(let n=this.parent.get(node);n;n=this.parent.get(n))chain.push(n);
    return chain;
  }
  owner(node:IndexedNode){return this.ancestors(node).find(n=>n.entry.kind==="function");}
  definition(node:IndexedNode){
    const e=node.entry;
    if(e.kind!=="call"||!e.target)return;
    const dest=this.lookup(e.target,node.path);
    return dest&&definitionNode(dest.entry)?dest:undefined;
  }
  accesses(node:IndexedNode){
    if(!node.entry.detail)return [];
    this.fields??=accessIndex(this.nodes,this.resolve);
    return this.fields.from(node).map(row=>!row.target||!this.byId.get(nodeKey(row.target))?
      {...row,error:"字段声明 · "+this.missing(row.access.link,node.path)}:row).sort((a,b)=>a.access.line-b.access.line);
  }
}
