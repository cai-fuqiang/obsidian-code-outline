const test=require('node:test'),assert=require('node:assert/strict');
const {api,host,mount,tick,window,undo}=require('./host.cjs');
const base='https://github.com/torvalds/linux/blob/'+'a'.repeat(40)+'/fs/namei.c#L';
const def=(id='co-def',url=base+'10-L20',title='lookup_fast()')=>`- [${title}](${url}) 定义注释 <!-- co-type function --> ^${id}`;
const call=(id,target='')=>`- [lookup_fast()](${base}3) 调用点 <!-- co-type call -->${target?' [['+target+'|函数定义]]':''} ^${id}`;
function vault(app,notes){
  const files=new Map(),texts=new Map(),events={},reads=new Map();
  function add(path,text){texts.set(path,text);files.set(path,{path,extension:'md',stat:{mtime:1,size:text.length}});}
  Object.entries(notes).forEach(([path,text])=>add(path,text));
  app.vault={createFolder:async()=>{},read:async f=>texts.get(f.path),getAbstractFileByPath:path=>files.get(path),getMarkdownFiles:()=>[...files.values()],getFileByPath:path=>files.get(path)||null,
    cachedRead:async f=>{reads.set(f.path,(reads.get(f.path)||0)+1);return texts.get(f.path)},
    on:(type,fn)=>{events[type]=fn;return {}}};
  app.metadataCache={getFirstLinkpathDest:(name,source)=>files.get(name)||files.get(name+'.md')||null};
  app.workspace.getLeavesOfType=()=>[];
  return {files,texts,events,reads,add};
}
const q=s=>{const el=document.querySelector(s);assert(el,s);return el;};
const click=s=>q(s).click();

test('vault index caches unchanged notes, reads edited live text, drops rename and delete, never downloads source',async t=>{
  const app={workspace:{}};
  const data=vault(app,{'VFS/A.md':def(),'VFS/B.md':call('co-call','VFS/A#^co-def'),'Other.md':def('co-def',base+'50-L60')});
  const index=new api.VaultIndex(app);
  const first=await index.refresh();assert.equal(first.nodes.length,3);assert.equal(first.failed.length,0);
  assert.equal(index.incoming(first,'VFS/A.md','co-def').length,1);
  assert.equal(index.incoming(first,'Other.md','co-def').length,0);
  assert.equal(api.searchNodes(first.nodes,'lookup_fast 定义注释',true).length,2);
  assert.equal(api.identicalSource(first.nodes[0].entry,first.nodes[2].entry),false);
  await index.refresh();assert.equal(data.reads.get('VFS/A.md'),1);
  const view=mount(def('co-def',base+'10-L20','unsaved_edit()'),[], 'VFS/A.md');t.after(()=>view.destroy());
  const live=await index.refresh(view);assert.equal(api.searchNodes(live.nodes,'unsaved_edit').length,1);assert.equal(data.reads.get('VFS/A.md'),1);
  data.files.delete('VFS/A.md');data.files.delete('Other.md');data.add('New.md',def());
  data.texts.set('VFS/B.md',call('co-call','New#^co-def'));index.invalidate('VFS/B.md');
  const updated=await index.refresh();assert.deepEqual(updated.nodes.map(n=>n.path).sort(),['New.md','VFS/B.md']);
  assert.equal(index.incoming(updated,'New.md','co-def').length,1);
  assert.equal(index.target(updated.nodes.find(n=>n.path==='New.md'),'VFS/B.md'),'New#^co-def');
  index.clear();await index.refresh();assert.equal(data.reads.get('New.md'),2);
});

test('index explicitly reports unreadable notes and ignores protected formats and ordinary Markdown',async()=>{
  const app={workspace:{}};const data=vault(app,{'Good.md':def(),'Future.md':'<!-- code-outline format=99 -->\n## future\n'+def(),'Plain.md':'ordinary text','Bad.md':def()});
  const original=app.vault.cachedRead;app.vault.cachedRead=f=>f.path==='Bad.md'?Promise.reject(Error('failed')):original(f);
  const result=await new api.VaultIndex(app).refresh();
  assert.deepEqual(result.nodes.map(n=>n.path),['Good.md']);assert.deepEqual(result.failed,['Bad.md']);
});

