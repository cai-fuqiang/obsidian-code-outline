const test=require("node:test"),assert=require("node:assert/strict");
const {api}=require("./host.cjs"),{vaultFixture}=require("./vfs-archive.cjs");

const ref=(start,end=start,sha="a",file="main.c")=>api.parseRef(
  "https://github.com/lab/batch/blob/"+sha.repeat(40)+"/"+file+"#L"+start+(start===end?"":"-L"+end));
function setup(count=10,files={}){
  const {app,index,docs}=vaultFixture();
  docs.clear();
  app.vault.create=async(path,text)=>{
    assert.ok(!docs.has(path));docs.set(path,text);
    return app.vault.getFileByPath(path);
  };
  const lines=["int f(void) {",...Array(count).fill("  ++i;"),"}"];
  const store={get:async()=>lines};
  const service=new api.ArchiveService(app,store,index,()=>new Set());
  const session=new api.ReadingSession(app,store,service,files,()=>{});
  const data={round:{format:2,id:"queue",status:"finished"},items:[],receipts:{},issues:[],blocked:[],
    progress:{selected:[],merges:[],edits:{}}};
  const add=(id,r,fields={},edit={})=>{
    const node={title:id,note:"",detail:"",status:"",kind:"block",...fields};
    const item={id,seq:data.items.length+1,withdrawn:false,kind:"note",text:id,file:r.path,start:r.start,end:r.end,
      url:r.url,revision:1,record:{form:"node",content:node}};
    data.items.push(item);
    data.progress.edits[id]={mode:"block",node,revision:1,...edit};
    return item;
  };
  const collect=async()=>{
    const model=new api.ReadingRows(data);
    await Promise.all(model.rows.map(async r=>{r.result=await session.suggest(data,r.ids);}));
    model.recheck();
    return model;
  };
  const preview=ids=>session.preview(data,{kind:"selected",ids});
  return {add,collect,docs,preview,data,lines,session,app};
}
const safe=model=>model.rows.filter(r=>model.safe(r)).map(r=>r.item.id);
function three(){
  const ctx=setup();
  ctx.add("A",ref(2,3));ctx.add("B",ref(2));ctx.add("C",ref(4));
  return ctx;
}
test("containing siblings require explicit hierarchy and preview of C stays independent",async()=>{
  const {collect,data,preview}=three();
  const m=await collect();
  assert.deepEqual(safe(m),["C"]);
  assert.match(m.warning(m.byId.get("B")),/父|包含|层级/);
  const host=createDiv();
  let changed;
  m.renderHierarchy(host,m.byId.get("A"),ids=>{changed=ids;});
  assert.match(host.textContent,/建议.*B/);
  const button=[...host.querySelectorAll("button")].find(el=>el.textContent==="采用建议层级");
  assert.ok(button);button.click();
  assert.ok(changed.includes("B"));
  assert.equal(data.progress.edits.B.node.parentRecord,"A");
  assert.deepEqual(data.progress.selected,[]);
  const adopted=await collect();
  assert.deepEqual(safe(adopted),["A","B","C"]);
  const {patches:[patch],errors}=await preview(["B","C"]);
  assert.deepEqual(errors,[]);
  const tree=new api.OutlineTree(patch.after);
  assert.equal(tree.byId.get(patch.blocks.B).parent.entry.id,patch.blocks.A);
  assert.equal(tree.nodes.length,4);
});
test("selected batch explicitly isolates both sides of an unresolved containment",async()=>{
  const {preview,docs}=three();
  const {patches,errors}=await preview(["A","B","C"]);
  assert.equal(patches.length,1,errors.join("\n"));
  assert.deepEqual(Object.keys(patches[0].blocks),["C"]);
  assert.equal(docs.size,0);
  assert.match(errors.join(" "),/包含|层级/);
});
test("partial overlaps, duplicate definition, identical ranges and missing dependencies are local",async()=>{
  const {add,collect,preview}=setup();
  add("A",ref(2,4));add("B",ref(4,5));
  add("F",ref(1,12),{kind:"function"});add("G",ref(1,12),{kind:"function"});
  add("X",ref(6));add("Y",ref(6));add("Z",ref(7),{parentRecord:"missing"});add("ok",ref(8));
  const m=await collect();
  assert.deepEqual(safe(m),["ok"]);
  assert.match(m.warning(m.byId.get("A")),/交叉/);
  assert.match(m.warning(m.byId.get("F")),/函数|定义/);
  assert.match(m.warning(m.byId.get("X")),/同.*范围/);
  const {patches,errors}=await preview(m.rows.map(r=>r.item.id));
  assert.deepEqual(patches.map(p=>Object.keys(p.blocks)),[["ok"]],errors.join("\n"));
});
test("same line numbers in other files or revisions are independent, cross-version parents fail",async()=>{
  const {add,collect,preview}=setup();
  add("A",ref(2,3));add("B",ref(2,3,"b"));add("C",ref(2,3,"a","other.c"));
  add("D",ref(2,2,"b"),{parentRecord:"A"});
  const m=await collect();
  assert.deepEqual(safe(m),["A","B","C"]);
  const {patches,errors}=await preview(safe(m));
  assert.equal(patches.length,2,errors.join("\n"));
  assert.deepEqual(patches.flatMap(p=>Object.keys(p.blocks)).sort(),["A","B","C"]);
});
for(const count of [50,500])test(count+" structured sources preview as one atomic note with one shared function",async t=>{
  const {add,collect,preview}=setup(count);
  for(let i=0;i<count;i++)add("item"+i,ref(i+2),{detail:"审阅内容\n\n**说明**"});
  const start=performance.now();
  const m=await collect(),ids=safe(m);
  const grouped=performance.now();
  assert.equal(ids.length,count);
  const {patches,errors}=await preview(ids);
  const finished=performance.now();
  t.diagnostic("home "+Math.round(grouped-start)+" ms, preview "+Math.round(finished-grouped)+" ms");
  assert.deepEqual(errors,[]);assert.equal(patches.length,1);
  const tree=new api.OutlineTree(patches[0].after);
  assert.equal(tree.nodes.length,count+1);
  assert.equal(new Set(Object.values(patches[0].blocks)).size,count);
  for(const id of ids)assert.equal(tree.byId.get(patches[0].blocks[id]).entry.title,id);
});

