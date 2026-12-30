import { EditorView } from "@codemirror/view";
import { editorLivePreviewField, MarkdownView, Notice } from "obsidian";
import { TreeState } from "../call-tree";
import { declaration } from "../declarations";
import { editorForFile, filePath, resolveIndexedNode } from "../definitions";
import { checkBlockId } from "../formats";
import type { EntryVisit } from "../entry-paths";
import { IndexModal } from "../index-modal";
import { locateRow, type Entry } from "../outline";
import { contains } from "../ranges";
import { FunctionReader } from "../reader";
import { ReadingMap } from "../reading-map";
import { ReferenceCatalog } from "../reference-catalog";
import { copyCard } from "../reference-insert";
import { withReuse } from "../reuse";
import { SharedReader } from "../shared-reader";
import type { IndexedNode } from "../vault-index";
import type CodeOutlinePlugin from "../main";

type Context = Pick<CodeOutlinePlugin,
  "app" | "compose" | "basket" | "edit" | "favorites" | "fieldAccess" | "fields" |
  "forms" | "index" | "library" | "linkDefinition" | "nodes" | "openBasket" |
  "orders" | "reader" | "references" | "relations" | "remove" | "store" |
  "tree" | "writes">;

export function createReading(ctx: Context) {
  function original(node:IndexedNode,action:"read"|"source"|"edit"|"link"){
    if(action==="read")return void openIndexed(node,ctx.reader?.view,ctx.reader).catch(e=>new Notice(String(e)));
    const reader=ctx.reader;
    const valid=action==="source"?reader?.navigationGuard():undefined;
    void resolveIndexedNode(ctx.app,node.path,node.entry.id,reader?.view).then(dest=>{
      if(node.shared||dest.entry.ref.url!==node.entry.ref.url)throw Error("目标已变化，请重新展开。");
      if(action==="source"){
        if(reader!==ctx.reader||valid&&!valid())return;
        const {view,entry}=dest;
        if(entry.kind!==node.entry.kind||entry.rustMethod!==node.entry.rustMethod||entry.unsafeMetadata)
          throw Error("目标已变化，请重新展开。");
        // The book beside a call reads its caller, even when the callee is expanded.
        let owner=entry;
        if(entry.kind!=="function"){
          const tree=ctx.tree(view);
          for(let p=tree.byId.get(entry.id)?.parent;p;p=p.parent){
            if(p.entry.kind!=="function"||!contains(p.entry.ref,entry.ref))continue;
            checkBlockId(tree.text,node.path,p.entry.id);
            owner=p.entry;
            break;
          }
        }
        if(reader)reader.openAccess({view,entry:owner},entry,entry.ref.start);
        else read(view,owner).focusSource(entry,entry.ref.start);
        return;
      }
      if(action==="edit")ctx.edit(dest.view,dest.entry);
      else ctx.linkDefinition(dest.view,dest.entry);
    }).catch(e=>new Notice(String(e)));
  }
  function read(view:EditorView,entry:Entry):FunctionReader {
    const field=declaration(entry);
    const parent=field?.field?ctx.tree(view).byId.get(entry.id)?.parent?.entry:undefined;
    const owner=parent&&declaration(parent)?.qualified===field?.name&&contains(parent.ref,entry.ref)?parent:entry;
    if(ctx.reader?.isSelecting()){
      ctx.reader.openDestination({view,entry:owner});
      if(owner!==entry)ctx.reader.focusField(entry);
      return ctx.reader;
    }
    ctx.reader?.close();
    const reader:FunctionReader=new FunctionReader(ctx.app,view,ctx.store,owner,{
      library:ctx.library,saveFlow:()=>ctx.compose("path"),entries:ctx.library.entries,orders:ctx.orders,excerpts:{original,basket:ctx.basket,open:ctx.openBasket},
      group:(fields,name)=>{
        const view=reader.view,tree=ctx.tree(view);
        const parentId=tree.byId.get(fields[0].id)?.parent?.entry.id;
        if(!parentId)return false;
        return ctx.writes.commit(view,tree,()=>fields.flatMap(e=>{
          const n=tree.byId.get(e.id);
          if(!n||n.parent?.entry.id!==parentId||!declaration(n.entry)?.field||n.entry.ref.url!==e.ref.url)
            throw Error("字段归属已变化，请重新打开分组。");
          return tree.edit(n,{...n.entry,fieldGroup:name,parentId});
        }),fields[0].id,parentId,undefined,true);
      },
      favorite:entry=>void favorite(reader.view,entry),
      relations:(entry,inferred,selection)=>ctx.relations(reader.view,entry,inferred,selection),
      access:(entry,selection)=>ctx.fieldAccess(reader.view,entry,selection),
      typeJump:(entry,type)=>void ctx.fields.jumpToType(reader.view,entry,reader,type),
      visited:(view,entry)=>ctx.library.remember({path:filePath(view),entry}),
      link:target=>ctx.linkDefinition(reader.view,target),
      references:target=>ctx.references(reader.view,target),
      status:target=>ctx.forms.changeStatus(reader.view,target),
      version:target=>ctx.nodes.version(reader.view,target),
      chooseComparison:()=>chooseComparison(reader),
      overview:entry=>overview(reader.view,entry),
      compareEdit:(view,target)=>ctx.edit(view,target),
      compareStatus:(view,target)=>ctx.forms.changeStatus(view,target),
      compareAnnotate:(view,target,line,text)=>ctx.forms.annotate(view,target,line,text),
      compareApply:(view,target,draft,more)=>ctx.forms.fromSelection(view,target,draft,more,commit=>commit()),
      edit:target=>ctx.edit(reader.view,target),
      remove:target=>ctx.remove(reader.view,target),
      annotate:(owner,line,text)=>ctx.forms.annotate(reader.view,owner,line,text),
      apply:(owner,draft,more)=>ctx.forms.fromSelection(reader.view,owner,draft,more,commit=>commit()),
      closed:()=>{if(ctx.reader===reader)ctx.reader=undefined;},
    });
    ctx.reader=reader;reader.open();
    if(owner!==entry)reader.focusField(entry);
    return reader;
  }

  function chooseComparison(reader:FunctionReader) {
    new IndexModal(ctx.app,"选择对照源码节点",()=>ctx.index.refresh(reader.view),async node=>{
      const dest=await resolveIndexedNode(ctx.app,node.path,node.entry.id,reader.view);
      if(dest.entry.ref.url!==node.entry.ref.url)throw Error("源码节点已变化，请重新选择。");
      if(ctx.reader!==reader)throw Error("原阅读窗口已关闭。");
      reader.openComparison(dest);
    }).open();
  }

  function shared(view:EditorView,id:string,sha:string,url?:string){
    const path=filePath(view);
    const snapshot=withReuse({nodes:ctx.tree(view).nodes.map(({entry})=>({entry,path})),failed:[]});
    const selected=snapshot.nodes.find(n=>n.shared&&n.entry.id===id&&n.entry.ref.sha===sha);
    if(!selected||url&&selected.entry.ref.url!==url){new Notice("共享版本已变化，请重新查找。");return;}
    const nodes=snapshot.nodes.filter(n=>n.shared?.root===selected.shared!.root&&n.entry.ref.sha===sha);
    ctx.library.remember(selected);
    new SharedReader(ctx.app,ctx.store,nodes,id,(node,copy)=>{
      const entry=ctx.tree(view).byId.get(node.entry.id)?.entry;
      if(!view.dom.isConnected||path!==filePath(view)||!entry||entry.ref.url!==node.shared?.origin.url){
        new Notice("原分析已变化，请重新打开。");return;
      }
      if(copy)return void copyCard({path,entry});
      read(view,entry);
    }).open();
  }

  async function visitEntry({node,route,line,action,valid,target}:EntryVisit){
    const reader=ctx.reader;
    const dest=await resolveIndexedNode(ctx.app,node.path,node.entry.id,reader?.view);
    if(!valid())return;
    if(ctx.reader!==reader||dest.entry.ref.url!==node.entry.ref.url||dest.entry.kind!==node.entry.kind||dest.entry.rustMethod!==node.entry.rustMethod)
      throw Error("阅读窗口或节点已变化，请刷新。");
    if(action==="tree"){
      const state=new TreeState();state.center=node;state.dir="in";
      return overview(dest.view,dest.entry,state);
    }
    if(action==="link")return ctx.linkDefinition(dest.view,dest.entry);
    // A route line focuses the site inside its caller. Making the site the
    // outline root would also prevent merging it with its nested definition.
    let root=dest.entry;
    const field=declaration(dest.entry);
    if(field?.field&&!route){
      const parent=ctx.tree(dest.view).byId.get(dest.entry.id)?.parent?.entry;
      if(parent&&declaration(parent)?.qualified===field.name&&contains(parent.ref,dest.entry.ref))root=parent;
    }
    if(route&&line!==undefined&&node.entry.kind==="call"){
      const edges=route.selected?[...route.edges,route.selected]:route.edges;
      const from=edges.find(e=>e.site.path===node.path&&e.site.entry.id===node.entry.id)?.from;
      if(from?.entry.kind==="function"){
        let owner=ctx.tree(dest.view).byId.get(dest.entry.id)?.parent;
        while(owner&&owner.entry.kind!=="function")owner=owner.parent;
        if(!owner||owner.entry.id!==from.entry.id||owner.entry.ref.url!==from.entry.ref.url||
           !contains(owner.entry.ref,dest.entry.ref))throw Error("调用归属已变化，请重新选择路径。");
        root=owner.entry;
      }
    }
    const active=reader??read(dest.view,root);
    const same=reader&&reader.view===dest.view&&reader.currentEntry().id===dest.entry.id&&line===undefined;
    if(reader&&!same)reader.openDestination({view:dest.view,entry:root},undefined,true);
    active.selectRoute(route,target,line,same?undefined:dest.entry);
  }

  async function locateOutline(node:IndexedNode,valid:()=>boolean) {
    const {workspace,vault}=ctx.app;
    const file=vault.getFileByPath(node.path);
    if(!file||file.extension!=="md")throw Error("笔记已移动或删除，请重新搜索。");
    const active=workspace.getActiveViewOfType(MarkdownView);
    const current=active?.getMode()==="source"?(active.editor as {cm?:EditorView}).cm:undefined;
    const view=await editorForFile(ctx.app,file,current);
    if(!valid())return;
    const leaf=workspace.getLeavesOfType("markdown").find(l=>
      (l.view as {editor?:{cm?:EditorView}}).editor?.cm===view);
    if(!leaf)throw Error("目标笔记已关闭，请重新打开。");
    await workspace.revealLeaf(leaf);
    if(!valid())return;

    // Opening a tab may have changed the live document or its offsets.
    if(!view.dom.isConnected||filePath(view)!==node.path)throw Error("笔记已切换，请重新搜索。");
    checkBlockId(view.state.doc.toString(),node.path,node.entry.id);
    const target=ctx.tree(view).byId.get(node.entry.id);
    if(!target||target.entry.ref.url!==node.entry.ref.url||target.entry.kind!==node.entry.kind||
       target.entry.rustMethod!==node.entry.rustMethod)throw Error("源码节点已变化，请重新搜索。");
    const {entry}=target;
    const scroll=EditorView.scrollIntoView(entry.from,{y:"center"});
    if(view.state.field(editorLivePreviewField,false)){
      const ids=[entry.id];
      for(let parent=target.parent;parent;parent=parent.parent)ids.push(parent.entry.id);
      view.dispatch({effects:[locateRow.of(ids),scroll]});
      // A callout can be one tall CodeMirror widget containing many rows.
      view.requestMeasure({
        read:()=>view.dom.querySelector<HTMLElement>(".co-located > .co-body > .co-row"),
        write:row=>{if(valid())row?.scrollIntoView?.({block:"nearest"});}
      });
    }else{
      view.dispatch({selection:{anchor:entry.from},effects:scroll});
    }
    ctx.library.remember({path:node.path,entry});
  }

  async function openIndexed(node:IndexedNode,source?:EditorView,within?:FunctionReader) {
    const destination=await resolveIndexedNode(ctx.app,node.path,node.entry.id,source);
    if(node.shared)return shared(destination.view,node.entry.id,node.entry.ref.sha,node.entry.ref.url);
    if(destination.entry.ref.url!==node.entry.ref.url||destination.entry.kind!==node.entry.kind||destination.entry.rustMethod!==node.entry.rustMethod)throw Error("源码节点已变化，请重新搜索。");
    if(within && ctx.reader===within)within.openDestination(destination);
    else read(destination.view,destination.entry);
  }

  function overview(view:EditorView,current?:Entry,state?:TreeState){
    const reader=ctx.reader;
    new ReadingMap(ctx.app,view,ctx.index,current,async (node,line,restore)=>{
      const dest=await resolveIndexedNode(ctx.app,node.path,node.entry.id,view);
      if(ctx.reader!==reader||dest.entry.ref.url!==node.entry.ref.url)
        throw Error("阅读窗口或源码已变化，请重新打开目录。");
      if(line||restore){
        const active=reader||read(dest.view,dest.entry);
        active.openAccess(dest,dest.entry,line,()=>overview(view,current,restore));
      }else if(reader)reader.openSection(dest);
      else read(dest.view,dest.entry);
    },ctx.store,state).open();
  }

  async function favorite(view:EditorView,entry:Entry){
    try{
      const path=filePath(view),snapshot=await ctx.index.refresh(view);
      const node=new ReferenceCatalog(ctx.app,snapshot.nodes,snapshot.failed).current({path,entry});
      ctx.favorites.toggle(node);
    }catch(e){new Notice(String(e));}
  }

  return { original, read, shared, visitEntry, locateOutline, openIndexed, overview, favorite };
}
