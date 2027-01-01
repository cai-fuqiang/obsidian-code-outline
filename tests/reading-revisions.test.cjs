const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),os=require("node:os");
const {api}=require("./host.cjs");
const {valid,invalid}=require("./fixtures/reading-v2-line.json");
const {id,vaultId,roundId}=valid;

async function queue(t){
  const home=fs.mkdtempSync(os.tmpdir()+"/co-history-");
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  const files=new api.ReadingFiles(vaultId,home),root=files.root+"/v2";
  await api.directory(root+"/rounds");
  await api.atomic(root+"/rounds/"+roundId+".json",{format:2,vaultId,id:roundId,title:"轮次",status:"finished",createdAt:1,updatedAt:2});
  const path=root+"/records/"+id;
  await api.directory(path);
  const append=(v,n=1)=>api.atomic(path+"/"+n+".json",{...v,rev:n,seq:n,prevRev:n>1?n-1:undefined});
  const receipt=async revision=>{
    const writeId=api.newId(),{blockId,line,path}=valid.targetRef;
    await api.directory(root+"/receipts");
    await api.atomic(root+"/receipts/"+writeId+".json",{format:2,vaultId,writeId,path,before:"before",digest:"after",
      receipts:{[id]:{revision,path,blockId,line,writeId,writtenAt:3}}});
    return writeId;
  };
  const open=()=>new api.ReadingSession({},new api.SourceStore(async()=>""),{prepareBatch:()=>({})},files,()=>{});
  const load=()=>open().load("queue");
  return {append,open,load,path,receipt,root};
}

test("legacy line status is quarantined, retaining the note and requiring explicit review of the exact revision",async t=>{
  const {append,path,open,load}=await queue(t);
  await append(invalid);
  const bytes=fs.readFileSync(path+"/1.json","utf8"),s=open(),d=await s.load("queue");
  assert.equal(d.items.length,1);
  const item=d.items[0];
  assert.equal(item.needsReview,true);
  assert.match(item.recovery,/question/);
  assert.match(d.issues.join("\n"),/1\.json/);
  assert.equal(item.revision,1);
  assert.deepEqual(item.record.changedFields,["note"]);
  assert.equal(d.progress.edits[id].node.note,valid.content.note);
  assert.equal(d.progress.edits[id].node.status,"");
  await assert.rejects(s.preview(d,[id]),/核对/);
  assert.equal(fs.readFileSync(path+"/1.json","utf8"),bytes);
  await append(valid,2);
  const after=await load();
  assert.equal(after.items[0].revision,2);
  assert.equal(after.items[0].needsReview,undefined);
  assert.equal(after.items[0].unavailable,undefined);
  assert.match(after.issues.join("\n"),/1\.json/);
});

test("an invalid head cannot reoffer an archived revision and a valid later update remains readable",async t=>{
  const {append,load,path,receipt}=await queue(t);
  await append(valid);
  const writeId=await receipt(1);
  fs.writeFileSync(path+"/2.json","malformed");
  const d=await load();
  assert.match(d.issues.join("\n"),/2\.json/);
  assert.ok(d.items.every(item=>item.unavailable||d.receipts[item.id]));
  await append({...valid,base:{...valid.base,receipt:writeId}},3);
  const fresh=await load();
  assert.equal(fresh.items[0].revision,3);
  assert.equal(fresh.items[0].unavailable,undefined);
  assert.equal(fs.readFileSync(path+"/2.json","utf8"),"malformed");
});

test("a restored snapshot after a receipt must identify its archival base, even when its rev is higher",async t=>{
  const {append,load,receipt}=await queue(t);
  await append(valid);
  await receipt(1);
  await append({...valid,action:"restore"},2);
  const d=await load();
  assert.match(d.items[0].unavailable,/回执/);
});

test("line updates reject multiline text and never substitute an older editable revision",async t=>{
  const {append,load}=await queue(t);
  await append(valid);
  await append({...valid,content:{...valid.content,note:"two\nlines"}},2);
  const d=await load();
  assert.match(d.issues.join("\n"),/2\.json/);
  assert.ok(d.items.every(item=>item.unavailable));
});

