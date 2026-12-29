import {localTitle,sameFunctionTitle} from "./rust-titles";
import {Sharing} from "./share-modal";
import {flowOrigin} from "./share-selection";
import type {SymbolSelection} from "./symbols";
import {TreeState} from "./call-tree";
import type {EntryVisit} from "./entry-paths";
import {EDITOR_VIEW,editorView} from "./editor-window";
import {ANNOTATION_VIEW,annotationView} from "./annotation-window";
import {CandidateReview} from "./candidate-review";
import {hasDispatch,relationIndex} from "./relations";
import {BatchModal,Favorites,FavoritesModal} from "./organize";
import {RelationModal} from "./relation-modal";
import {LocalGit,GitSettings} from "./local-git";
import {ReadingMap} from "./reading-map";
import {BrokenLinksModal,linkLocation} from "./link-report";
import {inProse,verifyLinkInsert} from "./reference-boundary";
import {ExcerptBasket} from "./excerpt-basket";
import type {Choice} from "./excerpt";
import {ExcerptModal,previewReferences} from "./excerpt-modal";
import {noteReferences} from "./reference-canvas";
import {ReferenceCatalog} from "./reference-catalog";
import {ReferenceView} from "./reference-view";
import {basketTarget,copyCard,insertReference} from "./reference-insert";
import {proseEditor} from "./field-access";
import {fieldTypeTargets} from "./field-type";
import {ProofModal} from "./proof";
import {FieldAccessModal,type AccessSelection} from "./field-access-modal";
import {FileVersionModal} from "./file-version-modal";
import {SharedReader} from "./shared-reader";
import {withReuse} from "./reuse";
import {KNOWLEDGE_VIEW,KnowledgeLibrary} from "./knowledge";
import {EditorBridge} from "./editor-bridge";
import {GroupModal,LinkReader} from "./note-links";
import {localFunctions} from "./structure";
import {fileRange} from "./ranges";
import {ArchiveService,archiveNotice,retryLink,type ArchiveContext} from "./archive-service";
import {archiveEdit,blockLink,enclosing,inspectArchive,type ArchiveChoice} from "./archive";
import {declaration,declarationMarker,hasDeclaration} from "./declarations";
import {PromoteFieldModal} from "./declaration-picker";
import {lastReading,noteScope,readingState} from "./reading-state";
import { VersionModal } from "./version-modal";
import { versionCopy } from "./version-copy";
import { OrderControls, OrderRequest } from "./order";
import { DefinitionModal, filePath, resolveIndexedNode } from "./definitions";
import {coversCall} from "./definition-search";
import { sourceMatches,VaultIndex, definitionNode, identicalRange, type IndexedNode } from "./vault-index";
import { IndexModal } from "./index-modal";
import { TransferService } from "./transfer-service";
import { SplitOutlineModal, type SplitContext } from "./split-outline";
import { TransferModal } from "./transfer-modal";
import { FunctionReader } from "./reader";
import { editorLivePreviewField, MarkdownView, Notice, Plugin } from "obsidian";
import { EditorView } from "@codemirror/view";
import { Transaction } from "@codemirror/state";
import { isolateHistory } from "@codemirror/commands";
import { allRows, Entry, literalLines, outlineExtension, revealParents } from "./outline";
import { OutlineTree, Placement } from "./tree";
import { contains, expanded, RangeDraft, sameFile } from "./ranges";
import { DeleteModal, OutlineModal, OutlineTitleModal, StatusModal, FormValue } from "./modal";
import { parseRef, SourceStore, type Ref } from "./source";

function freshId(used: ReadonlyMap<string, unknown>): string {
  let id: string;
  do {
    const bytes = new Uint8Array(6);
    if (typeof crypto !== "undefined" && crypto.getRandomValues) crypto.getRandomValues(bytes);
    else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    id = "co-" + Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
  } while (used.has(id));
  return id;
}

export default class CodeOutlinePlugin extends Plugin {
  private refs!:ReferenceView;
  private reader?:FunctionReader;
  private basket!:ExcerptBasket;
  private sharing!:Sharing;
  private basketModal?:ExcerptModal;
  private noteRevision=0;
  private openBasket=(focus?:Choice)=>{
    if(this.basketModal)return;
    const reader=this.reader;
    const target=basketTarget(this.app,!!reader);
    const load=async()=>{
      // The index may await closed files after capturing live editors.
      const revision=this.noteRevision;
      const snapshot=await this.index.refresh(reader?.view??target.view);
      if(revision!==this.noteRevision)throw Error("读取期间笔记已变化，请重新校验。");
      return new ReferenceCatalog(this.app,snapshot.nodes,snapshot.failed);
    };
    this.basketModal=new ExcerptModal(this.app,this.basket,load,()=>{this.basketModal=undefined;},
      {index:this.index,target,focus,share:choices=>this.sharing.open({type:'basket',choices},reader?.view??target.view),finishReader:()=>reader?.shutdown()});
    this.basketModal.open();
  };
  private orders!:OrderControls;
  private store = new SourceStore();
  private index!:VaultIndex;
  private transfers!:TransferService;
  private archives!:ArchiveService;
  private bridge!:EditorBridge;
  private favorites!:Favorites;
  private library!:KnowledgeLibrary;

