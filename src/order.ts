import {cardKind} from "./excalidraw-card";
import { StateEffect } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { App, editorInfoField, Menu, Notice, setIcon } from "obsidian";
import type { Entry } from "./formats";
import {canConvertClass} from "./class-conversion";
import {rustNode} from "./rust-members";
import {declaration} from "./declarations";
import type { Move } from "./tree";
import { readState, writeState } from "./local-state";
import { noteScope } from "./reading-state";

export const orderChanged=StateEffect.define<null>();
type Prefs={numbered:boolean;manual:Set<string>};
export type OrderRequest=Move|{type:"share"|"shareTree"|"copyLink"|"copyCard"|"copyExcalidraw"|"associate"|"later"|"incoming"|"group"|"access"|"newTrait"|"rustMembers"|"rustConvert"}|{type:"promote"|"field";line:number}|{type:"sort"}|{type:"chooseBefore"}|{type:"chooseAfter"}|{type:"edit"}|{type:"transfer"}|{type:"splitOutline"}|{type:"convertClass"};
type OrderedRow={entry:Entry;block:string;parent?:string;hasChildren:boolean;ordinal:string};
type Drag={view:EditorView;root?:string;row:OrderedRow;doc:EditorView["state"]["doc"];target?:HTMLElement};

// One set of controls for the CM widget and the reader. Drag data never
// contains Markdown; only drags started in this view are accepted.
export class OrderControls {
  private cache=new Map<string,Prefs>();
  private drag?:Drag;
  constructor(private app:App,private run:(view:EditorView,entry:Entry,request:OrderRequest,root?:string)=>void) {}

  addField(view:EditorView,entry:Entry,line:number) {
    this.run(view,entry,{type:"field",line});
  }

  scope(view:EditorView) {
    return noteScope(this.app,view.state.field(editorInfoField,false)?.file?.path);
  }

  settings(scope:string) {
    let prefs=this.cache.get(scope);
    if(!prefs) {
      prefs={numbered:false,manual:new Set()};
      if(scope) try {
        const raw=JSON.parse(readState(window.localStorage,"order:"+scope)||"{}") as {numbered?:unknown;manual?:unknown[]};
        prefs.numbered=raw.numbered===true;
        if(Array.isArray(raw.manual)) for(const id of raw.manual)
          if(typeof id==="string")prefs.manual.add(id);
      } catch { /* The editor remains usable without local storage. */ }
      this.cache.set(scope,prefs);
    }
    return prefs;
  }

  private save(scope:string) {
    const prefs=this.settings(scope);
    if(scope) try {
      writeState(window.localStorage,"order:"+scope,JSON.stringify({numbered:prefs.numbered,manual:[...prefs.manual]}));
    } catch { /* Session only. */ }
  }

  remember(path:string,ids:readonly string[]){
    if(!ids.length)return;
    const scope=noteScope(this.app,path);
    for(const id of ids)this.settings(scope).manual.add(id);
    this.save(scope);
  }

  manual(view:EditorView,id:string,enabled=true) {
    if(!id)return;
    const prefs=this.settings(this.scope(view));
    if(enabled)prefs.manual.add(id);else prefs.manual.delete(id);
    this.save(this.scope(view));
  }

  toggleNumbers(view:EditorView) {
    const prefs=this.settings(this.scope(view));
    prefs.numbered=!prefs.numbered;
    this.save(this.scope(view));
    view.dispatch({effects:orderChanged.of(null)});
  }

  private clear() {
    if(this.drag?.target)delete this.drag.target.dataset.coDrop;
    this.drag=undefined;
  }

