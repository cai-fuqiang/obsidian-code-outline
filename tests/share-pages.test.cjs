const {test}=require("node:test"),assert=require("node:assert/strict"),crypto=require("node:crypto");
const {api:a}=require("./host.cjs"),fs=require("node:fs");
const config={repo:"reader/notes",branch:"main",folder:"/docs",base:"https://reader.github.io/notes/"};
const id=a.publicId(),target=a.destination(config,id);
const url="/repos/reader/notes",path="VFS-Call-Chain.md";
const source=fs.readFileSync("tests/fixtures/mixed-vfs/"+path,"utf8");
const registry=a.emptyRegistry(),origin={type:"tree",path,id:"co-lookup"};
const asHTML=async(title,md=source)=>{
  const c=new a.ReferenceCatalog({},a.indexedEntries(path,md));
  const s=a.selectRecords(origin,c,md);
  const {article}=await a.generate(s,{title,intro:"",shareId:id},registry,c,new a.SourceStore(async()=>"x\n".repeat(3000)));
  return a.shareHTML(article);
};
const sha=html=>crypto.createHash("sha1").update("blob "+Buffer.byteLength(html)+"\0"+html).digest("hex");
function fake(){
 const files=new Map(),writes=[];
 const site={build_type:"legacy",source:{branch:"main",path:"/docs"},html_url:config.base,status:"built"};
 const t={site,files,writes,pageText:"",state:a.initialPublication(config),
  api:async(endpoint,body)=>{
   if(t.auth)throw new a.ApiError(401);
   if(endpoint==="/user")return {login:"reader"};
   if(endpoint===url)return {full_name:config.repo,permissions:{push:!t.readOnly}};
   if(endpoint===url+"/pages")return site;
   if(endpoint===url+"/contents/docs/.nojekyll?ref=main"&&!t.noMarker)return {type:"file",path:"docs/.nojekyll",sha:"a".repeat(40)};
   if(endpoint.startsWith(url+"/git/blobs/"))return {encoding:"base64",content:Buffer.from(files.get(endpoint.split("/").at(-1))).toString("base64")};
   if(!body){
    if(endpoint===url+"/contents/"+target.path+"?ref=main"&&t.head)return {type:"file",path:target.path,sha:t.head};
    throw new a.ApiError(404);
   }
   assert.equal(endpoint,url+"/contents/"+target.path);
   assert.equal(body.branch,"main");assert.equal(body.sha,t.head);
   if(t.conflict)throw new a.ApiError(409);
   const html=Buffer.from(body.content,"base64").toString();
   t.head=sha(html);files.set(t.head,html);writes.push(body);
   if(t.offline)throw Error("offline");
   return {content:{path:target.path,sha:t.head}};
  },
  page:async loc=>{assert(loc.startsWith(target.url+"?v="));return t.pageText;}
 };
 const save=next=>{t.state=next};
 t.send=(html,valid=()=>{})=>a.upload(t,id,html,t.state,save,valid);
 t.check=()=>a.checkDeployment(t,id,t.state,save);
 return t;
}

test("public deployment reads use the host, exclude credentials and ignore error bodies",async t=>{
 const {host}=require("./host.cjs");
 const loc=target.url+"?v="+"1".repeat(64);
 const request=t.mock.method(host,"requestUrl",async()=>({status:200,text:"public"}));
 assert.equal(await a.github.page(loc),"public");
 assert.deepEqual(request.mock.calls[0].arguments,[{url:loc,throw:false,headers:{"Cache-Control":"no-cache"}}]);
 request.mock.mockImplementation(async()=>({status:404,text:"unpublished"}));
 assert.equal(await a.github.page(loc),"");
});

test("invalid saved share selections are rejected before loading or replacing the registry",()=>{
 const bad={...a.emptyRegistry(),shares:{[id]:{shareId:id,title:"note",intro:"",origin,bindings:[
   {stepId:a.publicId(),key:"key",signature:"",url:"",digest:"",selected:"false"}
 ]}}};
 for(const value of [bad,{...a.emptyRegistry(),nodes:[]},{...a.emptyRegistry(),sources:{x:null}},
   {...a.emptyRegistry(),publications:{[id]:{...a.initialPublication(config),remote:{sha:42}}}}]){
   let raw=null;
   const lib=new a.ShareLibrary({},()=>({getItem:()=>raw,setItem:(_,v)=>raw=v}));
   assert.throws(()=>lib.restore(JSON.stringify(value)),/清单/);
   assert.equal(raw,null);
   raw=JSON.stringify(value);
   assert.throws(()=>lib.load(),/清单/);
 }
});

