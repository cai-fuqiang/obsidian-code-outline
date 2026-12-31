const test = require("node:test");
const assert = require("node:assert/strict");
const {api,host,mount,window,tick,warnings,undo,redo} = require("./host.cjs");
const base = "https://github.com/torvalds/linux/blob/"+"a".repeat(40)+"/fs/namei.c#L";
const link = (a,b=a)=>base+a+(a===b?"":"-L"+b);
const item = (id,a,b,indent=0)=>"  ".repeat(indent)+"- ["+id+"]("+link(a,b)+") **"+id+"** ^co-"+id;
const parent = item("lookup",10,30).replace(" ^co-"," <!-- co-style red star --> ^co-");
const fn=parent.replace(" ^co-lookup"," <!-- co-type function --> ^co-lookup");
const lineNote = n=>"  - [L"+n+"]("+link(n)+") 💬 note "+n;
const notes = [11,15,25].map(lineNote);
const detail = ["  <!-- co-detail -->","  **important**","","  - [[Dentry]]","  <!-- /co-detail -->"];
const doc = ["# VFS","",parent,...detail,...notes,item("head",11,12,1),item("leaf",12,12,2),
  item("middle",15,17,1),item("tail",24,26,1),item("other",24,26,1).replace("namei","other"),
  "", "## Another", "",item("untouched",1,5)].join("\n");

function q(el,s){const result=el.querySelector(s);assert.ok(result,s);return result}
const key=(el,key,opts={})=>el.dispatchEvent(new window.KeyboardEvent("keydown",{key,bubbles:true,cancelable:true,...opts}));
async function open(t,text=parent,id="lookup",length=100){
  let calls=0;
  host.requestUrl=async()=>{calls++;return {status:200,text:Array.from({length},(_,i)=>"fn"+(i+1)+"();").join("\n")}};
  const p=new api.Plugin();p.onload();
  const v=mount(text,p.extension);
  t.after(()=>{v.destroy();p.onunload();document.querySelectorAll(".co-modal").forEach(el=>el.remove())});
  const root=()=>q(v.dom,'[data-co-id="co-'+id+'"]');
  const el=s=>q(root(),s);
  const click=s=>el(s).click();
  const number=n=>el('.co-preview-row[data-line="'+n+'"] .co-preview-number');
  const choose=(a,b)=>{number(a).click();if(b && b!==a)number(b).dispatchEvent(new window.MouseEvent("click",{bubbles:true,cancelable:true,shiftKey:true}))};
  const tree=()=>new api.OutlineTree(v.state.doc.toString());
  click(".co-title");await tick();
  return {p,v,root,el,click,number,choose,tree,calls:()=>calls};
}

test("reverse drag extracts a child without reloading; source, position, embedded child and undo survive",async t=>{
  const {v,el,click,number,choose,tree,calls}=await open(t,fn);
  el(".co-preview-code").scrollTop=81;
  el(".co-preview-code").scrollLeft=9;
  const start=number(19),end=number(14);
  document.elementFromPoint=()=>end;
  for(const type of ["pointerdown","pointermove","pointerup","click"])
    start.dispatchEvent(new window.MouseEvent(type,{bubbles:true,cancelable:true}));
  delete document.elementFromPoint;
  assert.equal(v.dom.querySelectorAll(".co-picked").length,6);
  assert.equal(document.activeElement,el(".co-selection"));
  key(el(".co-selection"),"Enter");
  assert(!document.querySelector(".co-modal"));
  el(".co-quick-title").value="branch";
  el(".co-quick-note").value="**note**";
  key(el(".co-quick-note"),"Enter");await tick();
  assert.equal(tree().nodes.length,2);
  const [a,b]=tree().nodes;
  assert.equal(a.entry.ref.url,link(10,30));assert.equal(b.entry.ref.url,link(14,19));
  assert.equal(b.parent,a);assert.equal(b.entry.title,"branch");assert.equal(b.entry.note,"**note**");
  assert.equal(el(".co-preview-code").scrollTop,81);
  assert.equal(el(".co-preview-code").scrollLeft,9);
  assert.equal(calls(),1);
  assert.equal(v.dom.querySelectorAll(".co-track").length,6);
  assert.match(el(".co-track").getAttribute("aria-label"),/^定位 /);
  assert(el(".co-preview-row.co-annotated .co-embedded.co-expanded"));
  assert.equal(el(".co-embedded-note strong").textContent,"note");
  assert(!el(".co-embedded").textContent.includes("branch"));
  click(".co-compact");assert.equal(v.dom.querySelectorAll(".co-preview-row[hidden]").length,5);
  assert(!el(".co-embedded").classList.contains("co-expanded"));
  click(".co-embedded-title");assert.equal(v.dom.querySelectorAll(".co-preview-row[hidden]").length,0);
  assert(el(".co-embedded").classList.contains("co-expanded"));
  choose(14,19);assert.match(el(".co-existing").textContent,/branch/);
  key(el(".co-selection"),"Escape");assert(!v.dom.querySelector(".co-picked"));
  choose(21);click(".co-extract");click(".co-quick-save");await tick();
  assert.equal(tree().nodes.length,3);assert.equal(calls(),1);
  click(".co-title");
  assert.equal(v.dom.querySelectorAll(".co-embedded").length,0);
  assert.equal(v.dom.querySelectorAll(".co-entry").length,3);
  assert(undo(v));assert(undo(v));assert.equal(tree().text,fn);
  assert(redo(v));assert.equal(tree().nodes[1].entry.ref.url,link(14,19));
});