  onload(): void {
    this.index=new VaultIndex(this.app);
    this.sharing=new Sharing(this.app,this.index,this.store,()=>this.noteRevision);
    this.addCommand({id:"manage-shares",name:"管理与更新分享",callback:()=>this.sharing.manage()});
    this.favorites=new Favorites(this.app);
    this.basket=new ExcerptBasket(this.app);
    this.addCommand({id:"open-excerpt-basket",name:"打开摘录篮",callback:()=>this.openBasket()});
    this.refs=new ReferenceView(this.app,this.index,this.store,()=>this.basket,()=>this.noteRevision,(node,view)=>this.openIndexed(node,view),
      (path,b,v)=>this.sharing.open(flowOrigin(path,b),v));
    this.transfers=new TransferService(this.app);
    this.library=new KnowledgeLibrary(this.app,this.index,node=>this.openIndexed(node),this.favorites,visit=>this.visitEntry(visit));
    this.registerView?.(EDITOR_VIEW,editorView);
    this.registerView?.(ANNOTATION_VIEW,annotationView);
    this.registerView?.(KNOWLEDGE_VIEW,leaf=>this.library.create(leaf));
    const showLibrary=()=>void this.library.show().catch(e=>new Notice(String(e)));
    this.addCommand({id:"knowledge-library",name:"打开源码知识库",callback:showLibrary});
    this.addCommand({id:"knowledge-search",name:"聚焦源码知识库搜索",callback:()=>void this.library.show(true).catch(e=>new Notice(String(e)))});
    this.addRibbonIcon("library","打开源码知识库",showLibrary);
    const invalidate=(path:string)=>{if(/\.md$/i.test(path))this.noteRevision++;this.index.invalidate(path);this.refs.changed();this.bridge?.changed();this.library.changed();};
    if(this.app.vault) {
      this.registerEvent(this.app.vault.on("modify",file=>invalidate(file.path)));
      this.registerEvent(this.app.vault.on("create",file=>invalidate(file.path)));
      this.registerEvent(this.app.vault.on("delete",file=>invalidate(file.path)));
      this.registerEvent(this.app.vault.on("rename",(file,old)=>{invalidate(old);invalidate(file.path);this.sharing.rename(old,file.path);}));
    }
    this.orders=new OrderControls(this.app,(view,entry,request,root)=>this.order(view,entry,request,root));
    this.archives=new ArchiveService(this.app,this.store,this.index,path=>this.orders.settings(noteScope(this.app,path)).manual);
    this.bridge=new EditorBridge(this.app,this.index,this.archives,(draft,done)=>this.archiveOnly(undefined,draft,done));
    const local=this.store.local=new LocalGit(this.app);
    this.addCommand({id:"local-git",name:"配置本机 Git 仓库与编辑器",callback:()=>new GitSettings(this.app,local).open()});
    this.store.openEditor=ref=>void this.bridge.jump(local,ref).then(result=>new Notice(result),error=>{
      const message=createFragment();
      message.append(String(error)+" ");
      const copy=createEl("button");copy.textContent="复制源码位置";
      copy.onclick=async()=>{
        try{await navigator.clipboard.writeText(ref.url);new Notice("已复制永久链接。");}
        catch{new Notice(ref.url,15000);}
      };
      message.append(copy);new Notice(message,15000);
    });
    this.app.workspace.onLayoutReady?.(()=>this.bridge.restore());
    this.addCommand({id:"review-candidates",name:"审核编辑器候选",callback:()=>
      new CandidateReview(this.app,this.bridge,this.index,this.store,
        (ref,kind,done)=>this.archiveOnly(undefined,{ref,kind},done),
        (view,source,detail)=>this.writeCandidates(view,source,detail)).open()});
    for(const [id,name,action] of [
      ["enable-vim","启用本机 Vim 联动并复制目录",()=>this.bridge.enable()],
      ["disable-vim","停用本机 Vim 联动并清除索引",()=>this.bridge.disable()],
      ["review-vim","处理 Vim 草稿",()=>this.bridge.retry()]
    ] as const)this.addCommand({id,name,callback:()=>void action().catch(e=>new Notice(String(e)))});
    this.registerObsidianProtocolHandler?.("code-outline",data=>{
      const ref=parseRef(data.url||"");
      if(!ref){new Notice("请输入带提交 SHA 和行号的源码永久链接。");return;}
      if(data.mode==="record")this.archiveOnly(undefined,{ref,note:(data.note||"").replace(/[\r\n]/g," ")});
      else if(data.mode==="jump")void this.jumpSource(ref).catch(e=>new Notice(String(e)));
      else this.lookupSource(ref,data.mode);
    });
    this.addCommand({id:"read-note-links",name:"阅读本篇引用流程",callback:()=>{
      const view=active();if(view)this.noteLinks(view);
    }});
    this.addCommand({id:"archive-source",name:"按源码归档",callback:()=>{
      const md=this.app.workspace.getActiveViewOfType(MarkdownView);
      const view=md?.getMode()==="source"?(md.editor as unknown as {cm?:EditorView}).cm:undefined;
      this.archiveOnly(view);
    }});
    this.registerEditorExtension([
      this.refs.extension(),
      outlineExtension(this.store, (entry, view) => this.edit(view, entry), (view, after, top, separate) => this.add(view, after, undefined, top ? "" : undefined, separate),
        (entry, view) => this.remove(view, entry),
        (entry,view,line,text) => this.annotate(view,entry,line,text), this.app,
        (entry,view,draft,more,preserve) => this.fromSelection(view,entry,draft,more,preserve),
        (entry,view)=>this.read(view,entry),
        (owner,view,entry,link)=>{
          if(!link&&!entry.target&&hasDispatch(entry.detail))this.relations(view,entry);
          else if(link || !entry.target)this.linkDefinition(view,entry);
          else void this.read(view,owner).follow(entry);
        },
        (entry,view,title)=>this.renameOutline(entry,view,title),this.orders,
        (entry,view)=>this.references(view,entry),(entry,view)=>this.changeStatus(view,entry),(entry,view)=>this.version(view,entry),
        ()=>this.library.version,(entry,view,sha)=>this.shared(view,entry.id,sha),
        (entry,view,selection)=>this.fieldAccess(view,entry,selection),
        {basket:this.basket,open:this.openBasket},(entry,view,selection)=>this.relations(view,entry,undefined,selection),
        (entry,view)=>void this.favorite(view,entry),
        (entry,view)=>void this.jumpToType(view,entry)),
      EditorView.updateListener.of(update=>{
        if (update.docChanged) {this.noteRevision++;this.refs.changed();this.reader?.editorChanged(update.view);this.library.changed();}
      }),
      EditorView.domEventHandlers({
        paste: (event, view) => {
          if (!view.state.field(editorLivePreviewField, false)) return false;
          const selection = view.state.selection;
          if (selection.ranges.length !== 1 || !selection.main.empty) return false;
          const line = view.state.doc.lineAt(selection.main.head);
          if (line.text.trim() || view.state.readOnly) return false;
          const raw = event.clipboardData?.getData("text/plain") || "";
          const ref = parseRef(raw.trim());
          if (!ref || literalLines(view.state.doc.toString()).has(line.number - 1)) return false;
          event.preventDefault();
          this.add(view, undefined, ref.url);
          return true;
        },
      }),
    ]);
    this.registerMarkdownPostProcessor((el,ctx)=>this.refs.reading(el,ctx));
    const active = () => {
      const md = this.app.workspace.getActiveViewOfType(MarkdownView);
      const view = md && (md.editor as unknown as { cm?: EditorView }).cm;
      if (!view) { new Notice("请先打开 Markdown 笔记"); return; }
      if (md?.getMode() !== "source" || view.state.readOnly) { new Notice("请先切换到编辑视图"); return; }
      return view;
    };
    this.addCommand({id:"insert-reference",name:"插入源码引用",callback:()=>{
      const view=active();if(view)insertReference(this.app,this.index,view,active);
    }});
    const fromReferences=(selectionOnly=false)=>{
      const view=active();if(!view)return;
      const {doc,selection}=view.state,path=filePath(view);
      if(!path||selection.ranges.length!==1){new Notice("请在一篇笔记中选择一段正文。");return;}
      const range=selection.main;
      if(selectionOnly&&range.empty){new Notice("选区已变化，请重新选择。");return;}
      const links=noteReferences(doc.toString(),range.empty?0:range.from,range.empty?doc.length:range.to);
      void previewReferences(this.app,path,links,async()=>{
        const snapshot=await this.index.refresh(view);
        if(!view.dom.isConnected||filePath(view)!==path||!view.state.doc.eq(doc))throw Error("笔记已变化，请重新选择引用。");
        return new ReferenceCatalog(this.app,snapshot.nodes);
      });
    };
    this.addCommand({id:"references-to-canvas",name:"从笔记引用生成白板流程图",callback:()=>fromReferences()});
    this.registerEvent(this.app.workspace.on("editor-menu",(menu,editor)=>{
      if(editor.somethingSelected()&&editor.getSelection().includes("#^co-"))
        menu.addItem(item=>item.setTitle("从选中引用生成白板流程图").setIcon("workflow").onClick(()=>fromReferences(true)));
    }));
    const open = () => { const view = active(); if (view) this.add(view); };
    for (const [id, name, action] of [
      ["collapse-source", "收起全部源码", "hideSource"],
      ["collapse-tree", "折叠到顶层", "fold"],
      ["expand-tree", "展开全部层级", "expand"],
      ["show-details", "显示全部详细注释", "details"],
      ["hide-details", "收起全部详细注释", "hideDetails"]
    ] as const) {
      this.addCommand({ id, name, callback: () => active()?.dispatch({effects: allRows.of(action)}) });
    }
    this.addCommand({id:"new-outline",name:"新建独立大纲",callback:() => {
      const view = active();
      if (view) this.add(view,undefined,undefined,"",true);
    }});
    this.addCommand({id:"check-format",name:"检查笔记格式版本",callback:()=>{
      const view=active();
      if (view) new Notice(this.tree(view).formatReport(),10000);
    }});
    const openReader=(resume:boolean)=>{
      const view=active();if(!view)return;
      const tree=this.tree(view);
      const pos=view.state.selection.main.head;
      const last=resume && readingState(this.app,view).last();
      const previous=last && tree.byId.get(last);
      if(last && !previous) new Notice("上次阅读的节点已移除，回到光标附近。");
      const node=previous || tree.nodes.find(n=>n.entry.from<=pos && n.entry.to>=pos) ||
        tree.nodes.find(n=>n.entry.from>=pos) || tree.nodes.at(-1);
      if(node)this.read(view,node.entry);else new Notice("请先添加源码节点。");
    };
    const search=(pending:boolean)=>{
      const md=this.app.workspace.getActiveViewOfType(MarkdownView);
      const view=(md?.editor as unknown as {cm?:EditorView})?.cm;
      const title=(pending?"全局分析进度":"全库源码节点搜索")+(this.library.version?" · "+this.library.version.slice(-40,-32):"");
      const resolve=async(node:IndexedNode)=>{
        const dest=await resolveIndexedNode(this.app,node.path,node.entry.id,view);
        if(dest.entry.ref.url!==node.entry.ref.url)throw Error("源码节点已变化，请重新搜索。");
        return dest;
      };
      new IndexModal(this.app,title,()=>this.library.reading(view),node=>this.openIndexed(node,view),"",false,
        pending?"pending":"all",async(node,refresh)=>{
          const dest=await resolve(node);this.changeStatus(dest.view,dest.entry,refresh);
        },undefined,{
          header:(root,refresh)=>{
            root.createEl("button",{text:"检查全库失效引用"}).onclick=()=>new BrokenLinksModal(this.app,this.index,refresh).open();
          },
          repair:async(node,refresh)=>{
            const dest=await resolve(node);this.linkDefinition(dest.view,dest.entry,refresh);
          }
        }).open();
    };
    this.addCommand({id:"favorites",name:"查看收藏的分析节点",callback:()=>{
      const reader=this.reader;
      new FavoritesModal(this.app,this.favorites,()=>this.index.refresh(reader?.view),node=>this.openIndexed(node,reader?.view,reader)).open();
    }});
    this.addCommand({id:"batch-organize",name:"批量整理本篇节点",callback:()=>{
      const view=this.reader?.view??active();if(!view)return;
      const tree=this.tree(view),path=filePath(view);
      new BatchModal(this.app,tree,({changes,parents})=>{
        const [id,parent]=parents.entries().next().value!;
        if(filePath(view)!==path)throw Error("来源已切换，请重新选择。");
        return this.commit(view,tree,()=>changes,id,parent,undefined,true,parents);
      }).open();
    }});
    this.addCommand({id:"search-index",name:"全库源码节点搜索",callback:()=>search(false)});
    this.addCommand({id:"analysis-queue",name:"全局待分析与疑问列表",callback:()=>search(true)});
    this.addCommand({id:"rebuild-index",name:"重建全库源码索引",callback:()=>{
      this.index.clear();this.bridge.changed();this.library.changed();
      void this.index.refresh().then(s=>new Notice(`已索引 ${s.nodes.length} 个源码节点${s.failed.length?`，${s.failed.length} 篇读取失败`:""}`),()=>new Notice("索引重建失败"));
    }});
    this.addCommand({id:"transfer-subtree",name:"复制或移动当前源码子树到其他笔记",callback:()=>{
      const view=active();if(!view)return;
      const pos=view.state.selection.main.head;
      const node=this.tree(view).nodes.find(n=>n.entry.from<=pos && pos<=n.entry.to);
      if(!node){new Notice("请将光标放在源码节点上，或使用节点的右键菜单。");return;}
      this.transfer(view,node.entry);
    }});
    this.addCommand({id:"migrate-file",name:"按源码文件批量迁移分析",callback:()=>{
      const view=active();if(!view)return;
      const pos=view.state.selection.main.head;
      this.migrateFile(view,this.tree(view).nodes.find(n=>n.entry.from<=pos&&pos<=n.entry.to)?.entry);
    }});
    this.addCommand({id:"compare-version",name:"对比源码版本并迁移分析",callback:()=>{
      const view=active();if(!view)return;
      const pos=view.state.selection.main.head,node=this.tree(view).nodes.find(n=>n.entry.from<=pos&&pos<=n.entry.to);
      if(node)this.version(view,node.entry);else new Notice("请将光标放在源码节点上，或使用节点的版本对比按钮。");
    }});
    this.addCommand({id:"recover-transfer",name:"恢复上次跨笔记转移",callback:()=>{
      void this.transfers.recover().then(result=>{this.index.clear();new Notice(result.message+(result.pending.length?"；待恢复笔记："+result.pending.map(e=>e.path).join("、"):""),10000);},e=>new Notice(e instanceof Error?e.message:String(e),10000));
    }});
    this.addCommand({id:"analysis-map",name:"打开分析目录与调用关系",callback:()=>{
      if(this.reader)return this.overview(this.reader.view,this.reader.currentEntry());
      const view=active();if(!view)return;
      const pos=view.state.selection.main.head,nodes=this.tree(view).nodes;
      const selected=nodes.find(n=>n.entry.to>=pos)??nodes.at(-1);
      this.overview(view,selected?.entry);
    }});
    this.addCommand({id:"function-reader",name:"进入函数阅读",callback:()=>openReader(false)});
    this.addCommand({id:"resume-reader",name:"继续上次函数阅读",callback:()=>openReader(true)});
    this.addCommand({id:"resume-vault-reader",name:"继续全库上次阅读",callback:async()=>{
      const last=lastReading(this.app);
      if(!last){new Notice("本库暂无阅读记录。");return;}
      const previous=this.reader;
      try{
        const dest=await resolveIndexedNode(this.app,last.path,last.id);
        if(this.reader!==previous)return;
        if(dest.entry.ref.url!==last.url)throw Error("上次阅读的源码已变化，请重新选择。");
        this.read(dest.view,dest.entry);
      }catch(e){new Notice(String(e));}
    }});
    this.addRibbonIcon("list-tree", "添加源码", open);
    this.addCommand({ id: "add-source", name: "添加源码", callback: open });
    this.addCommand({ id: "clear-source-cache", name: "清除源码缓存", callback: () => {
      void this.store.clear().then(() => new Notice("源码缓存已清除"), () => new Notice("本地缓存清除失败，请重试"));
    } });
  }

