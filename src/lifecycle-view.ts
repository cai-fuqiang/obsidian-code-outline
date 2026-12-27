import {App,Modal,Notice} from "obsidian";
import {matchLife,categories,pinAccess,type Life} from "./lifecycle";
import type {AccessRow} from "./field-access";
import type {ReferenceBlock} from "./reference-format";
import {ReferenceCatalog} from "./reference-catalog";
import type {SourceStore} from "./source";
import {fileRange} from "./ranges";
import {ProofModal} from "./proof";
import type {VaultIndex} from "./vault-index";

export function lifeForm(root:HTMLElement,records:Life[],rows:AccessRow[]){
  const panel=root.createEl("details");panel.open=!!records.length;
  panel.createEl("summary",{text:"对象与访问 · 仅在本流程有效"});
  panel.createDiv({cls:"co-parent-help",text:"保存对象前，请将所有写入设备升级到 1.2.0。旧版编辑本步注解会删除对象记录。"});
  const list=panel.createDiv();
  const forms:(()=>Life)[]=[];
  const add=(record?:Life)=>{
    const box=list.createDiv("co-life-record");
    const select=box.createEl("select",{attr:{"aria-label":"已记录访问"}});
    const match=record&&matchLife(record,rows);
    select.createEl("option",{text:record&&!match?"待复核 · 请选择新的访问":"选择已记录访问"}).value="";
    rows.forEach((r,i)=>{
      const a=r.access;
      const opt=select.createEl("option",{text:"L"+a.line+" · "+a.operation+" "+a.object+" · "+a.qualified+" "+(r.error??"")});
      opt.disabled=!!r.error||!r.target;opt.value=String(i);if(r===match)opt.selected=true;
    });
    const fields=box.createDiv("co-flex");
    const input=(text:string,value="")=>fields.createEl("label",{text}).createEl("input",{type:"text",value});
    const alias=input("对象别名",record?.alias),before=input("变化前",record?.before),after=input("变化后",record?.after);
    const trigger=input("条件或并发关系",record?.trigger);
    const category=fields.createEl("select",{attr:{"aria-label":"证据类别"}});
    for(const text of categories)category.createEl("option",{text}).value=text;
    category.value=record?.category??"待验证";
    const get=()=>{
      if(!select.value&&record&&!match)return record;
      if(!select.value)throw Error("请选择唯一的访问，或解除对象记录。");
      return {...pinAccess(rows[+select.value]),alias:alias.value.trim(),before:before.value,after:after.value,
        trigger:trigger.value,category:category.value as Life["category"]};
    };
    forms.push(get);
    box.createEl("button",{text:"解除对象记录"}).onclick=()=>{forms.splice(forms.indexOf(get),1);box.remove();};
  };
  records.forEach(add);
  panel.createEl("button",{text:"＋ 对象记录"}).onclick=()=>add();
  return ()=>forms.map(get=>get());
}

export class LifeView extends Modal{
  constructor(app:App,private block:ReferenceBlock,private path:string,private index:VaultIndex,private store:SourceStore){super(app);}
  onClose(){this.contentEl.empty();}
  onOpen(){void this.draw().catch(e=>new Notice(String(e)));}
  private async snapshot(){
    const {nodes,failed}=await this.index.refresh();
    return {catalog:new ReferenceCatalog(this.app,nodes,failed),failed};
  }
  private async draw(){
    const {catalog,failed}=await this.snapshot();
    const root=this.contentEl;
    if(!root.isConnected)return;
    root.addClass("co-modal","co-lifetime");
    root.createEl("h2",{text:"按对象查看 · "+this.path});
    root.createDiv({cls:"co-parent-help",text:"按作者编排展示，线程先后未知。空格表示缺少证据。"+(failed.length?"部分笔记读取失败。":"")});
    const steps=this.block.links,aliases=[...new Set(steps.flatMap(l=>l.context?.life?.records.map(r=>r.alias)??[]))];
    const filter=root.createEl("select",{attr:{"aria-label":"筛选对象"}});
    filter.createEl("option",{text:"全部对象"}).value="";
    for(const text of aliases)filter.createEl("option",{text}).value=text;
    if(root.clientWidth&&root.clientWidth<500&&aliases.length)filter.value=aliases[0];
    const body=root.createDiv("co-life-scroll");
    const render=()=>{
      body.empty();
      const names=filter.value?[filter.value]:aliases;
      const table=body.createEl("table"),head=table.createEl("thead").createEl("tr");
      for(const text of ["步骤",...names])head.createEl("th",{text});
      for(const [i,l] of steps.entries()){
        const n=catalog.lookup(l.link,this.path),row=table.createEl("tr"),life=l.context?.life;
        const title=row.createEl("th",{text:(i+1)+" · "+(n?.entry.title||l.link)});
        if(life?.error)title.createDiv({text:life.error});
        if(!n)title.createDiv({text:"来源失效，请修复引用"});
        if(l.context?.markdown){
          const note=title.createEl("details");note.createEl("summary",{text:"注解"});
          note.createDiv({text:l.context.markdown});
        }
        for(const alias of names){
          const td=row.createEl("td");
          for(const r of life?.records.filter(x=>x.alias===alias)??[]){
            const match=n&&matchLife(r,catalog.accesses(n));
            td.createEl("strong",{text:r.operation+" · "+r.object+" · "+r.category});
            td.createDiv({text:(r.before||"未知")+" → "+(r.after||"未知")});
            td.createDiv({text:r.trigger});
            if(!match){td.createDiv({text:"待复核 · 请在本步注解重选访问"});continue;}
            const open=async(field:boolean)=>{
              const {catalog:c}=await this.snapshot(),source=c.lookup(l.link,this.path);
              const fresh=source&&matchLife(r,c.accesses(source));
              if(!fresh)throw Error("来源或声明已变化，请重新核对。");
              const ref=field?fresh.target!.entry.ref:fileRange(fresh.source.entry.ref,r.line,r.line);
              new ProofModal(this.app,this.store,ref,r.alias+" · "+r.qualified,fresh.access.note).open();
            };
            for(const field of [false,true])td.createEl("button",{text:field?r.qualified:"L"+r.line}).onclick=()=>void open(field).catch(e=>new Notice(String(e)));
          }
        }
      }
    };
    filter.onchange=render;render();
    if(!aliases.length)root.createDiv({text:"暂无对象。编辑步骤注解，从已记录访问中选择证据。"});
  }
}
