const test=require("node:test"),assert=require("node:assert/strict");
const {api,host,warnings,undo}=require("./host.cjs");
const {setup,source,def,ref,byText,wait}=require("./reference-fixture.cjs");

test("single references and archive retry cannot detach a supported or future heading",async t=>{
  const {p,open}=setup(t);
  const v=open("Topic.md",""),cmd=p.commands.find(c=>c.id==="insert-reference");
  const node={path:"Def.md",entry:api.parseEntries(def)[0]};
  for(const version of ["1","99","broken"]){
    const text=source.replace("format=1","format="+version).replace("## d_move\n","\n## d_move\n\n");
    v.dispatch({changes:{from:0,to:v.state.doc.length,insert:text}});
    for(const pos of [text.indexOf("\n##"),text.indexOf("\n- ["),text.indexOf("##")+2,text.indexOf("^co-move")]){
      v.dispatch({selection:{anchor:pos}});
      cmd.callback();await wait(5);
      assert.ok(!document.querySelector(".co-index-modal"));
      await assert.rejects(api.retryLink(p.app,node),/正文|空白|大纲/);
      assert.equal(v.state.doc.toString(),text);
    }
  }
  const text="正文\n\n"+source;
  v.dispatch({changes:{from:0,to:v.state.doc.length,insert:text},selection:{anchor:1}});
  for(const action of ["插入节点卡片","普通链接"]){
    cmd.callback();await wait();
    document.querySelector(".co-index-result").click();await wait();
    byText(document,action).click();await wait();
    assert.match(v.state.doc.toString(),/^正\[\[/);
    assert.equal(new api.OutlineTree(v.state.doc.toString()).markers[0].heading.title,"d_move");
    assert.ok(undo(v));assert.equal(v.state.doc.toString(),text);
  }
});

test("standalone IDs guard both sides of a move, while fenced examples never collide",async t=>{
  const {p,docs}=setup(t),choice={source:"Def.md",destination:"Target.md",mode:"move",id:"co-def"};
  const plan=()=>api.planTransfer(docs,choice,p.transfers.resolve,()=>"co-fresh");
  docs.set("Target.md","- list\n\n^co-def\n\n[[#^co-def]]");
  const moved=plan();
  assert.equal(moved.idMap.get("co-def"),"co-fresh");
  const before=new Map(docs),io={read:async p=>docs.get(p),write:async e=>docs.set(e.path,e.after)};
  const result=await api.executeTransfer(moved,io);
  assert.ok(result.ok);assert.match(docs.get("Target.md"),/\[\[#\^co-def\]\]/);
  assert.match(docs.get("Code/Caller.md"),/Target#\^co-fresh/);
  assert.ok((await api.recoverTransfer(result.pending,io)).ok);assert.deepEqual(docs,before);
  docs.set("Def.md",def+"\n\n^co-def");
  assert.throws(plan,/重复块 ID.*Def.md.*3.*7/);
  docs.set("Def.md",def+"\n\n~~~\n例子 ^co-def\n~~~");
  docs.set("Target.md","~~~\n示例 ^co-def\n~~~");
  assert.equal(plan().idMap.get("co-def"),"co-def");
});

test("navigation, link reader and manual binding reject ambiguous targets in either order",async t=>{
  const {p,open}=setup(t);
  host.requestUrl=async()=>({status:200,text:"1\n".repeat(60)});
  const extra="- [another()]("+ref("38-L45")+") <!-- co-type function --> ^co-def";
  const dest=open("Def.md"),v=open("Code/Caller.md"),[root,call]=api.parseEntries(source);
  for(const text of [extra+"\n\n"+def,def+"\n\n"+extra]){
    dest.dispatch({changes:{from:0,to:dest.state.doc.length,insert:text}});
    const reader=p.read(v,root);
    await reader.follow(call);
    assert.ok(reader.view===v);assert.match(warnings.at(-1),/重复.*Def.md/);reader.close();
    p.noteLinks(v);await wait();
    const links=document.querySelector(".co-link-reader");
    assert.match(links.textContent,/重复/);assert.equal(links.querySelector("summary"),null);links.remove();
    p.linkDefinition(v,call);
    const modal=document.querySelector(".co-definition-modal");
    modal.querySelector(".co-definition-input").value="[[Def#^co-def]]";
    byText(modal,"继续").click();await wait();
    assert.ok(modal.isConnected);assert.match(warnings.at(-1),/重复/);
    modal.querySelector(".co-later").click();
  }
});

test("divergent editors never silently replace one another in the vault index or definition lookup",async t=>{
  const {p,open}=setup(t);
  const first=open("Def.md"),second=open("Def.md",def.replace("加锁","未保存")),caller=open("Code/Caller.md");
  const snap=await p.index.refresh(first);
  assert.deepEqual(snap.failed,["Def.md"]);
  assert.equal(snap.nodes.find(n=>n.entry.id==="co-call").linkError,"读取失败");
  const [root,call]=api.parseEntries(source);
  const reader=p.read(caller,root);await reader.follow(call);
  assert.ok(reader.view===caller);assert.match(warnings.at(-1),/多个.*Def.md/);
  second.dispatch({changes:{from:0,to:second.state.doc.length,insert:def}});
  assert.deepEqual((await p.index.refresh()).failed,[]);
  await reader.follow(call);assert.ok(reader.view===first);
  reader.close();
});

test("returning to a renamed title is safe, returning to a duplicated block is blocked",async t=>{
  const {p,open}=setup(t);
  open("Def.md");const v=open("Code/Caller.md"),[root,call]=api.parseEntries(source);
  const r=p.read(v,root);await r.follow(call);
  const back=()=>document.querySelector('.co-reader [title="后退"]').click();
  v.dispatch({changes:{from:v.state.doc.length,insert:"\n\n^co-move"}});
  back();assert.ok(r.view!==v);assert.match(warnings.at(-1),/重复/);
  v.dispatch({changes:{from:0,to:v.state.doc.length,insert:source.replace("[d_move()]","[改名]")}});
  back();assert.ok(r.view===v);assert.equal(r.root.title,"改名");
  r.close();
});