const quick={...valid,form:"quick",intent:"decide",targetRef:undefined,base:undefined,changedFields:undefined,
  content:{title:"",note:"原始问题",detail:"",kind:"block",status:"question",important:false,raw:"原始问题"}};
const parent="e".repeat(32);
const review={revision:1,adopted:true,reviewed:true,touched:["title","detail","kind","parentRecord"],
  mode:"block",path:"Code/main.c.md",node:{...quick.content,title:"审核标题",detail:"审核详情",kind:"flow",parentRecord:parent,
    style:{color:"orange"},middle:{title:"中间",kind:"block",url:valid.source.url},placement:{at:"last"}}};
async function staged(t,record=quick,edit=review){
  const q=await queue(t),s=q.open();
  await q.append(record);
  const d=await s.load("queue");
  d.progress.edits[id]=structuredClone(edit);
  d.progress.selected=[id];
  await s.save(d);
  return q;
}

test("new quick revisions and withdrawal/restore retain the prior review across an intervening progress save",async t=>{
  const {append,open,load}=await staged(t);
  await append({...quick,action:"withdraw"},2);
  const s=open(),d=await s.load("queue");
  assert.equal(d.items[0].withdrawn,true);
  assert.equal(d.progress.edits[id].node.title,review.node.title);
  assert.deepEqual(d.progress.selected,[]);
  await s.save(d);
  await append({...quick,action:"restore"},3);
  const current=await load(),edit=current.progress.edits[id];
  assert.deepEqual(current.progress.selected,[]);
  assert.equal(edit.revision,3);
  assert.equal(edit.adopted,true);
  assert.equal(edit.reviewed,undefined);
  for(const k of ["title","detail","kind","parentRecord","style","placement","middle"])assert.deepEqual(edit.node[k],review.node[k]);
  assert.equal(edit.path,review.path);
  assert.equal(edit.incoming,undefined);
});

test("promotion to a node uses latest untouched fields, converges on equal changes and keeps unresolved conflicts",async t=>{
  const {append,open,load}=await staged(t);
  const v2={...quick,form:"node",intent:"child",content:{...quick.content,title:"Nvim标题",note:"新原文",detail:"审核详情",status:"done"}};
  await append(v2,2);
  const s=open(),d=await s.load("queue"),e=d.progress.edits[id];
  assert.equal(e.node.status,"done");
  assert.equal(e.node.note,"新原文");
  assert.equal(e.node.detail,"审核详情");
  assert.equal(e.node.kind,"flow");
  assert.equal(e.node.title,"审核标题");
  assert.deepEqual(e.incoming,{title:"Nvim标题"});
  await s.save(d);
  await append({...v2,action:"withdraw"},3);
  assert.deepEqual((await load()).progress.edits[id].incoming,e.incoming);
  await append({...v2,action:"restore",content:{...v2.content,title:"审核标题"}},4);
  assert.equal((await load()).progress.edits[id].incoming,undefined);
});

test("moved source or changed parent requires another structural decision while preserving review text",async t=>{
  const {append,load}=await staged(t);
  await append({...quick,form:"node",intent:"child",parentRef:{id:"f".repeat(32)}},2);
  const e=(await load()).progress.edits[id];
  assert.equal(e.node.title,review.node.title);
  assert.equal(e.node.detail,review.node.detail);
  assert.equal(e.node.parentRecord,"f".repeat(32));
  assert.equal(e.node.middle,undefined);
  assert.equal(e.path,undefined);
  assert.match(e.recheck,/归属/);
  assert.equal(e.prior.node.parentRecord,parent);
});

test("a formal supplement keeps the formal status through a new question revision",async t=>{
  const base={title:"正式分析",note:"已确认",detail:"原有详情",status:""};
  const edit={...review,mode:"update",target:"co-main",child:review.node,
    node:{...base,base,kind:"block",note:"已确认 · 原始问题",detail:"原有详情\n\n审核详情"}};
  const {append,load}=await staged(t,quick,edit);
  await append({...quick,content:{...quick.content,note:"补充问题",status:"done"}},2);
  const e=(await load()).progress.edits[id];
  assert.equal(e.mode,"update");
  assert.equal(e.node.note,"已确认 · 补充问题");
  assert.equal(e.node.detail,"原有详情\n\n审核详情");
  assert.equal(e.node.status,"");
  assert.equal(e.child.note,"补充问题");
  assert.equal(e.incoming,undefined);
});

