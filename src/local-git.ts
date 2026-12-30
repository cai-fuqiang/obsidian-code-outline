import {hasControlCharacter} from "./text-validation";
import {CodeOutlineModal} from "./modal-base";
import {App,Notice} from "obsidian";
import {noteScope} from "./reading-state";
import {readState,writeState} from "./local-state";
import type {Ref} from "./source";

export type Mapping={root:string;fallback:boolean};
type Config={session:string;repos:Record<string,Mapping>};
declare function require(name:"child_process"):{execFile:(file:string,args:string[],opts:object,cb:(error:Error|null,data:Uint8Array)=>void)=>void};
declare function require(name:"fs"):{promises:{realpath(path:string):Promise<string>;readFile(path:string):Promise<Uint8Array>}};
declare function require(name:"path"):{isAbsolute(path:string):boolean;join(...parts:string[]):string};
declare const process:{env:Record<string,string|undefined>};

function git(root:string,args:string[],reason:string,allowNoMatch=false){
  const env:Record<string,string|undefined>={...process.env,LC_ALL:"C",GIT_NO_LAZY_FETCH:"1",GIT_NO_REPLACE_OBJECTS:"1",GIT_ALLOW_PROTOCOL:""};
  for(const name of ["GIT_DIR","GIT_COMMON_DIR","GIT_WORK_TREE","GIT_INDEX_FILE","GIT_OBJECT_DIRECTORY","GIT_ALTERNATE_OBJECT_DIRECTORIES"])delete env[name];
  return new Promise<string>((resolve,reject)=>{
    require("child_process").execFile("git",["-C",root,...args],{env,encoding:"buffer",timeout:12000,maxBuffer:32*1024*1024,windowsHide:true},(error,data)=>{
      if(error && allowNoMatch && (error as Error & {code?:number}).code===1)return resolve("");
      if(error)return reject(Error(reason+"（请检查 Git 安装、权限和本地对象）"));
      try{resolve(new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(data));}
      catch{reject(Error("Git 输出不是有效的 UTF-8 文本。"));}
    });
  });
}

async function githubRemotes(root:string){
  const remotes=await git(root,["remote","-v"],"无法检查 GitHub 远端");
  const names=new Set<string>();
  for(const line of remotes.split("\n")){
    const url=line.match(/^\S+\s+(\S+) \(fetch\)(?: \[.*\])?$/)?.[1];
    const name=url?.match(/^(?:(?:https?|git):\/\/github\.com\/|git@github\.com:|ssh:\/\/git@(?:github\.com|ssh\.github\.com:443)\/)([\w.-]+\/[\w.-]+?)\/?$/i)?.[1];
    if(name)names.add(name.replace(/\.git$/i,"").toLowerCase());
  }
  return names;
}

export async function verifyRepo(repo:string,root:string){
  if(!/^(?:local:)?(?!\.{1,2}\/)[\w.-]+\/(?!\.{1,2}$)[\w.-]+$/.test(repo))throw Error("仓库名应为 owner/repo 或 local:团队代号/仓库代号。");
  if(!require("path").isAbsolute(root))throw Error("请填写 Git 工作树根目录的绝对路径。");
  const fs=require("fs").promises;
  const top=(await git(root,["rev-parse","--show-toplevel"],"仓库映射失效")).trimEnd();
  const real=await fs.realpath(root);
  if(await fs.realpath(top)!==real)throw Error("映射目录必须是仓库根目录。");
  if(repo.startsWith("local:")){
    const id=await git(root,["config","--local","--get","codeoutline.id"],"请先设置仓库本机 codeoutline.id");
    if("local:"+id.trim().toLowerCase()!==repo.toLowerCase())throw Error("内部仓库标识与 codeoutline.id 不符。");
  }else{
    if(!(await githubRemotes(root)).has(repo.toLowerCase()))throw Error("GitHub 远端与 "+repo+" 不匹配。");
  }
  return real;
}

async function verifiedCommit(ref:Ref,map:Mapping){
  const root=await verifyRepo(ref.repo,map.root);
  if(!/^[a-f0-9]{40}$/.test(ref.sha)||ref.path.split("/").some(p=>!p||p==="."||p===".."||hasControlCharacter(p)||/[\\]/.test(p)))throw Error("提交或源码路径无效。");
  if((await git(root,["cat-file","-t",ref.sha],"本地缺少提交 "+ref.sha)).trim()!=="commit")throw Error("指定对象不是提交。");
  return root;
}

export async function gitDefinitionFiles(ref:Ref,map:Mapping,name:string,kind:"function"|"type"="function"){
  if(!/^[A-Za-z_]\w*$/.test(name))throw Error("函数名无效。");
  const root=await verifiedCommit(ref,map);
  const rust=/\.rs$/i.test(ref.path);
  const pattern=kind==="type"?"(^|[^[:alnum:]_])"+name+"([^[:alnum:]_]|$)":
    rust?"fn[[:space:]]+(r#)?"+name+"([^[:alnum:]_]|$)":"(^|[^[:alnum:]_])"+name+"[[:space:]]*(\\(|$)";
  try{
    const matches=await git(root,["grep","-I","-z","-l","-E","-e",pattern,ref.sha,"--",...rust?["*.rs"]:["*.c","*.h"]],"无法搜索本地提交",true);
    return matches.split("\0").filter(s=>s.startsWith(ref.sha+":")).map(s=>s.slice(ref.sha.length+1));
  }catch{
    // A large grep can time out even when the pinned tree is readable.
    // Let the same bounded batches parse local files before trying GitHub.
    const tree=await git(root,["ls-tree","-rz","--name-only",ref.sha],"无法列出本地提交的文件");
    return tree.split("\0").filter(path=>(rust?/\.rs$/i:/\.[ch]$/i).test(path));
  }
}