  private async duplicates(view:EditorView,ref:Ref) {
    return (await this.index.refresh(view)).nodes.filter(n=>definitionNode(n.entry) && identicalRange(n.entry.ref,ref)).map(n=>({path:n.path,title:n.entry.title}));
  }

  private shared(view:EditorView,id:string,sha:string,url?:string){
    const path=filePath(view);
    const snapshot=withReuse({nodes:this.tree(view).nodes.map(({entry})=>({entry,path})),failed:[]});
    const selected=snapshot.nodes.find(n=>n.shared&&n.entry.id===id&&n.entry.ref.sha===sha);
    if(!selected||url&&selected.entry.ref.url!==url){new Notice("共享版本已变化，请重新查找。");return;}
    const nodes=snapshot.nodes.filter(n=>n.shared?.root===selected.shared!.root&&n.entry.ref.sha===sha);
    this.library.remember(selected);
    new SharedReader(this.app,this.store,nodes,id,(node,copy)=>{
      const entry=this.tree(view).byId.get(node.entry.id)?.entry;
      if(!view.dom.isConnected||path!==filePath(view)||!entry||entry.ref.url!==node.shared?.origin.url){
        new Notice("原分析已变化，请重新打开。");return;
      }
      if(copy)return void copyCard({path,entry});
      this.read(view,entry);
    }).open();
  }

  private async visitEntry({node,route,line,action,valid,target}:EntryVisit){
    const reader=this.reader;
    const dest=await resolveIndexedNode(this.app,node.path,node.entry.id,reader?.view);
    if(!valid())return;
    if(this.reader!==reader||dest.entry.ref.url!==node.entry.ref.url||dest.entry.kind!==node.entry.kind)
      throw Error("阅读窗口或节点已变化，请刷新。");
    if(action==="tree"){
      const state=new TreeState();state.center=node;state.dir="in";
      return this.overview(dest.view,dest.entry,state);
    }
    if(action==="link")return this.linkDefinition(dest.view,dest.entry);
    // A route line focuses the site inside its caller. Making the site the
    // outline root would also prevent merging it with its nested definition.
    let root=dest.entry;
    if(route&&line!==undefined&&node.entry.kind==="call"){
      const edges=route.selected?[...route.edges,route.selected]:route.edges;
      const from=edges.find(e=>e.site.path===node.path&&e.site.entry.id===node.entry.id)?.from;
      if(from?.entry.kind==="function"){
        let owner=this.tree(dest.view).byId.get(dest.entry.id)?.parent;
        while(owner&&owner.entry.kind!=="function")owner=owner.parent;
        if(!owner||owner.entry.id!==from.entry.id||owner.entry.ref.url!==from.entry.ref.url||
           !contains(owner.entry.ref,dest.entry.ref))throw Error("调用归属已变化，请重新选择路径。");
        root=owner.entry;
      }
    }
    const active=reader??this.read(dest.view,root);
    const same=reader&&reader.view===dest.view&&reader.currentEntry().id===dest.entry.id&&line===undefined;
    if(reader&&!same)reader.openDestination({view:dest.view,entry:root},undefined,true);
    active.selectRoute(route,target,line,same?undefined:dest.entry);
  }

  private async openIndexed(node:IndexedNode,source?:EditorView,within?:FunctionReader) {
    const destination=await resolveIndexedNode(this.app,node.path,node.entry.id,source);
    if(node.shared)return this.shared(destination.view,node.entry.id,node.entry.ref.sha,node.entry.ref.url);
    if(destination.entry.ref.url!==node.entry.ref.url)throw Error("源码节点已变化，请重新搜索。");
    if(within && this.reader===within)within.openDestination(destination);
    else this.read(destination.view,destination.entry);
  }

  private references(view:EditorView,entry:Entry) {
    const path=filePath(view);
    const within=this.reader?.view===view?this.reader:undefined;
    const modal=new IndexModal(this.app,"谁引用了它 · "+entry.title,async()=>{
      const current=this.tree(view).byId.get(entry.id)?.entry;
      if(!current || !definitionNode(current) || current.ref.url!==entry.ref.url)throw Error("定义节点已变化，请重新选择。");
      const snapshot=await this.index.refresh(view);
      return {...snapshot,nodes:this.index.incoming(snapshot,path,entry.id)};
    },node=>this.openIndexed(node,view,within),"",false,undefined,undefined,undefined,{
      header:root=>{
        const tabs=root.createDiv("co-ref-actions"),all=root.createDiv("co-index-results");
        all.hidden=true;
        const calls=tabs.createEl("button",{text:"调用点"}),notes=tabs.createEl("button",{text:"全部引用"});
        const toggle=(on:boolean)=>{
          all.hidden=!on;
          for(const el of Array.from(root.children) as HTMLElement[])if(el!==tabs&&el!==all&&el.tagName!=="H2")el.hidden=on;
          calls.disabled=!on;notes.disabled=on;
        };
        calls.disabled=true;
        calls.onclick=()=>toggle(false);
        notes.onclick=async()=>{
          toggle(true);all.textContent="读取中…";
          try{
            const snap=await this.index.refresh(view);all.empty();
            if(snap.failed.length)all.createDiv({text:"检查不完整 · "+snap.failed.length+" 篇读取失败"});
            const links=snap.links?.filter(l=>l.path===path&&l.id===entry.id)||[];
            for(const l of links)linkLocation(this.app,all,l).addEventListener("click",()=>modal.close());
            if(!links.length)all.createDiv({text:"没有找到引用。"});
          }catch(e){all.textContent=String(e);}
        };
      }
    });
    modal.open();
  }

