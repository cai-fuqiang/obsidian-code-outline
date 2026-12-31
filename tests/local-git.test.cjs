const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const {spawn,execFileSync}=require("node:child_process");
const {api,host,archiveEditor,tick,window}=require("./host.cjs");
function fixture(t){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"outline git "));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const git=(...args)=>execFileSync("git",["-C",root,"-c","user.name=Demo","-c","user.email=demo@example.org","-c","commit.gpgsign=false","-c","core.hooksPath=/dev/null",...args],{encoding:"utf8"}).trim();
  const write=(name,text)=>fs.writeFileSync(path.join(root,name),text);
  git("init","-q");git("remote","add","origin","git@github.com:demo/repo.git");
  fs.mkdirSync(path.join(root,"src"));write("file.c","another\n");
  const commit=text=>{write("src/file.c",text);git("add","src","file.c");git("commit","-qm","test");return git("rev-parse","HEAD");};
  const old=commit("one\nold\n"),sha=commit("one\nnew\nthree\n");
  const ref=(hash=sha,line="2",repo="https://github.com/demo/repo")=>api.parseRef(repo+"/blob/"+hash+"/src/file.c#L"+line);
  const map={root,fallback:false},local=new api.LocalGit({vault:{getName:()=>root}});
  local.config=()=>({session:"test",repos:{"demo/repo":map,"local:team/core":map}});
  return {root,git,write,old,sha,ref,local,map};
}
function archiveDialog(t){
  const previous=Object.getOwnPropertyDescriptor(window,"localStorage"),data=new Map();
  Object.defineProperty(window,"localStorage",{configurable:true,value:{
    getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value)
  }});
  t.after(()=>Object.defineProperty(window,"localStorage",previous));
  const {p,docs}=require("./reference-fixture.cjs").setup(t);
  const requests=t.mock.method(host,"requestUrl",async()=>({status:403}));
  const q=s=>document.querySelector(".co-node-editor "+s);
  return {p,docs,q,requests};
}
test("archive binds the current Git repo inline, recovers a failed preview and preserves the draft",async t=>{
  const {root,ref}=fixture(t),{p,docs,q,requests}=archiveDialog(t);
  const before=[...docs],file=ref();
  p.archiveOnly(undefined,{ref:file,note:"保留简注",title:"手写标题"});
  await tick();
  assert.match(q(".co-binding-path").textContent,/未绑定.*demo\/repo/);
  assert.match(q(".co-form-preview").textContent,/403/);
  const calls=requests.mock.callCount();
  q(".co-binding-edit").click();
  q(".co-binding-dir").value="relative";
  await q(".co-binding-save").onclick();
  assert.match(q(".co-binding-error").textContent,/绝对路径/);
  assert.equal(p.store.local.mapping(file.repo),undefined);
  q(".co-binding-dir").value=root;
  await q(".co-binding-save").onclick();
  for(let i=0;i<500&&(!q(".co-source-origin")||q(".co-archive-info").textContent.includes("正在定位"));i++)await tick();
  const real=fs.realpathSync(root);
  assert.deepEqual(new api.LocalGit(p.app).mapping(file.repo),{root:real,fallback:false});
  assert.equal(q(".co-binding-path").textContent,real);
  assert.ok(q(".co-binding-editor").hidden);
  assert.equal(q(".co-source-origin").textContent,"本地 Git");
  assert.match(q(".co-preview-code").textContent,/new/);
  assert.match(q(".co-archive-info").textContent,/Code\/repo\/src\/file\.c\.md/);
  assert.doesNotMatch(q(".co-archive-info").textContent,/无源码缓存/);
  assert.equal(q(".co-editor-source input").value,file.url);
  assert.equal(q(".co-editor-fields input").value,"手写标题");
  assert.equal(q('input[placeholder*="重点"]').value,"保留简注");
  assert.equal(requests.mock.callCount(),calls);
  q(".co-binding-edit").click();
  assert.equal(q(".co-binding-dir").value,real);
  q(".co-binding-fallback input").checked=true;
  await q(".co-binding-save").onclick();
  assert.equal(p.store.local.mapping(file.repo).fallback,true);
  assert.deepEqual([...docs],before);
});
test("changing links during verification drops the old binding and internal links stay local",async t=>{
  const {root,ref,git,sha}=fixture(t),{p,q,requests}=archiveDialog(t);
  git("config","--local","codeoutline.id","team/core");
  p.archiveOnly(undefined,{ref:ref()});await tick();
  q(".co-binding-edit").click();
  q(".co-binding-dir").value=root;
  const validating=q(".co-binding-save").onclick();
  const url=q(".co-editor-source input");
  url.value=ref(sha,"2","co-git://team/core").url;
  url.dispatchEvent(new window.Event("input"));
  await validating;
  assert.equal(p.store.local.mapping("demo/repo"),undefined);
  assert.match(q(".co-binding-path").textContent,/local:team\/core/);
  const calls=requests.mock.callCount();
  q(".co-binding-edit").click();
  assert.ok(q(".co-binding-fallback").hidden);
  q(".co-binding-dir").value=root;
  await q(".co-binding-save").onclick();
  for(let i=0;i<500&&!q(".co-source-origin");i++)await tick();
  assert.equal(q(".co-source-origin").textContent,"本地 Git");
  assert.equal(p.store.local.mapping("local:team/core").fallback,false);
  assert.equal(requests.mock.callCount(),calls);
});
test("pinned Git reads ignore cache, HEAD, dirty files and Git replacements, fallback is explicit",async t=>{
  const {root,git,write,old,sha,ref,local,map}=fixture(t);
  let requests=0;
  const store=new api.SourceStore(async()=>{requests++;return "remote\ncache\n";});
  await store.get(ref());await store.get(ref());assert.equal(requests,1);
  git("config","remote.origin.promisor","true");git("config","remote.origin.partialclonefilter","blob:none");
  store.local=local;git("replace",old,sha);
  assert.equal((await store.get(ref(old)))[1],"old");
  assert.equal((await store.get(ref()))[1],"new");
  await store.clear();git("switch","--detach","-q",old);write("src/file.c","dirty");
  assert.equal((await store.get(ref()))[1],"new");
  assert.equal((await local.location(ref())).current,false);
  await assert.rejects(store.get(ref(sha,"4")),/行号/);
  await assert.rejects(store.get(ref("0".repeat(40))),/缺少提交/);
  await assert.rejects(store.get(api.parseRef(ref().url.replace("file.c","lost.c"))),/缺少文件/);
  await assert.rejects(api.verifyRepo("other/repo",root),/不匹配/);
  assert.equal(requests,1);
  map.fallback=true;await store.get(ref("0".repeat(40)));assert.equal(requests,2);
  const internal=ref(sha,"2","co-git://team/core");
  await assert.rejects(store.get(internal),/codeoutline.id/);
  git("config","--local","codeoutline.id","team/core");
  assert.equal((await store.get(internal))[1],"new");
  const text="- [node]("+internal.url+") ^co-x\n  - [L2]("+internal.url+") 💬 验证";
  assert.equal(api.parseEntries(text)[0].lineNotes.get(2),"验证");
  store.local=undefined;await assert.rejects(store.get(internal),/未绑定/);
  assert.equal(requests,2);
});
test("preview, class search, function lookup and editor use a verified second remote without contacting GitHub",async t=>{
  const {git,write,ref,local,map}=fixture(t);
  git("remote","add","upstream","https://github.com/Org/Repo.git");
  write("src/vm.rs","pub struct Vm;");
  write("src/start.rs","use crate::vm::Vm;\nimpl Vm {\n fn start(&self) {}\n}");
  git("add","src");git("commit","-qm","shared");
  const base=api.sourceFile(ref(git("rev-parse","HEAD"),"1","https://github.com/org/repo"),"src/vm.rs");
  write("src/vm.rs","pub struct Dirty;");write("src/start.rs","");
  map.fallback=true;
  const requests=t.mock.method(host,"requestUrl",async()=>({status:403}));
  const p=new api.Plugin();p.onload();p.store.local=local;
  const view=archiveEditor(p,"",base.url);
  t.after(()=>{view.destroy();p.onunload();document.querySelectorAll(".modal").forEach(el=>el.remove());});
  p.add(view,undefined,base.url);
  const type=document.querySelector(".co-type");
  type.value="class";type.dispatchEvent(new window.Event("change",{bubbles:true}));
  for(let i=0;i<500&&!document.querySelector(".co-class-related button");i++)await tick();
  assert.equal(document.querySelector(".co-source-origin")?.textContent,"本地 Git");
  assert.equal(document.querySelector(".co-binding-path").textContent,map.root);
  assert.match(document.querySelector(".co-preview-code").textContent,/struct Vm/);
  await document.querySelector(".co-class-related button").onclick();
  assert.match(document.querySelector(".co-class-results").textContent,/impl Vm.*start.rs.*start\(\)/);
  assert.ok(document.querySelector(".co-class-results button").title.endsWith(api.sourceFile(base,"src/start.rs").url.replace("#L1","#L2-L4")));
  const plan=await api.definitionPlan(p.store,base,"start",[]);
  await plan.more(()=>true,()=>{});
  assert.equal(plan.source,"本地 Git");
  assert.deepEqual(plan.results.map(h=>h.ref.repo),["org/repo"]);
  assert.equal((await local.location(base)).current,false);
  assert.equal((await api.definitionPlan(p.store,base,"absent",[])).total,0);
  assert.equal(requests.mock.callCount(),0);
  assert.equal(await local.resolve("unrelated/repo"),undefined);
  assert.equal(await local.resolve("local:org/repo"),undefined);
});
test("failed git grep still scans the pinned local tree before any permitted GitHub fallback",async t=>{
  const {git,write,ref,local,map}=fixture(t);
  write("src/target.c","int target(void) { return 1; }");
  git("add","src");git("commit","-qm","local tree");
  const call=ref(git("rev-parse","HEAD"),"1");
  write("src/target.c","int dirty(void) {}");
  const child=require("node:child_process"),exec=child.execFile;
  let scanned=false;
  t.mock.method(child,"execFile",(cmd,args,options,cb)=>{
    if(args[2]==="grep")return cb(Error("timeout"));
    if(args[2]==="ls-tree")scanned=true;
    return exec(cmd,args,options,cb);
  });
  const requests=t.mock.method(host,"requestUrl",async()=>({status:403}));
  map.fallback=true;
  const store=new api.SourceStore();store.local=local;
  const plan=await api.definitionPlan(store,call,"target",[]);
  await plan.more(()=>true,()=>{});
  assert.ok(scanned);
  assert.equal(plan.source,"本地 Git");
  assert.deepEqual(plan.results.map(h=>h.ref.path),["src/target.c"]);
  assert.equal(requests.mock.callCount(),0);
});
test("closing during local discovery cancels both GitHub file and directory requests",async t=>{
  const {local,ref}=fixture(t),store=new api.SourceStore();
  const file=api.sourceFile(ref(),"src/vm.rs");
  const requests=t.mock.method(host,"requestUrl",async()=>({status:403}));
  let finish;
  const pending=new Promise(resolve=>{finish=resolve;});
  local.resolve=()=>pending;
  store.local=local;
  const read=store.get(file),search=api.rustClassPlan(store,file,"crate::vm::Vm");
  store.close();finish(undefined);
  await assert.rejects(read,/取消/);
  await assert.rejects(search,/取消/);
  assert.equal(requests.mock.callCount(),0);
});
test("navigation caches follow binding changes and never expose an old download as local evidence",async t=>{
  const {local,map,ref}=fixture(t);
  const store=new api.SourceStore(async()=>"remote\ncache\n"),file=ref();
  await store.get(file);
  const check=async expected=>{
    assert.equal((await store.cachedKeys())(file),expected!==undefined);
    assert.equal((await store.cached(file))?.[1],expected);
  };
  await check("cache");
  store.local=local;
  await check(undefined);
  await store.get(file);
  await check("new");
  map.root+="-another";
  await check(undefined);
  store.local=undefined;
  await check("cache");
});
test("both searches and file reads respect local-only failures, explicit fallback and internal isolation",async t=>{
  const {local,map,ref}=fixture(t);
  const store=new api.SourceStore();store.local=local;
  const file=api.sourceFile(ref("0".repeat(40)),"src/vm.rs");
  const requests=t.mock.method(host,"requestUrl",async({url})=>url.includes("/git/trees/")?
    {status:403}:{status:200,text:"struct Vm;"});
  const search=r=>api.rustClassPlan(store,r,"crate::vm::Vm");
  for(const r of [file,api.parseRef(file.url.replace("https://github.com/","co-git://"))]){
    await assert.rejects(store.get(r),/缺少提交|未绑定/);
    await assert.rejects(api.definitionPlan(store,r,"start",[]),/缺少提交|未绑定/);
    await assert.rejects(search(r),/缺少提交|未绑定/);
  }
  assert.equal(requests.mock.callCount(),0);
  map.fallback=true;
  const plan=await api.definitionPlan(store,file,"start",[]);
  assert.equal(plan.source,"GitHub");
  assert.match(plan.warning,/缺少提交.*回退.*403/);
  await assert.rejects(search(file),/缺少提交.*回退.*403/);
  assert.equal(requests.mock.callCount(),3);
});
test("repository definition search reads C and Rust from the selected commit, never dirty files or the network",async t=>{
  const {git,write,ref,local}=fixture(t);
  write("src/target.c","static int target(void) { return 1; }");
  write("src/header.h","int target(void);");
  write("src/vm.rs","fn caller() { save_vm(); }");
  write("src/mod.rs","impl Hypervisor for VM { fn save_vm(&self) {} }");
  git("add","src");git("commit","-qm","definitions");
  const sha=git("rev-parse","HEAD");
  write("src/target.c","int other(void) {}");write("src/mod.rs","");
  let requests=0;
  const store=new api.SourceStore(async()=>{requests++;return "";});store.local=local;
  const search=async(call,name)=>{
    const plan=await api.definitionPlan(store,call,name,[]);
    assert.equal(plan.source,"本地 Git");
    await plan.more(()=>true,()=>{});
    return plan.results.map(d=>d.ref.path).sort();
  };
  assert.deepEqual(await search(ref(sha,"1"),"target"),["src/header.h","src/target.c"]);
  assert.deepEqual(await search(api.sourceFile(ref(sha),"src/vm.rs"),"save_vm"),["src/mod.rs"]);
  assert.deepEqual(await search(ref(sha,"1"),"absent"),[]);
  assert.equal(requests,0);
});
for(const editor of ["vim","nvim"])test(editor+" named session opens exact range, protects dirty buffer and shows old snapshot",async t=>{
  try{execFileSync(editor,["--version"]);}catch{t.skip("editor not installed");return;}
  const {root,git,write,old,sha,ref,local}=fixture(t);
  const bridge=new api.EditorBridge({vault:{}},{},{},()=>{});
  bridge.folder=root;
  write("index.json",JSON.stringify(api.editorSnapshot({nodes:[],failed:[]})));
  write("run.vim",`
set encoding=utf-8
let g:code_outline_dir=getcwd()
let g:code_outline_session='test'
execute 'source '.fnameescape('${path.resolve("editors/code-outline.vim")}')
let original=bufnr()
call cursor(2,1)
2CodeOutlineQuickNote 重试
call assert_equal(2,line('.'))
let draft=glob("note-*.json")
let link=json_decode(readfile(draft)[0]).url
for [suffix,state] in [['','已排队'],['.working','已排队'],['.review','待确认'],['.done','已归档']]
  if suffix!=#'' | call rename(draft,draft.suffix) | endif
  call assert_match(state,join(CodeOutlineDeliveries(getcwd(),link,2,2)))
  if suffix!=#'' | call rename(draft.suffix,draft) | endif
endfor
call writefile(['ready'],'ready')
for i in range(250)
  sleep 50m
  if !exists('step') && exists('w:co_match')
    call assert_equal(2,line('.'))
    call assert_equal(3,line("'>"))
    call assert_equal(original,bufnr())
    call setline(2,'draft')
    let step=1
  elseif get(g:,'step',0)==1 && exists('b:code_outline_snapshot')
    call assert_equal('new',getline(2))
    call assert_true(&readonly && !&modifiable)
    let step=2
  elseif get(g:,'step',0)==2 && getline(2)==#'old'
    call assert_equal(['draft'],getbufline(original,2))
    call assert_true(&readonly && !&modifiable)
    call writefile(v:errors,'assertions')
    qa!
  endif
endfor
cquit
`);
  const proc=spawn(editor,[editor==="vim"?"-es":"--headless","-Nu","NONE","-i","NONE","-n","src/file.c","-S","run.vim"],{cwd:root});
  t.after(()=>proc.kill());
  const done=new Promise(resolve=>proc.on("exit",resolve));
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  for(let i=0;i<100&&!fs.existsSync(path.join(root,"ready"));i++)await wait(30);
  assert.match(await bridge.jump(local,ref(sha,"2-L3")),/当前源码/);
  assert.match(await bridge.jump(local,ref()),/只读快照/);
  assert.match(await bridge.jump(local,ref(old)),/只读快照/);
  assert.equal(await done,0);
  assert.equal(fs.readFileSync(path.join(root,"assertions"),"utf8"),"");
  assert.equal(git("rev-parse","HEAD"),sha);assert.equal(git("diff"),"");
  const name=fs.readdirSync(root).find(n=>/^note-.*json$/.test(n));
  const raw=fs.readFileSync(path.join(root,name),"utf8");
  fs.renameSync(path.join(root,name),path.join(root,name+".working"));
  let writes=0;
  bridge.index={refresh:async()=>({nodes:[],failed:[]})};
  bridge.service={prepare:async r=>({analysis:api.inspectArchive("",r,["int read() {","line();","}"]),other:[]}),save:async()=>{writes++;}};
  await bridge.tick();write(name,raw);await bridge.tick();
  assert.equal(writes,1);assert.equal(fs.readFileSync(path.join(root,name+".done"),"utf8"),raw);
});

