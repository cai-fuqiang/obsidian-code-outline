const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync}=require('node:child_process');
const {api}=require('./host.cjs');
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
  if has('nvim')
    let preview=filter(nvim_list_wins(),'nvim_win_get_config(v:val).relative !=# ""')[0]
    call writefile(nvim_buf_get_lines(nvim_win_get_buf(preview),0,-1,v:false),'preview')
  else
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
