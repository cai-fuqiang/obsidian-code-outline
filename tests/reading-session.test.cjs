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

async function linked(t){
  try{if(/NVIM v0\.[0-9]\./.test(execFileSync("nvim",["--version"],{encoding:"utf8"})))return;}catch{return;}
  const ctx=await setup(t,true),{files,store,home}=ctx;
  const repo=home+"/repo";
  fs.mkdirSync(repo);
  const git=(...args)=>execFileSync("git",["-C",repo,...args],{encoding:"utf8"}).trim();
  git("init","-q");git("config","codeoutline.id","lab/core");
  fs.writeFileSync(repo+"/main.c","int main(void) {\n  check();\n  return 0;\n}\n");
  git("add",".");git("-c","user.name=Test","-c","user.email=t@example.org","-c","commit.gpgsign=false","-c","core.hooksPath=/dev/null","commit","-qm","init");
  store.local={mapping:()=>({root:repo,fallback:false}),resolve:async()=>({root:repo,fallback:false})};
  await api.directory(files.cache);
  await api.atomic(files.cache+"/reading.json",{format:2,vaultId:files.id});
  const nvim=code=>{
    fs.writeFileSync(home+"/test.lua",`
      vim.opt.rtp:prepend(vim.fn.getcwd())
      vim.g.mapleader=","
      require("code_outline").setup({local_dir=vim.env.CO_CACHE})
      vim.cmd.edit(vim.env.HOME.."/repo/main.c")
      local function keys(s) vim.api.nvim_feedkeys(vim.keycode(s),"xt",false) end
      local records=require("code_outline.records")
      ${code}`);
    execFileSync("nvim",["--headless","-u","NONE","-i","NONE","-n","-l",home+"/test.lua"],{env:{...process.env,HOME:home,CO_CACHE:files.cache}});
  };
  return {...ctx,repo,git,nvim};
}
test("structured v2 revisions across two real Neovim lifetimes archive once with no field re-entry",async t=>{
  const ctx=await linked(t);
  if(!ctx)return t.skip("requires Neovim 0.10+");
  const {open,nvim,docs,files,git}=ctx;
  nvim('vim.cmd("2CodeOutlineAnnotate ? 原问题");vim.cmd("CodeOutlineRead finish")');
  const stale=open(),d=await stale.load("queue");
  assert.deepEqual(d.issues,[]);
  d.progress.selected=[d.items[0].id];
  await stale.save(d);
  await stale.preview(d);
  nvim('keys("2G,ce");vim.ui.input=function(_,cb)cb("检查参数")end;keys("gt");vim.api.nvim_buf_set_lines(0,0,-1,false,{"**答案**","","- 细节"});vim.cmd.wq();vim.cmd("CodeOutlineRead finish")');
  await assert.rejects(stale.confirm(d));
  const s=open(),data=await s.load("queue");
  assert.deepEqual(data.progress.selected,[]);
  assert.equal(data.items.length,1);
  const [a]=data.items;
  assert.equal(a.revision,2);
  data.progress.selected=[a.id];
  await s.save(data);
  const {patches,errors}=await s.preview(data);
  assert.deepEqual(errors,[]);
  assert.match(patches[0].after,/检查参数/);
  assert.equal(docs.size,0);
  assert.match((await s.confirm(data))[0],/已写入/);
  const fresh=await open().load("queue");
  const receipt=fresh.receipts[a.id];
  assert.equal(receipt.revision,2);
  const entry=new api.OutlineTree(docs.get(receipt.path)).byId.get(receipt.blockId).entry;
  assert.equal(entry.detail,"**答案**\n\n- 细节");
  assert.equal(entry.note,"原问题");
  assert.equal(entry.status,"question");
  assert.equal(fs.readdirSync(files.root+"/v2/receipts").length,1);
  assert.equal(git("status","--porcelain"),"");
});

