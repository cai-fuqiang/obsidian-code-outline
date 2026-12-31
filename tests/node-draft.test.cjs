const {test}=require("node:test"),assert=require("node:assert/strict");
const {api,window,warnings,tick,confirmDraft}=require("./host.cjs");

function setup(){
  const {ref,lines}=require("./host.cjs").auditFixture();
  const url=ref("1-L4").url;
  const before="- [f()]("+url+") old <!-- co-type function --> ^co-root";
  const after=before.replace("old","old · new");
  const seed={path:"Code/a.c.md",before,after,exists:true,blocks:{a:"co-root",b:"co-root"}};
  return {seed,book:new api.NodeDraft(seed),ref,lines};
}
test("reviewed Markdown preserves order, descendants, identity, receipts and undo checkpoints",()=>{
  const {seed,book:b,ref}=setup();
  const a=b.add("co-root",ref("2-L3"),"block","process");
  const k=b.add("co-root",ref(2),"block","branch");
  const c=b.add(k,ref(2),"call","g()");
  const before=b.checkpoint();
  b.apply({type:"move",id:k,move:{type:"inside",target:a,cross:true}});
  const nested=b.checkpoint();
  assert.equal(b.node(k).parent.entry.id,a);
  assert.equal(b.node(c).parent.entry.id,k);
  assert.throws(()=>b.apply({type:"move",id:a,move:{type:"inside",target:c,cross:true}}),/自身/);
  assert.equal(b.checkpoint(),nested);
  b.restore(before);assert.equal(b.node(k).parent.entry.id,"co-root");b.restore(nested);
  b.edit(k,{note:"here",status:"done",detail:"facts",notes:[[2,"line"]]});
  const copy=new api.NodeDraft(seed);
  assert.deepEqual(copy.resume(JSON.parse(JSON.stringify(b.save()))),[]);
  assert.deepEqual(copy.result(),b.result());
  const out=b.result(),tree=new api.OutlineTree(out.after);
  assert.deepEqual(out.blocks,seed.blocks);assert.deepEqual(out.manual,[a]);
  assert.equal(tree.byId.get(k).entry.lineNotes.get(2),"line");
  assert.equal(tree.byId.get(k).entry.status,"done");
  assert.equal(tree.byId.get(c).parent.entry.id,k);
  b.apply({type:"delete",id:a});assert.equal(b.tree.nodes.length,1);
  b.apply({type:"toggle",id:"co-root"});assert.equal(b.result(),undefined);
});
test("excluding existing updates never removes the parent of a manual child",()=>{
  const {book:b,ref}=setup();
  const child=b.add("co-root",ref(2),"call","g()");
  b.apply({type:"toggle",id:"co-root"});
  const result=b.result(),next=new api.OutlineTree(result.after);
  assert.deepEqual(result.blocks,{});assert.equal(next.byId.get("co-root").entry.note,"old");
  assert.equal(next.byId.get(child).parent.entry.id,"co-root");
});
test("drafts never silently replace updates on a changed original",()=>{
  const {book:b,seed}=setup();
  b.edit("co-root",{note:"custom"});
  const fresh=new api.NodeDraft({...seed,after:seed.after.replace("old","external")});
  assert.equal(fresh.resume(b.save()).length,1);
  assert.match(fresh.result().after,/external/);
});
test("workbench supports source selection, reparenting, undo, redo and one previewed write",async t=>{
  const {seed,lines}=setup(),cache={},saved=[];
  const w=new api.DraftWorkbench({},{get:async()=>lines},{seeds:[seed],cache,write:async r=>saved.push(...r),done:()=>{}});
  w.open();t.after(()=>w.modalEl.remove());await tick();
  const q=s=>w.contentEl.querySelector(s),btn=name=>[...w.contentEl.querySelectorAll("button")].find(el=>el.textContent===name);
  async function add(start,end,name){
    q('[data-line="'+start+'"] .co-preview-number').click();
    if(end)q('[data-line="'+end+'"] .co-preview-number').dispatchEvent(new window.MouseEvent("click",{shiftKey:true}));
    btn("＋ 逻辑块").click();q('[aria-label="新节点标题"]').value=name;
    btn("加入草稿").click();await tick();
    assert.equal(q(".co-draft-name[aria-current=true] span").textContent,name,String(warnings.at(-1)));
  }
  await add(2,3,"处理");
  q(".co-draft-name").click();await tick();
  await add(2,0,"分支");
  const select=q('select[aria-label="父节点"]');
  select.selectedIndex=1;select.dispatchEvent(new window.Event("change"));
  assert.equal(w.book.node(w.id).depth,2);
  btn("撤销").click();assert.equal(w.book.node(w.id).depth,1);
  btn("重做").click();assert.equal(w.book.node(w.id).depth,2);
  btn("预览差异").click();await tick();assert.ok(!btn("确认写入").disabled);
  btn("撤销").click();assert.ok(btn("确认写入").disabled);btn("重做").click();
  assert.equal(saved.length,0);
  await confirmDraft();assert.equal(saved.length,1);
  assert.equal(new api.OutlineTree(saved[0].after).nodes.at(-1).depth,2);
});

