import {Notice,type App} from "obsidian";
import {cardElements,memberName,type DrawingElement,type CardKind} from "./excalidraw-elements";
import {declaration} from "./declarations";
import {annotationContent} from "./annotation-window";
import {CodeOutlineModal} from "./modal-base";
import {noteRenderer} from "./note-renderer";
import type {IndexedNode,VaultIndex} from "./vault-index";
import {blockIdLines,duplicateMessage,type Entry} from "./formats";
import {inlineNote} from "./inline-note";
import {targetParts} from "./kinds";
import {contains,label} from "./ranges";
import {fieldDescription} from "./field-groups";
import type {SourceStore} from "./source";
import {OutlineTree} from "./tree";

export function cardKind(entry:Entry){
  const d=declaration(entry);
  if(d)return d.field?undefined:"struct";
  const k=entry.kind;
  if(k==="function"||k==="call"||k==="class"||k==="struct")return k;
}

function members(tree:OutlineTree,root:OutlineTree["nodes"][number],kind:CardKind){
  const owner=declaration(root.entry),items:Entry[]=[];
  for(let i=root.index+1;i<=root.index+root.count;i++){
    const n=tree.nodes[i],e=n.entry;
    if(e.unsafeMetadata)continue;
    if(kind==="class"){
      if(n.parent===root)items.push(e);
      continue;
    }
    if(!contains(root.entry.ref,e.ref)||kind==="call")continue;
    if(kind==="function"){
      // Control-flow rows can contain call sites. A nested definition owns its own calls.
      if(e.kind==="function"){i+=n.count;continue;}
      if(e.kind==="call")items.push(e);
    }else if(n.parent===root){
      const d=declaration(e);
      if(d?.field&&(!owner||owner.name===d.name))items.push(e);
      else if(!d&&!owner&&(!e.kind||e.kind==="block"))items.push(e);
    }
  }
  return items;
}

// Check all selected fields against a single scan, including non-outline blocks.
function blockCheck(text:string,path:string){
  const ids=blockIdLines(text);
  return (id:string)=>{
    const lines=ids.get(id);
    if(lines&&lines.length>1)throw Error(duplicateMessage(path,id,lines));
  };
}

type Submit=(rows:Entry[],section:string,active:()=>boolean)=>Promise<void>;

function warn(e:unknown){new Notice(e instanceof Error?e.message:String(e));}

class MemberPicker extends CodeOutlineModal {
  constructor(app:App,private root:Entry,private items:Entry[],private apply:Submit,private append=false){super(app);}
  onOpen(){
    const box=this.contentEl;
    box.addClass("co-modal","co-card-picker");
    box.createEl("h3",{text:this.root.title});
    const search=box.createEl("input",{type:"search",attr:{placeholder:"搜索成员、类型或分组","aria-label":"搜索成员"}});
    const groups=new Set(this.items.map(e=>e.fieldGroup).filter(Boolean));
    const presets=box.createDiv();
    if(groups.size)presets.addClass("co-group-options");
    const list=box.createDiv("co-card-choices");
    const controls=box.createDiv("co-flex");
    const section=controls.createEl("input",{type:"text",attr:{placeholder:"分组名（可选）","aria-label":"画布分组名"}});
    const clear=controls.createEl("button",{text:"清空"});
    const submit=controls.createEl("button",{cls:"mod-cta"});
    let busy=false;
    const update=()=>{
      const count=choices.filter(c=>c.check.checked).length;
      section.hidden=!count;
      if(!count)section.value="";
      clear.disabled=!count;
      submit.disabled=busy||this.append&&!count;
      submit.textContent=count?(this.append?"添加 ":"复制 ")+count+" 个成员":this.append?"添加成员":"只复制名称";
    };
    const choices=this.items.map(item=>{
      const row=list.createEl("label");
      const check=row.createEl("input",{type:"checkbox"});
      const name=memberName(item,this.root);
      row.createSpan({text:name});
      row.createEl("code",{text:[item.fieldType,item.fieldGroup,label(item.ref)].filter(Boolean).join(" · ")});
      check.onchange=update;
      return {row,check,item,name:[item.title,name,item.fieldType,item.fieldGroup].join(" ").toLowerCase()};
    });
    search.oninput=()=>{
      const filter=search.value.trim().toLowerCase();
      for(const {row,name} of choices)row.hidden=!name.includes(filter);
    };
    for(const group of groups)if(group){
      presets.createEl("button",{text:group,attr:{title:"仅勾选此组"}}).onclick=()=>{
        search.value="";
        for(const {row,check,item} of choices){row.hidden=false;check.checked=item.fieldGroup===group;}
        section.value=group;
        update();
      };
    }
    clear.onclick=()=>{for(const {check} of choices)check.checked=false;update();};
    submit.onclick=async()=>{
      if(busy)return;
      busy=true;update();
      try{
        await this.apply(choices.filter(c=>c.check.checked).map(c=>c.item),section.value.trim(),()=>submit.isConnected);
        this.close();
      }catch(e){if(submit.isConnected)warn(e);}
      finally{busy=false;update();}
    };
    update();
  }
  onClose(){this.contentEl.empty();}
}

