import {addCardMembers,showCardDetails,drawingView} from "../excalidraw-card";
import {MethodOrganizationModal} from "../method-organization-modal";
import type { EditorView } from "@codemirror/view";
import { MarkdownView, Notice } from "obsidian";
import { filePath, resolveIndexedNode } from "../definitions";
import { previewReferences } from "../excerpt-modal";
import { IndexModal } from "../index-modal";
import { BrokenLinksModal } from "../link-report";
import { BatchModal, FavoritesModal } from "../organize";
import { RustTitleMigration } from "../rust-title-migration";
import { allRows } from "../outline";
import { lastReading, readingState } from "../reading-state";
import { noteReferences } from "../reference-canvas";
import { ReferenceCatalog } from "../reference-catalog";
import { insertReference } from "../reference-insert";
import { insertFlowCitation } from "../flow-citation-modal";
import type { IndexedNode } from "../vault-index";
import type CodeOutlinePlugin from "../main";

type Context = Pick<CodeOutlinePlugin,
  "add" | "addCommand" | "addRibbonIcon" | "app" | "archiveOnly" | "bridge" |
  "favorites" | "forms" | "index" | "library" | "linkDefinition" | "nodes" |
  "noteLinks" | "openIndexed" | "overview" | "read" | "reader" |
  "registerEvent" | "store" | "transfers" | "tree" | "writes">;