const destination="Code/batch/main.c.md";
const root="- [f()]("+ref(1,12).url+") <!-- co-type function --> ^co-f";
test("different fields on one formal node merge; divergent edits only remove their own sources",async()=>{
  const {add,collect,docs,preview}=setup();
  docs.set(destination,root);
  const base={title:"f()",note:"",detail:"",status:""};
  const update=(id,fields)=>add(id,ref(1,12),{kind:"function",base,...base,...fields},
    {mode:"update",path:destination,target:"co-f"});
  update("N",{note:"备注"});
  update("D",{detail:"详细解释"});
  update("S",{status:"done"});
  const m=await collect();
  assert.deepEqual(safe(m),["N","D","S"]);
  const before=await preview(safe(m));
  assert.deepEqual(before.errors,[]);
  const [edited]=api.parseEntries(before.patches[0].after);
  assert.equal(edited.note,"备注");assert.equal(edited.detail,"详细解释");assert.equal(edited.status,"done");
  update("N2",{note:"独立说明"});
  const after=await collect();
  assert.deepEqual(safe(after),["D","S"]);
  assert.match(after.warning(after.byId.get("N")),/字段/);
  const next=await preview(["N","D","S","N2"]);
  assert.deepEqual(Object.keys(next.patches[0].blocks),["D","S"]);
  assert.equal(api.parseEntries(next.patches[0].after)[0].note,"");
  assert.equal(docs.get(destination),root);
});