test("archive preview replaces arbitrary sibling placement, more inherits selection, cancellation leaves doc untouched",async t=>{
  const {v,el,click,choose,tree}=await open(t,doc);
  choose(13,14);key(el(".co-selection"),"Enter",{shiftKey:true});
  el(".co-quick-title").value="sibling";
  key(el(".co-quick-title"),"Escape");assert.equal(tree().text,doc);
  choose(19,20);click(".co-extract");click(".co-quick-more");
  assert.equal(q(document,".co-modal input").value,link(19,20));
  assert.equal(q(document,".co-parent-select").value,"co-lookup");
  q(document,".co-modal .co-form-actions button").click();
  assert.equal(tree().text,doc);
});
test("three-way split keeps IDs, styles, notes, subtrees, Markdown, external calls and unrelated blocks; one undo",async t=>{
  const doc=[parent,...detail,...notes,item("head",11,12,1),item("leaf",12,12,2),item("middle",15,17,1),item("tail",24,26,1),item("other",16,16,1),"","## Another","",item("untouched",1,5)].join("\n");
  const {v,el,click,choose,tree}=await open(t,doc);
  choose(14,20);key(el(".co-selection"),"s");
  assert.equal(tree().text,doc);
  assert.equal(el(".co-retained").textContent,"L14–20");
  click(".co-quick-save");await tick();
  const result=tree();
  const [head,middle,tail,untouched]=result.nodes.filter(n=>!n.parent);
  assert.deepEqual([head,middle,tail].map(n=>n.entry.ref.url),[link(10,13),link(14,20),link(21,30)]);
  assert.equal(untouched.entry.id,"co-untouched");
  assert.equal(middle.entry.id,"co-lookup");
  assert.equal(middle.entry.detail,"**important**\n\n- [[Dentry]]");
  assert.equal(middle.entry.note,"**lookup**");
  assert.deepEqual(middle.entry.style,{icon:"star",color:"red"});
  for(const [part,id,line] of [[head,"head",11],[middle,"middle",15],[tail,"tail",25]]){
    assert.equal(result.byId.get("co-"+id).parent,part);
    assert.deepEqual([...part.entry.lineNotes],[[line,"note "+line]]);
  }
  assert.equal(result.byId.get("co-leaf").parent.entry.id,"co-head");
  assert.equal(result.byId.get("co-other").parent,middle);
  assert.equal(result.text.split("💬").length,4);
  assert(result.text.endsWith(doc.slice(doc.indexOf("## Another"))));
  assert(undo(v));assert.equal(tree().text,doc);
  assert(redo(v));assert.equal(tree().text,result.text);
});

test("crossing a direct child blocks splitting; full selection and cancel do not mutate",async t=>{
  const {el,click,choose,tree}=await open(t,doc);
  choose(10,30);assert(el(".co-split").disabled);key(el(".co-selection"),"Escape");
  choose(16,19);click(".co-split");click(".co-quick-save");
  assert.match(warnings.at(-1),/middle/);assert.equal(tree().text,doc);
  key(el(".co-quick-title"),"Escape");
  assert.equal(tree().text,doc);
});
test("edge splits of nested nodes never emit empty spans, and keep neighboring siblings",async t=>{
  const nested=[item("root",1,35),item("lookup",10,30,1),"  "+lineNote(25),item("next",31,32,1)].join("\n");
  const {v,click,choose,tree}=await open(t,nested);
  for(const [a,b,urls] of [[10,10,[link(10),link(11,30)]],[30,30,[link(10,29),link(30)]]]){
    choose(a,b);click(".co-split");click(".co-quick-save");await tick();
    const result=tree();
    assert.deepEqual(result.nodes.slice(1,3).map(n=>n.entry.ref.url),urls);
    assert.equal(result.byId.get("co-lookup").entry.ref.url,link(a,b));
    assert.equal(result.nodes.filter(n=>n.entry.lineNotes.size).length,1);
    assert.equal(result.nodes.at(-1).entry.id,"co-next");
    assert(result.nodes.slice(1).every(n=>n.depth===1));
    assert(undo(v));await tick();assert.equal(tree().text,nested);
  }
});
test("N annotates the first selected line and keeps the source free of copied text",async t=>{
  const {choose,el,tree}=await open(t);
  choose(15,16);key(el(".co-selection"),"n");
  el(".co-line-input").value="remark";key(el(".co-line-input"),"Enter");await tick();
  assert.equal(tree().nodes[0].entry.lineNotes.get(15),"remark");
  assert(!tree().text.includes("fn15"));
});

test("inline-only replaces matched children, keeps external calls and returns the tree on source close",async t=>{
  const {v,click,tree}=await open(t,doc);
  assert.equal(v.dom.querySelectorAll(".co-embedded").length,4);
  click(".co-layout");await tick();
  assert.equal(v.dom.querySelectorAll(".co-embedded").length,4);
  assert(!v.dom.querySelector('[data-co-id="co-middle"]'));
  assert(!v.dom.querySelector('[data-co-id="co-leaf"]'));
  assert(q(v.dom,'[data-co-id="co-other"]'));
  assert(q(v.dom,'[data-co-id="co-untouched"]'));
  click('[aria-label="编辑子节点 L15–17"]');
  assert.equal(q(document,".co-modal input").value,link(15,17));
  q(document,'.co-form-actions button:not(.co-danger-link)').click();
  click(".co-title");
  assert(q(v.dom,'[data-co-id="co-middle"]'));assert(q(v.dom,'[data-co-id="co-leaf"]'));
  assert(!v.dom.querySelector(".co-embedded"));
  assert.equal(tree().text,doc);
  click(".co-title");await tick();
  click('[aria-label="定位子节点 L15–17"]');await tick();
  assert(q(v.dom,'[data-co-id="co-middle"]'));
});
test("changing selected range, copying its URL and pressing Esc require no writes or downloads",async t=>{
  const {v,el,click,number,tree,calls}=await open(t);
  let copied;
  const prev=Object.getOwnPropertyDescriptor(navigator,"clipboard");
  Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText:async text=>{copied=text}}});
  t.after(()=>{if(prev)Object.defineProperty(navigator,"clipboard",prev);else delete navigator.clipboard});
  number(15).click();number(19).click();
  assert.equal(el(".co-selection").previousElementSibling.dataset.line,"19");
  click(".co-copy-link");await tick();
  assert.equal(copied,link(15,19));
  click(".co-extract");el(".co-selection button").click();
  assert.equal(el(".co-quick-title").value,"fn15();");
  key(el(".co-quick-title"),"Escape");
  assert(!v.dom.querySelector(".co-picked"));
  assert.equal(tree().text,parent);assert.equal(calls(),1);
});

