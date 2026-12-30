const test=require("node:test"),assert=require("node:assert/strict");
const {api,undo,warnings}=require("./host.cjs");
const {setup,source,def,link,wait,byText}=require("./reference-fixture.cjs");

test("delete preview counts external calls and prose by scope, excludes internal links, reports failed notes",async t=>{
  const {open,p,docs}=setup(t);
  const self=def.replace("加锁","加锁 [[#^co-def]]");
  const v=open("Def.md",self);
  docs.set("Topic.md","[[Def#^co-lock]]\n~~~\n[[Def#^co-def]]\n~~~");
  docs.set("Bad.md","unreadable");
  const read=p.app.vault.cachedRead;
  p.app.vault.cachedRead=f=>f.path==="Bad.md"?Promise.reject(Error("busy")):read(f);
  p.remove(v,api.parseEntries(self)[0]);
  const modal=document.querySelector(".co-delete-modal"),report=modal.querySelector(".co-delete-report");
  assert.ok(modal.querySelector(".co-confirm-delete").disabled);
  await wait();
  assert.match(report.textContent,/检查不完整.*Bad.md/);
  assert.match(report.textContent,/2 处引用，其中 1 处调用/);
  assert.doesNotMatch(report.textContent,/Topic.md/);
  modal.querySelector("input").click();
  assert.match(report.textContent,/Topic.md · L1/);assert.doesNotMatch(report.textContent,/Def.md · L4/);
  byText(modal,"取消").click();assert.equal(v.state.doc.toString(),self);
});

test("stale call enters work queue and repair preserves its status, other references and undo",async t=>{
  const {p,open}=setup(t);
  const before=source.replace("Def#","Lost#").replace(" ^co-call"," <!-- co-status done --> ^co-call");
  const v=open("Code/Caller.md",before);
  p.commands.find(c=>c.id==="analysis-queue").callback();await wait();
  const modal=document.querySelector(".co-index-modal");
  assert.match(modal.querySelector(".co-index-result").textContent,/目标缺失/);
  byText(modal,"修复").click();await wait();
  const form=document.querySelector(".co-definition-modal");
  const field=form.querySelector(".co-definition-input");
  field.value="[[Missing#^co-def]]";byText(form,"继续").click();await wait();
  assert.match(warnings.at(-1),/没有找到/);assert.equal(v.state.doc.toString(),before);
  field.value="[[Def#^co-def]]";byText(form,"继续").click();await wait();
  assert.equal(v.state.doc.toString(),before.replace("Lost#","Def#"));
  assert.ok(!modal.querySelector(".co-index-result"));
  assert.ok(undo(v));assert.equal(v.state.doc.toString(),before);
});

test("repair one missing prose occurrence and display current topic links without counting metadata or examples",async t=>{
  const {p,open}=setup(t);
  const missing="[[Missing#^co-absent|保留别名]]";
  const before=["---","example: "+link,"---",missing,missing,"~~~",link,"~~~","\u0060"+link+"\u0060"].join("\n");
  const v=open("Summary.md",before);
  const root=document.body.createDiv(),panel=new api.KnowledgePanel(root,p.library);
  panel.mount();t.after(()=>panel.dispose());await wait();
  root.querySelector('[data-mode="topics"]').click();
  assert.match(root.textContent,/1 篇引用笔记/);assert.equal(root.querySelector(".co-k-count").textContent,"2");
  root.querySelectorAll("button.co-k-node")[1].click();await wait();
  const modal=document.querySelector(".co-broken-links");
  assert.equal(modal.querySelectorAll(".co-index-result-row").length,2);
  byText(modal,"修复").click();await wait();
  document.querySelector(".co-index-result").click();await wait();
  assert.equal(v.state.doc.toString(),before.replace("Missing#^co-absent","Code/Caller#^co-move"));
  assert.equal(modal.querySelectorAll(".co-index-result-row").length,1);
  await panel.reload();assert.match(root.textContent,/d_move/);
  assert.ok(undo(v));assert.equal(v.state.doc.toString(),before);
});

