const test=require("node:test"),assert=require("node:assert/strict");
const {api,host,mount,undo}=require("./host.cjs");
const vfs=require("./vfs-archive.cjs");
const base="https://github.com/team/sample/blob/"+"b".repeat(40)+"/";
const source=["int count(void) {",...Array(20).fill("  ++value;"),"  return value;","}"];
const ref=(span,file="src/example.c")=>api.parseRef(base+file+"#L"+span);
const row=(line,file)=>({ids:[String(line)],text:"观察 "+line,ref:ref(line,file)});
const file="Code/sample/src/example.c.md";

function setup(lines=source){
  const {app,index,docs}=vfs.vaultFixture();
  docs.clear();
  let reads=0;
  const store={get:async()=>{reads++;if(!lines)throw Error("offline");return lines;}};
  app.vault.create=async(path,text)=>{
    if(docs.has(path))throw Error("exists");
    docs.set(path,text);
    return app.vault.getFileByPath(path);
  };
  const service=new api.ArchiveService(app,store,index,()=>new Set());
  return {docs,service,batch:new api.ReadingArchive(service),reads:()=>reads};
}

test("twenty lines yield one function, for a new archive and an existing function",async()=>{
  for(const existing of [false,true]){
    const {batch,docs,reads}=setup();
    if(existing)docs.set(file,"- [count()]("+ref("1-L23").url+") 原注释 <!-- co-type function --> ^co-original");
    const rows=Array.from({length:20},(_,i)=>row(i+2));
    for(const r of rows){
      const s=await batch.suggest(r);
      assert.equal(s.mode,"line");assert.equal(s.reason,undefined);
      assert.match(s.group,/count/);assert.match(s.source,/›/);
      Object.assign(r,{target:s.target,path:s.path,mode:s.mode});
    }
    assert.equal(reads(),1);
    const patch=await batch.preview(rows);
    assert.equal(reads(),2);assert.equal(docs.get(file)??"",patch.before);
    const entries=api.parseEntries(patch.after);
    assert.equal(entries.length,1);
    const [e]=entries;
    assert.equal(e.kind,"function");
    assert.equal(e.lineNotes.size,20);
    if(existing){assert.equal(e.id,"co-original");assert.equal(e.note,"原注释");}
    for(const r of rows){
      assert.equal(e.lineNotes.get(r.ref.start),r.text);
      assert.equal(patch.blocks[r.ids[0]],e.id);
    }
    assert.equal(docs.size,Number(existing));
    await batch.write(patch);
    assert.equal(reads(),3);
    assert.equal(docs.get(file),patch.after);
    await assert.rejects(batch.write(patch),/失效/);
  }
});

test("VFS 1678 keeps the step ID, field link, status and original detail for a merged answer",async()=>{
  const {service,docs}=vfs.vaultFixture();
  const from=vfs.mixed.match(/      <!-- co-detail -->[\s\S]*?      <!-- \/co-detail -->/)[0];
  const original=docs.get(vfs.path).replace("^co-parent-check","^co-parent-check\n"+from);
  docs.set(vfs.path,original);
  const entry=api.parseEntries(original).find(e=>e.id==="co-parent-check");
  const batch=new api.ReadingArchive(service);
  const p={ids:["question","answer"],ref:entry.ref,text:"核对父目录在查找期间是否变更。"};
  const suggestion=await batch.suggest(p);
  assert.equal(suggestion.target,entry.id);assert.equal(suggestion.mode,"detail");
  assert.match(suggestion.targets[0].existing,/dentry.d_seq/);
  const patch=await batch.preview([p]);
  assert.equal(patch.blocks.question,entry.id);assert.equal(patch.blocks.answer,entry.id);
  const edited=api.parseEntries(patch.after).find(e=>e.id===entry.id);
  assert.equal(edited.note,entry.note);assert.equal(edited.status,"question");
  assert.equal(edited.detail,entry.detail+"\n\n"+p.text);
  assert.equal(docs.get(vfs.path),original);
  await batch.write(patch);assert.equal(docs.get(vfs.path),patch.after);
});

test("overlapping steps, line conflicts, and append preserve both texts without duplicating blocks",async()=>{
  const {batch,service,docs}=setup();
  const first=await batch.preview([row(2),row("3-L7")]);
  await batch.write(first);
  const [fn,step]=api.parseEntries(docs.get(file));
  assert.equal(step.kind,"block");assert.deepEqual([step.ref.start,step.ref.end],[3,7]);
  const second=new api.ReadingArchive(service);
  const line={...row(2),text:"另一个想法"},range={...row("3-L7"),text:"更多说明"};
  const advice=await second.suggest(line);
  assert.match(advice.reason,/已有/);assert.equal(advice.mode,"detail");assert.equal(advice.target,fn.id);
  const patch=await second.preview([{...line,mode:"line"},range]);
  const [f,e]=api.parseEntries(patch.after);
  assert.equal(f.lineNotes.get(2),"观察 2 · 另一个想法");assert.equal(f.lineNotes.size,1);
  assert.equal(e.detail,range.text);assert.equal(e.id,step.id);
  await assert.rejects(second.preview([{...range,mode:"block",target:fn.id}]),/已有/);
  await assert.rejects(second.preview([range,range]),/重复/);
  await assert.rejects(second.preview([{...range,text:"<!-- \/co-detail -->"}]),/标记/);
});