test("one viewport creates grandchildren, allows legacy branch choices and rejects bypassing descendants",async t=>{
  const {el,click,choose,tree,v}=await open(t,[fn,item("a",12,22,1),item("b",18,28,1)].join("\n"));
  choose(14,15);click(".co-extract");
  assert.equal(el(".co-quick-parent").value,"co-a");
  el(".co-quick-title").value="inside";click(".co-quick-save");await tick();
  assert.equal(tree().nodes[2].depth,2);
  assert.equal(v.dom.querySelectorAll(".co-embedded").length,3);
  choose(19,20);click(".co-extract");assert.equal(el(".co-quick-parent").value,"");
  click(".co-quick-save");assert.equal(tree().nodes.length,4);
  el(".co-quick-parent").value="co-b";click(".co-quick-save");await tick();
  assert.equal(tree().nodes.at(-1).parent.entry.id,"co-b");
  choose(15,16);click(".co-extract");el(".co-quick-parent").value="co-lookup";
  const original=tree().text;
  click(".co-quick-save");await tick();assert.equal(tree().text,original);
  assert.match(String(warnings.at(-1)),/已有节点/);
});
test("shared line keeps independent owners and edits the selected original exactly once",async t=>{
  const doc=[parent,lineNote(15),item("branch",12,20,1),item("nested",14,18,2),"    "+lineNote(15).replace("note 15","nested note"),
    "",item("other",10,30),lineNote(15)].join("\n");
  const {el,click,tree,root,v}=await open(t,doc);
  assert.equal(root().querySelectorAll(".co-line-note").length,2);
  click('[data-owner="co-nested"] .co-line-note-text');
  el(".co-line-input").value="new remark";key(el(".co-line-input"),"Enter");await tick();
  assert.equal(tree().byId.get("co-nested").entry.lineNotes.get(15),"new remark");
  assert.equal(tree().byId.get("co-lookup").entry.lineNotes.get(15),"note 15");
  assert.equal(tree().text.split("new remark").length,2);
  assert(undo(v));await tick();assert.equal(tree().text,doc);
  click('[data-line="16"] .co-line-add');
  const owner=el(".co-note-owner");owner.value="co-nested";owner.dispatchEvent(new window.Event("change"));
  el(".co-line-input").value="in child";key(el(".co-line-input"),"Enter");await tick();
  assert.equal(tree().byId.get("co-nested").entry.lineNotes.get(16),"in child");
  click(".co-delete");assert.match(q(document,".co-delete-notes").textContent,/1 条/);
  q(document,".co-delete-choice input").click();assert.match(q(document,".co-delete-notes").textContent,/3 条/);
});

function dragLines(number,a,b) {
  const start=number(a);
  assert.equal(start.draggable,false);
  assert.equal(start.getAttribute("role"),"button");
  const hit=document.elementFromPoint;
  document.elementFromPoint=()=>number(b);
  try {
    for(const type of ["pointerdown","pointermove","pointerup","click"])
      start.dispatchEvent(new window.MouseEvent(type,{bubbles:true,cancelable:true}));
  } finally {document.elementFromPoint=hit;}
}
function context(click,where) {
  click('[title="上下文选项"]');
  click('.co-context button:nth-child('+(where==="before"?1:3)+')');
}
test("outside context defaults to archive preview and keeps original links",async t=>{
  const {v,click,number,tree,el,root,calls}=await open(t,doc);
  context(click,"after");
  dragLines(number,38,33);
  assert.equal(el(".co-range-label").textContent,"L33–38");
  assert.equal(root().querySelectorAll(".co-picked").length,6);
  assert(!root().querySelector(".co-split,.co-annotate"));
  key(el(".co-selection"),"s");key(el(".co-selection"),"n");
  assert.equal(tree().text,doc);
  key(el(".co-selection"),"Enter");
  assert.match(el(".co-range-label").textContent,/归档/);
  click(".co-quick-save");await tick();
  assert.equal(q(document,".co-modal input").value,link(33,38));
  assert.equal(tree().text,doc);
});
test("partial overlap offers archive, never expands the parent",async t=>{
  const {v,click,number,tree,el,root}=await open(t,doc);
  context(click,"before");
  dragLines(number,13,4);
  assert.equal(el(".co-range-label").textContent,"L4–13");
  key(el(".co-selection"),"Enter");
  assert(!root().querySelector(".co-quick-title"));
  assert(!root().querySelector(".co-expand-child"));
  click(".co-choose-parent");assert.equal(tree().text,doc);
  assert.equal(q(document,".co-modal input").value,link(4,13));
});
test("cannot select another file as a parent",async t=>{
  const {click,number,tree}=await open(t,doc);
  context(click,"after");
  dragLines(number,32,36);click(".co-choose-parent");await tick();
  assert.equal(q(document,".co-modal input").value,link(32,36));
  const select=q(document,".co-parent-select");
  assert(!Array.from(select.options).some(o=>o.value==="co-untouched"));
  assert(!Array.from(select.options).some(o=>o.value==="co-other"));
  assert.equal(tree().text,doc);
});
test("reader drags from L1658 outside L1642–1656, offers independent archiving",async t=>{
  const text=item("lookup",1642,1656);
  const {click,tree}=await open(t,text,"lookup",1710);
  click(".co-read");await tick();
  const reader=q(document,".co-reader");
  const act=s=>q(reader,s).click();
  context(act,"after");
  const number=n=>q(reader,'[data-line="'+n+'"] .co-preview-number');
  dragLines(number,1658,1662);
  assert(!reader.querySelector(".co-expand-child"));
  act(".co-choose-parent");
  assert.equal(q(document,".co-modal input").value,link(1658,1662));
  assert.equal(tree().text,text);
});
test("context Shift selection can be copied and archived without changing parent link",async t=>{
  const {v,click,choose,number,tree,el,root}=await open(t);
  context(click,"after");
  let copied;
  const prev=Object.getOwnPropertyDescriptor(navigator,"clipboard");
  Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText:async text=>{copied=text}}});
  t.after(()=>{if(prev)Object.defineProperty(navigator,"clipboard",prev);else delete navigator.clipboard});
  choose(30,32);
  click(".co-copy-link");await tick();
  assert.equal(copied,link(30,32));
  assert.equal(tree().text,parent);
  key(el(".co-selection"),"Escape");
  assert.equal(number(32).href,link(32));
  choose(32,36);click(".co-choose-parent");await tick();
  assert.equal(q(document,".co-archive-mode").value,"archive");
  assert.equal(q(document,".co-modal input").value,link(32,36));
  assert.equal(tree().text,parent);
});
test("inline summaries format code and emphasis without changing the Markdown being edited",async t=>{
  const note="`factory.template_pool` 必须是 ==绝对路径==，否则 **返回** *None* ~~旧值~~";
  const text=[parent,item("branch",14,16,1).replace("**branch**",note)].join("\n");
  const {el,click,tree}=await open(t,text);
  const brief=el(".co-embedded-note");
  for(const [tag,value] of [["code","factory.template_pool"],["mark","绝对路径"],["strong","返回"],["em","None"],["del","旧值"]])
    assert.equal(q(brief,tag).textContent,value);
  click(".co-annotation-mode button:first-child");
  click(".co-embedded-note code");
  assert(el('[data-line="15"]').hidden);
  click(".co-embedded-note strong");
  assert(!el('[data-line="15"]').hidden);
  q(brief,"mark").dispatchEvent(new window.MouseEvent("dblclick",{bubbles:true}));
  const label=[...document.querySelectorAll(".co-modal label")].find(l=>l.textContent==="简注");
  assert.equal(q(label,"input").value,note);
  assert.equal(tree().text,text);
});