test("a reverted source on disk cannot silently reauthorize the prior revision",async t=>{
  const {append,load,open,path}=await staged(t);
  await append(quick,2);
  const s=open(),d=await s.load("queue");
  d.progress.selected=[id];
  await s.save(d);
  fs.renameSync(path+"/2.json",path+"/2.missing");
  const before=await load();
  assert.match(before.items[0].unavailable,/恢复/);
  assert.deepEqual(before.progress.selected,[]);
  assert.equal(before.progress.edits[id].revision,2);
});

test("an unaccepted suggested title cannot conflict with a manually filled Nvim title",async t=>{
  const {append,load}=await staged(t,quick,{...review,adopted:false,touched:["detail"]});
  await append({...quick,form:"node",intent:"child",content:{...quick.content,title:"正式命名"}},2);
  const e=(await load()).progress.edits[id];
  assert.equal(e.node.title,"正式命名");
  assert.equal(e.node.detail,"审核详情");
  assert.equal(e.incoming,undefined);
});

test("a changed merge member splits the group, retaining both individual reviews and the merged prose",async t=>{
  const {root,open}=await staged(t);
  const member=root+"/records/"+parent;
  await api.directory(member);
  await api.atomic(member+"/1.json",{...quick,id:parent,seq:2});
  const s=open(),d=await s.load("queue");
  d.progress.merges=[[id,parent]];
  d.progress.selected=[id,parent];
  d.progress.edits[id]={revision:1,text:"合并加工的文字",prior:d.progress.edits[id]};
  d.progress.edits[parent]={...review,node:{...review.node,title:"另一条",parentRecord:undefined}};
  await s.save(d);
  await api.atomic(member+"/2.json",{...quick,id:parent,seq:3,rev:2,prevRev:1,action:"withdraw"});
  const fresh=open(),next=await fresh.load("queue");
  assert.deepEqual(next.progress.merges,[]);
  assert.deepEqual(next.progress.selected,[]);
  const edits=next.progress.edits;
  assert.match(edits[id].recheck,/合并/);
  assert.equal(edits[id].prior.text,"合并加工的文字");
  assert.equal(edits[id].node.title,"审核标题");
  assert.equal(edits[parent].node.title,"另一条");
  await fresh.save(next);
  assert.deepEqual((await fresh.load("queue")).progress,JSON.parse(JSON.stringify(next.progress)));
});

test("an archived line receipt must never promote its owner to an implicit parent",async t=>{
  const {append,receipt,load,root}=await queue(t);
  await append(valid);await receipt(1);
  const dir=root+"/records/"+parent;
  await api.directory(dir);
  await api.atomic(dir+"/1.json",{...quick,seq:2,id:parent,form:"node",intent:"child",parentRef:{id}});
  const e=(await load()).progress.edits[parent];
  assert.equal(e.node.parentRecord,id);
  assert.equal(e.target,undefined);
});

