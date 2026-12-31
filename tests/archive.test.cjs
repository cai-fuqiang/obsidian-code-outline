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
test("Rust call sites reuse the pre-import-resolution method title only for the exact impl",()=>{
  const row=n=>ref(n,"a","hypervisor/src/dragonball/inner_hypervisor.rs");
  const source=["use super::inner::DragonballInner;","impl DragonballInner {",
    "  pub(crate) async fn start_vm(&mut self) {","    self.cold_start_vm().await;","  }","}"];
  const old="hypervisor::dragonball::inner_hypervisor::DragonballInner::start_vm()";
  const text="- ["+old+"]("+row("3-L5").url+") <!-- co-type function --> <!-- co-group co-vm --> ^co-start";
  const call={...value(row(4),""),kind:"call",title:api.rustSuggestion(source,row(4),"call")};
  const plan=api.inspectArchive(text,row(4),source);
  assert.equal(plan.fn.title,"hypervisor::dragonball::inner::DragonballInner::start_vm()");
  assert.equal(plan.rustConflict,false);
  const saved=api.archiveEdit(plan,call,{});
  const tree=new api.OutlineTree(saved.text);
  assert.equal(tree.nodes.length,2);
  assert.equal(tree.byId.get(saved.entry.id).parent.entry.id,"co-start");
  assert.equal(tree.byId.get("co-start").entry.title,old);
  assert.equal(saved.entry.title,"hypervisor::dragonball::inner::DragonballInner::cold_start_vm()");
  assert.equal(api.archiveEdit(api.inspectArchive(saved.text,row(4),source),call,{}).text,saved.text);
  for(const wrong of [old.replace("inner_hypervisor","other"),old.replace("DragonballInner","Other"),
    old.replace("start_vm","stop_vm")]){
    const conflict=api.inspectArchive(text.replace(old,wrong),row(4),source);
    assert.throws(()=>api.archiveEdit(conflict,call,{}),/不同限定名/);
  }
});
test("Rust legacy impl titles retain the syntactic alias, inline module and trait",()=>{
  const row=n=>ref(n,"a","src/startup.rs");
  const source=["mod vm {","use crate::inner::Machine as M;","impl Boot for M {",
    "  fn start(&self) {","    work();","  }","}","}"];
  const old="<crate::startup::vm::M as Boot>::start()";
  const text="- ["+old+"]("+row("4-L6").url+") <!-- co-type function --> <!-- co-group co-vm --> ^co-start";
  const plan=api.inspectArchive(text,row(5),source);
  assert.equal(plan.fn.title,"<crate::inner::Machine as Boot>::start()");
  assert.equal(plan.rustConflict,false);
  for(const wrong of [old.replace("Boot","Stop"),old.replace("::vm",""),old.replace("::M","::Machine")])
    assert.equal(api.inspectArchive(text.replace(old,wrong),row(5),source).rustConflict,true);
});
test("re-recording a whole definition selects its typed identity",()=>{
  const r=ref("1-L7"),first=add("",r);
  const second=api.archiveEdit(api.inspectArchive(first.text,r,lines),value(r,""),{});
  assert.equal(first.text,second.text);
  assert.equal(second.entry.id,first.entry.id);
});

test('archive identity survives rejected form edits and both files remain writable',async t=>{
  const {p,texts}=setup(t);
  const {ref,lines,value,path,text,entries:[f,call,g],third}=require('./host.cjs').auditFixture();
  host.requestUrl=async()=>({status:200,text:lines.join('\n')});
  const file=await p.app.vault.create(path,text);
  await p.app.vault.create('Third.md',third);
  const cm=mount(text,p.extension,path);
  p.active={file,editor:{cm},getMode:()=>'source',save:async()=>texts.set(path,cm.state.doc.toString())};
  p.app.workspace.getLeavesOfType=()=>[{view:p.active}];
  t.after(()=>cm.destroy());
  for(const [target,reason] of [[ref('6-L8','b.c'),/src\/b.c/],[ref('6-L8','a.c','other/audit'),/other\/audit/],
      [ref('6-L8','a.c','lab/audit','b'),/版本/],[f.ref,new RegExp(f.id)]]){
    p.edit(cm,g);await tick();
    const modal=document.querySelector('.co-modal'),url=modal.querySelector('input');
    url.value=target.url;url.dispatchEvent(new window.Event('input'));
    modal.querySelector('.mod-cta').click();await tick();
    assert.equal(cm.state.doc.toString(),text);
    assert.match(warnings.at(-1),reason);assert.equal(undo(cm),false);
    assert.equal(texts.get('Third.md'),third);
    modal.querySelector('.co-form-actions button:not(.co-danger-link)').click();
  }
  for(const name of ['a.c','b.c']){
    const r=ref(3,name),plan=await p.archives.prepare(r,cm);
    assert.equal(plan.path,'Code/audit/src/'+name+'.md');
    await p.archives.save(plan,value(r),{});
    assert.ok(api.parseEntries(texts.get(plan.path)).every(e=>e.ref.path===r.path));
  }
  assert.equal(api.parseEntries(texts.get(path)).find(e=>e.id===call.id).target,'#^'+g.id);
});

