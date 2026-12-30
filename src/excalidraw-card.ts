import {Notice,type App} from "obsidian";
import {blockLink} from "./archive";
import {declaration} from "./declarations";
import {annotationContent} from "./annotation-window";
import {CodeOutlineModal} from "./modal-base";
import {noteRenderer} from "./note-renderer";
import type {IndexedNode,VaultIndex} from "./vault-index";
import {checkBlockId,type Entry} from "./formats";
import {inlineNote} from "./inline-note";
import {targetParts} from "./kinds";
import {contains,label} from "./ranges";
import {shortRustTitle} from "./rust-titles";
import {OutlineTree} from "./tree";

const themes={
  struct:{ink:"#175c99",tint:"#eaf4ff",border:"#87b9e8"},
  class:{ink:"#126674",tint:"#e0f7fa",border:"#71bdc9"},
  function:{ink:"#6440aa",tint:"#f2edff",border:"#b7a0eb"},
  call:{ink:"#096750",tint:"#e2f8ef",border:"#77c7ad"}
};

export function cardKind(entry:Entry){
  const d=declaration(entry);
  if(d)return d.field?undefined:"struct";
  const k=entry.kind;
  if(k==="function"||k==="call"||k==="class"||k==="struct")return k;
}

function members(tree:OutlineTree,root:OutlineTree["nodes"][number],kind:keyof typeof themes){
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

const memberName=(e:Entry,owner:Entry)=>declaration(e)?.field||shortRustTitle(e,owner)||e.title;

// Keep a single line even for long Rust paths. Excalidraw remeasures text on paste.
function fit(ctx:CanvasRenderingContext2D,value:string,px:number,limit=216){
  ctx.font=px+"px Helvetica, Arial, sans-serif";
  const clean=value.replace(/\s+/g," ").trim().replaceAll("[[","［［").replaceAll("%%","％％");
  const measure=(s:string)=>Math.ceil(ctx.measureText(s).width)+1;
  if(measure(clean)<=limit)return {text:clean,width:measure(clean)};
  const chars=Array.from(clean);
  const part=(n:number)=>chars.slice(0,n).join("")+"…";
  let lo=0,hi=chars.length;
  while(hi-lo>1){
    const mid=Math.floor((lo+hi)/2);
    if(measure(part(mid))<=limit)lo=mid;
    else hi=mid;
  }
  return {text:part(lo),width:measure(part(lo))};
}

function cardClipboard(path:string,entry:Entry,kind:keyof typeof themes,selected:Entry[],ctx:CanvasRenderingContext2D){
  const theme=themes[kind];
  const title=fit(ctx,shortRustTitle(entry)||entry.title,17);
  const rows=selected.map(e=>fit(ctx,memberName(e,entry),15));
  const width=Math.max(104,title.width+32,...rows.map(r=>r.width+32));
  const id=()=>crypto.randomUUID().replaceAll("-","").slice(0,8);
  const groupIds=[id()],updated=Date.now(),elements:object[]=[];
  function element(type:string,x:number,y:number,w:number,h:number,strokeColor:string,backgroundColor:string,extra:object={}){
    elements.push({id:id(),type,x,y,width:w,height:h,angle:0,strokeColor,backgroundColor,
      fillStyle:"solid",strokeWidth:1,strokeStyle:"solid",roughness:0,opacity:100,groupIds,
      frameId:null,roundness:null,seed:Math.floor(Math.random()*2147483647),version:1,
      versionNonce:0,isDeleted:false,boundElements:null,updated,link:null,locked:false,...extra});
  }
  function text(row:ReturnType<typeof fit>,x:number,y:number,size:number,color:string){
    element("text",x,y,row.width,size*1.25,color,"transparent",{
      text:row.text,originalText:row.text,rawText:row.text,fontSize:size,fontFamily:2,
      textAlign:"left",verticalAlign:"top",containerId:null,autoResize:true,lineHeight:1.25});
  }
  // Each selected member has its own shape for arrows. Only the header carries the source link.
  element("rectangle",0,0,width,40,theme.border,theme.tint,{
    roundness:{type:3,value:9},link:blockLink(path,entry,undefined,"native"),
    customData:{codeOutline:{version:1,id:entry.id,kind,url:entry.ref.url}}});
  text(title,(width-title.width)/2,9,17,theme.ink);
  rows.forEach((row,i)=>{
    const y=43+31*i;
    element("rectangle",0,y,width,28,theme.border,"#ffffff",{roundness:{type:3,value:6}});
    text(row,15,y+4,15,"#34475f");
  });
  return JSON.stringify({type:"excalidraw/clipboard",elements,files:{}});
}

class MemberPicker extends CodeOutlineModal {
  constructor(app:App,private root:Entry,private items:Entry[],private copy:(rows:Entry[])=>Promise<boolean>){super(app);}
  onOpen(){
    const box=this.contentEl;
    box.addClass("co-modal","co-card-picker");
    box.createEl("h3",{text:this.root.title});
    const search=box.createEl("input",{type:"search",attr:{placeholder:"搜索成员","aria-label":"搜索成员"}});
    const list=box.createDiv("co-card-choices");
    const controls=box.createDiv("co-flex");
    const clear=controls.createEl("button",{text:"清空"});
    const submit=controls.createEl("button",{text:"只复制名称",cls:"mod-cta"});
    const selected=new Set<Entry>();
    const update=()=>{
      clear.disabled=!selected.size;
      submit.textContent=selected.size?"复制 "+selected.size+" 个成员":"只复制名称";
    };
    const choices=this.items.map(item=>{
      const row=list.createEl("label");
      const check=row.createEl("input",{type:"checkbox"});
      row.createSpan({text:memberName(item,this.root)});
      row.createEl("code",{text:label(item.ref)});
      check.onchange=()=>{if(check.checked)selected.add(item);else selected.delete(item);update();};
      return {row,check,name:(item.title+" "+memberName(item,this.root)).toLowerCase()};
    });
    search.oninput=()=>{
      const filter=search.value.trim().toLowerCase();
      for(const {row,name} of choices)row.hidden=!name.includes(filter);
    };
    clear.onclick=()=>{for(const {check} of choices)check.checked=false;selected.clear();update();};
    submit.onclick=async()=>{
      submit.disabled=true;
      if(await this.copy(this.items.filter(e=>selected.has(e))))this.close();
      else submit.disabled=false;
    };
    update();
  }
  onClose(){this.contentEl.empty();}
}

export function copyExcalidraw(app:App,tree:OutlineTree,path:string,entry:Entry,current:()=>boolean){
  const root=tree.byId.get(entry.id),kind=cardKind(entry);
  if(!root||root.entry!==entry||!kind||entry.unsafeMetadata)throw Error("节点已变化或无法识别，请重新选择。");
  checkBlockId(tree.text,path,entry.id);
  const copy=async(selected:Entry[])=>{
    try{
      if(!current())throw Error("原笔记已变化，请重新选择。");
      const ctx=document.createElement("canvas").getContext("2d");
      if(!ctx)throw Error("无法测量卡片文字。");
      await navigator.clipboard.writeText(cardClipboard(path,entry,kind,selected,ctx));
      new Notice("已复制，粘贴到 Excalidraw 画布。选中后可运行「查看 Excalidraw 卡片详情」。");
      return true;
    }catch(e){new Notice(e instanceof Error?"复制失败 · "+e.message:"无法访问剪贴板");return false;}
  };
  const items=kind==="struct"||kind==="class"?members(tree,root,kind):[];
  if(items.length)new MemberPicker(app,entry,items,copy).open();
  else void copy([]);
}

type SelectedElement={link?:string;customData?:{codeOutline?:{version:number;id:string;kind:string;url:string}}};
export function drawingView(app:App){
  const view=app.workspace.activeLeaf?.view;
  if(view?.getViewType()==="excalidraw")return view as typeof view&{getViewSelectedElements?:(frames:boolean)=>SelectedElement[]};
}

type ReadNode=(node:IndexedNode)=>Promise<void>;

class CardDetails extends CodeOutlineModal {
  private render?:ReturnType<typeof noteRenderer>;
  constructor(app:App,private node:IndexedNode,private rows:Entry[],private read:ReadNode){super(app);}
  onOpen(){
    const {path,entry}=this.node,box=this.contentEl,render=this.render=noteRenderer(this.app,path,true);
    box.addClass("co-modal","co-card-details");
    box.createEl("h2",{text:entry.title});
    box.createEl("code",{text:entry.ref.path+" · "+label(entry.ref)+" · "+entry.ref.sha.slice(0,8)});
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
      content.createEl("strong",{text:row.title+(row.fieldType?" · "+row.fieldType:"")});
      if(row.note)inlineNote(content.createDiv(),row.note,render.openLink);
    }
  }
  onClose(){this.render?.unload();this.contentEl.empty();}
}

