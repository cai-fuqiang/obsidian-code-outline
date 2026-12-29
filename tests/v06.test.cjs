const test=require('node:test'),assert=require('node:assert/strict');
const {api,host,mount,tick,window,undo,warnings}=require('./host.cjs');
const sha='a'.repeat(40),next='b'.repeat(40),base='https://github.com/torvalds/linux/blob/'+sha+'/fs/namei.c#L';
const oldLines=['// before','int lookup_fast(void)','{','    int x = 1;','    if (x) {','        probe();','    }','    return x;','}','after'];
const newLines=['// insert before','// before','int lookup_fast(void)','{','    int x = 2;','    if (x) {','        probe();','    }','    return x;','}','after'];
const oldRef=api.parseRef(base+'2-L9'),newRef=api.parseRef(base.replace(sha,next)+'3-L10');
const doc=[
  '<!-- code-outline format=1 -->','## Read lookup',
  '- [lookup_fast()]('+oldRef.url+') root <!-- co-type function --> <!-- co-status done --> <!-- co-extra preserved --> ^co-root',
  '  <!-- co-detail -->','  detailed [[VFS]]','  <!-- /co-detail -->',
  '  - [L4]('+base+'4) 💬 changed annotation',
  '  - [L8]('+base+'8) 💬 return annotation',
  '  - [if]('+base+'5-L7) branch <!-- co-type flow --> ^co-child',
  '    - [L6]('+base+'6) 💬 probe call',
  '  - [other]('+base+'3) other ^co-other',
  '', 'Unrelated text.'
].join('\n');
const q=(s,r=document)=>{const e=r.querySelector(s);assert(e,s);return e;};
const change=(el,value)=>{el.value=value;el.dispatchEvent(new window.Event('input'));};
test('version target is immutable same-repo GitHub SHA, diff and conservative mappings',()=>{
  assert.equal(api.versionTarget(oldRef,next).ref.sha,next);
  assert.throws(()=>api.versionTarget(oldRef,'master'),/SHA/);
  assert.throws(()=>api.versionTarget(oldRef,newRef.url.replace('torvalds','another')),/同一仓库/);
  assert.throws(()=>api.versionTarget(oldRef,sha),/不同提交/);
  assert.deepEqual(api.versionCandidates(oldRef,newRef,oldLines,newLines,'lookup_fast()').map(x=>[x.start,x.end]),[[3,10]]);
  const diff=api.versionDiff(oldRef,newRef,oldLines,newLines);
  assert.deepEqual(diff.rows.filter(x=>x.kind!=='same').map(x=>[x.kind,x.text]),[['remove','    int x = 1;'],['add','    int x = 2;']]);
  assert.equal(api.mapLine(4,oldLines,newLines,oldRef,newRef).kind,'changed');
  assert.equal(api.mapLine(2,['a','gone','b'],['a','b'],{start:1,end:3},{start:1,end:2}).kind,'deleted');
  assert.equal(api.mapLine(8,oldLines,newLines,oldRef,newRef).line,9);
  assert.equal(api.mapLine(2,['a','repeat','b','repeat','a'],['a','repeat','b','repeat','a'],{start:1,end:5},{start:1,end:5}).line,2);
  assert.equal(api.mapLine(1,['repeat','repeat'],['repeat','repeat','repeat'],{start:1,end:2},{start:1,end:3}).kind,'ambiguous');
});
test('migration previews, requires explicit changed-line decision, preserves old subtree and undo',async t=>{
  host.requestUrl=async({url})=>({status:200,text:(url.includes(next)?newLines:oldLines).join('\n')});
  const p=new api.Plugin();p.onload();
  const v=mount(doc,p.extension);p.active={editor:{cm:v},getMode:()=> 'source'};
  t.after(()=>{p.onunload();v.destroy();document.querySelectorAll('.co-modal,.co-reader').forEach(e=>e.remove());});
  q('[data-co-id="co-root"] .co-version').click();
  change(q('.co-version-target'),next);q('.co-version-load').click();await tick();
  assert.equal(q('.co-version-range').value,'3-10');
  assert.equal(q('.co-version-diff .co-diff-remove code').textContent,'    int x = 1;');
  assert.equal(q('.co-version-diff .co-diff-add code').textContent,'    int x = 2;');
  const confirm=q('.co-version-confirm');
  assert(confirm.disabled);assert.equal(v.state.doc.toString(),doc);
  change(q('[aria-label="lookup_fast() L4 新行号"]'),'5');assert(!confirm.disabled);
  confirm.click();await tick();
  assert(!document.querySelector('.co-version-modal'),warnings.at(-1));
  const text=v.state.doc.toString(),tree=new api.OutlineTree(text);
  assert(text.startsWith(doc));assert.equal(tree.nodes.length,6);
  const [root,child,other]=tree.nodes.slice(3);
  assert.equal(root.entry.ref.url,newRef.url);assert.equal(root.entry.status,'todo');
  assert.equal(root.entry.detail,'detailed [[VFS]]');assert.deepEqual(root.entry.unknownMetadata,['<!-- co-extra preserved -->']);
  assert.equal(root.entry.lineNotes.get(5),'changed annotation');assert.equal(root.entry.lineNotes.get(9),'return annotation');
  assert.equal(child.parent,root);assert.equal(child.entry.ref.start,6);assert.equal(child.entry.lineNotes.get(7),'probe call');
  assert.equal(other.parent,root);assert.equal(other.entry.ref.sha,next);
  assert(!['co-root','co-child','co-other'].includes(root.entry.id));
  assert(undo(v));assert.equal(v.state.doc.toString(),doc);
});
test('Rust methods, lifetimes, multiline signatures, comments, raw strings and flow',()=>{
  const lines=[
    'impl Device {',
    "    pub fn run<'a>(",
    "        &'a self,",
    '    ) -> Result<()> {',
    '        let text = r#"not } or {"#;',
    '        /* nested /* } */ comment */',
    '        let c = \'}\';',
    '        if ready {',
    '            work();',
    '        }',
    '        match state {',
    '            State::Ready => {',
    '                work();',
    '            }',
    '            _ => (),',
    '        }',
    '        loop {',
    '            break;',
    '        }',
    '    }',
    '}',
    'trait Worker {',
    '    fn run(&self) {',
    '        work();',
    '    }',
    '}'
  ];
  const scan=api.scanRust(lines);
  assert.equal(scan.functionAt(9)?.name,'run');assert.equal(scan.functionAt(9)?.start,2);assert.equal(scan.functionAt(9)?.close.line,20);
  assert.deepEqual(api.localFunctions(lines,'run','src/device.rs'),[{start:2,end:20},{start:23,end:25}]);
  assert.equal(api.flowAt(lines,8,'src/device.rs').end,10);
  assert.equal(api.flowAt(lines,11,'src/device.rs').end,16);
  assert.equal(api.flowAt(lines,12,'src/device.rs').end,14);
  assert.equal(api.flowAt(lines,17,'src/device.rs').end,19);
  assert.equal(scan.blockAt(9,9).close.line,10);
});

