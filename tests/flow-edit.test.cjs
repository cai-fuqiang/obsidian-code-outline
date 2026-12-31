const test=require("node:test"),assert=require("node:assert/strict");
const {api,undo,warnings}=require("./host.cjs");
const {setup,link,source,byText,wait}=require("./reference-fixture.cjs");
const text=["前文","<!-- co-ref flow v=2 id=flow-test -->","- > 引言","- "+link+" <!-- co-step id=s1 -->","  > 说明 A",
  "  - [[Def#^co-def|子项]] <!-- co-step id=s2 -->","    > - 保留","    > ~~~c","    > int x;","    > ~~~",
  "- "+link+" <!-- co-step id=s3 -->","  > 说明 B","<!-- /co-ref -->","后文 "+link+"<!-- co-ref inline v=1 -->"].join("\n");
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

test("a/b/c repeat, independent edits, indent, reload, move and delete with stable IDs",async t=>{
  const {p,open}=setup(t);
  const catalog=new api.ReferenceCatalog(p.app,(await p.index.refresh()).nodes);
  const def=catalog.locate("Def.md","co-def"),call=catalog.locate("Code/Caller.md","co-call");
  let raw=api.flowText([{node:call,depth:0},{node:def,depth:1}]);
  const read=()=>api.parseReferences(raw)[0],draft=()=>new api.FlowDraft(raw,read(),catalog,"Steps.md");
  let d=draft();
  for(let i=0;i<2;i++){
    const next=d.repeat(0);d.insert(next,"child",d.rows[1].link,d.rows[1].title);
  }
  raw=api.applyText(raw,[d.change()]);
  for(const [i,letter] of [..."abc"].entries())raw=api.applyText(raw,[api.flowContextChange(raw,read(),2*i+1,letter)]);
  const ids=read().links.map(l=>l.id);
  assert.equal(new Set(ids).size,6);
  d=draft();d.indent(2,1);d.indent(2,-1);d.move(4,-1);
  raw=api.applyText(raw,[d.change()]);
  assert.deepEqual(read().links.map(l=>l.context?.markdown).filter(Boolean),["a","c","b"]);
  assert.equal(read().links[3].id,ids[5]);
  const view=open("Steps.md",raw);
  await edit(view);row(2,"移除");click("移除整组");click("保存步骤");await wait();
  assert.deepEqual(api.parseReferences(view.state.doc.toString())[0].links.map(l=>l.id),[...ids.slice(0,4)]);
  assert(undo(view));assert.equal(view.state.doc.toString(),raw);
  d=draft();d.replace(3,call,"Code/Caller#^co-call");
  const updated=api.parseReferences(api.applyText(raw,[d.change()]))[0];
  assert.equal(updated.links[3].id,ids[5]);assert.equal(updated.links[3].context.markdown,"c");
});

test("append only to the chosen flow, reject duplicate IDs and retain unrelated text",async t=>{
  const {p}=setup(t);
  const node=(await p.index.refresh()).nodes[0],step={node,depth:0,target:"Code/Caller#^co-move"};
  const first=api.flowText([step]),second=api.copyFlow(first);
  const raw=first+"\n\n## 另一条\n"+second+"\n\n正文";
  const id=api.parseReferences(raw)[1].id;
  const {next}=api.appendSteps(raw,id,[step],"","");
  assert(next.startsWith(first+"\n"));assert(next.endsWith("\n\n正文"));
  assert.deepEqual(api.parseReferences(next).map(b=>b.links.length),[1,2]);
  assert.throws(()=>api.appendSteps(raw+"\n"+second,id,[step],"",""),/冲突/);
});

async function flowArchive(t){
 const {p,open,docs}=setup(t),v=open("Topic.md",text);
 const {host,window,auditFixture}=require("./host.cjs"),{ref,lines,path}=auditFixture();
 host.requestUrl=async()=>({status:200,text:lines.join("\n")});
 p.app.vault.process=async(f,fn)=>docs.set(f.path,fn(docs.get(f.path)));
 await edit(v);row(0,"归档源码并后插");await wait();
 const save=async(n,again=false)=>{
   const form=document.querySelector(".co-node-editor"),url=form.querySelector(".co-editor-source input");
   url.value=ref(n).url;url.dispatchEvent(new window.Event("input"));form.querySelector(".co-archive-refresh").click();await wait();
   byText(form,again?"保存并继续":"保存").click();await wait();
   if(again){
     // The continuation opens on the next event-loop turn after the archive write.
     const end=Date.now()+3000;
     while(!document.querySelector(".co-node-editor")&&Date.now()<end)await wait(10);
     assert.ok(document.querySelector(".co-node-editor"),String(warnings.at(-1)));
   }
 };
 await save(2,true);
 return {v,docs,path,save};
}
test("archive twice after a flow subtree keeps order and one flow undo",async t=>{
 const {v,docs,path,save}=await flowArchive(t);
 await save(3);assert.equal(v.state.doc.toString(),text);
 click("保存步骤");await wait();
 const entries=api.parseEntries(docs.get(path));assert.equal(entries.length,3);
 const links=api.parseReferences(v.state.doc.toString())[0].links;
 assert.deepEqual(links.map(l=>l.link.split("#^")[1]),["co-call","co-def",entries[1].id,entries[2].id,"co-call"]);
 assert.equal(links.at(-1).context.markdown,"说明 B");assert(undo(v));assert.equal(v.state.doc.toString(),text);
 assert.equal(api.parseEntries(docs.get(path)).length,3);
});
test("closed flow cannot receive or silently archive another continued step",async t=>{
 const {v,docs,path,save}=await flowArchive(t);
 click("取消");const before=docs.get(path);await save(3);
 assert.equal(docs.get(path),before);assert.equal(v.state.doc.toString(),text);assert.match(String(warnings.at(-1)),/流程/);
});