export function copyExcalidraw(app:App,tree:OutlineTree,path:string,entry:Entry,current:()=>boolean){
  const root=tree.byId.get(entry.id),kind=cardKind(entry);
  if(!root||root.entry!==entry||!kind||entry.unsafeMetadata)throw Error("节点已变化或无法识别，请重新选择。");
  const check=blockCheck(tree.text,path);
  check(entry.id);
  const copy=(selected:Entry[],section:string)=>{
    if(!current())throw Error("原笔记已变化，请重新选择。");
    for(const e of selected)check(e.id);
    const elements=cardElements(path,entry,kind,selected,section);
    return navigator.clipboard.writeText(JSON.stringify({type:"excalidraw/clipboard",elements,files:{}})).then(()=>{
      new Notice("已复制，粘贴到 Excalidraw 画布。选中后可运行「查看 Excalidraw 卡片详情」。");
    });
  };
  const items=kind==="struct"||kind==="class"?members(tree,root,kind):[];
  if(items.length)new MemberPicker(app,entry,items,copy).open();
  else void copy([],"").catch(warn);
}

type ReadNode=(node:IndexedNode)=>Promise<void>;

class CardDetails extends CodeOutlineModal {
  private render?:ReturnType<typeof noteRenderer>;
  constructor(app:App,private node:IndexedNode,private rows:Entry[],private read:ReadNode,private store:SourceStore){super(app);}
  onOpen(){
    const {path,entry}=this.node,box=this.contentEl,render=this.render=noteRenderer(this.app,path,true);
    box.addClass("co-modal","co-card-details");
    box.createEl("h2",{text:entry.title});
    box.createEl("code",{text:entry.ref.path+" · "+label(entry.ref)+" · "+entry.ref.sha.slice(0,8)});
    if(entry.fieldType||declaration(entry)?.field)this.fieldInfo(box.createDiv("co-flex"),entry);
    box.createDiv("co-flex").createEl("button",{text:"打开源码阅读器"}).onclick=()=>{
      this.close();
      void this.read(this.node).catch(e=>new Notice(String(e)));
    };
    annotationContent(box,entry,render);
    if(!this.rows.length)return;
    const kind=cardKind(entry);
    box.createEl("h3",{text:(kind==="function"?"调用点":kind==="class"?"成员":"字段")+" · "+this.rows.length});
    for(const row of this.rows){
      const el=box.createDiv("co-card-member");
      el.createEl("code",{text:label(row.ref)});
      const content=el.createDiv();
      const title=content.createDiv("co-flex");
      title.createEl("strong",{text:row.title});
      if(row.fieldType||declaration(row)?.field)this.fieldInfo(title,row);
      if(row.note)inlineNote(content.createDiv(),row.note,render.openLink);
    }
  }
  private fieldInfo(host:HTMLElement,field:Entry){
    if(field.fieldGroup)host.createSpan({text:field.fieldGroup});
    if(field.fieldType){host.createEl("code",{text:field.fieldType});return;}
    const button=host.createEl("button",{text:"查看类型",attr:{title:"读取固定版本的源码声明"}});
    button.onclick=async()=>{
      button.disabled=true;
      try{
        const lines=await this.store.get(field.ref);
        if(!button.isConnected)return;
        const {type,raw}=fieldDescription(field,lines);
        const code=host.createEl("code",{text:type||raw||"未找到声明"});
        code.title=raw;
        button.remove();
      }catch(e){if(button.isConnected){button.disabled=false;warn(e);}}
    };
  }
  onClose(){this.render?.unload();this.contentEl.empty();}
}

type DrawingView={
  file?:{path:string};
  getViewSelectedElements?:(frames:boolean)=>DrawingElement[];
  getViewElements?:()=>DrawingElement[];
  excalidrawAPI?:{
    getAppState?:()=>{viewModeEnabled?:boolean};
    selectElements?:(elements:DrawingElement[])=>void;
  };
  addElements?:(options:{newElements:DrawingElement[];newElementsOnTop:true;save:false})=>Promise<boolean>;
};

export function drawingView(app:App):DrawingView|undefined{
  const view=app.workspace.activeLeaf?.view;
  if(view?.getViewType()==="excalidraw")return view as DrawingView;
}