test("receipt replaces stale index, status merges over external prose and a conflicting field stays pending",async t=>{
  const ctx=await linked(t);if(!ctx)return t.skip("requires Neovim");
  const {open,nvim,docs,files,git}=ctx;
  nvim('keys("2G,ce");vim.ui.input=function(_,cb)cb("检查")end;keys("gt");vim.api.nvim_buf_set_lines(0,0,-1,false,{"解释"});vim.cmd.wq();vim.cmd("CodeOutlineRead finish")');
  const session=open(),d=await session.load("queue"),id=d.items[0].id;
  d.progress.selected=[id];await session.save(d);
  const batch=await session.preview(d);assert.deepEqual(batch.errors,[]);
  const path=batch.patches[0].path;
  assert.match((await session.confirm(d))[0],/已写入/);
  nvim('local lib=require("code_outline.library");local items=lib.all();assert(#items==1,vim.inspect(items));assert(items[1].state=="已写入待刷新");vim.ui.select=function(_,_,cb)cb("done")end;require("code_outline.edit").action(items[1],"s");vim.cmd("CodeOutlineRead finish")');
  const s=open(),next=await s.load("queue");
  assert.deepEqual(next.issues,[]);
  assert.equal(next.items[0].id,id);
  assert.deepEqual(next.items[0].record.changedFields,["status"]);
  docs.set(path,docs.get(path).replace("解释","库内补写"));
  next.progress.selected=[id];await s.save(next);
  const b=await s.preview(next);
  assert.deepEqual(b.errors,[]);
  assert.match(b.patches[0].after,/库内补写/);
  assert.match(b.patches[0].after,/co-status done/);
  assert.match((await s.confirm(next))[0],/已写入/);
  const tree=new api.OutlineTree(docs.get(path));
  const snap=api.editorSnapshot({nodes:tree.nodes.map(n=>({entry:n.entry,path})),failed:[]});
  await api.atomic(files.cache+"/index.json",snap);
  nvim('keys("2G,ce");assert(vim.bo.filetype=="markdown");vim.api.nvim_buf_set_lines(0,0,-1,false,{"个人新解释"});vim.cmd.wq();vim.cmd("CodeOutlineRead finish");local items=require("code_outline.library").all();assert(#items==2,vim.inspect(items))');
  docs.set(path,docs.get(path).replace("库内补写","另一方解释"));
  const latest=open(),state=await latest.load("queue");
  state.progress.selected=[id];await latest.save(state);
  const clash=await latest.preview(state);
  assert.equal(clash.patches.length,0);
  assert.match(clash.errors.join(""),/detail/);
  assert.match(docs.get(path),/另一方解释/);
  assert.equal(git("status","--porcelain"),"");
});

test("recovery verifies disk before publishing a v2 receipt and never replays an interrupted write",async t=>{
  const ctx=await linked(t);if(!ctx)return t.skip("requires Neovim");
  const {nvim,open,docs,files}=ctx;
  nvim('vim.cmd("2CodeOutlineAnnotate 确认来源");vim.cmd("CodeOutlineRead finish")');
  const session=open(),d=await session.load("queue"),id=d.items[0].id;
  const {patches}=await session.preview(d,[id]);
  assert.equal(patches.length,1);
  const path=patches[0].path;
  assert.match((await session.confirm(d))[0],/已写入/);
  const dir=files.root+"/v2";
  const [file]=fs.readdirSync(dir+"/receipts");
  const receipt=dir+"/receipts/"+file,intent=dir+"/intents/"+file;
  fs.renameSync(receipt,intent);
  const text=docs.get(path);
  docs.set(path,text+"\nmanual");
  const blocked=await open().load("queue");
  assert.deepEqual(blocked.blocked,[id]);
  assert.equal(docs.get(path),text+"\nmanual");
  assert.ok(fs.existsSync(intent)&&!fs.existsSync(receipt));
  nvim('local v=vim.tbl_values(records.load().latest)[1].record;v.content.note="未决";local ok,err=pcall(require("code_outline.reading").publish,v);assert(not ok and err:find("未决"),err);vim.cmd("CodeOutlineRead finish")');
  docs.set(path,text);
  const done=await open().load("queue");
  assert.deepEqual(done.blocked,[]);
  assert.equal(done.receipts[id].revision,1);
  assert.ok(!fs.existsSync(intent)&&fs.existsSync(receipt));
  assert.equal(docs.get(path),text);
});