test("a discontinuous formal range accepts children in either part and excludes gaps and partial crossings",async()=>{
  const {add,collect,docs,preview}=setup();
  docs.set(destination,root+"\n  - [分段]("+ref(2,8).url+") <!-- co-type block --> <!-- co-ranges 2-3,7-8 --> ^co-segments");
  add("inside",ref(2));add("gap",ref(5));add("other",ref(8));add("cross",ref(3,4));
  const model=await collect();
  assert.deepEqual(safe(model),["inside","gap","other"]);
  assert.match(model.warning(model.byId.get("cross")),/冲突|交叉/);
  const {patches:[p],errors}=await preview(["inside","gap","other","cross"]);
  assert.ok(p,errors.join("\n"));
  assert.equal(p.blocks.cross,undefined);
  const tree=new api.OutlineTree(p.after);
  assert.equal(tree.byId.get(p.blocks.inside).parent.entry.id,"co-segments");
  assert.equal(tree.byId.get(p.blocks.other).parent.entry.id,"co-segments");
  assert.equal(tree.byId.get(p.blocks.gap).parent.entry.id,"co-f");
});

test("local preview uses temporary fields, selected siblings and shared middle ancestors, with no side effects",async()=>{
  const {add,collect,data,preview}=setup();
  const outer={url:ref(2,9).url,title:"外层分支",kind:"flow"};
  const inner={url:ref(3,7).url,title:"校验",kind:"block"};
  add("A",ref(4),{middles:[outer,inner]});
  add("B",ref(5),{middles:[outer,inner]});
  add("C",ref(8),{middle:outer});
  add("D",ref(10));
  const model=await collect();
  assert.deepEqual(safe(model),["A","B","C","D"]);
  data.progress.selected=["B","C"];
  const row=model.byId.get("A"),edit=structuredClone(model.edit(row));
  edit.node.title="临时标题";edit.adopted=false;
  const {patch:p,issues}=model.structure(row,edit,row.ref,row.result);
  assert.equal(issues.size,0);
  assert.deepEqual(Object.keys(p.blocks),["A","B","C"]);
  const tree=new api.OutlineTree(p.after);
  assert.equal(tree.nodes.length,6);
  assert.equal(tree.byId.get(p.blocks.A).entry.title,"临时标题");
  assert.equal(tree.byId.get(p.blocks.B).parent,tree.byId.get(p.blocks.A).parent);
  assert.equal(tree.byId.get(p.blocks.C).parent,tree.byId.get(p.blocks.A).parent.parent);
  assert.equal(data.progress.edits.A.node.title,"A");
  assert.deepEqual(data.progress.selected,["B","C"]);
  const real=await preview(["A","B","C"]);
  assert.deepEqual(real.errors,[]);
  const structure=t=>t.nodes.map(n=>[n.depth,n.entry.ref.url,n.entry.kind,n.parent?.entry.title]);
  assert.deepEqual(structure(tree),structure(new api.OutlineTree(real.patches[0].after)));
  data.progress.edits.B.node.middles=[outer,{...inner,title:"不同父级"}];
  assert.deepEqual(safe(await collect()),["C","D"]);
  const conflict=await preview(["A","B","C","D"]);
  assert.deepEqual(Object.keys(conflict.patches[0].blocks),["C","D"]);
});

test("invalid text does not suppress a valid sibling, or leak a dependency from a skipped source",async()=>{
  const {add,collect,preview}=setup();
  add("parent",ref(2,6));
  add("bad",ref(4),{title:"非法\n标题",parentRecord:"parent"});
  add("ok",ref(9));
  const model=await collect();
  assert.deepEqual(safe(model),["parent","ok"]);
  const {patches:[patch],errors}=await preview(["bad","ok"]);
  assert.ok(patch,errors.join("\n"));
  assert.deepEqual(Object.keys(patch.blocks),["ok"]);
  assert.doesNotMatch(patch.after,/parent/);
});