function selection(view:DrawingView){
  if(!view.getViewSelectedElements)throw Error("当前视图无法读取选区，请使用卡片上的笔记链接。");
  const selected=view.getViewSelectedElements(false),scene=view.getViewElements?.()??selected;
  const headers=selected.filter(e=>e.customData?.codeOutline);
  const member=selected[0]?.customData?.codeOutlineMember;
  if(!headers.length&&member&&selected.every(e=>e.customData?.codeOutlineMember?.id===member.id&&
      e.customData.codeOutlineMember.url===member.url)){
    // Resolve through the actual group, even when the same card was pasted twice.
    for(const e of scene)if(e.customData?.codeOutline&&selected.every(row=>row.groupIds.includes(e.groupIds[0])))headers.push(e);
  }
  const header=headers[0],group=header?.groupIds[0];
  if(headers.length!==1||selected.some(e=>e!==header&&!e.groupIds.includes(group)))
    throw Error("请在画布上选中一张 Code Outline 卡片或一个成员。");
  const elements=group?scene.filter(e=>e.groupIds.includes(group)):[header];
  const focus=selected.some(e=>e.id===header.id)?undefined:member;
  const stamp=JSON.stringify([view.file?.path,selected.map(e=>e.id),elements]);
  return {header,elements,focus,stamp};
}

async function selectedCard(app:App,index:VaultIndex){
  const view=drawingView(app);
  if(!view)throw Error("请先打开 Excalidraw 画布。");
  const {header,elements,focus,stamp}=selection(view);
  const data=header.customData!.codeOutline!;
  const link=header.link?.match(/^\[\[([^|\]]+)(?:\|[^\]]*)?\]\]$/)?.[1];
  const target=link&&targetParts(link);
  if(data.version!==1||!target||!target.file||target.id!==data.id)
    throw Error("卡片链接无法识别，请从原节点重新复制。");
  const path=target.file+".md";
  const verify=()=>{
    if(drawingView(app)!==view||selection(view).stamp!==stamp)
      throw Error("画布或选区已变化，请重新选择卡片。");
  };
  const {requestedText}=await index.refreshForLink(undefined,path);
  verify();
  if(requestedText===undefined)throw Error("找不到卡片来源，请核对笔记路径。");
  const check=blockCheck(requestedText,path);
  check(target.id);
  const tree=new OutlineTree(requestedText),root=tree.byId.get(target.id);
  const kind=root&&cardKind(root.entry);
  if(!root||!kind||root.entry.unsafeMetadata||root.entry.ref.url!==data.url||kind!==data.kind)
    throw Error("来源节点已变化，请重新核对卡片。");
  const rows=members(tree,root,kind);
  const byId=new Map(rows.map(e=>[e.id,e]));
  const resolve=(source:{id:string;url:string})=>{
    check(source.id);
    const row=byId.get(source.id);
    if(!row||row.ref.url!==source.url)throw Error("成员已变化，请重新核对卡片。");
    return row;
  };
  return {view,header,elements,verify,path,requestedText,kind,entry:root.entry,rows,resolve,focus:focus&&resolve(focus)};
}

export async function addCardMembers(app:App,index:VaultIndex){
  const {view,header,elements,verify,path,requestedText,kind,entry,rows,resolve}=await selectedCard(app,index);
  if(kind!=="struct"&&kind!=="class")throw Error("请选择数据结构或 class 卡片。");
  if(!view.addElements||!view.getViewElements)throw Error("当前 Excalidraw 不支持追加，请从原节点重新复制。");
  const editable=()=>!view.excalidrawAPI?.getAppState?.().viewModeEnabled;
  if(!header.groupIds.length||header.type!=="rectangle"||header.height<=0||header.width/header.height<1.6||
    elements.some(e=>e.angle||e.locked)||!editable())
    throw Error("请在编辑模式选择未旋转、未锁定且保留分组的卡片。");
  const existing=new Set<Entry>();
  for(const e of elements){
    if(e.id===header.id)continue;
    if(e.customData?.codeOutlineMember)existing.add(resolve(e.customData.codeOutlineMember));
    else if(e.type!=="text")throw Error("卡片含旧版成员或其他图形，请从原节点重新复制。");
  }
  const items=rows.filter(e=>!existing.has(e));
  if(!items.length)throw Error(rows.length?"卡片已包含全部成员。":"来源笔记中还没有记录成员。");
  const bottom=Math.max(...elements.map(e=>e.y+e.height));
  new MemberPicker(app,entry,items,async(selected,section,active)=>{
    const next=await index.refreshForLink(undefined,path);
    if(!active())return;
    if(next.requestedText!==requestedText)throw Error("来源笔记已变化，请重新选择。");
    verify();
    if(!editable())throw Error("请先切换到画布编辑模式。");
    for(const e of selected)resolve({id:e.id,url:e.ref.url});
    const newElements=cardElements(path,entry,kind,selected,section,{header,bottom});
    if(!await view.addElements!({newElements,newElementsOnTop:true,save:false}))
      throw Error("无法添加成员，请检查画布的编辑状态。");
    if(drawingView(app)===view)view.excalidrawAPI?.selectElements?.([...elements,...newElements]);
  },true).open();
}

export async function showCardDetails(app:App,index:VaultIndex,store:SourceStore,read:ReadNode){
  const {path,entry,rows,focus}=await selectedCard(app,index);
  new CardDetails(app,{path,entry:focus??entry},focus?[]:rows,read,store).open();
}
