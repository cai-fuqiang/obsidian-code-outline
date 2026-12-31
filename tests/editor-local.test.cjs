const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync}=require('node:child_process');
const {api}=require('./host.cjs');
test('Neovim virtual annotations and interactive preview', t => {
  let version;
  try { version=execFileSync('nvim',['--version'],{encoding:'utf8'}); }
  catch { t.skip('Neovim not installed'); return; }
  if (/NVIM v0\.[0-9]\./.test(version)) { t.skip('requires Neovim 0.10+'); return; }
  execFileSync('nvim',['--headless','-u','NONE','-i','NONE','-n','-l',path.resolve('tests/nvim_annotations.lua')],
    {cwd:path.resolve(__dirname,'..'),timeout:15000});
});
const link=(sha,range)=>'https://github.com/demo/linux/blob/'+sha+'/fs/overlayfs/namei.c#L'+range;
function fixture(sha){
  const old='a'.repeat(40);
  return [
    '- [ovl_lookup()]('+link(sha,'1-L5')+') 查找目录 <!-- co-type function --> <!-- co-status done --> ^co-root',
    '  - [L3]('+link(sha,3)+') 💬 行批注',
    '  - [check()]('+link(sha,3)+') 为什么重试 <!-- co-status question --> ^co-check',
    '  - [return]('+link(sha,4)+') 返回 ^co-return',
    '- [old_lookup()]('+link(old,'102-L110')+') 历史 <!-- co-type function --> ^co-old',
  ].join('\n');
}
for(const editor of ['vim','nvim'])test(editor+' local snapshot, accurate signs, preview and an offline draft',t=>{
  try{execFileSync(editor,['--version']);}catch{t.skip('editor not installed');return;}
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'code outline '));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const run=(cmd,args)=>execFileSync(cmd,args,{cwd:dir,encoding:'utf8',timeout:12000});
  const git=(...args)=>run('git',args).trim();
  git('init','-q');fs.mkdirSync(path.join(dir,'fs/overlayfs'),{recursive:true});
  const file='fs/overlayfs/namei.c';
  fs.writeFileSync(path.join(dir,file),'int ovl_lookup(void)\n{\n  check();\n  return 1;\n}\nint old_lookup(void)\n{\n}\n');
  git('add',file);git('-c','user.name=Test','-c','user.email=test@example.com','-c','commit.gpgsign=false','-c','core.hooksPath=/dev/null','commit','-qm','fixture');
  git('remote','add','origin','https://github.com/demo/linux');
  const sha=git('rev-parse','HEAD'),nodes=api.parseEntries(fixture(sha)).map(entry=>({entry,path:'Source.md'}));
  fs.writeFileSync(path.join(dir,'index.json'),JSON.stringify(api.editorSnapshot({nodes,failed:[]})));
  fs.writeFileSync(path.join(dir,'run.vim'),`
set encoding=utf-8
let g:code_outline_dir=getcwd()
let g:mapleader=','
nnoremap ,cr :echo 42<CR>
execute 'source '.fnameescape('${path.resolve('editors/code-outline.vim')}')
try
  CodeOutlineRefresh
  let signs=sign_getplaced(bufnr(),{'group':'CodeOutline'})[0].signs
  call writefile([json_encode(signs),maparg(',cp','n'),maparg(',cr','n')],'signs')
  3CodeOutlinePreview
  3CodeOutlinePreview
  if has('nvim')
    let previews=filter(nvim_list_wins(),'nvim_win_get_config(v:val).relative !=# ""')
    call assert_equal(1,len(previews))
    call writefile(nvim_buf_get_lines(nvim_win_get_buf(previews[0]),0,-1,v:false),'preview')
  else
    call assert_equal(1,len(popup_list()))
    call writefile(getbufline(winbufnr(popup_list()[0]),1,'$'),'preview')
  endif
  3,4CodeOutlineQuickNote 查找 & 重试
  call setline(1,'edited')
  CodeOutlineRefresh
  call assert_equal([],sign_getplaced(bufnr(),{'group':'CodeOutline'})[0].signs)
catch
  call writefile([v:exception,v:throwpoint],'error')
endtry
call writefile(v:errors,'assertions')
qa!
`);
  try{run(editor,[...(editor==='nvim'?['--headless']:['-es']),'-Nu','NONE','-i','NONE','-n',file,'-S','run.vim']);}
  finally{if(fs.existsSync(path.join(dir,'error')))assert.fail(fs.readFileSync(path.join(dir,'error'),'utf8'));}
  const read=name=>fs.readFileSync(path.join(dir,name),'utf8');
  assert.equal(read('assertions'),'');
  const [marks,key,kept]=read('signs').split('\n');
  assert.deepEqual(Object.fromEntries(JSON.parse(marks).map(s=>[s.lnum,s.name])),{1:'CoDone',3:'CoQuestion',4:'CoNote',6:'CoHistory'});
  assert.match(key,/CodeOutlinePreview/);assert.match(kept,/echo 42/);
  assert.match(read('preview'),/为什么重试/);assert.match(read('preview'),/行批注/);
  const draft=api.decodeDraft(read(fs.readdirSync(dir).find(name=>name.startsWith('note-'))));
  assert.equal(draft.ref.url,link(sha,'3-L4'));assert.equal(draft.note,'查找 & 重试');
});
test('background import leaves ambiguous drafts for review, replays are idempotent',async()=>{
  const ref=api.parseRef(link('a'.repeat(40),3)),draft={ref,note:'思考'};
  let text='';
  const lines=['int ovl_lookup(void)','{',' check();',' return 1;','}'];
  const service={prepare:async()=>({analysis:api.inspectArchive(text,ref,lines),other:[]}),
    save:async(p,value,choice)=>{text=api.archiveEdit(p.analysis,value,choice).text;}};
  await api.importDraft(service,draft,()=>true);const saved=text;
  assert.equal(api.parseEntries(saved)[1].note,draft.note);
  await api.importDraft(service,draft,()=>true);assert.equal(text,saved);
  await assert.rejects(api.importDraft(service,draft,()=>false),/停止/);
  await assert.rejects(api.importDraft({prepare:async()=>({analysis:api.inspectArchive('',ref),other:[]})},draft,()=>true),/归属/);
  assert.throws(()=>api.decodeDraft('{"url":"invalid","note":"a"}'));
});
test('bridge publishes an atomic index, owns each draft once, preserves unresolved input for review',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'editor-bridge-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const sha='d'.repeat(40),url=link(sha,3),nodes=api.parseEntries(fixture(sha)).map(entry=>({path:'Linux.md',entry}));
  const index={refresh:async()=>({nodes,failed:[]})};
  let calls=0,seen,confirmed;
  const service={prepare:async ref=>({analysis:api.inspectArchive('',ref,['int ovl_lookup(void)','{','  check();','}']),other:[]}),
    save:async()=>{calls++;}};
  const bridge=new api.EditorBridge({vault:{}},index,service,(draft,done)=>{seen=draft;confirmed=done;});
  bridge.folder=dir;bridge.changed();
  const write=(n,url)=>fs.writeFileSync(path.join(dir,'note-'+n+'.json'),JSON.stringify({url,note:'why'}));
  write(1,url);write(2,link(sha,'1-L4').replace('namei.c','unsupported.txt'));
  await bridge.tick();await bridge.tick();
  assert.equal(calls,1);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir,'index.json'))).files['demo/linux/fs/overlayfs/namei.c'].length,4);
  assert.deepEqual(fs.readdirSync(dir).sort(),['index.json','note-2.json.review']);
  await bridge.retry();assert.equal(seen.note,'why');confirmed();
  await new Promise(r=>setTimeout(r,20));assert.deepEqual(fs.readdirSync(dir),['index.json']);
  bridge.stop();
});

