const test=require("node:test"),assert=require("node:assert/strict");
const {api,host,window,undo,redo,warnings,tick}=require("./host.cjs");
const {setup,ref,wait}=require("./reference-fixture.cjs");
const main="virt_container/src/sandbox.rs",sub="virt_container/src/sandbox/startup.rs",name="virt_container::sandbox::VirtSandbox";
const files={
 [main]:["pub struct VirtSandbox {"," sid: String,","}","impl VirtSandbox {"," pub fn new() {}","}",
   "struct Other;","impl Other {"," fn wrong() {}","}","fn free() {}","impl Persist for VirtSandbox {"," fn save(&self) {}","}","trait Persist {fn save(&self);}"],
 [sub]:["use super::{Other, VirtSandbox};","impl VirtSandbox {"," pub(super) fn start() {}","}","impl Sandbox for VirtSandbox {"," fn run() {}","}","generate!(foo);"]
};
const row=(id,title,range,kind="class",path=main,extra="")=>"- ["+title+"]("+ref(range,"a",path)+") "+extra+"<!-- co-type "+kind+" --> ^co-"+id;
const base=row("base",name,"1-L3");
const other=[row("startup","启动","2-L4","class",sub),"  "+row("start","启动方法",3,"function",sub),
  row("sandbox","运行接口","5-L7","class",sub),"  "+row("run","run()",6,"function",sub),
  row("generated","生成方法",8,"function",sub)].join("\n");
const q=selector=>{const el=document.querySelector(selector);assert(el,selector+" · "+document.body.textContent.slice(-600)+" · "+warnings.at(-1));return el;};
const click=async selector=>{await q(selector).onclick();await tick();};
const select=async id=>{const b=[...document.querySelectorAll(".co-rust-candidates button")].find(el=>el.textContent.endsWith("#^co-"+id));assert(b,id+" "+document.body.textContent);await b.onclick();};
function fixture(t,text=base,secondary=other){
  const {p,docs,open}=setup(t);docs.clear();
  const v=open("Main.md",text);
  if(secondary)docs.set("Startup.md",secondary);
  const requests=[];
  host.requestUrl=async({url})=>{
    requests.push(url);const path=Object.keys(files).find(path=>url.endsWith(path));
    if(!path)throw Error("offline");
    return {status:200,text:files[path].join("\n")};
  };
  t.after(()=>document.querySelectorAll(".modal").forEach(el=>el.remove()));
  const tree=()=>p.tree(v);
  const openPanel=async(id="base",action="rustMembers")=>{
    p.order(v,tree().byId.get("co-"+id).entry,{type:action});await wait();
  };
  return {p,docs,v,tree,openPanel,requests};
}

test("expanded existing class cannot add a different receiver",async t=>{
  const doc=[row("base",name,"1-L10"),"  "+row("decl","struct "+name,"1-L3","struct",main,"<!-- co-decl struct VirtSandbox 1 3 --> ")].join("\n");
  const {p,v,tree}=fixture(t,doc);
  p.edit(v,tree().nodes[0].entry);await wait();q(".co-class-split").click();
  assert.equal(q(".co-class-picker").options.length,1);assert.doesNotMatch(q(".co-class-members").textContent,/Other|wrong/);
  q(".co-node-editor .mod-cta").click();await require("./host.cjs").confirmDraft();
  assert.deepEqual(tree().nodes.map(n=>n.entry.title),[name,name+"::new()","struct "+name]);
  assert(undo(v));assert.equal(tree().text,doc);
});

