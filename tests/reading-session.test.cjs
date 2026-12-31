const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),os=require("node:os"),{execFileSync}=require("node:child_process");
const {api}=require("./host.cjs"),{vaultFixture}=require("./vfs-archive.cjs");

async function setup(t,real=false){
  const home=fs.mkdtempSync(os.tmpdir()+"/co-rounds-");
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  const {app,index,docs}=vaultFixture();
  docs.clear();
  const store=new api.SourceStore(async()=>"int f(void) {\n  ++x;\n  return x;\n}");
  const service=new api.ArchiveService(app,store,index,()=>new Set());
  app.vault.create=async(path,text)=>{
    assert(!docs.has(path));
    docs.set(path,text);
    return app.vault.getFileByPath(path);
  };
  const files=new api.ReadingFiles(api.newId(),home);
  const open=()=>new api.ReadingSession(app,store,service,files,()=>{});
  if(!real){
    const round=api.newId(),dir=files.path(round);
    await api.directory(dir+"/items");
    await api.atomic(dir+"/round.json",{format:1,id:round,title:"test",status:"finished",createdAt:1,updatedAt:1});
    for(const [i,file] of ["a.c","b.c","b.c"].entries()){
      const id=api.newId(),line=i===2?3:2,url="https://github.com/test/repo/blob/"+"a".repeat(40)+"/"+file+"#L"+line;
      await api.atomic(dir+"/items/"+id+".json",{id,roundId:round,seq:i+1,revision:3,kind:"note",
        text:"item "+i,file,start:line,end:line,url,withdrawn:false,createdAt:1,updatedAt:2});
    }
  }
  return {files,open,docs,app,home,store};
}
test("two archives commit independently, failed targets require fresh preview and undo never replays",async t=>{
  const {files,open,docs}=await setup(t),session=open(),[id]=await files.ids();
  const data=await session.load(id);
  const [a,b,c]=data.items;
  data.progress.selected=[b.id,a.id];
  await session.save(data);
  const {patches,errors}=await session.preview(data);
  assert.deepEqual(errors,[]);assert.equal(patches.length,2);assert.equal(docs.size,0);
  docs.set(patches[0].path,"external");
  const result=await session.confirm(data);
  assert.match(result[0],/变化|占用|请|冲突/);assert.match(result[1],/已写入/);
  assert.equal(docs.get(patches[0].path),"external");
  assert.doesNotMatch(docs.get(patches[1].path),/item 2/);
  await assert.rejects(session.confirm(data));
  const next=open(),fresh=await next.load(id);
  assert.equal(fresh.receipts[b.id].revision,3);
  assert.equal(fresh.receipts[c.id],undefined);assert.equal(fresh.receipts[a.id],undefined);
  assert.deepEqual(fresh.progress.selected,[a.id]);
  docs.delete(patches[0].path);
  assert.equal((await next.preview(fresh)).patches.length,1);
  assert.match((await next.confirm(fresh))[0],/已写入/);
  docs.delete(patches[1].path);
  const reopened=await open().load(id);
  assert(reopened.receipts[b.id]);assert(!docs.has(patches[1].path));
});
for(const changed of [true,false])test("interrupted after writing Markdown · "+(changed?"changed externally":"exact match"),async t=>{
  const {files,open,docs,app}=await setup(t),session=open(),[id]=await files.ids();
  const data=await session.load(id),a=data.items[0];
  data.progress.selected=[a.id];await session.save(data);
  const {patches:[patch]}=await session.preview(data);
  const create=app.vault.create;let writes=0;
  app.vault.create=async(...args)=>{writes++;await create(...args);throw Error("simulated interruption");};
  assert.match((await session.confirm(data))[0],/simulated interruption/);
  assert.equal(docs.get(patch.path),patch.after);
  if(changed)docs.set(patch.path,patch.after+"\nexternal");
  const next=open(),fresh=await next.load(id);
  assert.equal(writes,1);
  if(!changed){
    assert.deepEqual(fresh.blocked,[]);
    assert.equal(fresh.receipts[a.id].blockId,patch.blocks[a.id]);
    assert.equal(fresh.progress.selected.length,0);
  }else{
    assert.deepEqual(fresh.blocked,[a.id]);assert(!fresh.receipts[a.id]);
    fresh.progress.selected=[a.id];await assert.rejects(next.preview(fresh));
    await next.resolve(fresh,a.id);
    assert.deepEqual((await next.load(id)).progress.selected,[]);
  }
  await assert.rejects(next.confirm(fresh));assert.equal(writes,1);
});
test("stale windows, modified drafts and separate record approvals cannot save",async t=>{
  const {files,open,docs}=await setup(t),s=open(),[id]=await files.ids();
  const d=await s.load(id),other=open(),d2=await other.load(id);
  d.progress.selected=[d.items[0].id];await s.save(d);
  await assert.rejects(other.save(d2));
  await s.preview(d);d.progress.edits[d.items[0].id]={text:"change"};
  await assert.rejects(s.confirm(d));
  await s.save(d);await s.preview(d);s.record(d);
  await assert.rejects(s.confirm(d));
  s.record(d);s.close();await assert.rejects(s.createRecord(d));
  assert.equal(docs.size,0);
});
test("real Git and headless Neovim originals feed the Obsidian review session offline",async t=>{
  let version;
  try{version=execFileSync("nvim",["--version"],{encoding:"utf8"});}catch{return t.skip("requires Neovim");}
  if(/NVIM v0\.[0-9]\./.test(version))return t.skip("requires Neovim 0.10+");
  const {files,open,docs,home,store}=await setup(t,true);
  const repo=home+"/git";
  fs.mkdirSync(repo);
  const git=(...args)=>execFileSync("git",["-C",repo,...args],{encoding:"utf8"}).trim();
  git("init","-q");git("config","codeoutline.id","lab/core");
  fs.writeFileSync(repo+"/main.c","int main(void) {\n  check();\n  return 0;\n}\n");
  git("add",".");git("-c","user.name=Test","-c","user.email=t@example.org","-c","commit.gpgsign=false","-c","core.hooksPath=/dev/null","commit","-qm","init");
  store.local={mapping:()=>({root:repo,fallback:false}),resolve:async()=>({root:repo,fallback:false})};
  fs.writeFileSync(home+"/test.lua",`
    vim.opt.rtp:prepend(vim.fn.getcwd())
    require("code_outline").setup({local_dir=vim.env.CO_CACHE})
    vim.cmd.edit(vim.fn.fnameescape(vim.env.HOME.."/git/main.c"))
    vim.cmd("CodeOutlineRead start offline")
    vim.cmd("2CodeOutlineAnnotate ? why")
    vim.cmd("2CodeOutlineAnnotate double-check")
    vim.cmd("CodeOutlineRead finish")`);
  execFileSync("nvim",["--headless","-u","NONE","-i","NONE","-n","-l",home+"/test.lua"],{env:{...process.env,HOME:home,CO_CACHE:files.cache}});
  const s=open(),[id]=await files.ids(),d=await s.load(id);
  assert.deepEqual(d.items.map(a=>a.text),["why","double-check"]);
  d.progress.selected=d.items.map(a=>a.id);d.progress.merges=[d.progress.selected];
  await s.save(d);
  const preview=await s.preview(d);
  assert.deepEqual(preview.errors,[]);assert.equal(docs.size,0);
  assert.match((await s.confirm(d))[0],/已写入/);
  const raw=docs.get(preview.patches[0].path);
  assert.match(raw,/why；double-check/);
  assert.equal(git("status","--porcelain"),"");
});

