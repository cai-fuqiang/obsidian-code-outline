const test=require("node:test"),assert=require("node:assert/strict");
const {api,host,undo,window,warnings}=require("./host.cjs");
const {setup,wait,byText}=require("./reference-fixture.cjs");
const sha="a".repeat(40),base="https://github.com/demo/repo/blob/"+sha+"/";
const vm="crates/runtimes/virt/src/vm.rs",lib="crates/hypervisor/src/lib.rs",db="crates/hypervisor/src/dragonball/mod.rs";
const url=(file,lines)=>base+file+"#L"+lines;
const code=["use hypervisor::Hypervisor;","struct Vm { hypervisor: Arc<dyn Hypervisor> }","impl Vm {","  async fn save(&self) {","    self.hypervisor.save_vm().await","  }","}"];
const note=["- [vm::save()]("+url(vm,"4-L6")+") <!-- co-type function --> ^co-vm",
  "  - [save_vm()]("+url(vm,"5")+") <!-- co-type call --> ^co-site"].join("\n");
const src={
  [vm]:code.join("\n"),
  [db]:"impl Hypervisor for Dragonball {\n async fn save_vm(&self) {\n self.inner.save_vm().await\n }\n}",
  [lib]:"pub mod dragonball;\npub trait Hypervisor {\n async fn save_vm(&self);\n}",
  "inner.rs":"// fn save_vm(){}\nimpl Inner { async fn save_vm(&self) {} }",
};
const q=s=>{const e=document.querySelector(s);assert.ok(e,s);return e};
function mockGitHub(t,files=src,limited=false){
  const original=host.requestUrl,requests=[];
  t.after(()=>host.requestUrl=original);
  host.requestUrl=async({url})=>{
    requests.push(url);
    if(url.includes("/git/trees/"))return limited?{status:403}:{status:200,text:JSON.stringify({
      tree:Object.keys(files).map(path=>({path,type:"blob",size:files[path].length})),truncated:false})};
    const file=url.split(sha+"/")[1];
    return file in files?{status:200,text:files[file]}:{status:404};
  };
  return requests;
}

test("Rust repository picker distinguishes the trait, implements and other methods, reuses an exact note only after confirmation",async t=>{
  const {p,open}=setup(t),requests=mockGitHub(t);
  const def="- [save_vm()]("+url(db,"2-L4")+") <!-- co-type function --> ^co-db";
  open("Dragonball.md",def);
  const v=open("Factory.md",note);
  p.linkDefinition(v,api.parseEntries(note)[1]);await wait();
  assert.equal(requests.length,0);
  assert.equal(q(".co-repo-name").value,"save_vm");
  await q(".co-repo-search").onclick();
  assert.deepEqual([...document.querySelectorAll(".co-repo-results strong")].map(e=>e.textContent),["Hypervisor 的实现","其他同名定义","声明"]);
  assert.match(q(".co-repo-hit summary").textContent,/Dragonball.*L2–4/);
  assert.match(q(".co-repo-hit pre").textContent,/self.inner/);
  assert(requests.every(url=>url.includes(sha)&&!url.includes("save_vm")));
  q(".co-repo-reuse").click();
  assert.equal(q(".co-definition-input").value,"[[Dragonball#^co-db]]");
  assert.equal(v.state.doc.toString(),note);
  q(".co-definition-modal .mod-cta").click();await wait();
  assert.equal(api.parseEntries(v.state.doc.toString())[1].target,"Dragonball#^co-db");
  assert(undo(v));assert.equal(v.state.doc.toString(),note);
});

test("rate-limited GitHub tree can still resolve Rust workspace modules at the pinned revision",async t=>{
  mockGitHub(t,src,true);
  const plan=await api.definitionPlan(new api.SourceStore(),api.parseEntries(note)[1].ref,"save_vm",[]);
  await plan.more(()=>true,()=>{});
  assert.match(plan.warning,/403/);
  assert(plan.results.some(d=>d.owner==="impl Hypervisor for Dragonball"));
  assert(plan.results.some(d=>d.declaration&&d.ref.path===lib));
});

