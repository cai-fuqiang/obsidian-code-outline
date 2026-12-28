const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const {api,host,mount,window,warnings,undo,tick}=require("./host.cjs");
const {OutlineTree,parseEntries,parseRef}=api;
const marker="<!-- code-outline format=1 -->";
const base="https://github.com/torvalds/linux/blob/"+"f".repeat(40)+"/fs/namei.c#L";
const item=(id,body="note")=>"- [walk()]("+base+"1-L9) "+body+" ^co-"+id;
const value={ref:parseRef(base+"1-L9"),title:"walk()",note:"note",detail:"",lineNotes:new Map(),parentId:""};
const gap=from=>({from,to:from,text:""});
function apply(text,changes) {
  for(const {from,to,insert} of changes.slice().reverse())text=text.slice(0,from)+insert+text.slice(to);
  return text;
}
function edit(tree,n,patch={}) {
  return apply(tree.text,tree.edit(n,{...n.entry,parentId:n.parent?.entry.id||"",...patch}));
}
function setup(t,text) {
  host.requestUrl=async()=>({status:200,text:"x;\n".repeat(10)});
  const p=new api.Plugin();p.onload();const v=mount(text,p.extension);
  p.active={editor:{cm:v},getMode:()=>"source"};
  t.after(()=>{v.destroy();p.onunload();document.querySelectorAll(".co-modal").forEach(el=>el.remove())});
  return {v,command:id=>p.commands.find(c=>c.id===id).callback()};
}
for(const [tag,count] of [["0.1.0",19],["0.1.6",4],["0.3.1",13]]) {
  test("historical "+tag+" opens and round-trips without migration",t=>{
    const source=fs.readFileSync("tests/fixtures/format-1/"+tag+".md","utf8");
    const {v}=setup(t,source);
    assert.equal(v.state.doc.toString(),source);
    const tree=new OutlineTree(source);
    assert.equal(tree.nodes.length,count);
    for(const node of tree.nodes)assert.equal(edit(tree,node),source);
    const first=tree.nodes[0];
    const next=new OutlineTree(edit(tree,first,{note:"edited"}));
    assert.equal(edit(next,next.nodes[0],{note:first.entry.note}),source);
  });
}
test("only new outlines receive a marker and deletion removes only the matching marker",()=>{
  let tree=new OutlineTree("");
  const text=apply("",tree.add(value,"co-a",gap(0)));
  assert.equal(text,marker+"\n## walk()\n"+item("a"));
  tree=new OutlineTree(text);
  const two=apply(text,tree.add({...value,parentId:"co-a"},"co-b",gap(0),tree.nodes[0]));
  assert.equal(two,text+"\n  "+item("b"));
  tree=new OutlineTree(two);
  assert.equal(apply(two,tree.remove(tree.nodes[0],false)),marker+"\n## walk()\n"+item("b"));
  assert.equal(apply(two,tree.remove(tree.nodes[0],true)),"");
  const legacy=new OutlineTree(item("old"));
  const separate=apply(legacy.text,legacy.add(value,"co-new",gap(0),legacy.nodes[0],true));
  assert.equal(separate,legacy.text+"\n\n"+marker+"\n## walk()\n"+item("new")+"\n\n");
  const merged=apply(legacy.text,legacy.add(value,"co-b",gap(0),legacy.nodes[0]));
  assert.equal(merged,legacy.text+"\n"+item("b"));
});
test("unknown/malformed versions stay native including children and details, neighboring outlines remain editable",()=>{
  for(const tag of ["format=2","format=0","format=1.5","format=foo","format=","format=1 extra","future","format=1 bad"]) {
    const future=["<!-- code-outline "+tag+" -->","",item("a"),"  <!-- co-detail -->","  content","","  more","  <!-- /co-detail -->","  "+item("b"),item("c")].join("\n");
    const text=[item("old"),future,marker+"\n"+item("ok")].join("\n\n");
    const tree=new OutlineTree(text);
    assert.deepEqual(tree.nodes.map(n=>n.entry.id),["co-old","co-ok"],tag);
    assert.equal(edit(tree,tree.nodes[1],{note:"new"}),text.replace("note ^co-ok","new ^co-ok"));
    const pos=text.indexOf(item("b"));
    assert.throws(()=>tree.add(value,"co-x",{from:pos,to:pos+item("b").length,text:item("b")}),/格式/);
  }
});
test("version detection skips fenced examples, properties and detail literals",()=>{
  const fake="<!-- code-outline format=42 -->";
  const text=["---",fake,"---","~~~md",fake,item("fake"),"~~~",item("old"),"  <!-- co-detail -->","  "+fake,"  <!-- /co-detail -->",item("ok")].join("\n");
  assert.deepEqual(parseEntries(text).map(e=>e.id),["co-old","co-ok"]);
});
test("editing fields preserves unrecognized metadata, formatting, native links and block IDs",()=>{
  const extra="<!-- co-priority high -->",more="<!-- co-extra  a=1 b=2 -->";
  const text=item("x","**hello**  <!-- co-style red star --> "+more+" <!-- co-type call --> [[#^co-y|函数定义]] "+extra)
    .replace("- [","+   [").replace(" ^co-x","    ^co-x  ");
  const tree=new OutlineTree(text),n=tree.nodes[0];
  assert.equal(n.entry.note,"**hello**");
  assert.equal(n.entry.kind,"call");assert.equal(n.entry.target,"#^co-y");
  assert.equal(n.entry.style.icon,"star");
  assert.equal(edit(tree,n,{note:"简注"}),text.replace("**hello**","简注"));
  const changed=edit(tree,n,{kind:"flow",target:undefined,note:"简注"});
  assert(changed.includes(more));assert(changed.includes(extra));assert(!changed.includes("函数定义"));
  assert.equal(parseEntries(changed)[0].kind,"flow");
});
test("unsupported values of reserved metadata cannot be silently overwritten",()=>{
  for(const meta of ["<!-- co-type loop -->","<!-- co-style gold flag -->","<!-- co-type flow --> <!-- co-type call -->","<!-- co-type call "]) {
    const source=item("x","original "+meta);
    const tree=new OutlineTree(source);
    assert.throws(()=>edit(tree,tree.nodes[0],{note:"new"}),/元数据|格式/);
  }
});
test("unsupported outline has no plugin widgets or write commands, format check reports its location",t=>{
  const text=["<!-- code-outline format=9 -->",item("a"),"  "+item("b"),"",item("ok")].join("\n");
  const {v,command}=setup(t,text);
  assert.equal(v.dom.querySelectorAll(".co-entry").length,1);
  v.dispatch({selection:{anchor:text.indexOf(item("b"))}});
  for(const id of ["add-source","new-outline"]) {
    command(id);assert(!document.querySelector(".co-modal"));assert.match(warnings.at(-1),/格式/);
  }
  command("check-format");assert.match(warnings.at(-1),/9/);assert.match(warnings.at(-1),/第 1 行/);
  assert.equal(v.state.doc.toString(),text);
});
test("paste creates one marker, undo reverts the whole operation",async t=>{
  const {v}=setup(t,"");
  const ev=new window.Event("paste",{bubbles:true,cancelable:true});
  Object.defineProperty(ev,"clipboardData",{value:{getData:()=>base+"1-L9"}});
  v.contentDOM.dispatchEvent(ev);await tick();
  document.querySelector(".co-modal .mod-cta").click();
  assert(v.state.doc.toString().startsWith(marker+"\n## "));
  assert(undo(v));assert.equal(v.state.doc.toString(),"");
});