test("workbench keeps failed drafts, skips excluded originals, and consumes each approved snapshot only once",async t=>{
  const {files,open,docs}=await setup(t),s=open(),[id]=await files.ids();
  const data=await s.load(id),[a,b,c]=data.items;
  data.progress.selected=[a.id,b.id,c.id];await s.save(data);
  const review=await s.workbench(data),books=review.seeds.map(seed=>new api.NodeDraft(seed));
  const drafts=data.progress.drafts={};
  for(const book of books){
    const block=Object.values(book.seed.blocks)[0];
    book.edit(block,{note:"说明"});
    drafts[book.seed.path]=book.save();
  }
  await s.save(data);
  const results=books.map(b=>b.result());
  assert.throws(()=>review.prepare([{...results[0],after:"tampered"}]),/重新预览/);
  review.prepare(results);
  docs.set(results[0].path,"outside");
  const messages=await s.confirm(data);
  assert.match(messages[1],/已写入/);assert.equal(docs.get(results[0].path),"outside");
  await assert.rejects(s.confirm(data));
  const next=await open().load(id);
  assert.equal(next.receipts[b.id].blockId,next.receipts[c.id].blockId);
  assert.equal(next.receipts[a.id],undefined);
  assert.deepEqual(Object.keys(next.progress.drafts),[results[0].path]);
  assert.deepEqual(next.progress.selected,[a.id]);
});
test("a manual child can be saved with its original parent update excluded and no fake receipt",async t=>{
  const {files,open,docs}=await setup(t),s=open(),[id]=await files.ids();
  const data=await s.load(id),item=data.items[0];
  data.progress.selected=[item.id];await s.save(data);
  const {patches:[p]}=await s.preview(data);
  docs.set(p.path,p.after.replace("item 0","earlier"));
  const review=await s.workbench(data),book=new api.NodeDraft(review.seeds[0]);
  const parent=book.seed.blocks[item.id];
  book.add(parent,api.parseRef(item.url),"call","manual");
  book.apply({type:"toggle",id:parent});
  data.progress.drafts={[p.path]:book.save()};await s.save(data);
  review.prepare([book.result()]);assert.match((await s.confirm(data))[0],/已写入/);
  assert.match(docs.get(p.path),/manual/);assert.doesNotMatch(docs.get(p.path),/item 0/);
  const fresh=await open().load(id);
  assert.deepEqual(fresh.receipts,{});assert.deepEqual(fresh.progress.selected,[item.id]);
  assert.deepEqual(fresh.progress.drafts,{});
});
