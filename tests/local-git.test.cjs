const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const {spawn,execFileSync}=require("node:child_process");
const {api}=require("./host.cjs");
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