export async function gitSource(ref:Ref,map:Mapping){
  const root=await verifiedCommit(ref,map);
  const data=await git(root,["cat-file","blob",ref.sha+":"+ref.path],"该提交缺少文件或对象过大："+ref.path);
  if(data.includes("\0"))throw Error("不支持二进制源码。");
  return {root,data};
}

export class LocalGit {
  private key:string;
  private remotes=new Map<string,Set<string>>();
  constructor(app:App){this.key="git:"+noteScope(app,"repos");}
  config():Config{
    let storage:Storage;
    try{storage=window.localStorage;}catch{return {session:"",repos:{}};}
    const config=JSON.parse(readState(storage,this.key)||'{"session":"","repos":{}}') as Config;
    if(typeof config?.session!=="string"||!config.repos||typeof config.repos!=="object"||Array.isArray(config.repos)||
       Object.values(config.repos).some(map=>typeof map?.root!=="string"||typeof map.fallback!=="boolean"))
      throw Error("本机 Git 映射格式无效。");
    return config;
  }
  save(config:Config){
    writeState(window.localStorage,this.key,JSON.stringify(config));
    this.remotes.clear();
  }
  async bind(repo:string,dir:string,fallback:boolean,active=()=>true){
    const name=repo.trim().toLowerCase();
    const root=await verifyRepo(name,dir.trim());
    if(!active())return false;
    const config=this.config();
    config.repos[name]={root,fallback:fallback&&!name.startsWith("local:")};
    this.save(config);
    return true;
  }
  // Cache-only callers must not start Git. Direct bindings always win.
  mapping(repo:string):Mapping|undefined{
    const key=repo.toLowerCase(),{repos}=this.config();
    if(repos[key]||key.startsWith("local:"))return repos[key];
    for(const [name,map] of Object.entries(repos)){
      const names=this.remotes.get(map.root);
      if(names?.has(name)&&names.has(key))return map;
    }
  }
  async resolve(repo:string){
    const direct=this.mapping(repo);
    if(direct||repo.startsWith("local:"))return direct;
    // A fork and its upstream can share a checkout. Only reuse fetch
    // remotes of a bound GitHub repository, never a matching basename.
    const {repos}=this.config();
    for(const [name,map] of Object.entries(repos)){
      if(name.startsWith("local:")||this.remotes.has(map.root))continue;
      const names=await githubRemotes(map.root).catch(()=>undefined);
      if(names)this.remotes.set(map.root,names);
    }
    return this.mapping(repo);
  }
  async location(ref:Ref){
    const map=await this.resolve(ref.repo);
    if(!map)throw Error("尚未配置本机仓库映射。");
    const {root,data}=await gitSource(ref,map);
    const lines=data.replace(/\r?\n$/,"").split(/\r?\n/);
    if(!data||ref.end>lines.length)throw Error("行号超出提交中的文件范围。");
    const path=require("path").join(root,ref.path);
    let current=false;
    try{
      const fs=require("fs").promises;
      current=await fs.realpath(path)===path&&(await git(root,["rev-parse","HEAD"],"无法读取 HEAD")).trim()===ref.sha&&
        new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(await fs.readFile(path))===data;
    }catch{/* Deleted or unavailable working files still have a readable snapshot. */}
    return {path,current,lines,start:ref.start,end:ref.end,sha:ref.sha,root,eol:data.endsWith("\n")};
  }
}

export class GitSettings extends CodeOutlineModal {
  constructor(app:App,private local:LocalGit){super(app);}
  onClose(){this.contentEl.empty();}
  onOpen(){
    const el=this.contentEl,config=this.local.config();
    el.empty();el.addClass("co-modal");
    el.createEl("h2",{text:"本机 Git 仓库与编辑器"});
    const input=(label:string,hint:string)=>el.createEl("label",{cls:"co-form-field",text:label}).createEl("input",{type:"text",attr:{placeholder:hint}});
    const session=input("Vim / Neovim 会话","默认 default");
    session.value=config.session;
    const action=(host:HTMLElement,text:string,run:()=>Promise<void>)=>{
      const b=host.createEl("button",{type:"button",text});
      b.onclick=()=>void run().catch(e=>new Notice(String(e)));
    };
    action(el,"保存会话",async()=>{
      if(!/^[\w-]{0,48}$/.test(session.value))throw Error("会话名限 48 位英文、数字、下划线和连字符。");
      config.session=session.value;this.local.save(config);new Notice("已保存本机编辑器会话。");
    });
    const repo=input("仓库","torvalds/linux 或 local:team/project");
    const dir=input("工作树根目录","绝对路径");
    const fallback=el.createEl("label",{text:"仅公开仓库允许回退到 GitHub（可能上传路径和提交号）"}).createEl("input",{type:"checkbox"});
    action(el,"验证并绑定",async()=>{
      await this.local.bind(repo.value,dir.value,fallback.checked);
      this.onOpen();
    });
    for(const [name,map] of Object.entries(config.repos)){
      const row=el.createDiv("co-git-row");
      row.createDiv({text:name+" · "+(map.fallback?"允许 GitHub 回退":"仅本地")+" · "+map.root});
      action(row,"检查映射",async()=>{await verifyRepo(name,map.root);new Notice(name+" 映射有效");});
      action(row,"编辑",async()=>{repo.value=name;dir.value=map.root;fallback.checked=map.fallback;});
      action(row,"解除绑定",async()=>{delete config.repos[name];this.local.save(config);this.onOpen();});
    }
  }
}
