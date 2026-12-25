const test=require("node:test"),assert=require("node:assert/strict");
const {api,host,mount,tick,window}=require("./host.cjs");
function root(name,range,rev,file,group,title,body=""){
  const url='https://github.com/demo/linux/blob/'+rev.repeat(40)+'/'+file+'#L';
  return '<!-- code-outline format=1 -->\n## '+name+' · '+title+'\n- ['+name+']('+url+range+') <!-- co-type function --> <!-- co-group '+group+' --> ^co-'+group+'-'+rev+'\n'+body.replaceAll('URL',url);
}
const notes={
  "Code/linux/fs/namei.c.md":root('lookup_fast()','1620-L1666','a','fs/namei.c','lookup','6.12','  - [d_revalidate()](URL1645) 缓存验证 <!-- co-type call --> <!-- co-status question --> ^co-check\n')+
    '\n'+root('lookup_fast()','1656-L1702','b','fs/namei.c','lookup','6.18'),
  "Other.md":root('ovl_lookup()','1019-L1359','a','fs/overlayfs/namei.c','ovl','6.12')
};
function setup(t) {
  const docs={...notes};
  const app={workspace:{getLeavesOfType:()=>[]},vault:{getName:()=>'Demo',getMarkdownFiles:()=>Object.keys(docs).map(path=>({path,stat:{mtime:1,size:docs[path].length}})),cachedRead:async f=>docs[f.path]}};
  const index=new api.VaultIndex(app),opened=[];
  const library=new api.KnowledgeLibrary(app,index,async n=>{opened.push(n);library.remember(n)});
  const el=document.body.createDiv();
  const panel=new api.KnowledgePanel(el,library);
  panel.mount();
  t.after(()=>{panel.dispose();el.remove();});
  const q=sel=>{const result=el.querySelector(sel);assert(result,sel);return result;};
  const input=(query)=>{q('input').value=query;q('input').dispatchEvent(new window.Event('input'));};
  return {docs,app,library,index,opened,el,panel,q,input};
}
test('sidebar distinguishes same basename, groups revisions, uses exact version and lists recent',async t=>{
  const {q,el,input,opened,index}=setup(t);
  await tick();
  const {nodes}=await index.refresh();
  const branch=api.knowledgeTree(nodes).children.get("demo/linux").children.get("fs");
  assert.equal(branch.children.get('namei.c').groups.size,2);
  assert.equal(branch.children.get("overlayfs").children.get("namei.c").groups.size,1);
  input('lookup_fast');
  assert.equal(el.querySelectorAll('.co-k-node').length,2);
  assert.match(el.textContent,/6\.12/);assert.match(el.textContent,/6\.18/);
  const version=q('select[aria-label="版本"]');
  version.value="demo/linux@"+'b'.repeat(40);version.onchange();
  assert.equal(el.querySelectorAll('.co-k-node').length,1);
  q('.co-k-node').click();await tick();
  assert.equal(opened[0].entry.ref.start,1656);
  input('');version.value='';version.onchange();
  q('[data-mode="recent"]').click();assert.equal(el.querySelectorAll('.co-k-node').length,1);
  assert.match(q('.co-k-node').textContent,/lookup_fast/);
});
test('sidebar question and pending filters include children, aliases and live note edits',async t=>{
  const {q,el,input,app,panel,library}=setup(t);await tick();
  input('6.12 验证');assert.match(q('.co-k-node').textContent,/d_revalidate/);
  input('');q('[data-mode="question"]').click();
  assert.equal(el.querySelectorAll('.co-k-node').length,1);
  const live=mount(notes['Code/linux/fs/namei.c.md'].replace('co-status question','co-status done'),[],'Code/linux/fs/namei.c.md');
  t.after(()=>live.destroy());
  app.workspace.getLeavesOfType=()=>[{view:{editor:{cm:live}}}];
  await panel.reload();
  assert.match(el.textContent,/没有符合/);
  q('[data-mode="pending"]').click();
  assert.equal(el.querySelectorAll('.co-k-node').length,1); // still an unlinked call
  q('[data-mode="tree"]').click();
  const status=q('[aria-label="分析状态"]');status.value='done';status.onchange();
  assert.match(q('.co-k-node').textContent,/d_revalidate/);
  panel.dispose();assert.equal(library.panels.size,0);
});
test('left leaf is created only once and disposed on close',async t=>{
  const {app,library}=setup(t);
  const prior=host.ItemView;
  host.ItemView=class{contentEl=document.body.createDiv()};
  t.after(()=>{host.ItemView=prior});
  let created=0,shown=0;
  const leaf={setViewState:async state=>{
    assert.equal(state.type,api.KNOWLEDGE_VIEW);
    created++;leaf.view=library.create(leaf);await leaf.view.onOpen();
  }};
  Object.assign(app.workspace,{getLeftLeaf:()=>leaf,revealLeaf:async l=>{assert.equal(l,leaf);shown++},
    getLeavesOfType:type=>type===api.KNOWLEDGE_VIEW&&created?[leaf]:[]});
  await library.show();await library.show();
  assert.equal(created,1);assert.equal(shown,2);
  assert.equal(leaf.view.getDisplayText(),'源码知识库');
  await leaf.view.onClose();leaf.view.contentEl.remove();
});