test("the real queue writes C once and keeps A and B available for one hierarchy decision",async t=>{
  const fs=require("node:fs"),os=require("node:os");
  const home=fs.mkdtempSync(os.tmpdir()+"/co-batch-");
  t.after(()=>fs.rmSync(home,{force:true,recursive:true}));
  const files=new api.ReadingFiles(api.newId(),home),dir=files.root+"/v2";
  const {app,session,docs}=setup(10,files);
  const stamp={format:2,vaultId:files.id},roundId=api.newId();
  await api.directory(dir+"/rounds");
  await api.atomic(dir+"/rounds/"+roundId+".json",{...stamp,id:roundId,title:"批次测试",status:"finished",createdAt:1,updatedAt:5});
  const ids=[api.newId(),api.newId(),api.newId()];
  for(const [i,r] of [ref(2,3),ref(2),ref(4)].entries()){
    const id=ids[i];
    await api.directory(dir+"/records/"+id);
    await api.atomic(dir+"/records/"+id+"/1.json",{...stamp,id,roundId,seq:i+1,rev:1,createdAt:i+1,savedAt:i+1,
      form:"node",action:"save",intent:"child",visibility:"review",
      source:{url:r.url,sha:r.sha,repo:r.repo,path:r.path,ranges:[{start:r.start,end:r.end}]},
      localHint:{file:r.path,start:r.start,end:r.end},content:{kind:"block",title:"ABC"[i],note:"",detail:"",status:"",important:false}});
  }
  const inbox=new api.ReadingInbox(app,session);
  inbox.open();t.after(()=>inbox.close());
  const root=inbox.contentEl,button=text=>[...root.querySelectorAll("button")].find(b=>!b.disabled&&b.textContent===text);
  const wait=async test=>{
    for(let n=0;n<400&&!test();n++)await new Promise(resolve=>setTimeout(resolve,10));
    assert.ok(test(),root.textContent.slice(-400));
  };
  await wait(()=>button("预览无冲突项 · 1 条"));
  assert.ok(button("采用建议层级"));
  assert.match(root.textContent,/需要判断 · 2 条/);
  button("预览无冲突项 · 1 条").click();
  await wait(()=>button("确认写入 1 篇"));
  assert.equal(docs.size,0);
  button("确认写入 1 篇").click();
  await wait(()=>root.textContent.includes("已处理 · 1 条")&&button("采用建议层级"));
  assert.deepEqual(api.parseEntries(docs.get(destination)).map(e=>e.title),["f()","C"]);
  const [name]=fs.readdirSync(dir+"/receipts");
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(dir+"/receipts/"+name)).receipts),[ids[2]]);
  button("采用建议层级").click();
  await wait(()=>button("预览无冲突项 · 2 条"));
  button("预览无冲突项 · 2 条").click();
  await wait(()=>button("确认写入 1 篇")&&!root.querySelector(".co-round-preview").hidden);
  button("确认写入 1 篇").click();
  await wait(()=>root.textContent.includes("已处理 · 3 条"));
  const tree=new api.OutlineTree(docs.get(destination));
  assert.deepEqual(tree.nodes.map(n=>[n.entry.title,n.depth]),[["f()",0],["A",1],["B",2],["C",1]]);
  assert.equal(fs.readdirSync(dir+"/receipts").length,2);
});