test("multiple archives require selection. A stale target, external edit, or invalid receipt guard cancels writes",async()=>{
  const {batch,docs,service}=setup();
  const text=(await batch.preview([row(3)])).after;
  docs.set(file,text);docs.set("Other.md",text);
  const review=new api.ReadingArchive(service),p=row(5);
  const advice=await review.suggest(p);
  assert.equal(advice.paths.length,2);assert.match(advice.reason,/多个/);
  await assert.rejects(review.preview([p]),/多个/);
  assert.equal((await review.suggest({...p,path:"Moved.md"})).target,"");
  p.path="Other.md";
  const patch=await review.preview([p]);
  let log=0;
  docs.set("Other.md",text+"\n外部修改");
  await assert.rejects(review.write(patch,async()=>{log++;}),/变化/);
  assert.equal(log,0);
  docs.set("Other.md",text);
  const stale=await review.preview([p]);
  p.target="co-incorrect";
  await assert.rejects(review.write(stale),/选择/);
  await assert.rejects(review.preview([p]),/变化/);
  p.target=advice.target;
  const safe=await review.preview([p]);
  await assert.rejects(review.write(safe,async()=>{throw Error("disk full");}),/disk full/);
  assert.equal(docs.get("Other.md"),text);
  const approved=await review.preview([p]);
  await assert.rejects(new api.ReadingArchive(service).write(approved),/失效/);
  await review.write(approved);assert.equal(docs.get("Other.md"),approved.after);
  assert.equal(docs.get(file),text);
});

test("fields, shared snapshots, unavailable source and Rust trait ambiguity are not guessed",async()=>{
  const {batch}=setup(["struct dentry {","  int a, b;","  int seq;","};"]);
  const ambiguous=row(2,"src/dcache.h"),single=row(3,"src/dcache.h");
  const s=await batch.suggest(ambiguous);
  const sameLine=setup(["int x() {} int y() {}"]);
  await assert.rejects(sameLine.batch.preview([row(1)]),/多个函数/);
  assert.equal(s.target,"");assert.equal(s.targets.length,2);
  await assert.rejects(batch.preview([ambiguous]),/多个/);
  const patch=await batch.preview([{...ambiguous,target:s.targets[1].id},single]);
  assert.deepEqual(api.parseEntries(patch.after).map(e=>e.title),["struct dentry","b","seq"]);
  const rust=setup(["trait A { fn run(); }","trait B { fn run(); }","struct Vm;",
    "impl A for Vm { fn run() {} } impl B for Vm { fn run() {} }"]).batch;
  const method=row(4,"src/lib.rs");
  await assert.rejects(rust.preview([method]),/Rust/);
  assert.equal((await rust.suggest(method)).targets.length,0);
  await assert.rejects(setup(null).batch.preview([row(2)]),/不可用/);
  const shared=setup(),from=ref("1-L23"),to=api.parseRef(from.url.replace("b".repeat(40),"c".repeat(40)));
  shared.docs.set(file,"- [count()]("+from.url+") <!-- co-type function --> "+api.reuseMarker(from,to,"test")+" ^co-count");
  await assert.rejects(shared.batch.preview([{...row(2),ref:to}]),/共享/);
});

test("one preview on open CodeMirror produces a single undoable edit, with no replay after undo",async t=>{
  const p=new api.Plugin();p.onload();
  const text="- [count()]("+ref("1-L23").url+") <!-- co-type function --> ^co-original";
  const cm=mount(text,p.extension,file),doc={path:file,extension:"md",stat:{mtime:1,size:text.length}};
  let disk=text;
  const view={file:doc,editor:{cm},getMode:()=>"source",save:async()=>{disk=cm.state.doc.toString();}};
  p.app.vault={getMarkdownFiles:()=>[doc],getFileByPath:path=>path===file?doc:null,
    getAbstractFileByPath:path=>path===file?doc:null,read:async()=>disk,cachedRead:async()=>disk,createFolder:async()=>{}};
  p.app.workspace.getLeavesOfType=()=>[{view}];
  host.requestUrl=async()=>({status:200,text:source.join("\n")});
  t.after(()=>{cm.destroy();p.onunload();});
  const batch=new api.ReadingArchive(p.archives);
  const stale=await batch.preview([row(2),row(3)]);
  disk+="\n外部修改";
  let intents=0;
  await assert.rejects(batch.write(stale,async()=>{intents++;}),/重新预览/);
  assert.equal(intents,0);assert.equal(cm.state.doc.toString(),text);
  disk=text;
  const patch=await batch.preview([row(2),row(3)]);
  await batch.write(patch);assert.equal(disk,patch.after);
  assert(undo(cm));assert.equal(cm.state.doc.toString(),text);
  await assert.rejects(batch.write(patch),/失效/);
});

test("original mixed VFS fixture can append to L1678 only in place, preserving field evidence",async()=>{
  const {service,docs}=vfs.vaultFixture(),batch=new api.ReadingArchive(service);
  docs.clear();docs.set("Mix.md",vfs.mixed);
  const entries=api.parseEntries(vfs.mixed),parent=entries.find(e=>e.id==="co-parent-check");
  const p={ref:parent.ref,ids:["q","a"],text:"检查父目录在查找期间的变化"};
  const suggestion=await batch.suggest(p);
  assert.match(suggestion.reason,/混排/);assert.equal(suggestion.target,parent.id);
  assert.match(suggestion.targets[0].existing,/dentry.d_seq/);
  await assert.rejects(batch.preview([{...p,mode:"block"}]),/混排/);
  const patch=await batch.preview([p]);
  assert.equal(docs.get("Mix.md"),vfs.mixed);
  await batch.write(patch);
  const next=api.parseEntries(docs.get("Mix.md"));
  assert.deepEqual(next.map(e=>e.id),entries.map(e=>e.id));
  assert.equal(next.find(e=>e.id===parent.id).detail,parent.detail+"\n\n"+p.text);
  assert.equal(docs.size,1);
});
