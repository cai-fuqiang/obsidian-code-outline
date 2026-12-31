const test=require('node:test'),assert=require('node:assert/strict');
const {api}=require('./host.cjs');
const lines=[
  'struct dentry;', 'struct dentry *ptr;', 'struct dentry {',
  '  seqcount_spinlock_t d_seq; /* } */', '  const struct inode', '     *d_inode;',
  '  int a, *b;', '  union {', '    int hidden;', '  } inner;',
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
test("struct comments and multiline fields both accept analysis without changing declaration identity",()=>{
  const root=add("",6);
  const save=(text,id,range)=>{
    const before=new api.OutlineTree(text),parent=before.byId.get(id);
    const edits=before.add({...form(ref(range)),kind:"block",title:"Analysis",parentId:id},"co-child",
      {from:parent.entry.from,to:parent.entry.to,text:""},parent);
    const next=new api.OutlineTree(api.applyText(text,edits));before.verifyProtected(next);
    assert.equal(next.byId.get("co-child").parent.entry.id,id);
    assert.deepEqual(next.byId.get(root.entry.id).entry.unknownMetadata,root.entry.unknownMetadata);
    assert.match(next.text,/co-field dentry.d_inode/);
  };
  save(root.text,api.parseEntries(root.text)[0].id,12);
  save(root.text,root.entry.id,5);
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

test('field lookup preserves the same SHA and ambiguous fields need review',()=>{
  const text=add('',6).text;
  assert.equal(inspect(text,7).declarations.length,2);
  for(const line of [9,12,14,15])assert.equal(inspect(text,line).declarations.length,0);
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
    p.active=views.at(-1).view;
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
  p.app.workspace.revealLeaf=async leaf=>assert.equal(leaf.view.editor.cm,v);
  result.click();await tick();
  assert.equal(p.reader,undefined);
  assert.equal(v.dom.querySelector('.co-located').dataset.coId,api.parseEntries(texts.get(path)).find(e=>e.title==='d_inode').id);
  el.querySelector('.co-k-read').click();await tick();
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
  const next=new api.OutlineTree(text);assert.throws(()=>tree.verifyProtected(next),/跨越/);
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
  assert.equal(api.inspectArchive(saved,ref(4)).declarations.length,0);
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

test('field group round-trip preserves unknown tokens, comments, ID, permalink and transfer',()=>{
  const r=ref(4),v=form(r,'原简注');v.lineNotes.set(4,'行批注');
  const orig=api.archiveEdit(inspect('',4),v,{}).text.replace(' <!-- co-field ',' <!-- co-future xyz --> <!-- co-field ');
  const update=(text,fieldGroup)=>{
    const tree=new api.OutlineTree(text),n=tree.nodes[1];
    return api.applyText(text,tree.edit(n,{...n.entry,fieldGroup,parentId:n.parent.entry.id}));
  };
  const name='并发 / RCU -- > % # [x] 🧪',grouped=update(orig,name);
  assert.equal(api.parseEntries(grouped)[1].fieldGroup,name);
  assert.equal(update(grouped,''),orig);
  const tree=new api.OutlineTree(grouped),n=tree.nodes[1];
  const edit=api.applyText(grouped,tree.edit(n,{...form(r,'修改'),kind:n.entry.kind,title:'序列',parentId:n.parent.entry.id}));
  assert.equal(api.parseEntries(edit)[1].fieldGroup,name);
  const copy=api.planTransfer(new Map([['x.md',grouped],['y.md','']]),{source:'x.md',destination:'y.md',id:n.parent.entry.id,mode:'copy'},()=>undefined);
  assert.equal(api.parseEntries(copy.edits.find(e=>e.path==='y.md').after)[1].fieldGroup,name);
  for(const token of ['<!-- co-fieldset %ZZ -->','<!-- co-fieldset x --> <!-- co-fieldset y -->']){
    const bad=grouped.replace(/<!-- co-fieldset .*? -->/,token);
    assert.throws(()=>update(bad,'new'),/元数据/);
  }
});

test('structure reader groups nonadjacent fields, previews types, restores folds and renames atomically',async t=>{
  const {p,view}=setup(t);
  const previous=Object.getOwnPropertyDescriptor(window,"localStorage"),storage=new Map();
  Object.defineProperty(window,"localStorage",{configurable:true,value:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)}});
  t.after(()=>Object.defineProperty(window,"localStorage",previous));
  const doc=add(add(add('',4,{},'校验目录项').text,6).text,17).text;
  const cm=view(doc),read=()=>p.read(cm,api.parseEntries(cm.state.doc.toString())[0]);
  const q=s=>{const el=document.querySelector(s);assert(el,s+' '+String(warnings.at(-1)));return el};
  const click=async s=>{q(s).click();await tick()};
  const entries=()=>api.parseEntries(cm.state.doc.toString());
  const data=()=>entries().slice(1).map(e=>[e.id,e.ref.url,e.title,e.note]);
  const fieldRows=()=>[...document.querySelectorAll('.co-reader-list .co-field-row')];
  const name=row=>row.querySelector('.co-reader-name>span').textContent;
  const names=()=>fieldRows().map(name);
  const details=field=>fieldRows().find(r=>name(r)===field).querySelector('.co-field-trigger').click();
  const save=async name=>{q('.co-field-group-modal input').value=name;await click('.co-field-group-modal .mod-cta')};
  const assign=async(field,name)=>{details(field);await click('[title="设置分组 dentry.'+field+'"]');await save(name)};
  const original=data();
  read();await tick();
  assert.deepEqual(names(),['d_seq','d_inode','name']);
  assert.match(q('.co-struct-summary').textContent,/3 个字段/);
  assert(!document.querySelector('.co-field-card,.co-field-meta'));
  assert.equal(q('.co-field-row .co-field-summary').textContent,'校验目录项');
  details('d_seq');
  assert.match(q('.co-field-meta').textContent,/seqcount_spinlock_t/);
  details('d_seq');
  assert(!document.querySelector('.co-field-card'));
  const inode=fieldRows()[1];
  assert.equal(inode.querySelector('.co-field-summary').textContent,'const struct inode *');
  inode.dispatchEvent(new window.Event('mouseenter'));
  assert.equal(document.querySelectorAll('.co-field-hover').length,2);
  inode.dispatchEvent(new window.Event('mouseleave'));
  assert.equal(document.querySelectorAll('.co-field-hover').length,0);
  await assign('d_seq','并发');await assign('name','并发');
  const before=cm.state.doc.toString();
  await click('.co-field-modes button:last-child');
  assert.deepEqual(names(),['d_seq','name','d_inode']);
  assert.equal(cm.state.doc.toString(),before);
  assert.match(q('.co-structure-list').textContent,/未分组/);
  await click('[title="重命名分组 并发"]');
  assert.equal(document.querySelectorAll('.co-field-group-modal li').length,2);
  await save('控制 % -- 组');
  assert.deepEqual(data(),original);
  assert.deepEqual(entries().slice(1).map(e=>e.fieldGroup),['控制 % -- 组',undefined,'控制 % -- 组']);
  assert(undo(cm));await tick();assert.equal(cm.state.doc.toString(),before);
  await assign('name','文件');
  assert.deepEqual(data(),original);
  await click('.co-group-heading button');
  assert.deepEqual(names(),['name','d_inode']);
  q('.co-reader-list').scrollTop=42;
  p.reader.close();read();await tick();
  assert.deepEqual(names(),['name','d_inode']);
  assert.equal(q('.co-reader-list').scrollTop,42);
  p.reader.focusField(entries()[1]);await tick();
  assert.equal(+q('.co-reader .co-target').dataset.line,4);
  assert.equal(q('.co-reader-list .is-active').dataset.node,original[0][0]);
  await click('.co-field-modes button:first-child');
  assert.deepEqual(names(),['d_seq','d_inode','name']);
  details('d_seq');await click('.co-field-card .co-source-toggle');
  assert(document.querySelector('.co-reader .co-folded-code'));
  await click('.co-struct-summary>button');
  assert(!document.querySelector('.co-reader .co-folded-code'));
  details('name');await click('[title="设置分组 dentry.name"]');
  cm.dispatch({changes:{from:0,insert:'changed\n'}});
  await save('覆盖');
  assert.match(warnings.at(-1),/已变化/);
  assert.equal(entries()[3].fieldGroup,'文件');
});

const dentryLines=[
  'struct dentry {',
  '  unsigned int d_flags;',
  '  union {',
  '    struct qstr __d_name; /* for use ONLY in fs/dcache.c */',
  '    const struct qstr d_name;',
  '  };',
  '  int a, *b;',
  '  unsigned flag:1;',
  '};'
];
test('anonymous union members belong to dentry, named and conditional unions still need confirmation',()=>{
  const scan=(rows,line)=>api.inspectArchive('',ref(line),rows).declarations.map(d=>[d.name,d.field,d.ref.start,d.ref.end]);
  assert.deepEqual(scan(dentryLines,4),[['dentry','__d_name',4,4]]);
  assert.deepEqual(scan(dentryLines,5),[['dentry','d_name',5,5]]);
  const named=dentryLines.slice();named[5]='  } names;';
  assert.deepEqual(scan(named,4),[]);
  const conditional=dentryLines.slice();conditional.splice(4,0,'#ifdef OPT','int extra;','#endif');
  assert.deepEqual(scan(conditional,4),[]);
  assert.deepEqual(scan(dentryLines,7).map(d=>d[1]),['a','b']);
});

test('inline field action promotes a note or bare member from the reader, undo and ambiguity are safe',async t=>{
  const {p,view}=setup(t);
  host.requestUrl=async()=>({status:200,text:dentryLines.join('\n')});
  const r=ref(2),draft=form(r);
  const first=api.archiveEdit(api.inspectArchive('',r,dentryLines),draft,{});
  const tree=new api.OutlineTree(first.text),root=tree.nodes[0];
  const initial=api.applyText(first.text,tree.edit(root,{...root.entry,parentId:'',lineNotes:new Map([[4,'缓存名'],[8,'位域']])}));
  const cm=view(initial),entries=()=>api.parseEntries(cm.state.doc.toString());
  p.read(cm,entries()[0]);await tick();
  const btn=n=>document.querySelector('.co-reader .co-preview-row[data-line="'+n+'"] .co-field-add');
  assert.equal(btn(1),null);assert.equal(btn(2),null);assert.equal(btn(3),null);
  assert.equal(btn(4)?.textContent,'转为字段');
  assert.equal(btn(5)?.textContent,'＋ 字段');
  const pane=()=>document.querySelector('.co-reader .co-preview-code');
  pane().scrollTop=32;
  btn(4).click();await tick();
  assert.deepEqual(entries().map(e=>e.title),['struct dentry','d_flags','__d_name'],String(warnings.at(-1)));
  assert.equal(entries()[2].note,'缓存名');assert.equal(entries()[2].ref.start,4);
  assert.deepEqual([...entries()[0].lineNotes],[[8,'位域']]);
  assert.equal(btn(4),null);assert.equal(pane().scrollTop,32);
  assert(undo(cm));await tick();assert.equal(cm.state.doc.toString(),initial);
  btn(5).click();await tick();
  assert.equal(entries()[2].title,'d_name');assert.equal(entries()[0].lineNotes.get(4),'缓存名');
  const saved=cm.state.doc.toString();
  btn(7).click();await tick();
  assert.equal(cm.state.doc.toString(),saved);
  const pick=document.querySelector('.co-archive-member');
  assert.match(pick.textContent,/dentry.a/);assert.match(pick.textContent,/dentry.b/);
  pick.value='1';pick.onchange();document.querySelector('.co-modal .mod-cta').click();await tick();
  assert.equal(entries()[3].title,'b');
  btn(8).click();await tick();
  assert(document.querySelector('.co-decl-manual input'));
  assert.equal(entries()[0].lineNotes.get(8),'位域');
});

test('expanded outline offers field actions only on structure lines, preserves scroll and rejects stale choices',async t=>{
  const {view}=setup(t);
  const original=add('',3).text,cm=view(original);
  const q=s=>cm.dom.querySelector(s);
  q('.co-title').click();await tick();
  const btn=n=>q('.co-preview-row[data-line="'+n+'"] .co-field-add');
  assert.equal(btn(11),null);
  assert.equal(q('.co-preview-row[data-line="6"] code').textContent,lines[5]);
  q('.co-preview-code').scrollTop=58;
  btn(6).click();await tick();
  const saved=cm.state.doc.toString();
  assert.equal(api.parseEntries(saved)[1].title,'d_inode');
  assert.equal(q('.co-preview-code').scrollTop,58);
  assert.equal(btn(5),null);assert.equal(btn(6),null);
  btn(7).click();await tick();
  const picker=document.querySelector('.co-archive-member');
  picker.value='0';picker.onchange();
  cm.dispatch({changes:{from:0,insert:'修改\n'}});
  document.querySelector('.co-modal .mod-cta').click();await tick();
  assert.equal(cm.state.doc.toString(),'修改\n'+saved);
  assert.match(warnings.at(-1),/已变化/);
});

const modal=sel=>document.querySelector('.co-modal '+sel);
function addField(name,type='',range='',note=''){
  modal('.co-add-field').click();
  const row=modal('.co-field-draft:last-child');
  for(const [i,value] of [name,type,range,note].entries())row.querySelectorAll('input')[i].value=value;
  return row;
}
function chooseStructure(){
  const type=modal('.co-type');
  type.value='struct';type.dispatchEvent(new window.Event('change'));
  assert.equal(type.selectedOptions[0].textContent,'数据结构');
  assert(!modal('.co-structure-editor').hidden);
}
test('data structure form creates linked fields in one undo, and edits their types without changing IDs',async t=>{
  const {p,view}=setup(t),path='Code/linux/include/linux/dcache.h.md';await p.app.vault.create(path,'');const v=view('',path);
  const tree=()=>new api.OutlineTree(v.state.doc.toString());
  p.add(v,undefined,ref('3-L18').url);await tick();
  chooseStructure();
  assert.match(document.querySelectorAll('.co-modal input')[1].value,/dentry/);
  addField('d_seq','seqcount_t','4','保护目录项');
  addField('inner.hidden','Map<K, V> -- 数据','9','手动字段');
  addField('name');
  addField('discard').querySelector('button').click();
  modal('.mod-cta').click();await tick();
  const [root,seq,inner,name]=tree().nodes;
  assert.equal(tree().nodes.length,4,String(warnings.at(-1)));
  assert.equal(root.entry.kind,'struct');
  assert.equal(root.entry.style.icon,'boxes');
  assert.equal(seq.parent,root);
  assert.equal(seq.entry.note,'保护目录项');
  assert.equal(inner.entry.fieldType,'Map<K, V> -- 数据');
  assert.equal(name.entry.ref.url,root.entry.ref.url);
  assert.equal(document.querySelector('.co-outline-field-type').textContent,'seqcount_t');
  const indexed=api.indexedEntries('Sample.md',tree().text);
  assert.equal(api.sourceMatches(indexed,ref(14),'find').matches[0].entry.id,root.entry.id);
  assert.equal(api.inspectArchive(tree().text,ref(14)).stored.length,0);
  assert.equal(api.searchNodes(indexed,'dentry.inner.hidden Map<K,')[0].entry.id,inner.entry.id);
  assert.equal(api.fieldChoices(indexed,indexed[0],'dentry.d_seq',()=>undefined)[0].entry.id,seq.entry.id);
  const text=tree().text;
  assert(undo(v));assert.equal(tree().text,'');
  v.dispatch({changes:{from:0,insert:text}});await tick();
  p.edit(v,tree().byId.get(seq.entry.id).entry);
  assert.equal(modal('.co-field-type').value,'seqcount_t');
  modal('.co-field-type').value='custom_t';modal('.mod-cta').click();await tick();
  assert.equal(tree().byId.get(seq.entry.id).entry.fieldType,'custom_t');
  assert.equal(document.querySelector('.co-outline-field-type').textContent,'custom_t');
  p.edit(v,tree().byId.get(root.entry.id).entry);
  const row=addField('d_seq');
  modal('.mod-cta').click();assert.match(warnings.at(-1),/重复/);
  row.querySelector('.co-field-name').value='d_inode';
  row.querySelector('.co-field-range').value='5-6';
  modal('.mod-cta').click();await tick();
  assert.equal(tree().nodes.length,5,String(warnings.at(-1)));
  assert.equal(tree().byId.get(seq.entry.id).entry.note,'保护目录项');
  assert.match(tree().text,/co-field dentry.d_inode 5 6/);
});
test('convert a nested node, validate fields before writing, promote another line and preserve metadata',async t=>{
  const orig='- [root]('+ref('1-L21').url+') ^co-root\n  - [目录项]('+ref('3-L18').url+') <!-- co-future x --> ^co-child';
  const {p,view}=setup(t),v=view(orig);
  const tree=()=>new api.OutlineTree(v.state.doc.toString());
  p.edit(v,tree().nodes[1].entry);chooseStructure();
  modal('.co-struct-name').value='dentry';
  const first=addField('a','','7'),second=addField('a','','7');
  const save=()=>modal('.mod-cta').click();
  save();assert.match(warnings.at(-1),/重复/);
  second.querySelector('.co-field-name').value='b';
  first.querySelector('.co-field-range').value='99';
  save();assert.match(warnings.at(-1),/范围/);
  first.querySelector('.co-field-range').value='7';
  assert.equal(tree().text,orig);
  save();await tick();
  assert.match(tree().text,/co-future x/);
  assert.equal(tree().nodes.length,4,String(warnings.at(-1)));
  p.order(v,tree().nodes[1].entry,{type:'field',line:4});await tick();
  assert.equal(tree().nodes[2].entry.title,'d_seq',String(warnings.at(-1)));
  assert.equal(tree().nodes[2].parent.entry.id,'co-child');
  p.edit(v,tree().nodes[1].entry);save();await tick();
  assert(!modal('.co-type-row'),String(warnings.at(-1)));
  assert.equal(tree().nodes.length,5);
});
test('archive a structure and add fields to both new and legacy declarations',async t=>{
  const {p,texts}=setup(t);
  const path='Code/linux/include/linux/dcache.h.md';
  const open=async()=>{p.archiveOnly(undefined,{ref:ref(3)});await tick()};
  const save=async()=>{modal('.mod-cta').click();await tick()};
  await open();
  assert(!modal('.co-structure-editor').hidden);
  addField('d_seq','seqcount_t','4');await save();
  const saved=texts.get(path);
  assert.match(saved,/co-type struct/);
  assert.match(saved,/co-field dentry.d_seq 4 4/);
  const legacy=saved.replace('co-type struct','co-type block');
  texts.set(path,legacy);
  await open();addField('d_seq');await save();
  assert.match(warnings.at(-1),/重复/);assert.equal(texts.get(path),legacy);
  modal('.co-field-name').value='d_inode';
  modal('.co-field-range').value='5-6';await save();
  assert.match(texts.get(path),/co-field dentry.d_inode 5 6/);
  assert.equal(api.parseEntries(texts.get(path)).length,3);
});
test('quick structure selection opens the field form before writing and supports cancel and undo',async t=>{
  const orig='- [header]('+ref('1-L21').url+') ^co-header';
  const {p,view}=setup(t),path='Code/linux/include/linux/dcache.h.md';await p.app.vault.create(path,orig);const v=view(orig,path);
  const click=sel=>v.dom.querySelector(sel).click();
  click('.co-title');await tick();
  const start=()=>{
    click('[data-line="3"] .co-preview-number');
    v.dom.querySelector('[data-line="18"] .co-preview-number')
      .dispatchEvent(new window.MouseEvent('click',{bubbles:true,shiftKey:true}));
    click('.co-struct');
    assert.equal(v.dom.querySelector('.co-quick-title').value,'dentry');
    click('.co-quick-save');
    assert.equal(modal('.co-type').value,'struct');
    addField('d_seq','Counter','4');
    assert.equal(v.state.doc.toString(),orig);
  };
  start();modal('.co-form-actions button').click();await tick();
  start();await tick();modal('.mod-cta').click();await tick();
  const saved=new api.OutlineTree(v.state.doc.toString());
  assert.equal(saved.nodes.length,3,String(warnings.at(-1)));
  assert.equal(saved.nodes[1].entry.ref.url,ref('3-L18').url);
  assert.equal(saved.nodes[2].entry.fieldType,'Counter');
  assert(undo(v));assert.equal(v.state.doc.toString(),orig);
});

const inodeDefinition=(id='co-inode',sha='a')=>'- [索引节点]('+ref('1-L2',sha).url+') <!-- co-type struct --> <!-- co-decl struct inode 1 2 --> ^'+id;
const inodeField=()=>add('',6).text;
const typedField=type=>inodeField().replace('<!-- co-field ', '<!-- co-datatype '+encodeURIComponent(type)+' --> <!-- co-field ');
async function jump(selector){
  const button=document.querySelector(selector);
  assert(button,selector+' '+warnings.at(-1));
  button.click();await tick();await tick();
}
test('click an inferred pointer type across notes, return to its field, and follow again without writes',async t=>{
  const {p,files,view}=setup(t);
  const source=inodeField(),target=inodeDefinition(),other='Definitions.md';
  files.set(other,{path:other,extension:'md',stat:{mtime:1,size:target.length}});
  const v=view(source),dest=view(target,other);
  p.read(v,api.parseEntries(source)[0]);await tick();
  const type='.co-reader .co-field-meta .co-type-jump';
  await jump('.co-field-row .co-field-trigger');
  assert.equal(document.querySelector(type).textContent,'const struct inode *');
  await jump(type);
  assert.equal(p.reader.view,dest);
  assert.equal(p.reader.root.id,'co-inode');
  await jump('.co-reader [title="后退"]');
  assert.equal(p.reader.view,v);
  assert.equal(p.reader.currentEntry().id,api.parseEntries(source)[1].id);
  await jump('.co-field-row .co-field-trigger');
  assert.equal(document.querySelectorAll('.co-reader .co-target').length,2);
  await jump(type);
  assert.equal(p.reader.view,dest);
  assert.equal(v.state.doc.toString(),source);assert.equal(dest.state.doc.toString(),target);
});
test('outline type jumps match declaration names at the same revision, ignoring aliases and other commits',async t=>{
  const {p,view}=setup(t);
  const source=[typedField('const struct inode **[4]'),inodeDefinition(),inodeDefinition('co-old','b'),
    inodeDefinition('co-decoy').replace('struct inode','struct different').replace('索引节点','inode')].join('\n\n');
  const v=view(source);
  await jump('.co-entry .co-outline-field-type');
  assert.equal(p.reader.root.id,'co-inode');
  await jump('.co-reader .co-crumb');
  assert.equal(p.reader.currentEntry().title,'d_inode');
  assert.equal(v.state.doc.toString(),source);
});
test('ambiguous type jumps require a choice and reject a re-bound declaration while the picker is open',async t=>{
  const {p,view}=setup(t);
  const source=[typedField('inode'),inodeDefinition(),inodeDefinition('co-second')].join('\n\n');
  const v=view(source);
  await jump('.co-entry .co-type-jump');
  assert.equal(document.querySelectorAll('.co-index-result').length,2);
  assert(!p.reader);
  const at=source.lastIndexOf('struct inode');
  v.dispatch({changes:{from:at,to:at+12,insert:'struct other'}});
  await jump('.co-index-result:last-child');
  assert.match(warnings.at(-1),/变化/);assert(!p.reader);
});
test('existing pointer relation disambiguates two definitions and a broken target never silently rebinds',async t=>{
  const {p,view}=setup(t);
  const text=[typedField('struct inode *'),inodeDefinition(),inodeDefinition('co-second')].join('\n\n');
  const tree=new api.OutlineTree(text),field=tree.nodes[1];
  const [,node,,target]=api.indexedEntries('Sample.md',text);
  const detail=api.editRelation(node,undefined,{target,link:'#^co-second',input:{kind:'指针',line:5,condition:'指向索引节点'}});
  const source=api.applyText(text,tree.edit(field,{...node.entry,detail,parentId:field.parent.entry.id}));
  const v=view(source);
  await jump('.co-entry .co-type-jump');
  assert.equal(p.reader.root.id,'co-second');
  p.reader.close();
  v.dispatch({changes:{from:source.lastIndexOf('\n\n'),to:source.length,insert:''}});
  await jump('.co-entry .co-type-jump');
  assert.match(warnings.at(-1),/指针关系已失效/);assert(!p.reader);
});
test('an unarchived definition in the same C file opens a read-only source preview',async t=>{
  const {p,view}=setup(t);
  const source=inodeField(),v=view(source);
  host.requestUrl=async()=>({status:200,text:[...lines,'struct inode {','  int id;','};'].join('\n')});
  await jump('.co-entry .co-type-jump');
  assert.match(document.querySelector('.co-proof h3').textContent,/inode/);
  assert(document.querySelector('.co-proof [data-line="23"]'));
  assert(!p.reader);assert.equal(v.state.doc.toString(),source);
});
test('unknown typedef allows an explicit same-commit choice, self pointers stay in the current reader',async t=>{
  const {p,view}=setup(t);
  const source=[typedField('inode_alias_t *'),inodeDefinition(),inodeDefinition('co-old','b')].join('\n\n');
  const v=view(source);
  await jump('.co-entry .co-type-jump');
  assert(!p.reader);
  const input=modal('.co-index-search');
  assert.equal(input.value,'inode_alias_t');
  input.value='inode';input.dispatchEvent(new window.Event('input'));
  assert.equal(document.querySelectorAll('.co-index-result').length,1);
  await jump('.co-index-result');
  assert.equal(p.reader.root.id,'co-inode');
  p.reader.close();
  const self=typedField('struct dentry *');
  v.dispatch({changes:{from:0,to:v.state.doc.length,insert:self}});
  p.read(v,api.parseEntries(self)[0]);await tick();
  const reader=p.reader;
  await jump('.co-field-row .co-field-trigger');
  await jump('.co-reader .co-type-jump');
  assert.equal(p.reader,reader);
  assert.equal(reader.currentEntry().title,'struct dentry');
  assert(!document.querySelector('.co-crumb'));
});

test("split a struct with its fields, status and block references intact",()=>{
  const snapshot=add("",6);
  const [entry,field]=api.parseEntries(snapshot.text);
  const raw=snapshot.text.slice(entry.from).trimEnd().replace(" ^"+entry.id," <!-- co-status todo --> ^"+entry.id);
  const link="[[#^"+field.id+"|字段]]";
  const text=["<!-- code-outline format=1 -->","## caller","- [caller]("+ref("1-L20").url+") ^co-caller",
    raw.replace(/^/gm,"  "),"",link].join("\n");
  const tree=new api.OutlineTree(text);
  assert.throws(()=>tree.splitOutline(field.id,""),/字段/);
  const result=new api.OutlineTree(api.applyText(text,tree.splitOutline(entry.id,"")));
  tree.verifyProtected(result);
  assert.equal(result.byId.get(field.id).parent.entry.id,entry.id);
  assert.equal(result.byId.get(entry.id).entry.status,"todo");
  assert(result.text.endsWith("## struct dentry\n"+raw+"\n\n"+link));
});

test('field shortcut ranks the Rust definition, filters live, saves and follows it instead of the L126 field',async t=>{
  const {p,view}=setup(t);
  const base='https://github.com/org/kata/blob/'+'c9756346'.repeat(5)+'/src/tools/kata-ctl/src/args.rs#L';
  const def='- [子命令]('+base+'130-L139) <!-- co-type struct --> <!-- co-decl struct FactorySubCommand 130 139 --> ^co-enum';
  const text=[
    '- [FactoryArgs]('+base+'112-L127) <!-- co-type struct --> <!-- co-decl struct FactoryArgs 112 127 --> ^co-args',
    '  - [FactorySubCommand]('+base+'126) <!-- co-type block --> <!-- co-field FactoryArgs.command 126 126 --> ^co-command',
    '',def,'',def.replace('co-enum','co-old').replace('c9756346','bcafed00'),
    '','- [FactorySubCommand]('+base+'126) ^co-ordinary',
  ].join('\n');
  const v=view(text,'Code/factory_ops.rs.md');
  await jump('.co-entry .co-link-type');
  const modal=document.querySelector('.co-relations');
  const rows=()=>[...modal.querySelectorAll('.co-quick-pick')];
  const query=modal.querySelector('input[type=search]');
  const search=text=>{query.value=text;query.dispatchEvent(new window.Event('input'));};
  assert.equal(modal.querySelector('.co-relation-kind').value,'内嵌');
  assert.equal(rows().length,1);
  assert.match(rows()[0].textContent,/FactorySubCommand.*args.rs.*L130/);
  search('fac');assert.equal(rows().length,2);
  assert.match(rows()[0].textContent,/FactorySubCommand/);
  rows()[0].click();
  search('missing');
  assert.equal(rows().length,0);
  assert.match(modal.textContent,/没有匹配/);
  modal.querySelector('.mod-cta').click();await tick();
  assert.equal(v.state.doc.toString(),text);
  search('FactorySubCommand');
  assert.equal(rows().length,1);
  rows()[0].click();await jump('.co-relations .mod-cta');
  const saved=api.parseEntries(v.state.doc.toString())[1];
  const [relation]=api.relations(saved.detail);
  assert.equal(relation?.link,'#^co-enum',String(warnings.at(-1)));
  assert.equal(relation.line,126);assert.equal(relation.kind,'内嵌');
  assert.equal(v.dom.querySelector('.co-link-type').textContent,'类型关系');
  await jump('.co-entry .co-type-jump');
  assert.equal(p.reader.root.id,'co-enum');
});
test('reader passes pointer type, separates duplicate definitions, and edits the selected link',async t=>{
  const {p,view}=setup(t);
  const text=[inodeField(),inodeDefinition(),inodeDefinition('co-other').replace('dcache.h','other.h')].join('\n\n');
  const v=view(text);
  p.read(v,api.parseEntries(text)[0]);await tick();
  await jump('.co-field-row .co-field-trigger');
  await jump('.co-reader .co-link-type');
  assert.equal(document.querySelector('.co-relation-kind').value,'指针');
  const choices=document.querySelectorAll('.co-relations .co-quick-pick');
  assert.equal(choices.length,2);
  assert.match(choices[1].textContent,/other.h/);
  choices[1].click();await jump('.co-relations .mod-cta');
  const read=()=>api.relations(api.parseEntries(v.state.doc.toString())[1].detail);
  assert.equal(read()[0]?.link,'#^co-other',String(warnings.at(-1)));
  await jump('.co-field-row .co-field-trigger');
  await jump('.co-reader .co-link-type');
  const edit=[...document.querySelectorAll('.co-map-out button')].find(b=>b.textContent==='编辑');
  edit.click();
  assert.match(document.querySelector('.co-relations [aria-pressed=true]').textContent,/other.h/);
  const input=document.querySelector('.co-relations input[type=search]');
  input.value='dcache.h';input.dispatchEvent(new window.Event('input'));
  await jump('.co-relations .co-quick-pick');
  await jump('.co-relations .mod-cta');
  assert.deepEqual(read().map(r=>r.link),['#^co-inode']);
});
test('relation search shows more than a page, filters condition implementations and excludes the source',async t=>{
  const {p,view}=setup(t);
  const text=['- [site]('+ref(9).url+') <!-- co-type call --> ^co-site',
    ...Array.from({length:12},(_,i)=>'- [impl_'+i+']('+ref(i+1).url+') <!-- co-type function --> ^co-impl-'+i),
    '- [helper]('+ref(4).url+') ^co-helper'].join('\n\n');
  const v=view(text);
  p.relations(v,api.parseEntries(text)[0]);await tick();
  const m=document.querySelector('.co-relations'),rows=()=>m.querySelectorAll('.co-quick-pick');
  assert.equal(rows().length,5);
  m.querySelector('.co-relation-more').click();
  assert.equal(rows().length,12);
  const q=m.querySelector('input[type=search]');
  q.value='impl_11';q.dispatchEvent(new window.Event('input'));
  assert.equal(rows().length,1);
  rows()[0].click();
  assert.equal(m.querySelector('.mod-cta').disabled,false);
  const kind=m.querySelector('.co-relation-kind');
  kind.value='依赖';kind.dispatchEvent(new window.Event('change'));
  assert.equal(m.querySelector('.mod-cta').disabled,true);
  q.value='site';q.dispatchEvent(new window.Event('input'));
  assert.equal(rows().length,0);
  q.value='helper';q.dispatchEvent(new window.Event('input'));
  assert.equal(rows().length,1);
  assert.equal(v.state.doc.toString(),text);
});
