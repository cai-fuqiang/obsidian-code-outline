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
  constructor(private app:App,private nodes:IndexedNode[],private failed:readonly string[]=[]){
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
  locate(path:string,id:string){
    if(this.failed.includes(path))throw Error("来源读取失败，请重试");
    const key=path+"#^"+id;
    if(!this.byId.has(key))throw Error("节点已删除或移动");
    const found=this.byId.get(key);
    if(!found)throw Error(duplicateMessage(path,id,this.nodes.find(n=>nodeKey(n)===key)?.duplicateLines));
    return found;
  }
  current(node:IndexedNode){
    const found=this.locate(node.path,node.entry.id);
    if(!found||found.entry.ref.url!==node.entry.ref.url)throw Error("节点已删除、移动或更换源码，请重新选择。");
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
    return this.fields.from(node).map(row=>row.target&&!this.byId.get(nodeKey(row.target))?
      {...row,error:"目标块不唯一"}:row).sort((a,b)=>a.access.line-b.access.line);
  }
}
