const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {api,host,window,warnings,mount,undo,redo,tick}=require('./host.cjs');
const sample=fs.readFileSync('examples/VFS-Path-Walk.md','utf8');
const initial=new api.OutlineTree(sample);
const url=initial.nodes[11].entry.ref.url;
const q=(s,base=document)=>base.querySelector(s);
const click=(s,base)=>{const el=q(s,base);assert(el,s);el.click()};
const find=(title,el=document)=>{const b=Array.from(el.querySelectorAll('button')).find(b=>b.textContent===title);assert(b,title);b.click()};
function type(el,str){el.value=str;el.dispatchEvent(new window.Event("input",{bubbles:true}))}
function parent(id){const select=q('.co-modal select');select.value=id;assert.equal(select.value,id);select.dispatchEvent(new window.Event('change'))}
function create(t,doc=sample){
 host.requestUrl=async()=>({status:200,text:Array.from({length:2500},(_,i)=>'code line '+(i+1)).join('\n')});
 const p=new api.Plugin();p.onload();const v=mount(doc,p.extension);t.after(()=>{v.destroy();p.onunload();document.querySelectorAll('.co-modal').forEach(d=>d.remove())});
 const row=n=>q('[data-co-id="co-'+n+'"]',v.dom);
 const act=(n,label)=>click('[title="'+label+'"]',row(n));
 const text=()=>v.state.doc.toString();
 const tree=()=>new api.OutlineTree(text());
 const node=id=>tree().byId.get('co-'+id);
 return {p,v,row,act,text,tree,node}
}
function fill(title){const [link,name]=document.querySelectorAll('.co-modal input[type=text]');type(link,url);type(name,title)}
const save=()=>click('.co-modal .mod-cta');
test('row + previews archive without choosing a free parent',async t=>{
 const {act,text}=create(t);
 act(1011,'添加源码');fill('first');
 assert.equal(q('.co-archive-mode').value,'archive');
 find('取消');assert.equal(text(),sample);
});
test('parent changes reject unrelated ranges and descendants without losing data',t=>{
 const {act,text,node}=create(t);
 act(1011,'编辑节点');
 for(const id of [1011,1012,1013,1014,1015])assert(!q('option[value="co-'+id+'"]'));
 parent('co-1005');save();assert.equal(text(),sample);
 assert.equal(node(1011).count,4);assert.match(warnings.at(-1),/跨越/);
});
test('legal reparent preserves the subtree and supports undo and redo',t=>{
 const doc=sample.replace('#L2059)', '#L1600-L2500)');
 const {act,node,v,text}=create(t,doc);
 act(1005,'编辑节点');parent('co-1017');save();assert.equal(node(1005).parent.entry.id,'co-1017');
 assert.equal(node(1008).parent.entry.id,'co-1005');
 const moved=text();assert(undo(v));assert.equal(text(),doc);assert(redo(v));assert.equal(text(),moved);
});
test('delete only promotes direct children; subtree deletion, cancellation, undo and redo',t=>{
 const sample=initial.text.replace('#L2036-L2060)', '#L1600-L2060)');
 const {act,node,v,tree,text}=create(t,sample);
 act(1011,'删除节点');assert(!q('.co-delete-choice input').checked);find('取消');assert.equal(text(),sample);
 act(1011,'删除节点');click('.co-confirm-delete');assert(!node(1011));assert.equal(node(1012).parent.entry.id,'co-1009');assert.equal(tree().nodes.length,18);
 assert(undo(v));assert.equal(text(),sample);act(1011,'编辑节点');click('.co-danger-link');click('.co-delete-choice input');
 assert.match(q('.co-confirm-delete').textContent,/5/);click('.co-confirm-delete');assert.equal(tree().nodes.length,14);assert(!node(1015));
 assert(undo(v));assert.equal(text(),sample);assert(redo(v));assert(!node(1011))
});
test('deleting final leaf and single node, stale confirmation and mixed-content boundaries',t=>{
 const {act,v,text}=create(t,sample.trimEnd());
 act(1018,'删除节点');click('.co-confirm-delete');assert(!text().includes('^co-1018'));assert(undo(v));
 act(1018,'删除节点');v.dispatch({changes:{from:0,insert:'edit\n'}});click('.co-confirm-delete');assert.match(warnings.at(-1),/变化/);assert(text().includes('^co-1018'));find('取消');
 const one=sample.split('\n')[2];v.dispatch({changes:{from:0,to:v.state.doc.length,insert:one+'\n  - [ ] keep me'}});
 act(1001,'删除节点');click('.co-confirm-delete');assert.match(warnings.at(-1),/混排/);assert(text().includes('keep me'));find('取消');
 v.dispatch({changes:{from:0,to:v.state.doc.length,insert:one}});act(1001,'删除节点');click('.co-confirm-delete');assert.equal(text(),'');assert(undo(v));assert.equal(text(),one)
});
test('inline note persists, does not enter details, survives moving, undo/redo and explicit deletion',async t=>{
 const {act,row,node,v,text}=create(t);
 click('.co-title',row(1012));await tick();const at=()=>row(1012);
 click('[aria-label="添加行批注，第 1669 行"]',at());const input=q('.co-line-input');type(input,'只有 unlazy 失败才重试 [[RCU]]');
 input.dispatchEvent(new window.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
 await tick();assert.equal(node(1012).entry.lineNotes.get(1669),'只有 unlazy 失败才重试 [[RCU]]');
 assert(text().includes('#L1669) 💬 只有'));assert.equal(q('.co-line-note-text').textContent,'只有 unlazy 失败才重试 [[RCU]]');
 click('.co-title',at());click('[title="显示详情"]',v.dom);assert(!v.dom.textContent.includes('只有 unlazy'));
 act(1011,'编辑节点');parent('co-1005');save();assert.equal(node(1012).entry.lineNotes.size,2);
 click('.co-title',at());await tick();click('.co-line-note-text');type(q('.co-line-input'),'修改批注');find('保存批注',q('.co-line-controls'));await tick();
 assert.equal(node(1012).entry.lineNotes.get(1669),'修改批注');
 click('.co-line-note-text');find('删除',q('.co-line-controls'));find('确认删除',q('.co-line-controls'));
 assert(!node(1012).entry.lineNotes.has(1669));assert(undo(v));assert.equal(node(1012).entry.lineNotes.get(1669),'修改批注');assert(redo(v));assert(!node(1012).entry.lineNotes.has(1669))
});
test('modal line annotations commit with node and cannot be silently retargeted',async t=>{
 const {act,node,text}=create(t);
 act(1012,'编辑节点');await tick();
 click('[aria-label="添加行批注，第 1668 行"]');type(q('.co-line-input'),'a note');find('保存批注',q('.co-line-controls'));
 assert.equal(text(),sample);save();assert.equal(node(1012).entry.lineNotes.get(1668),'a note');
 act(1012,'编辑节点');type(q('.co-modal input'),url.replace('namei.c','other.c'));save();assert(q('.co-modal'));assert.match(warnings.at(-1),/行批注/);assert.equal(node(1012).entry.ref.url,url);
 find('取消',q('.co-form-actions'))
});
test('long snippet preserves scroll and context after save; one line belongs to one node only',async t=>{
 const {row,node}=create(t);const lookup=()=>row(1011);
 click('.co-title',lookup());await tick();
 click('[title="上下文选项"]',lookup());click('.co-context button',lookup());
 assert.equal(q('.co-preview-number',lookup()).textContent,'1646');
 const code=q('.co-preview-code',lookup());code.scrollTop=235;code.scrollLeft=32;
 click('[data-line="1690"] .co-line-add',lookup());type(q('.co-line-input'),'compare branches');find('保存批注',q('.co-line-controls'));await tick();
 assert.equal(q('.co-preview-code',lookup()).scrollTop,235);assert.equal(q('.co-preview-code',lookup()).scrollLeft,32);
 assert.equal(q('.co-preview-number',lookup()).textContent,'1646');
 assert.equal(node(1011).entry.lineNotes.get(1690),'compare branches');
 assert(!node(1015).entry.lineNotes.has(1690))
});
test('reparent matrix verifies every legal move and rejects descendant targets',()=>{
 const {EditorState}=require('@codemirror/state');
 const state=EditorState.create({doc:sample});
 for(const n of initial.nodes)for(const to of [undefined,...initial.nodes]){
   const value={...n.entry,parentId:to?.entry.id||''};
   if(to&&to.index>=n.index&&to.index<=n.index+n.count){
     assert.throws(()=>initial.edit(n,value),/自身/);continue
   }
   const edits=state.changes(initial.edit(n,value));
   const result=new api.OutlineTree(edits.apply(state.doc).toString());
   assert.equal(result.nodes.length,initial.nodes.length);
   for(const prev of initial.nodes){
     const next=result.byId.get(prev.entry.id);
     assert.equal(next.parent?.entry.id,(prev===n?to:prev.parent)?.entry.id);
     assert.equal(next.entry.detail,prev.entry.detail);assert.deepEqual(next.entry.lineNotes,prev.entry.lineNotes)
   }
 }
});

test('new fragment IDs and reparented subtrees must have a defining ancestor',()=>{
 const {text,entries:[f,call]}=require('./host.cjs').auditFixture();
 const lone=text.slice(call.from,call.to).trim();
 assert.throws(()=>new api.OutlineTree('').verifyProtected(new api.OutlineTree(lone)),/所属/);
 const before=new api.OutlineTree(text);
 assert.throws(()=>before.verifyProtected(new api.OutlineTree(text.replace('co-type function','co-type global'))),/所属/);
 assert.throws(()=>before.verifyProtected(new api.OutlineTree(text.replace(f.ref.url,f.ref.url.replace('1-L4','3-L4')))),/跨越/);
});

test('range correction cannot strand a line annotation as ordinary Markdown',()=>{
 const {text,ref,entries:[,,g]}=require('./host.cjs').auditFixture();
 const annotated=text.trimEnd()+'\n  - [L6]('+ref(6).url+') 💬 keep\n';
 const tree=new api.OutlineTree(annotated);
 assert.equal(tree.byId.get(g.id).entry.lineNotes.get(6),'keep');
 assert.throws(()=>tree.verifyProtected(new api.OutlineTree(annotated.replace(g.ref.url,ref('7-L8').url))),/行批注/);
});
