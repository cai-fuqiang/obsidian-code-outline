const test=require("node:test"),assert=require("node:assert/strict");
const {api,window,host,tick,warnings,setLive}=require("./host.cjs");
const {setup,source,def,ref,wait}=require("./reference-fixture.cjs");
const path="runtime/src/manager.rs";
const rust=[
  "pub struct Manager {","    id: u32,","}","impl Manager {",
  "    pub fn new() {}","    fn cleanup() {}","}",
  "impl Handler for Manager {","    fn cleanup() {}","}",
  "pub async unsafe fn start() {}","pub(crate) fn local() {}","fn private() {}",
  "pub const LIMIT: usize=5;","pub fn late() {}","fn main() {}"
].join("\n");
const row=(id,name,range,kind,depth=0,extra="",file=path)=>
  "  ".repeat(depth)+"- ["+name+"]("+ref(range,"a",file)+") <!-- co-type "+kind+" --> "+extra+"^co-"+id;
const note=[
  row("mgr","runtime::manager::Manager","1-L10","class"),
  row("struct","struct runtime::manager::Manager","1-L3","struct",1,"<!-- co-decl struct Manager 1 3 --> "),
  row("id","Manager.id",2,"block",2,"<!-- co-field Manager.id 2 2 --> "),
  row("new","Manager::new()",5,"function",1),
  row("cleanup","Manager::cleanup()",6,"function",1),
  row("handler","<Manager as Handler>::cleanup()",9,"function",1),
  row("start","start()",11,"function"),row("local","local()",12,"function"),
  row("private","private()",13,"function"),row("limit","LIMIT",14,"global"),
  row("main","main()",16,"function"),row("offline","offline()",2,"function",0,"","unread.rs")
].join("\n");
function q(root,sel){const e=root.querySelector(sel);assert.ok(e,sel+" in "+root.textContent?.slice(0,300));return e}
const click=(root,sel)=>q(root,sel).click();
const text=(root,t)=>{const b=[...root.querySelectorAll('button,summary')].find(b=>b.textContent.includes(t));assert(b,t+" in "+root.textContent);b.click()};
const input=(root,value)=>{const i=q(root,"input");i.value=value;i.dispatchEvent(new window.Event("input"))};
const escape=(el,composing=false)=>el.dispatchEvent(new window.KeyboardEvent("keydown",{key:"Escape",isComposing:composing,bubbles:true,cancelable:true}));
const titles=root=>[...root.querySelectorAll(".co-k-text")].map(e=>e.textContent);
function panel(t,p){
  const root=document.body.createDiv(),panel=new api.KnowledgePanel(root,p.library);
  panel.mount();t.after(()=>{panel.dispose();root.remove()});return {root,panel};
}
test("Rust definitions use pinned cache, group impls, hide fields, retain unknown and restricted functions",async t=>{
  const {p,docs}=setup(t);
  docs.clear();docs.set("Rust.md",note);
  let requests=0;
  host.requestUrl=async()=>{requests++;return {status:200,text:rust}};
  await p.store.get(api.parseRef(ref(1,"a",path)));
  const {root,panel:browser}=panel(t,p);await browser.reload();
  assert.equal(requests,1);
  assert.deepEqual(titles(root),["Manager","start()","LIMIT"]);
  q(root,'.co-k-node[data-kind="class"]').click();
  assert.deepEqual(titles(root),["new()","cleanup()","cleanup()"]);
  assert.match(root.textContent,/公开方法/);assert.match(root.textContent,/impl Handler/);
  assert.match(root.textContent,/内部方法/);
  text(root,"字段");await tick();assert(titles(root).includes("id"));
  click(root,'[aria-label="返回上一层"]');
  assert.deepEqual(titles(root),["Manager","start()","LIMIT"]);
  click(root,'[data-layout="tree"]');
  text(root,"manager.rs");
  text(root,"受限函数");await tick();assert(titles(root).includes("local()"));
  text(root,"内部函数");await tick();assert(titles(root).includes("private()"));
  click(root,'[aria-label="返回上一层"]');text(root,"unread.rs");
  text(root,"可见性未知");await tick();assert(titles(root).includes("offline()"));
  for(const name of ["Manager.id","private","Handler","offline"]){
    input(root,name);assert.ok(titles(root).length,name);
  }
  input(root,"");assert.match(root.textContent,/unread\.rs/);
  assert.equal(requests,1);assert.equal(docs.get("Rust.md"),note);
  click(root,'[aria-label="返回上一层"]');click(root,'[data-layout="entries"]');
  assert.deepEqual(titles(root),["main()"]);
  click(root,'[aria-label="筛选"]');click(root,'[aria-label="完整浏览"]');
  assert.ok(root.querySelector('[data-layout="list"]').textContent==="列表");
});
test("sidebar method names reveal the exact filtered row, while the book still opens the reader",async t=>{
  const {p,docs,open}=setup(t);docs.clear();
  const cm=open("Rust.md",note),shown=[];
  p.app.workspace.revealLeaf=async leaf=>shown.push(leaf.view.editor.cm);
  host.requestUrl=async()=>({status:200,text:rust});
  await p.store.get(api.parseRef(ref(1,"a",path)));
  const {root,panel:browser}=panel(t,p);await browser.reload();
  click(root,'[data-kind="class"]');
  click(cm.dom,".co-method-filter");
  click(cm.dom,'[data-co-id="co-mgr"] .co-arrow');
  click(cm.dom,".co-group-toggle");
  assert(!cm.dom.querySelector('[data-co-id="co-new"]'));
  text(root,"new()");await tick();
  assert.equal(shown[0],cm);
  assert.equal(p.reader,undefined);
  assert.equal(q(cm.dom,".co-located").dataset.coId,"co-new");
  assert.equal(q(root,'[aria-current="true"]').textContent,"new()");
  assert.equal(q(cm.dom,".co-method-filter").getAttribute("aria-pressed"),"true");
  assert(!cm.dom.querySelector('[data-co-id="co-cleanup"]'));
  const methods=()=>[...root.querySelectorAll(".co-k-node")].filter(b=>b.textContent==="cleanup()");
  assert.equal(methods().length,2);
  methods().find(b=>b.title.includes("Manager::cleanup()")).click();
  methods().find(b=>b.title.includes("as Handler")).click();
  await tick();
  assert.equal(cm.dom.querySelectorAll(".co-located").length,1);
  assert.equal(q(cm.dom,".co-located").dataset.coId,"co-handler");
  assert(!cm.dom.querySelector('[data-co-id="co-new"]'));
  text(root,"定位定义");await tick();
  assert.equal(q(cm.dom,".co-located").dataset.coId,"co-mgr");
  assert.equal(cm.state.doc.toString(),note);
  click(root,".co-k-read");await wait();
  assert.equal(p.reader.currentEntry().id,"co-new");
});
test("sidebar search opens a closed note, rechecks live positions and respects source mode",async t=>{
  const {p,open}=setup(t);
  open("Code/Caller.md");
  let cm,shown;
  p.app.workspace.getLeaf=kind=>{
    assert.equal(kind,"tab");
    return {async openFile(file){
      cm=open(file.path);this.view=p.active;
    }};
  };
  p.app.workspace.revealLeaf=async leaf=>{
    shown=leaf.view.file.path;
    cm.dispatch({changes:{from:0,insert:"intro\n"},effects:setLive.of(false)});
  };
  const {root,panel:browser}=panel(t,p);await browser.reload();
  input(root,"根目录");
  q(root,"input").dispatchEvent(new window.KeyboardEvent("keydown",{key:"Enter",bubbles:true}));
  await tick();
  assert.equal(shown,"Def.md");
  assert.equal(cm.state.selection.main.head,api.parseEntries("intro\n"+def).at(-1).from);
  assert.equal(p.reader,undefined);
});
test("sidebar locates a merged call in the existing outline and clears the prior highlight",async t=>{
  const {p,open}=setup(t);
  const saved=[row("root","run()","1-L20","function"),
    row("site","build()",4,"call",1,"[[#^co-build|函数定义]] "),
    row("build","build()","25-L30","function",1)].join("\n");
  const cm=open("Merged.md",saved);
  p.app.workspace.revealLeaf=async()=>{};
  const {root,panel:browser}=panel(t,p);await browser.reload();
  const select=async id=>{
    input(root,id);click(root,".co-k-node");await tick();
    assert.equal(cm.dom.querySelectorAll(".co-located").length,1);
    return q(cm.dom,".co-located");
  };
  click(cm.dom,'[title="逻辑浏览"]');
  assert.equal((await select("co-site")).dataset.coId,"co-build");
  assert.equal((await select("co-root")).dataset.coId,"co-root");
  assert.equal(cm.state.doc.toString(),saved);
});
test("a changed permalink while revealing the note cannot highlight the wrong node",async t=>{
  const {p,open}=setup(t),cm=open("Def.md");
  const {root,panel:browser}=panel(t,p);await browser.reload();
  p.app.workspace.revealLeaf=async()=>{
    cm.dispatch({changes:{from:0,to:cm.state.doc.length,insert:def.replace("L13-L15","L14-L15")}});
  };
  input(root,"根目录");click(root,".co-k-node");await tick();
  assert.match(warnings.at(-1),/源码节点已变化/);
  assert(!cm.dom.querySelector(".co-located"));
  assert.equal(p.library.current,"");
});
test("entry view at screenshot scale has 8 roots, 152 isolated nodes on demand only",async t=>{
  const {p,docs}=setup(t);
  docs.clear();
  const rows=[];
  for(let i=0;i<213;i++){
    rows.push(row("f"+i,"func"+i+"()","1-L20","function"));
    if(i<53)rows.push(row("c"+i,"call()",3,"call",1,"[[#^co-f"+(i+8)+"|函数定义]] "));
  }
  docs.set("Scale.md",rows.join("\n"));
  const {root,panel:browser}=panel(t,p);await browser.reload();
  click(root,'[data-layout="entries"]');
  assert.equal(titles(root).length,8);
  assert.doesNotMatch(root.textContent,/未建立关系|func61\(/);
  text(root,"关系检查");await tick();
  assert.match(root.textContent,/未建立关系152/);
  text(root,"未建立关系");await tick();text(root,"继续显示");assert.equal(titles(root).length,160);
  const n=(await p.index.refresh()).nodes.find(n=>n.entry.id==="co-f61");
  await p.library.entries.set(n,"内部入口");await wait();
  assert.match(root.textContent,/内部入口/);
  input(root,"内部入口");assert.deepEqual(titles(root),["func61()"]);
});
test("reader overlay previews a call then navigates across notes, closes and resumes at the target",async t=>{
  const {p,open}=setup(t);
  host.requestUrl=async()=>({status:200,text:"x\n".repeat(50)});
  const cm=open("Code/Caller.md"),other=open("Def.md");
  const reader=p.read(cm,api.parseEntries(source)[0]);
  const root=reader.contentEl,btn=q(root,'[aria-label="浮动大纲"]');
  const floating=()=>q(root,'.co-floating-nav');
  const show=async()=>{btn.click();await wait();return floating()};
  const pane=await show();
  assert.match(pane.textContent,/直接调用/);
  assert.deepEqual(titles(pane),["__d_move()"]);
  click(pane,".co-k-drill");
  assert.equal(reader.currentEntry().id,"co-move");
  assert.match(pane.textContent,/内部逻辑/);
  assert.doesNotMatch(pane.textContent,/获取父目录锁/);
  input(pane,"根目录");assert.deepEqual(titles(pane),["if (IS_ROOT(dentry))"]);
  escape(q(pane,"input"),true);assert.equal(q(pane,"input").value,"根目录");
  escape(q(pane,"input"));assert.equal(q(pane,"input").value,"");
  escape(q(pane,"input"));assert.equal(btn.getAttribute("aria-expanded"),"false");
  assert.equal(p.reader,reader);assert.equal(document.activeElement,btn);
  await show();assert.match(pane.textContent,/内部逻辑/);
  click(pane,'[aria-label="返回上一层"]');
  click(pane,".co-k-node");await wait();
  assert.equal(p.reader,reader);assert.equal(reader.currentEntry().id,"co-def");
  assert.equal(root.querySelector(".co-floating-nav"),null);
  await show();assert.match(pane.textContent,/内部逻辑/);
  click(pane,'[aria-label="返回上一层"]');assert.match(pane.textContent,/直接调用/);
  click(pane,'.co-k-row .co-k-link');await wait();
  assert.equal(reader.currentEntry().id,"co-call");
  assert.equal(cm.state.doc.toString(),source);assert.equal(other.state.doc.toString(),def);
});
test("floating outline cycles, isolates workspace state and cleans up on unload",async t=>{
  const {p,open}=setup(t);
  const cm=open("Code/Caller.md");cm.dispatch({selection:{anchor:source.indexOf("d_move()")}});
  const toggle=p.commands.find(c=>c.id==="floating-outline").callback;
  for(let i=0;i<20;i++){toggle();toggle();}
  assert.equal(p.library.panels.size,0);
  toggle();await wait();const box=q(document,".co-floating-nav");
  assert.match(box.textContent,/直接调用/);
  input(box,"加锁");q(box,".co-k-results").scrollTop=37;
  const outside=document.body.createEl("button");let clicks=0;
  outside.onclick=()=>clicks++;
  outside.click();assert.equal(clicks,0);assert(!box.isConnected);
  outside.click();assert.equal(clicks,1);
  toggle();await wait();assert.equal(q(box,"input").value,"加锁");
  assert.equal(q(box,".co-k-results").scrollTop,37);
  p.onunload();assert.equal(p.library.panels.size,0);assert(!box.isConnected);
});
test("multiple call sites remain selectable and stale links do not close the overlay",async t=>{
  const {p,docs}=setup(t);
  docs.set("Code/Caller.md",source+"\n  - [again()]("+ref(5)+") <!-- co-type call --> [[Def#^co-def|函数定义]] ^co-extra");
  const {root,panel:browser}=panel(t,p);await browser.reload();
  click(root,'[aria-label="浮动大纲"]');await wait();
  const box=q(root,".co-floating-nav");
  click(box,'[aria-label="查看调用 d_move()"]');
  assert.deepEqual(titles(box),["__d_move()"]);
  text(box,"2 处");
  const count=warnings.length;
  docs.set("Def.md",def.replace("9-L32","10-L32"));p.index.clear();
  text(box,"L5");await wait();
  assert.ok(box.isConnected);
  assert.ok(warnings.length>count);assert.match(warnings.at(-1),/变化|更换|失效/);
});

test("uncached homonyms stay separate and a version switch drops the old drill-down",async t=>{
  const {p,docs}=setup(t);
  docs.clear();
  const sample=(id,method)=>[row(id,"Manager","1-L10","class"),row(id+"m",method+"()",2,"function",1)].join("\n");
  docs.set("One.md",sample("one","create"));
  docs.set("Two.md",sample("two","destroy"));
  docs.set("Three.md",sample("three","other").replaceAll("a".repeat(40),"b".repeat(40)));
  const {root,panel:browser}=panel(t,p);await browser.reload();
  p.library.select("test/linux@"+"a".repeat(40));
  assert.deepEqual(titles(root),["Manager","Manager"]);
  click(root,'[title*="One.md"][data-kind="class"]');
  assert.deepEqual(titles(root),["create()"]);
  p.library.select("test/linux@"+"b".repeat(40));
  assert.deepEqual(titles(root),["Manager"]);
  click(root,'[data-kind="class"]');assert.deepEqual(titles(root),["other()"]);
  docs.delete("Three.md");p.index.clear();await browser.reload();
  assert.equal(root.querySelector(".co-k-detail-title"),null);
  assert.doesNotMatch(root.textContent,/create\(\)|destroy\(\)/);
});
test("search in a focused panel restores the selected result and file details, with a restricted Rust filter",async t=>{
  const {p,docs}=setup(t);docs.clear();docs.set("Rust.md",note);
  host.requestUrl=async()=>({status:200,text:rust});
  await p.store.get(api.parseRef(ref(1,"a",path)));
  const {root,panel:browser}=panel(t,p);await browser.reload();
  const kind=q(root,'select[aria-label="节点类型"]');
  kind.value="restricted";kind.onchange();assert.deepEqual(titles(root),["local()"]);
  kind.value="";kind.onchange();
  click(root,'[data-layout="tree"]');text(root,"manager.rs");input(root,"cleanup");
  const field=q(root,"input");
  field.dispatchEvent(new window.KeyboardEvent("keydown",{key:"ArrowDown"}));
  const old=q(root,".is-selected").title;
  click(root,".co-k-row:has(.is-selected) .co-k-drill");
  click(root,'[aria-label="返回上一层"]');
  assert.equal(field.value,"cleanup");assert.equal(q(root,".is-selected").title,old);
  escape(field);assert.match(root.textContent,/manager\.rs/);
});
test("cycles reuse the earlier function page and cannot create endless nested rows",async t=>{
  const {p,docs}=setup(t);docs.clear();
  docs.set("Cycle.md",[
    row("x","x()","1-L4","function"),row("xy","y()",2,"call",1,"[[#^co-y|函数定义]] "),
    row("y","y()","5-L8","function"),row("yx","x()",6,"call",1,"[[#^co-x|函数定义]] ")
  ].join("\n"));
  const {root,panel:browser}=panel(t,p);await browser.reload();
  input(root,"co-x");click(root,'[aria-label="查看调用 x()"]');
  for(let i=0;i<3;i++){
    click(root,".co-k-drill");assert.match(root.textContent,/循环/);
    click(root,".co-k-drill");assert.deepEqual(titles(root),["y()"]);
  }
  click(root,'[aria-label="返回上一层"]');assert.equal(q(root,"input").value,"co-x");
});
test("explicit pin survives a new reader, and comparison layout stays unchanged on toggling",async t=>{
  const {open,p}=setup(t);
  host.requestUrl=async()=>({status:200,text:"x\n".repeat(40)});
  const view=open("Code/Caller.md"),target=open("Def.md");
  const reader=p.read(view,api.parseEntries(source)[0]);
  click(reader.contentEl,'[aria-label="固定左侧大纲"]');
  assert(q(reader.contentEl,".co-reader-shell").classList.contains("co-show-tree"));
  reader.close();
  const next=p.read(view,api.parseEntries(source)[0]);
  next.openComparison({view:target,entry:api.parseEntries(def)[0]});
  const shell=q(next.contentEl,".co-reader-shell");
  assert(shell.classList.contains("co-show-tree"));
  assert(shell.classList.contains("co-compare-active"));
  const grid=shell.className,secondary=q(shell,".co-compare-pane");
  next.toggleFloating();await wait();
  assert.equal(shell.className,grid);
  click(shell,'[aria-label="关闭浮动大纲"]');
  assert.equal(shell.className,grid);assert(secondary.isConnected);
});

test("separate Rust class ranges and imported methods share one type page and remain reachable by file",async t=>{
  const {p,docs}=setup(t);docs.clear();
  const base="runtime/virt_container/src/sandbox",main=base+".rs",startup=base+"/startup.rs",persist=base+"/persist.rs";
  const name="virt_container::sandbox::VirtSandbox";
  const sources=new Map([
    [main,["pub struct VirtSandbox {"," sid: String,","}","fn unrelated() {}","impl VirtSandbox {"," pub fn new() {}","}"]],
    [startup,["use super::{SandboxInner, VirtSandbox};","impl VirtSandbox {"," pub(super) async fn start(&self) {}","}"]],
    [persist,["use crate::sandbox::VirtSandbox;","#[async_trait]","impl Persist for VirtSandbox {"," async fn save(&self) {}","}"]]
  ]);
  docs.set("A.md",row("start","start()",3,"function",0,"",startup));
  docs.set("B.md",[row("persist","virt_container::sandbox::persist::VirtSandbox","2-L5","class",0,"",persist),
    row("save","save()",4,"function",1,"",persist)].join("\n"));
  docs.set("Main.md",[row("decl",name,"1-L3","class",0,"",main),
    row("virt","struct "+name,"1-L3","struct",1,"<!-- co-decl struct VirtSandbox 1 3 --> ",main),
    row("sid",name+".sid",2,"block",2,"<!-- co-field VirtSandbox.sid 2 2 --> ",main),
    row("impl",name,"5-L7","class",0,"",main),row("new",name+"::new()",6,"function",1,"",main)].join("\n"));
  let requests=0;
  host.requestUrl=async({url})=>{requests++;return {status:200,text:[...sources].find(([path])=>url.endsWith(path))[1].join("\n")}};
  for(const path of sources.keys())await p.store.get(api.parseRef(ref(1,"a",path)));
  const {root,panel:browser}=panel(t,p);await browser.reload();
  assert.deepEqual(titles(root),["VirtSandbox"]);
  click(root,'[data-kind="class"]');
  assert.deepEqual(titles(root),["new()","save()","start()"]);
  assert.match(root.textContent,/impl Persist/);assert.match(root.textContent,/受限方法/);
  assert.match(root.textContent,/sandbox\/startup.rs L3/);assert.match(root.textContent,/sandbox.rs · L1/);
  text(root,"字段");await tick();assert(titles(root).includes("sid"));
  text(root,"其他定义位置");await tick();assert.match(root.textContent,/impl VirtSandbox · src\/sandbox.rs L5–7/);
  click(root,'[aria-label="返回上一层"]');click(root,'[data-layout="tree"]');text(root,"startup.rs");
  text(root,"VirtSandbox");assert(titles(root).includes("save()"));
  assert.equal(requests,3);
});

test("offline Rust archives join corroborated qualified parts without merging another crate or revision",async t=>{
  const {p,docs}=setup(t);docs.clear();
  const name="runtime::manager::Manager";
  const saved=[row("decl",name,"1-L3","class"),row("struct","struct "+name,"1-L3","struct",1),
    row("impl",name,"5-L7","class"),row("f",name+"::new()",6,"function",1),
    row("trait",name,"8-L10","class"),row("g","<"+name+" as Handler>::cleanup()",9,"function",1)].join("\n");
  docs.set("A.md",saved);
  docs.set("B.md",saved.replaceAll(path,"other/"+path).replaceAll("new()","other()"));
  docs.set("C.md",saved.replaceAll("a".repeat(40),"b".repeat(40)).replaceAll("new()","old()"));
  const {root,panel:browser}=panel(t,p);await browser.reload();
  assert.deepEqual(titles(root),["Manager","Manager","Manager"]);
  click(root,'[title*="A.md"][data-kind="class"]');
  assert.deepEqual(titles(root).sort(),["cleanup()","new()"]);assert.match(root.textContent,/impl Handler/);
});

test("offline Trait and Class projections use the same physical method after a rename without mixing receivers",async t=>{
  const {p,docs}=setup(t),{notes,saved}=require("./fixtures/hierarchy-notes.cjs")();
  docs.clear();for(const [path,text] of notes)docs.set(path,text);
  let requests=0;host.requestUrl=async()=>{requests++;throw Error("offline")};
  const {root,panel:browser}=panel(t,p);
  const home=async()=>{p.index.clear();browser.home();await browser.reload();};
  const visit=(key)=>{
    const node=saved[key];
    click(root,'[title*="'+node.path+'"][data-kind="'+node.entry.kind+'"]');
  };
  const find=()=>[...root.querySelectorAll(".co-k-node-row")].find(el=>el.dataset.identity.includes("co-start0"));
  await browser.reload();
  visit("api");
  assert.match(root.textContent,/父 Trait2/);assert.match(root.textContent,/声明与默认方法/);
  assert.match(root.textContent,/start\(\) · 声明/);assert.match(root.textContent,/stop\(\) · 默认实现/);
  assert.match(root.textContent,/已关联实现2/);assert.doesNotMatch(root.textContent,/new\(\)|virt\/state/);
  assert.equal(titles(root).filter(name=>name.startsWith("stop()")).length,2);
  const id=find().dataset.identity;
  assert.deepEqual(JSON.parse(id).slice(0,2),["virt-api.md","co-start0"]);
  await home();visit("virt");
  assert.match(root.textContent,/new\(\)/);assert.doesNotMatch(root.textContent,/MockSandbox|stop\(\)/);
  assert.equal(find().dataset.identity,id);
  docs.set("virt-api.md",docs.get("virt-api.md").replace(/- \[[^\n]+::start\(\)\]/,"- [启动]").replace("<!-- co-type function -->","已核对 <!-- co-type function --> <!-- co-status done -->"));
  for(const entry of ["api","virt"]){
    await home();visit(entry);assert.equal(find().dataset.identity,id);
    assert.match(find().textContent,/启动/);
    assert.match(q(find(),".co-k-node").title,/已核对/);
    assert(q(find(),'[data-status="done"]'));
  }
  assert.equal(requests,0);
  for(const [path,raw] of notes)if(path!=="virt-api.md")assert.equal(docs.get(path),raw);
});