test("parent exclusion respects individually excluded children and restores their exact state",()=>{
  const {ref}=setup();
  const parent="- [f()]("+ref("1-L4").url+") <!-- co-type function --> ^co-parent";
  const a="  - [a]("+ref(2).url+") <!-- co-type block --> ^co-a";
  const b="  - [b]("+ref(3).url+") <!-- co-type block --> ^co-b";
  const draft=new api.NodeDraft({before:"",after:[parent,a,b].join("\n"),path:"new.md",exists:false,blocks:{one:"co-a",two:"co-b"}});
  const toggle=id=>draft.apply({type:"toggle",id});
  toggle("co-b");toggle("co-parent");
  assert.equal(draft.result(),undefined);
  toggle("co-parent");
  assert.deepEqual(draft.result().blocks,{one:"co-a"});
  assert.equal(draft.result().after,parent+"\n"+a);
  toggle("co-b");assert.equal(draft.result().after,draft.seed.after);
  const classDraft=new api.NodeDraft({...draft.seed,root:"co-parent",blocks:{}});
  classDraft.apply({type:"toggle",id:"co-a"});
  classDraft.apply({type:"toggle",id:"co-b"});
  assert.equal(classDraft.result().after,parent);
});
test("a hundred draft nodes stay searchable, preserve pending line notes and keep edits across undo and redo",async t=>{
  const {ref,lines}=setup();
  for(let i=0;i<105;i++)lines.push("  tick();");
  const children=Array.from({length:100},(_,i)=>"  - [step "+i+"]("+ref(i+2).url+") <!-- co-type block --> ^co-"+i);
  const seed={path:"Code/a.c.md",before:"",exists:false,blocks:{},root:"co-root",
    after:["- [f()]("+ref("1-L108").url+") <!-- co-type function --> ^co-root",...children].join("\n")};
  const w=new api.DraftWorkbench({},{get:async()=>lines},{seeds:[seed],cache:{},write:async()=>assert.fail(),done:()=>{}});
  w.open();t.after(()=>w.modalEl.remove());await tick();
  const q=s=>w.contentEl.querySelector(s);
  function input(el,value){el.value=value;el.dispatchEvent(new window.Event("input",{bubbles:true}));}
  const search=q(".co-draft-left input");
  input(search,"step 98");q(".co-draft-name").click();await tick();
  const title=q(".co-editor-fields input[type=text]");
  input(title,"草");input(title,"草稿");
  const key=shiftKey=>q(".co-draft-list").dispatchEvent(new window.KeyboardEvent("keydown",{bubbles:true,key:"z",metaKey:true,shiftKey}));
  key(false);assert.equal(w.book.value("co-98").title,"step 98");
  key(true);assert.equal(w.book.value("co-98").title,"草稿");await tick();
  q('[data-line="100"] .co-line-add').click();input(q(".co-line-input"),"进行中");
  input(search,"step 97");q(".co-draft-name").click();await tick();
  assert.equal(q(".co-line-input"),null);
  input(search,"草稿");q(".co-draft-name").click();await tick();
  assert.equal(q(".co-line-input").value,"进行中");
  q(".co-line-input").dispatchEvent(new window.KeyboardEvent("keydown",{key:"Escape"}));
  assert.equal(w.pending.size,0);w.close();
});

