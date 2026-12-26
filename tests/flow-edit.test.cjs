const test=require("node:test"),assert=require("node:assert/strict");
const {api,undo,warnings}=require("./host.cjs");
const {setup,link,source,byText,wait}=require("./reference-fixture.cjs");
const text=["前文","<!-- co-ref flow v=1 -->","- > 引言","- "+link,"  > 说明 A",
  "  - [[Def#^co-def|子项]]","    > - 保留","    > ~~~c","    > int x;","    > ~~~",
  "- "+link,"  > 说明 B","<!-- /co-ref -->","后文 "+link+"<!-- co-ref inline v=1 -->"].join("\n");
const modal=()=>document.querySelector(".co-flow-editor");
const click=s=>byText(modal(),s).click();
const row=(i,s)=>byText(modal().querySelectorAll(".co-excerpt-row")[i],s).click();
async function edit(v){
  await wait();byText(v.dom,"编辑步骤").click();await wait();
}
test("repeated links move with their own quotes and child steps, insert after subtree, undo once",async t=>{
  const {p,open,docs}=setup(t),v=open("Topic.md",text);
  const {nodes}=await p.index.refresh(v);
  p.basket.toggle(nodes[0]);p.basket.toggle(nodes[1]);
  await edit(v);row(2,"上移");row(1,"从篮中插入");await wait();
  assert.equal(v.state.doc.toString(),text);
  click("保存步骤");await wait();
  const written=v.state.doc.toString(),[r,other]=api.parseReferences(written);
  assert.deepEqual(r.links.map(l=>l.depth),[0,0,1,0,1]);
  assert.deepEqual(r.links.map(l=>l.context?.markdown),["说明 B","说明 A","- 保留\n~~~c\nint x;\n~~~",undefined,undefined]);
  assert.equal(r.context.markdown,"引言");assert.equal(other.kind,"inline");
  assert.ok(written.endsWith(text.slice(text.indexOf("后文"))));
  assert.equal(docs.get("Code/Caller.md"),source);assert.equal(p.basket.size,2);
  assert.ok(undo(v));assert.equal(v.state.doc.toString(),text);
});
test("remove only promotes descendants, subtree removal never leaves an empty flow and cancel discards edits",async t=>{
  const {open}=setup(t),v=open("Topic.md",text);
  await edit(v);row(0,"移除");click("移除整组");
  assert.equal(modal().querySelectorAll(".co-excerpt-row").length,1);
  assert.ok(byText(modal(),"移除").disabled);
  click("取消");assert.equal(v.state.doc.toString(),text);
  await edit(v);row(0,"移除");click("仅移除本步");click("保存步骤");await wait();
  const [r]=api.parseReferences(v.state.doc.toString());
  assert.deepEqual(r.links.map(l=>l.depth),[0,0]);assert.match(r.links[0].context.markdown,/int x;/);
  assert.equal(r.links[1].context.markdown,"说明 B");
});
test("stale basket, source and destination cannot overwrite summary",async t=>{
  const {p,open}=setup(t),d=open("Code/Caller.md"),v=open("Topic.md",text);
  const {nodes}=await p.index.refresh(v);p.basket.toggle(nodes[0]);
  for(const kind of ["basket","source","destination"]){
    await edit(v);row(0,"从篮中插入");await wait();
    if(kind==="basket")p.basket.toggle(nodes[1]);
    else if(kind==="source")d.dispatch({changes:{from:0,to:d.state.doc.length,insert:"gone"}});
    else v.dispatch({changes:{from:0,insert:"other\n"}});
    const before=v.state.doc.toString();
    click("保存步骤");await wait();
    assert.ok(modal());assert.match(warnings.at(-1),/变化|失效|删除/);assert.equal(v.state.doc.toString(),before);
    click("取消");if(kind==="source")undo(d);
  }
});
test("draft preserves CRLF, intro, aliases and nested markdown through a down/up round trip",()=>{
  const raw=text.replaceAll("\n","\r\n");
  const [block]=api.parseReferences(raw);
  const draft=new api.FlowDraft(raw,block,new api.ReferenceCatalog({},[]),"Topic.md");
  assert.equal(draft.move(0,1),1);
  const next=api.applyText(raw,[draft.change()]);
  assert.ok(!next.replaceAll("\r\n","").includes("\n"));
  assert.equal(api.parseReferences(next)[0].links[0].context.markdown,"说明 B");
  draft.move(1,-1);assert.equal(api.applyText(raw,[draft.change()]),raw);
});
