const test=require("node:test"),assert=require("node:assert/strict");
const {api}=require("./host.cjs");
const fs=require("fs"),os=require("os");
function setup(t){
  const root=fs.mkdtempSync(os.tmpdir()+"/co-reading-");
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const files=new api.ReadingFiles("1".repeat(32),root);
  fs.mkdirSync(files.cache,{recursive:true});
  return {files,root};
}
test("legacy scan, conflicts, interrupted and done copies, repeated manual import and isolation",async t=>{
  const {root,files}=setup(t);
  const url="co-git://lab/repo/blob/"+"a".repeat(40)+"/test.c#L2";
  const old={
    "a.json":{id:"a",url,note:"draft"},"a.json.review":{id:"a",url,note:"draft"},
    "b.json.working":{id:"b",url,note:"check"},"c.json":{id:"c",url,note:"done"},
    "c.json.done":{id:"c",url,note:"done"},"d.json.review":{id:"d",url,note:"version1"},
    "d.json":{id:"d",url,note:"version2"},"e.json":{url,note:"no id"},"bad.json":null
  };
  for(const [k,v] of Object.entries(old))fs.writeFileSync(files.cache+"/note-"+k,JSON.stringify(v));
  const rows=await api.scanLegacy(files);
  assert.equal(rows.length,7);
  assert.equal(rows.filter(r=>r.needsReview).length,3);
  assert.equal(rows.filter(r=>r.importable).length,5);
  assert.match(rows.find(r=>r.text==="done").status,/已完成/);
  assert.equal(rows.find(r=>r.text==="draft").files.length,2);
  assert.deepEqual(await files.ids(),[]);
  const keys=rows.map(r=>r.key);
  assert.equal(await api.importLegacy(files,keys),5);
  assert.equal(await api.importLegacy(files,keys),0);
  const [id]=await files.ids(),data=await files.load(id);
  assert.equal(data.items.length,5);assert.equal(data.round.status,"finished");
  assert.equal(fs.statSync(files.path(id)+"/round.json").mode&0o777,0o600);
  assert.equal(fs.statSync(files.path(id)).mode&0o777,0o700);
  assert.deepEqual(await new api.ReadingFiles("2".repeat(32),root).ids(),[]);
  assert.throws(()=>files.path(".."));
  assert.deepEqual(JSON.parse(fs.readFileSync(await files.exportRound(id))).items,data.items);
  await files.remove(id);assert.equal(await api.importLegacy(files,keys),0);
  for(const [k,v] of Object.entries(old))assert.equal(fs.readFileSync(files.cache+"/note-"+k,"utf8"),JSON.stringify(v));
});
test("only an explicit finish can recover a dead writer, never a live one",async t=>{
  const {files}=setup(t),id=api.newId(),dir=files.path(id);
  await api.directory(dir+"/items");
  await api.atomic(dir+"/round.json",{format:1,id,title:"read",createdAt:1,updatedAt:1,status:"active"});
  await api.atomic(dir+"/writer.lock",{pid:process.pid,token:api.newId()});
  await assert.rejects(files.finish(id),/占用|使用/);
  await api.atomic(dir+"/writer.lock",{pid:2147483647,token:api.newId()});
  assert.equal((await files.load(id)).round.status,"active");
  await files.finish(id);
  assert.equal((await files.load(id)).round.status,"finished");
  assert(!fs.existsSync(dir+"/writer.lock"));
});