for(const editor of ['vim','nvim'])test(editor+' local archive with punctuation and stale working copies',t=>{
  try{execFileSync(editor,['--version']);}catch{t.skip('editor not installed');return;}
  const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'co-worktree-'));
  t.after(()=>fs.rmSync(cwd,{recursive:true,force:true}));
  const git=(...args)=>execFileSync('git',args,{cwd,encoding:'utf8'}).trim();
  const file="查找 owner's!(x).c";
  git('init','-q');git('config','--local','codeoutline.id','lab/bridge');
  fs.writeFileSync(path.join(cwd,file),"int f(void) {\r\n  return 1;\r\n}\r\n");
  git('-c','core.autocrlf=false','add','--',file);
  git('-c','user.name=Test','-c','user.email=test@example.org','-c','commit.gpgsign=false','-c','core.hooksPath=/dev/null','commit','-qm','base');
  const url="co-git://lab/bridge/blob/"+git('rev-parse','HEAD')+"/%E6%9F%A5%E6%89%BE%20owner%27s%21%28x%29.c#L2";
  const nodes=api.indexedEntries('Code/bridge/'+file+'.md','- [返回]('+url+') 已核对 <!-- co-type block --> ^co-line');
  assert.equal(nodes.length,1);
  fs.writeFileSync(path.join(cwd,'index.json'),JSON.stringify(api.editorSnapshot({nodes,failed:[]})));
  fs.writeFileSync(path.join(cwd,'check.vim'),`
set encoding=utf-8 noautoread
let g:code_outline_dir=getcwd()
execute 'source '.fnameescape($CO_SCRIPT)
CodeOutlineRefresh
let marks=sign_getplaced(bufnr(),{'group':'CodeOutline'})[0].signs
call writefile([json_encode(marks)],'marks')
2CodeOutlineQuickNote 正常
2CodeOutlineRelationStart
1,3CodeOutlineCandidates selection d
call writefile(['int f(void) {','  return 2;','}'],expand('%:p'))
try
  2CodeOutlineQuickNote 磁盘已改
catch
  call writefile([v:exception],'disk')
endtry
call system('git -c user.name=Test -c user.email=test@example.org -c commit.gpgsign=false -c core.hooksPath=/dev/null commit -qam update')
if v:shell_error | cquit | endif
try
  2CodeOutlineQuickNote 窗口已过期
catch
  call writefile([v:exception],'stale')
endtry
qa!
`);
  execFileSync(editor,[editor==='vim'?'-es':'--headless','-Nu','NONE','-i','NONE','-n',file,'-S','check.vim'],
    {cwd,timeout:15000,env:{...process.env,CO_SCRIPT:path.resolve('editors/code-outline.vim')}});
  const read=f=>fs.readFileSync(path.join(cwd,f),'utf8');
  const drafts=fs.readdirSync(cwd).filter(f=>f.startsWith('note-')).map(f=>JSON.parse(read(f)));
  assert.deepEqual(drafts.map(d=>d.note),['正常']);
  assert.equal(drafts[0].url,url);
  const [batch]=fs.readdirSync(cwd).filter(f=>f.startsWith('relation-'));
  const parsed=api.decodeCandidates(batch,read(batch));
  assert.equal(parsed.source.path,file);
  assert.equal(parsed.items[0].ref.path,file);
  assert.throws(()=>api.decodeCandidates(batch,read(batch).replace('%27',"'")),/规范/);
  assert.match(read('disk'),/HEAD/);
  assert.match(read('stale'),/缓冲区|HEAD/);
  assert.deepEqual(JSON.parse(read('marks')).map(s=>s.lnum),[2]);
});