test("a shared explicit function never erases an earlier append and a line can reuse middle layers",async()=>{
  const {add,collect,preview}=setup();
  add("first",ref(3),{title:"",note:"先写的说明"},{mode:"detail",text:"先写的说明"});
  add("definition",ref(1,12),{title:"检查函数",kind:"function",detail:"定义说明"});
  const outer={url:ref(4,9).url,title:"快路径",kind:"flow"};
  add("child",ref(5),{middles:[outer]});
  add("line",ref(6),{title:"",note:"行批注",middle:outer},{mode:"line",text:"行批注"});
  const m=await collect();
  assert.deepEqual(safe(m),["first","definition","child","line"]);
  const {patches:[p],errors}=await preview(safe(m));
  assert.deepEqual(errors,[]);
  const tree=new api.OutlineTree(p.after);
  const fn=tree.byId.get(p.blocks.definition).entry;
  assert.equal(fn.title,"检查函数");
  assert.equal(fn.detail,"定义说明\n\n先写的说明");
  const middle=tree.byId.get(p.blocks.line);
  assert.equal(middle,tree.byId.get(p.blocks.child).parent);
  assert.equal(middle.entry.lineNotes.get(6),"行批注");
});

test("an unrecognized definition requires explicit manual review at the exact pinned range",async()=>{
  const {add,collect,preview,lines}=setup();
  lines.splice(0,lines.length,"custom function","  body","end");
  const r=ref(1,3,"a","example.unknown");
  const a=add("人工定义",r,{kind:"function"});
  assert.equal((await preview([a.id])).patches.length,0);
  a.record.content.manualDefinition=r.url;
  assert.deepEqual(safe(await collect()),[]);
  const {patches:[patch],errors}=await preview([a.id]);
  assert.ok(patch,errors.join("\n"));
  assert.equal(new api.OutlineTree(patch.after).nodes[0].entry.kind,"function");
});

test("single scope retains historical manual nodes but accepts newly edited automatic parents",async()=>{
  const {add,session,data}=setup();
  add("A",ref(2));
  const scope={kind:"single",ids:["A"]};
  const first=await session.workbench(data,scope),seed=first.seeds[0];
  const old=new api.NodeDraft(seed);
  old.add(old.tree.nodes[0].entry.id,ref(4),"call","manual");
  data.progress.drafts={[seed.path]:old.save()};
  const review=await session.workbench(data,scope);
  assert.deepEqual(review.retained,[seed.path]);
  assert.equal(review.cache[seed.path],undefined);
  const book=new api.NodeDraft(review.seeds[0]);
  book.edit(book.tree.nodes[0].entry.id,{title:"edited",detail:"父级说明"});
  review.cache[seed.path]=book.save();
  review.sync();
  assert.doesNotThrow(()=>review.prepare([book.result()]));
  assert.doesNotMatch(book.result().after,/manual/);
  assert.equal(data.progress.drafts[seed.path].ops.length,2);
});

test("combining records cannot bypass unresolved decisions, even with an old merged draft",async()=>{
  for(const pending of [{incoming:{detail:"新内容"}},{recheck:"请核对位置"},{adopted:false}]){
    const {add,collect,data,preview}=setup();
    add("A",ref(2),{},pending);add("B",ref(3));
    const model=await collect();
    assert.equal(model.combine(model.rows),false);
    data.progress.merges=[["A","B"]];
    data.progress.edits.A={text:"旧内容",prior:data.progress.edits.A};
    assert.equal((await preview(["A","B"])).patches.length,0);
  }
});

test("excluding B retains its entire edited manual subtree and prunes its private generated parent",async()=>{
  const {add,session,data,lines}=setup();
  lines.push("int g(void) {","check();","check();","return 0;","}");
  add("A",ref(2));add("B",ref(14,16),{functionTitle:"private function"});
  const review=await session.workbench(data,["A","B"]),book=new api.NodeDraft(review.seeds[0]);
  const parent=book.seed.blocks.B;
  const child=book.add(parent,ref(15),"block","under B");
  book.edit(child,{detail:"keep me"});
  book.apply({type:"toggle",id:parent});
  review.cache[book.seed.path]=book.save();
  review.sync();
  const result=book.result();
  assert.deepEqual(Object.keys(result.blocks),["A"]);
  assert.doesNotMatch(result.after,/private function|under B|keep me/);
  review.prepare([result]);
  const left=session.previews.remaining.get(result.path);
  assert.deepEqual(left.ops.map(o=>o.type),["add","edit"]);
  const next=await session.workbench(data,["B"]),again=new api.NodeDraft(next.seeds[0]);
  assert.deepEqual(again.resume(left),[]);
  assert.match(again.result().after,/keep me/);
});
test("a dependency cannot be confirmed by itself after its only consumer was excluded",async()=>{
  const {add,session,data}=setup();
  add("P",ref(2,5));add("A",ref(3),{parentRecord:"P"});
  const review=await session.workbench(data,{kind:"single",ids:["A"]}),book=new api.NodeDraft(review.seeds[0]);
  book.apply({type:"toggle",id:book.seed.blocks.A});
  review.cache[book.seed.path]=book.save();review.sync();
  assert.throws(()=>review.prepare([book.result()]),/父级/);
});