test("Rust class search follows local imports at the selected commit and excludes dirty files and other modules",async t=>{
  const {git,write,ref,local}=fixture(t);
  write("src/vm.rs","pub struct Vm;");
  write("src/save.rs","use crate::vm::Vm as VM;\nimpl Persist for VM {\n #[instrument] fn save(&self) {}\n}");
  write("src/other.rs","struct Vm; impl Vm {fn stop() {}}");
  git("add","src");git("commit","-qm","impl");
  const sha=git("rev-parse","HEAD");
  write("src/save.rs","impl Wrong { fn unexpected() {} }");
  let requests=0;
  const store=new api.SourceStore(async()=>{requests++;return "";});store.local=local;
  const file=api.sourceFile(ref(sha),"src/vm.rs");
  const plan=await api.rustClassPlan(store,file,"crate::vm::Vm");
  await plan.more(()=>true,()=>{});
  assert.equal(plan.failed,0);
  assert.deepEqual(plan.results.map(r=>[r.ref.path,r.ref.sha,r.ref.start,r.ref.end,r.methods]),
    [["src/save.rs",sha,2,4,["save()"]]]);
  assert.equal(requests,0);
  const [hit]=api.sourceDefinitions(plan.results[0].ref,["use crate::vm::Vm as VM;","impl Persist for VM {"," #[instrument] fn save(&self) {}","}"]);
  assert.equal(hit.owner,"impl Persist for VM");
  assert.equal(hit.qualified,"<crate::vm::Vm as Persist>::save()");
});

