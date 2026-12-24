const test = require("node:test"), assert = require("node:assert/strict");
const {api,host,mount,tick,window} = require("./host.cjs");
const base = "https://github.com/torvalds/linux/blob/"+"a".repeat(40)+"/fs/namei.c#L";
const node = (id,start,end,depth=0) => "  ".repeat(depth)+"- ["+id+"]("+base+start+"-L"+end+") private-note ^co-"+id;
const doc = [node("walk",1,20),node("branch",3,10,1),node("leaf",4,7,2),node("other",11,13,1)].join("\n");
const row = id => '[data-co-id="co-'+id+'"] ';
const chip = id => '.co-embedded[data-node="co-'+id+'"] .co-embedded-title';
const toggle = ".co-source-toggle";
const q = selector => {const el=document.querySelector(selector); assert(el,selector); return el};
const click = selector => q(selector).click();
const open = id => q(row(id)+toggle).getAttribute("aria-expanded")==="true";
const panels = () => document.querySelectorAll(".co-preview").length;

function setup(t) {
  const previous=Object.getOwnPropertyDescriptor(window,"localStorage");
  const storage=new Map();
  Object.defineProperty(window,"localStorage",{configurable:true,value:{
    getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)
  }});
  let view,plugin,calls=0;
  host.requestUrl=async()=>{calls++;return {status:200,text:"private-code\n".repeat(20)}};
  function close() {view?.destroy(); plugin?.onunload()}
  t.after(()=>{close();Object.defineProperty(window,"localStorage",previous)});
  async function load(text=doc,path="A.md",vault="test") {
    close();
    plugin=new api.Plugin();
    plugin.app.vault={getName:()=>vault,on:()=>({}),getMarkdownFiles:()=>[]};
    plugin.onload();
    view=mount(text,plugin.extension,path);
    await tick();
    return view;
  }
  return {storage,load,calls:()=>calls};
}

test("tree collapse masks own and descendant panels and restores independent choices after reload",async t=>{
  const {storage,load,calls}=setup(t);
  const v=await load();
  for(const id of ["walk","branch","leaf","other"])click(row(id)+toggle);
  await tick();
  click(row("other")+toggle);
  click(row("branch")+".co-arrow");
  assert.equal(panels(),1);
  click(row("walk")+".co-arrow");
  assert.equal(panels(),0);
  assert(!open("walk"));
  assert.equal(v.state.doc.toString(),doc);
  assert.doesNotMatch([...storage.values()].join(""),/private-note|private-code/);
  const before=calls();
  await load();
  assert.equal(calls(),before);
  assert.equal(panels(),0);
  assert.equal(document.querySelectorAll(".co-entry").length,1);
  click(row("walk")+".co-arrow");await tick();
  assert(open("walk"));assert(!open("branch"));assert(!open("other"));
  assert(!document.querySelector(row("leaf")));
  click(row("branch")+toggle);await tick();
  assert(open("branch"));assert(open("leaf"));
  click(row("branch")+toggle);
  assert(!open("branch"));assert(open("leaf"));assert(open("walk"));
  await load();
  assert(!open("branch"));assert(open("leaf"));assert(open("walk"));assert(!open("other"));
});

test("embedded ranges, nested folds and batch hide/restore survive closing the editor",async t=>{
  const {load}=setup(t);await load();
  click(row("walk")+".co-title");await tick();
  click(chip("leaf"));click(chip("branch"));
  click('[title="收起源码"]');
  await load();assert.equal(panels(),0);
  click('[title="恢复源码"]');await tick();
  assert.equal(q(chip("branch")).getAttribute("aria-expanded"),"false");
  click(chip("branch"));
  assert(q('.co-preview-row[data-line="6"]').hidden);
  assert(!q('.co-preview-row[data-line="9"]').hidden);
  await load();
  assert(q('.co-preview-row[data-line="6"]').hidden);
  assert(!q('.co-preview-row[data-line="9"]').hidden);
  click(chip("leaf"));
  await load();
  assert(!q('.co-preview-row[data-line="6"]').hidden);
});