test("new revisions retain independent review decisions and require a choice for each divergent field",async t=>{
  const ctx=await linked(t);if(!ctx)return t.skip("requires Neovim");
  const {nvim,open,docs}=ctx;
  nvim('keys("2G,ce");vim.api.nvim_buf_set_lines(0,0,-1,false,{"初稿"});vim.cmd.wq();vim.cmd("CodeOutlineRead finish")');
  const s=open(),data=await s.load("queue"),id=data.items[0].id;
  data.progress.edits[id].node.title="审核命名";
  data.progress.edits[id].node.detail="审核解释";
  data.progress.selected=[id];
  await s.save(data);
  nvim('keys("2G,ce");vim.api.nvim_buf_set_lines(0,0,-1,false,{"新解释"});vim.cmd.wq();vim.cmd("CodeOutlineRead finish")');
  const fresh=open(),d=await fresh.load("queue"),e=d.progress.edits[id];
  assert.equal(e.node.title,"审核命名");
  assert.equal(e.node.detail,"审核解释");
  assert.deepEqual(e.incoming,{detail:"新解释"});
  assert.deepEqual(d.progress.selected,[]);
  await assert.rejects(fresh.preview(d,[id]),/分歧/);
  assert.equal(docs.size,0);
  e.node.detail=e.incoming.detail;
  delete e.incoming;
  await fresh.save(d);
  const p=await fresh.preview(d,[id]);
  assert.deepEqual(p.errors,[]);
  assert.match(p.patches[0].after,/审核命名/);
  assert.match(p.patches[0].after,/新解释/);
});

test("local child previews its dependency, saves one shared definition and reuses the final archived parent",async t=>{
  const ctx=await linked(t);if(!ctx)return t.skip("requires Neovim");
  const {nvim,open,docs}=ctx;
  nvim('vim.cmd("2,3CodeOutlineEdit");vim.api.nvim_buf_set_lines(0,0,-1,false,{"局部父级"});vim.cmd.wq();local item=vim.tbl_values(records.load().latest)[1];require("code_outline.edit").child(item);vim.cmd("2CodeOutlineEdit");vim.api.nvim_buf_set_lines(0,0,-1,false,{"子级解释"});vim.cmd.wq();vim.cmd("CodeOutlineRead finish")');
  const s=open(),d=await s.load("queue");
  const child=d.items.find(x=>x.record.parentRef),parent=d.items.find(x=>!x.record.parentRef);
  const preview=await s.preview(d,[child.id]);
  assert.deepEqual(preview.errors,[]);
  const patch=preview.patches[0],tree=new api.OutlineTree(patch.after);
  assert.equal(tree.nodes.length,3);
  assert.equal(tree.byId.get(patch.blocks[child.id]).parent.entry.id,patch.blocks[parent.id]);
  await s.preview(d,[parent.id]);
  assert.match((await s.confirm(d))[0],/已写入/);
  const t2=open(),after=await t2.load("queue");
  assert.equal(after.progress.edits[child.id].target,after.receipts[parent.id].blockId);
  const next=await t2.preview(after,[child.id]);
  assert.deepEqual(next.errors,[]);
  assert.match((await t2.confirm(after))[0],/已写入/);
  const result=new api.OutlineTree(docs.get(patch.path));
  assert.equal(result.nodes.length,3);
  assert.equal(result.nodes[2].parent.entry.detail,"局部父级");
});

test("formal line notes have distinct identities and only update the intended line of a function",async t=>{
  const ctx=await linked(t);if(!ctx)return t.skip("requires Neovim");
  const {open,nvim,docs,files}=ctx;
  nvim('vim.cmd("2CodeOutlineAnnotate 第一条");vim.cmd("3CodeOutlineAnnotate 第二条");vim.cmd("CodeOutlineRead finish")');
  const s=open(),d=await s.load("queue");
  const {patches,errors}=await s.preview(d,d.items.map(i=>i.id));
  assert.deepEqual(errors,[]);
  assert.match((await s.confirm(d))[0],/已写入/);
  const path=patches[0].path;
  const first=new api.OutlineTree(docs.get(path)).nodes[0].entry;
  assert.equal(first.lineNotes.size,2);
  await api.atomic(files.cache+"/index.json",api.editorSnapshot({nodes:[{entry:first,path}],failed:[]}));
  nvim('keys("2G,ce");assert(vim.bo.filetype=="markdown");assert(vim.fn.getline(1)=="第一条");vim.fn.setline(1,"再次确认");vim.cmd.wq();vim.cmd("CodeOutlineRead finish")');
  const next=open(),latest=await next.load("queue");
  assert.deepEqual(latest.issues,[]);
  assert.equal(latest.items[0].record.targetRef.line,2);
  assert.equal(latest.items[0].revision,2);
  assert.deepEqual(latest.items[0].record.changedFields,["note"]);
  assert.deepEqual((await next.preview(latest,[latest.items[0].id])).errors,[]);
  assert.match((await next.confirm(latest))[0],/已写入/);
  const final=new api.OutlineTree(docs.get(path)).nodes[0].entry;
  assert.equal(final.id,first.id);
  assert.equal(final.lineNotes.get(2),"再次确认");
  assert.equal(final.lineNotes.get(3),"第二条");
});