export async function showCardDetails(app:App,index:VaultIndex,read:ReadNode){
  const view=drawingView(app);
  if(!view?.getViewSelectedElements)throw Error("当前视图无法读取选区，请使用卡片上的笔记链接。");
  const cards=view.getViewSelectedElements(false).filter(e=>e.customData?.codeOutline);
  if(cards.length!==1)throw Error("请在画布上选中一张完整的 Code Outline 卡片。");
  const card=cards[0],data=card.customData!.codeOutline!;
  const link=card.link?.match(/^\[\[([^|\]]+)(?:\|[^\]]*)?\]\]$/)?.[1];
  const target=link&&targetParts(link);
  if(data.version!==1||!target||!target.file||target.id!==data.id)
    throw Error("卡片链接无法识别，请从原节点重新复制。");
  const path=target.file+".md";
  const {requestedText}=await index.refreshForLink(undefined,path);
  if(requestedText===undefined)throw Error("找不到卡片来源，请核对笔记路径。");
  checkBlockId(requestedText,path,target.id);
  const tree=new OutlineTree(requestedText),root=tree.byId.get(target.id);
  const kind=root&&cardKind(root.entry);
  if(drawingView(app)!==view||!root||!kind||root.entry.unsafeMetadata||root.entry.ref.url!==data.url||kind!==data.kind)
    throw Error("画布或来源节点已变化，请重新核对卡片。");
  new CardDetails(app,{path,entry:root.entry},members(tree,root,kind),read).open();
}
