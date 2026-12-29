import {CodeOutlineModal} from "./modal-base";
import {App,Notice} from "obsidian";
import {lifeProblem,matchLife,categories,pinAccess,type Life} from "./lifecycle";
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
      if(!select.value&&record&&!match){
        if(alias.value!==record.alias||before.value!==record.before||after.value!==record.after||
          trigger.value!==record.trigger||category.value!==record.category)throw Error("访问待复核，请重选访问后保存对象修改。");
        return record;
      }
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

export class LifeView extends CodeOutlineModal{
  private observer?:ResizeObserver;
  constructor(app:App,private block:ReferenceBlock,private path:string,private index:VaultIndex,
    private store:SourceStore,private step:(i:number)=>void){super(app);}
  onClose(){this.observer?.disconnect();this.contentEl.empty();}
  onOpen(){void this.draw().catch(e=>new Notice(String(e)));}
  private async snapshot(){
    const {nodes,failed,conflicts}=await this.index.refresh();
    return new ReferenceCatalog(this.app,nodes,failed,conflicts);
  }
  private async draw(){
    let catalog=await this.snapshot();
    const root=this.contentEl;
    if(!root.isConnected)return;
    root.addClass("co-modal","co-lifetime");
    root.createEl("h2",{text:"按对象查看 · "+this.path});
    const help=root.createDiv("co-parent-help");
    const steps=this.block.links,aliases=[...new Set(steps.flatMap(l=>l.context?.life?.records.map(r=>r.alias)??[]))];
    const tools=root.createDiv("co-flex"),filter=tools.createEl("select",{attr:{"aria-label":"筛选对象"}});
    filter.createEl("option",{text:"全部对象"}).value="";
    for(const text of aliases)filter.createEl("option",{text}).value=text;
    const body=root.createDiv("co-life-scroll");
    let narrow=false,selected:string|undefined;
    const render=()=>{
      help.textContent="按作者编排展示，线程先后未知。"+(narrow?"仅列有记录或标记异常的步骤。":"空白表示缺少记录。")+catalog.warning;
      body.empty();
      const names=filter.value?[filter.value]:aliases;
      const list=narrow?body.createEl("ol",{cls:"co-life-list"}):undefined;
      const table=narrow?undefined:body.createEl("table");
      const head=table?.createEl("thead").createEl("tr"),rows=table?.createEl("tbody");
      for(const text of ["步骤",...names])head?.createEl("th",{text});
      for(const [i,l] of steps.entries()){
        const n=catalog.lookup(l.link,this.path),life=l.context?.life;
        if(narrow&&!life?.error&&!life?.records.some(r=>names.includes(r.alias)))continue;
        const row=list?list.createEl("li",{attr:{value:String(i+1)}}):rows!.createEl("tr");
        row.dataset.stepId=l.id;
        const title=row.createEl(list?"div":"th",{text:(i+1)+" · "+(n?.entry.title||l.link),cls:"co-life-title"});
        title.createEl("button",{text:"来源步骤"}).onclick=()=>{
          try{this.step(i);this.close();}catch(e){new Notice(String(e));}
        };
        if(life?.error)title.createDiv({text:life.error});
        if(!n)title.createDiv({text:"来源 · "+catalog.missing(l.link,this.path)+"，请修复引用"});
        if(l.context?.markdown){
          const note=title.createEl("details");note.createEl("summary",{text:"注解"});
          note.createDiv({text:l.context.markdown});
        }
        const accesses=n?catalog.accesses(n):[];
        for(const alias of names){
          const cell=rows?row.createEl("td"):row;
          for(const r of life?.records.filter(x=>x.alias===alias)??[]){
            const match=n&&matchLife(r,accesses),td=cell.createDiv("co-life-event");
            td.createEl("strong",{text:(list?r.alias+" · ":"")+r.operation+" · "+r.object+" · "+r.category});
            td.createDiv({text:(r.before||"未知")+" → "+(r.after||"未知")});
            td.createDiv({text:r.trigger});
            if(!match){
              td.createDiv({text:"待复核 · "+(n?lifeProblem(r,n,accesses):"来源失效")+"，请回来源步骤重选访问"});
              continue;
            }
            const open=async(field:boolean)=>{
              const c=await this.snapshot(),source=c.current(match.source);
              if(!root.isConnected)return;
              if(c.lookup(l.link,this.path)!==source)throw Error("步骤引用已变化，请重新检查。");
              const current=c.accesses(source),fresh=matchLife(r,current);
              if(!fresh)throw Error(lifeProblem(r,source,current)+"，请重新检查。");
              if(fresh.target!==c.current(match.target!))throw Error("字段声明已改绑，请重新检查。");
              const ref=field?fresh.target.entry.ref:fileRange(fresh.source.entry.ref,r.line,r.line);
              new ProofModal(this.app,this.store,ref,r.alias+" · "+r.qualified,fresh.access.note).open();
            };
            for(const field of [false,true])td.createEl("button",{text:field?r.qualified:"L"+r.line}).onclick=()=>void open(field).catch(e=>new Notice(String(e)));
          }
        }
      }
    };
    const resize=()=>{
      const next=root.clientWidth>0&&root.clientWidth<500;
      if(next===narrow&&body.childElementCount)return;
      const focused=body.contains(root.ownerDocument.activeElement);
      narrow=next;
      filter.value=selected??(narrow?aliases[0]??"":"");
      render();
      if(focused)filter.focus();
    };
    filter.onchange=()=>{selected=filter.value;render();body.scrollTop=0;};
    tools.createEl("button",{text:"重新检查"}).onclick=()=>void this.snapshot().then(c=>{
      if(root.isConnected){catalog=c;render();}
    }).catch(e=>new Notice(String(e)));
    resize();
    if(typeof ResizeObserver!=="undefined"){
      this.observer=new ResizeObserver(resize);this.observer.observe(root);
    }
    if(!aliases.length)root.createDiv({text:"暂无对象。编辑步骤注解，从已记录访问中选择证据。"});
  }
}