test("single preview accepts only one decision and keeps a merged group's explicit reviewed span",async()=>{
  const {add,session,data,collect}=setup();
  add("A",ref(2));add("B",ref(8));
  const scope={kind:"single",ids:["A","B"]};
  await assert.rejects(session.preview(data,scope),/合并组/);
  const model=await collect();
  assert.ok(model.combine(model.rows));
  const e=data.progress.edits.A;
  Object.assign(e,{mode:"block",url:ref(4,5).url,touched:["url"],node:{...e.prior.node,relocated:true}});
  const fresh=await collect();
  assert.equal(fresh.span(fresh.rows).url,ref(4,5).url);
  const {patches:[p]}=await session.preview(data,scope);
  assert.equal(p.blocks.A,p.blocks.B);
  assert.equal(new api.OutlineTree(p.after).byId.get(p.blocks.A).entry.ref.url,ref(4,5).url);
});

test("each receipt requires its reviewed line or field, even when the block still has other contributions",async()=>{
  for(const mode of ["line","detail","update"]){
    const {add,session,data,docs}=setup();
    if(mode==="update"){
      docs.set(destination,root);
      const base={title:"f()",note:"",detail:"",status:""};
      for(const [id,fields] of [["A",{note:"first"}],["B",{detail:"second"}]])
        add(id,ref(1,12),{kind:"function",base,...base,...fields},{mode,path:destination,target:"co-f"});
    }else{
      add("A",ref(2),{title:"",note:"first"},{mode:mode==="line"?"line":"note",text:"first",node:undefined});
      add("B",ref(3),{title:"",note:"second"},{mode,text:"second",node:undefined});
    }
    const w=await session.workbench(data,["A","B"]),book=new api.NodeDraft(w.seeds[0]);
    assert.equal(book.seed.blocks.A,book.seed.blocks.B);
    book.edit(book.seed.blocks.A,mode==="line"?{notes:[[2,"first"]]}:{detail:""});
    w.cache[book.seed.path]=book.save();w.sync();
    assert.throws(()=>w.prepare([book.result()]),/来源|行批注/);
    book.edit(book.seed.blocks.A,mode==="line"?{notes:[[2,"first"],[3,"edited"]]}:{detail:"edited"});
    w.cache[book.seed.path]=book.save();w.sync();
    assert.doesNotThrow(()=>w.prepare([book.result()]));
  }
});

for(const [mode,text] of [["note","second"],["note","second · part"],["detail","second\n\npart"]])
test("removing only one independent append cannot issue both receipts · "+JSON.stringify(text),async()=>{
  const {add,session,data}=setup();
  add("A",ref(2),{},{mode,text:"first",node:undefined});
  add("B",ref(3),{},{mode,text,node:undefined});
  const w=await session.workbench(data,["A","B"]),book=new api.NodeDraft(w.seeds[0]);
  book.edit(book.seed.blocks.A,{[mode]:"first"});
  w.cache[book.seed.path]=book.save();w.sync();
  assert.throws(()=>w.prepare([book.result()]),/来源/);
});
