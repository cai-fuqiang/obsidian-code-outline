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
