const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const {api,undo,window}=require("./host.cjs"),{setup,wait,byText}=require("./reference-fixture.cjs");
const doc=fs.readFileSync("tests/fixtures/format-1/lifecycle.md","utf8");
const path="VFS-Call-Chain.md",source=fs.readFileSync("tests/fixtures/mixed-vfs/"+path,"utf8");
const parse=text=>api.parseReferences(text)[0];
test("seven steps keep life separate through adjacent and same-step edits, moves, CRLF and examples",()=>{
 for(const sep of ["\n","\r\n"]){
  const text=doc.replaceAll("\n",sep),b=parse(text),ctx=b.links[5].context;
  assert.equal(b.links.length,7);assert.equal(ctx.life.records[0].alias,"父目录项");
  assert(!ctx.markdown.includes("co-life"));
  for(const i of [4,5]){
   const next=api.applyText(text,[api.flowContextChange(text,b,i,"改写")]);
   assert.equal(parse(next).links[5].context.life.raw,ctx.life.raw);
  }
  const d=new api.FlowDraft(text,b,new api.ReferenceCatalog({},[]),"A.md");
  d.move(5,-1);d.move(4,1);assert.equal(api.applyText(text,[d.change()]),text);
  const fenced="~~~\n"+ctx.life.raw+"\n~~~";
  assert.equal(api.readLife(fenced).markdown,fenced);
  for(const prefix of [ctx.life.raw.replace("v=1","v=2"),ctx.life.raw+"\n"+ctx.life.raw,"<!-- co-life v=1 %xx -->"])assert(api.readLife(prefix).error);
 }
});
test("qualified access pins operation, object, declaration, source and line, rejects ambiguity and migration",()=>{
 const nodes=api.parseEntries(source).map(entry=>({entry,path})),cat=new api.ReferenceCatalog({},nodes);
 const link=parse(doc).links[5],life=link.context.life.records[0],node=cat.lookup(link.link,"Topic.md");
 const [row]=cat.accesses(node);
 assert.equal(api.matchLife(life,[row]),row);
 assert(!api.matchLife(life,[row,row]));
 for(const key of ["object","operation","qualified","source","line","declaration"])assert(!api.matchLife({...life,[key]:"changed"},[row]));
 const rows=["释放","写入"].map(operation=>({...row,access:{...row.access,operation}}));
 assert.equal(api.matchLife({...life,operation:"释放"},rows),rows[0]);
 const second={...row,access:{...row.access,qualified:"dentry.d_inode"}};
 assert.equal(api.matchLife(life,[second,row]),row);
});
test("per-occurrence objects stay local, same expression can mean distinct objects, aliased expressions share one column",()=>{
 const seq=parse(fs.readFileSync("tests/fixtures/mixed-vfs/VFS-Sequence.md","utf8"));
 const summary=parse(fs.readFileSync("tests/fixtures/mixed-vfs/VFS-Summary.md","utf8"));
 const all=b=>b.links.flatMap(l=>l.context?.life?.records||[]);
 assert.deepEqual(all(seq).map(r=>r.alias),["候选子项","父目录项","被移动项"]);
 assert.equal(all(seq)[2].category,"待验证");
 assert(!all(summary).some(r=>r.alias==="父目录项"));
 const [r]=all(seq);
 assert.equal(api.readLife(api.encodeLife([{...r,object:"p"},r])).records.length,2);
});
test("remove only this occurrence and undo once",async t=>{
 const {open,docs}=setup(t);docs.set(path,source);
 const v=open("Topic.md",doc);await wait();
 v.dom.querySelectorAll(".co-ref-annotate")[5].click();
 const modal=document.querySelector(".co-flow-context-modal");
 byText(modal,"解除对象记录").click();byText(modal,"保存").click();await wait();
 assert(!v.state.doc.toString().includes("co-life"));assert(undo(v));assert.equal(v.state.doc.toString(),doc);
});
test("two topics and repeated steps own different aliases, removing one record leaves the others intact",()=>{
 const b=parse(doc),[record]=b.links[5].context.life.records;
 const make=(text,i,alias)=>api.applyText(text,[api.flowContextChange(text,parse(text),i,parse(text).links[i].context.markdown,[{...record,alias}])]);
 const summary=make(fs.readFileSync("tests/fixtures/mixed-vfs/VFS-Summary.md","utf8"),2,"RCU 父项");
 const link=b.links[5],piece=doc.slice(link.from-6,link.context.to).replace(/co-step id=[\w-]+/,"co-step id=another");
 const copy=make(doc.slice(0,link.context.to)+"\n"+piece+doc.slice(link.context.to),6,"另一次查找");
 assert.equal(parse(copy).links[5].context.life.records[0].alias,"父目录项");
 assert.equal(parse(copy).links[6].context.life.records[0].alias,"另一次查找");
 assert.equal(parse(summary).links[2].context.life.records[0].alias,"RCU 父项");
});
test("a divergent second window cannot remove the only marked step or overwrite a draft",async t=>{
 const {open,docs}=setup(t);docs.set(path,source);
 const v=open("Topic.md",doc);await wait(60);
 v.dom.querySelectorAll(".co-ref-annotate")[5].click();
 const modal=document.querySelector(".co-flow-context-modal");
 modal.querySelector("textarea").value="保留草稿";
 open("Topic.md",doc+"\n另一处变更");byText(modal,"保存").click();await wait(60);
 assert.equal(v.state.doc.toString(),doc);assert.equal(modal.querySelector("textarea").value,"保留草稿");
 byText(modal,"取消").click();
 byText(v.dom,"编辑步骤").click();
 const editor=document.querySelector(".co-flow-editor");
 byText(editor.querySelectorAll(".co-excerpt-row")[5],"移除").click();
 byText(editor,"仅移除本步").click();byText(editor,"保存步骤").click();await wait(60);
 assert(editor.isConnected);assert.equal(v.state.doc.toString(),doc);
 assert.equal(editor.querySelectorAll(".co-excerpt-row").length,6);
 byText(editor,"取消").click();
});
test("life diagnostics distinguish ambiguous, absent, changed and unreadable evidence",()=>{
 const nodes=api.parseEntries(source).map(entry=>({entry,path})),cat=new api.ReferenceCatalog({},nodes);
 const l=parse(doc).links[5],r=l.context.life.records[0],n=cat.lookup(l.link,"T.md"),[a]=cat.accesses(n);
 assert.match(api.lifeProblem(r,n,[a,a]),/不唯一/);
 assert.match(api.lifeProblem(r,n,[]),/不存在/);
 assert.match(api.lifeProblem({...r,object:"new"},n,[a]),/证据.*变化/);
 assert.match(api.lifeProblem(r,n,[{...a,error:"声明读取失败"}]),/读取失败/);
});
test("resize into a real ordered list, filter, return to table and reopen the source step read-only",async t=>{
 const {open,docs}=setup(t);docs.set(path,source);
 const raw=fs.readFileSync("tests/fixtures/mixed-vfs/VFS-Sequence.md","utf8"),v=open("Topic.md",raw);
 const previous=global.ResizeObserver;
 let resize;global.ResizeObserver=class{constructor(f){this.f=f} observe(el){if(el.classList.contains("co-lifetime"))resize=this.f}disconnect(){}};
 t.after(()=>global.ResizeObserver=previous);
 await wait();byText(v.dom,"按对象查看").click();await wait();
 const root=document.querySelector(".co-lifetime"),filter=root.querySelector("select");
 assert.equal(root.querySelectorAll("thead th").length,4);
 let width=420;Object.defineProperty(root,"clientWidth",{get:()=>width});resize();
 assert(!root.querySelector("table"));assert(root.querySelector("ol"));assert.equal(filter.value,"候选子项");
 filter.value="父目录项";filter.dispatchEvent(new window.Event("change"));
 const item=root.querySelector("li");assert.match(item.textContent,/6 ·/);assert.match(item.textContent,/父目录项/);
 for(const name of ["L1678","dentry.d_seq","来源步骤"])assert(byText(item,name),name);
 filter.value="";filter.dispatchEvent(new window.Event("change"));
 assert.deepEqual([...root.querySelectorAll("li")].map(x=>x.value),[5,6,7]);
 width=860;resize();assert.equal(root.querySelectorAll("thead th").length,4);
 byText(root,"来源步骤").click();await wait();assert(!root.isConnected);assert.equal(v.state.doc.toString(),raw);
});
test("stale life pin cannot silently discard alias edits, ordinary annotation preserves the marker",async t=>{
 const {open,docs}=setup(t);docs.set(path,source.replace("校验 `parent`","校验 `other`"));
 const v=open("Topic.md",doc);await wait();v.dom.querySelectorAll(".co-ref-annotate")[5].click();
 const m=document.querySelector(".co-flow-context-modal"),alias=m.querySelector(".co-life-record input");
 alias.value="未复核的别名";byText(m,"保存").click();await wait();assert(m.isConnected);assert.equal(alias.value,"未复核的别名");
 alias.value="父目录项";m.querySelector("textarea").value="ordinary";byText(m,"保存").click();await wait();
 const ctx=parse(v.state.doc.toString()).links[5].context;assert.equal(ctx.markdown,"ordinary");assert.equal(ctx.life.raw,parse(doc).links[5].context.life.raw);
});
