import {App,Notice} from "obsidian";
import {Excerpt,type Choice,type Pin,type Arrival} from "./excerpt";
import {kinds,targetParts} from "./kinds";
import {readState,writeState} from "./local-state";
import {noteScope} from "./reading-state";
import {parseRef} from "./source";
import type {IndexedNode} from "./vault-index";

function validPin(p:Pin){
  return p&&typeof p.path==="string"&&!!p.path&&typeof p.id==="string"&&/^co-[a-zA-Z0-9-]+$/.test(p.id)&&
    typeof p.url==="string"&&parseRef(p.url)?.url===p.url&&
    (p.kind===undefined||typeof p.kind==="string"&&Object.hasOwn(kinds,p.kind))&&
    (p.target===undefined||typeof p.target==="string"&&!!targetParts(p.target))&&
    (p.qualified===undefined||typeof p.qualified==="string");
}
function validChoice(value:unknown):value is Choice{
  const item=value as Choice;
  return item&&(item.depth===undefined||Number.isSafeInteger(item.depth)&&item.depth>=0)&&validPin(item.node)&&(item.lastTitle===undefined||typeof item.lastTitle==="string")&&
    (item.via===undefined||item.via&&validPin(item.via.call)&&validPin(item.via.definition));
}
function parseDraft(raw:string):Choice[]|undefined{
  try{
    const data=JSON.parse(raw) as {version?:unknown;items?:unknown[]};
    if(data.version===1&&Array.isArray(data.items)&&data.items.every(validChoice))return data.items;
  }catch{/* Preserve the original bytes until an explicit reset. */}
}

// One instance per plugin. Only stable coordinates survive a restart.
export class ExcerptBasket extends Excerpt {
  private listeners=new Set<()=>void>();
  private key:string;
  private unread=false;
  conflict?:{raw:string;items?:Choice[]};
  locked=false;
  warning="";
  constructor(app:App,private storage=()=>window.localStorage){
    super();
    this.key="excerpt-basket:"+noteScope(app,"basket");
    let raw;
    try{
      const store=storage();
      if(!store)throw Error();
      raw=readState(store,this.key);
    }catch{
      this.unread=true;
      this.warning="未能读取本机草稿，本次选择暂未保存，重启可能丢失。";
      return;
    }
    if(raw==null)return;
    this.loadDraft(parseDraft(raw));
  }
  private loadDraft(items?:Choice[]){
    this.unread=false;
    this.conflict=undefined;
    if(items){
      this.items=items;
      this.reindex();
      this.warning="";
    }else{
      this.locked=true;
      this.warning="摘录草稿损坏或版本不支持，已保留原数据。重置后可重新选择。";
    }
  }
  subscribe(update:()=>void){
    this.listeners.add(update);update();
    return ()=>{this.listeners.delete(update);};
  }
  private notify(){for(const update of this.listeners)update();}
  // After a failed read, a working setItem alone is not enough to save safely.
  // A confirmation applies only to the exact draft shown to the user.
  private canWrite(store:Storage,decision?:"restore"|"overwrite"){
    if(!this.unread)return true;
    const raw=readState(store,this.key);
    if(decision&&this.conflict?.raw!==raw){
      this.conflict=undefined;
      this.warning="本机草稿已变化，本次修改未保存，请重试保存后再核对。";
      return false;
    }
    if(raw==null)return true;
    const items=parseDraft(raw);
    if(!this.revision||decision==="restore"){
      this.loadDraft(items);
      this.revision++;
      return false;
    }
    if(items?.length===0||decision==="overwrite")return true;
    this.conflict={raw,items};
    const warning=(items?"本机已有 "+items.length+" 步草稿。":"本机草稿损坏或版本不支持。")+
      "已保留原数据，本次修改未保存，重启可能丢失。";
    if(this.warning!==warning)new Notice(warning);
    this.warning=warning;
    return false;
  }
  save(decision?:"restore"|"overwrite"){
    if(this.locked)return;
    try{
      const store=this.storage();
      if(!store)throw Error();
      if(this.canWrite(store,decision)){
        writeState(store,this.key,JSON.stringify({version:1,items:this.items}));
        this.unread=false;
        this.conflict=undefined;
        this.warning="";
      }
    }catch{
      this.conflict=undefined;
      const warning=this.size||!this.revision?"摘录未保存到本机，重启可能丢失。":"清空未保存，重启可能恢复旧草稿。";
      if(this.warning!==warning)new Notice(warning);
      this.warning=warning;
    }
    this.notify();
  }
  protected changed(){super.changed();this.save();}
  clear(){this.locked=false;super.clear();}
  appendReviewed(rows:ReturnType<Excerpt["review"]>){
    if(this.locked)throw Error("请先恢复草稿。");
    if(!rows.length||rows.some((r,i)=>r.error||!r.node||!Number.isSafeInteger(r.depth)||
       r.depth<0||r.depth>(rows[i-1]?.depth??-1)+1))throw Error("流程或来源已变化，请重新核对。");
    const items=rows.map(({item,depth})=>({...structuredClone(item),depth}));
    this.items.push(...items);
    this.changed();
  }
  append(nodes:IndexedNode[]){if(this.locked)throw Error("请先恢复草稿。");super.append(nodes);}
  toggle(node:IndexedNode,via?:Arrival){
    return !this.locked&&super.toggle(node,via);
  }
  dispose(){this.listeners.clear();}
}

export type BasketControls={original?:(node:IndexedNode,action:"read"|"source"|"edit"|"link")=>void;basket:ExcerptBasket;open:(focus?:Choice)=>void};
export function bindBasket(button:HTMLButtonElement,basket:ExcerptBasket){
  const badge=button.createSpan({cls:"co-basket-count",attr:{"aria-live":"polite"}});
  return basket.subscribe(()=>{
    badge.textContent=String(basket.size);
    button.title="打开摘录篮 · "+basket.size+" 步"+(basket.warning?" · "+basket.warning:"");
    button.setAttribute("aria-label",button.title);
  });
}

export function basketCheck(parent:HTMLElement,{basket,open}:BasketControls,node:IndexedNode,via?:Arrival){
  const box=parent.createEl("input",{type:"checkbox",cls:"co-excerpt-check"});
  const update=()=>{
    const {checked,count,stale}=basket.status(node,via);
    box.checked=checked;
    parent.closest(".co-flow-step")?.classList.toggle("co-in-basket",checked);
    box.indeterminate=stale;
    const others=count-Number(checked);
    box.title="摘录 "+node.entry.title+" · L"+node.entry.ref.start+
      (stale?" · 来源已变化，打开摘录篮核对":others?" · 其他入口已选 "+others+" 次":"");
    box.setAttribute("aria-label",box.title);
  };
  box.onchange=()=>{if(!basket.toggle(node,via)){update();open(basket.status(node,via).item);}};
  const repeat=parent.createEl("button",{type:"button",text:"＋",cls:"co-excerpt-again",attr:{title:"再添加一次"}});
  repeat.onclick=e=>{e.stopPropagation();if(!basket.locked)basket.addAgain(node,via);};
  update();
  return update;
}