  private linkDefinition(view:EditorView,entry:Entry,refresh?:()=>void,proposed?:IndexedNode) {
    const tree=this.tree(view);
    const n=tree.byId.get(entry.id);
    if(!n || n.entry.kind!=="call" || n.entry.ref.url!==entry.ref.url || n.entry.target!==entry.target) {
      new Notice("调用点已变化，请重新选择。");return;
    }
    const call=n.entry,parentId=n.parent?.entry.id||"",path=filePath(view);
    const link=(target?:string)=>tree.edit(n,{...call,target,parentId});
    new DefinitionModal(this.app,this.store,call,tree.nodes.map(n=>n.entry),action=>{
      if(filePath(view)!==path){new Notice("笔记已切换，请重新打开。");return false;}
      if(!this.unchanged(view,tree.text))return false;
      if(action.type!=="new") {
        const saved=this.commit(view,tree,()=>link(action.type==="existing"?action.target:undefined),call.id,parentId,undefined,true);
        if(saved)refresh?.();
        return saved;
      }
      const line=view.state.doc.lineAt(call.from);
      const initial:FormValue={ref:action.ref,parentId:call.id,title:call.title,kind:"function",note:"",detail:"",lineNotes:new Map()};
      new OutlineModal(this.app,this.store,initial,false,tree.parents(undefined,n.block),value=>{
        if(value.kind!=="function"){new Notice("请保持节点类型为函数定义。");return false;}
        const id=freshId(tree.byId);
        const saved=this.placed(view,value,this.commit(view,tree,()=>[...link("#^"+id),...tree.add(value,id,line,n)],id,value.parentId,undefined,true));
        if(saved)refresh?.();
        return saved;
      },undefined,false,[],call,ref=>this.duplicates(view,ref)).openFor(view);
      return true;
    },this.index,view,()=>{
      if(this.unchanged(view,tree.text))void this.deep(view,call).catch(e=>new Notice(String(e)));
    },proposed).open();
  }

  private overview(view:EditorView,current?:Entry,state?:import("./call-tree").TreeState){
    const reader=this.reader;
    new ReadingMap(this.app,view,this.index,current,async (node,line,restore)=>{
      const dest=await resolveIndexedNode(this.app,node.path,node.entry.id,view);
      if(this.reader!==reader||dest.entry.ref.url!==node.entry.ref.url)
        throw Error("阅读窗口或源码已变化，请重新打开目录。");
      if(line||restore){
        const active=reader||this.read(dest.view,dest.entry);
        active.openAccess(dest,dest.entry,line,()=>this.overview(view,current,restore));
      }else if(reader)reader.openSection(dest);
      else this.read(dest.view,dest.entry);
    },this.store,state).open();
  }

  private chooseComparison(reader:FunctionReader) {
    new IndexModal(this.app,"选择对照源码节点",()=>this.index.refresh(reader.view),async node=>{
      const dest=await resolveIndexedNode(this.app,node.path,node.entry.id,reader.view);
      if(dest.entry.ref.url!==node.entry.ref.url)throw Error("源码节点已变化，请重新选择。");
      if(this.reader!==reader)throw Error("原阅读窗口已关闭。");
      reader.openComparison(dest);
    }).open();
  }

  private read(view:EditorView,entry:Entry):FunctionReader {
    const field=declaration(entry);
    const parent=field?.field?this.tree(view).byId.get(entry.id)?.parent?.entry:undefined;
    const owner=parent&&declaration(parent)?.qualified===field?.name&&contains(parent.ref,entry.ref)?parent:entry;
    if(this.reader?.isSelecting()){
      this.reader.openDestination({view,entry:owner});
      if(owner!==entry)this.reader.focusField(entry);
      return this.reader;
    }
    this.reader?.close();
    const reader:FunctionReader=new FunctionReader(this.app,view,this.store,owner,{
      entries:this.library.entries,orders:this.orders,excerpts:{basket:this.basket,open:this.openBasket},
      group:(fields,name)=>{
        const view=reader.view,tree=this.tree(view);
        const parentId=tree.byId.get(fields[0].id)?.parent?.entry.id;
        if(!parentId)return false;
        return this.commit(view,tree,()=>fields.flatMap(e=>{
          const n=tree.byId.get(e.id);
          if(!n||n.parent?.entry.id!==parentId||!declaration(n.entry)?.field||n.entry.ref.url!==e.ref.url)
            throw Error("字段归属已变化，请重新打开分组。");
          return tree.edit(n,{...n.entry,fieldGroup:name,parentId});
        }),fields[0].id,parentId,undefined,true);
      },
      favorite:entry=>void this.favorite(reader.view,entry),
      relations:(entry,inferred,selection)=>this.relations(reader.view,entry,inferred,selection),
      access:(entry,selection)=>this.fieldAccess(reader.view,entry,selection),
      typeJump:(entry,type)=>void this.jumpToType(reader.view,entry,reader,type),
      visited:(view,entry)=>this.library.remember({path:filePath(view),entry}),
      link:target=>this.linkDefinition(reader.view,target),
      references:target=>this.references(reader.view,target),
      status:target=>this.changeStatus(reader.view,target),
      version:target=>this.version(reader.view,target),
      chooseComparison:()=>this.chooseComparison(reader),
      overview:entry=>this.overview(reader.view,entry),
      compareEdit:(view,target)=>this.edit(view,target),
      compareStatus:(view,target)=>this.changeStatus(view,target),
      compareAnnotate:(view,target,line,text)=>this.annotate(view,target,line,text),
      compareApply:(view,target,draft,more)=>this.fromSelection(view,target,draft,more,commit=>commit()),
      edit:target=>this.edit(reader.view,target),
      remove:target=>this.remove(reader.view,target),
      annotate:(owner,line,text)=>this.annotate(reader.view,owner,line,text),
      apply:(owner,draft,more)=>this.fromSelection(reader.view,owner,draft,more,commit=>commit()),
      closed:()=>{if(this.reader===reader)this.reader=undefined;},
    });
    this.reader=reader;reader.open();
    if(owner!==entry)reader.focusField(entry);
    return reader;
  }

  onunload(): void { this.basketModal?.close(); this.basket?.dispose(); this.refs?.close(); this.bridge?.stop(); this.reader?.shutdown(); this.index?.clear(); this.store.close(); }

  private unchanged(view: EditorView, snapshot: string): boolean {
    if (view.dom.isConnected && !view.state.readOnly && view.state.doc.toString() === snapshot) return true;
    new Notice("笔记已变化，请重新打开后再保存");
    return false;
  }

