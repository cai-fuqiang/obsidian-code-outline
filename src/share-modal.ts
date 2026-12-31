import {label as rangeLabel} from "./ranges";
import {PagesModal} from "./share-publish-modal";
import {IndexModal} from "./index-modal";
import {pin} from "./excerpt";
import {App,Notice} from "obsidian";
import type {EditorView} from "@codemirror/view";
import {CodeOutlineModal} from "./modal-base";
import {ReferenceCatalog,nodeKey} from "./reference-catalog";
import type {VaultIndex} from "./vault-index";
import type {SourceStore} from "./source";
import {shareBindings,publicId,selectRecords,ShareLibrary,type Origin,type Manifest,type Registry,type Selection} from "./share-selection";
import {generate,type Preview} from "./share-data";
import {htmlName,writeNew} from "./share-save";
import {shareHTML} from "./share-html";

export class Sharing {
  library:ShareLibrary;
  constructor(readonly app:App,readonly index:VaultIndex,readonly store:SourceStore,readonly revision:()=>number){
    this.library=new ShareLibrary(app);
  }
  rename(old:string,path:string){
    try{this.library.rename(old,path);}catch(e){new Notice("更新分享映射失败 · "+String(e));}
  }
  open(origin:Origin,view?:EditorView,prior?:Manifest){
    new ShareModal(this,origin,view,prior).open();
  }
  manage(){
    try{
      const registry=this.library.load(),list=Object.values(registry.shares);
      const modal=new CodeOutlineModal(this.app),el=modal.contentEl;
      el.createEl("h2",{text:"管理与更新分享"});
      if(!list.length)el.createEl("p",{text:"在节点菜单、摘录篮或流程中开始分享。"});
      for(const s of list){
        const row=el.createDiv("co-ref-actions");
        row.createSpan({text:s.title+" · "+s.shareId.slice(0,8)});
        row.createEl("button",{text:"更新分享"}).onclick=()=>{modal.close();this.open(s.origin,undefined,s);};
        if(registry.publications?.[s.shareId])row.createEl("button",{text:"发布状态与链接"}).onclick=()=>
          new PagesModal(this.app,this.library,s.shareId).open();
        const details=el.createEl("details");
        details.createEl("summary",{text:"重新绑定已移动的节点"});
        for(const key of new Set(s.bindings.map(b=>b.key))){
          const item=details.createDiv({text:key});
          item.createEl("button",{text:"重新绑定"}).onclick=()=>new IndexModal(this.app,"选择移动后的同一分析",
            ()=>this.index.refresh(),async node=>{
              const target=nodeKey(node);
              if(node.duplicateId||node.shared)throw Error("请选择唯一、原始的分析。");
              const confirm=new CodeOutlineModal(this.app);
              confirm.contentEl.createEl("p",{text:"将 "+key+" 的公开 ID 绑定到 "+target+"？此操作影响引用它的所有分享。"});
              confirm.contentEl.createEl("button",{text:"确认重新绑定"}).onclick=()=>{
                try{this.library.rebind(key,target,pin(node));confirm.close();modal.close();this.manage();}
                catch(e){new Notice(String(e));}
              };
              confirm.open();
            }).open();
        }
      }
      const backup=el.createEl("details");
      backup.createEl("summary",{text:"备份与恢复本机清单"});
      backup.createEl("p",{text:"JSON 含私人笔记路径、选择、公开 ID 和发布记录，请妥善保管，切勿上传。仅在空清单中恢复本人可信备份。"});
      const raw=backup.createEl("textarea",{attr:{rows:"6","aria-label":"分享清单 JSON"}});
      raw.value=list.length?JSON.stringify(registry):"";
      raw.readOnly=!!list.length;
      if(list.length)backup.createEl("button",{text:"全选备份文本"}).onclick=()=>raw.select();
      else backup.createEl("button",{text:"恢复清单"}).onclick=()=>{
        try{this.library.restore(raw.value);modal.close();this.manage();}
        catch(e){new Notice(String(e));}
      };
      modal.open();
    }catch(e){new Notice(String(e));}
  }
}
// Publication checks may update remote state while the preview remains open.
function selectionState({nodes,sources,shares}:Registry){return JSON.stringify([nodes,sources,shares]);}