test('cross-note selection creates a native link, reverse references locate the actual call, global search works with unsaved text',async t=>{
  const plugin=new api.Plugin();const source=call('co-call');const data=vault(plugin.app,{'Sample.md':source,'VFS/Definition.md':def()});
  host.requestUrl=async()=>({status:200,text:[...Array(9).fill(''),'int lookup_fast() {',...Array(9).fill(''),'}'].join('\n')});plugin.onload();
  const view=mount(source,plugin.extension);const other=mount(def(),plugin.extension,'VFS/Definition.md');
  const leaf=(path,cm)=>({view:{file:data.files.get(path),getMode:()=> 'source',editor:{cm}}});
  plugin.app.workspace.getLeavesOfType=()=>[leaf('Sample.md',view),leaf('VFS/Definition.md',other)];
  plugin.active={editor:{cm:view},getMode:()=> 'source'};
  t.after(()=>{plugin.onunload();view.destroy();other.destroy();document.querySelectorAll('.co-modal,.co-reader').forEach(e=>e.remove());});
  click('[data-co-id="co-call"] .co-call-target');click('.co-global-definition');await tick();
  assert.equal(document.querySelectorAll('.co-index-result').length,1);
  click('.co-index-result');await tick();assert.equal(q('.co-definition-input').value,'[[VFS/Definition#^co-def]]');
  click('.co-definition-modal .mod-cta');await tick();
  assert.equal(api.parseEntries(view.state.doc.toString())[0].target,'VFS/Definition#^co-def');
  assert.equal(other.state.doc.toString(),def());
  click('[data-co-id="co-def"] .co-references');await tick();
  assert.match(q('.co-index-result').textContent,/Sample.md/);
  click('.co-index-result');await tick();assert(q('.co-reader [data-node="co-call"]'));
  click('.co-reader [title="退出阅读"]');
  click('[data-co-id="co-def"] .co-read');await tick();
  click('.co-reader [title="查看反向引用 lookup_fast()"]');await tick();
  click('.co-index-result');await tick();assert(q('.co-reader [data-node="co-call"]'));
  click('.co-reader [title="后退"]');await tick();assert(q('.co-reader [data-node="co-def"]'));
  click('.co-reader [title="退出阅读"]');assert(undo(view));
  click('[data-co-id="co-def"] .co-references');await tick();assert.match(q('.co-index-modal .co-parent-help').textContent,/0 个节点/);
  // The global search is independently usable from the command palette.
  plugin.commands.find(c=>c.id==='search-index').callback();await tick();
  const modals=document.querySelectorAll('.co-index-modal');const last=modals[modals.length-1];
  const input=last.querySelector('input');input.value='定义注释';input.dispatchEvent(new window.Event('input'));
  assert.equal(last.querySelectorAll('.co-index-result').length,1);
  assert.match(last.querySelector('.co-index-result').textContent,/VFS\/Definition.md/);
});

