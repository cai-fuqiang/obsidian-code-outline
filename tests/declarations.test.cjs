const test=require('node:test'),assert=require('node:assert/strict');
const {api}=require('./host.cjs');
const lines=[
  'struct dentry;', 'struct dentry *ptr;', 'struct dentry {',
  '  seqcount_spinlock_t d_seq; /* } */', '  const struct inode', '     *d_inode;',
  '  int a, *b;', '  union {', '    int hidden;', '  };',
  '#ifdef CONFIG_TEST','  int conditional;', '#endif',
  '  unsigned flag:1;', '  void (*call)(void);','  DECLARE_BITMAP(bits, 32);',
  '  char name[32];','} __randomize_layout;',
  'int check(struct dentry *d) {','  return d->d_seq;', '}'
];
const ref=(range,sha='a')=>api.parseRef('https://github.com/org/linux/blob/'+sha.repeat(40)+'/include/linux/dcache.h#L'+range);
const form=(ref,note='')=>({ref,note,title:'',detail:'',parentId:'',lineNotes:new Map()});
const inspect=(text,line,sha)=>api.inspectArchive(text,ref(line,sha),lines);
function add(text,line,choice={},note='',sha='a'){
  const a=inspect(text,line,sha);
  return api.archiveEdit(a,form(a.ref,note),choice);
}
test('named struct and multiline members share one root, preserve selection, reuse independently of title',()=>{
  const one=add('',6), two=add(one.text,4);
  const [root,seq,inode]=api.parseEntries(two.text);
  assert.deepEqual([root.title,seq.title,inode.title],['struct dentry','d_seq','d_inode']);
  assert.deepEqual([root.ref.start,root.ref.end,inode.ref.start,inode.ref.end],[3,18,5,6]);
  assert.match(two.text,/co-selected 6 6/);
  assert(!api.definitionNode(root)&&!api.definitionNode(seq));
  const renamed=two.text.replace('[d_seq]','[序列值]').replaceAll('struct dentry]','目录项]');
  assert.equal(add(renamed,4).text,renamed);
  assert.equal(add(renamed,3).entry.id,root.id);
  assert.equal(add(renamed,5,{},'说明').entry.detail,'说明');
  assert.equal(api.parseEntries(add(renamed,4,{},'','b').text).length,5);
  assert.equal(api.searchNodes(api.parseEntries(renamed).map(entry=>({entry,path:'x.md'})),'dentry.d_seq')[0].entry.id,seq.id);
  const mixed=add(renamed,20);
  assert.equal(api.parseEntries(mixed.text).filter(e=>e.kind==='function').length,1);
});
test('same-line fields require a choice and stay independent',()=>{
  assert.throws(()=>add('',7),/选择/);
  const a=add('',7,{member:'a'}),b=add(a.text,7,{member:'b'});
  assert.notEqual(a.entry.id,b.entry.id);
  assert.equal(add(b.text,7,{member:'a'}).entry.id,a.entry.id);
  assert.equal(api.parseEntries(b.text).length,3);
  const reversed=add(add('',7,{member:'b'}).text,7,{member:'a'});
  assert.deepEqual(api.parseEntries(reversed.text).map(e=>e.title),['struct dentry','a','b']);
});
test('ignore non-definitions and unsupported declarations, retain manual and inbox paths',()=>{
  for(const line of [1,2,9,12,14,15,16,20])assert.equal(inspect('',line).declarations.length,0,'L'+line);
  assert.equal(add('',17).entry.title,'name');
  assert(api.pending(add('',9).entry));
  const manual=add('',9,{manual:{name:'dentry',root:ref('3-L18'),field:'inner.hidden',ref:ref(9)}});
  assert.match(manual.text,/co-field dentry.inner.hidden/);
  assert.throws(()=>add('',9,{manual:{name:'dentry',root:ref('3-L18'),field:'x -->',ref:ref(9)}}));
  assert.equal(add(manual.text,9,{manual:{name:'dentry',root:ref('3-L18'),field:'inner.hidden',ref:ref(9)}}).entry.id,manual.entry.id);
});

test('Vim background drafts replay once, hold ambiguous inputs, and keep the same SHA',async()=>{
  let text='';
  const service={prepare:async r=>({analysis:api.inspectArchive(text,r,lines),other:[]}),
    save:async(p,value,choice)=>{text=api.archiveEdit(p.analysis,value,choice).text;}};
  const send=line=>api.importDraft(service,{ref:ref(line),note:'测试'},()=>true);
  await send(6);
  const saved=text;
  await send(6);
  for(const line of [7,9,12,14,15])await assert.rejects(send(line),/归属/);
  assert.equal(text,saved);
  const nodes=api.parseEntries(text).map(entry=>({path:'header.md',entry}));
  assert.equal(api.sourceMatches(nodes,ref(6),'find').matches[0].entry.title,'d_inode');
  assert.equal(api.sourceMatches(nodes,ref(6,'b'),'find').matches.length,0);
  assert.equal(api.editorSnapshot({nodes,failed:[]}).files['org/linux/include/linux/dcache.h'][1].start,5);
});

