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
function validChoice(item:Choice){
  return item&&validPin(item.node)&&typeof item.lastTitle==="string"&&
    (item.via===undefined||item.via&&validPin(item.via.call)&&validPin(item.via.definition));
}

// One instance per plugin. Only stable coordinates survive a restart.
export class ExcerptBasket extends Excerpt {
  private listeners=new Set<()=>void>();
  private key:string;
  locked=false;
  warning="";
  constructor(app:App,private storage=()=>window.localStorage){
    super();
    this.key="excerpt-basket:"+noteScope(app,"basket");
    let raw;
    try{raw=readState(storage(),this.key);}
    catch{this.warning="本机存储不可用，本次选择可能无法恢复。";return;}
    if(raw==null)return;
    try{
      const data=JSON.parse(raw);
      if(data.version!==1||!Array.isArray(data.items)||!data.items.every(validChoice))throw Error();
      this.items=data.items;
      this.reindex();
    }catch{
      this.locked=true;
      this.warning="摘录草稿损坏或版本不支持，已保留原数据。重置后可重新选择。";
    }
  }
  subscribe(update:()=>void){
    this.listeners.add(update);update();
    return ()=>{this.listeners.delete(update);};
  }
  private notify(){for(const update of this.listeners)update();}
  save(){
    if(this.locked)return;
    try{
      const store=this.storage();
      if(!store)throw Error();
      writeState(store,this.key,JSON.stringify({version:1,items:this.items}));
      this.warning="";
    }catch{
      const warning=this.size?"摘录未保存到本机，重启可能丢失。":"清空未保存，重启可能恢复旧草稿。";
      if(this.warning!==warning)new Notice(warning);
      this.warning=warning;
    }
    this.notify();
  }
  protected changed(){super.changed();this.save();}
  clear(){this.locked=false;super.clear();}
  toggle(node:IndexedNode,via?:Arrival){
    return !this.locked&&super.toggle(node,via);
  }
  dispose(){this.listeners.clear();}
}

export type BasketControls={basket:ExcerptBasket;open:()=>void};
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
    box.indeterminate=stale;
    const others=count-Number(checked);
    box.title="摘录 "+node.entry.title+" · L"+node.entry.ref.start+
      (stale?" · 来源已变化，打开摘录篮核对":others?" · 其他入口已选 "+others+" 次":"");
    box.setAttribute("aria-label",box.title);
  };
  box.onchange=()=>{if(!basket.toggle(node,via)){update();open();}};
  update();
  return update;
}