test("new marker is only visible in Markdown, previous mixed-version list never changes",t=>{
  const unknown="<!-- code-outline format=27 -->\n"+item("future")+"\n  "+item("next");
  const text=unknown+"\n\n"+marker+"\n"+item("known","**note** <!-- co-priority high -->");
  const {v,command}=setup(t,text);
  assert.match(v.dom.querySelector(".co-format-warning").textContent,/27/);
  assert(!v.dom.textContent.includes(marker));
  v.dom.querySelector('[title="Markdown"]').click();
  assert(v.dom.querySelector(".co-markdown").textContent.startsWith(marker));
  v.dom.querySelector('[title="大纲"]').click();
  v.dom.querySelector('[title="编辑节点"]').click();
  document.querySelectorAll(".co-modal input")[2].value="new";
  document.querySelector(".co-modal .mod-cta").click();
  assert.equal(v.state.doc.toString(),text.replace("**note**","new"));
  command("check-format");
  assert.match(warnings.at(-1),/Format 1 大纲 1 个，其中未标记 0 个/);
  assert(undo(v));assert.equal(v.state.doc.toString(),text);
});

test("conflicting format declarations stay protected, even when the last declaration says 1",()=>{
  const text="<!-- code-outline format=3 -->\n\n"+marker+"\n"+item("a")+"\n\n"+item("b");
  assert.deepEqual(parseEntries(text).map(n=>n.id),["co-b"]);
  const tree=new OutlineTree(text);
  assert.throws(()=>tree.verifyProtected(new OutlineTree(text.replace("note","changed"))),/未知格式/);
});
test("a marked block retains its identity across splitting, moving and removing nodes",()=>{
  const extension="<!-- co-extra mode=debug -->";
  const text=[marker,item("a","A "+extension),item("b"),"",marker,item("c")].join("\n");
  let tree=new OutlineTree(text),i=0;
  const split=tree.split(tree.nodes[0],{mode:"split",ref:parseRef(base+"3-L7"),title:"mid",note:"M"},()=>"co-part"+(++i));
  const result=apply(text,split.changes);
  assert.equal(result.split(extension).length,2);
  assert.equal(result.split(marker).length,3);
  tree=new OutlineTree(result);
  assert.deepEqual(tree.byId.get("co-a").entry.unknownMetadata,[extension]);
  const moved=edit(tree,tree.byId.get("co-a"),{parentId:"co-b"});
  assert.equal(moved.split(marker).length,3);
  assert(moved.endsWith(marker+"\n"+item("c")));
  tree=new OutlineTree(moved);
  assert.equal(tree.byId.get("co-a").parent.entry.id,"co-b");
  assert.deepEqual(tree.byId.get("co-a").entry.unknownMetadata,[extension]);
  assert.equal(apply(moved,tree.remove(tree.byId.get("co-c"),true)),moved.slice(0,moved.lastIndexOf(marker)-1));
});