  private commit(view: EditorView, tree: OutlineTree, build: () => ReturnType<OutlineTree["edit"]>,
    id: string, parentId: string, deleting?: "only" | "subtree", keepPosition = false, reassigned?: ReadonlyMap<string,string>, form?:FormValue): boolean {
    if (!this.unchanged(view, tree.text)) return false;
    try {
      const edits = view.state.changes(build());
      const next = new OutlineTree(edits.apply(view.state.doc).toString());
      tree.verifyProtected(next);
      const current = tree.byId.get(id);
      const expected = new Map<string,string>();
      for (const node of tree.nodes) {
        if (deleting && current && (node === current ||
            (deleting === "subtree" && node.index > current.index && node.index <= current.index + current.count))) continue;
        const retained=next.byId.get(node.entry.id)?.entry;
        const metadata=node.entry.id===id&&form?.kind==="struct"&&form.declaration&&!hasDeclaration(node.entry)
          ? [...node.entry.unknownMetadata,declarationMarker(form.declaration,form.ref).trim()]
          : node.entry.unknownMetadata;
        if (retained && (retained.unknownMetadata.length!==metadata.length ||
          retained.unknownMetadata.some((raw,i)=>raw!==metadata[i]))) {
          throw Error("操作会改变未知元数据，已取消。");
        }
        const parent = deleting === "only" && node.parent === current ? current?.parent : node.parent;
        expected.set(node.entry.id, parent?.entry.id || "");
      }
      if (!deleting) expected.set(id, parentId);
      for(const field of form?.fields||[]){
        const child=next.byId.get(field.id);
        if(expected.has(field.id)||!child||child.entry.unsafeMetadata||declaration(child.entry)?.field!==field.field)
          throw Error("字段无法安全写入，请检查字段名和说明。");
        expected.set(field.id,id);
      }
      reassigned?.forEach((parent,child) => expected.set(child,parent));
      // Validate the resulting Markdown before touching the editor. In a mixed
      // list, changing one indent must never silently adopt unrelated siblings.
      if (expected.size !== next.nodes.length || next.nodes.some(n => expected.get(n.entry.id) !== (n.parent?.entry.id || "")))
        throw Error("操作会改变其他节点的归属，请检查列表缩进或重复的块 ID。");
      const focus = next.byId.get(id);
      const ancestors: string[] = [];
      for (let parent = focus?.parent; parent; parent = parent.parent) ancestors.push(parent.entry.id);
      view.dispatch({
        changes:edits,
        effects:focus && !keepPosition && this.reader?.view!==view ? [revealParents.of([id,...ancestors]), EditorView.scrollIntoView(focus.entry.from,{y:"nearest"})] : [],
        annotations:[Transaction.userEvent.of(deleting ? "delete.outline" : "input.outline"), isolateHistory.of("full")]
      });
      return true;
    } catch (err) {
      new Notice(err instanceof Error ? err.message : "未能更新大纲");
      return false;
    }
  }

  private fromSelection(view: EditorView, entry: Entry, draft: RangeDraft, more: boolean,
    preserve: (commit: () => boolean) => boolean): boolean {
    const tree = this.tree(view);
    const n = tree.byId.get(entry.id);
    if (!n || n.entry.from !== entry.from || n.entry.ref.url !== entry.ref.url ||
        !sameFile(n.entry.ref,draft.ref) || !this.unchanged(view,tree.text)) {
      new Notice("源码节点已变化，请重新选择。");
      return false;
    }
    if (!draft.title.trim() || /[\r\n]/.test(draft.title + draft.note) || /<!-- co-(?:style|type|status) /.test(draft.note)) {
      new Notice("请填写单行标题和简注，避免使用保留的样式标记。"); return false;
    }
    const used = new Map<string,unknown>(tree.byId);
    const allocate = () => { const id = freshId(used); used.set(id,true); return id; };
    const sibling = n.parent?.entry.id || "";
    if (draft.mode === "split") {
      try {
        const plan = tree.split(n,draft,allocate);
        return this.commit(view,tree,()=>plan.changes,entry.id,sibling,undefined,false,plan.parents);
      } catch (e) {
        new Notice(e instanceof Error ? e.message : "拆分失败"); return false;
      }
    }
    const expand = draft.mode==="expand";
    if ((expand && more) || (draft.mode==="choose" && !more)) return false;
    const parentId = draft.mode==="sibling" ? sibling : (draft.mode==="child" && draft.parentId) || entry.id;
    if (draft.mode === "child") {
      const parent = tree.byId.get(parentId);
      if (!parent || parent.index < n.index || parent.index > n.index+n.count || !contains(parent.entry.ref,draft.ref)) {
        new Notice("父节点范围已改变，请重新选择。"); return false;
      }
    }
    const initial: FormValue = {kind:draft.kind,parentId,ref:draft.ref,title:draft.title,note:draft.note,detail:"",lineNotes:new Map()};
    const save = (value:FormValue, again:boolean) => {
      if (!this.unchanged(view,tree.text)) return false;
      const id = allocate();
      const line = view.state.doc.lineAt(entry.from);
      const saved = preserve(() => this.commit(view,tree,()=>{
        const add=tree.add(value,id,line,n);
        if (!expand) return add;
        // Apply the approved range change and the insertion in one undo step.
        const ref=expanded(n.entry.ref,value.ref);
        const change=tree.edit(n,{...n.entry,ref,parentId:sibling});
        return [...change,...add];
      },id,value.parentId,undefined,true,undefined,value));
      this.placed(view,value,saved);
      if (saved && this.reader?.view===view && !this.reader.includesNode(value.parentId))
        new Notice("节点已保存到当前阅读子树之外，退出阅读可在大纲中查看。");
      if (saved && again) {
        const next = this.tree(view).byId.get(id);
        window.setTimeout(()=>{if (next && view.dom.isConnected) this.add(view,next.entry,undefined,value.parentId);},0);
      }
      return saved;
    };
    if (!more&&draft.kind!=="struct") return save(initial,false);
    new OutlineModal(this.app,this.store,initial,false,tree.parents(undefined,n.block),save).openFor(view);
    return true;
  }

  private migrateFile(view:EditorView,entry?:Entry,input=""){
    const tree=this.tree(view),path=filePath(view);
    new FileVersionModal(this.app,this.store,tree,entry,{
      known:async()=>{
        const snapshot=await this.index.refresh(view);
        if(snapshot.failed.length)throw Error("部分笔记读取失败，请重建索引后重试。");
        return snapshot.nodes.filter(n=>n.path!==path).map(n=>n.entry);
      },
      commit:changes=>{
        if(path!==filePath(view)||!this.unchanged(view,tree.text))throw Error("原笔记已变化，请重新预览。");
        view.dispatch({changes,annotations:[Transaction.userEvent.of("input.outline"),isolateHistory.of("full")]});
        this.index.clear();this.library.changed();this.bridge.changed();
        new Notice("迁移完成，可一次撤销。打开源码知识库切换版本。");
        return true;
      },
      manual:(e,sha)=>this.version(view,e,sha)
    },input).open();
  }

  private version(view:EditorView,entry:Entry,initial="") {
    try {
      const tree=this.tree(view),exported=tree.exportSubtree(entry.id),file=filePath(view);
      if(exported.root.entry.ref.url!==entry.ref.url)throw Error("节点已变化，请重新选择。");
      new VersionModal(this.app,this.store,exported.nodes.map(n=>({entry:n.entry,depth:n.depth-exported.root.depth})),choices=>{
        if(filePath(view)!==file||!this.unchanged(view,tree.text))return false;
        const plan=versionCopy(tree,entry.id,choices);
        const saved=this.commit(view,tree,()=>[plan.change],plan.id,"",undefined,true,plan.parents);
        if(saved){this.index.clear();new Notice("已新建迁移大纲，原分析保持不变。");}
        return saved;
      },input=>this.migrateFile(view,entry,input),initial).open();
    } catch(e){new Notice(e instanceof Error?e.message:String(e));}
  }

  private changeStatus(view:EditorView,entry:Entry,after?:()=>void) {
    const tree=this.tree(view),node=tree.byId.get(entry.id);
    if(!node || node.entry.ref.url!==entry.ref.url || node.entry.status!==entry.status){new Notice("节点状态已变化，请重新选择。");return;}
    const parentId=node.parent?.entry.id||"";
    new StatusModal(this.app,node.entry.title,node.entry.status,next=>{
      if(next===node.entry.status)return true;
      const saved=this.commit(view,tree,()=>tree.edit(node,{...node.entry,status:next,parentId}),entry.id,parentId,undefined,true);
      if(saved)after?.();
      return saved;
    }).open();
  }

  private annotate(view: EditorView, entry: Entry, line: number, text: string): boolean {
    const tree = this.tree(view);
    const n = tree.byId.get(entry.id);
    if (!n || n.entry.ref.url !== entry.ref.url || n.entry.lineNotes.get(line) !== entry.lineNotes.get(line)) {
      new Notice("批注已变化，请重新展开源码。");
      return false;
    }
    const lineNotes = new Map(n.entry.lineNotes);
    if (text) lineNotes.set(line,text); else lineNotes.delete(line);
    const parentId = n.parent?.entry.id || "";
    const value = {...n.entry, parentId, lineNotes};
    return this.commit(view,tree,()=>tree.edit(n,value),entry.id,parentId,undefined,true);
  }

  private tree(view:EditorView) {
    return new OutlineTree(view.state.doc.toString(),this.orders.settings(this.orders.scope(view)).manual);
  }

  private placed(view:EditorView,value:FormValue,saved:boolean) {
    if(saved && value.placement)this.orders.manual(view,value.parentId,value.placement.at!=="auto");
    return saved;
  }

  private splitContext(view:EditorView,tree:OutlineTree):SplitContext {
    const path=filePath(view);
    return {tree,save:(id,title)=>{
      if(filePath(view)!==path){new Notice("笔记已切换，请重新打开。");return false;}
      return this.commit(view,tree,()=>tree.splitOutline(id,title),id,"");
    }};
  }