const vfs=require("./vfs-archive.cjs");
function delivery(t,env){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"co-vfs-"));
  const bridge=new api.EditorBridge(env.app,env.index,env.service,()=>assert.fail("unexpected review"));
  bridge.folder=dir;
  t.after(()=>{bridge.stop();fs.rmSync(dir,{recursive:true,force:true});});
  return async(id,ref,note)=>{
    const file=path.join(dir,"note-"+id+".json"),raw=JSON.stringify({id,url:ref.url,note});
    fs.writeFileSync(file,raw);await bridge.tick();
    assert(!fs.existsSync(file)&&!fs.existsSync(file+".working"));
    const suffixes=[".done",".review"].filter(s=>fs.existsSync(file+s));
    assert.equal(suffixes.length,1);
    assert.equal(fs.readFileSync(file+suffixes[0],"utf8"),raw);
    return suffixes[0];
  };
}
test("VFS bridge receipts replay both original ranges once and leave both flows and mixed note intact",async t=>{
  const env=vfs.vaultFixture(),{docs,app}=env,send=delivery(t,env);
  docs.set("Mix.md",vfs.mixed);
  const before=docs.get(vfs.path).replace("^co-fast-call","^co-fast-call\n    - [L2049]("+vfs.targets[0].ref.url+") 💬 行批注");
  docs.set(vfs.path,before);
  const original=api.parseEntries(before);
  for(const {id,ref} of vfs.targets){
    const note="来自编辑器 "+id;
    assert.equal(await send(id,ref,note),".done");
    const saved=docs.get(vfs.path);
    assert.equal(await send(id,ref,note),".done");
    assert.equal(await send("retry-"+id,ref,note),".done");
    assert.equal(docs.get(vfs.path),saved);
  }
  const entries=api.parseEntries(docs.get(vfs.path));
  assert.deepEqual(entries.map(e=>e.id),original.map(e=>e.id));
  for(const e of entries){
    const old=original.find(n=>n.id===e.id);
    assert.deepEqual([e.note,e.lineNotes,e.target],[old.note,old.lineNotes,old.target]);
    assert.equal(e.detail,vfs.targets.some(n=>n.id===e.id)?"来自编辑器 "+e.id:old.detail);
  }
  const r=api.parseRef(vfs.targets[0].ref.url.split("#")[0]+"#L1691");
  assert.equal(await send("fresh",r,"新增位置"),".done");
  const reopened=await new api.VaultIndex(app).refresh();
  assert.deepEqual(reopened.failed,[]);assert.deepEqual(reopened.flows.map(f=>f.steps.length),[8,8]);
  assert.deepEqual(reopened.links.filter(l=>l.error),[]);
  for(const flow of reopened.flows)for(const {id} of vfs.targets)
    assert(flow.steps.some(s=>s.node.path===vfs.path&&s.node.entry.id===id));
  assert(reopened.nodes.some(n=>n.path===vfs.path&&n.entry.note==="新增位置"));
  for(const [name,text] of vfs.files)if(name!==vfs.path)assert.equal(docs.get(name),text);
  assert.equal(docs.get("Mix.md"),vfs.mixed);
});

