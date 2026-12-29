import {App,Notice} from "obsidian";
import type {EditorView} from "@codemirror/view";
import {CodeOutlineModal} from "./modal-base";
import {ReferenceCatalog} from "./reference-catalog";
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
      const list=Object.values(this.library.load().shares);
      const modal=new CodeOutlineModal(this.app),el=modal.contentEl;
      el.createEl("h2",{text:"管理与更新分享"});
      if(!list.length)el.createEl("p",{text:"在节点菜单、摘录篮或流程中开始分享。"});
      for(const s of list){
        const row=el.createDiv("co-ref-actions");
        row.createSpan({text:s.title+" · "+s.shareId.slice(0,8)});
        row.createEl("button",{text:"更新分享"}).onclick=()=>{modal.close();this.open(s.origin,undefined,s);};
      }
      modal.open();
    }catch(e){new Notice(String(e));}
  }
}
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
    this.title.value=this.prior?.title??"";
    this.intro=el.createEl("textarea",{attr:{placeholder:"公开简介（可选）","aria-label":"公开简介",rows:"2"}});
    this.intro.value=this.prior?.intro??"";
    this.title.oninput=this.intro.oninput=()=>this.invalidate();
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
      this.registry=s.library.load();this.baseline=JSON.stringify(this.registry);
      this.revision=s.revision();
      const snap=await s.index.refresh(this.view,origin.type==="basket"?undefined:origin.path);
      if(token!==this.epoch)return;
      if(this.revision!==s.revision()&&retries)return this.refresh(retries-1);
      if(this.revision!==s.revision())throw Error("读取期间笔记已变化，请重新预览。");
      this.catalog=new ReferenceCatalog(s.app,snap.nodes,snap.failed,snap.conflicts);
      const data=this.selectionData=selectRecords(origin,this.catalog,snap.requestedText,
        this.selectionData?shareBindings(this.selectionData.rows):this.prior?.bindings);
      if(!this.title.value)this.title.value=data.rows[0]?.node?.entry.title??"源码分析";
      this.list.empty();
      if(data.removed)this.list.createDiv({text:"已移除 "+data.removed+" 项，请核对。"});
      for(const [i,r] of data.rows.entries()){
        const label=this.list.createEl("label");
        label.style.paddingInlineStart=Math.min(r.depth,6)*12+"px";
        const box=label.createEl("input",{type:"checkbox"});
        box.checked=r.selected;box.onchange=()=>{r.selected=box.checked;this.invalidate();};
        const e=r.node?.entry;
        const name=label.createSpan({text:(i+1)+". "+(e?.title??r.key)+" "+r.change});
        name.createEl("small",{text:r.error||r.key+(e?" · "+e.ref.path+" L"+e.ref.start+"–"+e.ref.end:"")});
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
      save.disabled=true;ack.onchange=()=>save.disabled=!ack.checked;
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
    if(JSON.stringify(this.service.library.load())!==this.baseline)throw Error("本机清单已变化，请重新打开。");
    this.registry.shares[this.shareId]=result.manifest;
    this.service.library.save(this.registry);this.baseline=JSON.stringify(this.registry);
  }
}