test("editing an annotation or detail preserves unrelated bullets, links, spaces and metadata",()=>{
  const l3="  +   [L3]("+base+"3) 💬 keep  ";
  const l5="  - [L5]("+base+"5) 💬 change";
  const text=[marker,item("a","old <!-- co-extra A -->"),"  * legacy",l3,l5].join("\n");
  const tree=new OutlineTree(text),n=tree.nodes[0];
  const lineNotes=new Map(n.entry.lineNotes);lineNotes.set(5,"new");
  assert.equal(edit(tree,n,{lineNotes}),text.replace("💬 change","💬 new"));
  const detail=edit(tree,n,{detail:"[[Dentry]]"});
  assert(detail.endsWith(l3+"\n"+l5));
  assert.equal(parseEntries(detail)[0].detail,"[[Dentry]]");
  for(const broken of [text+"\n"+l3,item("a")+"\n  <!-- co-detail -->\n  unclosed"]) {
    const unsafe=new OutlineTree(broken);
    assert.throws(()=>unsafe.remove(unsafe.nodes[0],true),/元数据/);
  }
});

test("adding at the end of prose starts a fresh block even right below another node",()=>{
  const text=item("old")+"\n正文";
  const tree=new OutlineTree(text);
  const result=apply(text,tree.add(value,"co-new",{from:text.length-2,to:text.length,text:"正文"}));
  assert.equal(result,text+"\n"+marker+"\n## walk()\n"+item("new"));
});

