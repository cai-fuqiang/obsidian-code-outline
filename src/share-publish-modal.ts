import {App,Notice} from "obsidian";
import {CodeOutlineModal} from "./modal-base";
import {github,destination,initialPublication,verifyPages,upload,checkDeployment,restoreVersion,
  type Pages,type Publication} from "./share-pages";
import type {ShareLibrary} from "./share-selection";

export type PublishInput={html:string;scope:string;local:string[];valid:()=>void;remember:()=>void};

export class PagesModal extends CodeOutlineModal {
  private prior?:Publication;
  private panel!:HTMLElement;
  private status!:HTMLElement;
  private busy=false;
  private timer?:number;
  private html?:string;
  private restoring=false;
  constructor(app:App,private library:ShareLibrary,private id:string,private input?:PublishInput){
    super(app);this.html=input?.html;
  }
  onOpen(){
    this.modalEl.addClass("co-pages-dialog");
    this.contentEl.createEl("h2",{text:"GitHub Pages"});
    this.panel=this.contentEl.createDiv();
    this.status=this.contentEl.createDiv("co-share-report");
    try{
      const db=this.library.load();this.prior=db.publications?.[this.id];
      if(this.prior)this.review(this.prior.config);
      else this.configure(db.pages);
    }catch(e){this.status.textContent=String(e);}
  }
  onClose(){window.clearTimeout(this.timer);this.contentEl.empty();}
  private action(el:HTMLElement,name:string,run:()=>Promise<void>){
    const button=el.createEl("button",{text:name});
    button.onclick=async()=>{
      if(this.busy)return;
      window.clearTimeout(this.timer);this.busy=true;button.disabled=true;
      this.status.textContent="请稍候…";
      try{await run();}
      catch(e){this.status.textContent=String(e);}
      finally{this.busy=false;button.disabled=false;}
    };
    return button;
  }
  private configure(c?:Pages){
    const p=this.panel;p.empty();
    p.createEl("p",{text:"请先用 gh 登录，并在自己的独立公开仓库中设置分支发布，在发布目录放置 .nojekyll。本插件不会创建仓库或开启 Pages。"});
    const field=(label:string,value:string)=>{
      const row=p.createEl("label",{text:label});
      const input=row.createEl("input");input.value=value;return input;
    };
    const repo=field("个人分享仓库（owner/repo）",c?.repo??"");
    const branch=field("发布分支",c?.branch??"main");
    const folder=p.createEl("label",{text:"发布目录"}).createEl("select");
    for(const v of ["/","/docs"])folder.createEl("option",{text:v}).value=v;
    folder.value=c?.folder??"/";
    const base=field("Pages 基址",c?.base??"");
    repo.oninput=()=>{
      const [owner,name]=repo.value.trim().split("/");
      const host=owner.toLowerCase()+".github.io";
      base.value=name?"https://"+host+"/"+(name.toLowerCase()===host?"":name+"/"):"";
    };
    this.action(p,"校验配置",async()=>{
      const config:Pages={repo:repo.value.trim(),branch:branch.value.trim(),folder:folder.value as Pages["folder"],
        base:base.value.trim().replace(/\/?$/,"/")};
      await verifyPages(github,config);
      if(this.contentEl.isConnected){this.status.empty();this.review(config);}
    });
  }
  private persist=(next:Publication)=>{
    const db=this.library.load();
    if(!db.shares[this.id]||JSON.stringify(db.publications?.[this.id])!==JSON.stringify(this.prior))
      throw Error("本机发布记录已变化，请重新打开。");
    db.pages=next.config;(db.publications??={})[this.id]=next;
    this.library.save(db);this.prior=next;
  };
  private review(config:Pages){
    const p=this.panel;p.empty();
    const d=destination(config,this.id),state=this.prior;
    p.createEl("p",{text:config.repo+" · "+config.branch+" · "+d.path});
    p.createEl("strong",{text:state?.state??"首次发布"});
    const controls=p.createDiv("co-ref-actions");
    if(!state)this.action(controls,"修改配置",async()=>{this.status.empty();this.configure(config);});
    if(state?.state==="已上线"&&state.live){
      this.action(controls,"复制分享链接",async()=>{
        await navigator.clipboard.writeText(d.url);this.status.textContent="已复制 "+d.url;
      });
    }
    if(state){
      this.action(controls,"继续检查",()=>this.check(0));
      if(!this.restoring&&(state.previous||state.live&&state.live.sha!==state.remote?.sha))
        this.action(controls,"预览上一个成功版本",async()=>{
          this.html=await restoreVersion(github,this.id,state);this.restoring=true;
          this.status.empty();this.review(config);
        });
    }
    const html=this.html;
    if(!html)return;
    if(this.restoring){
      const frame=p.createEl("iframe",{attr:{title:"历史版本",sandbox:"allow-scripts"}});
      frame.srcdoc=html;
    }else if(this.input?.local.length){
      p.createEl("p",{text:"含本机 Git 来源，仅可保存 HTML。请移除后重新预览 · "+this.input.local.join("、")});
      return;
    }
    p.createEl("p",{text:(this.restoring?"重新发布上一个成功版本":this.input!.scope)+" · "+new TextEncoder().encode(html).length+" 字节"});
    p.createEl("p",{text:"公开地址 "+d.url+" 。仅上传以上单篇 HTML。公开内容将写入 Git 历史，删除页面无法收回已下载的文件。"});
    const label=p.createEl("label"),agree=label.createEl("input",{type:"checkbox"});
    label.append("我确认拥有分享权限，并同意公开预览中的全部内容");
    const submit=this.action(p,this.restoring?"确认重新发布":state?"确认更新分享":"确认公开发布",async()=>{
      const valid=()=>{
        if(!this.contentEl.isConnected||!agree.checked)throw Error("已取消发布。");
        if(!this.restoring)this.input!.valid();
      };
      valid();
      if(!this.restoring)this.input!.remember();
      try{
        await upload(github,this.id,html,state??initialPublication(config),this.persist,valid);
      }catch(e){
        this.review(config);throw e;
      }
      this.status.textContent="已上传，正在检查公开页面。";
      this.review(config);
      if(this.contentEl.isConnected)await this.check(4);
    });
    submit.disabled=true;agree.onchange=()=>submit.disabled=!agree.checked;
  }
  private async check(left:number){
    const p=await checkDeployment(github,this.id,this.prior!,this.persist);
    this.review(p.config);this.status.textContent=p.state;
    if(p.state==="部署中"&&this.contentEl.isConnected){
      if(!left)this.status.textContent+=" · 暂未确认新版本，可稍后继续检查。";
      else this.timer=window.setTimeout(()=>{
        if(this.busy)return;
        this.busy=true;
        this.check(left-1).catch(e=>{this.status.textContent=String(e);}).finally(()=>{this.busy=false;});
      },5000);
    }
    if(p.state==="已上线")new Notice("已核对公开页面，可复制分享链接。");
  }
}