  private transfer(view:EditorView,entry:Entry) {
    if(this.transfers.running||this.transfers.needsRecovery){new Notice("请先完成正在执行的操作或恢复上次转移。");return;}
    new TransferModal(this.app,view,entry,this.transfers,"copy",()=>this.index.clear()).open();
  }

  private async jumpSource(ref:Ref){
    const snapshot=withReuse(await this.index.refresh());
    const {matches}=sourceMatches(snapshot.nodes,ref,"find");
    const [first,second]=matches;
    if(!first||snapshot.failed.length||(second&&identicalRange(first.entry.ref,second.entry.ref))){
      this.lookupSource(ref,"find");return;
    }
    await this.openIndexed(first);
  }

  private lookupSource(ref:Ref,mode:string) {
    const title=mode==="copy"?"选择节点复制引用":mode==="references"?"选择节点查看引用":"源码笔记";
    new IndexModal(this.app,title+" · "+ref.path+" · "+ref.sha.slice(0,8),async()=>{
      const snapshot=withReuse(await this.index.refresh());
      let {matches,historical}=sourceMatches(snapshot.nodes,ref,mode);
      if(mode!=="file"&&!matches.some(n=>n.entry.kind==="function")&&
          snapshot.nodes.some(n=>n.entry.ref.repo===ref.repo&&n.entry.ref.path===ref.path&&n.entry.ref.sha!==ref.sha)){
        const symbol=await this.store.get(ref).then(lines=>enclosing(lines,ref)?.title,()=>undefined);
        historical=sourceMatches(snapshot.nodes,ref,mode,symbol).historical;
      }
      const nodes=matches.map(node=>{
        const note=node.entry.lineNotes.get(ref.start);
        return note?{...node,entry:{...node.entry,note:"L"+ref.start+" · "+note+"  "+node.entry.note}}:node;
      });
      for(const node of historical)nodes.push({...node,entry:{...node.entry,title:"历史版本 · "+node.entry.title}});
      return {nodes,failed:snapshot.failed};
    },async choice=>{
      const current=withReuse(await this.index.refresh()).nodes.find(n=>n.path===choice.path&&n.entry.id===choice.entry.id&&n.entry.ref.url===choice.entry.ref.url);
      if(!current)throw Error("笔记已变化，请重新查找。");
      if(mode==="references")this.noteLinks(undefined,current);
      else if(mode==="copy"){await navigator.clipboard.writeText(blockLink(current.path,current.entry));new Notice("已复制节点引用");}
      else await this.openIndexed(current);
    }).open();
  }

  private noteLinks(view?:EditorView,node?:IndexedNode) {
    new LinkReader(this.app,this.transfers,this.index,n=>this.openIndexed(n,view),view,node).open();
  }

  private async deep(view:EditorView,entry:Entry) {
    if(entry.target){await this.read(view,entry).follow(entry);return;}
    const name=/^([a-zA-Z_]\w*)(?:\(\))?$/.exec(localTitle(entry))?.[1];
    const lines=await this.store.get(entry.ref).catch(()=>[]);
    const found=name?localFunctions(lines,name,entry.ref.path):[];
    const ref=found.length===1?fileRange(entry.ref,found[0].start,found[0].end):undefined;
    const snapshot=await this.index.refresh(view);
    const definitions=snapshot.nodes.filter(n=>n.entry.kind==="function" && (ref?identicalRange(n.entry.ref,ref):
      n.entry.ref.repo===entry.ref.repo&&n.entry.ref.sha===entry.ref.sha&&sameFunctionTitle(entry,n.entry)));
    const connect=(node:IndexedNode)=>{
      const tree=this.tree(view),n=tree.byId.get(entry.id);
      const target=filePath(view)===node.path?"#^"+node.entry.id:this.index.target(node,filePath(view));
      if(node.duplicateId||!target||node.entry.kind!=="function"||!n||n.entry.kind!=="call"||n.entry.target||n.entry.ref.url!==entry.ref.url)
        throw Error("无法自动关联，请在调用点选择已有定义。");
      if(coversCall(node.entry.ref,n.entry.ref))return this.linkDefinition(view,n.entry,undefined,node);
      const parentId=n.parent?.entry.id||"";
      if(this.commit(view,tree,()=>tree.edit(n,{...n.entry,parentId,target}),entry.id,parentId,undefined,true))
        void this.openIndexed(node,view,this.reader).catch(e=>new Notice(String(e)));
    };
    if(definitions.length){
      new IndexModal(this.app,"关联并进入已有定义",async()=>({...snapshot,nodes:definitions}),async choice=>{
        connect(await this.archives.reuse(choice));
      },"",true).open();
      return;
    }
    if(!ref)new Notice("未找到唯一的同文件定义，请粘贴完整函数定义链接。");
    this.archiveOnly(undefined,{ref,title:entry.title,kind:"function"},node=>{
      try{connect(node);}catch(e){new Notice(String(e));}
    });
  }

  private async favorite(view:EditorView,entry:Entry){
    try{
      const path=filePath(view),snapshot=await this.index.refresh(view);
      const node=new ReferenceCatalog(this.app,snapshot.nodes,snapshot.failed).current({path,entry});
      this.favorites.toggle(node);
    }catch(e){new Notice(String(e));}
  }

  private writeCandidates(view:EditorView,source:IndexedNode,detail:string){
    const tree=this.tree(view),e=source.entry,node=tree.byId.get(e.id);
    if(!node||filePath(view)!==source.path||view.state.readOnly||!view.dom.isConnected||
       node.entry.kind!=="call"||node.entry.target||node.entry.detail!==e.detail||node.entry.ref.url!==e.ref.url)return false;
    const parentId=node.parent?.entry.id??"";
    return this.commit(view,tree,()=>tree.edit(node,{...node.entry,detail,parentId}),e.id,parentId,undefined,true);
  }

  private relations(view:EditorView,entry:Entry,inferred?:string,selection?:SymbolSelection|string){
    const path=filePath(view),tree=this.tree(view),node=tree.byId.get(entry.id);
    if(!path||!node||entry.ref.url!==node.entry.ref.url||node.entry.detail!==entry.detail){new Notice("请重新选择来源。");return;}
    const parentId=node.parent?.entry.id||"";
    if(typeof selection==="string"){
      const reader=this.reader;
      void this.index.refresh(view).then(async ({nodes,failed,conflicts})=>{
        if(!this.unchanged(view,tree.text)||filePath(view)!==path||reader!==this.reader)return;
        const catalog=new ReferenceCatalog(this.app,nodes,failed,conflicts);
        const current=catalog.current({path,entry});
        const row=relationIndex([current],catalog).find(r=>r.record.raw===selection);
        if(!row?.target||row.error){
          new Notice(row?.error||"引用已变化，请重新选择。");
          this.relations(view,entry);
          return;
        }
        await this.openIndexed(row.target,view,reader);
      }).catch(e=>new Notice(String(e)));
      return;
    }
    new RelationModal(this.app,view,this.index,this.store,{path,entry},detail=>
      filePath(view)===path&&this.commit(view,tree,()=>tree.edit(node,{...node.entry,detail,parentId}),entry.id,parentId,undefined,true),
      (target,line)=>line===undefined?this.openIndexed(target,view,this.reader):this.visitAccess(view,entry,target,line),
      inferred,selection).open();
  }

  private typeJumpId=0;
  private async jumpToType(view:EditorView,entry:Entry,reader?:FunctionReader,inferred?:string){
    const path=filePath(view),doc=view.state.doc,id=++this.typeJumpId;
    const active=reader?.navigationGuard(),originalReader=this.reader;
    const current=()=>id===this.typeJumpId&&this.reader===originalReader&&(!active||active())&&
      view.dom.isConnected&&filePath(view)===path&&view.state.doc===doc;
    try{
      const snapshot=await this.index.refresh(view);
      if(!current())return;
      const result=await fieldTypeTargets(this.app,this.store,snapshot,{path,entry},inferred);
      if(!current())return;
      const {nodes,name}=result;
      const visit=async(target:IndexedNode)=>{
        if(!current())throw Error("来源已变化，请重新点击字段类型。");
        const dest=await resolveIndexedNode(this.app,target.path,target.entry.id,view);
        if(!current())return;
        if(dest.entry.ref.url!==target.entry.ref.url||dest.entry.unsafeMetadata||
           declaration(dest.entry)?.qualified!==declaration(target.entry)?.qualified)
          throw Error("类型定义已变化，请重新查找。");
        if(reader&&reader.currentEntry().id!==entry.id)reader.focusField(entry);
        (reader||this.read(view,entry)).openDestination(dest);
      };
      if(result.local){
        new ProofModal(this.app,this.store,result.local,"类型定义 · "+name,"同一源码文件中的声明，尚未归档。").open();
      }else if(!result.search&&!result.confirm&&nodes.length===1&&!snapshot.failed.length){
        await visit(nodes[0]);
      }else if(!nodes.length){
        new Notice(snapshot.failed.length?"索引不完整，请检查笔记后重试。":"未找到同仓库、同提交的类型定义，请先归档数据结构。");
      }else{
        const title=result.search?"查找类型定义 · "+(name||entry.title):"选择类型定义 · "+name;
        const hint=result.confirm?"已记录的关系与字段类型名称不同，请核对目标。":
          result.search?"未找到明确的定义。可修改搜索词，或先用「按源码归档」记录该版本的类型定义。":
          "请核对定义所在的文件和行号。";
        new IndexModal(this.app,title,async()=>({...snapshot,nodes}),visit,result.search?name:"",false,undefined,undefined,undefined,{
          header:box=>box.createDiv({cls:"co-parent-help",text:hint})
        }).open();
      }
    }catch(error){if(current())new Notice(error instanceof Error?error.message:"无法打开类型定义。");}
  }

