const test=require("node:test"),assert=require("node:assert/strict");
const {api,host,mount,tick,window,undo,warnings}=require("./host.cjs");
const base="https://github.com/torvalds/linux/blob/"+"f".repeat(40)+"/fs/namei.c#L";
const lines=["static int walk(int x)","{","    /* } */","    if (x) {",'        puts("}");',"        x++;","    }","    return x;","}"];
const item=(id,start,end,depth=0)=>"  ".repeat(depth)+"- ["+id+"]("+base+start+"-L"+end+") ^co-"+id;
const doc=[item("walk",1,9).replace(" ^co-walk"," <!-- co-type function --> ^co-walk"),item("branch",4,7,1)].join("\n");
const q=(s,root=document)=>{const el=root.querySelector(s);assert(el,s);return el};
const click=(s,root)=>q(s,root).click();
function type(el,value){el.value=value;el.dispatchEvent(new window.Event("input",{bubbles:true}))}
function setup(t,text=doc) {
  host.requestUrl=async()=>({status:200,text:lines.join("\n")});
  const plugin=new api.Plugin();plugin.onload();const v=text?mount(text,plugin.extension):require("./host.cjs").archiveEditor(plugin,text,base+1);
  plugin.active={editor:{cm:v},getMode:()=>"source"};
  t.after(()=>{v.destroy();plugin.onunload();document.querySelectorAll(".co-modal,.co-reader").forEach(el=>el.remove())});
  return {v,plugin};
}
test("C scan ignores delimiter literals, skips conditional functions and expands blocks",()=>{
  const scan=api.scanC(lines);
  assert.equal(scan.functionAt(4).close.line,9);
  assert.equal(scan.blockAt(6,6).start,4);
  assert.equal(scan.blockAt(4,7,true).start,1);
  assert.equal(scan.pairAt(4,7).close.line,4);
  assert(!scan.pairAt(3,7));
  for(const l of [['#if X','x++;','#endif'],["#define FOO() 1"],["} /* broken */", "}"]]){
    const modified=api.scanC([...lines.slice(0,2),...l,...lines.slice(2)]);
    if(l[0].startsWith("#"))assert(!modified.functionAt(1));
  }
});
test("pick a whole function from one pasted line; shrink lists child impact",async t=>{
  const {v}=setup(t,"");const paste=new window.Event("paste",{bubbles:true,cancelable:true});
  paste.clipboardData={getData:()=>base+1};v.contentDOM.dispatchEvent(paste);await tick();
  click(".co-select-function");assert.equal(q(".co-modal input").value,base+"1-L9");
  await tick();click(".co-modal .mod-cta");await tick();
  assert.equal(new api.OutlineTree(v.state.doc.toString()).nodes[0].entry.ref.end,9);
  v.dispatch({changes:{from:0,to:v.state.doc.length,insert:doc}});
  click('[title="编辑节点"]');await tick();
  click('.co-modal [data-line="2"] .co-preview-number');
  click(".co-modal .mod-cta");assert(!q(".co-range-confirm").hidden);assert.equal(v.state.doc.toString(),doc);
  assert.match(warnings.at(-1),/子节点/);
  click(".co-range-confirm input");click(".co-modal .mod-cta");assert.match(warnings.at(-1),/跨越/);assert.equal(v.state.doc.toString(),doc);
});
test("search reveals folded matches temporarily; identifier, line, brace and growing selection",async t=>{
  const {v}=setup(t);click(".co-title");await tick();
  click(".co-compact");const row=n=>q('.co-preview-row[data-line="'+n+'"]');
  assert.equal(row(6).hidden,true);
  click('[title="函数内搜索"]');type(q(".co-find"),"x++");
  assert.equal(row(6).hidden,false);assert.equal(q(".co-current").textContent,"x++");
  type(q(".co-find"),":5");assert(row(5).classList.contains("co-target"));
  click('[title="关闭搜索"]');assert(row(6).hidden);
  click(".co-compact");
  const at=(n,col,type)=>{
    const cell=q(".co-preview-text",row(n));document.caretPositionFromPoint=()=>{
      return {offsetNode:cell.firstChild.firstChild||cell.firstChild,offset:col};};
    cell.dispatchEvent(new window.MouseEvent(type,{bubbles:true}));delete document.caretPositionFromPoint;
  };
  at(6,8,"dblclick");assert.equal(v.dom.querySelectorAll(".co-match").length,4);
  click('[title="关闭搜索"]');at(4,7,"click");
  assert.equal(v.dom.querySelectorAll(".co-match").length,2);
  click('[title="选择代码块，再点扩大"]');assert.equal(q(".co-range-label").textContent,"L4–7");
  click('[title="选择代码块，再点扩大"]');assert.equal(q(".co-range-label").textContent,"L1–9");
  assert.equal(v.state.doc.toString(),doc);
});
test("reader range display respects temporary search reveals without changing folds",async t=>{
  const {v}=setup(t);
  click(".co-read");await tick();
  const root=q(".co-reader");
  const act=s=>click(s,root);
  const row=q('.co-preview-row[data-line="6"]',root);
  act(".co-compact");assert(row.hidden);
  act(".co-toggle-ranges");assert(row.hidden);
  act('[title="函数内搜索"]');type(q(".co-find",root),":6");
  assert(!row.hidden);assert(row.classList.contains("co-target"));
  assert(row.querySelector(".co-range-bracket"));
  act(".co-toggle-ranges");assert(row.classList.contains("co-target"));
  act('[title="关闭搜索"]');assert(row.hidden);
  assert.equal(v.state.doc.toString(),doc);
});
test("reader fold preview leaves the current navigation highlight intact",async t=>{
  setup(t,doc+"\n"+item("nested",5,6,2).replace(" ^co-"," <!-- co-style green star --> ^co-"));
  click(".co-read");await tick();
  const root=q(".co-reader");
  click('[data-node="co-branch"] .co-reader-name',root);
  const range=cls=>Array.from(root.querySelectorAll(".co-preview-row."+cls),r=>+r.dataset.line);
  const toggle=q('[data-node="co-nested"] .co-embedded-title',root);
  toggle.dispatchEvent(new window.MouseEvent("mouseover",{bubbles:true}));
  assert.deepEqual(range("co-fold-preview"),[5,6]);
  assert.equal(q(".co-fold-start",root).dataset.color,"green");
  assert.deepEqual(range("co-target"),[4,5,6,7]);
  q(".co-preview-code",root).dispatchEvent(new window.Event("scroll"));
  assert.deepEqual(range("co-fold-preview"),[]);
  assert.deepEqual(range("co-target"),[4,5,6,7]);
  assert(!root.querySelector(".co-fold-anchor,.co-preview-row[data-color]"));
});
test("reader keeps one source, handles bidirectional location, editing and undo without rewriting prose",async t=>{
  const {v,plugin}=setup(t,doc+"\n\nordinary");
  click(".co-read");await tick();
  const root=q(".co-reader");
  const act=s=>click(s,root);
  assert.equal(root.querySelectorAll(".co-preview").length,1);
  act('[data-node="co-branch"] .co-reader-name');
  assert.equal(root.querySelectorAll(".co-target").length,4);
  act('[data-line="6"] .co-preview-number');act(".co-extract");
  assert.equal(q(".co-quick-parent",root).value,"co-branch");
  q(".co-quick-title",root).value="increment";act(".co-quick-save");await tick();
  assert.equal(root.querySelectorAll(".co-reader-item").length,3);
  assert.equal(root.querySelectorAll(".co-preview-row").length,9);
  act('[aria-label="定位子节点 L6"]');assert.match(q(".is-active",root).textContent,/increment/);
  act('[title="编辑 increment"]');
  document.querySelectorAll(".co-modal input")[2].value="==important== `x++`";
  click('[title="蓝色"]');click(".co-modal .mod-cta");await tick();
  assert.match(q(".is-active",root).textContent,/important/);
  assert.equal(q(".co-embedded-note mark",root).textContent,"important");
  assert.equal(q(".co-embedded-note code",root).textContent,"x++");
  assert(v.state.doc.toString().includes("==important== `x++`"));
  assert.equal(q(".is-active",root).dataset.color,"blue");
  act('[title="撤销笔记修改"]');await tick();act('[title="撤销笔记修改"]');await tick();
  assert.equal(v.state.doc.toString(),doc+"\n\nordinary");
  act('[title="退出阅读"]');assert(!document.querySelector(".co-reader"));
  plugin.commands.find(c=>c.id==="function-reader").callback();await tick();
  assert(q(".co-reader .co-preview-code"));
});
function local(t) {
  const entries=new Map();
  const previous=Object.getOwnPropertyDescriptor(window,"localStorage");
  Object.defineProperty(window,"localStorage",{configurable:true,value:{
    getItem:k=>entries.get(k)??null,setItem:(k,v)=>entries.set(k,v)
  }});
  t.after(()=>Object.defineProperty(window,"localStorage",previous));
  return entries;
}
test("navigation history, local resume and stale anchors respect original note and version",async t=>{
  const storage=local(t);
  const {v,plugin}=setup(t,item("other",1,2)+"\n\n"+doc);
  const act=s=>click(".co-reader "+s);
  const open=async()=>{plugin.commands.find(c=>c.id==="resume-reader").callback();await tick()};
  v.scrollDOM.scrollTop=71;
  click('[data-co-id="co-walk"] .co-read');await tick();
  const code=q(".co-reader .co-preview-code");
  code.scrollTop=12;
  assert(q('.co-reader [title="后退"]').disabled);
  act('[data-node="co-branch"] .co-reader-name');
  code.scrollTop=61;
  act('[title="后退"]');
  assert.equal(code.scrollTop,12);
  assert.equal(q(".co-reader .is-active").dataset.node,"co-walk");
  act('[title="前进"]');
  assert.equal(q(".co-reader .is-active").dataset.node,"co-branch");
  assert.equal(code.scrollTop,61);
  q(".co-divider").dispatchEvent(new window.KeyboardEvent("keydown",{key:"ArrowRight"}));
  act(".co-compact");
  act('[title="函数内搜索"]');type(q(".co-reader .co-find"),"x++");
  code.scrollTop=90;code.scrollLeft=15;
  act('[title="退出阅读"]');
  assert.equal(v.scrollDOM.scrollTop,71);
  assert(![...storage.values()].join("").includes("x++"));
  await open();
  assert.equal(q(".co-reader .co-preview-code").scrollTop,90);
  assert.equal(q(".co-reader .co-preview-code").scrollLeft,15);
  assert.equal(q(".co-divider").getAttribute("aria-valuenow"),"28");
  assert(q('.co-reader [data-line="6"]').hidden);
  assert.equal(q(".co-reader .is-active").dataset.node,"co-branch");
  act('[title="退出阅读"]');
  v.dispatch({changes:{from:0,to:v.state.doc.length,insert:doc.replace("f".repeat(40),"a".repeat(40))}});
  await open();assert.equal(q(".co-reader .co-preview-code").scrollTop,0);
  assert.equal(q(".co-divider").getAttribute("aria-valuenow"),"26");
  act('[title="退出阅读"]');
  v.dispatch({changes:{from:0,to:v.state.doc.length,insert:item("other",1,2)}});
  await open();assert.equal(q(".co-reader .is-active").dataset.node,"co-other");
  assert.match(warnings.at(-1),/上次阅读的节点已移除/);
});
test("concurrent editing preserves unsaved quick fields and annotations without writing either to Markdown",async t=>{
  const storage=local(t);
  const {v}=setup(t);
  click(".co-read");await tick();
  click('.co-reader [data-line="5"] .co-preview-number');click(".co-reader .co-extract");
  type(q(".co-quick-title"),"草稿标题");type(q(".co-quick-note"),"**简注**");
  v.dispatch({changes:{from:0,insert:"正文\n\n"}});await tick();
  assert.match(q(".co-draft textarea").value,/草稿标题\n\*\*简注/);
  q(".co-draft button:last-child").click();
  click('.co-reader [data-line="5"] .co-line-add');
  type(q(".co-line-input"),"草稿批注");
  click('.co-reader [title="退出阅读"]');
  click(".co-read");await tick();
  assert.match(q(".co-draft textarea").value,/L5\n草稿批注/);
  assert(![...storage.values()].join("").includes("草稿"));
  assert.equal(v.state.doc.toString(),"正文\n\n"+doc);
});
test("ordinary preview retains position through undo without turning saved input into a draft",async t=>{
  const {v}=setup(t);
  click(".co-title");await tick();
  q(".co-preview-code").scrollTop=38;
  click('[data-line="6"] .co-preview-number');click(".co-extract");
  type(q(".co-quick-title"),"saved");click(".co-quick-save");await tick();
  assert(!document.querySelector(".co-draft"));
  assert(undo(v));await tick();
  assert.equal(q(".co-preview-code").scrollTop,38);
  assert.equal(v.state.doc.toString(),doc);
});
test("reader renders Markdown details, isolates external ranges and keeps nested notes distinct",async t=>{
  const annotated=doc.replace(" <!-- co-type function --> ^co-walk"," **walk** ^co-walk\n  <!-- co-detail -->\n  [[Dentry]]\n  <!-- /co-detail -->")+
    "\n"+item("outside",30,40,1);
  const {v}=setup(t,annotated);
  click(".co-read");await tick();
  const act=s=>click(".co-reader "+s);
  assert.equal(q(".co-reader-note").dataset.sourcePath,"Sample.md");
  act('[title="显示详情 walk"]');
  assert.equal(q(".co-reader-detail").textContent,"[[Dentry]]");
  act('[data-node="co-outside"] .co-reader-name');await tick();
  assert.match(q(".co-reader .co-preview-message").textContent,/超出文件范围/);
  assert(!document.querySelector(".co-reader .co-target"));
  act('[title="后退"]');await tick();
  for(const [i,text] of ["branch note","root note"].entries()){
    act('[data-line="5"] .co-line-add');
    assert.equal(q(".co-note-owner").value,i?"co-walk":"co-branch");
    type(q(".co-line-input"),text);act(".co-line-control");await tick();
  }
  const tree=new api.OutlineTree(v.state.doc.toString());
  assert.equal(tree.nodes[0].entry.lineNotes.get(5),"root note");
  assert.equal(tree.nodes[1].entry.lineNotes.get(5),"branch note");
  assert.equal(document.querySelectorAll(".co-reader .co-line-note").length,2);
});

