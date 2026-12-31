import type {App} from "obsidian";
import {declaration} from "./declarations";
import type {Entry} from "./formats";
import {CodeOutlineModal} from "./modal-base";
import {contains,label} from "./ranges";
import {rustClasses,rustSymbols,type RustSymbol} from "./rust-class";
import {legacyRustName} from "./rust-titles";
import type {SourceStore} from "./source";
import type {OutlineTree} from "./tree";

type Node=OutlineTree["nodes"][number];
type Rename={node:Node;title:string};

function targetKind({entry:e,parent}:Node):RustSymbol["kind"]|undefined{
  if(!/\.rs$/i.test(e.ref.path)||e.unsafeMetadata)return;
  if(e.kind==="trait"||e.kind==="impl"||e.kind==="call"||e.kind==="flow")return;
  const decl=declaration(e);
  if(decl?.field)return parent&&contains(parent.entry.ref,e.ref)?"field":undefined;
  if(decl)return "struct";
  if(e.kind==="block"&&(parent?.entry.kind!=="class"||!contains(parent.entry.ref,e.ref)))return;
  if(!e.kind&&!/^\w+\(\)$/.test(e.title))return;
  return e.kind||"function";
}

function replacement(entry:Entry,kind:RustSymbol["kind"],symbols:RustSymbol[],lines:string[]){
  const {ref,title}=entry;
  if(ref.end>lines.length)return;
  const decl=declaration(entry);
  let matches=symbols.filter(s=>s.kind===kind&&s.ref.start===ref.start&&s.ref.end===ref.end);
  // A class can cover only one impl, or a selection containing several types.
  if(kind==="class"&&!matches.length)matches=rustClasses(lines,ref).map(g=>({kind,ref:g.ref,title:g.name}));
  const eligible=matches.filter(s=>{
    if(decl?.field&&!(s.title===decl.qualified||s.title.endsWith("::"+decl.qualified)))return false;
    if(decl&&!decl.field&&s.title.split(/::| /).at(-1)!==decl.name)return false;
    return legacyRustName(title,s.title,ref.path);
  });
  if(eligible.length!==1||eligible[0].title===title)return;
  return eligible[0].title;
}

export class RustTitleMigration extends CodeOutlineModal{
  private live=false;
  constructor(app:App,private store:SourceStore,private tree:OutlineTree,
    private save:(selected:Rename[])=>boolean){super(app);}

  onOpen(){
    this.live=true;
    const root=this.contentEl;
    root.addClass("co-modal","co-title-migration");
    root.createEl("h2",{text:"补全本篇 Rust 节点标题"});
    root.createDiv({cls:"co-parent-help",text:"仅更新勾选的定义和成员。保留块 ID、源码链接、注释和大纲标题。可一次撤销。"});
    const status=root.createDiv({attr:{"aria-live":"polite"}});
    const panel=root.createDiv("co-class-editor");
    panel.hidden=true;
    const all=panel.createEl("label");
    const toggle=all.createEl("input",{type:"checkbox"});
    all.createSpan({text:"全选"});
    const list=panel.createDiv("co-class-members");
    const error=root.createDiv({cls:"co-parent-help",attr:{role:"alert"}});
    const actions=root.createDiv("co-form-actions");
    actions.createEl("button",{type:"button",text:"取消"}).onclick=()=>this.close();
    const confirm=actions.createEl("button",{type:"button",cls:"mod-cta",text:"应用所选"});
    confirm.disabled=true;
    const choices=new Map<HTMLInputElement,Rename>();
    const selected=()=>[...choices].filter(([box])=>box.checked).map(([,change])=>change);
    const refresh=()=>{
      const count=selected().length;
      toggle.checked=count===choices.size;
      toggle.indeterminate=count>0&&!toggle.checked;
      confirm.textContent="应用所选（"+count+"）";
      confirm.disabled=!count;
    };
    toggle.onchange=()=>{for(const box of choices.keys())box.checked=toggle.checked;refresh();};
    confirm.onclick=()=>{
      try{if(this.save(selected()))this.close();}
      catch(e){error.textContent=e instanceof Error?e.message:String(e);}
    };
    const files=new Map<string,Node[]>();
    for(const node of this.tree.nodes){
      if(!targetKind(node))continue;
      const key=node.entry.ref.url.split("#")[0];
      const entries=files.get(key)??[];
      entries.push(node);files.set(key,entries);
    }
    const scan=async()=>{
      const failed:string[]=[];
      let checked=0;
      for(const nodes of files.values()){
        if(!this.live)return;
        const ref=nodes[0].entry.ref;
        status.textContent="核对源码 "+(++checked)+" / "+files.size+" · "+ref.path;
        let lines:string[];
        try{lines=await this.store.get(ref,false);}
        catch{failed.push(ref.path+" @ "+ref.sha.slice(0,8));continue;}
        if(!this.live)return;
        const symbols=rustSymbols(lines,ref);
        for(const node of nodes){
          const {entry}=node;
          const title=replacement(entry,targetKind(node)!,symbols,lines);
          if(!title)continue;
          const row=list.createEl("label");
          const box=row.createEl("input",{type:"checkbox"});
          box.checked=true;box.onchange=refresh;
          choices.set(box,{node,title});
          const text=row.createSpan({text:entry.title+" → "+title});
          text.createEl("small",{text:ref.path+" "+label(entry.ref)+" · "+ref.sha.slice(0,8)});
        }
      }
      if(!this.live)return;
      status.textContent=choices.size?"可补全 "+choices.size+" 个标题。":"没有可明确补全的 Rust 标题。";
      if(failed.length)error.textContent="未读取，已跳过 · "+failed.join("、");
      panel.hidden=!choices.size;
      refresh();
    };
    void scan().catch(e=>{if(this.live)error.textContent=String(e);});
  }
  onClose(){this.live=false;this.contentEl.empty();}
}
