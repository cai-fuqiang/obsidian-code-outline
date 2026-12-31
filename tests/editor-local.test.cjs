const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync}=require('node:child_process');
const {api}=require('./host.cjs');
for(const script of ['nvim_annotations','nvim_reading','nvim_nodes'])test('Neovim · '+script, t => {
  let version;
  try { version=execFileSync('nvim',['--version'],{encoding:'utf8'}); }
  catch { t.skip('Neovim not installed'); return; }
  if (/NVIM v0\.[0-9]\./.test(version)) { t.skip('requires Neovim 0.10+'); return; }
  execFileSync('nvim',['--headless','-u','NONE','-i','NONE','-n','-l',path.resolve('tests/'+script+'.lua')],
    {cwd:path.resolve(__dirname,'..'),timeout:60000});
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
for(const editor of ['vim','nvim'])test(editor+' local snapshot, accurate signs, preview without the old command',t=>{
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
  call assert_equal(0,exists(':CodeOutlineQuickNote'))
  call assert_equal(0,exists('*CodeOutlineEnqueue'))
  if !has('nvim') | call assert_equal('',maparg(',cn','n')) | endif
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
  assert(!fs.readdirSync(dir).some(n=>n.startsWith('note-')));
});
test('bridge publishes an atomic index without consuming or renaming old files',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'editor-bridge-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const sha='d'.repeat(40),url=link(sha,3),nodes=api.parseEntries(fixture(sha)).map(entry=>({path:'Linux.md',entry}));
  const index={refresh:async()=>({nodes,failed:[]})};
  const bridge=new api.EditorBridge({vault:{}},index);
  bridge.folder=dir;bridge.changed();
  const write=(n,url)=>fs.writeFileSync(path.join(dir,'note-'+n+'.json'),JSON.stringify({url,note:'why'}));
  write(1,url);write(2,link(sha,'1-L4').replace('namei.c','unsupported.txt'));
  await bridge.tick();await bridge.tick();

  assert.equal(JSON.parse(fs.readFileSync(path.join(dir,'index.json'))).files['demo/linux/fs/overlayfs/namei.c'].length,4);
  assert.deepEqual(fs.readdirSync(dir).sort(),['index.json','note-1.json','note-2.json']);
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
2CodeOutlineRelationStart
1,3CodeOutlineCandidates selection d
call writefile(['int f(void) {','  return 2;','}'],expand('%:p'))
try
  2CodeOutlineRelationStart
catch
  call writefile([v:exception],'disk')
endtry
call system('git -c user.name=Test -c user.email=test@example.org -c commit.gpgsign=false -c core.hooksPath=/dev/null commit -qam update')
if v:shell_error | cquit | endif
try
  2CodeOutlineRelationStart
catch
  call writefile([v:exception],'stale')
endtry
qa!
`);
  execFileSync(editor,[editor==='vim'?'-es':'--headless','-Nu','NONE','-i','NONE','-n',file,'-S','check.vim'],
    {cwd,timeout:15000,env:{...process.env,CO_SCRIPT:path.resolve('editors/code-outline.vim')}});
  const read=f=>fs.readFileSync(path.join(cwd,f),'utf8');
  const drafts=fs.readdirSync(cwd).filter(f=>f.startsWith('note-')).map(f=>JSON.parse(read(f)));
  assert.deepEqual(drafts,[]);
  const [batch]=fs.readdirSync(cwd).filter(f=>f.startsWith('relation-'));
  const parsed=api.decodeCandidates(batch,read(batch));
  assert.equal(parsed.source.path,file);
  assert.equal(parsed.items[0].ref.path,file);
  assert.throws(()=>api.decodeCandidates(batch,read(batch).replace('%27',"'")),/规范/);
  assert.match(read('disk'),/HEAD|磁盘不一致/);
  assert.match(read('stale'),/缓冲区|HEAD/);
  assert.deepEqual(JSON.parse(read('marks')).map(s=>s.lnum),[2]);
});

const vfs=require("./vfs-archive.cjs");
function delivery(t,env){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"co-vfs-"));
  const bridge=new api.EditorBridge(env.app,env.index);
  bridge.folder=dir;
  t.after(()=>{bridge.stop();fs.rmSync(dir,{recursive:true,force:true});});
  return async(id,ref,note)=>{
    const file=path.join(dir,"note-"+id+".json"),raw=JSON.stringify({id,url:ref.url,note});
    fs.writeFileSync(file,raw);await bridge.tick();
    assert.deepEqual(fs.readdirSync(dir),["note-"+id+".json"]);
    assert.equal(fs.readFileSync(file,"utf8"),raw);
  };
}
test("VFS bridge never writes on startup, restore or periodic refresh even for unique targets",async t=>{
  const {docs,app,index}=vfs.vaultFixture();
  const before=new Map(docs),dir=fs.mkdtempSync(path.join(os.tmpdir(),"co-restore-"));
  const id="a".repeat(32),cache=path.join(dir,".cache/code-outline",id);
  fs.mkdirSync(cache,{recursive:true});
  const bridge=new api.EditorBridge(app,index);
  t.mock.method(os,"homedir",()=>dir);
  Object.defineProperty(window,"localStorage",{configurable:true,value:{getItem:()=>id}});
  t.after(()=>{bridge.stop();delete window.localStorage;fs.rmSync(dir,{recursive:true,force:true});});
  for(const suffix of ["",".working",".review",".done"]){
    const f="note-test.json"+suffix;
    fs.writeFileSync(path.join(cache,f),JSON.stringify({id:"test",url:vfs.targets[0].ref.url,note:"保留"}));
  }
  let tick;
  t.mock.method(window,"setInterval",fn=>{tick=fn;return 123;});
  bridge.restore();
  for(let i=0;i<100&&!fs.existsSync(path.join(cache,"index.json"));i++)await new Promise(r=>setTimeout(r,10));
  assert(fs.existsSync(path.join(cache,"index.json")));
  bridge.changed();tick();while(bridge.busy)await new Promise(r=>setTimeout(r,5));
  assert.deepEqual(fs.readdirSync(cache).sort(),[
    "index.json","note-test.json","note-test.json.done","note-test.json.review","note-test.json.working","reading.json"
  ]);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(cache,"reading.json"))),{format:2,vaultId:id,fields:true});
  assert.deepEqual(docs,before);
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
    await delivery(t,env)("draft",ref,"等待确认");
    assert.deepEqual(docs,before);
    const review=new api.ReadingArchive(service);
    const p={ref,ids:["draft"],text:"等待确认"};
    const suggestion=await review.suggest(p);
    if(issue==="save failure"){
      const patch=await review.preview([p]);
      await assert.rejects(review.write(patch),/disk full/);
    }else assert.ok(suggestion.reason,issue);
    assert.deepEqual(docs,before);
  });
}

test("formal snapshots show relation evidence in previews but keep it outside editable prose",()=>{
  const path="VFS-Call-Chain.md";
  const nodes=api.parseEntries(fs.readFileSync("tests/fixtures/mixed-vfs/"+path,"utf8")).map(entry=>({entry,path}));
  const index=api.editorSnapshot({nodes,failed:[]});
  const entry=Object.values(index.files).flat().find(e=>e.id==="co-dispatch");
  assert.equal(entry.detail,api.accessDetail(nodes.find(n=>n.entry.id===entry.id).entry.detail));
  assert.match(entry.detail,/ext4_lookup/);
  assert.equal(typeof entry.prose,"string");
  assert.doesNotMatch(entry.prose,/co-relation|ext4_lookup/);
});
