import type { EditorView } from "@codemirror/view";
import { Notice } from "obsidian";
import { declaration } from "../declarations";
import { filePath, resolveIndexedNode } from "../definitions";
import { FieldAccessModal, type AccessSelection } from "../field-access-modal";
import { fieldTypeTargets } from "../field-type";
import { IndexModal } from "../index-modal";
import type { Entry } from "../outline";
import { ProofModal } from "../proof";
import { contains } from "../ranges";
import type { FunctionReader } from "../reader";
import { ReferenceCatalog } from "../reference-catalog";
import { RelationModal } from "../relation-modal";
import {RustMembersModal} from "../rust-member-modal";
import {rustNode} from "../rust-members";
import { relationIndex } from "../relations";
import type { SymbolSelection } from "../symbols";
import type { IndexedNode } from "../vault-index";
import type CodeOutlinePlugin from "../main";

type Context = Pick<CodeOutlinePlugin,
  "app" | "archives" | "archiveOnly" | "basket" | "index" | "openIndexed" | "read" |
  "reader" | "store" | "tree" | "writes" | "library">;

export function createRelations(ctx: Context) {
  function relations(view:EditorView,entry:Entry,inferred?:string,selection?:SymbolSelection|string){
    const path=filePath(view),tree=ctx.tree(view),node=tree.byId.get(entry.id);
    if(!path||!node||entry.ref.url!==node.entry.ref.url||node.entry.detail!==entry.detail){new Notice("请重新选择来源。");return;}
    const parentId=node.parent?.entry.id||"";
    if(typeof selection==="string"){
      const reader=ctx.reader;
      void ctx.index.refresh(view).then(async ({nodes,failed,conflicts})=>{
        if(!ctx.writes.unchanged(view,tree.text)||filePath(view)!==path||reader!==ctx.reader)return;
        const catalog=new ReferenceCatalog(ctx.app,nodes,failed,conflicts);
        const current=catalog.current({path,entry});
        const row=relationIndex([current],catalog).find(r=>r.record.raw===selection);
        if(!row?.target||row.error){
          new Notice(row?.error||"引用已变化，请重新选择。");
          relations(view,entry);
          return;
        }
        await ctx.openIndexed(row.target,view,reader);
      }).catch(e=>new Notice(String(e)));
      return;
    }
    new RelationModal(ctx.app,view,ctx.index,ctx.store,{path,entry},detail=>
      filePath(view)===path&&ctx.writes.commit(view,tree,()=>tree.edit(node,{...node.entry,detail,parentId}),entry.id,parentId,undefined,true),
      (target,line)=>line===undefined?ctx.openIndexed(target,view,ctx.reader):visitAccess(view,entry,target,line),
      inferred,selection,rustNode(entry)?()=>new RustMembersModal(ctx,view,{path,entry}).open():undefined).open();
  }

  let typeJumpId = 0;

  async function jumpToType(view:EditorView,entry:Entry,reader?:FunctionReader,inferred?:string){
    const path=filePath(view),doc=view.state.doc,id=++typeJumpId;
    const active=reader?.navigationGuard(),originalReader=ctx.reader;
    const current=()=>id===typeJumpId&&ctx.reader===originalReader&&(!active||active())&&
      view.dom.isConnected&&filePath(view)===path&&view.state.doc===doc;
    try{
      const snapshot=await ctx.index.refresh(view);
      if(!current())return;
      const result=await fieldTypeTargets(ctx.app,ctx.store,snapshot,{path,entry},inferred);
      if(!current())return;
      const {nodes,name}=result;
      const visit=async(target:IndexedNode)=>{
        if(!current())throw Error("来源已变化，请重新点击字段类型。");
        const dest=await resolveIndexedNode(ctx.app,target.path,target.entry.id,view);
        if(!current())return;
        if(dest.entry.ref.url!==target.entry.ref.url||dest.entry.unsafeMetadata||
           declaration(dest.entry)?.qualified!==declaration(target.entry)?.qualified)
          throw Error("类型定义已变化，请重新查找。");
        if(reader&&reader.currentEntry().id!==entry.id)reader.focusField(entry);
        (reader||ctx.read(view,entry)).openDestination(dest);
      };
      if(result.local){
        new ProofModal(ctx.app,ctx.store,result.local,"类型定义 · "+name,"同一源码文件中的声明，尚未归档。").open();
      }else if(!result.search&&!result.confirm&&nodes.length===1&&!snapshot.failed.length){
        await visit(nodes[0]);
      }else if(!nodes.length){
        new Notice(snapshot.failed.length?"索引不完整，请检查笔记后重试。":"未找到同仓库、同提交的类型定义，请先归档数据结构。");
      }else{
        const title=result.search?"查找类型定义 · "+(name||entry.title):"选择类型定义 · "+name;
        const hint=result.confirm?"已记录的关系与字段类型名称不同，请核对目标。":
          result.search?"未找到明确的定义。可修改搜索词，或先用「按源码归档」记录该版本的类型定义。":
          "请核对定义所在的文件和行号。";
        new IndexModal(ctx.app,title,async()=>({...snapshot,nodes}),visit,result.search?name:"",false,undefined,undefined,undefined,{
          header:box=>box.createDiv({cls:"co-parent-help",text:hint})
        }).open();
      }
    }catch(error){if(current())new Notice(error instanceof Error?error.message:"无法打开类型定义。");}
  }

  async function visitAccess(view:EditorView,current:Entry,target:IndexedNode,line?:number,back?:()=>void){
    const dest=await resolveIndexedNode(ctx.app,target.path,target.entry.id,view);
    if(target.entry.ref.url!==dest.entry.ref.url||target.entry.detail!==dest.entry.detail||
       declaration(target.entry)?.qualified!==declaration(dest.entry)?.qualified)
      throw Error("目标已变化，请重新查询。");
    const node=ctx.tree(dest.view).byId.get(dest.entry.id)!;
    let owner=dest.entry;
    for(let p=node.parent;p;p=p.parent){
      if(contains(p.entry.ref,dest.entry.ref)&&(p.entry.kind==="function"||declaration(p.entry)?.field==="")){
        owner=p.entry;break;
      }
    }
    const reader=ctx.reader?.view===view?ctx.reader:ctx.read(view,current);
    reader.openAccess({view:dest.view,entry:owner},dest.entry,line,back);
  }

  function fieldAccess(view:EditorView,entry:Entry,selection?:AccessSelection) {
    const path=filePath(view);
    if(!path){new Notice("请先保存来源笔记。");return;}
    const current=ctx.tree(view).byId.get(entry.id)?.entry;
    if(!current||current.ref.url!==entry.ref.url||current.detail!==entry.detail){new Notice("节点已变化，请重新选择。");return;}
    new FieldAccessModal(ctx.app,view,ctx.index,{entry:current,path},{
      excerpt:n=>{
        if(!ctx.basket.status(n).checked&&!ctx.basket.toggle(n))return;
        new Notice("已加入来源步骤 · "+n.entry.title+"，在专题注解中选择访问。");
      },
      create:(ref,done)=>ctx.archiveOnly(undefined,{ref},done),
      commit:(source,detail)=>{
        const tree=ctx.tree(view),node=tree.byId.get(entry.id);
        if(filePath(view)!==path||!node||node.entry.ref.url!==source.entry.ref.url||node.entry.detail!==source.entry.detail){
          new Notice("来源已变化，未覆盖原笔记。请重新打开关联窗口。");return false;
        }
        if(detail===node.entry.detail)return true;
        const parentId=node.parent?.entry.id||"";
        return ctx.writes.commit(view,tree,()=>tree.edit(node,{...node.entry,detail,parentId}),entry.id,parentId,undefined,true);
      },
      visit:(target,line,back)=>visitAccess(view,current,target,line,back)
    },selection).open();
  }

  return { relations, fieldAccess, jumpToType };
}
