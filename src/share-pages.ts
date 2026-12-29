import {requestUrl} from "obsidian";

export type Pages={repo:string;branch:string;folder:"/"|"/docs";base:string};
type Version={sha:string;release:string};
export type Publication={config:Pages;remote?:Version;pending?:Version;live?:Version;previous?:Version;
  state:"待核对"|"已上传"|"部署中"|"已上线"|"部署失败"};
type Body={message:string;branch:string;content:string;sha?:string};
export interface Transport {
  api(path:string,body?:Body):Promise<unknown>;
  page(url:string):Promise<string>;
}
type FileInfo={type:string;sha:string;path:string};
type Site={build_type:string;source?:{branch:string;path:string};html_url:string;status:string;public?:boolean};
declare function require(id:"child_process"):{execFile:(file:string,args:string[],opts:object,
  cb:(error:Error|null,out:string,err:string)=>void)=>{stdin:{end(data:string):void;on(event:string,cb:()=>void):void}}};
declare function require(id:"crypto"):{createHash(name:string):{update(s:string):{digest(enc:string):string}}};
declare const Buffer:{from(text:string,encoding?:string):{toString(encoding:string):string}};
declare const process:{platform:string;env:Record<string,string|undefined>};
export const hash=(s:string)=>require("crypto").createHash("sha256").update(s).digest("hex");
const size=(s:string)=>new TextEncoder().encode(s).length;
const blob=(s:string)=>require("crypto").createHash("sha1").update("blob "+size(s)+"\0"+s).digest("hex");
const version=(html:string):Version=>{
  const release=/<meta name="code-outline-release" content="([a-f0-9]{64})">/.exec(html)?.[1];
  if(!release)throw Error("分享页缺少发布标识。");
  return {sha:blob(html),release};
};
const oid=/^[a-f0-9]{40}$/;
const idPattern=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
export class ApiError extends Error {
  constructor(public status:number){
    super(status===409||status===422?"远端冲突或分支规则拒绝，未强制覆盖。":
      status===401||status===403?"GitHub 认证或权限不足，请检查 gh 登录、仓库权限与限额。":
      status===404?"找不到仓库、Pages 或目标文件，请检查权限与发布来源。":
      "GitHub CLI 调用失败，请检查 gh 安装、授权和网络。");
  }
}