test('Format 1 edit and transfer preserve metadata; refuse split or moving field outside its owner',()=>{
  const orig=add('',6),tree=new api.OutlineTree(orig.text),child=tree.byId.get(orig.entry.id);
  const edited=api.applyText(orig.text,tree.edit(child,{...orig.entry,title:'关联',note:'注释',parentId:child.parent.entry.id}));
  const notes=new Map([['x.md',edited],['y.md','']]);
  for(const mode of ['copy','move']){
    const p=api.planTransfer(notes,{source:'x.md',destination:'y.md',id:child.parent.entry.id,mode},()=>undefined);
    const txt=p.edits.find(e=>e.path==='y.md').after;
    const copy=api.parseEntries(txt)[1];
    assert.deepEqual(copy.unknownMetadata,orig.entry.unknownMetadata);
    assert.equal(add(txt,5).entry.id,copy.id);
    assert.throws(()=>api.planTransfer(notes,{source:'x.md',destination:'y.md',id:orig.entry.id,mode},()=>undefined),/所属结构体/);
  }
  assert.throws(()=>tree.split(child,{ref:ref(6),title:'test',note:'',mode:'split'},()=> 'co-last'),/声明范围/);
});

test('definition header on a separate line, typedef, local variables, duplicate type names',()=>{
  const c=['typedef struct demo','{','  long value;','} demo_t;', 'struct demo {','  int value;','};',
    'struct demo local = { .value=1 };','typedef struct demo alias;', 'int run(void) {','  struct demo d;', '  return d.value;', '}'];
  const save=(text,line)=>api.archiveEdit(api.inspectArchive(text,ref(line),c),form(ref(line)),{});
  const first=save('',1);assert.equal(first.entry.ref.end,4);
  const a=save(first.text,3),b=save(a.text,6);
  assert.equal(api.parseEntries(b.text).length,4);
  for(const n of [8,9,11,12])assert.equal(api.inspectArchive('',ref(n),c).declarations.length,0);
});

const {host,mount,window,tick,undo,warnings}=require('./host.cjs');
function setup(t){
  const p=new api.Plugin(),files=new Map(),texts=new Map(),views=[];
  p.app.vault={on(){},getMarkdownFiles:()=>[...files.values()].filter(f=>f.extension==='md'),
    getFileByPath:path=>files.get(path),getAbstractFileByPath:path=>files.get(path),
    read:async f=>texts.get(f.path),cachedRead:async f=>texts.get(f.path),
    createFolder:async path=>files.set(path,{path,children:[]}),
    create:async(path,text)=>{texts.set(path,text);files.set(path,{path,extension:'md',stat:{mtime:1,size:text.length}})},
    process:async(f,fn)=>{texts.set(f.path,fn(texts.get(f.path)));f.stat.mtime++}};
  p.app.workspace.getLeavesOfType=()=>views;
  host.requestUrl=async()=>({status:200,text:lines.join('\n')});
  p.onload();
  t.after(()=>{p.onunload();for(const l of views)l.view.editor.cm.destroy();document.querySelectorAll('.co-modal').forEach(m=>m.remove())});
  const view=(text,path='Sample.md')=>{
    const cm=mount(text,p.extension,path);
    views.push({view:{file:files.get(path)||{path},editor:{cm},getMode:()=> 'source',save:async()=>texts.set(path,cm.state.doc.toString())}});
    return cm;
  };
  return {p,files,texts,view};
}
test('archive preview, manual choice, cancel, replay, index rebuild and double-pane jump',async t=>{
  const {p,texts,files,view}=setup(t);
  const path='Code/linux/include/linux/dcache.h.md';
  const open=async line=>{p.archiveOnly(undefined,{ref:ref(line)});await tick()};
  const q=sel=>document.querySelector('.co-modal '+sel);
  const save=async()=>{q('.mod-cta').click();await tick()};
  await open(6);
  assert.match(q('.co-declaration pre').textContent,/struct dentry/);
  assert.match(q('.co-declaration .co-archive-info').textContent,/d_inode/);
  q('.co-form-actions button').click();assert.equal(files.size,0);
  await open(6);await save();
  assert.equal(api.parseEntries(texts.get(path))[1].title,'d_inode');
  await open(7);await save();
  assert.match(String(warnings.at(-1)),/选择具体成员/);
  const pick=q('.co-archive-member');pick.value='1';pick.onchange();await save();
  const saved=texts.get(path);
  assert.equal(api.parseEntries(saved)[2].title,'b');
  await open(9);
  const manual=q('.co-archive-member');manual.value='manual';manual.onchange();
  const field=q('.co-decl-manual input[placeholder="d_u.d_alias"]');
  field.value='inner.hidden';field.dispatchEvent(new window.Event('input',{bubbles:true}));await save();
  assert.match(texts.get(path),/co-field dentry.inner.hidden/);
  const v=view(texts.get(path),path);
  await open(5);await save();await tick();
  assert.equal(p.reader.root.title,'struct dentry');
  assert.equal(texts.get(path),v.state.doc.toString());
  assert.equal(api.parseEntries(texts.get(path)).length,4);
  p.reader.close();
  p.index.clear();const el=document.body.createDiv();const panel=new api.KnowledgePanel(el,p.library);
  panel.mount();t.after(()=>{panel.dispose();el.remove()});await tick();
  const input=el.querySelector('input');input.value='dentry.d_inode';input.dispatchEvent(new window.Event('input'));
  const result=el.querySelector('.co-k-node');
  assert.equal(result.dataset.kind,'field');
  result.click();await tick();
  assert.equal(p.reader.root.title,'struct dentry');
  assert.deepEqual([...document.querySelectorAll('.co-reader .co-target')].map(e=>+e.dataset.line),[5,6]);
  assert.equal(v.state.doc.toString(),texts.get(path));
});
test('promote a line note into a field, reuse a prior field, undo, and keep ambiguous notes until chosen',async t=>{
  const {p,view}=setup(t);
  const v=view('');
  for(const line of [4,6,7]){
    const draft=form(ref(3));draft.lineNotes.set(line,'问题');
    const root=api.archiveEdit(inspect('',3),draft,{});
    const text=line===6?add(root.text,6).text:root.text;
    v.dispatch({changes:{from:0,to:v.state.doc.length,insert:text}});
    p.order(v,api.parseEntries(text)[0],{type:'promote',line});await tick();
    if(line===7){
      assert.equal(v.state.doc.toString(),text);
      const pick=document.querySelector('.co-archive-member');
      pick.value='0';pick.onchange();document.querySelector('.co-modal .mod-cta').click();await tick();
    }
    const entries=api.parseEntries(v.state.doc.toString());
    assert.equal(entries.length,2,String(warnings.at(-1)));
    assert.equal(entries[0].lineNotes.size,0);
    assert.equal(entries[1].note||entries[1].detail,'问题');
    assert.equal(add(v.state.doc.toString(),line,line===7?{member:'a'}:{}).entry.id,entries[1].id);
    assert(undo(v));assert.equal(v.state.doc.toString(),text);
  }
});