test('migration is read-only until confirmed and refuses stale note, explicit skip keeps original',async t=>{
  host.requestUrl=async({url})=>({status:200,text:(url.includes(next)?newLines:oldLines).join('\n')});
  const p=new api.Plugin();p.onload();
  const v=mount(doc,p.extension);p.active={editor:{cm:v},getMode:()=> 'source'};
  t.after(()=>{p.onunload();v.destroy();document.querySelectorAll('.co-modal,.co-reader').forEach(e=>e.remove());});
  async function open(){
    q('[data-co-id="co-root"] .co-version').click();
    change(q('.co-version-target'),newRef.url);q('.co-version-load').click();await tick();
    change(q('[aria-label="lookup_fast() L4 新行号"]'),'-');
    assert(!q('.co-version-confirm').disabled);
  }
  await open();
  v.dispatch({changes:{from:doc.length,insert:'\nChanged concurrently.'}});
  q('.co-version-confirm').click();
  assert.match(warnings.at(-1),/笔记已变化/);
  assert.equal(api.parseEntries(v.state.doc.toString()).length,3);
  // Close the stale preview and open it again on current text.
  q('.co-version-cancel').click();
  await open();
  const before=v.state.doc.toString();
  q('.co-version-confirm').click();await tick();
  const entries=api.parseEntries(v.state.doc.toString());
  assert.equal(entries.length,6);assert(v.state.doc.toString().startsWith(before));
  assert.equal(entries[0].lineNotes.get(4),'changed annotation');
  assert.equal(entries[3].lineNotes.size,1);assert.equal(entries[3].lineNotes.get(9),'return annotation');
});

test('Rust ignores macro token trees, avoids suggesting adjacent else and supports manual fallback',()=>{
  const lines=['macro_rules! generated {','  () => {','    fn bogus() { work(); }','  };','}',
    'fn run() {','    if x {','        a();','    } else {','        b();','    }','}'];
  assert.deepEqual(api.localFunctions(lines,'bogus','foo.rs'),[]);
  assert.equal(api.flowAt(lines,7,'foo.rs'),undefined);
  assert.equal(api.scanRust(lines).functionAt(10).name,'run');
});

test('Rust complete function selection is available in the real preview controls',async t=>{
  const url=base.replace('fs/namei.c','src/device.rs');
  host.requestUrl=async()=>({status:200,text:['impl Device {','    fn run(&self) {','        if ready {','            work();','        }','    }','}'].join('\n')});
  const p=new api.Plugin();p.onload();const v=require('./host.cjs').archiveEditor(p,'',url+4);p.active={editor:{cm:v},getMode:()=> 'source'};
  t.after(()=>{p.onunload();v.destroy();document.querySelectorAll('.co-modal,.co-reader').forEach(e=>e.remove());});
  const paste=new window.Event('paste',{bubbles:true,cancelable:true});paste.clipboardData={getData:()=>url+'4'};
  v.contentDOM.dispatchEvent(paste);await tick();
  q('.co-select-function').click();await tick();
  assert.equal(q('.co-modal input').value,url+'2-L6');
  q('.co-modal .mod-cta').click();await tick();
  assert.equal(api.parseEntries(v.state.doc.toString())[0].ref.end,6);
  q('.co-title').click();await tick();
  assert(q('[title="选择代码块，再点扩大"]'));
});
