// Optional read-only integration check: node tests/kernel-archive.cjs /path/to/linux
// Use a synthetic GitHub namespace. No GitHub connection, no writes in the kernel tree.
const assert=require('node:assert/strict'), {execFileSync}=require('node:child_process');
const {api,host,mount,tick,window}=require('./host.cjs');
const git=(...args)=>execFileSync('git',['-C',process.argv[2],...args],{encoding:'utf8'});
const sha=git('rev-parse','HEAD').trim();
const docs=new Map(),sources=new Map(),files=new Map();
const plugin=new api.Plugin();
const vault=plugin.app.vault={
  getName:()=> 'Test kernel',on(){},getAllLoadedFiles:()=>[...files.values()],
  getMarkdownFiles:()=>[...files.values()].filter(f=>f.extension==='md'),
  getFileByPath:path=>files.get(path),getAbstractFileByPath:path=>files.get(path),
  createFolder:async path=>files.set(path,{path,children:[]}),
  read:async f=>docs.get(f.path),cachedRead:async f=>docs.get(f.path),
  create:async(path,text)=>{
    assert(!files.has(path));docs.set(path,text);
    files.set(path,{path,extension:'md',stat:{mtime:1,size:text.length}});
  },
  process:async(f,fn)=>{docs.set(f.path,fn(docs.get(f.path)));f.stat.mtime++;}
};
host.requestUrl=async({url})=>{
  const text=sources.get(url.split(sha+'/')[1]);
  assert(text);return {status:200,text};
};
const leaves=[];
plugin.app.workspace.getLeavesOfType=()=>leaves;
plugin.onload();
async function archive(path,needle,expected) {
  const raw=git('show',sha+':'+path);
  sources.set(path,raw);
  const line=raw.split('\n').findIndex(s=>needle.test(s))+1;
  assert(line,needle.source);
  const ref=api.parseRef('https://github.com/fixture/linux/blob/'+sha+'/'+path+'#L'+line);
  const plan=await plugin.archives.prepare(ref);
  const {fn}=plan.analysis;
  assert.equal(fn?.title,expected);
  const saved=await plugin.archives.save(plan,{ref,title:'',note:'test',detail:'',parentId:'',lineNotes:new Map()},{});
  assert.equal(saved.path,'Code/linux/'+path+'.md');
  assert.equal(saved.entry.ref.start,line);
  const entries=api.parseEntries(docs.get(saved.path));
  assert.equal(entries.filter(e=>e.title===expected&&e.kind==='function').length,1);
  assert.equal(saved.entry.kind,'call');
  console.log(expected,path,line,fn.ref.start,fn.ref.end);
}
async function fields(path,name,members){
  const raw=git('show',sha+':'+path);
  sources.set(path,raw);
  const lines=raw.split('\n');
  const refs=new Map();
  for(const member of members){
    const line=lines.findIndex(s=>new RegExp('\\b'+member+'\\s*;').test(s))+1;
    assert(line,member);
    const ref=api.parseRef('https://github.com/fixture/linux/blob/'+sha+'/'+path+'#L'+line);
    const save=async()=>plugin.archives.save(await plugin.archives.prepare(ref),
      {ref,title:'',note:'',detail:'',parentId:'',lineNotes:new Map()},{});
    const node=await save();
    assert.equal(node.entry.title,member);
    plugin.index.clear();
    assert.equal((await save()).entry.id,node.entry.id);
    refs.set(name+'.'+member,line);
  }
  const entries=api.parseEntries(docs.get('Code/linux/'+path+'.md'));
  assert.equal(entries[0].title,'struct '+name);
  assert.deepEqual(entries.slice(1).map(e=>e.ref.start),[...refs.values()].sort((a,b)=>a-b));
  return refs;
}
(async()=>{
  const el=document.body.createDiv();
  const panel=new api.KnowledgePanel(el,plugin.library);
  try{
    await archive('fs/namei.c',/status\s*=\s*d_revalidate\(dentry, nd->flags\)/,'lookup_fast()');
    await archive('fs/overlayfs/namei.c',/ovl_lookup_layer\(upperdir/,'ovl_lookup()');
    await archive('fs/overlayfs/namei.c',/err\s*=\s*ovl_lookup_single\(base/,'ovl_lookup_layer()');
    assert.equal(docs.size,2);
    const members=await fields('include/linux/dcache.h','dentry',['d_inode','d_seq']);
    const ovl=await fields('fs/overlayfs/ovl_entry.h','ovl_inode',['__upperdentry']);
    for(const [path,text] of docs){
      leaves.push({view:{file:files.get(path),getMode:()=> 'source',editor:{cm:mount(text,plugin.extension,path)}}});
    }
    panel.mount();await tick();
    const search=el.querySelector('input');
    for(const name of ['lookup_fast()','ovl_lookup()','ovl_lookup_layer()']){
      search.value=name;search.dispatchEvent(new window.Event('input'));
      const button=[...el.querySelectorAll('.co-k-node')].find(b=>b.textContent.startsWith(name));
      assert(button);button.click();await tick();
      assert.equal(plugin.reader.root.title,name);
      assert.equal(plugin.reader.root.kind,'function');
      plugin.reader.close();
    }
    assert.equal(plugin.library.recent.length,3);
    for(const [name,line] of [...members,...ovl]){
      search.value=name;search.dispatchEvent(new window.Event('input'));
      const button=el.querySelector('.co-k-node[data-kind="field"]');
      assert(button,name);button.click();await tick();
      assert.equal(plugin.reader.root.title,'struct '+name.split('.')[0]);
      assert.equal(+document.querySelector('.co-reader .co-target').dataset.line,line);
      plugin.reader.close();
      console.log(name,line,'replay and jump OK');
    }
    const cm=leaves.find(l=>l.view.file.path.endsWith('/dcache.h.md')).view.editor.cm;
    const entries=()=>api.parseEntries(cm.state.doc.toString());
    plugin.read(cm,entries()[0]);await tick();
    const dcache=sources.get('include/linux/dcache.h').split('\n');
    for(const member of ['d_lru','d_wait']){
      const line=dcache.findIndex(s=>s.includes(member+';'))+1;
      const action=document.querySelector('.co-reader .co-preview-row[data-line="'+line+'"] .co-field-add');
      assert(action,member);action.click();await tick();
      assert(entries().some(e=>e.title===member&&e.ref.start===line),member);
      console.log('dentry.'+member,line,'inline anonymous union action OK');
    }
    plugin.reader.close();
    console.log(sha,'archive, tree, open and recent OK');
  }finally{
    panel.dispose();plugin.onunload();el.remove();
    for(const leaf of leaves)leaf.view.editor.cm.destroy();
  }
})().catch(e=>{console.error(e);process.exitCode=1});
