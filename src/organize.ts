import {CodeOutlineModal} from "./modal-base";
import {App,Notice} from "obsidian";
import {fillStatusSelect,isAnalysisStatus,matchesWork,statusLabel,type WorkFilter} from "./analysis-state";
import {readState,writeState} from "./local-state";
import {noteScope} from "./reading-state";
import {IndexModal} from "./index-modal";
import {ReferenceCatalog} from "./reference-catalog";
import {searchNodes,type IndexedNode,type IndexSnapshot} from "./vault-index";
import {OutlineTree} from "./tree";
import {applyText} from "./transfer";
import {label} from "./ranges";

type Favorite={path:string;id:string;url:string};
export class Favorites {
  private key:string;
  private session?:Favorite[];
  onChange?:()=>void;
  constructor(app:App){this.key="favorites:"+noteScope(app,"nodes");}
  read():Favorite[]{
    if(this.session)return this.session.slice();
    let raw:string|undefined|null;
    try{raw=readState(window.localStorage,this.key);}
    catch{this.session=[];return [];}
    const list:unknown=JSON.parse(raw||"[]");
    if(!Array.isArray(list)||!list.every((f:unknown):f is Favorite=>!!f&&typeof f==="object"&&
      "path" in f&&typeof f.path==="string"&&"id" in f&&typeof f.id==="string"&&"url" in f&&typeof f.url==="string"))throw Error("收藏数据异常。");
    return list;
  }
  replace(old?:Favorite,node?:IndexedNode){
    const list=this.read().filter(f=>!(old&&old.path===f.path&&old.id===f.id&&old.url===f.url));
    if(node){
      if(node.shared||node.duplicateId||!node.path)throw Error("请选择有唯一块 ID 的原分析节点。");
      if(!list.some(f=>f.path===node.path&&f.id===node.entry.id&&f.url===node.entry.ref.url))
        list.push({path:node.path,id:node.entry.id,url:node.entry.ref.url});
    }
    try{
      if(this.session||!window.localStorage)throw Error();
      writeState(window.localStorage,this.key,JSON.stringify(list));
    }catch{
      new Notice("本机存储不可用，收藏更改只在本次会话有效。");
      this.session=list;
    }
    this.onChange?.();
  }
  toggle(node:IndexedNode){
    const old=this.read().find(f=>f.path===node.path&&f.id===node.entry.id&&f.url===node.entry.ref.url);
    this.replace(old,old?undefined:node);
    new Notice(old?"已取消收藏":"已收藏 · "+node.entry.title);
  }
}

export class FavoritesModal extends CodeOutlineModal {
  private live=false;
  constructor(private host:App,private favorites:Favorites,private load:()=>Promise<IndexSnapshot>,
    private visit:(n:IndexedNode)=>Promise<void>){super(host);}
  onClose(){this.live=false;this.contentEl.empty();}
  onOpen(){
    this.live=true;
    const root=this.contentEl;root.addClass("co-modal","co-index-modal");
    root.createEl("h2",{text:"收藏的分析节点"});
    const query=root.createEl("input",{type:"search",cls:"co-index-search",attr:{placeholder:"搜索笔记、路径或注释"}});
    const filter=root.createEl("select",{attr:{"aria-label":"筛选分析状态"}});
    fillStatusSelect(filter);
    filter.createEl("option",{text:"待处理"}).value="pending";
    filter.createEl("option",{text:"全部收藏"}).value="all";filter.value="all";
    const list=root.createDiv("co-index-results");
    let snapshot:IndexSnapshot;
    const render=()=>{
      if(!this.live||!snapshot)return;
      list.empty();
      const catalog=new ReferenceCatalog(this.host,snapshot.nodes,snapshot.failed);
      for(const f of this.favorites.read()){
        let node:IndexedNode|undefined,error="";
        try{
          const found=catalog.locate(f.path,f.id);
          if(found.entry.ref.url!==f.url)throw Error("源码位置已变化");
          node=found;
        }catch(e){error=String(e);}
        if(node&&(!searchNodes([node],query.value).length||!matchesWork(node.entry,(filter.value||"unset") as WorkFilter,node.linkError)))continue;
        const row=list.createDiv("co-index-result-row");
        const item=row.createEl("button",{cls:"co-index-result",text:node?
          [node.entry.title,statusLabel(node.entry.status),node.path,node.entry.note].filter(Boolean).join(" · "):f.path+"#^"+f.id+" · "+error});
        item.disabled=!node;
        item.title=f.url;
        item.onclick=()=>void this.visit(node!).then(()=>this.close(),e=>new Notice(String(e)));
        if(!node)row.createEl("button",{text:"修复"}).onclick=()=>{
          new IndexModal(this.host,"重新选择收藏目标",this.load,async target=>{
            const fresh=await this.load();
            const current=new ReferenceCatalog(this.host,fresh.nodes,fresh.failed).current(target);
            this.favorites.replace(f,current);snapshot=fresh;render();
          },f.url).open();
        };
        row.createEl("button",{text:"移除"}).onclick=()=>{
          try{this.favorites.replace(f);render();}catch(e){new Notice(String(e));}
        };
      }
      if(!list.children.length)list.createDiv({text:"没有匹配的收藏。可在节点的更多操作中收藏分析。"});
    };
    query.oninput=filter.onchange=render;
    void this.load().then(s=>{snapshot=s;render();}).catch(e=>new Notice(String(e)));
  }
}

