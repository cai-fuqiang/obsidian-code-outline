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
    if(name==="分支"){
      const owner=q('[aria-label="新增节点父节点"]');
      assert.match(owner.selectedOptions[0].textContent,/处理/);
      owner.value="co-root"; // Explicitly override the default, then test moving it back.
    }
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

function proposed(){
  const {ref,lines}=setup();
  const url=ref("1-L4").url;
  const seed={path:"Code/a.c.md",before:"",exists:false,blocks:{a:"co-f"},itemRefs:{a:ref(2)},
    after:"- [f()]("+url+") <!-- co-type function --> <!-- co-group co-version --> ^co-f"};
  const b=new api.NodeDraft(seed);
  b.edit("co-f",{notes:[[2,"first"]]});
  seed.after=b.result().after;
  return {seed,ref,lines};
}
test("four old edits rebase as one on the same function with additional inbox annotations",()=>{
  const {seed,ref}=proposed(),draft=new api.NodeDraft(seed);
  draft.edit("co-f",{notes:[]});
  draft.edit("co-f",{note:"summary"});
  draft.edit("co-f",{detail:"draft"});
  draft.edit("co-f",{detail:"final"});
  const saved=draft.save();
  assert.equal(saved.ops.length,1);
  const legacy=JSON.parse(JSON.stringify({...saved,ops:draft.checkpoint().ops}));
  assert.equal(legacy.ops.length,4);
  const more=new api.NodeDraft(seed);
  more.edit("co-f",{notes:[[2,"first"],[3,"second"]]});
  const fresh={...seed,after:more.result().after.replace("^co-f","^co-fresh"),
    blocks:{a:"co-fresh",b:"co-fresh"},itemRefs:{a:ref(2),b:ref(3)}};
  const next=new api.NodeDraft(fresh);
  assert.deepEqual(next.resume(legacy),[]);
  const e=next.value("co-fresh");
  assert.equal(e.note,"summary");assert.equal(e.detail,"final");
  assert.deepEqual([...e.lineNotes],[[3,"second"]]);
  assert.deepEqual(next.result().blocks,fresh.blocks);
  const conflict=new api.NodeDraft({...fresh,after:fresh.after.replace("first","external")});
  assert.equal(conflict.resume(legacy).length,1);
  assert.equal(conflict.value("co-fresh").lineNotes.get(2),"external");
  const unrelated=new api.NodeDraft({...fresh,blocks:{b:"co-fresh"}});
  const lost=unrelated.resume(legacy);
  assert.equal(lost.length,1);
  assert.equal(unrelated.value("co-fresh").detail,"");
  unrelated.applySnapshot("co-fresh",lost[0],saved.keys["co-f"]);
  assert.deepEqual([...unrelated.value("co-fresh").lineNotes],[[3,"second"]]);
});

test("workbench exposes type and parent on a new top-level definition, preserving metadata, review and undo",async t=>{
  const {seed,lines}=proposed(),cache={},writes=[];
  const w=new api.DraftWorkbench({},{get:async()=>lines},{cache,seeds:[seed],write:async r=>writes.push(...r),done:()=>{}});
  w.open();t.after(()=>w.modalEl.remove());await tick();
  const q=s=>w.contentEl.querySelector(s);
  const btn=name=>[...w.contentEl.querySelectorAll("button")].find(b=>b.textContent===name);
  const type=()=>q('.co-editor-fields select[aria-label="节点类型"]');
  const parent=()=>q('.co-editor-fields select[aria-label="父节点"]');
  const change=kind=>{
    type().value=kind;type().dispatchEvent(new window.Event("change"));
    assert.equal(type().value,kind,String(warnings.at(-1)));
  };
  assert.equal(type().value,"function");assert.ok(parent().disabled);
  assert.match(parent().textContent,/顶层/);
  const input=q(".co-editor-fields textarea");
  input.value="review";input.dispatchEvent(new window.Event("input"));
  change("block");
  assert.match(parent().textContent,/f\(\)/);
  assert.equal(w.book.node(w.id).entry.ref.start,2);
  assert.equal(w.book.node(w.id).entry.ref.end,2);
  assert.equal(w.book.value(w.id).style.icon,"layers");
  change("flow");change("call");
  btn("撤销").click();assert.equal(type().value,"flow");
  btn("重做").click();assert.equal(type().value,"call");
  change("function");
  assert.equal(w.book.tree.nodes.length,1);assert.equal(w.book.node(w.id).entry.ref.start,1);
  assert.match(w.book.result().after,/co-group co-version/);
  change("block");
  const replay=new api.NodeDraft(seed);
  assert.deepEqual(replay.resume(JSON.parse(JSON.stringify(cache[seed.path]))),[]);
  assert.deepEqual(replay.result(),w.book.result());
  await confirmDraft();
  const result=writes[0],tree=new api.OutlineTree(result.after),child=tree.byId.get(result.blocks.a);
  assert.equal(child.entry.kind,"block");assert.equal(child.entry.detail,"review");
  assert.deepEqual([...child.entry.lineNotes],[[2,"first"]]);
  assert.equal(child.parent.entry.kind,"function");
  assert.deepEqual(child.parent.entry.unknownMetadata,["<!-- co-group co-version -->"]);
  assert.deepEqual(child.entry.unknownMetadata,[]);
});