test('new function form reuses an existing definition and inserts only its reference',async t=>{
  const plugin=new api.Plugin();vault(plugin.app,{'Sample.md':'','VFS/Definition.md':def()});
  host.requestUrl=async()=>({status:200,text:[...Array(9).fill(''),'int lookup_fast() {',...Array(9).fill(''),'}'].join('\n')});plugin.onload();
  const view=mount('',plugin.extension);plugin.active={editor:{cm:view},getMode:()=> 'source'};
  t.after(()=>{plugin.onunload();view.destroy();document.querySelectorAll('.co-modal,.co-reader').forEach(e=>e.remove());});
  plugin.commands.find(c=>c.id==='add-source').callback();
  const url=q('.co-modal input');url.value=base+'10-L20';
  const title=document.querySelectorAll('.co-modal input')[1];title.value='另一个分析主题';title.dispatchEvent(new window.Event('input'));
  const type=q('.co-modal .co-type');type.value='function';type.dispatchEvent(new window.Event('change'));
  q('.co-archive-refresh').click();await tick();
  assert.match(q('.co-archive-info').textContent,/VFS\/Definition.md/);
  click('.co-modal .mod-cta');await tick();assert.match(view.state.doc.toString(),/\[\[VFS\/Definition#\^co-def/);
});

test("flow snapshots reuse unchanged notes, resolve each exact step range, and track live conflicts, moves and deletion",async t=>{
  const app={workspace:{}},target="[[A#^co-def|同名]]";
  const block=id=>["## "+id,"<!-- co-ref flow v=2 id="+id+" -->","- > "+target,
    "- "+target+" <!-- co-step id=a -->","  > "+target,"  - "+target+" <!-- co-step id=b -->",
    "- "+target+" <!-- co-step id=c -->","<!-- /co-ref -->"].join("\r\n");
  const doc=[block("one"),block("two"),"!"+target,"~~~",block("example"),"~~~"].join("\r\n");
  const data=vault(app,{"A.md":def(),"F.md":doc,"Plain.md":"## 讨论\n"+target});
  const index=new api.VaultIndex(app),s=await index.refresh();
  assert.deepEqual(s.flows.map(f=>[f.title,f.line,f.steps.length]),[["one",2,3],["two",10,3]]);
  assert.equal(s.links.filter(l=>l.kind==="链接").length,5);
  assert.equal(s.links.filter(l=>l.kind==="嵌入").length,1);
  assert.equal(index.incoming(s,"A.md","co-def").length,0);
  for(const f of s.flows){
    assert.deepEqual(f.steps.map(l=>[l.step.id,l.step.depth,l.step.ordinal]),[["a",0,1],["b",1,2],["c",0,3]]);
    for(const l of f.steps){assert.equal(doc.slice(l.from,l.to),target);assert.equal(l.node.entry.id,"co-def");}
  }
  data.files.delete("A.md");
  const broken=await index.refresh();
  assert.ok(broken.flows.every(f=>f.steps.every(l=>l.error==="目标缺失")));
  assert.equal(data.reads.get("F.md"),1);
  assert.equal(s.flows[0].steps[0].error,undefined);
  data.files.delete("F.md");data.add("Move.md",doc);
  assert.equal((await index.refresh()).flows[0].path,"Move.md");
  const live=mount(block("two"),[],"Move.md"),other=mount(doc,[],"Move.md");
  t.after(()=>{live.destroy();other.destroy();});
  const first=await index.refresh(live);
  assert.equal(first.flows.length,1);
  const again=await index.refresh(live,"Move.md");
  assert.equal(again.requestedText,live.state.doc.toString());
  assert.equal(again.flows[0].steps[0].step,first.flows[0].steps[0].step);
  live.dispatch({changes:{from:0,to:live.state.doc.line(1).to,insert:"## 更名"}});
  assert.equal((await index.refresh(live)).flows[0].title,"更名");
  app.workspace.getLeavesOfType=()=>[{view:{editor:{cm:other}}}];
  const conflict=await index.refresh(live);
  assert.deepEqual(conflict.conflicts,["Move.md"]);assert.equal(conflict.flows.length,0);
  app.workspace.getLeavesOfType=()=>[];
  data.files.delete("Move.md");
  assert.equal((await index.refresh()).flows.length,0);
});

test("shipped VFS archive and both scenarios resolve in an otherwise empty vault",async()=>{
  const app={workspace:{}},paths=["Code/linux/fs/namei.c.md","Flows/linux/缓存命中.md","Flows/linux/缓存未命中.md","VFS-缓存查找.md"];
  vault(app,Object.fromEntries(paths.map(p=>[p,require("fs").readFileSync("examples/"+p,"utf8")])));
  const index=new api.VaultIndex(app),s=await index.refresh();
  assert.deepEqual(s.failed,[]);assert.ok(s.links.every(l=>!l.error));
  assert.equal(s.nodes.filter(n=>n.entry.kind==="function").length,3);
  assert.equal(s.flows.length,2);
  for(const f of s.flows)assert.deepEqual(f.steps.slice(0,5).map(l=>l.node.entry.ref.start),[2343,2418,2036,2049,1656]);
  assert.equal(index.incoming(s,paths[0],"co-lookup").length,1);
});

test('advanced VFS exercises resolve all field and dispatch evidence across single-file archives',async()=>{
  const fs=require('node:fs'),root='examples/advanced/',app={workspace:{}};
  const paths=fs.readdirSync(root,{recursive:true}).filter(path=>path.endsWith('.md'));
  const notes=Object.fromEntries(paths.map(path=>[path,fs.readFileSync(root+path,'utf8')]));
  vault(app,notes);
  const snap=await new api.VaultIndex(app).refresh(),catalog=new api.ReferenceCatalog(app,snap.nodes);
  assert.deepEqual(snap.failed,[]);assert.deepEqual(snap.links.filter(l=>l.error).map(l=>l.error),[]);
  assert.deepEqual(snap.flows.map(f=>f.steps.length).sort(),[5,7]);
  for(const path of paths.filter(p=>p.startsWith('Code/'))){
    const tree=new api.OutlineTree(notes[path]);
    assert.ok(tree.nodes.every(n=>path==='Code/linux/'+n.entry.ref.path+'.md'));
    new api.OutlineTree('').verifyProtected(tree);
    api.inspectArchive(notes[path],tree.nodes[0].entry.ref);
  }
  const relations=api.relationIndex(snap.nodes,catalog);
  assert.equal(relations.filter(r=>r.record.kind==='条件实现'&&!r.error).length,3);
  assert.ok(relations.every(r=>!r.error));
  const file=catalog.locate('Code/linux/include/linux/fs.h.md','co-file');
  const graph=new api.StructureGraph(snap.nodes,catalog).visible(file,new Set(snap.nodes),'both');
  assert.equal(graph.cards.size,5);assert.equal(graph.edges.length,6);
  assert.equal(catalog.accesses(catalog.locate('Code/linux/fs/namei.c.md','co-parent-check')).length,1);
});
