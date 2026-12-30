const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const {api,window,undo,host,warnings}=require("./host.cjs");
const {setup,wait}=require("./reference-fixture.cjs");
const command=(p,id)=>p.commands.find(c=>c.id===id).callback();
const sample=name=>fs.readFileSync("tests/fixtures/mixed-vfs/VFS-"+name+".md","utf8");
const path="VFS-Call-Chain.md";
const doc=sample("Call-Chain");
function graph(){
  const nodes=api.parseEntries(doc).map(entry=>({entry,path}));
  const catalog=new api.ReferenceCatalog({},nodes);
  return {nodes,catalog,get:id=>catalog.locate(path,"co-"+id)};
}

test("VFS evidence resolves across both topics, lifecycle and three independent dispatch targets",()=>{
  const {nodes,catalog,get}=graph(),source=get("dispatch");
  const rows=api.relationIndex(nodes,catalog);
  assert.equal(rows.length,8);assert(rows.every(r=>!r.error));
  const calls=api.callEdges(catalog,{nodes});
  assert.deepEqual(calls.outgoing.get(get("lookup-slow")).map(edge=>[edge.to.entry.id,edge.record.evidence.start]),
    [["co-ext4",4215],["co-xfs",1150],["co-overlay",1400]]);
  assert.equal(catalog.definition(source),undefined);
  const original=api.relations(source.entry.detail);
  const removed=api.editRelation(source,original[1]);
  assert.deepEqual(api.relations(removed).map(r=>r.link),["#^co-ext4","#^co-overlay"]);
  const input={line:1732,kind:"待确认",condition:"条件仍需复核"};
  source.entry.detail=api.editRelation(source,original[1],{input,link:"#^co-xfs",target:get("xfs")});
  const updated=api.callEdges(catalog,{nodes});
  assert.equal(updated.candidates.length,1);
  assert.equal(updated.incoming.get(get("xfs")),undefined);
  assert.equal(updated.outgoing.get(get("lookup-slow")).length,2);
  assert.equal(api.relations("~~~\n"+removed+"\n~~~").length,0);
  assert.equal(api.relations(api.proseEditor(removed).merge("new")).length,2);
  source.entry.ref=api.parseRef(source.entry.ref.url.replace(source.entry.ref.sha,"f".repeat(40)));
  assert(!api.callEdges(catalog,{nodes}).outgoing.has(get("lookup-slow")));
  const field=api.accessIndex(nodes,()=>{}).to(get("dseq"));
  assert.deepEqual(field.map(r=>[r.access.line,r.access.object,r.access.operation]),[[1678,"parent","校验"],[1677,"dentry","初始化"],[2237,"dentry","读取"],[2817,"dentry","写入"]]);
  const contexts=["Summary","Sequence"].map(name=>{
    const [block]=api.parseReferences(sample(name));
    for(const l of block.links)assert(catalog.lookup(l.link,name+".md"),l.link);
    return block.links.find(l=>catalog.lookup(l.link,name+".md")===get("parent-check")).context.markdown;
  });
  assert.notEqual(...contexts);
});
test("relationship editor removes a single implementation, undo restores every source byte",async t=>{
  const {p,open}=setup(t),v=open(path,doc);
  const node=api.parseEntries(doc).find(n=>n.id==="co-dispatch");
  const count=async()=>(await p.index.refresh(v)).nodes.find(n=>n.path===path&&n.entry.id===node.id).entry.implementations;
  assert.equal(await count(),3);
  p.relations(v,node);await wait();
  const remove=document.querySelectorAll(".co-relation-remove");
  assert.equal(remove.length,3);
  remove[1].click();await wait();
  const updated=api.parseEntries(v.state.doc.toString()).find(n=>n.id===node.id);
  assert.equal(api.relations(updated.detail).length,2);
  assert.equal(await count(),2);
  assert(undo(v));assert.equal(v.state.doc.toString(),doc);
  p.overview(v,node);
  document.querySelector(".co-map-tabs button:last-child").click();await wait();
  assert.equal(document.querySelectorAll(".co-map-out .co-map-edge").length,3);
  assert.match(document.querySelector(".co-map-out").textContent,/ASCII/);
});
test("batch changes status and moves selected subtrees as one isolated transaction",async t=>{
  const mixed=new api.OutlineTree(doc);
  assert.throws(()=>api.batchEdit(mixed,new Set(["co-check","co-valid"]),"done","co-lookup"),/fs\/namei.c.*冲突/);
  const archive=fs.readFileSync("examples/Code/linux/fs/namei.c.md","utf8");
  const {p,open}=setup(t),v=open(path,archive);
  command(p,"batch-organize");
  const q=selector=>document.querySelector(selector);
  for(const id of ["co-check","co-valid"])q('.co-batch-row input[value="'+id+'"]').click();
  q(".co-batch-status").value="done";
  q(".co-batch-parent").value="co-lookup";
  q(".co-batch-apply").click();
  const tree=new api.OutlineTree(v.state.doc.toString());
  for(const id of ["co-check","co-valid"]){
    assert.equal(tree.byId.get(id).parent.entry.id,"co-lookup");
    assert.equal(tree.byId.get(id).entry.status,"done");
  }
  assert.equal(tree.byId.get("co-parent-check").parent.entry.id,"co-rcu");
  assert(undo(v));assert.equal(v.state.doc.toString(),archive);
  assert.throws(()=>api.batchEdit(tree,new Set(["co-lookup"]),"done","co-rcu"),/后代/);
  assert.throws(()=>api.batchEdit(tree,new Set(["co-check","co-path"]),"done","co-rcu"),/同一大纲/);
  assert.throws(()=>api.batchEdit(new api.OutlineTree(fs.readFileSync("examples/advanced/Code/linux/include/linux/dcache.h.md","utf8")),new Set(["co-dseq"]),"keep",""),/字段/);
});
test("favorites search by question and detect moved or duplicated blocks before navigation",async t=>{
  const storage=new Map(),old=Object.getOwnPropertyDescriptor(window,"localStorage");
  Object.defineProperty(window,"localStorage",{configurable:true,value:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)}});
  t.after(()=>Object.defineProperty(window,"localStorage",old));
  const {p,open}=setup(t),v=open(path,doc);
  const entry=api.parseEntries(doc).find(n=>n.id==="co-parent-check");
  await p.favorite(v,entry);assert.equal(p.favorites.read().length,1);
  command(p,"favorites");await wait();
  const filter=document.querySelector(".co-index-modal select");
  filter.value="question";filter.dispatchEvent(new window.Event("change"));
  assert.match(document.querySelector(".co-index-result").textContent,/为什么/);
  document.querySelector(".co-index-modal").remove();
  v.dispatch({changes:{from:v.state.doc.length,insert:"\n\n重号 ^co-parent-check"}});
  command(p,"favorites");await wait();
  assert(document.querySelector(".co-index-result").disabled);
  assert.match(document.querySelector(".co-index-results").textContent,/修复/);
  p.favorites.replace(p.favorites.read()[0],{path:"Moved.md",entry});
  assert.equal(p.favorites.read()[0].path,"Moved.md");
  assert.equal(undo(v),true);assert.equal(v.state.doc.toString(),doc);
});