const dcache=(id,title,range,level,kind="block",file="dcache.c")=>
  "  ".repeat(level)+"- ["+title+"]("+base.replace("namei.c",file)+range+") <!-- co-type "+kind+" --> ^co-"+id;
const moveDoc=[
  dcache("move","d_move()","3339-L3354",0,"function"),
  dcache("call","__d_move()","3351",1,"call").replace(" ^co-call"," [[#^co-def|函数定义]] ^co-call"),
  dcache("def","__d_move()","3254-L3337",2,"function"),
  dcache("warn","WARN_ON","3261",3),
  dcache("same","if (WARN_ON(dentry == target))","3262-L3263",3,"flow"),
  dcache("other","else","42-L43",1,"block","other.c")
].join("\n");
const act=s=>click(".co-reader "+s);
const selectNode=id=>act('[data-node="co-'+id+'"] .co-reader-name');
const selectedLines=()=>Array.from(document.querySelectorAll(".co-reader .co-preview-row.co-target"),el=>+el.dataset.line);
const sourceText="test();\n".repeat(3354);
test("d_move branch selects its enclosing definition, preserves outline, history and local resume",async t=>{
  local(t);
  const {v}=setup(t,moveDoc);
  let requests=0;
  host.requestUrl=async()=>{requests++;return {status:200,text:sourceText}};
  const before=warnings.length;
  click(".co-read");await tick();
  q(".co-reader .co-preview-code").scrollTop=56;
  selectNode("same");await tick();
  assert.deepEqual(selectedLines(),[3262,3263]);
  assert.match(q(".co-crumbs strong").textContent,/__d_move.*3254/);
  assert(q('.co-reader [data-line="3254"]'));assert(q('.co-reader [data-line="3337"]'));
  assert(!document.querySelector('.co-reader [data-line="3339"]'));
  assert.equal(q(".co-reader .is-active").dataset.node,"co-same");
  assert.equal(document.querySelectorAll(".co-reader-item").length,5);
  assert(!document.querySelector('.co-reader-item[data-node="co-same"] .co-reader-outside'));
  const code=q(".co-reader .co-preview-code");
  selectNode("warn");
  assert.equal(q(".co-reader .co-preview-code"),code);
  assert.deepEqual(selectedLines(),[3261]);
  act('[title="后退"]');assert.deepEqual(selectedLines(),[3262,3263]);
  act('[title="后退"]');await tick();
  assert(q('.co-reader [data-line="3351"]'));assert.equal(q(".co-reader .co-preview-code").scrollTop,56);
  act('[title="前进"]');await tick();assert.deepEqual(selectedLines(),[3262,3263]);
  act(".co-crumb");await tick();
  assert.equal(q(".co-reader .co-preview-code").scrollTop,56);
  selectNode("same");await tick();
  act('[title="退出阅读"]');click(".co-read");await tick();
  assert(q('.co-reader [data-line="3262"]'));assert.equal(q(".co-reader .is-active").dataset.node,"co-same");
  act(".co-crumb");await tick();
  assert(q('.co-reader [data-line="3351"]'));
  assert.equal(requests,1);assert.deepEqual(warnings.slice(before),[]);assert.equal(v.state.doc.toString(),moveDoc);
});
test("external snippet fallback does not let an old response override a newer selection",async t=>{
  const {v}=setup(t,moveDoc);
  let finish;
  host.requestUrl=async arg=>String(arg.url||arg).includes("other.c")?
    new Promise(resolve=>{finish=resolve}):{status:200,text:sourceText};
  click(".co-read");await tick();
  selectNode("other");await tick();assert(finish);
  selectNode("warn");selectNode("same");await tick();
  finish({status:200,text:sourceText});await tick();
  assert.deepEqual(selectedLines(),[3262,3263]);
  selectNode("other");await tick();
  assert.deepEqual(selectedLines(),[42,43]);
  assert.match(q(".co-crumbs strong").textContent,/other.c/);
  assert.equal(v.state.doc.toString(),moveDoc);
});
test("notes and new children in another function belong to the displayed definition",async t=>{
  const mixed=new api.OutlineTree(moveDoc);
  const extra=dcache("new","test()","3270",3,"call");
  assert.throws(()=>mixed.verifyProtected(new api.OutlineTree(moveDoc.replace("  - [else](",extra+"\n  - [else]("))),/other.c/);
  const {v}=setup(t,moveDoc.split("\n").slice(0,-1).join("\n"));
  host.requestUrl=async()=>({status:200,text:sourceText});
  click(".co-read");await tick();
  selectNode("same");await tick();
  act('[data-line="3267"] .co-line-add');
  type(q(".co-line-input"),"saved in definition");act(".co-line-control");await tick();
  const tree=()=>new api.OutlineTree(v.state.doc.toString());
  assert.equal(tree().byId.get("co-def").entry.lineNotes.get(3267),"saved in definition");
  assert.equal(tree().byId.get("co-move").entry.lineNotes.size,0);
  act('[data-line="3270"] .co-preview-number');act(".co-extract");act(".co-quick-save");await tick();
  assert.equal(tree().nodes.find(n=>n.entry.ref.start===3270).parent.entry.id,"co-def");
});
test("collapsing a caller hides nested source, expanding a definition keeps it open, deletion falls back",async t=>{
  const {v}=setup(t,moveDoc);
  host.requestUrl=async()=>({status:200,text:sourceText});
  click(".co-read");await tick();selectNode("same");await tick();
  act('[data-site="co-call"] [title="收起分支"]');
  assert(!document.querySelector(".co-reader .co-preview"));
  act('[data-site="co-call"] [title="展开分支"]');await tick();
  assert.deepEqual(selectedLines(),[3262,3263]);
  const update=text=>v.dispatch({changes:{from:0,to:v.state.doc.length,insert:text}});
  update(moveDoc.replace("3254-L3337","3251-L3337"));await tick();
  assert(q('.co-reader [data-line="3251"]'));assert.deepEqual(selectedLines(),[3262,3263]);
  update(moveDoc.split("\n").slice(0,2).join("\n"));await tick();
  assert(q('.co-reader [data-line="3351"]'));
  assert.equal(q(".co-reader .is-active").dataset.node,"co-move");
  assert(!document.querySelector(".co-reader .co-crumb"));
});