test("Pages root and docs, first upload, two revisions, stable article, deployment and rollback",async()=>{
 const t=fake();
 assert.equal(target.path,"docs/articles/"+id+"/index.html");
 assert.equal(a.destination({...config,folder:"/"},id).path,"articles/"+id+"/index.html");
 assert.equal(target.url,config.base+"articles/"+id+"/");
 assert.throws(()=>a.destination(config,"../settings"));
 assert.throws(()=>a.destination({...config,base:"https://reader.github.io/"},id));
 const html=await asHTML("第一篇");
 assert.equal((await t.send(html)).state,"已上传");
 assert.equal((await t.check()).state,"部署中");
 t.site.status="errored";assert.equal((await t.check()).state,"部署失败");
 t.site.status="built";t.pageText=html;assert.equal((await t.check()).state,"已上线");
 const second=await asHTML("改名"),third=await asHTML("新版",source.replace("验证通过就返回","返回 dentry"));
 for(const next of [second,third]){
   await t.send(next);assert.equal((await t.check()).state,"部署中");
   t.pageText=next;assert.equal((await t.check()).state,"已上线");
 }
 assert.equal(t.writes.length,3);
 assert.equal(t.writes[1].sha,sha(html));assert.equal(t.writes[2].sha,sha(second));
 const old=await a.restoreVersion(t,id,t.state);assert.equal(old,second);
 await t.send(old);assert.equal(t.head,sha(second));
});

test("reject unauthorised, incorrect branch, dynamic site, collisions, concurrent edits and stale approval",async()=>{
 const html=await asHTML("示例");
 for(const change of [t=>t.auth=true,t=>t.readOnly=true,t=>t.site.source.branch="wrong",
   t=>t.site.build_type="workflow",t=>t.head="b".repeat(40),t=>t.conflict=true,t=>t.noMarker=true]){
   const t=fake();change(t);await assert.rejects(t.send(html));assert.equal(t.writes.length,0);
 }
 const t=fake();await assert.rejects(t.send(html,()=>{throw Error("stale")}));
 assert.equal(t.writes.length,0);await t.send(html);
 for(const head of ["c".repeat(40),undefined]){
   t.head=head;await assert.rejects(t.send(await asHTML("再次更新")),/停止覆盖/);
 }
 assert.equal(t.writes.length,1);
});

test("response loss recovers exact remote bytes, no duplicate commit",async()=>{
 const t=fake(),html=await asHTML("离线");
 t.offline=true;await assert.rejects(t.send(html),/offline/);
 assert.equal(t.state.state,"待核对");t.offline=false;
 await t.send(html);assert.equal(t.writes.length,1);
 t.pageText=html+"changed";assert.equal((await t.check()).state,"部署中");
 t.pageText=html;assert.equal((await t.check()).state,"已上线");
});

test("restore local IDs across note rename and source upgrade, opt into new descendants",async()=>{
 const values=new Map(),memory=()=>({getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)});
 const library=new a.ShareLibrary({},memory),db=library.load();
 const c=new a.ReferenceCatalog({},a.indexedEntries(path,source)),s=a.selectRecords(origin,c,source);
 const store=new a.SourceStore(async()=>"x\n".repeat(3000));
 const meta={title:"title",intro:"",shareId:id};
 const first=(await a.generate(s,meta,db,c,store)).article;
 db.shares[id]={...meta,origin:{...origin},bindings:a.shareBindings(s.rows)};
 library.restore(JSON.stringify(db));assert.throws(()=>library.restore(JSON.stringify(db)));
 library.rename(path,"renamed.md");
 const next=library.load(),m=next.shares[id];
 const md=source.replace("初始化查找状态","改写").replace(" ^co-valid"," ^co-valid\n"+source.split("\n").find(l=>l.endsWith("^co-valid")).replace("co-valid","co-copied"))
  .replaceAll("adc218676eef25575469234709c2d87185ca223a","b".repeat(40));
 const cat=new a.ReferenceCatalog({},a.indexedEntries("renamed.md",md));
 const chosen=a.selectRecords(m.origin,cat,md,m.bindings);
 assert.equal(chosen.rows.length,7);assert.equal(chosen.rows[6].selected,false);
 const second=(await a.generate(chosen,meta,next,cat,store)).article;
 assert.equal(first.nodes[0].nodeId,second.nodes[0].nodeId);
 assert.equal(first.steps[0].stepId,second.steps[0].stepId);
 assert.notEqual(first.sources[0].sourceId,second.sources[0].sourceId);
});