for(const issue of ["two archives","only mixed","other analysis","shared","wrong kind","ambiguous methods",
  "occupied path","conflicting editors","offline","index failure","save failure"]){
  test("VFS bridge keeps input for review without a success receipt: "+issue,async t=>{
    const env=vfs.vaultFixture(),{docs,app,service,leaves}=env;
    docs.set("Mix.md",vfs.mixed);
    let {ref}=vfs.targets[0];
    const original=docs.get(vfs.path);
    switch(issue){
      case "two archives":docs.set("Another.md",original);break;
      case "only mixed":docs.delete(vfs.path);break;
      case "other analysis":docs.set("Notes.md","- [解释]("+ref.url+") ^co-independent");break;
      case "shared":{
        const whole=vfs.targets[1].ref;
        const older=api.parseRef(whole.url.replace(whole.sha,"b".repeat(40)));
        ref=whole;
        docs.set(vfs.path,original+"\n\n- [older]("+older.url+") <!-- co-type function --> "+api.reuseMarker(older,whole,"")+" ^co-old");
        assert((await service.prepare(ref)).other.some(n=>n.shared));
        break;
      }
      case "wrong kind":docs.set(vfs.path,original.replace("<!-- co-type call --> [[#^co-lookup|函数定义]]","<!-- co-type block -->"));break;
      case "ambiguous methods":{
        const rust=["struct Vm;","impl Vm { fn start() {} fn stop() {} }"];
        service.store=new api.SourceStore(async()=>rust.join("\n"));
        ref=api.parseRef(ref.url.replace("fs/namei.c#L2049","src/lib.rs#L2"));
        break;
      }
      case "occupied path":docs.set(vfs.path,vfs.mixed);break;
      case "conflicting editors":{
        for(const text of [original,original+"\n草稿"]){
          const cm=require("./host.cjs").mount(text,[],vfs.path);
          leaves.push({view:{file:app.vault.getFileByPath(vfs.path),getMode:()=>"source",editor:{cm}}});
          t.after(()=>cm.destroy());
        }
        break;
      }
      case "offline":service.store=new api.SourceStore(async()=>{throw Error("offline")});break;
      case "index failure":app.vault.cachedRead=async()=>{throw Error("read failed")};break;
      case "save failure":app.vault.process=async()=>{throw Error("disk full")};break;
    }
    const before=new Map(docs);
    assert.equal(await delivery(t,env)("draft",ref,"等待确认"),".review");
    assert.deepEqual(docs,before);
    if(issue==="save failure")assert.match(String(require("./host.cjs").warnings.at(-1)),/disk full/);
  });
}