test("link a cross-file impl, reopen offline with custom names, unlink and undo without modifying the target",async t=>{
  const {p,v,docs,tree,openPanel}=fixture(t);
  await openPanel();await select("startup");await click(".co-rust-save");
  const saved=tree().text;
  assert.match(saved,/Rust固有实现 \[\[Startup#\^co-startup/);assert.equal(tree().nodes.length,1);
  assert.equal(docs.get("Startup.md"),other);
  assert(undo(v));assert.equal(tree().text,base);assert(redo(v));assert.equal(tree().text,saved);
  await p.store.clear();
  host.requestUrl=async()=>{throw Error("no network")};
  const root=document.body.createDiv(),browser=new api.KnowledgePanel(root,p.library);
  browser.mount();await browser.reload();t.after(()=>browser.dispose());
  const first=[...root.querySelectorAll(".co-k-node")].find(b=>b.title.includes("Main.md"));assert(first);first.click();
  assert.match(root.textContent,/启动方法/);assert.match(root.textContent,/已保存的 Rust 关联/);
  await openPanel();await click(".co-rust-remove");
  assert.equal(api.relations(tree().nodes[0].entry.detail).length,0);
  assert.equal(docs.get("Startup.md"),other);
});

test("conflicts and partial methods are blocked, unknown source needs justification and cannot cross commits",async t=>{
  const {openPanel,tree}=fixture(t,[base,row("wrong","wrong()",9,"function"),row("free","free()",11,"function")].join("\n"));
  await openPanel();
  for(const [id,message] of [["wrong",/归属冲突.*Other/],["free",/自由函数/]]){
    await select(id);assert.match(q(".co-rust-status").textContent,message);assert(!document.querySelector(".co-rust-save"));
  }
  q(".co-rust-query").value=ref(3,"b",sub);await click(".co-rust-range");
  assert.match(q(".co-rust-status").textContent,/同提交/);
  await select("generated");await click(".co-rust-save");assert.match(q(".co-rust-status").textContent,/人工确认依据/);
  q(".co-rust-reason").value="宏展开后由该类型调用";await click(".co-rust-save");
  const [link]=api.relations(tree().nodes[0].entry.detail);assert.equal(link.kind,"Rust成员方法");
  assert.match(link.condition,/人工确认.*宏展开/);
});

test("batch selection writes only chosen links in one undo and ignores foreign owners",async t=>{
  const doc=[base,row("new","new()",5,"function"),row("wrong","wrong()",9,"function")].join("\n");
  const {openPanel,v,tree}=fixture(t,doc);
  await openPanel();await click(".co-rust-batch");
  const rows=[...document.querySelectorAll(".co-rust-review label")];
  assert.equal(rows.length,3,q(".co-rust-status").textContent);
  for(const row of rows)if(!row.textContent.includes("new()"))row.querySelector("input").checked=true;
  await click(".co-rust-batch-save");
  assert.deepEqual(api.relations(tree().nodes[0].entry.detail).map(r=>r.kind),["Rust固有实现","RustTrait实现"]);
  assert(undo(v));assert.equal(tree().text,doc);
});

test("a stale target cannot be saved, missing target can be repaired without changing other records",async t=>{
  const {openPanel,tree,docs,p}=fixture(t);
  await openPanel();await select("startup");await click(".co-rust-save");
  docs.set("Startup.md",other.replace("^co-startup","^co-replaced"));p.index.clear();
  await openPanel();assert.match(q(".co-rust-existing").textContent,/失效/);
  await [...document.querySelectorAll(".co-rust-existing button")].find(b=>b.textContent==="修复").onclick();
  await select("replaced");await click(".co-rust-save");
  assert.equal(api.relations(tree().nodes[0].entry.detail)[0].link,"Startup#^co-replaced");
  await openPanel();await select("sandbox");docs.delete("Startup.md");p.index.clear();await click(".co-rust-save");
  assert.equal(api.relations(tree().nodes[0].entry.detail).length,1);
  assert.match(q(".co-rust-status").textContent,/不存在|变化/);
});

for(const [range,title,kind,children] of [["1-L3","struct "+name,"struct",1],["4-L6",name,"class",1],
  ["12-L14",name,"class",1],["15","trait virt_container::sandbox::Persist","class",1],["5",name+"::new()","function",0]]){
  test("convert Rust node "+range+" preserves id, prose, annotation and undo",async t=>{
    const doc=[row("src","旧记录",range,"block",main,"保留简注 "),"  <!-- co-detail -->","  详细内容","  <!-- /co-detail -->",
      "  - [L"+range.split("-")[0]+"]("+ref(range.split("-")[0],"a",main)+") 💬 行注"].join("\n");
    const {tree,openPanel,v}=fixture(t,doc);
    await openPanel("src","rustConvert");q(".co-rust-convert .mod-cta").click();await tick();
    const e=tree().byId.get("co-src").entry;
    assert.equal(e.kind,kind,String(warnings.at(-1)));assert.equal(e.title,title);assert.equal(e.note,"保留简注");
    assert.equal(e.detail,"详细内容");assert.equal([...e.lineNotes.values()][0],"行注");
    assert.equal(tree().nodes.length,children+1);assert(undo(v));assert.equal(tree().text,doc);
  });
}

test("method can point back to the class, reverse lookup is deduplicated and never changes the class note",async t=>{
  const method=row("method","prepare()",3,"function",sub);
  const {openPanel,tree,docs}=fixture(t,method,base);
  await openPanel("method");await select("base");await click(".co-rust-save");
  const [link]=api.relations(tree().nodes[0].entry.detail);
  assert.equal(link.kind,"Rust所属类型");assert.equal(link.link,"Startup#^co-base");assert.equal(docs.get("Startup.md"),base);
  await openPanel("method");await select("base");assert.match(q(".co-rust-status").textContent,/已有关联/);
  assert(!document.querySelector(".co-rust-save"));
});

test("member permalink saves a separate archive then associates its method by ID",async t=>{
  const {p,openPanel,tree,docs}=fixture(t,base,"");
  await openPanel();q(".co-rust-query").value=ref(3,"a",sub);await click(".co-rust-range");await click(".co-rust-create");await wait();
  assert.equal(q(".co-node-editor .co-type").value,"function");
  q(".co-node-editor .mod-cta").click();await wait();
  const dest="Code/linux/"+sub+".md";
  assert.ok(docs.has(dest),warnings.at(-1));
  assert.equal(tree().text,base);
  await click(".co-rust-save");
  const [link]=api.relations(tree().nodes[0].entry.detail);
  assert.equal(link?.kind,"Rust成员方法",document.body.textContent.slice(-400));
  assert.equal(link.link,dest.slice(0,-3)+"#^"+api.parseEntries(docs.get(dest))[0].id);
  assert.equal(tree().nodes.length,1);assert.equal(api.parseEntries(docs.get(dest)).length,1);
});

test("same file missing methods can be archived separately and linked without extending the class",async t=>{
  const {p,openPanel,tree,docs,v}=fixture(t,base,"");
  p.app.workspace.getLeavesOfType()[0].view.save=async()=>docs.set("Main.md",tree().text);
  await openPanel();await click(".co-rust-missing");
  assert.doesNotMatch(q(".co-rust-review").textContent,/wrong|free/);
  await [...document.querySelectorAll(".co-rust-review button")].find(b=>b.textContent.includes("new()")).onclick();
  await click(".co-rust-create");await wait();q(".co-node-editor .mod-cta").click();await wait();
  assert.equal(tree().nodes.length,2,warnings.at(-1));
  await click(".co-rust-save");
  const [type,method]=tree().nodes;
  assert.equal(type.entry.ref.end,3);assert.equal(method.depth,0);
  assert.equal(api.relations(type.entry.detail)[0]?.link,"#^"+method.entry.id);
  assert(undo(v));assert.equal(tree().nodes.length,2);
});

test("trait declarations are linked separately and never merged into the receiver",async t=>{
  const {openPanel,tree}=fixture(t,[row("persist",name,"12-L14"),row("trait","trait Persist",15)].join("\n"),"");
  await openPanel("persist");await select("trait");
  q(".co-rust-reason").value="核对 trait Persist 声明";await click(".co-rust-save");
  assert.equal(api.relations(tree().nodes[0].entry.detail)[0]?.kind,"RustTrait声明");
});

test("checking a stale association reloads the target and rejects a same-sized receiver change",async t=>{
  const {openPanel,tree,docs}=fixture(t);
  await openPanel();await select("startup");await click(".co-rust-save");
  await openPanel();
  docs.set("Startup.md",other.replace("#L2-L4","#L5-L7"));
  await click(".co-rust-audit");
  assert.match(q(".co-rust-existing").textContent,/链接失效/);
  assert.equal(api.relations(tree().nodes[0].entry.detail).length,1);
});

test("a partial range offers the enclosing impl, choosing a foreign impl cannot create an archive",async t=>{
  const {openPanel,tree}=fixture(t);
  await openPanel();
  q(".co-rust-query").value="L8";await click(".co-rust-range");
  assert.match(q(".co-rust-review").textContent,/完整范围 L8–10/);
  await click(".co-rust-review button");
  assert.match(q(".co-rust-status").textContent,/Other/);
  assert.equal(document.querySelector(".co-rust-create"),null);
  assert.equal(tree().text,base);
});

test("compact structure conversion retains a separate impl, original ID and narrow range",async t=>{
  const doc=[row("struct","struct "+name,"1-L3","struct",main,"<!-- co-decl struct VirtSandbox 1 3 --> "),row("impl",name,"12-L14")].join("\n");
  const {openPanel,tree,v}=fixture(t,doc);
  await openPanel("struct","convertClass");q(".co-class-conversion .mod-cta").click();await tick();
  assert.equal(tree().nodes[0].entry.ref.end,3);
  assert.equal(tree().byId.get("co-struct").depth,1);
  assert.equal(tree().byId.get("co-impl").depth,0);
  assert.equal(tree().nodes.filter(n=>n.entry.kind==="function").length,0);
  assert(undo(v));assert.equal(tree().text,doc);
});

test("a stored method link remains available with custom names and no source, incoming navigation does not write",async t=>{
  const {p,docs,v,openPanel,tree}=fixture(t);
  await openPanel();await select("start");await click(".co-rust-save");
  const before=tree().text;
  const node=api.parseEntries(other)[1],snapshot=await p.index.refresh(v);
  const catalog=new api.ReferenceCatalog(p.app,snapshot.nodes);
  const [edge]=api.relationIndex(snapshot.nodes,catalog);
  assert.equal(edge.target.entry.id,node.id);assert.equal(edge.error,undefined);
  assert.equal(tree().text,before);assert.equal(docs.get("Startup.md"),other);
});

test("unresolved imports with homonymous receivers need manual review instead of automatic confirmation",async t=>{
  const {openPanel}=fixture(t);
  host.requestUrl=async({url})=>({status:200,text:url.endsWith(main)?files[main].join("\n"):files[sub].join("\n").replace("use super::{Other, VirtSandbox};","use super::*;")});
  await openPanel();await select("startup");
  assert.match(q(".co-rust-status").textContent,/人工确认.*导入路径/);
  assert(q(".co-rust-reason"));
});

test("an explicit trait impl keeps its grouping offline even after its method was renamed",async t=>{
  const {p,openPanel}=fixture(t,base,other.replace("run()","自定义方法"));
  await openPanel();await select("sandbox");await click(".co-rust-save");
  await p.store.clear();
  const root=document.body.createDiv(),browser=new api.KnowledgePanel(root,p.library);
  browser.mount();await browser.reload();t.after(()=>browser.dispose());
  [...root.querySelectorAll(".co-k-node")].find(b=>b.title.includes("Main.md")).click();
  assert.match(root.textContent,/impl Sandbox/);assert.match(root.textContent,/自定义方法/);
});

test("a reverse edge cannot create a cycle between class parts",async t=>{
  const doc=[base,row("impl",name,"4-L6")].join("\n");
  const {openPanel,tree}=fixture(t,doc,"");
  await openPanel();await select("impl");await click(".co-rust-save");
  const saved=tree().text;
  await openPanel("impl");await select("base");await click(".co-rust-save");
  assert.match(q(".co-rust-status").textContent,/归属循环/);
  assert.equal(tree().text,saved);
});

test("a preview line selection opens a reviewed membership draft without writing the archive",async t=>{
  const doc=row("base",name,"1-L6");
  const {tree}=fixture(t,doc,"");
  q(".co-title").click();await wait();
  q('[data-line="5"] .co-preview-number').click();q(".co-rust-select").click();await wait();
  assert.match(q(".co-rust-status").textContent,/源码确认.*Rust成员方法/);
  assert(q(".co-rust-create"));assert.equal(tree().text,doc);
});

test("legacy Class → Impl → Trait declaration never merges the Trait into its receiver",async t=>{
  const {p,docs,v}=fixture(t);
  docs.set("Api.md",row("api","trait Sandbox",15));
  let nodes=(await p.index.refresh(v)).nodes;
  const by=id=>nodes.find(n=>n.entry.id==="co-"+id);
  const link=(from,to,kind)=>{
    const a=by(from),b=by(to);
    const detail=api.editRelation(a,undefined,{target:b,link:p.index.target(b,a.path),
      input:{kind,line:a.entry.ref.start,condition:"人工确认 · 旧链接"}});
    a.entry={...a.entry,detail};
  };
  link("base","sandbox","RustTrait实现");
  link("sandbox","api","RustTrait声明");
  const graph=p.library.entries.build({nodes,failed:[]});
  const idx=new api.FocusIndex(nodes,graph);
  assert.equal(idx.typeKey(by("base")),idx.typeKey(by("sandbox")));
  assert.notEqual(idx.typeKey(by("api")),idx.typeKey(by("base")));
  assert.ok(!idx.methods.get(idx.typeKey(by("api")))?.includes(by("run")));
});