test("knowledge rows show only the node title while preserving hover details and searchable notes",async t=>{
  const {input,q,el}=setup(t);await tick();
  input("缓存验证");
  const hit=q(".co-k-node");
  assert.equal(hit.textContent,"d_revalidate()");
  assert(!hit.querySelector("small, .co-k-state, .co-k-glyph"));
  assert.match(hit.title,/L1645/);assert.match(hit.title,/6\.12/);
  assert.match(hit.title,/缓存验证/);assert.match(hit.title,/有疑问/);
  assert.match(hit.getAttribute("aria-description"),/缓存验证/);
  for(const mode of ["pending","question"]){
    q('[data-mode="'+mode+'"]').click();
    assert.equal(el.querySelectorAll(".co-k-node").length,1);
    assert.equal(q(".co-k-node").textContent,"d_revalidate()");
  }
});

test("choosing a version keeps nested functions, calls and branches out of the source catalogue",async t=>{
  const {docs,library,panel,el,q,input,opened}=setup(t);
  const path="Code/linux/fs/namei.c.md";
  docs[path]=root('d_move()','1-L90','a','fs/dcache.c','move','6.12',[
    '  - [__d_move()](URL3) <!-- co-type call --> ^co-call',
    '    - [__d_move()](URL4-L60) <!-- co-type function --> ^co-inner',
    '      - [if (p == target)](URL7) 分支 <!-- co-type flow --> <!-- co-status question --> ^co-if',
    '      - [else](URL9) 回退分支 ^co-else',
    '- [standalone](URL91) ^co-standalone',
  ].join('\n'));
  delete docs["Other.md"];
  library.index.clear();await panel.reload();
  const titles=()=>[...el.querySelectorAll('.co-k-node')].map(b=>b.textContent);
  const version=q('[aria-label="版本"]');
  version.value='demo/linux@'+'a'.repeat(40);version.onchange();
  assert.deepEqual(titles(),['d_move()','standalone']);
  assert.equal(q('[data-mode="tree"]').textContent,'源码 2');
  assert.deepEqual([...el.querySelectorAll('.co-k-count')].map(b=>b.textContent),['2','2','2']);
  assert.equal(q('[data-mode="question"]').textContent,'疑问 1');
  input('分支');
  assert.deepEqual(titles(),['if (p == target)','else']);
  assert.equal(q('.co-k-owner').textContent,'d_move()');
  q('.co-k-node').click();await tick();
  assert.equal(opened[0].entry.id,'co-if');
  input('');
  assert.deepEqual(titles(),['d_move()','standalone']);
  q('[data-mode="recent"]').click();
  assert.deepEqual(titles(),['if (p == target)']);
  q('[data-mode="tree"]').click();
  const status=q('[aria-label="分析状态"]');
  status.value='question';status.onchange();
  assert.equal(q('.co-k-owner').textContent,'d_move()');
  assert.deepEqual(titles(),['if (p == target)']);
  status.value='all';status.onchange();
  version.value='';version.onchange();
  assert.equal(q('[data-mode="tree"]').textContent,'源码 2');
});

test("shared revisions and indented lists keep their own roots and searchable children",async t=>{
  const {docs,library,panel,el,q,input,opened}=setup(t);
  const path="Code/linux/fs/namei.c.md",sha="c".repeat(40);
  const source=api.parseEntries(docs[path])[0].ref;
  const shifted=api.migratedRef(api.versionTarget(source,sha).ref,{start:1630,end:1676});
  docs[path]=docs[path].replace(" ^co-lookup-a"," "+api.reuseMarker(source,shifted,"6.19")+" ^co-lookup-a");
  docs["Other.md"]=[
    "<!-- code-outline format=1 -->","## 独立大纲",
    "  - [独立片段]("+shifted.url+") ^co-separate",
    "    - [内层函数]("+shifted.url+") <!-- co-type function --> ^co-nested",
  ].join("\n");
  library.index.clear();await panel.reload();
  library.select("demo/linux@"+sha);
  assert.deepEqual([...el.querySelectorAll('.co-k-node')].map(b=>b.textContent),['lookup_fast()','独立片段']);
  input("缓存验证");
  assert.equal(q(".co-k-owner").textContent,"lookup_fast()");
  q(".co-k-node").click();await tick();
  assert.equal(opened[0].entry.ref.sha,sha);assert.equal(opened[0].entry.ref.start,1655);
  input("内层函数");
  assert.equal(q(".co-k-owner").textContent,"独立片段");
  assert.equal(q(".co-k-node").textContent,"内层函数");
});