test("summary links open relative to the source without folding, editing or triggering fold hover",async t=>{
  const note="参考 [[目录/笔记#^co-test|定义]] 与 [**说明**](https://example.org/doc)";
  const text=[parent,item("branch",14,16,1).replace("**branch**",note)].join("\n");
  const {p,el,root,tree}=await open(t,text);
  const opened=[];
  p.app.workspace.openLinkText=(...args)=>opened.push(args);
  const brief=el(".co-embedded-note"),link=q(brief,"a.internal-link");
  assert.equal(link.textContent,"定义");
  assert(!link.closest("button"));
  link.focus();
  assert(!root().querySelector(".co-fold-preview,.co-annotation-card"));
  link.click();
  link.dispatchEvent(new window.MouseEvent("click",{ctrlKey:true,bubbles:true,cancelable:true}));
  link.dispatchEvent(new window.MouseEvent("dblclick",{bubbles:true}));
  assert.deepEqual(opened,[["目录/笔记#^co-test","Sample.md",false],["目录/笔记#^co-test","Sample.md",true]]);
  assert(!document.querySelector(".co-modal"));
  const external=q(brief,"a[target=_blank]");
  assert.equal(external.href,"https://example.org/doc");
  external.addEventListener("click",e=>e.preventDefault());
  q(external,"strong").click();
  assert.equal(el(".co-embedded-title").getAttribute("aria-expanded"),"true");
  brief.click();
  assert.equal(el(".co-embedded-title").getAttribute("aria-expanded"),"false");
  assert.equal(tree().text,text);
});

test("briefs keep code literal, omit block rendering and never mount images or raw HTML",async t=>{
  const note="# `[[不是链接]] ==x== <T>` ![[图.png]] ![图](https://example.org/image) <img src=x> [x](javascript:void(0))";
  const text=[parent,item("branch",14,16,1).replace("**branch**",note),
    "  - [详情]("+link(20,22)+") ^co-detail","    <!-- co-detail -->","    **首行** `a == b`","    下一行","    <!-- /co-detail -->"].join("\n");
  const {el,tree}=await open(t,text);
  const brief=el(".co-embedded-note");
  assert.equal(q(brief,"code").textContent,"[[不是链接]] ==x== <T>");
  assert(!brief.querySelector("img,a,h1,mark,p,pre"));
  assert(brief.textContent.includes("![[图.png]]"));
  assert.equal(el(".co-detail-excerpt strong").textContent,"首行");
  assert.equal(el(".co-detail-excerpt").textContent,"首行 a == b");
  assert.equal(tree().text,text);
});

test("annotation column keeps descriptions, uses lone titles and shows ranges for collapsed notes",async t=>{
  const text=[parent,
    "  - [fn14()]("+link(14,16)+") 核对父目录 <!-- co-type flow --> ^co-block",
    "    - [L15]("+link(15)+") 💬 子节点的行批注",
    "  - [父目录加锁]("+link(14,18)+") 锁顺序 <!-- co-style orange star --> ^co-lock",
    "  - [fn21()]("+link(21)+") ^co-empty"
  ].join("\n");
  const {el,click,root,tree}=await open(t,text);
  const row=el('.co-preview-row[data-line="14"]');
  assert.equal(row.querySelectorAll('.co-annotations').length,1);
  assert.equal(row.querySelectorAll('.co-annotations .co-embedded').length,2);
  assert.equal(row.querySelector('.co-preview-text').textContent,'fn14();');
  const block=el('[data-node="co-block"] .co-embedded-title');
  assert(q(block,'.co-embedded-label').hidden);
  assert.equal(block.getAttribute('aria-label'),null);
  assert.match(block.textContent,/核对父目录/);
  assert(!block.textContent.includes('fn14()'));
  assert(el('[data-node="co-lock"] .co-embedded-label').hidden);
  assert(!el('[data-node="co-lock"]').textContent.includes('父目录加锁'));
  assert(el('[data-node="co-lock"] .co-embedded-icon'));
  assert.equal(el('[data-node="co-empty"] .co-embedded-label').textContent,"fn21()");
  const note=el('.co-preview-row[data-line="15"] .co-annotations .co-line-note');
  assert.equal(note.dataset.owner,"co-block");
  assert.equal(note.textContent,"子节点的行批注");
  assert.equal(root().querySelectorAll('.co-preview-code > .co-line-note').length,0);
  block.click();
  assert(!q(block,'.co-embedded-label').hidden);
  assert.match(block.textContent,/L14–16/);
  assert(!block.textContent.includes('fn14()'));
  assert(note.hidden);
  click('.co-toggle-annotations');
  assert(el('.co-preview-code').classList.contains('co-hide-annotations'));
  assert.equal(el('.co-toggle-annotations').title,'显示注释');
  assert.equal(block.getAttribute('aria-expanded'),'false');
  click('.co-toggle-annotations');
  block.click();
  assert(q(block,'.co-embedded-label').hidden);assert(!note.hidden);
  assert.equal(tree().text,text);
});

test("title-only labels prefer a unique definition and track renames outside the preview",async t=>{
  const text=[parent,
    "  - [site]("+link(14)+") <!-- co-type call --> [[#^co-def|函数定义]] ^co-site",
    "  - [fallback]("+link(15)+") <!-- co-type call --> [[#^co-missing|函数定义]] ^co-broken",
    "  - [ ]("+link(16,18)+") ^co-blank",
    "  - [L21]("+link(21)+") <!-- co-type call --> [[#^co-range|函数定义]] ^co-untitled",
    "  - [detail]("+link(22)+") ^co-detail",
    "    <!-- co-detail -->","    keep this excerpt","    <!-- /co-detail -->",
    "", "- [apply_size()]("+link(53,88)+") <!-- co-type function --> ^co-def",
    "- [L90–99]("+link(90,99)+") <!-- co-type function --> ^co-range"
  ].join("\n");
  const {v,el,tree}=await open(t,text);
  const caption=id=>el('.co-embedded[data-node="co-'+id+'"] .co-embedded-label');
  assert.equal(caption("site").textContent,"apply_size()");
  assert.equal(caption("broken").textContent,"fallback");
  assert.equal(caption("blank").textContent,"L16–18");
  assert.equal(caption("untitled").textContent,"L21");
  assert.equal(el(".co-detail-excerpt").textContent,"keep this excerpt");
  assert.match(caption("site").parentElement.parentElement.getAttribute("aria-description"),/L14/);
  assert.equal(tree().text,text);
  const from=text.indexOf("apply_size");
  v.dispatch({changes:{from,to:from+10,insert:"apply_caps"}});await tick();
  assert.equal(caption("site").textContent,"apply_caps()");
  v.dispatch({changes:{from:v.state.doc.length,insert:"\n\nDuplicate ^co-def"}});await tick();
  assert.equal(caption("site").textContent,"site");
});