test("old shared snapshots and pending lines stay recoverable outside a single source, including when both use one block",async t=>{
  const {files,open,docs}=await setup(t),s=open(),[id]=await files.ids();
  const data=await s.load(id),[,a,b]=data.items;
  data.progress.selected=[a.id,b.id];
  const old=await s.workbench(data),book=new api.NodeDraft(old.seeds[0]),block=book.seed.blocks[a.id];
  assert.equal(block,book.seed.blocks[b.id]);
  book.edit(block,{detail:"联合编辑"});
  const legacy=book.save([{type:"pending",id:block,line:3,draft:"暂时保留",file:b.url.split("#")[0]}],block);
  delete legacy.sources;
  data.progress.drafts={[book.seed.path]:legacy};
  await s.save(data);
  const one=await s.workbench(data,{kind:"single",ids:[a.id]});
  assert.deepEqual(one.cache,{});
  assert.deepEqual(one.retained,[book.seed.path]);
  const current=new api.NodeDraft(one.seeds[0]);
  one.prepare([current.result()]);
  assert.match((await s.confirm(data))[0],/已写入/);
  const fresh=await open().load(id);
  assert.deepEqual(fresh.progress.selected,[b.id]);
  assert.deepEqual(Object.keys(fresh.receipts),[a.id]);
  assert.match(JSON.stringify(fresh.progress.drafts),/暂时保留/);
  assert.match(JSON.stringify(fresh.progress.drafts),/联合编辑/);
  assert.doesNotMatch(docs.get(book.seed.path),/联合编辑|暂时保留|item 2/);
});

test("v2 revoking selection in another window cancels the pending confirmation",async t=>{
  const ctx=await linked(t);
  if(!ctx)return t.skip("requires Neovim 0.10+");
  const {open,nvim,docs}=ctx;
  nvim('vim.cmd("2CodeOutlineAnnotate 核对");vim.cmd("CodeOutlineRead finish")');
  const s=open(),data=await s.load("queue");
  data.progress.selected=[data.items[0].id];await s.save(data);
  assert.equal((await s.preview(data)).patches.length,1);
  const other=open(),changed=await other.load("queue");
  changed.progress.selected=[];await other.save(changed);
  await assert.rejects(s.confirm(data),/已变化/);
  assert.equal(docs.size,0);
});

test("a manual-only patch still expires when the original selection is revoked",async t=>{
  const ctx=await linked(t);
  if(!ctx)return t.skip("requires Neovim 0.10+");
  const {open,nvim,docs}=ctx;
  nvim('vim.cmd("2CodeOutlineAnnotate 核对");vim.cmd("CodeOutlineRead finish")');
  const s=open(),d=await s.load("queue"),id=d.items[0].id;
  d.progress.selected=[id];await s.save(d);
  const {patches:[p]}=await s.preview(d);
  docs.set(p.path,p.after.replace("核对","earlier"));
  const w=await s.workbench(d),book=new api.NodeDraft(w.seeds[0]);
  book.add(book.seed.blocks[id],api.parseRef(d.items[0].url),"call","manual");
  book.apply({type:"toggle",id:book.seed.blocks[id]});
  w.cache[p.path]=book.save();w.sync();await s.save(d);
  const result=book.result();
  assert.deepEqual(result.blocks,{});w.prepare([result]);
  const other=open(),changed=await other.load("queue");
  changed.progress.selected=[];await other.save(changed);
  await assert.rejects(s.confirm(d),/已变化/);
  assert.doesNotMatch(docs.get(p.path),/manual/);
});