test("Rust analysis pins a verified monorepo commit, publishes only mapped crates, and clears stale snapshots",async t=>{
  const {root,git,write}=fixture(t),{p,docs}=archiveDialog(t);
  const before=[...docs],real=fs.realpathSync(root);
  for(const crate of ["vm-memory","kvm-ioctls"]){
    fs.mkdirSync(path.join(root,crate));
    write(crate+"/Cargo.toml",'[package]\nname = "'+crate+'"\nversion = "1.0.0"\n');
  }
  git("add","-A");git("commit","-qm","two crates");
  const sha=git("rev-parse","HEAD");
  git("remote","add","upstream","git@github.com:example/mono.git");
  const repo="example/mono",local=p.store.local,dir=fs.mkdtempSync(path.join(os.tmpdir(),"co-snapshot-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  p.bridge.folder=dir;
  const file=path.join(dir,"rust-upstream.json");
  await local.bind(repo,real,false);
  assert.ok(!fs.existsSync(file));
  const text="rust-vmm/kvm-ioctls kvm-ioctls kvm-ioctls\nrust-vmm/vm-memory vm-memory vm-memory";
  for(const [version,rules] of [["missing",text],["HEAD",text.replace("kvm-ioctls\n","../kvm-ioctls\n")],
    ["HEAD",text.replace("kvm-ioctls\n","vm-memory\n")],["HEAD",text+"\n"+text],["HEAD",""]]){
    await assert.rejects(api.resolveAnalysis(repo,real,version,rules));
  }
  const settings=new api.GitSettings(p.app,local);settings.open();
  const panel=document.querySelector(".co-rust-settings"),rev=panel.querySelector("input");
  rev.value="HEAD";panel.querySelector("textarea").value=text;
  const buttons=panel.querySelectorAll("button");
  buttons[0].click();
  for(let i=0;i<300&&rev.value!==sha;i++)await tick();
  assert.equal(rev.value,sha,panel.textContent);
  buttons[1].click();await tick();
  const first=JSON.parse(fs.readFileSync(file,"utf8"));
  assert.equal(first.rules.length,2);
  assert.deepEqual(first.rules[0],{source:"rust-vmm/kvm-ioctls",crate:"kvm-ioctls",repo,sha,root:real,dir:"kvm-ioctls"});
  assert.equal(fs.statSync(file).mode&0o777,0o600);
  git("commit","--allow-empty","-qm","move HEAD");
  await local.bind(repo,real,true);
  assert.equal(local.mapping(repo).analysis.sha,sha);
  const config=local.config();
  config.repos["demo/repo"]=config.repos[repo];
  assert.throws(()=>local.save(config),/重复/);
  const clear=document.querySelector(".co-rust-settings").querySelectorAll("button")[2];
  clear.click();await tick();assert.ok(!fs.existsSync(file));
  assert.equal(local.mapping(repo).analysis,undefined);
  const restored=local.config();restored.repos[repo].analysis=await api.resolveAnalysis(repo,real,sha.slice(0,10),text);
  local.save(restored);assert.ok(fs.existsSync(file));
  await p.bridge.disable();assert.ok(!fs.existsSync(file));settings.close();
  assert.deepEqual([...docs],before);
});

test("editor record identifies a reference version only while its permalink is selected",async t=>{
  let protocol;
  api.Plugin.prototype.registerObsidianProtocolHandler=(_id,fn)=>{protocol=fn;};
  t.after(()=>{delete api.Plugin.prototype.registerObsidianProtocolHandler;});
  const {q,docs}=archiveDialog(t),before=[...docs];
  const url="https://github.com/example/mono/blob/"+"a".repeat(40)+"/kvm/src/lib.rs#L2-L5";
  protocol({mode:"record",url,dependency:"kvm-ioctls@0.12.1",upstream:"1"});
  await tick();
  const hint=q(".co-editor-source .co-parent-help");
  assert.match(hint.textContent,/上游参考.*kvm-ioctls@0.12.1.*example\/mono/);
  const input=q(".co-editor-source input");
  input.value=url.replace("L2","L3");input.dispatchEvent(new window.Event("input"));
  for(let i=0;i<100&&!hint.hidden;i++)await tick();
  assert.ok(hint.hidden);assert.deepEqual([...docs],before);
});