test("inline status marks a temporary note without changing the linked definition",async t=>{
  const text=[parent,
    "  - [config_path()]("+link(14)+") Rust 语法 <!-- co-type call --> [[#^co-def|函数定义]] ^co-site",
    "", "- [config_path()]("+link(53,88)+") 定义 <!-- co-type function --> <!-- co-status done --> ^co-def"
  ].join("\n");
  const {v,el,tree,click}=await open(t,text);
  const badge=".co-embedded > button.co-embedded-status";
  click(badge);
  const draft=q(document,'.co-status-choice[data-value="draft"]');
  assert.match(draft.textContent,/待整理.*临时笔记/);
  draft.click();await tick();
  assert.equal(tree().text,text.replace(" ^co-site"," <!-- co-status draft --> ^co-site"));
  assert.equal(el(badge).textContent,"待整理");
  assert.equal(el(".co-definition-row .co-embedded-status").textContent,"已理解");
  assert.equal(el(".co-embedded-title").getAttribute("aria-expanded"),"true");
  click(badge);
  assert.equal(q(document,'.co-status-choice[aria-pressed="true"]').dataset.value,"draft");
  q(document,'.co-status-choice[data-value="organized"]').click();await tick();
  assert.equal(el(badge).textContent,"已整理");
  assert(undo(v));await tick();
  assert.equal(el(badge).textContent,"待整理");
});

test("reader can change and clear a review badge on the source annotation",async t=>{
  const text=[parent,item("syntax",14,15,1).replace(" ^co-syntax"," <!-- co-status review --> ^co-syntax")].join("\n");
  const {tree,click}=await open(t,text);
  click(".co-read");await tick();
  const badge=()=>q(document,".co-reader .co-embedded > button.co-embedded-status");
  assert.equal(badge().textContent,"待复审");
  badge().click();
  q(document,'.co-status-choice[data-value="draft"]').click();await tick();
  assert.equal(badge().textContent,"待整理");
  assert.equal(tree().text,text.replace("co-status review","co-status draft"));
  badge().click();
  q(document,'.co-status-choice[data-value=""]').click();await tick();
  assert.equal(badge().title,"设置分析状态");
  assert.equal(tree().text,text.replace(" <!-- co-status review -->",""));
  q(document,'.co-reader [title="退出阅读"]').click();
});

test("a call and its linked definition keep separate summaries, cards and fold ownership",async t=>{
  const text=[parent,
    "  - [validate()]("+link(14,16)+") 校验参数 <!-- co-type call --> [[#^co-def|函数定义]] <!-- co-status doing --> ^co-site",
    "    - [L15]("+link(15)+") 💬 调用批注",
    "", "- [validate()]("+link(53,88)+") 返回 `config` <!-- co-type function --> <!-- co-status done --> ^co-def",
    "  <!-- co-detail -->","  定义详情","  <!-- /co-detail -->",
    "  - [L55]("+link(55)+") 💬 定义批注"
  ].join("\n");
  const {v,el,root,tree,click}=await open(t,text);
  const toggle=el(".co-embedded-title");
  assert.equal(el(".co-embedded-title .co-embedded-note").textContent,"校验参数");
  assert.equal(el(".co-embedded > .co-embedded-status").textContent,"分析中");
  const definition=el(".co-definition-row");
  assert.equal(q(definition,".co-definition-range").textContent,"L53–88");
  assert.equal(q(definition,".co-embedded-status").textContent,"已理解");
  assert.equal(q(definition,"code").textContent,"config");
  assert.equal(q(definition,".co-call-target").textContent,"进入定义");
  definition.dispatchEvent(new window.MouseEvent("dblclick",{bubbles:true}));
  assert(!document.querySelector(".co-modal"));
  assert.equal(toggle.getAttribute("aria-expanded"),"true");
  toggle.click();
  assert(el('[data-line="15"]').hidden);
  assert.equal(root().querySelectorAll(".co-embedded-title").length,1);
  click(".co-annotation-mode button:first-child");
  toggle.focus();
  const parts=el(".co-annotation-card").querySelectorAll(".co-annotation-section");
  assert.equal(parts.length,2);
  assert.match(parts[0].textContent,/函数调用L14–16.*分析中.*调用批注/);
  assert.match(parts[1].textContent,/函数定义L53–88.*已理解.*定义详情.*定义批注/);
  assert(!parts[0].textContent.includes("co-def"));
  assert(!parts[1].textContent.includes("调用批注"));
  assert.equal(tree().text,text);
  const from=text.indexOf("config");
  v.dispatch({changes:{from,to:from+6,insert:"factory_config"}});await tick();
  assert.equal(el(".co-definition-row code").textContent,"factory_config");
});

test("reader resolves shared cross-note titles once without opening a tab",async t=>{
  const text=[parent,
    "  - [site]("+link(14)+") <!-- co-type call --> [[Other#^co-def|函数定义]] ^co-site",
    "  - [again]("+link(19)+") <!-- co-type call --> [[Other#^co-def|函数定义]] ^co-again",
    "  - [backup]("+link(21)+") <!-- co-type call --> [[Other#^co-block|函数定义]] ^co-backup"
  ].join("\n");
  const {p,click,tree}=await open(t,text);
  let reads=0;
  p.app.workspace.getLeavesOfType=()=>[];
  p.app.metadataCache={getFirstLinkpathDest:(name,source)=>name==="Other"&&source==="Sample.md"?{path:"Other.md",extension:"md"}:null};
  p.app.vault={cachedRead:async()=>{
    reads++;
    return "- [init_factory_command()]("+link(50,60).replace("fs/namei.c","lib/init.c")+") 参考 [[说明]] <!-- co-type function --> ^co-def\n"+
      "- [wrong]("+link(65)+") <!-- co-type block --> ^co-block";
  }};
  click(".co-read");await tick();
  const reader=q(document,".co-reader");
  const caption=id=>q(reader,'.co-embedded[data-node="co-'+id+'"] .co-embedded-label').textContent;
  assert.equal(caption("site"),"init_factory_command()");
  assert.equal(caption("again"),"init_factory_command()");
  assert.equal(caption("backup"),"backup");
  assert.equal(reader.querySelectorAll(".co-definition-row").length,2);
  assert.equal(q(reader,".co-definition-file").textContent,"init.c");
  const opened=[];
  p.app.workspace.openLinkText=(...args)=>opened.push(args);
  q(reader,".co-definition-row a").click();
  assert.deepEqual(opened,[["说明","Other.md",false]]);
  q(reader,".co-embedded-title").focus();await tick();
  assert.equal(q(reader,".co-annotation-section + .co-annotation-section .co-annotation-brief").dataset.sourcePath,"Other.md");
  assert.equal(reads,1);
  assert.equal(tree().text,text);
  q(reader,'[title="退出阅读"]').click();
});