test("vault, file, ID, permalink isolation, deferred document load and unavailable storage",async t=>{
  const {storage,load}=setup(t);await load();
  click(row("leaf")+toggle);
  await load(doc,"B.md");assert.equal(panels(),0);
  await load(doc,"A.md","different");assert.equal(panels(),0);
  await load(doc.replace("#L4-L7","#L4-L8"));assert.equal(panels(),0);
  await load(doc.replace("co-leaf","co-moved"));assert.equal(panels(),0);
  const v=await load("");
  v.dispatch({changes:{from:0,insert:doc}});await tick();
  assert(open("leaf"));
  for (const key of storage.keys())storage.set(key,"{invalid");
  await load();assert.equal(panels(),0);
  window.localStorage.setItem=()=>{throw new Error("quota")};
  click(row("walk")+toggle);await tick();
  assert(open("walk"));
  click(row("walk")+".co-arrow");assert.equal(panels(),0);
});

test("a collapsed branch is also masked in its parent's preview, even after a search",async t=>{
  const {load}=setup(t);await load();
  click(row("walk")+toggle);await tick();
  click(row("branch")+".co-arrow");await tick();
  const line=()=>q('.co-preview-row[data-line="6"]');
  assert(line().hidden);
  click('[title="函数内搜索"]');
  const input=q(".co-find");
  input.value=":6";input.dispatchEvent(new window.Event("input",{bubbles:true}));
  assert(!line().hidden);
  click('[title="关闭搜索"]');
  assert(line().hidden);
  await load();
  assert(line().hidden);
  click(chip("branch"));await tick();
  assert(!line().hidden);
  assert(q(row("leaf")+toggle));
  click(row("walk")+".co-arrow");
  click('[title="收起源码"]');
  click('[title="恢复源码"]');await tick();
  assert(open("walk"));
});

test("reader mirrors the tree and inline controls, including leaf ranges and saved root visibility",async t=>{
  const {load,calls}=setup(t);await load();
  const enter=async()=>{click(row("walk")+".co-read");await tick()};
  const exit=()=>click('[title="退出阅读"]');
  const item=id=>'.co-reader-item[data-node="co-'+id+'"] ';
  const hidden=n=>q('.co-reader .co-preview-row[data-line="'+n+'"]').hidden;
  await enter();
  click(item("leaf")+toggle);
  assert(hidden(6));assert(!hidden(9));
  click(item("branch")+'[title="收起分支"]');
  assert(hidden(9));
  click(item("branch")+'[title="展开分支"]');
  assert(hidden(6));assert(!hidden(9));
  click(item("walk")+'[title="收起分支"]');
  assert.equal(panels(),0);
  exit();
  const before=calls();
  await load();await enter();
  assert.equal(calls(),before);
  assert.equal(panels(),0);
  click(".co-reader-reopen");await tick();
  assert(hidden(6));assert(!hidden(9));
  click(chip("leaf"));
  assert.equal(q(item("leaf")+toggle).getAttribute("aria-expanded"),"true");
  assert(!hidden(6));
  click(item("walk")+toggle);
  assert.equal(panels(),0);assert(q(item("leaf")+".co-reader-name"));
  exit();await enter();assert.equal(panels(),0);
  click(item("walk")+toggle);await tick();
  assert(!hidden(6));
  exit();
});

test("reader does not reuse a folded range after its permalink changes",async t=>{
  const {load}=setup(t);await load();
  click(row("walk")+".co-read");await tick();
  click(chip("leaf"));
  assert(q('.co-preview-row[data-line="6"]').hidden);
  click('[title="退出阅读"]');
  await load(doc.replace("#L4-L7","#L4-L8"));
  click(row("walk")+".co-read");await tick();
  assert(!q('.co-preview-row[data-line="6"]').hidden);
  click('[title="退出阅读"]');
});

test("a late request cannot resurrect a collapsed node or change its stored state",async t=>{
  const {load}=setup(t);await load();
  const normal=host.requestUrl;
  let finish;
  host.requestUrl=()=>new Promise(resolve=>{finish=resolve});
  click(row("walk")+toggle);await tick();
  assert.equal(panels(),1);
  click(row("walk")+".co-arrow");
  finish({status:200,text:"pending\n".repeat(20)});await tick();
  assert.equal(panels(),0);
  host.requestUrl=normal;
  await load();assert.equal(panels(),0);
  click(row("walk")+".co-arrow");await tick();
  assert(open("walk"));assert.equal(document.querySelectorAll(".co-preview-row").length,20);
});

