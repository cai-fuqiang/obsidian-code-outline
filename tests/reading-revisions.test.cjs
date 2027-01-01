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