test("line notes sharing a row show their owners and editing stays outside the annotation column",async t=>{
  const text=[parent,lineNote(15),item("branch",14,18,1),"    - [L15]("+link(15)+") 💬 子节点分析"].join("\n");
  const {el,click,tree}=await open(t,text);
  const column=el('.co-preview-row[data-line="15"] .co-annotations');
  assert.equal(column.querySelectorAll('.co-note-origin').length,2);
  click('[data-owner="co-branch"] .co-line-note-text');
  const input=el('.co-line-input');
  assert(!input.closest('.co-annotations'));
  input.value="更新后的子节点分析";
  click(".co-annotation-mode button:first-child");
  assert.equal(el(".co-line-input"),input);
  assert.equal(input.value,"更新后的子节点分析");
  click('.co-toggle-annotations');
  assert.equal(el('.co-line-input'),input);
  key(input,'Enter');await tick();
  assert.equal(tree().byId.get("co-branch").entry.lineNotes.get(15),"更新后的子节点分析");
  assert.equal(tree().byId.get("co-lookup").entry.lineNotes.get(15),"note 15");
});

test("persistent ranges share the gutter priority and survive hover, folding and mode changes",async t=>{
  const child=(id,a,b,level,color)=>item(id,a,b,level).replace(" ^co-"," <!-- co-style "+color+" star --> ^co-");
  const text=[parent,child("outer",14,18,1,"orange"),child("inner",14,16,2,"blue"),
    child("single",15,15,3,"green"),child("next",19,21,1,"orange")].join("\n");
  const {root,el,click,tree,number,choose}=await open(t,text);
  const row=n=>number(n).parentElement;
  const code=el(".co-preview-code");
  const toggle=el(".co-toggle-ranges");
  assert.equal(toggle.getAttribute("aria-pressed"),"false");
  assert(!code.querySelector(".co-range-bracket,.co-preview-row[data-color]"));
  code.scrollTop=68;
  toggle.click();
  assert.equal(toggle.getAttribute("aria-pressed"),"true");
  assert.equal(code.scrollTop,68);
  assert.deepEqual([13,14,15,16,17,18,19,20,21,22].map(n=>row(n).dataset.color),
    [undefined,"blue","green","blue","orange","orange","orange","orange","orange",undefined]);
  assert.equal(number(14).querySelectorAll(".co-range-start").length,2);
  assert.equal(number(15).querySelectorAll(".co-range-bracket").length,3);
  assert.equal(q(number(15),".co-range-start.co-range-end").dataset.color,"green");
  assert(q(number(18),".co-range-end"));assert(q(number(19),".co-range-start"));
  assert.deepEqual(Array.from(code.querySelectorAll(".co-range-boundary"),r=>+r.dataset.line),[19]);
  const outer=el('[data-node="co-outer"] .co-embedded-title');
  assert.equal(q(outer,".co-embedded-summary").dataset.range,"L14–18");
  assert(!root().querySelector(".co-annotation-card"));
  outer.focus();
  assert.equal(row(15).dataset.color,"orange");
  assert(row(15).classList.contains("co-fold-preview"));
  key(outer,"Escape");
  assert.equal(row(15).dataset.color,"green");
  assert(!code.querySelector(".co-fold-preview"));
  outer.click();assert(row(15).hidden);
  click(".co-annotation-mode button:first-child");click(".co-toggle-annotations");
  assert(code.classList.contains("co-show-ranges"));
  assert(row(15).hidden);
  click(".co-toggle-annotations");outer.click();assert(!row(15).hidden);
  choose(14,16);
  toggle.click();
  assert(!code.classList.contains("co-show-ranges"));
  assert(!code.querySelector(".co-preview-row[data-color]"));
  assert.equal(code.querySelectorAll(".co-picked").length,3);
  toggle.click();
  assert.equal(number(15).querySelectorAll(".co-range-bracket").length,3);
  assert.equal(tree().text,text);
});

test("range display persists locally and deep overlaps retain every range label",async t=>{
  const previous=Object.getOwnPropertyDescriptor(window,"localStorage");
  const store=new Map();
  Object.defineProperty(window,"localStorage",{configurable:true,value:{
    getItem:key=>store.get(key)??null,setItem:(key,value)=>store.set(key,value)
  }});
  t.after(()=>Object.defineProperty(window,"localStorage",previous));
  const text=[parent,...[19,18,17,16].map((end,i)=>item("layer"+i,14,end,i+1))].join("\n");
  const {click,el,number,root}=await open(t,text);
  click(".co-toggle-ranges");click(".co-title");click(".co-title");await tick();
  assert.equal(el(".co-toggle-ranges").getAttribute("aria-pressed"),"true");
  assert.equal(number(14).querySelectorAll(".co-range-bracket").length,3);
  assert.deepEqual(Array.from(root().querySelectorAll(".co-embedded-summary"),s=>s.dataset.range),
    ["L14–19","L14–18","L14–17","L14–16"]);
  click(".co-toggle-ranges");click(".co-title");click(".co-title");await tick();
  assert.equal(el(".co-toggle-ranges").getAttribute("aria-pressed"),"false");
});

test("hover previews the exact fold before the card opens, including nested and same-start ranges",async t=>{
  const text=[parent,lineNote(19),item("outer",14,18,1).replace(" ^co-"," <!-- co-style orange star --> ^co-"),
    item("inner",14,16,2),item("single",15,15,3)].join("\n");
  const {el,root,tree,click}=await open(t,text);
  const chip=id=>el('[data-node="co-'+id+'"] .co-embedded-title');
  const hover=target=>target.dispatchEvent(new window.MouseEvent("mouseover",{bubbles:true}));
  const preview=()=>Array.from(root().querySelectorAll(".co-preview-row.co-fold-preview"),r=>+r.dataset.line);
  const outer=chip("outer"),inner=chip("inner");
  hover(q(outer,".co-embedded-note"));
  assert.deepEqual(preview(),[14,15,16,17,18]);
  assert.equal(el(".co-fold-start").dataset.line,"14");
  assert.equal(el(".co-fold-end").dataset.line,"18");
  assert(!root().querySelector(".co-annotation-card"));
  hover(inner);
  assert.deepEqual(preview(),[14,15,16]);
  hover(chip("single"));
  assert.deepEqual(preview(),[15]);
  assert(el(".co-fold-start.co-fold-end"));
  key(chip("single"),"Escape");
  assert.deepEqual(preview(),[]);
  click(".co-annotation-mode button:first-child");
  inner.focus();
  assert.deepEqual(preview(),[14,15,16]);
  assert.match(el(".co-annotation-meta").textContent,/点击折叠/);
  inner.click();
  assert.deepEqual(preview(),[]);
  assert(el('.co-preview-row[data-line="16"]').hidden);
  inner.blur();inner.focus();
  assert.deepEqual(preview(),[14]);
  assert.match(el(".co-annotation-meta").textContent,/点击展开/);
  hover(outer);
  assert.deepEqual(preview(),[14,17,18]);
  assert(el('.co-preview-row[data-line="16"]').hidden);
  outer.dispatchEvent(new window.MouseEvent("mouseout",{bubbles:true}));
  assert.deepEqual(preview(),[]);
  hover(el(".co-embedded-actions button"));
  hover(el(".co-line-note-text"));
  assert.deepEqual(preview(),[]);
  assert.equal(tree().text,text);
});

