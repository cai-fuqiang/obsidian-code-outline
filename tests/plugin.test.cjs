const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {api,host,window,warnings,setLive,mount,undo,redo,tick}=require('./host.cjs');
const {SourceStore,parseRef,snippet,parseEntries,outlineExtension,Plugin}=api;
const sample=fs.readFileSync('examples/VFS-Path-Walk.md','utf8');
const entries=parseEntries(sample),link=entries[0].ref.url.split('#')[0],url=n=>link+'#L'+n;
const lines=Array.from({length:2500},(_,i)=>'/* '+(i+1)+' */');
lines[1655]='static struct dentry *lookup_fast(struct nameidata *nd)';
lines[1665]='\tif (nd->flags & LOOKUP_RCU) {';
lines[1666]='<img src=x onerror="alert(1)">';
const source=lines.join('\n')+'\n';
const click=(host,s)=>{const b=host.querySelector(s);assert(b,s);b.click()};
const row=id=>'[data-co-id="co-'+id+'"]';
function paste(view,text){
 const event=new window.Event('paste',{bubbles:true,cancelable:true});
 Object.defineProperty(event,'clipboardData',{value:{getData:()=>text}});
 view.contentDOM.dispatchEvent(event);return event.defaultPrevented
}
test('19 anchors, details and offsets survive parsing, duplicate and fenced lines remain literal',()=>{
 assert.equal(entries.length,19);
 assert.equal(entries[11].id,'co-1012');assert.match(entries[11].detail,/REF-walk/);
 assert.equal(entries[0].ref.start,2343);
 const item=sample.split('\n')[2];
 assert.equal(parseEntries(['~~~c',item,'~~~'].join('\n')).length,0);
 assert.equal(parseEntries(item+'\n'+item).length,1);
 for(const e of entries)assert.match(sample.slice(e.from,e.to),new RegExp(e.id))
});
test('permalink rules, paths, ranges and exact line slicing',()=>{
 assert.equal(parseRef(url('10')).end,10);
 for(const s of [url(0),url('3-L2'),url('4-L0'),url('12x'),url(4).replace('github.com','github.com.example'),url(2).replace(entries[0].ref.sha,'main'),url(4).replace('fs/namei','../foo'),url(4).replace('fs/namei','bad%2Ffile')])assert.equal(parseRef(s),null);
 const r=parseRef(url('1-L2').replace('fs/namei','dir%20one/file'));assert.equal(r.path,'dir one/file.c');
 assert.deepEqual(snippet(['a','b','c'],r),['a','b']);assert.deepEqual(snippet(['a'],r),[]);
 assert.equal(api.suggestTitle(lines,entries[10].ref),'lookup_fast()');
 assert.equal(api.suggestTitle(lines,entries[11].ref),'if (nd->flags & LOOKUP_RCU)')
});
test('one download for same file, separation by path and SHA, clear, retry on failure',async()=>{
 let n=0;
 const store=new SourceStore(async raw=>{assert.match(raw,/^https:\/\/raw\.githubusercontent\.com\//);n++;return source});
 await Promise.all(entries.map(e=>store.get(e.ref)));assert.equal(n,1);
 await store.get(parseRef(url(3).replace('namei','other')));await store.get(parseRef(url(3).replace(entries[0].ref.sha,'7'.repeat(40))));assert.equal(n,3);
 await store.clear();await store.get(entries[0].ref);assert.equal(n,4);
 let tries=0;const broken=new SourceStore(async()=>{if(++tries===1)throw Error('offline');return 'ok'});
 await assert.rejects(broken.get(entries[0].ref),/offline/);assert.deepEqual(await broken.get(entries[0].ref),['ok'])
});
test('Raw 503 recovers the pinned dcache.c preview and shares the file across ranges',async t=>{
 const ref=parseRef(link.replace('fs/namei.c','fs/dcache.c')+'#L3254-L3337');
 const other=parseRef(ref.url.replace('#L3254-L3337','#L3255'));
 const calls=[],store=new SourceStore();
 t.mock.method(host,'requestUrl',async opts=>{
  calls.push(opts);
  return calls.length===1 ? {status:503,text:'unavailable'} :
    {status:200,text:'\n'.repeat(3253)+'static void __d_move()\n{\n'+'code\n'.repeat(82)};
 });
 const el=document.body.createDiv(),dispose=api.renderPreview(el,ref,store);
 t.after(()=>{dispose();el.remove();store.close()});
 assert.equal((await store.get(other))[3254],'{');
 await tick();
 assert.equal(el.querySelectorAll('.co-preview-row').length,84);
 assert.match(el.querySelector('.co-preview-text').textContent,/__d_move/);
 await store.get(ref);
 assert.deepEqual(calls.map(c=>c.url),[
  'https://raw.githubusercontent.com/torvalds/linux/'+ref.sha+'/fs/dcache.c',
  'https://api.github.com/repos/torvalds/linux/contents/fs/dcache.c?ref='+ref.sha
 ]);
 assert.equal(calls[1].headers.Accept,'application/vnd.github.raw+json');
});
test('network fallback encodes the file path and skips permanent errors and rate limits',async t=>{
 const ref=parseRef(link.replace('fs/namei.c','dir%20one/a%23b.c')+'#L1');
 const calls=[];
 t.mock.method(host,'requestUrl',async ({url})=>{
  calls.push(url);
  if(calls.length===1)throw Error('connection reset');
  return {status:200,text:'ok\n'};
 });
 assert.deepEqual(await new SourceStore().get(ref),['ok']);
 assert.equal(calls[1],'https://api.github.com/repos/torvalds/linux/contents/dir%20one/a%23b.c?ref='+ref.sha);
 for(const status of [403,404,429]){
  const request=t.mock.method(host,'requestUrl',async()=>({status,text:'error'}));
  await assert.rejects(new SourceStore().get(ref),new RegExp('HTTP '+status));
  assert.equal(request.mock.callCount(),1);
 }
});
test('both endpoints failing leaves the preview retryable without caching the errors',async t=>{
 const responses=[{status:503},{status:502},{status:200,text:source}];
 const request=t.mock.method(host,'requestUrl',async()=>responses.shift());
 const el=document.body.createDiv(),store=new SourceStore(),dispose=api.renderPreview(el,entries[11].ref,store);
 t.after(()=>{dispose();el.remove();store.close()});
 await tick();
 assert.match(el.textContent,/Raw.*503.*API.*502/);
 assert.equal(el.querySelector('a').href,entries[11].ref.url);
 click(el,'button');await tick();
 assert.equal(el.querySelectorAll('.co-preview-row').length,7);
 assert.equal(request.mock.callCount(),3);
});
test('CM6 live preview, independent folds, safe source text, no requests on unopened note',async t=>{
 let calls=0;const store=new SourceStore(async()=>{calls++;return source});
 const v=mount(sample,outlineExtension(store,()=>{},()=>{}));t.after(()=>v.destroy());
 const d=v.dom;assert.equal(d.querySelectorAll('.co-entry').length,19);assert.equal(calls,0);
 click(d,row(1012)+' .co-title');await tick();assert.equal(calls,1);
 assert.equal(d.querySelectorAll('.co-preview-row').length,7);assert.equal(d.querySelector('.co-preview-number').textContent,'1666');
 assert.equal(d.querySelector('img'),null);assert.match(d.querySelector('.co-preview-code').textContent,/<img src/);
 click(d,row(1011)+' .co-title');await tick();assert.equal(d.querySelectorAll('.co-preview-row').length,54);
 click(d,row(1011)+' .co-arrow');await tick();assert.equal(d.querySelectorAll('.co-preview-row').length,0);assert(!d.querySelector(row(1012)));
 click(d,row(1011)+' .co-arrow');await tick();assert.equal(d.querySelectorAll('.co-preview-row').length,54);
 click(d,row(1012)+' .co-action');assert.match(d.querySelector('.co-detail').textContent,/REF-walk/);
 assert.equal(v.state.doc.toString(),sample);assert.equal(calls,1);
 v.dispatch({effects:setLive.of(false)});assert(!d.querySelector('.co-entry'));assert.match(d.textContent,/https:\/\/github.com/);
});
test('empty outline rows omit the note slot and the pencil still adds a note',async t=>{
 host.requestUrl=async()=>({status:200,text:source});
 const p=new Plugin();p.onload();
 const v=mount(`- [lookup_fast()](${url('1656-L1702')}) ^co-1011`,p.extension);t.after(()=>v.destroy());
 const d=v.dom;
 const empty=()=>d.querySelector(row(1011)+' .co-row-empty-note');
 assert(empty());assert(!empty().querySelector('.co-note'));assert(!empty().textContent.includes('添加注释'));
 click(empty(),'[title="编辑节点"]');await tick();
 document.querySelectorAll('.co-modal input')[2].value='优先查找 dcache';
 click(document,'.co-modal .mod-cta');await tick();
 assert(!empty());assert.equal(d.querySelector(row(1011)+' .co-note').textContent,'优先查找 dcache');
 assert(undo(v));assert(empty());
});
test('modal editing and archive preview, undo redo, stale changes rejected',async t=>{
 host.requestUrl=async()=>({status:200,text:source});
 const p=new Plugin();p.onload();const v=mount(sample,p.extension);t.after(()=>v.destroy());
 const d=v.dom;
 const edit=()=>d.querySelector(row(1011)+' .co-note').dispatchEvent(new window.MouseEvent('dblclick',{bubbles:true}));
 const input=i=>document.querySelectorAll('.co-modal input')[i];
 edit();await tick();assert.equal(input(1).value,'lookup_fast()');input(2).value='修改注释';click(document,'.co-modal .mod-cta');
 assert.match(v.state.doc.toString(),/修改注释 \^co-1011/);assert(undo(v));assert.equal(v.state.doc.toString(),sample);
 assert(redo(v));assert(undo(v));
 click(d,row(1011)+' [title="添加源码"]');
 assert.equal(document.querySelector('.co-archive-mode').value,'archive');
 click(document,'.co-form-actions button');
 assert.equal(v.state.doc.toString(),sample);
 edit();v.dispatch({changes:{from:0,insert:'正文\n'}});click(document,'.co-modal .mod-cta');
 assert.match(warnings.at(-1),/变化/);assert.equal(v.state.doc.toString(),'正文\n'+sample);click(document,'.co-form-actions button:not(.co-danger-link)')
});
test('paste on blank line, title suggestion, undo and cancel, manual title survives async load',async t=>{
 const p=new Plugin();p.onload();const v=require('./host.cjs').archiveEditor(p,'\n',url(1));t.after(()=>v.destroy());
 let finish;host.requestUrl=()=>new Promise(r=>{finish=r});
 assert(paste(v,url('1656-L1702')));await tick();
 const inputs=document.querySelectorAll('.co-modal input');assert.equal(inputs[0].value,url('1656-L1702'));
 inputs[1].value='手写标题';inputs[1].dispatchEvent(new window.Event('input'));finish({status:200,text:source});await tick();
 assert.equal(inputs[1].value,'手写标题');click(document,'.co-modal .mod-cta');await tick();assert.equal(parseEntries(v.state.doc.toString()).length,1);
 assert(undo(v));assert.equal(v.state.doc.toString(),'\n');paste(v,url('1656-L1702'));await tick();
 assert.equal(document.querySelectorAll('.co-modal input')[1].value,'lookup_fast()');click(document,'.co-form-actions button');assert.equal(v.state.doc.toString(),'\n')
});
test('toolbar operations are scoped to the view and leave the note untouched',async t=>{
 const ext=outlineExtension(new SourceStore(async()=>source),()=>{},()=>{});
 const a=mount(sample,ext),b=mount(sample,ext);t.after(()=>{a.destroy();b.destroy()});
 const tool=s=>click(a.dom,'.co-toolbar [title="'+s+'"]');
 click(a.dom,row(1012)+' .co-title');await tick();
 tool('显示详情');assert.equal(a.dom.querySelectorAll('.co-detail').length,2);
 tool('折叠层级');assert.equal(a.dom.querySelectorAll('.co-entry').length,1);
 assert.equal(b.dom.querySelectorAll('.co-entry').length,19);
 tool('收起源码');tool('展开层级');assert.equal(a.dom.querySelectorAll('.co-entry').length,19);
 assert(!a.dom.querySelector('.co-preview'));assert.equal(a.dom.querySelectorAll('.co-detail').length,2);
 tool('隐藏详情');assert(!a.dom.querySelector('.co-detail'));assert.equal(a.state.doc.toString(),sample);
});
test('blank lines inside frontmatter and fenced blocks, ordinary text, and source mode keep normal paste',t=>{
 const p=new Plugin();p.onload();
 for(const [doc,pos,live] of [['---\n\n---',4,true],['~~~c\n\n~~~',5,true],['text',4,true],['',0,false]]){
  const v=mount(doc,p.extension);t.after(()=>v.destroy());
  v.dispatch({selection:{anchor:pos},effects:setLive.of(live)});
  paste(v,url(1));assert(!document.querySelector('.co-modal'));assert(v.state.doc.toString().includes(url(1)));
 }
});
test('parenthesized path, escaped array condition and wikilink details survive archiving',async t=>{
 const p=new Plugin();p.onload();const v=mount(sample,p.extension);t.after(()=>v.destroy());
 const ref=parseRef(url(10).replace('namei','name(i)'));
 const plan=api.inspectArchive('',ref,lines);
 const {entry}=api.archiveEdit(plan,{ref,title:'if (a[i])',note:'',detail:'[[Dentry]]\n关联 [[RCU]]',lineNotes:new Map(),parentId:''},{});
 assert.equal(entry.title,'if (a[i])');
 assert.equal(entry.ref.path,'fs/name(i).c');assert.equal(entry.detail,'[[Dentry]]\n关联 [[RCU]]');
 assert.equal(entry.indent,'');assert.equal(v.state.doc.toString(),sample)
});
test('failed preview retries, source line bounds, context and stale request cleanup',async()=>{
 let calls=0;const store=new SourceStore(async()=>{if(!calls++)throw Error('offline');return source});
 const el=document.body.createDiv();const dispose=api.renderPreview(el,entries[11].ref,store);
 await tick();assert.match(el.textContent,/offline/);click(el,'button');await tick();assert.equal(el.querySelectorAll('.co-preview-row').length,7);
 click(el,'.co-preview-button');assert.equal(el.querySelectorAll('.co-preview-row').length,17);
 assert.equal(el.querySelector('.co-preview-number').textContent,'1656');dispose();assert.equal(el.childElementCount,0);
 assert.equal((await store.get(entries[0].ref)).length,2500);
 const close=api.renderPreview(el,parseRef(url(2501)),store);await tick();assert.match(el.textContent,/超出/);close();
 let title='';const stop=api.renderPreview(el,entries[0].ref,store,s=>title=s);stop();await tick();assert.equal(title,'');assert.equal(el.childElementCount,0);el.remove()
});
test('1,000 nodes up to depth 20, CM6 initially builds without any HTTP',t=>{
 const text=Array.from({length:1000},(_,i)=>'  '.repeat(i%21)+'- [node'+i+']('+url(1)+') 测试 ^co-'+i).join('\n');
 assert.equal(parseEntries(text).length,1000);
 let count=0;const view=mount(text,outlineExtension(new SourceStore(async()=>{count++;return source}),()=>{},()=>{}));
 t.after(()=>view.destroy());assert.equal(view.state.doc.lines,1000);assert.equal(count,0);
 click(view.dom,'.co-toolbar [title="折叠层级"]');assert.equal(view.state.doc.toString(),text);assert.equal(count,0)
});
test('persistent cache API contract across store instances, clearing and network fallback',async t=>{
 // Minimal in-memory IDB contract, distinct from the plugin's memory cache.
 const data=new Map();
 const req=result=>{const r={result};queueMicrotask(()=>r.onsuccess?.());return r};
 const db={close(){},transaction(){
  const tx={objectStore:()=>({put:item=>data.set(item.key,item),get:key=>req(data.get(key)),getAll:()=>req(Array.from(data.values())),delete:k=>data.delete(k),clear:()=>data.clear()})};
  queueMicrotask(()=>queueMicrotask(()=>tx.oncomplete?.()));return tx
 }};
 global.indexedDB={open:()=>req(db)};t.after(()=>{delete global.indexedDB});
 const first=new SourceStore(async()=>source);
 await first.get(entries[0].ref);first.close();assert.equal(data.size,1);
 const offline=new SourceStore(async()=>{throw Error('offline')});
 assert.equal((await offline.get(entries[11].ref))[1665],lines[1665]);
 await offline.clear();assert.equal(data.size,0);
 await assert.rejects(offline.get(entries[0].ref),/offline/);offline.close()
});
test('basket commands and modal cleanup stay scoped to each plugin instance',t=>{
 const first=new Plugin(),second=new Plugin();
 first.onload();second.onload();
 let unloaded=false;
 t.after(()=>{if(!unloaded)first.onunload();second.onunload()});
 const open=p=>p.commands.find(c=>c.id==='open-excerpt-basket').callback();
 const baskets=()=>document.querySelectorAll('.co-excerpt-modal');
 open(first);
 const firstModal=baskets()[0];
 open(first);
 assert.equal(baskets().length,1);
 open(second);
 assert.equal(baskets().length,2);
 first.onunload();unloaded=true;
 assert.equal(firstModal.isConnected,false);
 assert.equal(baskets().length,1);
});
test('release bundle entry loads with host modules and lifecycle',async t=>{
 const bundle=fs.readFileSync('main.js','utf8');
 const load={exports:{}};
 new Function('module','exports','require',bundle)(load,load.exports,name=>name==='obsidian'?host:require(name));
 const p=new load.exports.default();p.onload();const v=mount(sample,p.extension);
 t.after(()=>{v.destroy();p.onunload()});p.active={editor:{cm:v},getMode:()=>'source'};
 p.commands.find(c=>c.id==='collapse-tree').callback();assert.equal(v.dom.querySelectorAll('.co-entry').length,1);
 p.commands.find(c=>c.id==='expand-tree').callback();assert.equal(v.dom.querySelectorAll('.co-entry').length,19);
 p.ribbon();assert(document.querySelector('.co-modal'));click(document,'.co-form-actions button');
});
test('save and continue adds two distinct entries; independent undo steps',async t=>{
 host.requestUrl=async()=>({status:200,text:source});
 const p=new Plugin();p.onload();const v=require('./host.cjs').archiveEditor(p,'',url(1));t.after(()=>v.destroy());
 paste(v,url('1656-L1702'));await tick();click(document,'.co-form-actions button:nth-child(2)');await tick();await tick();
 assert.equal(parseEntries(v.state.doc.toString()).length,1);
 const inputs=document.querySelectorAll('.co-modal input');
 inputs[0].value=url(1666);inputs[1].value='分支';inputs[1].dispatchEvent(new window.Event('input'));
 document.querySelector('.co-archive-refresh').click();await tick();click(document,'.co-modal .mod-cta');await tick();
 const added=parseEntries(v.state.doc.toString());assert.equal(added.length,2);assert.notEqual(added[0].id,added[1].id);
 assert(undo(v));assert.equal(parseEntries(v.state.doc.toString()).length,1);assert(undo(v));assert.equal(v.state.doc.length,0)
});
test('HTML layout controls preserve the outline and reserve network only for previews',async t=>{
 const style=document.createElement('style');style.textContent=fs.readFileSync('styles.css','utf8');document.head.append(style);t.after(()=>style.remove());
 let calls=0;const v=mount(sample,outlineExtension(new SourceStore(async()=>{calls++;return source}),()=>{},()=>{}));
 t.after(()=>v.destroy());const d=v.dom;
 const tool=s=>click(d,'.co-toolbar [title="'+s+'"]');
 const branch=()=>d.querySelector(row(1012));const css=n=>getComputedStyle(n);
 assert.equal(css(branch().querySelector('.co-row')).display,'grid');
 assert.equal(css(branch()).getPropertyValue('--co-tint').trim(),'#f0e9ff');
 assert.equal(branch().querySelectorAll('.co-guide').length,4);
 document.body.classList.add('theme-dark');
 assert.equal(css(branch()).getPropertyValue('--co-tint').trim(),'#372b4d');
 document.body.classList.remove('theme-dark');
 tool('Markdown');assert.equal(d.querySelectorAll('.co-markdown').length,19);assert.equal(calls,0);
 tool('大纲');click(d,row(1012)+' .co-title');await tick();
 assert(branch().querySelector('.co-open'));assert.equal(branch().querySelector('.co-sha').textContent,'adc21867');
 assert.equal(branch().querySelector('.co-file').textContent,'fs/namei.c');
 assert(branch().querySelector('.co-context').hidden);
 click(branch(),'[title="上下文选项"]');assert(!branch().querySelector('.co-context').hidden);
 tool('收起源码');assert(!branch().querySelector('.co-preview'));
 tool('恢复源码');await tick();assert.equal(branch().querySelectorAll('.co-preview-row').length,7);
 tool('Markdown');tool('大纲');await tick();assert.equal(branch().querySelectorAll('.co-preview-row').length,7);
 assert.equal(calls,1);assert.equal(v.state.doc.toString(),sample)
})

test('a single definition in a renamed archive cannot be rebound through the edit form',async t=>{
 const {ref,lines,value}=require('./host.cjs').auditFixture(),r=ref('6-L8');
 const {text,entry}=api.archiveEdit(api.inspectArchive('',r,lines),value(r),{});
 host.requestUrl=async()=>({status:200,text:lines.join('\n')});
 const p=new Plugin();p.onload();const v=mount(text,p.extension,'Renamed.md');
 t.after(()=>{v.destroy();p.onunload();document.querySelectorAll('.co-modal').forEach(m=>m.remove())});
 p.edit(v,entry);await tick();
 const input=document.querySelector('.co-modal input');
 input.value=ref('6-L8','b.c').url;input.dispatchEvent(new window.Event('input'));click(document,'.co-modal .mod-cta');
 assert.equal(v.state.doc.toString(),text);assert.match(warnings.at(-1),/Renamed.md.*src\/b.c/s);assert(!undo(v));
 input.value=ref('5-L8').url;input.dispatchEvent(new window.Event('input'));click(document,'.co-modal .mod-cta');
 assert.equal(parseEntries(v.state.doc.toString())[0].ref.start,5);assert(undo(v));
});

test('one-shot archive receipt is consumed once across two dedicated saves',async t=>{
 const {p,docs}=require('./reference-fixture.cjs').setup(t);
 const {ref,lines,path}=require('./host.cjs').auditFixture();
 host.requestUrl=async()=>({status:200,text:lines.join('\n')});
 p.app.vault.process=async(f,fn)=>docs.set(f.path,fn(docs.get(f.path)));
 const seen=[];p.archiveOnly(undefined,{ref:ref(2)},n=>seen.push(n.entry.id));await tick();
 const q=s=>document.querySelector('.co-node-editor '+s);
 require('./reference-fixture.cjs').byText(document,'保存并继续').click();await tick();await tick();
 assert.equal(q('.co-archive-mode').options.length,1);
 const input=q('.co-editor-source input');input.value=ref(3).url;input.dispatchEvent(new window.Event('input'));q('.co-archive-refresh').click();await tick();
 q('.mod-cta').click();await tick();
 const entries=api.parseEntries(docs.get(path));assert.equal(entries.length,3);assert.deepEqual(seen,[entries[1].id]);
});
