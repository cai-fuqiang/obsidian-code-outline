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
  // Existing tests exercise the retained full catalogue and its nested entry tree.
  library.save("navigation","full");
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
test('temporary notes can be found by status in the pending sidebar',async t=>{
  const {docs,panel,q,el}=setup(t);
  await tick();
  docs["Rust.md"]=root("config_path()","1-L4","a","src/config.rs","config","main",
    "  - [is_none_or](URL2) 语法笔记 <!-- co-status draft --> ^co-syntax\n"+
    "  - [exists](URL3) 已归纳 <!-- co-status organized --> ^co-exists\n");
  await panel.reload();
  q('[data-mode="pending"]').click();
  const status=q('select[aria-label="分析状态"]');
  status.value="draft";status.onchange();
  assert.equal(status.selectedOptions[0].textContent,"待整理");
  assert.equal(el.querySelectorAll(".co-k-node").length,1);
  assert.match(q(".co-k-node").textContent,/is_none_or/);
  status.value="organized";status.onchange();
  assert.equal(el.querySelectorAll(".co-k-node").length,0);
  q('[data-mode="tree"]').click();
  assert.match(q(".co-k-node").textContent,/exists/);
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

test("search shows source context and highlights notes while ordinary rows keep a single title",async t=>{
  const {input,q,el}=setup(t);await tick();
  input("缓存验证");
  const hit=q(".co-k-node");
  assert.equal(hit.querySelector(".co-k-text").textContent,"d_revalidate()");
  assert.equal(hit.querySelector(".co-k-context mark").textContent,"缓存验证");
  assert.match(hit.querySelector(".co-k-context").textContent,/fs\/namei.c:1645/);
  assert.equal(hit.querySelector(".co-k-state").title,"有疑问");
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
  const titles=()=>[...el.querySelectorAll('.co-k-text')].map(b=>b.textContent);
  const version=q('[aria-label="版本"]');
  version.value='demo/linux@'+'a'.repeat(40);version.onchange();
  assert.deepEqual(titles(),['d_move()','standalone']);
  assert.equal(q('[data-mode="tree"]').textContent,'源码 2');
  assert.deepEqual([...el.querySelectorAll('.co-k-count')].map(b=>b.textContent),['2']);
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
  assert.equal(q(".co-k-text").textContent,"内层函数");
});

function memory(t){
  const data=new Map(),old=Object.getOwnPropertyDescriptor(window,"localStorage");
  Object.defineProperty(window,"localStorage",{configurable:true,value:{getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)}});
  t.after(()=>Object.defineProperty(window,"localStorage",old));
}
async function kata(t){
  const ctx=setup(t),{docs,library,panel}=ctx;
  for(const key in docs)delete docs[key];
  const prefix="runtime-rs/crates/runtimes/virt_container/src/factory/";
  // Reconstruct the visible paths, with synthetic IDs, line ranges and extra nodes.
  const files=[
    [prefix+"mod.rs",["init_factory_command()","new_factory()"]],
    [prefix+"template.rs",["template::create()","prepare_template_files()","save_to_template()"]],
    ["tools/kata-ctl/src/args.rs",["struct FactoryArgs","config","template"]],
    ["config/mod.rs",["TomlConfig::get_default_config_file_list()"]],
    ["tools/kata-ctl/src/main.rs",["run()","main()"]]
  ];
  for(const [i,[path,names]] of files.entries()){
    docs[path+".md"]=names.map((name,j)=>{
      const text=root(name,String(j+1),"a",path,"g"+i+j,"demo");
      return name.startsWith("struct ")?text.replace("co-type function","co-type struct"):text;
    }).join("\n");
  }
  library.index.clear();await panel.reload();
  library.select("demo/linux@"+"a".repeat(40));
  return ctx;
}
const keypress=(el,key,isComposing=false)=>el.dispatchEvent(new window.KeyboardEvent("keydown",{key,isComposing,cancelable:true}));
test("Kata navigation flattens files, compresses directory chains, restores layout, scroll and folds",async t=>{
  memory(t);
  const {q,el,input,opened,library,app,index}=await kata(t);
  assert.equal(el.querySelectorAll(".co-k-node").length,11);
  assert.match(el.textContent,/factory\/template.rs/);
  assert.match(el.textContent,/config\/mod.rs/);
  const save=[...el.querySelectorAll(".co-k-node")].find(n=>n.textContent==="save_to_template()");
  save.click();await tick();assert.equal(opened[0].entry.title,"save_to_template()");
  q(".co-k-results").scrollTop=115;
  q('[data-layout="tree"]').click();
  const path="runtime-rs/crates/runtimes/virt_container/src/factory";
  const dir=q('summary[title="'+path+'"]');
  assert.match(dir.textContent,/runtime-rs\/…\/factory/);
  dir.click();await tick();
  input("nf");assert.equal(el.querySelector("details"),null);
  assert.equal(q(".co-k-text").textContent,"new_factory()");
  assert.equal(q(".co-k-text").querySelectorAll("mark").length,2);
  keypress(q("input"),"Enter",true);assert.equal(opened.length,1);
  keypress(q("input"),"Enter");await tick();assert.equal(opened[1].entry.title,"new_factory()");
  keypress(q("input"),"Escape");
  assert.equal(q('summary[title="'+path+'"]').parentElement.open,false);
  const another=document.body.createDiv(),other=new api.KnowledgePanel(another,new api.KnowledgeLibrary(app,index,async()=>{}));
  other.mount();await tick();t.after(()=>{other.dispose();another.remove()});
  assert.equal(another.querySelector('[data-layout="tree"]').getAttribute("aria-pressed"),"true");
  q('[data-layout="list"]').click();
  assert.equal(q(".co-k-results").scrollTop,115);
  q('[aria-label="全部折叠"]').click();
  assert.equal(el.querySelectorAll(".co-k-catalog details[open]").length,0);
});
test("Kata search ranks and highlights names ahead of paths, supports keyboard and kind filter",async t=>{
  const {q,el,input,opened}=await kata(t);
  input("factory");
  assert.equal(q(".co-k-text").textContent,"struct FactoryArgs");
  assert.equal(q("mark").textContent,"Factory");
  keypress(q("input"),"ArrowDown");keypress(q("input"),"Enter");await tick();
  assert.equal(opened[0].entry.title,"init_factory_command()");
  input("factory template");
  assert.equal(q(".co-k-text").textContent,"create()");
  assert.match(q(".co-k-context").textContent,/template/);
  assert.match(q(".co-k-node").title,/template::create/);
  input("");
  const kind=q('[aria-label="节点类型"]');kind.value="struct";kind.onchange();
  assert.equal(el.querySelectorAll(".co-k-node").length,1);
  assert.equal(q(".co-k-text").textContent,"struct FactoryArgs");
});

test("favorites use the existing store, survive reopen, respect version, and never silently follow a moved note",async t=>{
  memory(t);
  const {app,index,el,q,opened,library,docs,panel,input}=setup(t);
  await tick();input("lookup_fast");
  q('.co-k-star').click();await tick();
  assert.equal(opened.length,0);
  const saved=new api.Favorites(app).read();
  assert.equal(saved.length,1);
  assert.equal(saved[0].id,"co-lookup-a");
  input("");
  q(".co-k-quick .co-k-node").click();await tick();
  assert.equal(opened[0].entry.ref.sha,"a".repeat(40));
  assert.equal(el.querySelectorAll(".co-k-quick").length,1);
  library.select("demo/linux@"+"b".repeat(40));
  assert.equal(el.querySelector(".co-k-quick"),null);
  library.select("");
  const other=new api.KnowledgeLibrary(app,index,async()=>{});
  assert.deepEqual(other.favorites.read(),saved);
  const path=saved[0].path;docs["Moved.md"]=docs[path];delete docs[path];
  index.clear();await panel.reload();
  assert.match(q(".co-k-quick").textContent,/待核对/);
  assert(!el.querySelector(".co-k-quick .co-k-node"));
  q('[aria-label="移除失效收藏"]').click();
  assert.deepEqual(library.favorites.read(),[]);
  assert.equal(opened.length,1);
});
test("reader locates the exact child inside a folded revision and preserves active search",async t=>{
  const {el,q,library,input,index}=setup(t);
  await tick();
  const child=(await index.refresh()).nodes.find(n=>n.entry.id==="co-check");
  q('[aria-label="全部折叠"]').click();
  library.remember(child);
  const current=q('.co-k-catalog [aria-current="true"]');
  assert.equal(current.textContent,"d_revalidate()");
  assert.equal(current.closest("details:not([open])"),null);
  q('[aria-label="全部折叠"]').click();
  q('[aria-label="定位当前节点"]').click();
  assert.equal(q('.co-k-catalog [aria-current="true"]').closest("details:not([open])"),null);
  input("ovl_lookup");
  q("input").focus();
  library.remember(child);
  assert.equal(document.activeElement,q("input"));
  assert.equal(q("input").value,"ovl_lookup");
  assert.equal(q(".co-k-text").textContent,"ovl_lookup()");
  input("");
  const version="demo/linux@"+"b".repeat(40);
  library.select(version);q('[aria-label="定位当前节点"]').click();
  assert.equal(library.version,version);
  assert.equal(el.querySelector('[aria-current="true"]'),null);
});
test("search steps across pages, no hit never opens, and filter chips can be cleared separately",async t=>{
  const {q,el,input,docs,index,panel,opened}=setup(t);
  delete docs["Other.md"];
  docs["Code/linux/fs/namei.c.md"]=Array.from({length:95},(_,i)=>root("n"+i+"()",String(i+1),"a","fs/namei.c","n"+i,"v")).join("\n");
  index.clear();await panel.reload();input("n");
  assert.equal(el.querySelectorAll(".co-k-node").length,80);
  for(let i=0;i<82;i++)keypress(q("input"),"ArrowDown");
  keypress(q("input"),"ArrowUp");keypress(q("input"),"Enter");await tick();
  assert.equal(opened[0].entry.title,"n81()");
  assert.equal(q(".is-selected .co-k-text").textContent,"n81()");
  input("nonsense");keypress(q("input"),"Enter");assert.equal(opened.length,1);
  input("n81");
  const kind=q('[aria-label="节点类型"]'),status=q('[aria-label="分析状态"]');
  kind.value="function";kind.onchange();status.value="done";status.onchange();
  assert.equal(el.querySelectorAll(".co-k-node").length,0);
  q('[aria-label="移除筛选 已理解"]').click();
  assert.equal(kind.value,"function");assert.equal(q(".co-k-text").textContent,"n81()");
});
test("same file suffixes, status, type and multiple terms resolve to the correct source",async t=>{
  const {q,el,docs,index,panel,input}=setup(t);
  docs["X.md"]=root("foo_a()","1","a","one/src/mod.rs","a","v");
  docs["Y.md"]=root("foo_b()","2","a","two/src/mod.rs","b","v");
  index.clear();await panel.reload();
  assert.match(el.textContent,/one\/src\/mod.rs/);
  assert.match(el.textContent,/two\/src\/mod.rs/);
  input("foo two/src");
  assert.equal(q(".co-k-text").textContent,"foo_b()");
  input("");
  const kind=q('[aria-label="节点类型"]');
  kind.value="call";kind.onchange();
  assert.equal(q(".co-k-owner").textContent,"lookup_fast()");
  assert.equal(q(".co-k-text").textContent,"d_revalidate()");
});

const {byText,wait}=require("./reference-fixture.cjs");
const sample=require("fs").readFileSync("tests/fixtures/mixed-vfs/VFS-Call-Chain.md","utf8");
async function entriesPanel(t){
  const env=setup(t);
  env.docs["Chain.md"]=sample;
  await env.panel.reload();
  const popup=()=>document.querySelector(".co-entry-paths");
  const trace=async (query="lookup_fast")=>{
    env.input(query);
    const b=env.q('.co-k-row:has([data-kind="function"][title*="adc21867"]) .co-k-trace');
    b.focus();b.click();await tick();return b;
  };
  t.after(()=>document.body.querySelectorAll(".co-dialog").forEach(d=>d.remove()));
  return {...env,trace,popup};
}
test("trace uses hidden callers, restores keyboard focus and opens only the entry",async t=>{
  const {q,popup,trace,opened,library,docs}=await entriesPanel(t);
  const kind=q('[aria-label="节点类型"]');kind.value="function";kind.onchange();
  const trigger=await trace();
  assert.equal(opened.length,0);assert.deepEqual(library.recent,[]);
  assert.deepEqual([...popup().querySelectorAll(".co-entry-line")].map(b=>b.textContent),["L2415","L2049","L2418","L2049"]);
  popup().querySelector("button").dispatchEvent(new window.KeyboardEvent("keydown",{key:"Escape",bubbles:true}));
  assert.equal(document.activeElement,trigger);assert.equal(q("input").value,"lookup_fast");
  trigger.click();await tick();byText(popup(),"从入口阅读").click();await tick();
  assert.equal(opened[0].entry.id,"co-path");assert.equal(library.recent.length,1);
  assert.equal(docs["Chain.md"],sample);
});
test("manual business name, star and invalid bindings are independent, with explicit repair",async t=>{
  const {docs,library,panel,q,input,popup,trace}=await entriesPanel(t);
  await trace("walk_component");byText(popup(),"设为阅读入口").click();
  popup().querySelector("input").value="路径分量查找";
  byText(popup(),"保存").click();await wait();
  input("路径分量查找");
  assert.equal(q(".co-k-text").textContent,"walk_component()");
  assert.equal(q(".co-k-type").textContent,"⚑");
  q(".co-k-star").click();await tick();assert.equal(library.favorites.read().length,1);
  await trace();assert.match(popup().textContent,/路径分量查找/);assert.doesNotMatch(popup().textContent,/2415/);
  byText(popup(),"继续向上").click();assert.match(popup().textContent,/2418/);
  popup().dispatchEvent(new window.KeyboardEvent("keydown",{key:"Escape"}));
  input("");q('[data-layout="entries"]').click();q('[aria-label="展开下游 walk_component()"]').click();
  assert.match(q(".co-k-downstream").textContent,/2049/);
  docs["Moved.md"]=docs["Chain.md"];delete docs["Chain.md"];await panel.reload();
  q('[aria-label="重新绑定入口"]').click();await tick();
  const pick=[...document.querySelectorAll(".co-index-result")].find(b=>b.textContent.includes("walk_component()"));
  pick.click();await wait();
  assert.match([...library.entries.marks.keys()][0],/Moved/);
  await trace("walk_component");byText(popup(),"取消阅读入口").click();await wait();
  assert.equal(library.entries.marks.size,0);assert.equal(library.favorites.read().length,1);
  assert.equal(docs["Moved.md"],sample);
});
test("stale paths and stale async query results cannot open a reader",async t=>{
  const {trace,docs,popup,index,opened,input}=await entriesPanel(t);
  await trace();docs["Chain.md"]=sample.replace("[[#^co-lookup|函数定义]]","");index.clear();
  byText(popup(),"从入口阅读").click();await tick();
  assert.equal(opened.length,0);assert.match(popup().textContent,/刷新/);
  popup().dispatchEvent(new window.KeyboardEvent("keydown",{key:"Escape"}));
  docs["Chain.md"]=sample;index.clear();await trace();
  byText(popup(),"从入口阅读").click();input("walk");await tick();
  assert.equal(opened.length,0);
});
test("an unlinked site stays unlinked and dispatch requires a target before showing paths",async t=>{
  const {input,q,popup}=await entriesPanel(t);
  input("co-slow-call");q(".co-k-trace").click();await tick();
  assert(byText(popup(),"关联定义"));assert(!byText(popup(),"从入口阅读"));
  popup().dispatchEvent(new window.KeyboardEvent("keydown",{key:"Escape"}));
  input("co-dispatch");q(".co-k-trace").click();await tick();
  assert.match(popup().textContent,/选择已确认目标/);assert(!byText(popup(),"从入口阅读"));
  popup().querySelector("button").click();assert.match(popup().textContent,/条件实现.*依据/);
});
test("entry storage belongs to the vault, retains the source URL and never matches a rebound block",async t=>{
  const storage=new Map(),old=Object.getOwnPropertyDescriptor(window,"localStorage");
  Object.defineProperty(window,"localStorage",{configurable:true,value:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)}});
  t.after(()=>Object.defineProperty(window,"localStorage",old));
  const {app,index,docs,library,panel,q,input}=await entriesPanel(t);
  const g=await library.entries.fresh(),node=g.catalog.locate("Chain.md","co-walk");
  await assert.rejects(library.entries.set(g.catalog.locate("Chain.md","co-fast-call"),"bad"),/函数定义/);
  await library.entries.set(node,"lookup_fast");await tick();
  input("lookup_fast");assert.equal(q(".co-k-text").textContent,"lookup_fast()");
  const reopened=new api.KnowledgeLibrary(app,index,async()=>{});
  assert.equal(reopened.entries.marks.size,1);
  assert.equal([...reopened.entries.marks.keys()][0],JSON.stringify(["Chain.md","co-walk",node.entry.ref.url]));
  app.vault.getName=()=>"OtherVault";
  assert.equal(new api.KnowledgeLibrary(app,index,async()=>{}).entries.marks.size,0);
  docs["Chain.md"]=sample.replace("2036-L2060","2035-L2060");index.clear();await panel.reload();
  await assert.rejects(library.entries.set(node,"rename"),/更换源码/);
  input("");q('[data-layout="entries"]').click();q('[aria-label="移除失效入口"]').click();
  assert.equal(library.entries.marks.size,0);
});
test("entry view remembers downstream folds and independent scroll, menu works from keyboard",async t=>{
  const {q,el,input,popup}=await entriesPanel(t);
  const pane=q(".co-k-results");pane.scrollTop=49;
  q('[data-layout="entries"]').click();
  q('[aria-label="展开下游 link_path_walk()"]').click();pane.scrollTop=90;
  q('[data-layout="list"]').click();assert.equal(pane.scrollTop,49);
  q('[data-layout="entries"]').click();assert.equal(pane.scrollTop,90);
  assert.equal(q('[aria-label="展开下游 link_path_walk()"]').getAttribute("aria-expanded"),"true");
  assert.equal(el.querySelectorAll(".co-k-downstream .co-k-node").length,2);
  input("walk_component");q(".co-k-node").dispatchEvent(new window.KeyboardEvent("keydown",{key:"F10",shiftKey:true}));await tick();
  assert(byText(popup(),"追溯入口"));assert(byText(popup(),"设为阅读入口"));
});
test("entry tree keeps leaf and branch rows together, including deep cycle call sites",async t=>{
  const {docs,panel,q,opened,el}=setup(t);
  const call=(name,line)=>'  - ['+name+'()](URL'+line+') <!-- co-type call --> [[#^co-'+name+'-a|函数定义]] ^co-site-'+line+'\n';
  const fn=(name,range,body)=>root(name+'()',range,'a','factory.rs',name,'v1',body);
  docs["Factory.md"]=[
    fn("handle","1-L10",call("init",2)),
    fn("init","11-L20",call("validate",12)+call("create",14)),
    fn("validate","21-L30",""),
    fn("create","31-L40",call("init",35))
  ].join('\n');
  await panel.reload();
  q('[data-layout="entries"]').click();
  for(const name of ["handle","init","create"])q('[aria-label="展开下游 '+name+'()"]').click();
  const group=q(".co-k-entries .co-k-downstream .co-k-downstream");
  const [leaf,branch]=group.querySelectorAll(":scope > .co-k-row");
  assert.equal(leaf.querySelector(".co-k-text").textContent,"validate()");
  assert.equal(leaf.querySelector("[aria-expanded]"),null);
  assert.equal(branch.querySelector("[aria-expanded]").getAttribute("aria-expanded"),"true");
  const deep=group.querySelector(".co-k-downstream");
  assert.equal(deep.style.getPropertyValue("--co-k-depth"),"4");
  assert.equal(deep.querySelector("[aria-expanded]"),null);
  const site=deep.querySelector(".co-k-site");
  assert.match(site.textContent,/循环.*L35/);
  site.click();await tick();
  assert.equal(opened[0].entry.id,"co-site-35");
  q('[data-layout="list"]').click();
  assert.equal(el.querySelector(".co-k-entries"),null);
});

test("type grouping is a read-only per-revision projection",async t=>{
  const {docs,el,q}=setup(t);await tick();
  const before=JSON.stringify(docs),select=q(".co-file-order");
  select.value="type";select.onchange();
  assert.match(el.textContent,/函数定义 · aaaaaaaa/);
  assert.match(el.textContent,/函数定义 · bbbbbbbb/);
  assert.equal(JSON.stringify(docs),before);
});