const archiveForm=()=>document.querySelector('.co-node-editor');
const nextArchive=()=>[...archiveForm().querySelectorAll('button')].find(b=>b.textContent==='保存并继续').click();
async function enterSecond(r){
  const url=archiveForm().querySelector('.co-editor-source input');
  assert.equal(url.value,'');assert.equal(archiveForm().querySelectorAll('input')[2].value,'');
  url.value=r.url;url.dispatchEvent(new window.Event('input'));archiveForm().querySelector('.co-archive-refresh').click();await tick();await tick();
}
for(const mode of ['link','archive'])test('continue in prose keeps '+mode+' for two saves with independent undo',async t=>{
  const {p,v,texts}=setup(t);
  p.add(v,undefined,ref(4).url);await tick();
  const select=archiveForm().querySelector('.co-archive-mode');
  select.value=mode;select.onchange();await tick();
  archiveForm().querySelectorAll('input')[2].value='first';
  nextArchive();await tick();await tick();
  await enterSecond(ref(6));
  const second=archiveForm().querySelector('.co-archive-mode');
  const selected=second.value;
  archiveForm().querySelector('.mod-cta').click();await tick();
  const entries=api.parseEntries(texts.get(path));assert.equal(entries.length,3);
  assert.equal(entries[1].note,'first');assert.equal(entries[2].note,'');
  const first=api.blockLink(path,entries[1])+'\n';
  assert.equal(v.state.doc.toString(),mode==='link'?first+api.blockLink(path,entries[2]):'');
  assert.equal(v.state.selection.main.head,v.state.doc.length);
  assert.equal(selected,mode);assert.equal(second.options.length,2);
  if(mode==='link'){assert(undo(v));assert.equal(v.state.doc.toString(),first);assert(undo(v));}
  assert.equal(v.state.doc.length,0);assert.equal(undo(v),false);
});
test('continued link checks original editor before writing and retries only a failed insertion',async t=>{
  const {p,v,texts}=setup(t);
  p.add(v,undefined,ref(4).url);await tick();nextArchive();await tick();await tick();
  await enterSecond(ref(4));archiveForm().querySelectorAll('input')[2].value='second';
  const first=texts.get(path),active=p.active;
  p.active=undefined;archiveForm().querySelector('.mod-cta').click();await tick();
  assert.equal(texts.get(path),first);assert.match(warnings.at(-1),/原笔记/);
  p.active=active;
  const {StateEffect,EditorState}=require('@codemirror/state');
  v.dispatch({selection:{anchor:0,head:1}});
  archiveForm().querySelector('.mod-cta').click();await tick();
  assert.equal(texts.get(path),first);assert.match(warnings.at(-1),/选区/);
  const {Compartment}=require('@codemirror/state'),readOnly=new Compartment();
  v.dispatch({selection:{anchor:v.state.doc.length},effects:StateEffect.appendConfig.of(readOnly.of(EditorState.readOnly.of(true)))});
  archiveForm().querySelector('.mod-cta').click();await tick();
  assert.equal(texts.get(path),first);assert.match(warnings.at(-1),/原笔记/);
  v.dispatch({effects:readOnly.reconfigure([])});
  const resolve=p.app.metadataCache.getFirstLinkpathDest;
  p.app.metadataCache.getFirstLinkpathDest=()=>null;
  archiveForm().querySelector('.mod-cta').click();await tick();
  const saved=texts.get(path);assert.equal(api.parseEntries(saved)[1].detail,'second');
  const notice=warnings.at(-1);assert.match(notice.textContent,/引用未插入/);
  p.app.metadataCache.getFirstLinkpathDest=resolve;
  [...notice.querySelectorAll('button')].find(b=>b.textContent==='重试插入').click();await tick();
  assert.equal(texts.get(path),saved);assert.equal(v.state.doc.toString().split('[[').length,3);
});

