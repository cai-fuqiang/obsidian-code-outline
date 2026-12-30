import type {App} from "obsidian";
import {CodeOutlineModal} from "./modal-base";
import {prepareClass} from "./class-conversion";
import {label} from "./ranges";
import type {SourceStore} from "./source";
import type {OutlineTree} from "./tree";

type Plan=ReturnType<ReturnType<typeof prepareClass>["build"]>;

export class ClassConversionModal extends CodeOutlineModal{
  private active=false;
  constructor(app:App,private store:SourceStore,private tree:OutlineTree,private id:string,
    private commit:(plan:Plan)=>boolean){super(app,"title");}
  onOpen(){
    this.active=true;
    const root=this.contentEl;
    root.addClass("co-modal","co-class-conversion");
    root.createEl("h2",{text:"转换为 Rust class"});
    const summary=root.createDiv({text:"正在查找同一文件中的结构体与实现…"});
    const options=root.createDiv("co-class-editor");
    options.hidden=true;
    const issue=root.createDiv({cls:"co-parent-help",attr:{role:"alert"}});
    const actions=root.createDiv("co-form-actions");
    actions.createEl("button",{type:"button",text:"取消"}).onclick=()=>this.close();
    const confirm=actions.createEl("button",{type:"button",cls:"mod-cta",text:"确认转换"});
    confirm.disabled=true;
    const entry=this.tree.byId.get(this.id)!.entry;
    const choice=(text:string)=>{
      const row=options.createEl("label");
      const box=row.createEl("input",{type:"checkbox"});
      box.checked=true;
      row.createSpan({text});
      return box;
    };
    const error=(e:unknown)=>e instanceof Error?e.message:String(e);
    void this.store.get(entry.ref).then(lines=>{
      if(!this.active)return;
      const plan=prepareClass(this.tree,this.id,lines);
      const {struct,ref,methods,missingFields,missing}=plan;
      options.hidden=false;
      const correct=struct.ref.url===entry.ref.url?undefined:
        choice("修正结构体声明范围 "+label(entry.ref)+" → "+label(struct.ref));
      if(correct)options.createDiv({cls:"co-parent-help",text:"沿用原范围的字段会同步调整。请核对绑定旧范围的源码关系。"});
      const list=options.createDiv("co-class-members");
      const compact=!methods.length&&struct.ref.url!==ref.url?choice("仅包装声明和字段，分散的实现通过「Rust 成员与归属」链接"):undefined;
      if(compact)compact.checked=plan.separated||missing.some(m=>this.tree.nodes.some(n=>n.entry.ref.url===m.ref.url));
      for(const e of methods)list.createDiv({text:"移到 class 下 · "+e.title+" "+label(e.ref)});
      const rename=plan.renames.size?choice("补全 "+plan.renames.size+" 个已有标题"):undefined;
      const titles=options.createDiv("co-class-members");
      for(const [e,title] of plan.renames)titles.createDiv({text:e.title+" → "+title+" · "+label(e.ref)});
      const count=missingFields.length+missing.length;
      const add=count?choice("补充 "+count+" 个未记录的字段和成员"):undefined;
      const more=options.createDiv("co-class-members");
      for(const f of missingFields)more.createDiv({text:"新增字段 · "+f.field+" "+label(f.ref)});
      const additions=more.createDiv();
      for(const m of missing)additions.createDiv({text:"新增成员 · "+m.title+" "+label(m.ref)});
      let result:Plan|undefined;
      const preview=()=>{
        result=undefined;
        const small=!!compact?.checked;
        const range=small?(correct?.checked?struct.ref:entry.ref):ref;
        summary.textContent="新建 class 父节点「"+plan.name+"」 "+label(range)+"。保留原数据结构、字段、块 ID 和注释。";
        additions.hidden=small;
        if(add){
          add.parentElement!.hidden=small&&!missingFields.length;
          add.nextElementSibling!.textContent=small?"补充 "+missingFields.length+" 个未记录的字段":"补充 "+count+" 个未记录的字段和成员";
        }
        more.hidden=!add?.checked;
        titles.hidden=!rename?.checked;
        issue.textContent="";
        try{result=plan.build(correct?.checked??false,add?.checked??false,rename?.checked??false,small);}
        catch(e){issue.textContent=error(e);}
        confirm.disabled=!result;
      };
      if(correct)correct.onchange=preview;
      if(compact)compact.onchange=preview;
      if(add)add.onchange=preview;
      if(rename)rename.onchange=preview;
      preview();
      confirm.onclick=()=>{if(result&&this.commit(result))this.close();};
    }).catch(e=>{if(this.active)summary.textContent=error(e);});
  }
  onClose(){this.active=false;this.contentEl.empty();}
}