const factoryDoc=[
  dcache("handle","handle_factory()","1-L60",0,"function"),
  dcache("init-site","init_factory_command()","12",1,"call").replace(" ^co-init-site"," [[#^co-init|函数定义]] ^co-init-site"),
  dcache("init","init_factory_command()","123-L133",1,"function"),
  dcache("init-block","init_factory_command()","123",2),
  dcache("new-site","new_factory()","126",2,"call").replace(" ^co-new-site"," [[#^co-new|函数定义]] ^co-new-site"),
  dcache("new","new_factory()","158-L177",3,"function"),
  dcache("create","Template::create()","166",4,"call").replace(" ^co-create"," [[#^co-external|函数定义]] ^co-create")
].join("\n");
test("reader merges sibling and nested links, retaining source locations, disclosure and original selection",async t=>{
  const {v}=setup(t,factoryDoc);
  host.requestUrl=async()=>({status:200,text:sourceText});
  click(".co-read");await tick();
  const rows=()=>[...document.querySelectorAll(".co-reader-item")];
  const active=()=>q(".co-reader-item.is-active").dataset.node;
  assert.deepEqual(rows().map(r=>r.dataset.node),["co-handle","co-init","co-new","co-create"]);
  assert.deepEqual(rows().map(r=>r.style.getPropertyValue("--level")),["0","1","2","3"]);
  assert.deepEqual(rows().map(r=>q(".co-reader-range",r).textContent),["L1–60","L123–133","L158–177","L166"]);
  selectNode("init");await tick();
  assert.equal(active(),"co-init");assert.deepEqual(selectedLines(),[123]);
  assert(q(".co-reader").closest(".modal.co-dialog-reader"));
  act('[data-node="co-init"] .co-reader-more');
  assert(q('[data-node="co-init"].co-tools-open .co-reader-more[aria-expanded=true]'));
  act('[title="定位逻辑块 L123"]');await tick();
  assert.equal(active(),"co-init");
  act('[title="显示完整大纲"]');
  assert.equal(rows().length,7);assert.equal(active(),"co-init-block");
  act('[title="合并重复节点"]');
  act('[data-node="co-init"] .co-reader-more');
  act('[title="定位调用点 init_factory_command()"]');await tick();
  assert.deepEqual(selectedLines(),[12]);assert.equal(active(),"co-init");
  act('[title="后退"]');await tick();
  assert.equal(active(),"co-init");assert.deepEqual(selectedLines(),[123]);
  act('[data-node="co-init"] [title="收起分支"]');
  assert.equal(rows().length,2);
  act('[data-node="co-init"] [title="展开分支"]');await tick();
  selectNode("new");await tick();
  assert.equal(active(),"co-new");assert.deepEqual(selectedLines(),[158]);
  act(".co-excerpt-toggle");assert.equal(rows().length,7);
  act(".co-excerpt-toggle");assert.equal(rows().length,4);
  assert.equal(v.state.doc.toString(),factoryDoc);
});

test("reader keeps distinct call sites, annotated blocks and links to other notes separate",async t=>{
  const second=dcache("again","init_factory_command()","22",1,"call").replace(" ^co-again"," [[#^co-init|函数定义]] ^co-again");
  const text=factoryDoc.replace("<!-- co-type block -->","重要步骤 <!-- co-type block -->")
    .replace("#^co-new|","Other#^co-new|")+"\n"+second;
  setup(t,text);
  host.requestUrl=async()=>({status:200,text:sourceText});
  click(".co-read");await tick();
  assert.equal(document.querySelectorAll(".co-reader-item").length,8);
  assert.equal(q('[data-node="co-init-block"] .co-reader-note').textContent,"重要步骤");
  assert(q('.co-reader [title="显示完整大纲"]').hidden);
});
