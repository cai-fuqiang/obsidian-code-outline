const test=require('node:test'),assert=require('node:assert/strict');
const {api,host,mount,tick,window,undo}=require('./host.cjs');
const base='https://github.com/torvalds/linux/blob/'+'a'.repeat(40)+'/fs/namei.c#L';
const item=(id,status='',kind='function',ref=base+'10-L20')=>`- [${id}](${ref}) note <!-- co-type ${kind} -->${status?' <!-- co-status '+status+' -->':''} ^co-${id}`;
const edit=(text,patch)=>{
  const tree=new api.OutlineTree(text),node=tree.nodes[0];
  const changes=tree.edit(node,{...node.entry,parentId:'',...patch});
  for(const {from,to,insert} of changes.slice().reverse())text=text.slice(0,from)+insert+text.slice(to);
  return text;
};
const q=(s,root=document)=>{const el=root.querySelector(s);assert(el,s);return el;};
const click=(s,root)=>q(s,root).click();
function setup(t,source,other){
  const p=new api.Plugin(),notes={'Sample.md':source,'Other.md':other};
  const files=new Map(Object.entries(notes).map(([path,text])=>[path,{path,extension:'md',stat:{mtime:1,size:text.length}}]));
  p.app.vault={getMarkdownFiles:()=>[...files.values()],getFileByPath:path=>files.get(path)||null,cachedRead:async f=>notes[f.path],on:()=>({})};
  p.app.metadataCache={getFirstLinkpathDest:name=>files.get(name)||files.get(name+'.md')||null};
  host.requestUrl=async()=>({status:200,text:Array.from({length:80},(_,i)=>'line '+(i+1)).join('\n')});
  p.onload();
  const v=mount(source,p.extension,'Sample.md'),w=mount(other,p.extension,'Other.md');
  const leaf=(path,cm)=>({view:{file:files.get(path),getMode:()=> 'source',editor:{cm}}});
  p.app.workspace.getLeavesOfType=()=>[leaf('Sample.md',v),leaf('Other.md',w)];
  p.active={editor:{cm:v},getMode:()=> 'source'};
  t.after(()=>{p.onunload();v.destroy();w.destroy();document.querySelectorAll('.co-modal,.co-reader').forEach(e=>e.remove());});
  return {p,v,w};
}
test('analysis status is optional, round-trips and preserves unrelated metadata',()=>{
  const text=item('a','todo').replace(' ^co-a','  <!-- co-extra high --> ^co-a');
  assert.equal(api.parseEntries(text)[0].status,'todo');
  assert.equal(edit(text,{}),text);
  const done=edit(text,{status:'done'});
  assert.equal(done,text.replace('co-status todo','co-status done'));
  const cleared=edit(done,{status:undefined});
  assert(!cleared.includes('co-status'));assert(cleared.includes('<!-- co-extra high -->'));
  assert.equal(api.parseEntries(cleared)[0].status,undefined);
  assert.equal(edit(item('a'),{}),item('a'));
  assert.equal(api.parseEntries(edit(item('a'),{status:'question'}))[0].status,'question');
  for(const broken of [text.replace('co-status todo','co-status fictional'),text.replace('co-status todo -->','co-status todo --> <!-- co-status done -->')]){
    assert.throws(()=>edit(broken,{note:'changed'}),/元数据/);
  }
});
test('global queue filters unresolved nodes and writes status only to the selected note',async t=>{
  const source=[item('todo','todo'),item('done','done'),item('plain')].join('\n');
  const other=[item('question','question'),item('call','done','call')].join('\n');
  const {p,v,w}=setup(t,source,other);
  p.commands.find(c=>c.id==='analysis-queue').callback();await tick();
  const titles=()=>Array.from(document.querySelectorAll('.co-index-result .co-index-title'),e=>e.textContent).sort();
  assert.deepEqual(titles(),['call','question','todo']);
  click('[title="修改分析状态 · question"]');
  await tick();click('.co-status-modal [data-value="done"]');await tick();
  assert.deepEqual(titles(),['call','todo']);
  assert.equal(api.parseEntries(w.state.doc.toString())[0].status,'done');
  assert.equal(v.state.doc.toString(),source);
  const filter=q('.co-index-work-filter');filter.value='unset';filter.dispatchEvent(new window.Event('change'));
  assert.deepEqual(titles(),['plain']);
  assert(undo(w));assert.equal(w.state.doc.toString(),other);
});
test('note statuses round-trip and only unfinished work or unresolved calls remain pending',async t=>{
  const statuses=['draft','supplement','verify','organized'];
  const source=statuses.map(status=>edit(item(status),{status})).join("\n");
  assert.deepEqual(api.parseEntries(source).map(e=>e.status),statuses);
  const {p}=setup(t,source,item('call','organized','call'));
  p.commands.find(c=>c.id==='analysis-queue').callback();await tick();
  const titles=()=>Array.from(document.querySelectorAll('.co-index-result .co-index-title'),e=>e.textContent).sort();
  assert.deepEqual(titles(),['call','draft','supplement','verify']);
  const filter=q('.co-index-work-filter');
  for(const status of statuses){
    filter.value=status;filter.dispatchEvent(new window.Event('change'));
    assert.deepEqual(titles(),status==='organized'?['call','organized']:[status]);
  }
});
test('comparison keeps original pane, edits and undoes in the independent source note',async t=>{
  const source=item('primary','todo'),other=item('secondary','question','function',base.replace('namei.c','dentry.c')+'10-L20');
  const {v,w}=setup(t,source,other);
  click('[data-co-id="co-primary"] .co-read');await tick();
  const primary=q('.co-reader-source:not(.co-compare-pane)');
  const code=q('.co-preview-code',primary);code.scrollTop=120;
  click('[title="并排源码对照"]');await tick();
  const result=Array.from(document.querySelectorAll('.co-index-result')).find(e=>e.textContent.includes('secondary'));
  assert(result);result.click();await tick();
  const pane=q('.co-compare-pane');
  assert.match(pane.textContent,/secondary/);
  assert.equal(q('.co-preview-code',primary),code);assert.equal(code.scrollTop,120);
  click('[title="函数内搜索"]',pane);
  const search=q(".co-find",pane);search.value="line 12";search.dispatchEvent(new window.Event("input"));
  assert.equal(q(".co-match",pane).textContent,"line 12");assert(!primary.querySelector(".co-match"));
  click('[title="关闭搜索"]',pane);
  click('[data-line="12"] .co-line-add',pane);
  const input=q('.co-line-input',pane);input.value='secondary only';input.dispatchEvent(new window.Event('input'));
  const save=Array.from(pane.querySelectorAll('.co-line-control')).find(e=>e.textContent==='保存批注');
  assert(save);save.click();await tick();
  assert.equal(api.parseEntries(w.state.doc.toString())[0].lineNotes.get(12),'secondary only');
  assert.equal(v.state.doc.toString(),source);
  click('[title="撤销对照笔记修改"]');await tick();assert.equal(w.state.doc.toString(),other);
  click('[title="关闭源码对照"]');assert(!document.querySelector('.co-compare-pane'));
  assert.equal(q('.co-preview-code',primary),code);assert.equal(code.scrollTop,120);
});