// No shell, tokens, CLI stderr or note contents in command arguments.
export const github:Transport={
  api(path,body){
    return new Promise((resolve,reject)=>{
      const args=["api","--hostname","github.com","--method",body?"PUT":"GET",path];
      if(body)args.push("--input","-");
      const env:Record<string,string|undefined>={...process.env,GH_PROMPT_DISABLED:"1",GH_NO_UPDATE_NOTIFIER:"1",GH_DEBUG:""};
      if(process.platform==="darwin")env.PATH=(env.PATH||"/usr/bin:/bin")+":/opt/homebrew/bin:/usr/local/bin";
      const child=require("child_process").execFile("gh",args,{env,timeout:30000,windowsHide:true,
        encoding:"utf8",maxBuffer:48*1024*1024},(error,out,err)=>{
        if(error){reject(new ApiError(Number(/HTTP (\d{3})/.exec(err)?.[1]??0)));return;}
        try{resolve(JSON.parse(out));}catch{reject(Error("GitHub 返回无效，需核对远端。"));}
      });
      child.stdin.on("error",()=>{});child.stdin.end(body?JSON.stringify(body):"");
    });
  },
  async page(url){
    // Only check the public Pages destination. Never pass GitHub CLI credentials here.
    let timer:number|undefined;
    try{
      const timeout=new Promise<undefined>(resolve=>{timer=window.setTimeout(()=>resolve(undefined),12000);});
      const response=await Promise.race([requestUrl({url,throw:false,headers:{"Cache-Control":"no-cache"}}),timeout]);
      return response?.status===200?response.text:"";
    }finally{window.clearTimeout(timer);}
  }
};
function validate(c:Pages){
  if(!/^[a-z0-9-]+\/[\w.-]+$/i.test(c.repo)||/\/\.{1,2}$/.test(c.repo)||
    !/^[\w-][\w./-]*$/.test(c.branch)||/\.\.|\/\/|[./]$/.test(c.branch)||!["/","/docs"].includes(c.folder))
    throw Error("请核对个人仓库、分支和发布目录。");
  const [owner,name]=c.repo.split("/");
  const site=owner.toLowerCase()+".github.io";
  const expected="https://"+site+"/"+(name.toLowerCase()===site?"":name+"/");
  if(c.base!==expected)throw Error("请使用项目的默认 Pages 基址 "+expected);
}
export function destination(c:Pages,id:string){
  validate(c);
  if(!idPattern.test(id))throw Error("分享 ID 无效。");
  const article="articles/"+id+"/";
  return {path:(c.folder==="/docs"?"docs/":"")+article+"index.html",url:c.base+article};
}
const root=(c:Pages)=>"/repos/"+c.repo;
async function file(t:Transport,c:Pages,path:string){
  try{
    const result=await t.api(root(c)+"/contents/"+path+"?ref="+encodeURIComponent(c.branch)) as FileInfo;
    if(result?.type!=="file"||!oid.test(result.sha)||result.path!==path)throw Error("目标不是预期的普通文件。");
    return result.sha;
  }catch(e){if(e instanceof ApiError&&e.status===404)return;throw e;}
}
export async function verifyPages(t:Transport,c:Pages){
  validate(c);
  const user=await t.api("/user") as {login:string};
  if(c.repo.split("/")[0].toLowerCase()!==user.login.toLowerCase())throw Error("只支持当前 gh 账号自己的分享仓库。");
  const repo=await t.api(root(c)) as {full_name:string;permissions?:{push:boolean};archived:boolean;private:boolean};
  if(repo.full_name!==c.repo||repo.private||repo.archived||!repo.permissions?.push)
    throw Error("请使用可写的独立公开仓库，名称大小写需准确。");
  const site=await t.api(root(c)+"/pages") as Site;
  if(site.build_type!=="legacy"||site.public===false||site.source?.branch!==c.branch||site.source.path!==c.folder||
    site.html_url.replace(/\/?$/,"/")!==c.base)throw Error("Pages 来源或网址不匹配，请在 Settings → Pages 配置分支发布。");
  if(!await file(t,c,(c.folder==="/docs"?"docs/":"")+".nojekyll"))throw Error("请先在发布目录放置 .nojekyll 文件。");
}
export function initialPublication(config:Pages):Publication{return {config,state:"待核对"};}
type Save=(next:Publication)=>void;
const conflict="远端已改动、删除或存在同名文件，已停止覆盖。请核对仓库历史。";
async function inspect(t:Transport,id:string,p:Publication,save:Save){
  const c=p.config,{path}=destination(c,id);
  const sha=await file(t,c,path);
  if(p.pending&&sha===p.pending.sha){
    p={...p,remote:p.pending,pending:undefined,state:"已上传"};save(p);
  }
  if(sha!==p.remote?.sha)throw Error(conflict);
  return p;
}
export async function upload(t:Transport,id:string,html:string,p:Publication,save:Save,valid:()=>void){
  const c=p.config,{path}=destination(c,id),next=version(html);
  if(size(html)>24*1024*1024)throw Error("页面超过 24 MiB，请缩小范围或仅保存 HTML。");
  await verifyPages(t,c);
  p=await inspect(t,id,p,save);
  if(p.remote?.sha===next.sha){
    if(p.pending){p={...p,pending:undefined,state:"已上传"};save(p);}
    return p;
  }
  valid();
  const body:Body={message:"Code Outline "+id,branch:c.branch,content:Buffer.from(html).toString("base64")};
  if(p.remote)body.sha=p.remote.sha;
  // Save intent before starting I/O. After a lost response accept only the exact intended bytes.
  const pending:Publication={...p,pending:next,state:"待核对"};
  save(pending);
  const result=await t.api(root(c)+"/contents/"+path,body) as {content:FileInfo};
  if(result?.content?.path!==path||result.content.sha!==next.sha)throw Error("上传结果需核对，请继续检查。");
  const uploaded:Publication={...p,remote:next,pending:undefined,state:"已上传"};
  save(uploaded);return uploaded;
}
export async function checkDeployment(t:Transport,id:string,p:Publication,save:Save){
  const c=p.config,{url}=destination(c,id);
  p=await inspect(t,id,p,save);
  if(p.pending||!p.remote)throw Error("尚未发现这次上传，请核对网络并重试。");
  if(!/^[a-f0-9]{64}$/.test(p.remote.release))throw Error("分享版本标识无效。");
  const page=await t.page(url+"?v="+p.remote.release).catch(()=>"");
  if(page&&page.includes('<meta name="code-outline-release" content="'+p.remote.release+'">')&&blob(page)===p.remote.sha){
    p={...p,state:"已上线",previous:p.live?.sha===p.remote.sha?p.previous:p.live,live:p.remote};
  }else{
    const site=await t.api(root(c)+"/pages") as Site;
    p={...p,state:site.status==="errored"?"部署失败":"部署中"};
  }
  save(p);return p;
}
export async function restoreVersion(t:Transport,id:string,p:Publication){
  const v=p.live?.sha===p.remote?.sha?p.previous:p.live;
  if(!v||!oid.test(v.sha))throw Error("暂无上一个已上线版本。");
  destination(p.config,id);
  const info=await t.api(root(p.config)+"/git/blobs/"+v.sha) as {encoding:string;content:string};
  if(info.encoding!=="base64")throw Error("无法读取历史版本。");
  const html=Buffer.from(info.content,"base64").toString("utf8");
  if(blob(html)!==v.sha||version(html).release!==v.release)throw Error("历史版本校验失败。");
  return html;
}