export type Result={preview:Preview;html:string;bytes:number;manifest:Manifest};
class ShareModal extends CodeOutlineModal {
  private epoch=0;
  private result?:Result;
  private registry!:Registry;
  private baseline="";
  private revision=0;
  private shareId:string;
  private filename!:HTMLInputElement;
  private title!:HTMLInputElement;
  private autoTitle=true;
  private intro!:HTMLTextAreaElement;
  private list!:HTMLElement;
  private reader!:HTMLElement;
  private report!:HTMLElement;
  private actions!:HTMLElement;
  private selectionData?:Selection;
  private catalog?:ReferenceCatalog;
  constructor(private service:Sharing,private origin:Origin,private view?:EditorView,private prior?:Manifest){
    super(service.app);this.shareId=prior?.shareId??publicId();
  }
  onOpen(){
    this.modalEl.addClass("co-share-dialog");
    const el=this.contentEl;
    el.createEl("h2",{text:this.prior?"更新分享":"分享源码分析"});
    this.title=el.createEl("input",{attr:{placeholder:"公开标题","aria-label":"公开标题"}});
    this.title.value=this.prior?.title??"";this.autoTitle=!this.prior;
    this.intro=el.createEl("textarea",{attr:{placeholder:"公开简介（可选）","aria-label":"公开简介",rows:"2"}});
    this.intro.value=this.prior?.intro??"";
    this.title.oninput=()=>{this.autoTitle=false;this.invalidate();};
    this.intro.oninput=()=>this.invalidate();
    const body=el.createDiv("co-share-body");
    this.list=body.createDiv("co-share-list");
    this.reader=body.createDiv("co-share-reader");
    this.report=el.createDiv("co-share-report");
    this.actions=el.createDiv("co-ref-actions");
    const name=el.createDiv("co-ref-actions");this.actions.before(name);
    name.createSpan({text:"保存到笔记库根目录"});
    this.filename=name.createEl("input",{attr:{"aria-label":"HTML 文件名"}});
    this.filename.value="Code-Outline-"+this.shareId.slice(0,8)+".html";
    this.actions.createEl("button",{text:"重新预览"}).onclick=()=>void this.refresh();
    void this.refresh();
  }
  onClose(){this.epoch++;this.contentEl.empty();}
  private invalidate(){
    this.epoch++;this.result=undefined;
    this.reader.empty();this.report.textContent="内容已变化，请重新预览。";
    while(this.actions.children.length>1)this.actions.lastElementChild!.remove();
  }
  private async refresh(retries=2):Promise<void>{
    this.invalidate();
    const token=this.epoch,{service:s,origin}=this;
    this.report.textContent="正在核对来源…";
    try{
      const stored=s.library.load(),baseline=selectionState(stored);
      if(this.baseline&&this.baseline!==baseline)throw Error("本机清单已变化，请从管理与更新分享重新打开。");
      this.registry??=stored;this.baseline=baseline;
      this.revision=s.revision();
      const snap=await s.index.refresh(this.view,origin.type==="basket"?undefined:origin.path);
      if(token!==this.epoch)return;
      if(this.revision!==s.revision()&&retries)return this.refresh(retries-1);
      if(this.revision!==s.revision())throw Error("读取期间笔记已变化，请重新预览。");
      this.catalog=new ReferenceCatalog(s.app,snap.nodes,snap.failed,snap.conflicts);
      const before=this.selectionData;
      const data=this.selectionData=selectRecords(origin,this.catalog,snap.requestedText,
        before?shareBindings(before.rows):this.prior?.bindings);
      if(before&&this.prior){
        const previous=new Map(this.prior.bindings.map(b=>[b.stepId,b]));
        const now=new Set(data.rows.map(r=>r.stepId));
        data.removed=this.prior.bindings.filter(b=>b.selected&&!now.has(b.stepId)).map(b=>b.key);
        for(const row of data.rows)if(!previous.has(row.stepId))row.change="新增候选";
      }
      if(this.autoTitle)this.title.value=data.rows.find(r=>r.selected)?.node?.entry.title??"源码分析";
      this.list.empty();
      for(const key of data.removed)this.list.createDiv({text:"已移除或匹配失效 · "+key});
      if(origin.type==="flow"&&data.origin.type==="flow"&&origin.block!==data.origin.block)
        this.list.createDiv({text:"流程引言、注解或顺序有变化，请核对。"});
      for(const [i,r] of data.rows.entries()){
        const label=this.list.createEl("label");
        label.style.paddingInlineStart=Math.min(r.depth,6)*12+"px";
        const box=label.createEl("input",{type:"checkbox"});
        box.checked=r.selected;box.onchange=()=>{r.selected=box.checked;this.invalidate();};
        const e=r.node?.entry;
        const name=label.createSpan({text:(i+1)+". "+(e?.title??r.key)+" "+r.change});
        name.createEl("small",{text:r.error||r.key+(e?" · "+e.ref.path+" "+rangeLabel(e.ref):"")});
      }
      await this.preview();
    }catch(e){if(token===this.epoch)this.report.textContent=String(e);}
  }
  private async preview(){
    if(!this.selectionData||!this.catalog||this.revision!==this.service.revision())return this.refresh();
    this.invalidate();
    const token=this.epoch,data=this.selectionData;
    this.report.textContent="正在读取固定版本源码…";
    try{
      const title=this.title.value.trim(),intro=this.intro.value,shareId=this.shareId;
      if(!title)throw Error("请填写公开标题。");
      const manifest={shareId,title,intro,origin:data.origin,bindings:shareBindings(data.rows)};
      const preview=await generate(data,manifest,this.registry,this.catalog,this.service.store);
      if(token!==this.epoch)return;
      if(this.revision!==this.service.revision())throw Error("笔记已变化，请重新预览。");
      const a=preview.article,html=shareHTML(a),bytes=new TextEncoder().encode(html).length;
      const result=this.result={preview,html,bytes,manifest};
      const frame=this.reader.createEl("iframe",{attr:{title:"公开页面试读",sandbox:"allow-scripts allow-popups"}});
      frame.srcdoc=html;
      this.report.empty();
      this.report.createDiv({text:[a.nodes.length+" 节点",a.steps.length+" 步",a.sources.length+" 文件",
        new Set(a.sources.map(x=>x.repo+"@"+x.sha)).size+" 提交",a.nodes.reduce((n,x)=>n+x.lines.length,0)+" 行批注",
        preview.external+" 外部引用",bytes+" 字节"].join(" · ")});
      for(const s of a.sources)this.report.createDiv({text:s.repo+" @ "+s.sha.slice(0,10)+" / "+s.path+" · "+
        s.segments.map(p=>"L"+p.start+"–"+(p.start+p.lines.length-1)).join("，")});
      for(const path of preview.local)this.report.createDiv({text:"本地 Git · "+path});
      for(const msg of preview.warnings)this.report.createDiv({text:msg});
      const check=this.report.createEl("label"),ack=check.createEl("input",{type:"checkbox"});
      check.append("我已核对源码、正文、敏感信息及以上排除项");
      const save=this.actions.createEl("button",{text:"保存 HTML",cls:"mod-cta"});
      const publish=this.actions.createEl("button",{text:"发布到 GitHub Pages"});
      save.disabled=publish.disabled=true;
      ack.onchange=()=>{save.disabled=publish.disabled=!ack.checked;};
      publish.onclick=()=>{
        if(preview.local.length){new Notice("本地 Git 来源仅可离线保存，请移除并重新预览。");return;}
        const valid=()=>{
          if(!ack.checked||!this.contentEl.isConnected||this.result!==result||this.revision!==this.service.revision())
            throw Error("笔记或选择已变化，请重新预览。");
        };
        new PagesModal(this.service.app,this.service.library,this.shareId,{html,local:preview.local,valid,
          scope:title+" · "+a.nodes.length+" 节点 / "+a.sources.length+" 文件",remember:()=>this.remember(result)}).open();
      };
      save.onclick=async()=>{
        save.disabled=true;
        try{
          const vault=this.service.app.vault,file=htmlName(this.filename.value);
          if(vault.getAbstractFileByPath(file))throw Error("同名文件已存在，请更换文件名。");
          const directory=(vault.adapter as {getBasePath?:()=>string}).getBasePath?.();
          if(!directory)throw Error("无法获取本机笔记库目录。");
          this.remember(result);
          await writeNew(directory,file,html,()=>{
            if(!ack.checked||!this.contentEl.isConnected||result!==this.result||this.revision!==this.service.revision())
              throw Error("已取消或内容已变化，请重新预览。");
          });
          new Notice("已保存 · "+file);
        }catch(e){new Notice(String(e));}
        finally{save.disabled=!ack.checked;}
      };
    }catch(e){if(token===this.epoch)this.report.textContent=String(e);}
  }
  private remember(result:Result){
    if(result!==this.result||this.revision!==this.service.revision())throw Error("内容已变化，请重新预览。");
    const stored=this.service.library.load();
    if(selectionState(stored)!==this.baseline)throw Error("本机清单已变化，请重新打开。");
    this.registry.publications=stored.publications;this.registry.pages=stored.pages;
    this.registry.shares[this.shareId]=result.manifest;
    this.service.library.save(this.registry);this.baseline=selectionState(this.registry);
  }
}