  private async visitAccess(view:EditorView,current:Entry,target:IndexedNode,line?:number,back?:()=>void){
    const dest=await resolveIndexedNode(this.app,target.path,target.entry.id,view);
    if(target.entry.ref.url!==dest.entry.ref.url||target.entry.detail!==dest.entry.detail||
       declaration(target.entry)?.qualified!==declaration(dest.entry)?.qualified)
      throw Error("目标已变化，请重新查询。");
    const node=this.tree(dest.view).byId.get(dest.entry.id)!;
    let owner=dest.entry;
    for(let p=node.parent;p;p=p.parent){
      if(contains(p.entry.ref,dest.entry.ref)&&(p.entry.kind==="function"||declaration(p.entry)?.field==="")){
        owner=p.entry;break;
      }
    }
    const reader=this.reader?.view===view?this.reader:this.read(view,current);
    reader.openAccess({view:dest.view,entry:owner},dest.entry,line,back);
  }

  private fieldAccess(view:EditorView,entry:Entry,selection?:AccessSelection) {
    const path=filePath(view);
    if(!path){new Notice("请先保存来源笔记。");return;}
    const current=this.tree(view).byId.get(entry.id)?.entry;
    if(!current||current.ref.url!==entry.ref.url||current.detail!==entry.detail){new Notice("节点已变化，请重新选择。");return;}
    new FieldAccessModal(this.app,view,this.index,{entry:current,path},{
      excerpt:n=>{
        if(!this.basket.status(n).checked&&!this.basket.toggle(n))return;
        new Notice("已加入来源步骤 · "+n.entry.title+"，在专题注解中选择访问。");
      },
      create:(ref,done)=>this.archiveOnly(undefined,{ref},done),
      commit:(source,detail)=>{
        const tree=this.tree(view),node=tree.byId.get(entry.id);
        if(filePath(view)!==path||!node||node.entry.ref.url!==source.entry.ref.url||node.entry.detail!==source.entry.detail){
          new Notice("来源已变化，未覆盖原笔记。请重新打开关联窗口。");return false;
        }
        if(detail===node.entry.detail)return true;
        const parentId=node.parent?.entry.id||"";
        return this.commit(view,tree,()=>tree.edit(node,{...node.entry,detail,parentId}),entry.id,parentId,undefined,true);
      },
      visit:(target,line,back)=>this.visitAccess(view,current,target,line,back)
    },selection).open();
  }

  private async promoteField(view:EditorView,tree:OutlineTree,entry:Entry,line:number,note:string) {
    const ref=fileRange(entry.ref,line,line);
    const lines=await this.store.get(ref);
    if(!this.unchanged(view,tree.text))return;
    const analysis=inspectArchive(tree.text,ref,lines,undefined,entry.id);
    const root=analysis.tree.byId.get(entry.id);
    if(!root||!contains(entry.ref,ref))throw Error("请在结构体定义范围内选择字段。");
    const name=declaration(entry)!.name;
    analysis.structure={name,root:entry.ref};
    const belongs=(d:typeof analysis.declarations[number])=>!!d.field&&d.root.url===entry.ref.url&&d.name===name;
    analysis.declarations=analysis.declarations.filter(belongs);
    analysis.stored=analysis.stored.filter(belongs);
    const save=(choice:ArchiveChoice)=>{
      const draft:FormValue={ref,note,title:"",detail:"",lineNotes:new Map(),parentId:""};
      const result=archiveEdit(analysis,draft,choice);
      if(!result.changes.length){new Notice("该字段已记录。");return true;}
      const lineNotes=new Map(entry.lineNotes);
      const changes=lineNotes.delete(line)
        ? [...analysis.tree.edit(root,{...entry,lineNotes,parentId:root.parent?.entry.id||""}),...result.changes]
        : result.changes;
      return this.commit(view,tree,()=>changes,result.entry.id,entry.id,undefined,true);
    };
    if(analysis.declarations.length===1)save({});
    else new PromoteFieldModal(this.app,analysis,save,!!note).open();
  }

  private order(view:EditorView,entry:Entry,request:OrderRequest,root?:string) {
    const tree=this.tree(view),n=tree.byId.get(entry.id);
    if(!n || n.entry.from!==entry.from || n.entry.ref.url!==entry.ref.url) {
      new Notice("节点已变化，请重新选择。");return;
    }
    try {
      switch(request.type) {
        case "share":case "shareTree":return this.sharing.open({type:request.type==="share"?"single":"tree",path:filePath(view),id:entry.id},view);
        case "edit":return this.edit(view,entry);
        case "transfer":return this.transfer(view,entry);
        case "splitOutline":{
          const issue=tree.splitOutlineIssue(n);
          if(issue)throw Error(issue);
          return new SplitOutlineModal(this.app,this.splitContext(view,tree),entry.id).open();
        }
        case "group":return new GroupModal(this.app,view,tree,n.entry).open();
        case "copyCard":return void copyCard({path:filePath(view),entry:n.entry});
        case "copyLink":return void navigator.clipboard.writeText(blockLink(filePath(view),n.entry)).then(()=>new Notice("已复制节点引用"),()=>new Notice("无法访问剪贴板"));
        case "access":return this.fieldAccess(view,n.entry);
        case "incoming":return definitionNode(n.entry)?this.references(view,n.entry):this.noteLinks(view,{path:filePath(view),entry:n.entry});
        case "associate":return this.linkDefinition(view,n.entry);
        case "later":{
          const parentId=n.parent?.entry.id||"";
          this.commit(view,tree,()=>tree.edit(n,{...n.entry,parentId,status:"todo"}),entry.id,parentId);
          return;
        }
        case "field":
        case "promote":{
          const line=request.line,lineNotes=new Map(n.entry.lineNotes),note=lineNotes.get(line);
          if(note!==entry.lineNotes.get(line)||(!note&&request.type==="promote"))throw Error("批注已变化。");
          if(declaration(n.entry)?.field==="")
            return void this.promoteField(view,tree,n.entry,line,note||"").catch(e=>new Notice(String(e)));
          if(request.type==="field"||!note)throw Error("请选择结构体中的字段声明。");
          lineNotes.delete(line);
          const id=freshId(tree.byId);
          const value:FormValue={title:"L"+line,ref:fileRange(n.entry.ref,line,line),kind:"block",lineNotes:new Map(),note,detail:"",parentId:entry.id};
          this.commit(view,tree,()=>[...tree.edit(n,{...n.entry,lineNotes,parentId:n.parent?.entry.id||""}),
            ...tree.add(value,id,view.state.doc.lineAt(n.entry.from),n)],id,entry.id);
          return;
        }
        case "chooseBefore":return this.edit(view,entry,{at:"before"});
        case "chooseAfter":return this.edit(view,entry,{at:"after"});
        case "sort": {
          const changes=tree.sortChildren(n);
          if(!changes.length || this.commit(view,tree,()=>changes,entry.id,n.parent?.entry.id||"",undefined,true)) {
            this.orders.manual(view,entry.id,false);
            new Notice("子节点已按源码行号整理，后续按行号插入。");
          }
          return;
        }
      }
      const plan=tree.move(n,request);
      if(!plan)return;
      const reader=root ? this.reader : undefined;
      if(root) {
        const base=tree.byId.get(root),parent=tree.byId.get(plan.parentId);
        if(!base || !parent || parent.index<base.index || parent.index>base.index+base.count ||
          !reader || reader.view!==view)return;
      }
      if(!this.commit(view,tree,()=>plan.changes,entry.id,plan.parentId))return;
      this.orders.manual(view,plan.parentId);
      reader?.revealOrder(entry.id,plan.parentId);
      const host=reader?.contentEl || view.dom;
      window.setTimeout(()=>host.querySelector<HTMLElement>('.co-grip[data-order-id="'+entry.id+'"]')?.focus({preventScroll:true}),0);
    } catch(err) {
      new Notice(err instanceof Error ? err.message : "调整顺序失败");
    }
  }

