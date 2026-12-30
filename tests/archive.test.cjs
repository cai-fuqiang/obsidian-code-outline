const test=require('node:test'),assert=require('node:assert/strict');
const {api,host,window,warnings,mount,undo,tick}=require('./host.cjs');
const lines=['int lookup_fast(void)','{','  if (rcu) {','    status = d_revalidate(dentry, flags);','  }','  return status;','}','','int d_revalidate(void) {','  return 1;','}'];
const ref=(range,sha='a',path='fs/namei.c')=>api.parseRef('https://github.com/torvalds/linux/blob/'+sha.repeat(40)+'/'+path+'#L'+range);
const value=(ref,note='验证缓存')=>({ref,note,parentId:'',title:'',lineNotes:new Map(),detail:''});
function add(text,r,choice={},source=lines) {
  const plan=api.inspectArchive(text,r,source);
  return api.archiveEdit(plan,value(r),{parent:plan.parents[0]?.id,group:plan.group,...choice});
}
const path='Code/linux/fs/namei.c.md';
test('automatic archive keeps the exact call inside the caller, reuses roots and separates commits',()=>{
  const first=add('',ref(4));
  const [root,call]=api.parseEntries(first.text);
  assert.equal(root.title,'lookup_fast()');assert.equal(root.ref.end,7);
  assert.equal(call.kind,'call');assert.equal(call.ref.start,4);assert.equal(call.title,'d_revalidate()');
  assert.equal(api.archivePath(call.ref,'Code/linux'),path);
  const more=add(first.text,ref(6));
  assert.equal(api.parseEntries(more.text).length,3);
  const again=add(more.text,ref(4),{duplicate:call.id});
  assert.equal(again.entry.id,call.id);assert.equal(again.entry.detail,'验证缓存');
  const next=add(again.text,ref('9-L11'));
  assert.equal(next.entry.kind,'function');
  const other=add(next.text,ref(4,'b'));
  const roots=api.parseEntries(other.text).filter(e=>e.kind==='function');
  assert.equal(roots.length,3);assert.equal(api.groupId(roots[2]),api.groupId(root));assert.notEqual(roots[2].id,root.id);
  assert.equal(roots[2].ref.sha,'b'.repeat(40));
});
test('ambiguity, no source, protected files, path collisions, rust methods and smallest range',()=>{
  const a=add('',ref('3-L5')),b=add(a.text,ref(4));
  assert.equal(new api.OutlineTree(b.text).byId.get(b.entry.id).parent.entry.id,a.entry.id);
  for(const folder of ['.obsidian','../x','/tmp','Code//repo','Code/#linux'])assert.throws(()=>api.archivePath(ref(4),folder));
  assert.throws(()=>add('user prose',ref(4)));
  assert.throws(()=>add('<!-- code-outline format=20 -->\n'+b.text,ref(4)));
  assert.throws(()=>add('',ref(999)));
  const cross=add('',ref('4-L10'));
  assert.match(cross.text,/待归类/);
  const offline=api.archiveEdit(api.inspectArchive('',ref(4)),value(ref(4)),{});
  assert.equal(api.pending(offline.entry),true);
  const rust=api.enclosing(['impl Foo {',' fn run() {','  work();',' }','}','impl Bar {',' fn run() {',' }','}'],ref(3,'a','src/main.rs'));
  assert.equal(rust.title,'crate::Foo::run()');assert.equal(rust.unique,false);
});
function setup(t) {
  const p=new api.Plugin(), files=new Map(),texts=new Map();
  const create=(path,text)=>{if(files.has(path))throw Error('exists');const f={path,extension:'md',stat:{mtime:1,size:text.length}};files.set(path,f);texts.set(path,text);return f};
  p.app.vault={on(){},getMarkdownFiles:()=>[...files.values()].filter(f=>f.extension==='md'),
    getFileByPath:path=>files.get(path),getAbstractFileByPath:path=>files.get(path),
    read:async f=>texts.get(f.path),cachedRead:async f=>texts.get(f.path),
    createFolder:async path=>files.set(path,{path,children:[]}),create:async(...args)=>create(...args),
    process:async(f,fn)=>{texts.set(f.path,fn(texts.get(f.path)));f.stat.mtime++}};
  p.app.workspace.getLeavesOfType=()=>[];
  p.app.metadataCache={getFirstLinkpathDest:name=>files.get(name+'.md')};
  host.requestUrl=async()=>({status:200,text:lines.join('\n')});
  p.registerObsidianProtocolHandler=(name,fn)=>{assert.equal(name,'code-outline');p.protocol=fn};
  p.onload();const v=mount('',p.extension);
  p.active={getMode:()=> 'source',editor:{cm:v}};
  t.after(()=>{v.destroy();p.onunload();document.querySelectorAll('.co-modal').forEach(m=>m.remove())});
  return {p,v,files,texts};
}
test('deleting the last outline leaves a reusable source heading',()=>{
  const first=add('',ref(4)),tree=new api.OutlineTree(first.text);
  const empty=api.applyText(first.text,tree.remove(tree.nodes[0],true));
  assert.equal(empty,'# fs/namei.c\n\n');
  const again=add(empty,ref(6));
  assert.equal(again.text.split('# fs/namei.c').length,2);
  assert.equal(api.parseEntries(again.text)[1].ref.start,6);
  for(const text of ['# other/namei.c\n\n',empty+'my notes',empty+'<!-- keep -->',empty+first.text.replaceAll('torvalds','fork')])
    assert.throws(()=>add(text,ref(4)),/占用/);
});
test('archive preview and save reuse the empty blk-mq-debugfs.h note without duplicating its heading',async t=>{
  const {p,texts}=setup(t);
  const r=ref(13,'a','block/blk-mq-debugfs.h'),target='Code/linux/'+r.path+'.md';
  const empty='# block/blk-mq-debugfs.h\n\n';
  await p.app.vault.create(target,empty);
  host.requestUrl=async()=>({status:200,text:'\n'.repeat(10)+'struct blk_mq_debugfs_attr {\n const char *name;\n umode_t mode;\n};'});
  p.protocol({mode:'record',url:r.url});await tick();
  const info=document.querySelector('.co-archive-info').textContent;
  assert.ok(info.includes(target),info);
  assert.equal(texts.get(target),empty);
  assert.match(document.querySelector('.co-archive-member').selectedOptions[0].textContent,/blk_mq_debugfs_attr\.mode/);
  document.querySelector('.co-modal .mod-cta').click();await tick();
  const saved=texts.get(target);
  assert.ok(saved.startsWith(empty+'<!-- code-outline'));
  assert.deepEqual(api.parseEntries(saved).map(e=>e.title),['struct blk_mq_debugfs_attr','mode']);
});
test('occupied archive shows the conflicting path on preview and save, refresh clears the error',async t=>{
  const {p,texts}=setup(t);
  await p.app.vault.create(path,'# fs/namei.c\n\nmy notes');
  p.protocol({mode:'record',url:ref(4).url});await tick();
  const info=document.querySelector('.co-archive-info').textContent;
  assert.ok(info.includes(path)&&info.includes('占用'),info);
  document.querySelector('.co-modal .mod-cta').click();await tick();
  assert.equal(warnings.at(-1),info);
  assert.equal(texts.get(path),'# fs/namei.c\n\nmy notes');
  texts.set(path,'# fs/namei.c\n\n');
  document.querySelector('.co-archive-refresh').click();await tick();
  texts.set(path,'concurrent edit');
  document.querySelector('.co-modal .mod-cta').click();await tick();
  assert.match(warnings.at(-1),/已变化/);
  assert.equal(texts.get(path),'concurrent edit');
});
test('preview is read-only, saving inserts an undoable link and concurrent writes cannot clobber',async t=>{
  const {p,v,files,texts}=setup(t);
  function paste(){
    const event=new window.Event('paste',{bubbles:true,cancelable:true});
    Object.defineProperty(event,'clipboardData',{value:{getData:()=>ref(4).url}});
    v.contentDOM.dispatchEvent(event);
    const mode=document.querySelector('.co-archive-mode');
    mode.value='link';mode.onchange();
  }
  paste();await tick();
  assert.match(document.querySelector('.co-archive-info').textContent,/lookup_fast/);
  assert.equal(files.size,0);document.querySelector('.co-form-actions button').click();
  assert.equal(files.size,0);
  paste();await tick();document.querySelectorAll('.co-modal input')[2].value='为什么验证？';
  document.querySelector('.co-modal .mod-cta').click();await tick();
  assert.ok(files.has(path),warnings.join(' '));
  const e=api.parseEntries(texts.get(path))[1];
  assert.equal(e.note,'为什么验证？');assert.equal(v.state.doc.toString(),api.blockLink(path,e));
  assert.ok(undo(v));assert.equal(v.state.doc.length,0);
  const plan=await p.archives.prepare(ref(6));
  const save=()=>p.archives.save(plan,value(ref(6)),{parent:plan.analysis.parents[0].id});
  const results=await Promise.allSettled([save(),save()]);
  assert.deepEqual(results.map(r=>r.status),['fulfilled','rejected']);
  assert.equal(api.parseEntries(texts.get(path)).length,3);
});
test('version tabs switch only the projection; fixed block navigation and independent state survive',async t=>{
  const {p}=setup(t);
  const a=add('',ref(4)),b=add(a.text,ref(4,'b'));
  const v=mount(b.text,p.extension,path);t.after(()=>v.destroy());
  const tabs=()=>v.dom.querySelectorAll('.co-snapshot[aria-pressed]');
  assert.equal(tabs().length,2);assert.equal(tabs()[0].textContent,'aaaaaaaa');
  assert(v.dom.querySelector('[data-co-id="'+a.entry.id+'"]'));
  tabs()[1].click();await tick();
  assert.equal(tabs()[1].getAttribute('aria-pressed'),'true');
  assert(v.dom.querySelector('[data-co-id="'+b.entry.id+'"]'));
  assert(!v.dom.querySelector('[data-co-id="'+a.entry.id+'"]'));
  v.dispatch({selection:{anchor:a.entry.from}});
  assert.equal(tabs()[0].getAttribute('aria-pressed'),'true');
  assert.equal(v.state.doc.toString(),b.text);
});
test('promoting a comment removes only its line note, caller association keeps independent definitions',async t=>{
  const {p}=setup(t);
  const full=ref('1-L7'),draft=value(full);draft.lineNotes.set(4,'test');
  const a=api.archiveEdit(api.inspectArchive('',full,lines),draft,{});
  const v=mount(a.text,p.extension,path);t.after(()=>v.destroy());
  p.order(v,a.entry,{type:'promote',line:4});
  const entries=api.parseEntries(v.state.doc.toString());
  assert.equal(entries.length,2);assert.equal(entries[0].lineNotes.size,0);assert.equal(entries[1].note,'test');
  assert(undo(v));assert.equal(v.state.doc.toString(),a.text);
  const call=add('',ref(4));
  const both=add(call.text,ref('9-L11'));
  v.dispatch({changes:{from:0,to:v.state.doc.length,insert:both.text}});
  const f={path,extension:'md',stat:{mtime:1,size:both.text.length}};
  p.app.workspace.getLeavesOfType=()=>[{view:{editor:{cm:v},getMode:()=> 'source',file:f}}];
  await p.deep(v,call.entry);await tick();
  document.querySelector('.co-index-result').click();await tick();
  const tree=new api.OutlineTree(v.state.doc.toString());
  assert.equal(tree.byId.get(call.entry.id).entry.target,'#^'+both.entry.id);
  assert.equal(tree.byId.get(both.entry.id).depth,0);
});
test('source lookup ranks exact ranges and does not conflate historical SHA',()=>{
  const a=add('',ref(4)),b=add(a.text,ref(4,'b'));
  const nodes=api.parseEntries(b.text).map(entry=>({path,entry}));
  const results=api.sourceMatches(nodes,ref(4),'find');
  assert.equal(results.matches[0].entry.id,a.entry.id);
  assert.equal(results.historical.length,1);
  assert.equal(api.sourceMatches(nodes,ref(4),'function').matches.length,1);
  assert.equal(api.sourceMatches(nodes,ref(4,'c'),'find').matches.length,0);
});
test('ordinary links show one shared subtree, report broken targets and skip inline code',async t=>{
  const {p,v,files,texts}=setup(t);
  const a=add('',ref(4));
  const root=api.parseEntries(a.text)[0];
  const original=api.blockLink(path,root)+'\n'+api.blockLink(path,a.entry)+'\n[[Missing#^co-gone]]\n`[[Missing#^co-example]]`';
  v.dispatch({changes:{from:0,insert:original}});
  for(const [key,txt] of [[path,a.text],['Sample.md',original]]){
    files.set(key,{path:key,extension:'md',stat:{mtime:1,size:txt.length}});texts.set(key,txt);
  }
  p.app.workspace.getLeavesOfType=()=>[{view:{editor:{cm:v},getMode:()=> 'source',file:files.get('Sample.md')}}];
  p.commands.find(c=>c.id==='read-note-links').callback();await tick();
  assert.equal(document.querySelectorAll('.co-link-item').length,3);
  const details=document.querySelector('.co-link-item details');details.open=true;await tick();
  assert.match(details.textContent,/d_revalidate/);
  assert.match(document.querySelector('.co-link-reader').textContent,/修复失效/);
  assert.equal(v.state.doc.toString(),original);
});
test('protocol never saves on launch, refetches from vault and distinguishes history',async t=>{
  const {p,files,texts}=setup(t);
  p.protocol({mode:'record',url:ref(4).url,note:'为什么 & retry'});await tick();
  assert.equal(files.size,0);
  assert.equal(document.querySelectorAll('.co-modal input')[2].value,'为什么 & retry');
  document.querySelector('.mod-cta').click();await tick();
  assert.equal(api.parseEntries(texts.get(path))[1].note,'为什么 & retry');
  p.index.clear();p.protocol({mode:'find',url:ref(4).url});await tick();
  assert.match(document.querySelector('.co-index-result').textContent,/d_revalidate/);
  document.querySelector('.co-index-modal').remove();
  p.protocol({mode:'find',url:ref(4,'b').url});await tick();
  assert.match(document.querySelector('.co-index-result').textContent,/历史版本.*lookup_fast/);
  assert.equal(api.parseEntries(texts.get(path)).length,2);
});
test('a moved archive wins, fork and directory clashes stop, retries insert only the link',async t=>{
  const {p,v,files,texts}=setup(t),r=ref(4);
  const first=await p.archives.prepare(r),node=await p.archives.save(first,value(r),{});
  const before=texts.get(path);
  const other=api.parseRef(r.url.replace('torvalds','fork'));
  await assert.rejects(p.archives.prepare(other),/另一个仓库/);
  const fork=await p.archives.prepare(other,undefined,'Code/fork/linux');
  assert.equal(fork.path,'Code/fork/linux/fs/namei.c.md');
  files.set('Conflict',{path:'Conflict',extension:'txt'});
  await assert.rejects(p.archives.prepare(other,undefined,'Conflict/fork'),/目录冲突/);
  files.delete('Conflict');
  const line={line:0,ch:0};
  p.active.editor={cm:v,getCursor:()=>line,getValue:()=>'',getLine:()=>'',replaceRange:insert=>v.dispatch({changes:{from:0,insert}})};
  await api.retryLink(p.app,node,"只在正文");assert.equal(texts.get(path),before);
  assert.equal(v.state.doc.toString(),api.blockLink(path,node.entry)+" 只在正文");
  const moved='Moved/Other.md';files.set(moved,{...files.get(path),path:moved});files.delete(path);
  texts.set(moved,before);texts.delete(path);
  assert.equal((await p.archives.prepare(ref(6))).path,moved);
  const vv=mount(before,p.extension,moved);t.after(()=>vv.destroy());
  const leaf={view:{file:files.get(moved),editor:{cm:vv},getMode:()=> 'source',save:async()=>texts.set(moved,vv.state.doc.toString())}};
  p.app.workspace.getLeavesOfType=()=>[leaf,leaf];
  await assert.rejects(p.archives.prepare(ref(6)),/一个可编辑/);
  p.app.workspace.getLeavesOfType=()=>[leaf];
  const plan=await p.archives.prepare(ref(6));
  await p.archives.save(plan,value(ref(6)),{parent:plan.analysis.parents[0].id});
  assert.equal(api.parseEntries(texts.get(moved)).length,3);
  assert(undo(vv));assert.equal(vv.state.doc.toString(),before);
});
test('legacy roots can group manually and keep metadata through edits, copies preserve fixed references',async t=>{
  const {p}=setup(t);
  const a=add('',ref('1-L7')),b=add(a.text,ref('1-L7','b'));
  const original=b.text.replace(/ <!-- co-group [\w-]+ -->/g,'');
  const view=mount(original,p.extension,path);t.after(()=>view.destroy());
  const e=api.parseEntries(original)[0];
  p.order(view,e,{type:'group'});
  document.querySelector('.co-modal select').selectedIndex=1;
  document.querySelector('.co-modal .mod-cta').click();await tick();
  const text=view.state.doc.toString(),tree=new api.OutlineTree(text);
  const [older,newer]=api.parseEntries(text);
  assert.ok(api.groupId(older));assert.equal(api.groupId(older),api.groupId(newer));
  const changed=api.applyText(text,tree.edit(tree.byId.get(e.id),{...older,note:'more',parentId:''}));
  assert.equal(api.groupId(api.parseEntries(changed)[0]),api.groupId(older));
  const version=api.versionCopy(tree,e.id,[{entry:tree.byId.get(e.id).entry,ref:ref('1-L7','c'),notes:new Map(),changed:true}]);
  const next=api.applyText(text,[version.change]);
  assert(next.startsWith(text));assert.equal(api.groupId(api.parseEntries(next)[2]),api.groupId(older));
  const link=api.blockLink(path,older);
  const items=api.linksIn([link,'!'+link,'`'+link+'`'].join('\n'),'Topic.md',()=>path);
  assert.deepEqual(items.map(i=>i.kind),['链接','嵌入']);
});
test("topic cards and excerpts contribute exactly one link per occurrence and no indexed analysis",()=>{
  const topic=["<!-- co-ref card v=1 -->","[[Code/Caller#^co-call|调用]]","<!-- /co-ref -->",
    "<!-- co-ref flow v=2 id=flow-test -->","- [[Code/Caller#^co-call|调用]] <!-- co-step id=s1 -->","- [[Def#^co-lock|父锁]] <!-- co-step id=s2 -->","<!-- /co-ref -->"].join("\n");
  const links=api.linksIn(topic,"Topic.md",p=>p+".md");
  assert.deepEqual(links.map(l=>[l.kind,l.id,l.line]),[["链接","co-call",2],["流程步骤","co-call",5],["流程步骤","co-lock",6]]);
  assert.equal(links.filter(l=>l.path==="Code/Caller.md").length,2);
  assert.equal(api.parseEntries(topic).length,0);assert.equal(api.accesses(topic).length,0);
});
test("archive resolves the actual Rust method ancestor and never adopts an unrelated function in the class span",()=>{
  const rust=["struct Vm;","fn outside() {"," x();","}","impl Vm {"," fn start() {","  work();"," }","}"];
  const row=(n)=>ref(n,"a","src/lib.rs");
  const text=["- [crate::Vm]("+row("1-L9").url+") <!-- co-type class --> <!-- co-archive symbol --> ^co-vm",
    "  - [crate::Vm::start()]("+row("6-L8").url+") <!-- co-type function --> ^co-start"].join("\n");
  const plan=api.inspectArchive(text,row(7),rust);
  assert.deepEqual(plan.parents.map(p=>p.id),["co-start"]);
  const saved=api.archiveEdit(plan,value(row(7)),{});
  assert.equal(new api.OutlineTree(saved.text).nodes.at(-1).parent.entry.id,"co-start");
  assert.equal(api.inspectArchive(saved.text,row(3),rust).parents.length,0);
});
test("re-recording a whole definition selects its typed identity",()=>{
  const r=ref("1-L7"),first=add("",r);
  const second=api.archiveEdit(api.inspectArchive(first.text,r,lines),value(r,""),{});
  assert.equal(first.text,second.text);
  assert.equal(second.entry.id,first.entry.id);
});
