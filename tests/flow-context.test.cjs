const test=require("node:test"),assert=require("node:assert/strict");
const {api,undo,warnings}=require("./host.cjs");
const {setup,source,link,byText,wait}=require("./reference-fixture.cjs");
const flow=["<!-- co-ref flow v=2 id=flow-test -->","- "+link+" <!-- co-step id=s1 -->","  - "+link+" <!-- co-step id=s2 -->","<!-- /co-ref -->"].join("\n");
const intro="**主题** 与 [[路径查找]]";
const note=["先看 `dentry`，再查 [[Def#^co-lock|加锁]]。","","- 第一项","- 第二项","> [!note] 注意","> 本次分析","~~~c","return 0;","~~~"].join("\n");
function change(text,index,markdown){
  const [block]=api.parseReferences(text);
  return api.applyText(text,[api.flowContextChange(text,block,index,markdown)]);
}
test("native quotes preserve Markdown, CRLF, repeated links, nested steps and surrounding prose",()=>{
  for(const sep of ["\n","\r\n"]){
    const text=["🍎",flow,"后文"].join("\n").replaceAll("\n",sep);
    const annotated=change(change(change(text,null,intro),0,note),1,"另一处");
    const [r]=api.parseReferences(annotated);
    assert.equal(r.context.markdown,intro);
    assert.equal(r.links[0].context.markdown,note);
    assert.equal(r.links[1].context.markdown,"另一处");
    assert.ok(annotated.includes(sep+"    > 另一处"));
    assert.deepEqual(r.links.map(l=>annotated.slice(l.from,l.to)),[link,link]);
    assert.deepEqual(api.noteReferences(annotated,0,annotated.length),["Code/Caller#^co-call","Code/Caller#^co-call"]);
    assert.equal(api.wikiLinks(annotated).length,4);
    assert.equal(change(change(change(annotated,0,""),null,""),1,""),text);
    assert.throws(()=>change(text,0,"~~~c\n未闭合"));
  }
  for(const line of [" > 错误缩进","    > 错误层级","- > 错误位置","  正文"]){
    assert.deepEqual(api.parseReferences(flow.replace("\n  -", "\n"+line+"\n  -")),[]);
  }
});
test("live preview saves only the selected occurrence, renders in note scope and supports undo, cancel, removal and stale edits",async t=>{
  const {open,docs}=setup(t),v=open("专题/总结.md",flow),other=open("另篇.md",flow);
  await wait();
  const edit=index=>v.dom.querySelectorAll(".co-ref-annotate")[index].click();
  const modal=()=>document.querySelector(".co-flow-context-modal");
  const type=text=>{modal().querySelector("textarea").value=text;};
  const action=name=>byText(modal(),name).click();
  const save=async text=>{type(text);action("保存");await wait();};
  v.dom.querySelector(".co-ref-intro-edit").click();await save(intro);
  assert.equal(v.dom.querySelector(".co-ref-intro").textContent,intro);
  edit(0);type(note);action("预览");
  assert.equal(modal().querySelector(".markdown-rendered").textContent,note);
  action("保存");await wait();
  const [a,b]=v.dom.querySelectorAll(".co-ref-step-body");
  assert.equal(a.querySelector("details").open,false);
  const local=a.querySelector(".co-ref-local");
  assert.equal(local.textContent,note);assert.equal(local.dataset.sourcePath,"专题/总结.md");
  assert.equal(b.querySelector(".co-ref-local"),null);
  assert.equal(other.state.doc.toString(),flow);assert.equal(docs.get("Code/Caller.md"),source);
  edit(0);assert.equal(modal().querySelector("textarea").value,note);
  type("未保存");action("取消");
  assert.equal(local.textContent,note);
  edit(0);await save("修改过");assert.equal(v.dom.querySelector(".co-ref-local").textContent,"修改过");
  edit(0);await save("");assert.equal(v.dom.querySelector(".co-ref-local"),null);
  undo(v);await wait();assert.equal(v.dom.querySelector(".co-ref-local").textContent,"修改过");
  edit(1);v.dispatch({changes:{from:0,insert:"新增段落\n"}});
  await save("不能写错位置");assert.match(warnings.at(-1),/变化/);
  assert.ok(!v.state.doc.toString().includes("不能写错位置"));
  action("取消");
});
test("reading view isolates Markdown lists and links in annotations, keeps broken steps and cleans up",async t=>{
  const {p}=setup(t),children=[],el=document.body.createDiv();
  const text=change(change(flow,null,intro),0,note).replaceAll("Code/Caller","Missing");
  const ul=el.createEl("ul"),lead=ul.createEl("li").createEl("blockquote");
  const add=(parent,href)=>parent.createEl("a",{cls:"internal-link",attr:{"data-href":href}});
  add(lead,"路径查找");
  const item=ul.createEl("li");add(item,"Missing#^co-call");
  const quote=item.createEl("blockquote");
  add(quote,"Def#^co-lock");quote.createEl("ul").createEl("li",{text:"第一项"});
  add(item.createEl("ul").createEl("li"),"Missing#^co-call");
  el.createEl("p",{text:"保留这一段"});
  const ctx={sourcePath:"总结.md",getSectionInfo:()=>({text,lineStart:1,lineEnd:text.split("\n").length-2}),addChild:c=>children.push(c)};
  p.post(el,ctx);await wait();
  assert.equal(el.querySelectorAll(".co-ref-step").length,2);
  assert.equal(el.querySelector(".co-ref-local").textContent,note);
  assert.equal(el.querySelector(".co-ref-intro").textContent,intro);
  assert.equal(el.querySelector(".co-ref-annotate"),null);
  assert.ok(el.textContent.endsWith("保留这一段"));
  for(const child of children)child.onunload();
  assert.equal(p.refs.mounts.size,0);
});