test('ordinary details below a field keep their own anchors and are not treated as fields',()=>{
  const saved=add('',4),tree=new api.OutlineTree(saved.text),node=tree.byId.get(saved.entry.id);
  const elsewhere=api.parseRef(ref(2).url.replace('include/linux/dcache.h','fs/namei.c'));
  const child={...form(elsewhere),parentId:node.entry.id,title:'检查位置',kind:'block'};
  const text=api.applyText(saved.text,tree.add(child,'co-check',{from:node.entry.from,to:node.entry.to,text:''},node));
  const next=new api.OutlineTree(text);tree.verifyProtected(next);
  assert.equal(next.byId.get('co-check').entry.ref.url,elsewhere.url);
  assert.equal(next.byId.get('co-check').parent.entry.id,node.entry.id);
  assert.equal(add(text,4).text,text);
  assert.equal(api.searchNodes(next.nodes.map(n=>({entry:n.entry,path:'test.md'})),'dentry.d_seq').length,1);
});

test('concurrent saves recheck the target, offline Vim input is held for review',async t=>{
  const {p,texts}=setup(t);
  const plan=await p.archives.prepare(ref(4));
  const save=()=>p.archives.save(plan,form(ref(4)),{});
  const results=await Promise.allSettled([save(),save()]);
  assert.deepEqual(results.map(r=>r.status),['fulfilled','rejected']);
  const saved=texts.get(plan.path);
  assert.equal(api.parseEntries(saved).length,2);
  await api.importDraft({prepare:async()=>({...plan,offline:true})},{ref:ref(4),note:'离线'},()=>true)
    .then(()=>assert.fail('unexpected save'),err=>assert.match(err.message,/归属/));
  assert.equal(texts.get(plan.path),saved);
});

test('previously confirmed fields stay selectable without re-parsing or guessing between same-line names',()=>{
  const one=add('',7,{member:'a'}),two=add(one.text,7,{member:'b'});
  const offline=api.inspectArchive(two.text,ref(7));
  assert.deepEqual(offline.stored.map(d=>d.field),['a','b']);
  assert.equal(api.archiveEdit(offline,form(ref(7)),{manual:offline.stored[1]}).entry.id,two.entry.id);
  const manual=add('',9,{manual:{name:'dentry',root:ref('3-L18'),field:'hidden',ref:ref(9)}});
  const again=inspect(manual.text,9);
  assert.equal(again.stored[0].field,'hidden');
  assert.equal(api.archiveEdit(again,form(ref(9)),{manual:again.stored[0]}).entry.id,manual.entry.id);
});