  bind(view:EditorView,row:OrderedRow,line:HTMLElement,slot:HTMLElement,numbered:boolean,root?:string,projected=false) {
    const {entry,ordinal}=row;
    const fixed=projected||entry.id===root;
    const handle=slot.createEl("button",{type:"button",cls:"co-grip"});
    handle.dataset.orderId=entry.id;
    handle.title=projected?"节点操作":fixed?"子节点排序":"拖动排序 · Shift 跨层级 · 右键更多操作";
    handle.setAttribute("aria-label",(projected?"节点操作 ":"调整顺序 ")+entry.title);
    setIcon(handle,projected?"ellipsis":fixed?"list-ordered":"grip-vertical");
    let number:HTMLElement|undefined;
    const showNumber=(on:boolean)=>{
      if(!on) {number?.remove();number=undefined;return;}
      if(number)return;
      number=slot.createSpan({cls:"co-ordinal",text:ordinal.split(".").at(-1)});
      handle.after(number);
      number.title=ordinal;
      number.setAttribute("aria-label","编号 "+ordinal);
    }
    showNumber(numbered);
    const run=(request:OrderRequest)=>this.run(view,entry,request,root);
    const menu=(event:MouseEvent)=>{
      event.preventDefault();event.stopPropagation();
      const popup=new Menu();
      const item=(label:string,action:()=>void)=>popup.addItem(i=>i.setTitle(label).onClick(action));
      if(!fixed) {
        for(const [type,label] of [["up","上移"],["down","下移"],["first","移到最前"],["last","移到最后"],
          ["chooseBefore","移到指定节点之前…"],["chooseAfter","移到指定节点之后…"],["edit","修改父节点…"]] as const)
          item(label,()=>run({type}));
        popup.addSeparator();
      }
      item("复制…",()=>{
        const copy=new Menu();
        copy.addItem(i=>i.setTitle("普通双链").onClick(()=>run({type:"copyLink"})));
        copy.addItem(i=>i.setTitle("可展开卡片").onClick(()=>run({type:"copyCard"})));
        if(cardKind(entry))copy.addItem(i=>i.setTitle("Excalidraw 卡片").onClick(()=>run({type:"copyExcalidraw"})));
        copy.showAtMouseEvent(event);
      });
      item("只分享此节点",()=>run({type:"share"}));
      item("分享子树",()=>run({type:"shareTree"}));
      item("谁引用了它",()=>run({type:"incoming"}));
      const decl=declaration(entry);
      if(!decl||decl.field)item(decl?"已记录访问":"关联字段",()=>run({type:"access"}));
      if(entry.kind==="function"&&!row.parent)item("管理函数版本组…",()=>run({type:"group"}));
      if(entry.kind==="call"){
        item("进入或关联定义",()=>run({type:"associate"}));
        item("标为待分析",()=>run({type:"later"}));
      }
      for(const [line,note] of entry.lineNotes)
        item((declaration(entry)?.field===""?"提升行批注为字段":"提升行批注为节点")+" · L"+line+" "+note.slice(0,20),()=>run({type:"promote",line}));
      popup.addSeparator();
      if(!projected&&canConvertClass(entry))item("转换为 Rust class…",()=>run({type:"convertClass"}));
      if(!projected&&/\.rs$/i.test(entry.ref.path))item("新建 Trait",()=>run({type:"newTrait"}));
      if(!projected&&rustNode(entry))item("Rust 成员与归属…",()=>run({type:"rustMembers"}));
      if(!projected&&/\.rs$/i.test(entry.ref.path)&&!decl&&(!entry.kind||entry.kind==="block"))
        item("识别并转换 Rust 节点…",()=>run({type:"rustConvert"}));
      if(!projected&&!decl?.field)item("拆分为独立大纲…",()=>run({type:"splitOutline"}));
      item("复制 / 移动子树到其他笔记…",()=>run({type:"transfer"}));
      if(projected){popup.showAtMouseEvent(event);return;}
      if(row.hasChildren) item("按源码行号整理子节点",()=>run({type:"sort"}));
      const manual=this.settings(this.scope(view)).manual.has(entry.id);
      item(manual?"新子节点改为按源码行号插入":"新子节点改为手动排序",()=>{
        this.manual(view,entry.id,!manual);
        new Notice(manual?"新子节点将按源码行号插入。":"新子节点将追加到末尾。");
      });
      popup.showAtMouseEvent(event);
    };
    handle.onclick=menu;
    line.addEventListener("contextmenu",event=>{
      if(!(event.target as HTMLElement).closest("a,input,textarea,select,.co-reader-detail,.co-note,.co-reader-note"))menu(event);
    });
    if(projected)return showNumber;
    if(!fixed) {
      handle.draggable=true;
      handle.ondragstart=e=>{
        if(!e.dataTransfer)return;
        e.stopPropagation();
        this.clear();
        this.drag={view,root,row,doc:view.state.doc};
        e.dataTransfer.effectAllowed="move";
        e.dataTransfer.setData("application/x-code-outline-node",entry.id);
      };
      handle.ondragend=()=>this.clear();
      line.addEventListener("keydown",e=>{
        if(e.isComposing || e.ctrlKey || e.metaKey || !(e.target as Element).matches(".co-grip,.co-title,.co-reader-name"))return;
        if(e.key==="Escape" && e.target===handle) {
          e.preventDefault();e.stopPropagation();
          line.querySelector<HTMLElement>(".co-title,.co-reader-name")?.focus();
          return;
        }
        let type:Move["type"]|undefined;
        if(e.altKey && e.key==="ArrowUp")type=e.shiftKey?"first":"up";
        if(e.altKey && e.key==="ArrowDown")type=e.shiftKey?"last":"down";
        if(e.key==="Tab" && !e.altKey && e.target===handle)type=e.shiftKey?"outdent":"indent";
        if(!type)return;
        e.preventDefault();e.stopPropagation();
        if(type==="outdent" && root && row.parent===root)return;
        run({type});
      });
    }
    const drop=(e:DragEvent)=>{
      const d=this.drag;
      if(!d || d.view!==view || d.root!==root)return;
      e.preventDefault();e.stopPropagation();
      if(d.target) delete d.target.dataset.coDrop;
      const rect=line.getBoundingClientRect();
      const y=(e.clientY-rect.top)/Math.max(1,rect.height);
      const type=e.shiftKey && y>=.25 && y<=.75?"inside":y<.5?"before":"after";
      const allowed=d.doc===view.state.doc && d.row.block===row.block &&
        d.row.entry.id!==entry.id && !row.ordinal.startsWith(d.row.ordinal+".") &&
        (!fixed || type==="inside") && (e.shiftKey || d.row.parent===row.parent);
      if(e.dataTransfer)e.dataTransfer.dropEffect=allowed?"move":"none";
      if(e.type==="drop") {
        this.clear();
        if(allowed)this.run(view,d.row.entry,{type,target:entry.id,cross:e.shiftKey},root);
      } else if(allowed) {
        line.dataset.coDrop=type;d.target=line;
      }
    };
    line.ondragover=drop;
    line.ondrop=drop;
    line.ondragleave=e=>{if(!(e.relatedTarget instanceof line.ownerDocument.defaultView!.Node) || !line.contains(e.relatedTarget))delete line.dataset.coDrop;};
    return showNumber;
  }
}
