import {legacyRustName} from "./rust-titles";
import {Notice,type App} from "obsidian";
import type {EditorView} from "@codemirror/view";
import {filePath} from "./definitions";
import {findMethods,organizeMethods,type Method,type MethodPlan,type Selection} from "./method-organization";
import {CodeOutlineModal} from "./modal-base";
import {contains,label} from "./ranges";
import type {SourceStore} from "./source";
import type {TransferService} from "./transfer-service";

export class MethodOrganizationModal extends CodeOutlineModal{
  private live=false;
  constructor(app:App,private view:EditorView,private store:SourceStore,private transfers:TransferService,
    private local:(plan:MethodPlan)=>boolean,private done:()=>void){super(app);}
  onOpen(){
    this.live=true;
    const source=filePath(this.view),original=this.view.state.doc.toString();
    const root=this.contentEl;
    root.addClass("co-modal","co-method-organize");
    root.createEl("h2",{text:"按所属 Class 整理 Rust 方法"});
    root.createDiv({cls:"co-parent-help",text:source+" · 仅整理本篇嵌套的完整方法。按固定提交核对源码，方法的注释、批注和子树一起移动。"});
    const status=root.createDiv({attr:{"aria-live":"polite"},text:"正在查找方法定义和已有 Class…"});
    const list=root.createDiv("co-method-groups");
    const summary=root.createDiv("co-transfer-summary");
    const error=root.createDiv({cls:"co-parent-help",attr:{role:"alert"}});
    const actions=root.createDiv("co-form-actions");
    const cancel=actions.createEl("button",{type:"button",text:"取消"});
    cancel.onclick=()=>this.close();
    const preview=actions.createEl("button",{type:"button",text:"预览整理",cls:"co-method-preview"});
    const apply=actions.createEl("button",{type:"button",text:"确认整理",cls:"mod-cta"});
    preview.disabled=apply.disabled=true;
    let plan:MethodPlan|undefined;
    const choices:(()=>Selection|undefined)[]=[];
    const selected=()=>choices.flatMap(read=>read()??[]);
    const reset=()=>{
      plan=undefined;apply.disabled=true;summary.empty();error.empty();
      const count=selected().length;
      status.textContent=choices.length?"已选择 "+count+" / "+choices.length+" 个方法":"没有可整理的嵌套 Rust 方法。";
      preview.disabled=!count;
    };
    const check=()=>{
      if(!this.view.dom.isConnected||filePath(this.view)!==source||this.view.state.doc.toString()!==original)
        throw Error("原笔记已变化，请重新打开整理窗口。");
      if(this.transfers.running||this.transfers.needsRecovery)throw Error("请先完成或恢复上次跨笔记转移。");
    };
    const report=(e:unknown)=>{error.textContent=e instanceof Error?e.message:String(e);};
    const start=async()=>{
      check();
      const snapshot=this.app.vault?await this.transfers.snapshot(this.view):new Map([[source,original]]);
      if(!this.live)return;
      if(snapshot.get(source)!==original)throw Error("未能核对当前笔记，请重新打开。");
      const {methods,skipped}=await findMethods(snapshot,source,this.store,this.transfers.resolve,()=>this.live);
      if(!this.live)return;
      const groups=new Map<string,Method[]>();
      for(const m of methods){
        const group=groups.get(m.key)??[];
        group.push(m);groups.set(m.key,group);
      }
      if(methods.length){
        const bar=list.createDiv("co-method-actions");
        for(const [caption,all] of [["选择无重复项",true],["清空选择",false]] as const){
          bar.createEl("button",{type:"button",text:caption}).onclick=()=>{
            for(const input of list.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'))input.checked=all&&!input.dataset.duplicate;
            reset();
          };
        }
      }
      for(const group of groups.values()){
        const {classes,group:cls}=group[0];
        const panel=list.createDiv("co-class-editor");
        panel.createEl("strong",{text:cls.name});
        panel.createDiv({cls:"co-parent-help",text:cls.ref.path+" · "+cls.ref.sha.slice(0,8)});
        const target=panel.createEl("select",{cls:"co-method-target",attr:{"aria-label":cls.name+" 的目标 Class"}});
        if(classes.length>1)target.createEl("option",{text:"存在多个 Class，请选择目标"}).value="";
        classes.forEach(({entry,path},i)=>{
          target.createEl("option",{text:"已有 · "+path+" · "+entry.title+" "+label(entry.ref)+" · "+entry.id}).value=String(i);
        });
        target.createEl("option",{text:"在本篇末尾新建 "+cls.name+" · "+label(cls.ref)}).value="new";
        const sync:(()=>void)[]=[];
        target.onchange=()=>{sync.forEach(refresh=>refresh());reset();};
        for(const m of group){
          const {node,duplicates,site,line}=m;
          const row=panel.createEl("label");
          const box=row.createEl("input",{type:"checkbox"});
          if(duplicates.length)box.dataset.duplicate="1";
          box.checked=!duplicates.length&&classes.length<2;
          box.onchange=reset;
          const name=row.createSpan({text:m.title+" · "+label(node.entry.ref)});
          const route=site?(site.target?"保留关联":"关联原调用点")+" "+label(site.ref):
            line?"补建调用点 "+label(line):"原位保留定义引用";
          name.createEl("small",{text:node.parent!.entry.title+" › "+node.entry.title+" · "+route+" · "+node.count+" 个后代"});
          if(duplicates.length)name.createEl("small",{cls:"co-duplicate-warning",text:"同范围已有分析 · "+
            duplicates.map(d=>d.path+"#^"+d.entry.id).join("、")+"。默认跳过。"});
          const mode=duplicates.length?panel.createEl("select",{cls:"co-method-merge",attr:{"aria-label":m.title+" 的重复处理"}}):undefined;
          if(mode){
            const refresh=()=>{
              mode.empty();
              mode.createEl("option",{text:"保留两份独立分析"}).value="keep";
              const dest=classes[Number(target.value)];
              if(target.value&&dest)for(const d of duplicates){
                if(d.path===dest.path&&d.parent===dest.entry.id&&d.entry.kind==="function"&&
                  legacyRustName(d.entry.title,m.title,d.entry.ref.path))
                  mode.createEl("option",{text:"合并为补充分析 · "+d.entry.title+" · "+d.entry.id}).value=d.entry.id;
              }
              mode.hidden=mode.options.length<2;
            };
            refresh();sync.push(refresh);
            mode.onchange=()=>{box.checked=true;reset();};
          }
          choices.push(()=>{
            if(!box.checked)return;
            const dest=target.value&&target.value!=="new"?classes[Number(target.value)]:undefined;
            return {method:m,path:dest?.path??source,anchor:dest?.entry.id,merge:mode&&mode.value!=="keep"?mode.value:undefined};
          });
        }
      }
      if(skipped.length){
        const details=list.createEl("details");
        details.createEl("summary",{text:"跳过 "+skipped.length+" 项"});
        for(const text of skipped)details.createDiv({cls:"co-parent-help",text});
      }
      reset();
      preview.onclick=()=>{
        reset();
        try{
          check();
          for(const select of list.querySelectorAll("select")){
            if(!select.value&&select.parentElement?.querySelector("input:checked"))throw Error("请选择目标 Class。");
          }
          const selection=selected();
          plan=organizeMethods(snapshot,source,selection,this.transfers.resolve);
          summary.createDiv({cls:"co-transfer-headline",text:selection.length+" 个方法 · 新建 "+plan.created+
            " 个 Class · 调整 "+plan.references+" 处链接"});
          if(selection.some(s=>s.merge))summary.createDiv({text:"合并时保留原块 ID、注释和子树，作为已有定义下的补充分析。调用和源码关系改指已有定义。"});
          for(const edit of plan.edits)summary.createDiv({cls:"co-transfer-file",text:edit.path});
          if(selection.some(s=>s.method.classes.some(c=>c.entry.id===s.anchor&&!contains(c.entry.ref,s.method.node.entry.ref))))
            summary.createDiv({text:"将扩展已有 Class 的源码范围以覆盖移入的方法。"});
          summary.createDiv({cls:"co-parent-help",text:plan.edits.length===1?"本篇修改可一次撤销。":
            "跨笔记写入前请等待保存。当前会话内可用「恢复上次跨笔记转移」整体撤销。"});
          apply.disabled=false;
        }catch(e){report(e);}
      };
      apply.onclick=async()=>{
        if(!plan||apply.disabled)return;
        const current=plan;
        const controls=Array.from(root.querySelectorAll<HTMLInputElement|HTMLButtonElement|HTMLSelectElement>("button,input,select"));
        for(const el of controls)el.disabled=true;
        try{
          check();
          if(current.edits.length===1){
            if(!this.local(current))throw Error("未能保存，请核对原笔记。");
          }else{
            const result=await this.transfers.runVerified(current,snapshot,this.view,current.destinations,current.verify);
            if(!result.ok)throw Error(result.message);
          }
          this.done();
          new Notice("已整理 "+selected().length+" 个 Rust 方法。");
          if(this.live)this.close();
        }catch(e){
          for(const el of controls)el.disabled=false;
          reset();report(e);
          if(!this.live)new Notice(String(e));
        }
      };
    };
    void start().catch(e=>{if(this.live){status.empty();report(e);}});
  }
  onClose(){this.live=false;this.contentEl.empty();}
}