test("creating a named outline, renaming while folded, cancelling and undo are scoped to its own heading",async t=>{
  const first=marker+"\n## 路径查找\n"+item("old");
  const text=first+"\n\n## 用户笔记\n这里是正文。";
  const {v}=setup(t,text);
  const titles=()=>[...v.dom.querySelectorAll(".co-outline-title")].map(n=>n.textContent);
  const second=()=>v.dom.querySelectorAll(".co-toolbar")[1];
  v.dom.querySelector(".co-new-outline").click();
  const [url,title]=document.querySelectorAll(".co-modal input");
  url.value=base+"1-L9";title.value="lookup_fast()";
  title.dispatchEvent(new window.Event("input"));
  document.querySelector(".co-outline-input").value="缓存检查";
  document.querySelector(".co-modal .mod-cta").click();await tick();
  assert.deepEqual(titles(),["路径查找","缓存检查"]);
  const added=v.state.doc.toString();
  assert.equal(added.split(marker).length,3);
  assert(added.includes(marker+"\n## 缓存检查\n- [lookup_fast()]"));
  second().querySelector(".co-group-toggle").click();
  second().querySelector(".co-rename-outline").click();
  document.querySelector(".co-title-modal input").value="RCU 快速路径";
  document.querySelector(".co-title-modal .mod-cta").click();
  assert(!document.querySelector(".co-title-modal"));
  assert.equal(v.state.doc.toString(),added.replace("## 缓存检查","## RCU 快速路径"));
  assert.deepEqual(titles(),["路径查找","RCU 快速路径"]);
  assert.equal(second().querySelector(".co-group-toggle").getAttribute("aria-expanded"),"false");
  second().querySelector(".co-outline-title").dispatchEvent(new window.MouseEvent("dblclick",{bubbles:true}));
  document.querySelector(".co-title-modal input").value="未保存";
  document.querySelector(".co-title-modal button").click();
  assert.deepEqual(titles(),["路径查找","RCU 快速路径"]);
  assert(undo(v));assert.equal(v.state.doc.toString(),added);
  assert(undo(v));assert.equal(v.state.doc.toString(),text);
});

test("only the heading belonging to the marker changes; surrounding Markdown and block IDs survive",()=>{
  const prose="## 笔记自己的标题\n\n";
  const initial=prose+item("x");
  const tree=new OutlineTree(initial);
  const text=apply(initial,tree.renameOutline(tree.nodes[0],"重验证分支"));
  assert.equal(text,prose+marker+"\n## 重验证分支\n"+item("x"));
  const updated=new OutlineTree(text);
  assert.equal(edit(updated,updated.nodes[0],{title:"d_revalidate()"}),text.replace("[walk()]","[d_revalidate()]"));
  assert.throws(()=>updated.renameOutline(updated.nodes[0],"  "),/标题/);
  assert.throws(()=>updated.renameOutline(updated.nodes[0],"a\nb"),/标题/);
});

test("format report locates duplicate IDs and protects their entire outline without locking unrelated lists",()=>{
  const doc=[item("root"),"  "+item("child"),"","^co-child","",item("other"),"","~~~",item("other"),"~~~"].join("\n");
  const tree=new OutlineTree(doc);
  assert.match(tree.formatReport(),/重复块 ID.*co-child.*2、4/);
  assert.throws(()=>tree.remove(tree.byId.get("co-root"),true),/重复块 ID/);
  assert.throws(()=>edit(tree,tree.byId.get("co-child"),{note:"changed"}),/重复块 ID/);
  assert.equal(edit(tree,tree.byId.get("co-other"),{note:"changed"}),doc.replace("note ^co-other","changed ^co-other"));
});

test("new-outline command on a supported heading allows choosing a node, cancellation and stale edits are safe",t=>{
  const text=[marker,"## 测试",item("one"),item("two")].join("\n");
  const {v,command}=setup(t,text);
  const open=()=>{
    command("new-outline");
    document.querySelector(".co-use-existing").click();
    const panel=document.querySelector(".co-split-outline");
    const select=panel.querySelector("select");select.value="co-two";
    select.dispatchEvent(new window.Event("change"));
    return panel;
  };
  open().querySelector('button[type="button"]').click();
  assert.equal(v.state.doc.toString(),text);
  const panel=open();
  v.dispatch({changes:{from:text.length,insert:"\n\n正文"}});
  panel.querySelector(".mod-cta").click();
  assert.match(warnings.at(-1),/笔记已变化/);
  assert.equal(v.state.doc.toString(),text+"\n\n正文");
});