test("local source clicks do not expose co-git URLs to Obsidian's external protocol handler",async t=>{
  const host=document.body.createDiv(),ref=api.parseRef("co-git://lab/finalcheck/blob/"+"a".repeat(40)+"/src/a.c#L1-L4");
  const selected=[],opened=[],external=[];
  const capture=e=>{if(e.target.closest('a[href^="co-git:"]'))external.push(e.target.href);};
  document.addEventListener("click",capture,true);
  const dispose=api.renderPreview(host,ref,{get:async()=>["int f(){"," i++;"," return i;","}"],openEditor:r=>opened.push(r.start)},undefined,undefined,
    {notes:new Map(),draftRange:r=>selected.push([r.start,r.end]),save:()=>false});
  t.after(()=>{document.removeEventListener("click",capture,true);dispose();host.remove();});
  await tick();
  const line=n=>host.querySelector('[data-line="'+n+'"] .co-preview-number');
  line(2).click();
  line(3).dispatchEvent(new window.MouseEvent("click",{bubbles:true,shiftKey:true}));
  assert.deepEqual(selected,[[2,2],[2,3]]);assert.deepEqual(opened,[]);
  line(3).dispatchEvent(new window.MouseEvent("click",{bubbles:true,metaKey:true}));
  host.querySelector(".co-file").click();
  assert.deepEqual(opened,[3,1]);assert.equal(selected.length,2);
  assert.deepEqual(external,[]);assert.equal(host.querySelectorAll('a[href^="co-git:"]').length,0);
});

test("a single selected node leads to preview, then explicit write, without a self-navigation button",async t=>{
  const {seed,lines}=setup(),writes=[];
  const w=new api.DraftWorkbench({},{get:async()=>lines},{seeds:[seed],cache:{},write:async r=>writes.push(r),done:()=>{}});
  w.open();t.after(()=>w.modalEl.remove());
  const q=s=>w.contentEl.querySelector(s);
  const visible=name=>[...w.contentEl.querySelectorAll("button")].find(b=>!b.hidden&&b.textContent===name);
  const cta=()=>q(".co-draft-foot .mod-cta:not([hidden])");
  assert.equal(visible("下一项"),undefined);
  assert.equal(visible("上一项"),undefined);
  assert.equal(q(".co-draft-position").textContent,"仅选中 1 个节点");
  const detail=q(".co-editor-fields textarea");
  detail.value="通过配置实例化 Hypervisor";
  detail.dispatchEvent(new window.Event("input"));
  assert.equal(visible("确认写入"),undefined);
  assert.equal(cta().textContent,"预览差异");
  cta().click();await tick();
  assert.equal(writes.length,0);
  assert.match(q(".co-draft-diff").textContent,/实例化 Hypervisor/);
  assert.equal(cta().textContent,"确认写入");assert.ok(!cta().disabled);
  visible("返回编辑").click();await tick();
  assert.equal(visible("确认写入"),undefined);
  assert.equal(q(".co-editor-fields textarea").value,detail.value);
  cta().click();await tick();cta().click();await tick();
  assert.equal(writes.length,1);assert.match(writes[0][0].after,/实例化 Hypervisor/);
});

test("navigation follows selected nodes across notes and recovers when the focused node is excluded",async t=>{
  const {seed,lines}=setup();
  const seeds=[seed,{...seed,path:"Code/b.c.md"}];
  const w=new api.DraftWorkbench({},{get:async()=>lines},{seeds,cache:{},write:async()=>assert.fail(),done:()=>{}});
  w.open();t.after(()=>w.close());
  const q=s=>w.contentEl.querySelector(s);
  const nav=name=>[...w.contentEl.querySelectorAll("button")].find(b=>!b.hidden&&b.textContent===name);
  assert.equal(q(".co-draft-position").textContent,"1 / 2");
  nav("下一项").click();
  assert.equal(w.book.seed.path,seeds[1].path);
  assert.equal(q(".co-draft-position").textContent,"2 / 2");
  nav("上一项").click();assert.equal(w.book.seed.path,seed.path);
  q(".co-draft-row input").click();
  assert.equal(nav("上一项"),undefined);
  nav("定位选中项").click();assert.equal(w.book.seed.path,seeds[1].path);
  assert.equal(nav("下一项"),undefined);
  q(".co-draft-row.is-active input").click();
  assert.equal(q(".co-draft-position").textContent,"未选中节点");
  assert.equal(nav("定位选中项"),undefined);
  nav("撤销").click();nav("撤销").click();
  assert.equal(q(".co-draft-position").textContent,"1 / 2");
});