test("editor actions distinguish source range, call line and annotation, and offer copying without a session",async t=>{
  const {p,open}=setup(t);
  host.requestUrl=async()=>({status:200,text:"line\n".repeat(12)});
  const base="https://github.com/test/linux/blob/"+"a".repeat(40)+"/demo.c#L";
  const text="- [root]("+base+"1-L12) <!-- co-type function --> ^co-fn\n  - [L4]("+base+"4) 💬 line note\n  - [site]("+base+"7-L9) <!-- co-type call --> ^co-site";
  open("Demo.md",text);
  document.querySelector(".co-open-editor").click();await wait();
  assert.match(warnings.at(-1).textContent,/未启用.*复制源码位置/);
  const jumps=[];p.store.openEditor=r=>jumps.push(r.url);
  document.querySelectorAll(".co-open-editor").forEach(b=>b.click());
  document.querySelector(".co-source-toggle").click();await wait();
  document.querySelector(".co-note-editor").click();
  assert.deepEqual(jumps,[base+"1-L12",base+7,base+4]);
});
test("relation removal rechecks conflicting windows before editing",async t=>{
 const {p,open}=setup(t),v=open(path,doc);
 p.relations(v,api.parseEntries(doc).find(n=>n.id==="co-dispatch"));await wait();
 open(path,doc+"\nchanged");document.querySelector(".co-relation-remove").click();await wait();
 assert.equal(v.state.doc.toString(),doc);assert(document.querySelector(".co-relations"));
});