test("C declarations and definitions are distinct from calls, comments and function pointers; choose a definition to create a linked node",async t=>{
  const {p,open,docs}=setup(t);
  mockGitHub(t,{"caller.c":"int run(void) { return target(1); }","api.h":"int target(int);",
    "target.c":"// int target() {}\nstruct ops { int (*target)(void); };\nvoid *target(int n) {\n return 0;\n}"});
  const text="- [target()]("+url("caller.c",1)+") <!-- co-type call --> ^co-c";
  const v=open("C.md",text);
  p.linkDefinition(v,api.parseEntries(text)[0]);await wait();
  await q(".co-repo-search").onclick();
  assert.equal(document.querySelectorAll(".co-repo-hit").length,2);
  q(".co-repo-pick").click();
  assert.equal(q(".co-definition-input").value,url("target.c","3-L5"));
  q(".co-definition-modal .mod-cta").click();await wait();
  assert.equal(v.state.doc.toString(),text);
  q(".co-node-editor .mod-cta").click();await wait();
  const [call]=api.parseEntries(v.state.doc.toString()),[def]=api.parseEntries(docs.get("Code/repo/target.c.md"));
  assert.equal(def.ref.url,url("target.c","3-L5"));
  assert.equal(call.target,"Code/repo/target.c#^"+def.id);
});

test("selecting or pasting the enclosing function needs target-specific consent; genuine recursion remains possible",async t=>{
  const {p,open}=setup(t),v=open("Vm.md",note);
  p.linkDefinition(v,api.parseEntries(note)[1]);await wait();
  const select=q(".co-existing-definition"),form=q(".co-definition-modal");
  select.value="co-vm";select.onchange();
  const warning=q(".co-recursion"),check=q(".co-recursion input");
  assert(!warning.hidden);assert.match(warning.textContent,/vm::save.*save_vm/);
  byText(form,"继续").click();await wait();
  assert.equal(v.state.doc.toString(),note);
  check.click();select.value="";select.onchange();
  const input=q(".co-definition-input");
  input.value="[[Vm#^co-vm]]";input.dispatchEvent(new window.Event("input"));
  assert(!check.checked);
  byText(form,"继续").click();await wait();assert.equal(v.state.doc.toString(),note);
  assert.match(warnings.at(-1),/包含调用点/);
  check.click();byText(form,"继续").click();await wait();
  assert.equal(api.parseEntries(v.state.doc.toString())[1].target,"Vm#^co-vm");
});

test("a new enclosing definition and a recursive deep match cannot silently link the caller",async t=>{
  const {p,open}=setup(t);mockGitHub(t);
  const text=note.replace("save_vm()","save()");
  const v=open("Vm.md",text),call=api.parseEntries(text)[1];
  await p.deep(v,call);await wait();q(".co-index-result").click();await wait();
  assert(!q(".co-recursion").hidden);assert.equal(v.state.doc.toString(),text);
  q(".co-definition-input").value=url(vm,"4-L6");
  q(".co-definition-modal .mod-cta").click();await wait();
  assert.equal(v.state.doc.toString(),text);
  assert(!q(".co-definition-modal .co-recursion").hidden);
});

test("unbound private repositories never contact GitHub",async t=>{
  const requests=mockGitHub(t);
  const ref=api.parseRef(url(vm,5).replace("https://github.com/","co-git://"));
  await assert.rejects(api.definitionPlan(new api.SourceStore(),ref,"save_vm",[]),/绑定/);
  assert.equal(requests.length,0);
});

test("a limited GitHub tree still checks C includes and respects the path filter",async t=>{
  mockGitHub(t,{"src/run.c":'#include "worker.h"\nvoid run(void) { work(); }',
    "src/worker.h":"void work(void);","src/worker.c":"void work(void) {}"},true);
  const call=api.parseRef(url("src/run.c",2));
  const plan=await api.definitionPlan(new api.SourceStore(),call,"work",[],"src/worker.c");
  await plan.more(()=>true,()=>{});
  assert.deepEqual(plan.results.map(hit=>hit.ref.path),["src/worker.c"]);
});

test("GitHub scans in bounded batches and never proposes the enclosing function",async t=>{
  const files={"run.c":"void run(void) { run(); }"};
  for(let i=0;i<26;i++)files["part"+i+".c"]="void run(void) {}";
  const requests=mockGitHub(t,files);
  const plan=await api.definitionPlan(new api.SourceStore(),api.parseRef(url("run.c",1)),"run",[]);
  await plan.more(()=>true,()=>{});
  assert.equal(plan.done,24);assert.equal(plan.results.length,24);
  const count=requests.length;
  await plan.more(()=>false,()=>{});assert.equal(requests.length,count);
  await plan.more(()=>true,()=>{});
  assert.equal(plan.results.length,26);assert(!plan.results.some(r=>r.ref.path==="run.c"));
});
