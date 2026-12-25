const test=require("node:test"),assert=require("node:assert/strict");
const {api,host,mount,undo,tick,window,warnings}=require("./host.cjs");
const sha="a".repeat(40),next="b".repeat(40),third="c".repeat(40);
const prefix="https://github.com/demo/linux/blob/"+sha+"/fs/namei.c#L";
const source=api.parseRef(prefix+"1-L4"),target=api.versionTarget(source,next).ref;
const old=["int fast(void)","{","  return 1;","}","","int slow(void)","{","  int x = 2;","  probe();","  return x;","}"];
const newer=["// comment",...old.map(s=>s.replace("x = 2","x = 3"))];
const doc=[
  "[[Sample#^co-fast]]","", "<!-- code-outline format=1 -->","## fast() · Linux 6.12",
  "- [fast()]("+prefix+"1-L4) 快速 <!-- co-type function --> <!-- co-status done --> <!-- co-group co-a --> ^co-fast",
  "  - [exit]("+prefix+"3) 结束 <!-- co-type block --> ^co-exit",
  "    - [L3]("+prefix+"3) 💬 命中",
  "","<!-- code-outline format=1 -->","## slow() · Linux 6.12",
  "- [slow()]("+prefix+"6-L11) 慢速 <!-- co-type function --> <!-- co-status done --> <!-- co-future test --> ^co-slow",
  "  - [set]("+prefix+"8) 修改 <!-- co-status done --> ^co-set",
  "  - [probe]("+prefix+"9) 调用 <!-- co-status done --> ^co-probe",
  "    - [L9]("+prefix+"9) 💬 仍然有效","","Other text."
].join("\n");
const plan=(tree,lines=newer)=>api.planFile(tree,source,target,old,lines);
const apply=(tree,picks)=>api.applyText(tree.text,api.applyFile(tree,picks,"Linux 6.18"));
const snapshot=text=>({nodes:api.parseEntries(text).map(entry=>({path:"Sample.md",entry})),failed:[]});
const query=sel=>{const el=document.querySelector(sel);assert(el,sel+" "+warnings.at(-1));return el;};
test("file migration shares exact text, shifts nested notes, isolates changes and preserves references",()=>{
  const tree=new api.OutlineTree(doc),rows=plan(tree);
  assert.deepEqual(rows.map(r=>r.kind),["shift","review"]);
  assert.deepEqual(rows[1].choices.map(c=>c.changed),[true,true,false]);
  assert.throws(()=>apply(tree,[{row:rows[1],action:"share"}]),/共享/);
  const text=apply(tree,[{row:rows[0],action:"share"},{row:rows[1],action:"copy"}]);
  assert(text.startsWith("[[Sample#^co-fast]]"));
  const migrated=new api.OutlineTree(text);
  assert.equal(migrated.nodes.length,8);
  assert.equal(migrated.byId.get("co-set").entry.status,"done");
  assert.deepEqual(migrated.nodes.slice(5).map(n=>n.entry.status),["review","review","done"]);
  assert.deepEqual(migrated.nodes.slice(5).map(n=>n.entry.ref.start),[7,9,10]);
  assert.equal(migrated.nodes[7].entry.lineNotes.get(10),"仍然有效");
  assert(migrated.nodes[5].entry.unknownMetadata.includes("<!-- co-future test -->"));
  assert.equal(api.groupId(migrated.nodes[5].entry),api.groupId(migrated.byId.get("co-slow").entry));
  assert.deepEqual(plan(migrated).map(r=>r.kind),["exists","exists"]);
  const snap=snapshot(text.replace("💬 命中","💬 更新")),projected=api.withReuse(snap);
  const hit=api.sourceMatches(projected.nodes,api.parseRef(prefix.replace(sha,next)+"4"),"find").matches[0];
  assert.equal(hit.entry.id,"co-exit");assert.equal(hit.entry.lineNotes.get(4),"更新");
  assert.equal(hit.version,"Linux 6.18");
  const vim=api.editorSnapshot(snap).files["demo/linux/fs/namei.c"];
  assert.deepEqual(vim.filter(e=>e.id==="co-exit").map(e=>e.lines),[{3:"更新"},{4:"更新"}]);
  assert.equal(api.withReuse(snapshot(text.replace("1-L4","1-L3"))).nodes.length,8);
});
test("two copies in one operation retain independent IDs and do not propagate shared metadata",()=>{
  const tree=new api.OutlineTree(doc),rows=plan(tree,old);
  assert.equal(rows[0].kind,"same");
  const aliased=new api.OutlineTree(apply(tree,rows.map(row=>({row,action:"share"}))));
  const copied=api.planFile(aliased,source,api.versionTarget(source,third).ref,old,newer);
  const text=apply(aliased,copied.map(row=>({row,action:"copy"})));
  const all=api.parseEntries(text);
  assert.equal(all.length,10);
  assert.equal(new Set(all.map(e=>e.id)).size,10);
  assert.equal(api.withReuse(snapshot(text)).nodes.length,15);
  assert.equal(all.slice(5).flatMap(api.bindings).length,0);
});
test("ambiguous definitions, changed annotations, different files and missing symbols never silently map",()=>{
  const tree=new api.OutlineTree(doc);
  assert.equal(plan(tree,newer.concat(old.slice(0,4)))[0].kind,"manual");
  assert.equal(plan(tree,newer.slice(0,5))[1].kind,"manual");
  assert.throws(()=>api.planFile(tree,source,{...target,path:"other.c"},old,newer),/路径/);
  const annotated=new api.OutlineTree(doc.replace("  - [probe]", "    - [L8]("+prefix+"8) 💬 changed\n  - [probe]"));
  const row=plan(annotated)[1];
  assert.equal(row.kind,"manual");assert.match(row.reason,/批注/);
  assert.throws(()=>apply(annotated,[{row,action:"copy"}]),/失效/);
  const outside=new api.OutlineTree(doc.replace(prefix+"3)",prefix.replace("namei.c","other.c")+"3)"));
  assert.equal(plan(outside)[0].kind,"manual");
});
function setup(t){
  const storage=new Map();
  Object.defineProperty(window,"localStorage",{configurable:true,value:{
    getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),clear:()=>storage.clear()
  }});
  host.requestUrl=async({url})=>({status:200,text:(url.includes(next)?newer:old).join("\n")});
  const plugin=new api.Plugin();plugin.onload();
  const view=mount(doc,plugin.extension);
  plugin.active={editor:{cm:view},getMode:()=>"source"};
  plugin.app.workspace.getLeavesOfType=()=>[{view:plugin.active}];
  t.after(()=>{plugin.onunload();view.destroy();document.querySelectorAll(".co-modal,.co-reader").forEach(e=>e.remove());window.localStorage.clear();});
  return {plugin,view};
}
async function preview(plugin){
  plugin.commands.find(c=>c.id==="migrate-file").callback();
  query(".co-file-version .co-version-target").value=next;
  query('[aria-label="目标版本别名"]').value="Linux 6.18";
  query(".co-file-load").click();await tick();
}
test("real CM transaction, version perspective, shared source preview, local persistence and one undo",async t=>{
  const {plugin,view}=setup(t);await preview(plugin);
  assert.equal(view.state.doc.toString(),doc);
  assert.equal(query('[data-kind="review"] select').value,"skip");
  query(".co-file-actions button").click();
  query(".co-file-save").click();await tick();
  assert(!document.querySelector(".co-file-version"),document.querySelector(".co-file-version")?.textContent);
  const root=api.parseEntries(view.state.doc.toString()).find(e=>e.ref.sha===next);
  const library=plugin.library,key="demo/linux@"+next;
  library.select(key);await tick();
  assert(view.dom.querySelector('[data-co-id="'+root.id+'"]'));
  assert(!view.dom.querySelector('[data-co-id="co-slow"]'));
  assert.equal(new api.KnowledgeLibrary(plugin.app,plugin.index,async()=>{}).version,key);
  const reading=await library.reading(view);
  assert.equal(reading.nodes.length,5);
  assert(reading.nodes.every(n=>n.entry.ref.sha===next));
  const shared=reading.nodes.find(n=>n.entry.id==="co-exit");
  await plugin.openIndexed(shared,view);await tick();
  assert.match(query(".co-shared-reader").textContent,/命中/);
  assert.match(query(".co-shared-reader a").href,/#L4$/);
  assert(!document.querySelector(".co-shared-reader .co-line-add"));
  query(".co-shared-reader").remove();
  library.select("");await tick();
  assert(view.dom.querySelector('[data-co-id="co-slow"]'));
  assert(undo(view));assert.equal(view.state.doc.toString(),doc);
});
test("stale file preview cannot overwrite live edits",async t=>{
  const {plugin,view}=setup(t);await preview(plugin);
  view.dispatch({changes:{from:0,insert:"draft\n"}});
  query(".co-file-save").click();await tick();
  assert.equal(view.state.doc.toString(),"draft\n"+doc);
  assert.match(query(".co-file-version").textContent,/已变化/);
});
test("a mixed shared and copied version can be migrated again without chaining references",()=>{
  const tree=new api.OutlineTree(doc);
  const first=apply(tree,plan(tree).map(row=>({row,action:row.kind==="shift"?"share":"copy"})));
  const second=new api.OutlineTree(first);
  const rows=api.planFile(second,target,api.versionTarget(target,third).ref,newer,["// added",...newer]);
  assert.deepEqual(rows.map(row=>row.kind),["shift","shift"]);
  const result=apply(second,rows.map(row=>({row,action:"share"})));
  const nodes=api.withReuse(snapshot(result)).nodes.filter(n=>n.entry.ref.sha===third);
  assert.equal(nodes.length,5);
  assert.equal(nodes.find(n=>n.entry.id==="co-exit").entry.lineNotes.get(5),"命中");
  assert.equal(nodes.find(n=>n.entry.id==="co-exit").shared.origin.sha,sha);
  assert.equal(nodes.find(n=>n.entry.title==="probe").entry.lineNotes.get(11),"仍然有效");
});