test("incoming view switches between recorded calls and all note links",async t=>{
  const {p,open,docs}=setup(t);
  docs.set("Topic.md","正文 [[Def#^co-def]]");
  const v=open("Def.md");
  p.references(v,api.parseEntries(def)[0]);await wait();
  const root=document.querySelector(".co-index-modal");
  assert.equal(root.querySelectorAll(".co-index-result").length,1);
  byText(root,"全部引用").click();await wait();
  assert.equal(root.querySelectorAll(".co-link-location").length,2);
  assert.match(root.textContent,/Topic.md/);
  byText(root,"调用点").click();
  assert.equal(root.querySelector(".co-index-result").parentElement.hidden,false);
});

test("definition choices are explicit, same-range candidates rechecked and later actions are distinct",async t=>{
  const {p,open}=setup(t);
  const dest=open("Def.md");
  const before=source.replace(" [[Def#^co-def|函数定义]]","").replace("调用 __d_move()","__d_move()");
  const v=open("Code/Caller.md",before),call=api.parseEntries(before)[1];
  p.linkDefinition(v,call);await wait();
  const form=document.querySelector(".co-definition-modal");
  assert.ok(form.querySelector(".co-definition-match"));
  const field=form.querySelector(".co-definition-input");
  field.value=api.parseEntries(def)[0].ref.url;field.oninput();
  assert.match(form.textContent,/相同源码范围/);
  form.querySelector(".co-definition-match").click();
  assert.equal(field.value,"[[Def#^co-def]]");assert.equal(v.state.doc.toString(),before);
  dest.dispatch({changes:{from:0,to:dest.state.doc.length,insert:def.replace("#L9-L32","#L10-L32")}});
  byText(form,"继续").click();await wait();
  assert.match(warnings.at(-1),/变化/);assert.equal(v.state.doc.toString(),before);
  byText(form,"暂不关联").click();assert.equal(v.state.doc.toString(),before);
  p.order(v,call,{type:"later"});
  assert.equal(api.parseEntries(v.state.doc.toString())[1].status,"todo");
  assert.ok(undo(v));assert.equal(v.state.doc.toString(),before);
});

test("full search edits status, deleted definitions return to pending and retry clears temporary errors",async t=>{
  const {p,open,docs}=setup(t),v=open("Code/Caller.md");
  p.commands.find(c=>c.id==="search-index").callback();await wait();
  document.querySelector('[title="修改分析状态 · d_move()"]').click();await wait();
  document.querySelector('.co-status-modal [data-value="done"]').click();await wait();
  assert.equal(api.parseEntries(v.state.doc.toString())[0].status,"done");
  const read=p.app.vault.cachedRead;p.index.clear();
  p.app.vault.cachedRead=()=>Promise.reject(Error("unavailable"));
  const call=async()=> (await p.index.refresh()).nodes.find(n=>n.entry.id==="co-call");
  assert.equal((await call()).linkError,"读取失败");
  p.app.vault.cachedRead=read;assert.equal((await call()).linkError,undefined);
  docs.delete("Def.md");assert.equal((await call()).linkError,"目标缺失");
});

test("fragment reverse lookup separates prose from occurrences and refuses pasted duplicate IDs",async t=>{
  const {open,p}=setup(t),v=open("Def.md");
  const link="[[Def#^co-lock]]",flow=["<!-- co-ref flow v=2 id=f -->","- "+link+" <!-- co-step id=a -->",
    "  > "+link,"<!-- /co-ref -->"].join("\n");
  const target=open("Topic.md",flow+"\n"+flow);
  p.references(v,api.parseEntries(def)[1]);await wait(100);
  const results=[...document.querySelectorAll(".co-link-location")];
  assert.equal(results.length,4);
  assert.equal(results.filter(b=>b.disabled).length,2);
  assert.equal(results.filter(b=>b.textContent.includes("正文链接")).length,2);
  assert.ok((await p.index.refresh()).flows.every(f=>/ID 重复/.test(f.conflict)));
  assert.equal(target.state.doc.toString(),flow+"\n"+flow);
});