test("legacy UI storage loads without a rewrite and new empty state shadows it",async t=>{
  const {load,storage}=setup(t);
  const old='code-outline:outline:["test","A.md"]';
  const payload=JSON.stringify([["co-leaf",base+"4-L7","source"]]);
  storage.set(old,payload);
  storage.set(old.replace("outline:outline","outline:v2:outline"),"future");
  await load(); assert(open("leaf"));assert.equal(storage.size,2);
  click(row("leaf")+toggle);
  assert.equal(storage.get(old),payload);
  assert.equal(storage.get(old.replace("outline:outline","outline:v1:outline")),"[]");
  await load();assert(!open("leaf"));
  assert.equal(storage.get(old.replace("outline:outline","outline:v2:outline")),"future");
});

const withNotes=doc.replace(" ^co-walk"," ^co-walk\n  <!-- co-detail -->\n  root-detail\n  <!-- /co-detail -->")
  .replace(" ^co-leaf"," ^co-leaf\n      <!-- co-detail -->\n      leaf-detail\n      <!-- /co-detail -->");
const groupTitle="<!-- code-outline format=1 -->\n## 路径解析\n";
test("per-node source, detail and whole outline are independent, cached, and leave Markdown unchanged",async t=>{
  const {load,storage,calls}=setup(t);
  const text=groupTitle+withNotes+"\n\n普通笔记\n\n"+groupTitle.replace("路径解析","快速查找")+node("fast",1,3);
  const v=await load(text);
  assert.deepEqual([...v.dom.querySelectorAll(".co-outline-title")].map(e=>e.textContent),["路径解析","快速查找"]);
  click(row("walk")+toggle);await tick();
  const preview=q(row("walk")+".co-preview-code");
  click(row("walk")+".co-detail-toggle");
  assert.equal(preview,q(row("walk")+".co-preview-code"));
  click(row("leaf")+".co-detail-toggle");
  click(row("walk")+".co-detail-toggle");
  assert(open("walk"));assert(!open("leaf"));assert.equal(q(".co-detail").textContent,"leaf-detail");
  click(row("walk")+".co-group-toggle");
  assert.equal(panels(),0);assert(!document.querySelector(".co-detail"));
  assert(!document.querySelector(row("leaf")));assert(q(row("fast")+toggle));
  assert.equal(v.state.doc.toString(),text);
  assert.doesNotMatch([...storage.values()].join(""),/root-detail|leaf-detail|路径解析|private-note/);
  const before=calls();
  await load(text);assert.equal(calls(),before);
  assert.equal(q(row("walk")+".co-group-toggle").getAttribute("aria-expanded"),"false");
  click(row("walk")+".co-group-toggle");await tick();
  assert(open("walk"));assert(!open("leaf"));assert.equal(q(".co-detail").textContent,"leaf-detail");
  click(row("walk")+toggle);
  await load(text);assert.equal(panels(),0);assert.equal(q(".co-detail").textContent,"leaf-detail");
  click(row("leaf")+".co-detail-toggle");
  await load(text);assert(!document.querySelector(".co-detail"));
});
test("reader restores independent details with source hidden, scoped to the original anchors",async t=>{
  const {load,storage}=setup(t);
  const enter=async()=>{click(row("walk")+".co-read");await tick()};
  const exit=()=>click('[title="退出阅读"]');
  const v=await load(withNotes);await enter();
  click('.co-reader-item[data-node="co-leaf"] .co-detail-toggle');
  click('.co-reader-item[data-node="co-walk"] .co-source-toggle');
  exit();assert.equal(v.state.doc.toString(),withNotes);
  assert.doesNotMatch([...storage.values()].join(""),/leaf-detail/);
  await load(withNotes);await enter();
  assert.equal(panels(),0);assert.equal(q(".co-reader-detail").textContent,"leaf-detail");exit();
  await load(withNotes.replace("#L4-L7","#L4-L8"));await enter();
  assert(!document.querySelector(".co-reader-detail"));exit();
});