export function registerCommands(ctx: Context) {
  const active = () => {
    const md = ctx.app.workspace.getActiveViewOfType(MarkdownView);
    const view = md && (md.editor as unknown as { cm?: EditorView }).cm;
    if (!view) { new Notice("请先打开 Markdown 笔记"); return; }
    if (md?.getMode() !== "source" || view.state.readOnly) { new Notice("请先切换到编辑视图"); return; }
    return view;
  };

  function drawingCommand(id:string,name:string,run:()=>Promise<void>){
    ctx.addCommand({id,name,checkCallback:checking=>{
      if(!drawingView(ctx.app))return false;
      if(!checking)void run().catch(e=>new Notice(e instanceof Error?e.message:String(e)));
      return true;
    }});
  }
  drawingCommand("excalidraw-card-details","查看 Excalidraw 卡片详情",()=>
    showCardDetails(ctx.app,ctx.index,ctx.store,node=>ctx.openIndexed(node)));
  drawingCommand("excalidraw-card-add-members","为 Excalidraw 卡片添加成员",()=>addCardMembers(ctx.app,ctx.index));
  ctx.addCommand({id:"read-note-links",name:"阅读本篇源码引用",callback:()=>{
    const view=active();if(view)ctx.noteLinks(view);
  }});
  ctx.addCommand({id:"archive-source",name:"按源码归档",callback:()=>{
    const md=ctx.app.workspace.getActiveViewOfType(MarkdownView);
    const view=md?.getMode()==="source"?(md.editor as unknown as {cm?:EditorView}).cm:undefined;
    ctx.archiveOnly(view);
  }});
  ctx.addCommand({id:"insert-reference",name:"插入源码引用",callback:()=>{
    const view=active();if(view)insertReference(ctx.app,ctx.index,view,active);
  }});
  ctx.addCommand({id:"insert-flow-citation",name:"插入流程引用",callback:()=>{
    const view=active();if(view)insertFlowCitation(ctx.app,ctx.index,view);
  }});

  const fromReferences=(selectionOnly=false)=>{
    const view=active();if(!view)return;
    const {doc,selection}=view.state,path=filePath(view);
    if(!path||selection.ranges.length!==1){new Notice("请在一篇笔记中选择一段正文。");return;}
    const range=selection.main;
    if(selectionOnly&&range.empty){new Notice("选区已变化，请重新选择。");return;}
    const notes:(string|undefined)[]=[];
    let links:string[];
    try{links=noteReferences(doc.toString(),range.empty?0:range.from,range.empty?doc.length:range.to,path,notes);}
    catch(e){new Notice(String(e));return;}
    void previewReferences(ctx.app,path,links,async()=>{
      const snapshot=await ctx.index.refresh(view);
      if(!view.dom.isConnected||filePath(view)!==path||!view.state.doc.eq(doc))throw Error("笔记已变化，请重新选择引用。");
      return new ReferenceCatalog(ctx.app,snapshot.nodes);
    },notes);
  };
  ctx.addCommand({id:"references-to-canvas",name:"从笔记引用生成白板流程图",callback:()=>fromReferences()});
  ctx.registerEvent(ctx.app.workspace.on("editor-menu",(menu,editor)=>{
    if(editor.somethingSelected()&&editor.getSelection().includes("#^co-"))
      menu.addItem(item=>item.setTitle("从选中引用生成白板流程图").setIcon("workflow").onClick(()=>fromReferences(true)));
  }));

  const open = () => { const view = active(); if (view) ctx.add(view); };
  for (const [id, name, action] of [
    ["collapse-source", "收起全部源码", "hideSource"],
    ["collapse-tree", "折叠到顶层", "fold"],
    ["expand-tree", "展开全部层级", "expand"],
    ["show-details", "显示全部详细注释", "details"],
    ["hide-details", "收起全部详细注释", "hideDetails"]
  ] as const) {
    ctx.addCommand({ id, name, callback: () => active()?.dispatch({effects: allRows.of(action)}) });
  }
  ctx.addCommand({id:"check-format",name:"检查笔记格式版本",callback:()=>{
    const view=active();
    if (view) new Notice(ctx.tree(view).formatReport(),10000);
  }});

  const openReader=(resume:boolean)=>{
    const view=active();if(!view)return;
    const tree=ctx.tree(view);
    const pos=view.state.selection.main.head;
    const last=resume && readingState(ctx.app,view).last();
    const previous=last && tree.byId.get(last);
    if(last && !previous) new Notice("上次阅读的节点已移除，回到光标附近。");
    const node=previous || tree.nodes.find(n=>n.entry.from<=pos && n.entry.to>=pos) ||
      tree.nodes.find(n=>n.entry.from>=pos) || tree.nodes.at(-1);
    if(node)ctx.read(view,node.entry);else new Notice("请先添加源码节点。");
  };

  const search=(pending:boolean)=>{
    const md=ctx.app.workspace.getActiveViewOfType(MarkdownView);
    const view=(md?.editor as unknown as {cm?:EditorView})?.cm;
    const title=(pending?"全局分析进度":"全库源码节点搜索")+(ctx.library.version?" · "+ctx.library.version.slice(-40,-32):"");
    const resolve=async(node:IndexedNode)=>{
      const dest=await resolveIndexedNode(ctx.app,node.path,node.entry.id,view);
      if(dest.entry.ref.url!==node.entry.ref.url)throw Error("源码节点已变化，请重新搜索。");
      return dest;
    };
    new IndexModal(ctx.app,title,()=>ctx.library.reading(view),node=>ctx.openIndexed(node,view),"",false,
      pending?"pending":"all",async(node,refresh)=>{
        const dest=await resolve(node);ctx.forms.changeStatus(dest.view,dest.entry,refresh);
      },undefined,{
        header:(root,refresh)=>{
          root.createEl("button",{text:"检查全库失效引用"}).onclick=()=>new BrokenLinksModal(ctx.app,ctx.index,refresh).open();
        },
        repair:async(node,refresh)=>{
          const dest=await resolve(node);ctx.linkDefinition(dest.view,dest.entry,refresh);
        }
      }).open();
  };

  ctx.addCommand({id:"favorites",name:"查看收藏的分析节点",callback:()=>{
    const reader=ctx.reader;
    new FavoritesModal(ctx.app,ctx.favorites,()=>ctx.index.refresh(reader?.view),node=>ctx.openIndexed(node,reader?.view,reader)).open();
  }});
  ctx.addCommand({id:"organize-rust-methods",name:"按所属 Class 整理 Rust 方法",callback:()=>{
    const view=ctx.reader?.view??active();if(!view)return;
    const tree=ctx.tree(view);
    new MethodOrganizationModal(ctx.app,view,ctx.store,ctx.transfers,plan=>{
      const [id,parent]=plan.parents.entries().next().value!;
      return ctx.writes.commit(view,tree,()=>plan.edits[0].changes,id,parent,undefined,true,plan.parents,undefined,plan.rustMembers);
    },()=>{ctx.index.clear();ctx.library.changed();}).open();
  }});
  ctx.addCommand({id:"qualify-rust-titles",name:"补全本篇 Rust 节点标题",callback:()=>{
    const view=ctx.reader?.view??active();if(!view)return;
    const tree=ctx.tree(view),path=filePath(view);
    new RustTitleMigration(ctx.app,ctx.store,tree,selected=>{
      if(filePath(view)!==path)throw Error("笔记已切换，请重新打开。");
      if(!selected.length)return false;
      const {node}=selected[0];
      return ctx.writes.commit(view,tree,()=>selected.flatMap(({node,title})=>
        tree.edit(node,{...node.entry,title,parentId:node.parent?.entry.id||""})),
        node.entry.id,node.parent?.entry.id||"",undefined,true);
    }).open();
  }});
  ctx.addCommand({id:"batch-organize",name:"批量整理本篇节点",callback:()=>{
    const view=ctx.reader?.view??active();if(!view)return;
    const tree=ctx.tree(view),path=filePath(view);
    new BatchModal(ctx.app,tree,({changes,parents})=>{
      const [id,parent]=parents.entries().next().value!;
      if(filePath(view)!==path)throw Error("来源已切换，请重新选择。");
      return ctx.writes.commit(view,tree,()=>changes,id,parent,undefined,true,parents);
    }).open();
  }});

  ctx.addCommand({id:"search-index",name:"全库源码节点搜索",callback:()=>search(false)});
  ctx.addCommand({id:"analysis-queue",name:"全局待分析与疑问列表",callback:()=>search(true)});
  ctx.addCommand({id:"rebuild-index",name:"重建全库源码索引",callback:()=>{
    ctx.index.clear();ctx.bridge.changed();ctx.library.changed();
    void ctx.index.refresh().then(s=>new Notice(`已索引 ${s.nodes.length} 个源码节点${s.failed.length?`，${s.failed.length} 篇读取失败`:""}`),()=>new Notice("索引重建失败"));
  }});

  ctx.addCommand({id:"transfer-subtree",name:"复制或移动当前源码子树到其他笔记",callback:()=>{
    const view=active();if(!view)return;
    const pos=view.state.selection.main.head;
    const node=ctx.tree(view).nodes.find(n=>n.entry.from<=pos && pos<=n.entry.to);
    if(!node){new Notice("请将光标放在源码节点上，或使用节点的右键菜单。");return;}
    ctx.nodes.transfer(view,node.entry);
  }});
  ctx.addCommand({id:"migrate-file",name:"按源码文件批量迁移分析",callback:()=>{
    const view=active();if(!view)return;
    const pos=view.state.selection.main.head;
    ctx.nodes.migrateFile(view,ctx.tree(view).nodes.find(n=>n.entry.from<=pos&&pos<=n.entry.to)?.entry);
  }});
  ctx.addCommand({id:"compare-version",name:"对比源码版本并迁移分析",callback:()=>{
    const view=active();if(!view)return;
    const pos=view.state.selection.main.head,node=ctx.tree(view).nodes.find(n=>n.entry.from<=pos&&pos<=n.entry.to);
    if(node)ctx.nodes.version(view,node.entry);else new Notice("请将光标放在源码节点上，或使用节点的版本对比按钮。");
  }});
  ctx.addCommand({id:"recover-transfer",name:"恢复上次跨笔记转移",callback:()=>{
    void ctx.transfers.recover().then(result=>{ctx.index.clear();new Notice(result.message+(result.pending.length?"；待恢复笔记："+result.pending.map(e=>e.path).join("、"):""),10000);},e=>new Notice(e instanceof Error?e.message:String(e),10000));
  }});

  ctx.addCommand({id:"analysis-map",name:"打开分析目录与调用关系",callback:()=>{
    if(ctx.reader)return ctx.overview(ctx.reader.view,ctx.reader.currentEntry());
    const view=active();if(!view)return;
    const pos=view.state.selection.main.head,nodes=ctx.tree(view).nodes;
    const selected=nodes.find(n=>n.entry.to>=pos)??nodes.at(-1);
    ctx.overview(view,selected?.entry);
  }});
  ctx.addCommand({id:"function-reader",name:"进入函数阅读",callback:()=>openReader(false)});
  ctx.addCommand({id:"resume-reader",name:"继续上次函数阅读",callback:()=>openReader(true)});
  ctx.addCommand({id:"resume-vault-reader",name:"继续全库上次阅读",callback:async()=>{
    const last=lastReading(ctx.app);
    if(!last){new Notice("本库暂无阅读记录。");return;}
    const previous=ctx.reader;
    try{
      const dest=await resolveIndexedNode(ctx.app,last.path,last.id);
      if(ctx.reader!==previous)return;
      if(dest.entry.ref.url!==last.url)throw Error("上次阅读的源码已变化，请重新选择。");
      ctx.read(dest.view,dest.entry);
    }catch(e){new Notice(String(e));}
  }});

  ctx.addRibbonIcon("list-tree", "添加源码", open);
  ctx.addCommand({ id: "add-source", name: "添加源码", callback: open });
  ctx.addCommand({ id: "clear-source-cache", name: "清除源码缓存", callback: () => {
    void ctx.store.clear().then(() => new Notice("源码缓存已清除"), () => new Notice("本地缓存清除失败，请重试"));
  } });
}