test("guides follow outline ownership, not overlapping ranges; same-line parents come first",async t=>{
  const text=[parent,lineNote(16),item("outer",14,22,1),item("inside",14,19,2),
    item("leaf",17,18,3),item("peer",15,20,1)].join("\n");
  const {el,root,tree,click}=await open(t,text);
  const chip=id=>el('.co-embedded[data-node="co-'+id+'"]');
  assert.equal(el(".co-embedded"),chip("outer"));
  assert.equal(root().querySelectorAll(".co-branch").length,4);
  assert(!el(".co-line-note").querySelector(".co-branch"));
  assert.equal(chip("peer").dataset.depth,"1");
  assert.equal(chip("inside").dataset.depth,"2");
  assert.equal(chip("leaf").dataset.depth,"3");
  assert(!chip("peer").querySelector(".co-branch-link"));
  assert.equal(q(chip("leaf"),".co-branch-link").dataset.parent,"co-inside");
  const toggle=q(chip("inside"),".co-embedded-title");
  toggle.focus();
  assert(chip("outer").classList.contains("co-branch-ancestor"));
  assert(chip("leaf").classList.contains("co-branch-child"));
  assert(!chip("peer").classList.contains("co-branch-child"));
  assert.equal(el(".co-annotation-path").textContent,"L14–22 › L14–19");
  assert(!el(".co-annotation-card").textContent.includes("lookup"));
  toggle.click();
  assert(chip("leaf").hidden);
  assert(!chip("peer").hidden);
  assert(!root().querySelector(".co-branch-ancestor,.co-branch-child"));
  toggle.click();
  click(".co-annotation-mode button:first-child");
  q(chip("leaf"),".co-embedded-title").focus();
  assert.equal(root().querySelectorAll(".co-branch-ancestor").length,2);
  click(".co-toggle-annotations");
  assert(!root().querySelector(".co-branch-ancestor"));
  assert.equal(tree().text,text);
});

test("flat previews use no extra space and deep outlines keep the full title-free path",async t=>{
  const flat=await open(t,[parent,item("a",12,20,1),item("b",13,15,1)].join("\n"));
  assert(!flat.root().querySelector(".co-branch,.co-branching"));
  const deep=await open(t,[parent,...Array.from({length:6},(_,i)=>item("part"+i,11+i,25-i,1+i))].join("\n"));
  const last=deep.el('[data-node="co-part5"]');
  assert.equal(last.dataset.depth,"6");
  assert.equal(deep.el(".co-preview-code").style.getPropertyValue("--co-levels"),"4");
  q(last,".co-embedded-title").focus();
  assert.equal(deep.el(".co-annotation-path").textContent,"L11–25 › L12–24 › L13–23 › L14–22 › L15–21 › L16–20");
  assert(!deep.el(".co-annotation-path").textContent.includes("part"));
});

test("branch links follow wrapped rows, reversed source order and folds, then detach",async t=>{
  const previous=window.ResizeObserver;
  let resize,disconnected=false;
  window.ResizeObserver=class {
    constructor(fn){this.fn=fn}
    observe(el){if(el.classList.contains("co-preview-code"))resize=this.fn}
    disconnect(){if(resize===this.fn)disconnected=true}
  };
  t.after(()=>{window.ResizeObserver=previous});
  const {el,click}=await open(t,[parent,item("owner",14,21,1),item("first",11,12,2),item("last",16,17,2)].join("\n"));
  const chip=id=>el('.co-embedded[data-node="co-'+id+'"]');
  const link=id=>q(chip(id),".co-branch-link");
  const position=(id,y,height)=>{chip(id).getBoundingClientRect=()=>new window.DOMRect(500,y,300,height)};
  position("owner",120,40);position("first",50,20);position("last",210,20);
  resize();
  assert.equal(link("first").style.height,"80px");
  assert(link("first").classList.contains("co-branch-reverse"));
  assert.equal(link("last").style.height,"80px");
  position("last",250,50);resize();
  assert.equal(link("last").style.height,"135px");
  q(chip("owner"),".co-embedded-title").click();
  assert(link("last").hidden);
  assert(!link("first").hidden);
  q(chip("owner"),".co-embedded-title").click();
  assert(!link("last").hidden);
  click(".co-title");
  assert(disconnected);
});

test("a missing intermediate definition is named by file and range, never linked to an unrelated node",async t=>{
  const {el}=await open(t,[parent,item("peer",11,25,1),item("remote",12,21,1).replace("namei","other"),item("local",14,16,2)].join("\n"));
  const local=el('.co-embedded[data-node="co-local"]');
  assert(!local.querySelector(".co-branch-link"));
  q(local,".co-embedded-title").focus();
  assert.equal(el(".co-annotation-path").textContent,"fs/other.c L12–21 › L14–16");
});

test("mouse and keyboard show one title-free card with complete annotations in either mode",async t=>{
  const text=[parent,
    "  - [自定义标题]("+link(14,16)+") 核对父目录 <!-- co-type flow --> <!-- co-status question --> ^co-branch",
    "    <!-- co-detail -->","    详细解释 **abc**","    <!-- /co-detail -->",
    "    - [L15]("+link(15)+") 💬 子节点的行批注"
  ].join("\n");
  const {el,click,root,tree}=await open(t,text);
  const toggle=el(".co-embedded-title");
  assert(!toggle.hasAttribute("aria-label"));
  assert(!toggle.closest("[title]"));
  assert.equal(el(".co-embedded-status").textContent,"有疑问");
  assert(el(".co-embedded-info"));
  toggle.focus();await tick();
  const checkCard=()=>{
    const panel=el(".co-annotation-card");
    assert.equal(root().querySelectorAll(".co-annotation-card").length,1);
    for(const part of ["控制流","L14–16","有疑问","核对父目录","详细解释","L15","子节点的行批注"])
      assert(panel.textContent.includes(part),part);
    assert(!panel.textContent.includes("自定义标题"));
  };
  checkCard();
  key(toggle,"Escape");assert(!root().querySelector(".co-annotation-card"));
  click(".co-annotation-mode button:first-child");
  el(".co-line-note-text").dispatchEvent(new window.MouseEvent("mouseover",{bubbles:true}));
  await new Promise(resolve=>setTimeout(resolve,280));
  checkCard();
  assert.match(el(".co-annotation-lines .is-current").textContent,/L15/);
  el(".co-preview-code").dispatchEvent(new window.Event("scroll"));
  assert(!root().querySelector(".co-annotation-card"));
  assert.equal(tree().text,text);
});

