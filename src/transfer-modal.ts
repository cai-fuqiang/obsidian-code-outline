import {verifyIdentity,verifyPlacement} from "./ownership";
import {CodeOutlineModal} from "./modal-base";
import { App, Notice } from "obsidian";
import type { EditorView } from "@codemirror/view";
import { filePath } from "./definitions";
import type { Entry } from "./formats";
import { OutlineTree } from "./tree";
import { planTransfer, type TransferMode, type TransferPlan } from "./transfer";
import { TransferService } from "./transfer-service";

export class TransferModal extends CodeOutlineModal {
  private live=false;
  private active=false;
  constructor(app:App,private view:EditorView,private entry:Entry,private service:TransferService,private mode:TransferMode="copy",private completed:()=>void=()=>{}){super(app);}
  onOpen(){
    this.live=true;
    const root=this.contentEl;root.addClass("co-modal","co-transfer-modal");
    root.createEl("h2",{text:"跨笔记转移子树 · "+this.entry.title});
    const source=filePath(this.view);
    root.createDiv({cls:"co-parent-path",text:"源笔记："+source});
    const mode=root.createEl("label",{text:"操作"}).createEl("select",{cls:"co-transfer-mode"});
    mode.createEl("option",{text:"复制子树（保留原分析）"}).value="copy";
    mode.createEl("option",{text:"移动子树（更新引用）"}).value="move";mode.value=this.mode;
    const search=root.createEl("label",{text:"搜索目标笔记"}).createEl("input",{type:"search",cls:"co-transfer-search"});
    const dest=root.createEl("label",{text:"目标笔记"}).createEl("select",{cls:"co-transfer-destination"});
    const anchor=root.createEl("label",{text:"插入位置"}).createEl("select",{cls:"co-transfer-anchor"});
    const status=root.createDiv({cls:"co-parent-help",text:"正在读取笔记库…"});
    const summary=root.createDiv({cls:"co-transfer-summary"});
    const actions=root.createDiv({cls:"co-form-actions"});
    const cancel=actions.createEl("button",{type:"button",text:"取消"});cancel.onclick=()=>{if(!this.active)this.close();};
    const preview=actions.createEl("button",{type:"button",text:"预览影响范围",cls:"co-transfer-preview"});
    const apply=actions.createEl("button",{type:"button",text:"确认转移",cls:"mod-cta co-transfer-apply"});
    let snapshot:Map<string,string>|undefined,plan:TransferPlan|undefined;
    preview.disabled=apply.disabled=true;
    const clearPlan=()=>{plan=undefined;apply.disabled=true;summary.empty();};
    const fillAnchor=()=>{
      clearPlan();anchor.empty();preview.disabled=true;
      const content=snapshot?.get(dest.value),original=snapshot?.get(source);
      if(content===undefined||original===undefined){status.textContent="没有其他可用笔记。";return;}
      const tree=new OutlineTree(content),node=new OutlineTree(original).byId.get(this.entry.id);
      if(!node)return;
      try{verifyIdentity(tree.nodes.map(n=>n.entry),node.entry.ref,dest.value);}
      catch(e){status.textContent=String(e);return;}
      let reason="";
      const option=(label:string,value:string,parent?:typeof node)=>{
        try{verifyPlacement(node.entry,parent,{original:node,transfer:true});}
        catch(e){reason ||= e instanceof Error?e.message:String(e);return;}
        anchor.createEl("option",{text:label}).value=value;
      };
      option("新建独立大纲（笔记末尾）","");
      for(const n of tree.nodes){
        if(n.entry.unsafeMetadata)continue;
        if(n.block===n.entry.id)option("追加到大纲顶层 · "+n.entry.title,"top:"+n.entry.id);
        option("　".repeat(Math.min(n.depth,10))+"作为子节点 · "+n.entry.title,"child:"+n.entry.id,n);
      }
      preview.disabled=!anchor.options.length;
      status.textContent=preview.disabled?reason:"选择目标后预览。";
    };
    const fillDest=()=>{
      const old=dest.value,filter=search.value.toLowerCase();dest.empty();
      for(const path of [...(snapshot?.keys()||[])].filter(p=>p!==source&&p.toLowerCase().includes(filter)).sort())dest.createEl("option",{text:path}).value=path;
      if([...dest.options].some(o=>o.value===old))dest.value=old;
      fillAnchor();
    };
    search.oninput=fillDest;dest.onchange=fillAnchor;anchor.onchange=clearPlan;mode.onchange=clearPlan;
    const freeze=(state:boolean)=>{this.active=state;for(const el of [mode,search,dest,anchor,preview,cancel])el.disabled=state;apply.disabled=state||!plan;};
    preview.onclick=async()=>{
      if(!snapshot||!dest.value||this.active)return;
      clearPlan();freeze(true);
      try{
        const [kind,id]=anchor.value.split(":");
        const destination=dest.value,selectedMode=mode.value as TransferMode;
        const fresh=await this.service.snapshot(this.view);
        if(!this.live)return;
        const text=fresh.get(source);
        const current=text!==undefined&&new OutlineTree(text).byId.get(this.entry.id);
        if(!current||current.entry.ref.url!==this.entry.ref.url)throw Error("源节点已变化，请重新选择。");
        snapshot=fresh;
        if(!snapshot.has(destination)){fillDest();throw Error("目标笔记已移动或删除，请重新选择。");}
        if(id&&!new OutlineTree(snapshot.get(destination)!).byId.has(id)){fillAnchor();throw Error("目标节点已变化，请重新选择。");}
        plan=planTransfer(snapshot,{source,id:this.entry.id,destination,anchor:id,asChild:kind==="child",mode:selectedMode},this.service.resolve);
        summary.createDiv({cls:"co-transfer-headline",text:`${plan.nodes} 个节点 · ${plan.references} 处链接调整 · ${plan.edits.length} 篇笔记写入`});
        summary.createDiv({text:"目标："+plan.choice.destination+" · 根节点 ID "+plan.idMap.get(this.entry.id)});
        for(const edit of plan.edits)summary.createDiv({cls:"co-transfer-file",text:edit.path});
        const changed=[...plan.idMap].filter(([a,b])=>a!==b);
        if(changed.length){
          const details=summary.createEl("details");details.createEl("summary",{text:`${changed.length} 个块 ID 将重新分配`});
          for(const [old,next] of changed)details.createDiv({cls:"co-transfer-file",text:old+" → "+next});
        }
        summary.createDiv({cls:"co-parent-help",text:"目标优先写入，源最后移除。跨文件操作请使用专用恢复命令，不要逐篇 Ctrl+Z。只重写原生 Wiki 双链；Markdown 格式块链接须先手动转换。恢复前会检查新增的目标块双链。恢复记录仅保留在当前插件会话。"});
        status.textContent="请核对写入范围。任何笔记发生变化都会要求重新预览。";
        apply.disabled=false;
      }catch(e){if(this.live)status.textContent=e instanceof Error?e.message:String(e);plan=undefined;}
      finally{if(this.live)freeze(false);}
    };
    apply.onclick=async()=>{
      if(!plan||!snapshot||this.active)return;
      freeze(true);
      try{
        const result=await this.service.run(plan,snapshot,this.view);
        if(!result.ok){
          const message=result.message+(result.pending.length?"；待恢复笔记："+result.pending.map(e=>e.path).join("、")+"。请勿重启插件，先运行「恢复上次跨笔记转移」。":"");
          new Notice(message,15000);if(this.live)status.textContent=message;clearPlan();return;
        }
        new Notice((plan.choice.mode==="move"?"已移动":"已复制")+` ${plan.nodes} 个节点到 ${plan.choice.destination}。可用「恢复上次跨笔记转移」撤销。`,10000);
        this.completed();if(this.live)this.close();
      }catch(e){if(this.live)status.textContent=e instanceof Error?e.message:String(e);clearPlan();}
      finally{if(this.live)freeze(false);}
    };
    void this.service.snapshot(this.view).then(notes=>{
      if(!this.live)return;
      const text=notes.get(source);
      const n=text!==undefined&&new OutlineTree(text).byId.get(this.entry.id);
      if(!n||n.entry.ref.url!==this.entry.ref.url||n.entry.from!==this.entry.from){status.textContent="源节点已变化，请重新选择。";return;}
      snapshot=notes;fillDest();
    },e=>{if(this.live)status.textContent=e instanceof Error?e.message:String(e);});
  }
  onClose(){this.live=false;this.contentEl.empty();}
}