test("queue refresh checks heads but leaves historical Markdown out of previews until a history is opened",async t=>{
  const {root,load}=await queue(t);
  const detail="**证据** long Markdown details\n".repeat(512);
  const recordCount=20,revisions=25,topics=5;
  for(let i=0;i<topics;i++){
    const round=i.toString(16).padStart(32,"0");
    await api.atomic(root+"/rounds/"+round+".json",{format:2,vaultId,id:round,title:"轮次 "+i,status:"finished",createdAt:1,updatedAt:2});
  }
  for(let i=0;i<recordCount;i++){
    const id=(i+100).toString(16).padStart(32,"0"),dir=root+"/records/"+id;
    await api.directory(dir);
    for(let rev=1;rev<=revisions;rev++){
      const roundId=(rev%topics).toString(16).padStart(32,"0");
      const doc={...valid,id,rev,prevRev:rev===1?undefined:rev-1,roundId,seq:i*revisions+rev,
        targetRef:{...valid.targetRef,line:undefined,blockId:"co-"+i},
        changedFields:["note","detail"],content:{...valid.content,detail:rev+" "+detail}};
      fs.writeFileSync(dir+"/"+rev+".json",JSON.stringify(doc));
    }
  }
  let reads=0;
  const read=fs.promises.readFile;
  t.mock.method(fs.promises,"readFile",async(...args)=>{
    if(String(args[0]).startsWith(root+"/records/"))reads++;
    return read(...args);
  });
  const start=performance.now(),cold=await load(),middle=performance.now(),coldReads=reads;
  reads=0;
  const warm=await load(),end=performance.now();
  t.diagnostic("500 revisions / 20 formal edits / 5 rounds · cold "+Math.round(middle-start)+" ms "+coldReads+
    " reads · refresh "+Math.round(end-middle)+" ms "+reads+" reads · serialized "+JSON.stringify(warm.items).length+" chars");
  assert.equal(cold.items.length,recordCount);
  assert.equal(warm.issues.length,0);
  assert.equal(reads,recordCount);
  const rows=await warm.items[0].readHistory();
  assert.equal(rows.length,revisions);
  assert.match(rows[0],/轮次 1/);
  assert.ok(rows[0].includes(detail));
  assert.ok(!JSON.stringify(warm.items[0]).includes("24 **证据**"));
  // Historical files are immutable in normal use, but a restored file must
  // invalidate cached metadata, and a changed head is always re-read.
  fs.writeFileSync(root+"/records/"+warm.items[0].id+"/4.json","damaged");
  fs.writeFileSync(root+"/records/"+warm.items[1].id+"/25.json","damaged");
  const damaged=await load();
  assert.match(damaged.issues.join("\n"),/4\.json/);
  assert.match(damaged.issues.join("\n"),/25\.json/);
  assert.equal(damaged.items.length,recordCount-1);
});

test("a previously accepted one-line capture cannot discard new node fields on promotion",async t=>{
  const {append,load}=await staged(t,quick,{revision:1,mode:"line",adopted:true,text:quick.content.note,node:quick.content});
  await append({...quick,form:"node",intent:"child",content:{...quick.content,title:"新标题",detail:"新的正文"}},2);
  const e=(await load()).progress.edits[id];
  assert.equal(e.mode,"block");
  assert.equal(e.node.detail,"新的正文");
  assert.match(e.recheck,/行批注/);
  assert.equal(e.prior.mode,"line");
});

test("a pending child must review a changed archive destination when its parent is written separately",async t=>{
  const {append,root,open}=await queue(t);
  await append(quick);
  const dir=root+"/records/"+parent;
  await api.directory(dir);
  await api.atomic(dir+"/1.json",{...quick,seq:2,id:parent,form:"node",intent:"child",parentRef:{id}});
  const s=open(),d=await s.load("queue");
  d.progress.edits[parent].path="Code/Old.md";
  d.progress.selected=[parent];
  await s.save(d);
  const writeId=api.newId(),path="Code/Other.md";
  await api.directory(root+"/receipts");
  await api.atomic(root+"/receipts/"+writeId+".json",{format:2,vaultId,writeId,path,before:"before",digest:"after",
    receipts:{[id]:{revision:1,path,blockId:"co-new",writeId,writtenAt:3}}});
  const after=await s.load("queue"),edit=after.progress.edits[parent];
  assert.deepEqual(after.progress.selected,[]);
  assert.match(edit.recheck,/归属/);
  assert.equal(edit.prior.path,"Code/Old.md");
  assert.equal(edit.path,path);
});

test("a changed proposed ancestor invalidates its selected descendant without erasing the descendant's review",async t=>{
  const {append,root,open}=await queue(t);
  const record={...quick,form:"node",intent:"child"};
  await append(record);
  const dir=root+"/records/"+parent;
  await api.directory(dir);
  await api.atomic(dir+"/1.json",{...record,seq:3,id:parent,parentRef:{id}});
  const s=open(),d=await s.load("queue");
  d.progress.edits[parent].node.title="保留子项的标题";
  d.progress.selected=[parent];
  await s.save(d);
  await append({...record,content:{...record.content,title:"父项新标题"}},2);
  const after=await s.load("queue");
  assert.deepEqual(after.progress.selected,[]);
  assert.equal(after.progress.edits[parent].node.title,"保留子项的标题");
});