// Simulate moves against the preceding result. Only the final, validated
// transaction reaches CodeMirror, so one undo restores every selected node.
export function batchEdit(tree:OutlineTree,ids:Set<string>,status:string,parent:string){
  const selected=tree.nodes.filter(n=>ids.has(n.entry.id));
  if(!ids.size||ids.size!==selected.length||tree.nodes.length!==tree.byId.size)throw Error("请检查选区和重复块 ID。");
  if(status!=="keep"&&status!==""&&!isAnalysisStatus(status))throw Error("无效状态。");
  const parents=new Map<string,string>();
  const updates=selected.flatMap(n=>{
    const parentId=n.parent?.entry.id||"";
    parents.set(n.entry.id,parentId);
    return status==="keep"?[]:tree.edit(n,{...n.entry,parentId,status:isAnalysisStatus(status)?status:undefined});
  });
  if(parent==="keep")return {changes:updates,parents};
  const roots=selected.filter(n=>{
    for(let p=n.parent;p;p=p.parent)if(ids.has(p.entry.id))return false;
    return true;
  });
  const target=tree.byId.get(parent);
  if(parent&&!target||roots.some(n=>n.block!==roots[0].block||target&&
    (target.block!==n.block||target.index>=n.index&&target.index<=n.index+n.count)))throw Error("只能在同一大纲中整理层级，不能移入自身或后代。");
  let updated=new OutlineTree(applyText(tree.text,updates));
  for(const root of roots){
    const n=updated.byId.get(root.entry.id)!;
    const edits=updated.edit(n,{...n.entry,parentId:parent,placement:{at:"last"}});
    const next=new OutlineTree(applyText(updated.text,edits));
    updated.verifyProtected(next,{intermediate:true});updated=next;
    parents.set(n.entry.id,parent);
  }
  tree.verifyProtected(updated);
  const group=tree.nodes.filter(n=>n.block===roots[0].block);
  const from=group[0].entry.from,to=group.at(-1)!.entry.to;
  if(!updated.text.startsWith(tree.text.slice(0,from))||!updated.text.endsWith(tree.text.slice(to)))throw Error("移动会影响其他大纲。");
  return {changes:[{from,to,insert:updated.text.slice(from,updated.text.length-(tree.text.length-to))}],parents};
}

export class BatchModal extends CodeOutlineModal{
  constructor(app:App,private tree:OutlineTree,private apply:(plan:ReturnType<typeof batchEdit>)=>boolean){super(app);}
  onClose(){this.contentEl.empty();}
  onOpen(){
    const root=this.contentEl;root.addClass("co-modal","co-access-modal");
    root.createEl("h2",{text:"批量整理本篇节点"});
    const options=root.createDiv("co-access-bar");
    const status=options.createEl("label",{text:"状态"}).createEl("select",{cls:"co-batch-status"});
    fillStatusSelect(status);
    status.createEl("option",{text:"保持原状态"}).value="keep";status.value="keep";
    const parent=options.createEl("label",{text:"移至末尾"}).createEl("select",{cls:"co-batch-parent"});
    parent.createEl("option",{text:"保持原层级"}).value="keep";
    parent.createEl("option",{text:"大纲顶层"}).value="";
    for(const n of this.tree.parents())parent.createEl("option",{text:n.path+" · "+label(n.ref)}).value=n.id;
    const ids=new Set<string>();
    const apply=root.createEl("button",{text:"应用",cls:"mod-cta co-batch-apply"});
    root.createDiv({cls:"co-parent-help",text:"状态只改勾选项。移动时保留子树和所选节点的相对顺序。可一次撤销。"});
    const list=root.createDiv("co-index-results");
    for(const n of this.tree.nodes){
      const row=list.createEl("label",{cls:"co-batch-row"});
      row.style.paddingLeft=Math.min(10,n.depth)+"em";
      const check=row.createEl("input",{type:"checkbox",value:n.entry.id});
      row.createSpan({text:n.entry.title+" · "+label(n.entry.ref)+" · "+statusLabel(n.entry.status)});
      check.onchange=()=>{
        if(check.checked)ids.add(n.entry.id);else ids.delete(n.entry.id);
        apply.textContent="应用 · "+ids.size;
      };
    }
    apply.onclick=()=>{
      try{
        if(status.value==="keep"&&parent.value==="keep")throw Error("请选择状态或目标层级。");
        const plan=batchEdit(this.tree,ids,status.value,parent.value);
        if(this.apply(plan))this.close();
      }catch(e){new Notice(String(e));}
    };
  }
}