test("live CodeMirror preview, consent gates, mock publication, link and restored update",async t=>{
 const {setup,byText,wait}=require("./reference-fixture.cjs");
 const {p,open,docs}=setup(t),cache=new Map();
 const memory={getItem:k=>cache.get(k),setItem:(k,v)=>cache.set(k,v)};
 p.sharing.library=new a.ShareLibrary(p.app,()=>memory);
 const tpt=fake(),api=a.github.api,page=a.github.page;
 t.after(()=>{a.github.api=api;a.github.page=page;});
 let verified=0,head,remote="",remotePath="";
 a.github.api=async(endpoint,body)=>{
   verified++;
   if(endpoint.includes("/contents/docs/articles/")){
     if(!body){
       if(!head)throw new a.ApiError(404);
       return {type:"file",path:remotePath,sha:head};
     }
     assert.equal(body.sha,head);
     remotePath=endpoint.split("/contents/")[1];
     remote=Buffer.from(body.content,"base64").toString();
     head=sha(remote);return {content:{path:remotePath,sha:head}};
   }
   return tpt.api(endpoint,body);
 };
 a.github.page=async()=>remote;
 p.store.loader=async()=>"line\n".repeat(3000);
 const v=open(path,source);
 const edit=source.indexOf("从 dcache 查找");
 v.dispatch({changes:{from:edit,insert:"实时文字 "}});
 const tree=p.tree(v);
 p.order(v,tree.byId.get("co-lookup").entry,{type:"shareTree"});
 const dialog=()=>document.querySelector(".co-share-dialog");
 const ui=()=>document.querySelector(".co-pages-dialog");
 await wait(60);
 assert(!docs.get(path).includes("实时文字"));
 assert.match(dialog().querySelector("iframe").srcdoc,/实时文字/);
 dialog().querySelectorAll(".co-share-list input")[1].click();
 assert.equal(dialog().querySelector("iframe"),null);
 byText(dialog(),"重新预览").click();await wait(50);
 assert.equal(verified,0);
 const expected=dialog().querySelector("iframe").srcdoc;
 assert.doesNotMatch(expected,/记录父目录和默认状态/);
 const publish=byText(dialog(),"发布到 GitHub Pages");
 assert(publish.disabled);dialog().querySelector(".co-share-report input").click();publish.click();
 const fields=ui().querySelectorAll("input");fields[0].value=config.repo;fields[2].value=config.base;
 ui().querySelector("select").value="/docs";
 byText(ui(),"校验配置").click();await wait();
 assert.equal(remote,"");
 assert(byText(ui(),"确认公开发布").disabled);
 assert(!byText(ui(),"复制分享链接"));
 ui().querySelector("input[type=checkbox]").click();byText(ui(),"确认公开发布").click();await wait(50);
 assert.equal(remote,expected);assert(byText(ui(),"复制分享链接"));
 assert.match(remotePath,/^docs\/articles\/[a-f0-9-]+\/index.html$/);
 const saved=Object.values(p.sharing.library.load().shares)[0];
 assert.equal(saved.bindings.filter(b=>b.selected).length,5);
 assert.equal(p.sharing.library.load().publications[saved.shareId].state,"已上线");
});

test("excluding the first selection also replaces the suggested public title",async t=>{
 const {setup,byText,wait}=require("./reference-fixture.cjs"),{p,open}=setup(t);
 const view=open(path,source.replace("[lookup_fast()](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L1656-L1702)","[PRIVATE_ROOT](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L1656-L1702)"));
 p.sharing.library=new a.ShareLibrary(p.app,()=>({getItem:()=>null}));
 p.store.loader=async()=>"line\n".repeat(3000);
 p.order(view,p.tree(view).byId.get("co-lookup").entry,{type:"shareTree"});
 await wait(60);
 const dialog=document.querySelector(".co-share-dialog");
 assert.match(dialog.querySelector("iframe").srcdoc,/PRIVATE_ROOT/);
 dialog.querySelector(".co-share-list input").click();
 byText(dialog,"重新预览").click();await wait(50);
 assert.doesNotMatch(dialog.querySelector("iframe").srcdoc,/PRIVATE_ROOT|从 dcache 查找并验证结果/);
});