test('four-file VFS vault stays writable beside a mixed note and both flows resolve back to the archive',async t=>{
  const {p,texts}=setup(t),read=name=>require('node:fs').readFileSync('examples/'+name,'utf8');
  const mixed=require('node:fs').readFileSync('tests/fixtures/mixed-vfs/VFS-Call-Chain.md','utf8');
  for(const name of [path,'Flows/linux/缓存命中.md','Flows/linux/缓存未命中.md','VFS-缓存查找.md'])
    await p.app.vault.create(name,read(name));
  const target=api.parseEntries(texts.get(path)).find(e=>e.id==='co-lookup');
  const lines=Array(2500).fill('');lines[1655]='int lookup_fast(void) {';lines[1701]='}';
  lines[1685]='  if (status == -ECHILD) {';lines[1687]='  }';
  host.requestUrl=async()=>({status:200,text:lines.join('\n')});
  const check=async()=>{
    const snap=await p.index.refresh();
    assert.deepEqual(snap.failed,[]);assert.deepEqual(snap.flows.map(f=>f.steps.length),[8,8]);
    assert.deepEqual(snap.links.filter(l=>l.error).map(l=>l.error),[]);
    assert.equal(snap.flows.filter(f=>f.steps.some(s=>s.node.path===path&&s.node.entry.id===target.id)).length,2);
  };
  await check();
  for(const line of [1686,1691]){
    if(line===1691)await p.app.vault.create('AAA-mixed.md',mixed);
    const r=api.parseRef(target.ref.url.split('#')[0]+'#L'+line);
    const plan=await p.archives.prepare(r);
    assert.deepEqual(plan.paths,[path]);assert.equal(plan.ambiguous,false);
    const saved=await p.archives.save(plan,value(r),{parent:plan.analysis.parents[0].id});
    assert.equal(saved.path,path);assert.ok(texts.get(path).includes(saved.entry.id));
    await check();
  }
  assert.equal(texts.get('AAA-mixed.md'),mixed);
});
test('mixed candidate cannot block a fresh archive, occupied default names the collision',async t=>{
  const {p,texts}=setup(t),mixed=require('node:fs').readFileSync('tests/fixtures/mixed-vfs/VFS-Call-Chain.md','utf8');
  const r=api.parseEntries(mixed)[0].ref;
  host.requestUrl=async()=>({status:200,text:'\n'.repeat(2500)});
  await p.app.vault.create('Mixed.md',mixed);
  const plan=await p.archives.prepare(r);
  assert.equal(plan.path,path);assert.deepEqual(plan.paths,[]);
  await p.app.vault.create(path,mixed);
  await assert.rejects(p.archives.prepare(r),/namei.c.md.*dcache.h.*目录/s);
  assert.equal(texts.get(path),mixed);
  assert.equal((await p.archives.prepare(r,undefined,'Other')).path,'Other/fs/namei.c.md');
});

const vfs=require("./vfs-archive.cjs");
for(const first of [false,true])for(const target of vfs.targets)
  test("VFS confirmed reading edits "+target.id+" with mixed note indexed "+(first?"first":"last"),async t=>{
    const {p,texts,files}=setup(t);
    host.requestUrl=async()=>({status:200,text:vfs.lines.join("\n")});
    for(const [name,text] of vfs.files)await p.app.vault.create(name,text);
    const send=async note=>{
      const plan=await p.archives.prepare(target.ref);
      assert.deepEqual(plan.paths,[path]);
      assert.deepEqual(plan.analysis.exact.map(e=>e.id),[target.id]);
      assert.deepEqual(plan.other.map(n=>n.path),texts.has("Mix.md")?["Mix.md"]:[]);
      const batch=new api.ReadingArchive(p.archives);
      const patch=await batch.preview([{ref:target.ref,ids:["a"],text:note,path,target:target.id,mode:"detail"}]);
      assert.equal(texts.get(path),patch.before);
      await batch.write(patch);
      await assert.rejects(batch.write(patch));
    };
    await send("原库");
    await p.app.vault.create("Mix.md",vfs.mixed);
    if(first){
      const all=p.app.vault.getMarkdownFiles;
      p.app.vault.getMarkdownFiles=()=>all().reverse();
    }
    p.index.clear();
    await send("加入混排");const saved=texts.get(path);

    const entries=api.parseEntries(saved);
    assert.equal(entries.length,api.parseEntries(vfs.files.get(path)).length);
    const e=entries.find(n=>n.id===target.id);
    assert.equal(e.detail,"原库\n\n加入混排");
    assert.equal(e.note,target.note);assert.equal(e.target,target.target);
    assert.equal(texts.get("Mix.md"),vfs.mixed);
    files.delete("Mix.md");texts.delete("Mix.md");p.index.clear();
    await send("移除混排");
    assert.equal(api.parseEntries(texts.get(path)).find(n=>n.id===target.id).detail,e.detail+"\n\n移除混排");
  });
