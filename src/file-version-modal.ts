import {CodeOutlineModal} from "./modal-base";
import {App} from "obsidian";
import type {Entry} from "./formats";
import {applyFile,planFile,sourceGroups,type FilePick} from "./file-version";
import {label} from "./ranges";
import type {SourceStore} from "./source";
import type {OutlineTree} from "./tree";
import type {TextChange} from "./transfer";
import {versionDiff,versionTarget} from "./version";

type Hooks={
  known:()=>Promise<Entry[]>;
  commit:(changes:TextChange[])=>boolean;
  manual:(entry:Entry,sha:string)=>void;
};
export class FileVersionModal extends CodeOutlineModal {
  private generation=0;
  constructor(app:App,private store:SourceStore,private tree:OutlineTree,private initial:Entry|undefined,
    private hooks:Hooks,private input=""){super(app,"version");}
  onClose(){this.generation++;this.contentEl.empty();}
  onOpen(){
    const root=this.contentEl,groups=sourceGroups(this.tree);
    root.addClass("co-modal","co-version-modal","co-file-version");
    root.createEl("h2",{text:"按源码文件批量迁移分析"});
    if(!groups.length){root.createDiv({text:"批量操作仅支持顶层函数，Class 方法请逐项核对。本篇没有独立的函数节点。请先按源码归档或标记函数。"});return;}
    root.createDiv({cls:"co-parent-help",text:"仅处理本篇已记录的顶层函数，跳过 Class 方法、结构体和其他定义。共享分析沿用原块 ID，修改原分析会同步到共享版本。独立副本使用新 ID，保留原有引用。"});
    const file=root.createEl("select",{attr:{"aria-label":"原文件与版本"}});
    groups.forEach(([e,...rest],i)=>{
      const r=e.from;
      file.createEl("option",{text:r.repo+"/"+r.path+" · "+r.sha.slice(0,12)+" · "+(rest.length+1)+" 个函数"}).value=String(i);
      if(this.initial?.ref.url.split("#")[0]===r.url.split("#")[0])file.value=String(i);
    });
    const target=root.createEl("input",{type:"text",cls:"co-version-target",attr:{"aria-label":"目标提交",placeholder:"目标 40 位 SHA 或同文件永久链接"}});
    target.value=this.input;
    const alias=root.createEl("input",{type:"text",attr:{"aria-label":"目标版本别名",placeholder:"版本别名（可选，如 Linux 6.18）"}});
    const load=root.createEl("button",{type:"button",text:"预览文件迁移",cls:"co-file-load"});
    const message=root.createDiv({cls:"co-parent-help",attr:{"aria-live":"polite"}});
    const result=root.createDiv({cls:"co-file-results"});
    const reset=()=>{this.generation++;load.disabled=false;result.empty();message.textContent="";};
    target.oninput=file.onchange=reset;
    load.onclick=async()=>{
      reset();const token=this.generation;
      message.textContent="正在核对源码和已有记录…";load.disabled=true;
      try{
        const source=groups[Number(file.value)][0].from,ref=versionTarget(source,target.value).ref;
        if(ref.path!==source.path)throw Error("文件路径发生变化，请使用单节点对比。");
        const [old,next,known]=await Promise.all([this.store.get(source),this.store.get(ref,false),this.hooks.known()]);
        if(token!==this.generation)return;
        const rows=planFile(this.tree,source,ref,old,next,known);
        const picks:FilePick[]=rows.map(row=>({row,action:row.kind==="same"||row.kind==="shift"?"share":"skip"}));
        const summary=result.createDiv({cls:"co-file-summary"});
        const controls=result.createDiv({cls:"co-file-actions"});
        const selects:HTMLSelectElement[]=[];
        const refresh=()=>{
          const count=(a:string)=>picks.filter(p=>p.action===a).length;
          summary.textContent="共享 "+count("share")+" · 独立副本 "+count("copy")+" · 跳过 "+count("skip");
          save.disabled=count("skip")===picks.length;
          selects.forEach((s,i)=>s.value=picks[i].action);
        };
        controls.createEl("button",{type:"button",text:"包含可复审副本"}).onclick=()=>{
          for(const p of picks)if(p.row.kind==="review")p.action="copy";refresh();
        };
        controls.createEl("button",{type:"button",text:"全部跳过"}).onclick=()=>{
          for(const p of picks)p.action="skip";refresh();
        };
        for(const p of picks){
          const {entry:e,target:to,kind,reason,choices}=p.row;
          const item=result.createDiv({cls:"co-file-row"});
          item.dataset.kind=kind;
          const body=item.createDiv();
          body.createEl("strong",{text:e.title});
          body.createDiv({text:label(p.row.from)+(to?" → "+label(to):"")+" · "+reason});
          const select=item.createEl("select",{attr:{"aria-label":e.title+" 迁移方式"}});
          selects.push(select);
          select.createEl("option",{text:"跳过"}).value="skip";
          if(kind==="same"||kind==="shift")select.createEl("option",{text:"共享分析"}).value="share";
          if(choices.length)select.createEl("option",{text:kind==="review"?"复制待复审":"独立副本"}).value="copy";
          select.disabled=!choices.length;
          select.onchange=()=>{p.action=select.value as FilePick["action"];refresh();};
          if(kind==="manual")body.createEl("button",{type:"button",text:"转到单独对比（放弃本次预览）"}).onclick=()=>{
            this.close();this.hooks.manual(e,ref.sha);
          };
          if(to&&(kind==="review"||kind==="manual")){
            const details=item.createEl("details");
            details.createEl("summary",{text:"查看节点和源码差异"});
            details.ontoggle=()=>{
              if(!details.open||details.childElementCount>1)return;
              for(const c of choices)details.createDiv({text:(c.changed?"待复审 · ":"沿用 · ")+c.entry.title+" "+label(c.ref)});
              const diff=versionDiff(p.row.from,to,old,next),code=details.createDiv({cls:"co-version-diff"});
              for(const line of diff.rows){
                const r=code.createDiv({cls:"co-version-diff-row co-diff-"+line.kind});
                r.createSpan({text:String(line.old||"")});r.createSpan({text:String(line.next||"")});
                r.createSpan({text:line.kind==="add"?"+":line.kind==="remove"?"−":" "});
                r.createEl("code",{text:line.text||" "});
              }
            };
          }
        }
        message.textContent="仅逐行一致的函数默认共享。变更可能影响语义，展开差异后再选择复制。";
        const save=result.createEl("button",{type:"button",cls:"mod-cta co-file-save",text:"确认迁移"});
        refresh();
        save.onclick=async()=>{
          if(save.disabled)return;
          save.disabled=true;
          try{
            const current=await this.hooks.known();
            if(token!==this.generation)return;
            const latest=planFile(this.tree,source,ref,old,next,current);
            if(picks.some((p,i)=>p.action!=="skip"&&latest[i].kind!==p.row.kind))
              throw Error("目标已有新分析，请重新预览。");
            if(this.hooks.commit(applyFile(this.tree,picks,alias.value)))this.close();
          }catch(error){if(token===this.generation)message.textContent=error instanceof Error?error.message:String(error);}
          finally{if(token===this.generation)refresh();}
        };
      }catch(error){if(token===this.generation)message.textContent=error instanceof Error?error.message:String(error);}
      finally{if(token===this.generation)load.disabled=false;}
    };
  }
}