test("manual drafts can switch fragment kinds but cannot change existing or member definitions",()=>{
  const {book,ref,seed}=setup();
  const id=book.add("co-root",ref(2),"block","part");
  book.edit(id,{style:{color:"red",icon:"layers"},note:"saved"});
  book.retype(id,"call");
  assert.deepEqual(book.value(id).style,{color:"red",icon:"arrow-up-right"});
  assert.throws(()=>book.retype(id,"function"));
  assert.throws(()=>book.retype("co-root","call"));
  const replay=new api.NodeDraft(seed);
  assert.deepEqual(replay.resume(book.save()),[]);
  assert.deepEqual(replay.result(),book.result());
  const member=new api.NodeDraft({...seed,root:"co-class",before:"",blocks:{},
    after:"- [C]("+ref("1-L4","lib.rs").url+") <!-- co-type class --> ^co-class\n  - [run()]("+ref("2-L3","lib.rs").url+") <!-- co-type function --> ^co-run"});
  assert.throws(()=>member.retype("co-run","block"));
  assert.throws(()=>member.retype("co-class","function"));
});


test("add dialog filters parents by range and commits the selected flow under its parent",async t=>{
  const {seed,lines,ref}=setup();
  const draft=new api.NodeDraft(seed);
  const parent=draft.add("co-root",ref("2-L3"),"block","inside");
  draft.add("co-root",ref(1),"block","outside");
  const w=new api.DraftWorkbench({},{get:async()=>lines},{cache:{[seed.path]:draft.save()},seeds:[seed],write:async()=>{},done:()=>{}});
  w.open();t.after(()=>w.close());await tick();
  const el=name=>w.contentEl.querySelector('.co-draft-add [aria-label="'+name+'"]');
  const click=name=>[...w.contentEl.querySelectorAll("button")].find(e=>e.textContent===name).click();
  click("＋ 添加");
  el("源码范围").value="2";el("新增节点类型").value="flow";
  el("新增节点类型").dispatchEvent(new window.Event("change"));
  assert.deepEqual([...el("新增节点父节点").options].map(o=>o.value),["co-root",parent]);
  el("新增节点父节点").value=parent;
  click("加入草稿");await tick();
  assert.equal(w.book.value(w.id).kind,"flow",String(warnings.at(-1)));
  assert.equal(w.book.node(w.id).parent.entry.id,parent);
  assert.match(w.book.result().after,/co-type flow/);
});

test("converted functions replay with extra selected lines and leave no empty owner on exclusion",()=>{
  const {seed,ref}=proposed(),draft=new api.NodeDraft(seed);
  draft.retype("co-f","block");draft.edit("co-f",{note:"saved"});
  const more=new api.NodeDraft(seed);
  more.edit("co-f",{notes:[[2,"first"],[3,"second"]]});
  const fresh={...seed,after:more.result().after.replace("^co-f","^co-new"),blocks:{a:"co-new",b:"co-new"},itemRefs:{a:ref(2),b:ref(3)}};
  const resumed=new api.NodeDraft(fresh);
  assert.deepEqual(resumed.resume(draft.save()),[]);
  assert.equal(resumed.value("co-new").ref.end,3);
  assert.equal(resumed.value("co-new").lineNotes.get(3),"second");
  assert.equal(resumed.value("co-new").note,"saved");
  resumed.apply({type:"toggle",id:"co-new"});
  assert.equal(resumed.result(),undefined);
  resumed.apply({type:"toggle",id:"co-new"});
  assert.deepEqual(resumed.result().blocks,fresh.blocks);
});

test("pending lines survive regenerated IDs, require an exact source, and block destructive structural changes",async t=>{
  const {seed,lines}=proposed(),cache={};
  const opts={seeds:[seed],cache,persist:async()=>{},write:async()=>assert.fail(),done:()=>{}};
  const w=new api.DraftWorkbench({},{get:async()=>lines},opts);
  w.open();t.after(()=>w.modalEl.remove());await tick();
  const q=s=>w.contentEl.querySelector(s);
  q('[data-line="4"] .co-line-add').click();
  const input=q(".co-line-input");
  input.value="原文";input.dispatchEvent(new window.Event("input"));
  const type=q(".co-draft-kind");
  type.value="flow";type.dispatchEvent(new window.Event("change"));
  assert.equal(w.book.value(w.id).kind,"function");
  q(".co-draft-row input").click();
  assert.ok(!w.book.disabled(w.book.node(w.id)));
  const saved=JSON.parse(JSON.stringify(cache[seed.path]));
  assert.equal(saved.ops.length,1);
  const child=new api.NodeDraft({...seed,after:seed.after.replace("^co-f","^co-next"),blocks:{a:"co-next"}});
  const restored=[];
  assert.deepEqual(child.resume(saved,(id,line)=>restored.push([id,line])),[]);
  assert.deepEqual(restored,[["co-next",{line:4,draft:"原文"}]]);
  assert.equal(child.resume(saved).length,1);
  saved.ops[0].file+="other";
  assert.equal(child.resume(saved,()=>assert.fail()).length,1);
  input.dispatchEvent(new window.KeyboardEvent("keydown",{key:"Escape"}));
  assert.deepEqual(cache,{});
});