  private edit(view: EditorView, entry: Entry, placement?:Placement): void {
    const tree = this.tree(view);
    const n = tree.byId.get(entry.id);
    if (!n || n.entry.from !== entry.from) { new Notice("节点已变化，请重新打开"); return; }
    const {ref,title,note,detail,id,lineNotes,style,kind,target,status} = n.entry;
    const d=declaration(n.entry);
    const editor=proseEditor(detail);
    const existingFields=d&&!d.field?tree.nodes.filter(child=>child.parent===n)
      .flatMap(child=>declaration(child.entry)?.field||[]):undefined;
    const identity=d?{name:d.name,field:d.field||undefined,ref,root:d.field&&n.parent?n.parent.entry.ref:ref}:undefined;
    new OutlineModal(this.app,this.store,{ref,title,note,detail:editor.prose,lineNotes,style,kind,target,status,declaration:identity,existingFields,fieldType:n.entry.fieldType,placement,parentId:n.parent?.entry.id || ""},
      true,tree.parents(n),
      value => this.placed(view,value,this.commit(view,tree,()=>tree.edit(n,{...value,detail:editor.merge(value.detail)}),id,value.parentId,undefined,false,undefined,value)),
      () => { if (this.unchanged(view, tree.text)) this.remove(view,entry); },false,
      tree.nodes.slice(n.index+1,n.index+n.count+1).map(child=>child.entry)
    ).openFor(view);
  }

  private remove(view: EditorView, entry: Entry): void {
    const tree = this.tree(view);
    const n = tree.byId.get(entry.id);
    if (!n || n.entry.from !== entry.from) { new Notice("节点已变化，请重新打开"); return; }
    const path=filePath(view);
    const preview=async()=>{
      const snap=await this.index.refresh(view);
      return (all:boolean)=>{
        const ids=new Set(tree.nodes.slice(n.index,n.index+1+(all?n.count:0)).map(m=>m.entry.id));
        const hits=(snap.links||[]).filter(l=>l.path===path&&ids.has(l.id)&&
          !(l.source===path&&l.from>=n.entry.from&&l.from<=(all?n.end:n.entry.to)));
        const result=[hits.length?"将影响 "+hits.length+" 处引用，其中 "+hits.filter(l=>l.kind==="调用点").length+" 处调用。":"未发现其他引用。"];
        if(snap.failed.length)result.unshift("检查不完整，读取失败 · "+snap.failed.join("、"));
        for(const l of hits)result.push(l.source+" · L"+l.line+" · "+l.kind+" · "+l.id);
        return result;
      };
    };
    const notes=tree.nodes.slice(n.index,n.index+n.count+1).reduce((sum,node)=>sum+node.entry.lineNotes.size,0);
    new DeleteModal(this.app,n.entry.title,n.count,subtree=>{
      if(filePath(view)!==path){new Notice("笔记已切换，请重新打开。");return false;}
      return this.commit(view,tree,()=>tree.remove(n,subtree),entry.id,"",subtree?"subtree":"only");
    },n.entry.lineNotes.size,notes,this.app.vault?preview:undefined,()=>this.noteRevision).open();
  }

  private renameOutline(entry:Entry,view:EditorView,title:string) {
    const tree=this.tree(view);
    const n=tree.byId.get(entry.id);
    if(!n || n.entry.from!==entry.from || n.block!==entry.id) {
      new Notice("大纲已变化，请重新选择。");return;
    }
    new OutlineTitleModal(this.app,title,next=>
      this.commit(view,tree,()=>tree.renameOutline(n,next),entry.id,"",undefined,true)
    ).open();
  }

  private archiveOnly(view?:EditorView,initial:Partial<FormValue>={},after?:(node:IndexedNode)=>void) {
    const ctx=this.archiveContext(view,true,after);
    new OutlineModal(this.app,this.store,initial,false,[],()=>false,undefined,true,[],undefined,undefined,ctx).openFor(view);
  }

  private archiveContext(view?:EditorView,only=false,after?:(node:IndexedNode)=>void):ArchiveContext {
    const doc=view?.state.doc, pos=view?.state.selection.main.head??0;
    const line=doc?.lineAt(pos), path=view?filePath(view):"";
    const source=view&&line&&!view.state.readOnly&&!line.text.trim()&&view.state.selection.main.empty&&
      view.state.selection.ranges.length===1&&inProse(doc!.toString(),pos)?view:undefined;
    const selection=source?.state.selection;
    return {service:this.archives,source,only,done:(node,link,again,reopen)=>{
      const open=()=>void this.openIndexed(node,view).catch(e=>new Notice(String(e)));
      let failed=false;
      if(view&&view.dom.isConnected&&filePath(view)===node.path){
        const n=this.tree(view).byId.get(node.entry.id);
        if(n){
          const ids=[n.entry.id];
          for(let parent=n.parent;parent;parent=parent.parent)ids.push(parent.entry.id);
          view.dispatch({effects:[revealParents.of(ids),EditorView.scrollIntoView(n.entry.from,{y:"nearest"})]});
        }
      }
      if(link&&source&&node.path!==path) {
        try{
          const workspace=this.app.workspace;
          const active=(workspace.getActiveViewOfType(MarkdownView)?.editor as {cm?:EditorView})?.cm;
          if((active!==source && workspace.activeLeaf?.view.getViewType()!==EDITOR_VIEW)||
            !selection||!source.state.selection.eq(selection)||!source.dom.isConnected||source.state.doc!==doc||source.state.readOnly||filePath(source)!==path)
            throw Error("原笔记已变化");
          const resolved=this.app.metadataCache.getFirstLinkpathDest(node.path.replace(/\.md$/,""),path);
          if(!resolved||resolved.path!==node.path)throw Error("尚无法确认引用目标");
          const insert=blockLink(node.path,node.entry)+(again?"\n":"");
          verifyLinkInsert(doc.toString(),pos,insert);
          source.dispatch({changes:{from:pos,insert},selection:{anchor:pos+insert.length},annotations:isolateHistory.of("full")});
        }catch{failed=true;}
      }
      archiveNotice(node,open,failed?()=>void retryLink(this.app,node).catch(e=>new Notice(String(e))):undefined);
      if(reopen&&!after)open();
      after?.(node);
      if(again&&!failed)window.setTimeout(()=>this.archiveOnly(source),0);
    }};
  }

  private add(view: EditorView, after?: Entry, pastedUrl?: string, preferredParent?: string, separate = false): void {
    const tree = this.tree(view);
    const line = view.state.doc.lineAt(view.state.selection.main.head);
    if (!after && literalLines(tree.text).has(line.number-1)) { new Notice("请在代码块或属性之外插入源码"); return; }
    const marker=!after && tree.blocked(line.from);
    const first=separate && marker && marker.supported ? marker.first : undefined;
    if (marker && first===undefined) {
      new Notice("此处是格式标记或不支持的格式，已禁止插件写入。请在大纲外添加源码。");return;
    }
    const target = after ? tree.byId.get(after.id) :
      (!pastedUrl ? tree.nodes.find(n=>n.entry.from===first || (n.entry.from <= line.from && n.entry.to >= line.from)) : undefined);
    if (after && target?.entry.from !== after.from) { new Notice("节点已变化，请重新添加"); return; }
    const ref = pastedUrl ? parseRef(pastedUrl) : null;
    const parentId = preferredParent ?? target?.entry.id ?? "";
    const previous = !line.text.trim() ? tree.nodes.find(n => n.end + 1 === line.from) : undefined;
    const nextBlock = tree.nodes.find(n => n.entry.from === line.to + 1);
    // Never consume the only blank line separating two existing outlines.
    if (!target && previous && nextBlock && previous.block !== nextBlock.block) separate = true;
    const block = target?.block ?? previous?.block ?? nextBlock?.block;
    new OutlineModal(this.app,this.store,{ref:ref || undefined,parentId},false,separate || !block ? [] : tree.parents(undefined,block),(value,again)=>{
      const id = freshId(tree.byId);
      if (!this.placed(view,value,this.commit(view,tree,()=>tree.add(value,id,line,target,separate),id,value.parentId,undefined,false,undefined,value))) return false;
      if (again) {
        const next = this.tree(view).byId.get(id);
        window.setTimeout(()=>{if (next && view.dom.isConnected) this.add(view,next.entry,undefined,value.parentId);},0);
      }
      return true;
    },undefined,separate || !block,[],undefined,ref=>this.duplicates(view,ref),
      !after && preferredParent===undefined?this.archiveContext(view):undefined,
      separate && preferredParent==="" && tree.nodes.length ? this.splitContext(view,tree) : undefined).openFor(view);
  }
}