test("detailed mode is the default and switching persists locally across reopen without changing notes",async t=>{
  const previous=Object.getOwnPropertyDescriptor(window,"localStorage");
  const store=new Map();
  Object.defineProperty(window,"localStorage",{configurable:true,value:{
    getItem:key=>store.get(key)??null,setItem:(key,value)=>store.set(key,value)
  }});
  t.after(()=>Object.defineProperty(window,"localStorage",previous));
  const text=[parent,lineNote(15)].join("\n");
  const {el,click,tree}=await open(t,text);
  const mode=()=>el(".co-preview-code").dataset.annotationMode;
  assert.equal(mode(),"detailed");
  assert(!el(".co-preview-actions").querySelector(".co-toggle-ranges"));
  assert.equal(el('.co-annotation-mode [aria-pressed="true"]').textContent,"详细");
  click(".co-annotation-mode button:first-child");
  assert.equal(mode(),"simple");
  assert.equal(el('.co-annotation-mode [aria-pressed="true"]').textContent,"简洁");
  click(".co-toggle-annotations");assert(el(".co-annotation-mode").hidden);
  click(".co-toggle-annotations");assert(!el(".co-annotation-mode").hidden);
  click(".co-title");click(".co-title");await tick();
  assert.equal(mode(),"simple");
  click(".co-annotation-mode button:last-child");assert.equal(mode(),"detailed");
  assert.equal(tree().text,text);
});

test("documentation selected under a Rust class stays local, including More and nested line notes",async t=>{
  const text=item("lookup",17,34).replace("namei.c","region.rs").replace(" ^co-"," <!-- co-type class --> ^co-");
  const {v,el,choose,click,tree}=await open(t,text);
  choose(18,23);click(".co-extract");el(".co-quick-title").value="VM memory";click(".co-quick-save");await tick();
  const child=tree().nodes[1].entry;
  assert.equal(tree().nodes[1].parent.entry.id,"co-lookup");
  assert.doesNotMatch(tree().text,/co-inbox|待归类/);
  choose(19,20);click(".co-extract");click(".co-quick-more");await tick();
  assert.equal(q(document,".co-parent-select").value,child.id);
  q(document,".co-node-editor .mod-cta").click();await tick();
  assert.equal(tree().nodes[2].parent.entry.id,child.id);
  click('[data-line="19"] .co-line-add');
  assert.equal(el(".co-note-owner").value,tree().nodes[2].entry.id);
  el(".co-line-input").value="nested";key(el(".co-line-input"),"Enter");await tick();
  assert.equal(tree().nodes[2].entry.lineNotes.get(19),"nested");
  assert(undo(v));assert(undo(v));assert(undo(v));assert.equal(tree().text,text);
});

test("new line notes require a choice between ambiguous peers",async t=>{
  const text=[fn,item("a",14,16,1),item("b",15,18,1)].join("\n");
  const {el,click,tree}=await open(t,text);
  click('[data-line="15"] .co-line-add');
  assert.equal(el(".co-note-owner").value,"");
  el(".co-line-input").value="ambiguous";key(el(".co-line-input"),"Enter");
  assert.equal(tree().text,text);
  const owner=el(".co-note-owner");owner.value="co-b";owner.dispatchEvent(new window.Event("change"));
  el(".co-line-input").value="chosen";key(el(".co-line-input"),"Enter");await tick();
  assert.equal(tree().byId.get("co-b").entry.lineNotes.get(15),"chosen");
});

test("wrapping previews whole subtrees, rejects partial intersections and preserves IDs on undo",async t=>{
  const text=[fn,lineNote(15),item("a",14,16,1),item("nested",15,15,2),item("b",18,20,1)].join("\n");
  const {v,el,choose,click,tree}=await open(t,text);
  choose(12,15);click(".co-extract");click(".co-quick-save");
  assert.match(String(warnings.at(-1)),/交叉/);assert.equal(tree().text,text);
  key(el(".co-quick-title"),"Escape");
  choose(12,21);click(".co-extract");click(".co-quick-save");
  assert.match(el(".co-round-ask").textContent,/a L14–16.*b L18–20/);
  assert.equal(tree().text,text);
  click(".co-round-ask .mod-warning");await tick();
  const [root,wrapper,a,nested,b]=tree().nodes;
  assert.equal(a.parent,wrapper);assert.equal(b.parent,wrapper);assert.equal(nested.parent,a);
  assert.equal(root.entry.lineNotes.get(15),"note 15");assert.equal(nested.entry.id,"co-nested");
  assert(undo(v));assert.equal(tree().text,text);
});

test("disjoint drag creates one analysis node, leaves the gap editable and reuses its exact selection",async t=>{
  const {el,choose,click,tree,root}=await open(t,fn);
  choose(12,14);click(".co-append-range");dragLines(n=>el('[data-line="'+n+'"] .co-preview-number'),22,20);
  assert.equal(root().querySelectorAll(".co-picked").length,6);
  assert.equal(el(".co-range-label").textContent,"L12–14、L20–22");
  click(".co-extract");click(".co-quick-save");await tick();
  const child=tree().nodes[1].entry;
  assert.deepEqual(child.ref.ranges,[{start:12,end:14},{start:20,end:22}]);
  assert.equal(root().querySelectorAll(".co-track").length,6);
  assert(!root().querySelector('[data-line="16"] .co-track'));
  click('[data-line="16"] .co-line-add');assert.equal(el(".co-note-owner").value,"co-lookup");
  key(el(".co-line-input"),"Escape");
  choose(16,17);click(".co-extract");click(".co-quick-save");await tick();
  assert.equal(tree().nodes[2].parent.entry.id,"co-lookup");
  choose(12,14);click(".co-append-range");dragLines(n=>el('[data-line="'+n+'"] .co-preview-number'),20,22);
  click(".co-extract");await tick();
  assert.equal(q(document,".co-modal input").value,link(12,22));
  assert.equal(tree().nodes.length,3);
});
