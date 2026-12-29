const test=require("node:test"),assert=require("node:assert/strict");
const {api,host,mount,window,warnings,tick,undo}=require("./host.cjs");
const base="https://github.com/test/linux/blob/";
const ref=(file,lines,sha="a")=>api.parseRef(base+sha.repeat(40)+"/"+file+"#L"+lines);
const c="fs/namei.c",h="include/linux/dcache.h",sourcePath="Namei.md",targetPath="Dcache.md";
const code=["int lookup_fast() {","  if (rcu) {","    check(parent->d_seq, nd->seq);","  }","}"];
const fields=["struct dentry {","  int d_seq;","  int d_flags;","};","struct nameidata {","  unsigned seq;","};"];
const text=[
  "<!-- code-outline format=1 -->","## lookup_fast",
  "- [lookup_fast()]("+ref(c,"1-L5").url+") <!-- co-type function --> ^co-root",
  "  - [RCU]("+ref(c,"2-L4").url+") <!-- co-type flow --> ^co-rcu",
  "    - [check()]("+ref(c,3).url+") 原简注 <!-- co-type call --> [[#^co-root|函数定义]] ^co-call",
  "      <!-- co-detail -->","      保留说明 [[Dcache#^co-test]]","      <!-- /co-detail -->"
].join("\n");
const blank=r=>({ref:r,note:"",detail:"",title:"",lineNotes:new Map(),parentId:""});
const add=(s,line,sha)=>{const r=ref(h,line,sha);return api.archiveEdit(api.inspectArchive(s,r,fields),blank(r),{}).text;};
const header=add(add(add("",2),3),6);
const indexed=(s,path)=>api.parseEntries(s).map(entry=>({path,entry}));
const resolve=file=>file.endsWith(".md")?file:file+".md";
const nodes=indexed(header,targetPath),dseq=nodes[1],flags=nodes[2],seq=nodes[4];
const origin=indexed(text,sourcePath),source=origin[2];
const record=(src,target=dseq,object="parent",operation="校验",note="复核父目录")=>{
  const rows=api.accessIndex([src,...nodes],resolve).from(src);
  const detail=api.editAccess(src,rows,undefined,{target,link:"Dcache#^"+target.entry.id,input:{line:3,object,operation,note}});
  return {...src,entry:{...src.entry,detail}};
};
const save=(src,doc=text)=>{
  const tree=new api.OutlineTree(doc),n=tree.byId.get(src.entry.id);
  return api.applyText(doc,tree.edit(n,{...src.entry,parentId:n.parent?.entry.id||""}));
};
test("one call, multiple objects and fields, deduplication, edits and unlink preserve hand-written prose",()=>{
  const first=record(source),both=record(first,seq,"nd","读取","比较值");
  const full=record(record(both,dseq,"child"),dseq,"parent","读取");
  assert.equal(record(full).entry.detail,full.entry.detail);
  const doc=save(full),entries=indexed(doc,sourcePath),lookup=api.accessIndex([...entries,...nodes],resolve);
  assert.equal(entries[2].entry.target,"#^co-root");
  assert.equal(lookup.to(dseq).length,3);assert.equal(lookup.to(seq).length,1);
  assert.equal(lookup.to(dseq)[0].owner.entry.title,"lookup_fast()");
  const rows=lookup.from(entries[2]);assert.equal(rows.length,4);
  let detail=entries[2].entry.detail;
  for(const r of rows.reverse())detail=api.editAccess({...source,entry:{...source.entry,detail}},[],r.access);
  assert.equal(detail,source.entry.detail);
  assert.equal(save({...source,entry:{...source.entry,detail}},doc),text);
  const revised=record(first,dseq,"parent","校验","补充");
  assert.equal(api.accesses(revised.entry.detail).length,1);
  assert.equal(api.accesses(revised.entry.detail)[0].note,"补充");
});
test("ordinary links, fenced examples and inline code are not accesses; distinguish broken and stale links",()=>{
  const src=record(source),raw=api.accesses(src.entry.detail)[0].raw;
  assert.deepEqual(api.accesses(["[[Dcache#^"+dseq.entry.id+"]]","~~~markdown",raw,"~~~","    "+raw,"plain "+raw].join("\n")),[]);
  const changed=(s)=>({...src,entry:{...src.entry,detail:s}});
  const check=(s,all)=>api.accessIndex([s,...all],resolve).from(s)[0];
  assert.match(check(src,[]).error,/目标/);
  const broken=check(changed(raw.replace(/\[\[Dcache[^\]]+\]\]/,"")),nodes);
  assert.match(broken.error,/目标/);assert.equal(broken.access.note,"复核父目录");
  assert.match(check(changed(raw.replace(dseq.entry.id,flags.entry.id)),nodes).error,/不匹配/);
  assert.match(check(changed(raw.replace("L3 ","L4 ")),nodes).error,/范围/);
  const copied={...src,entry:{...src.entry,ref:ref(c,3,"b")}};
  assert.match(check(copied,nodes).error,/来源版本/);
  const shared={...src,shared:{origin:src.entry.ref,root:"co-root"}};
  assert.equal(api.accessIndex([src,shared,...nodes],resolve).to(dseq).length,1);
  assert.throws(()=>record(copied),/同一提交/);
  assert.throws(()=>record({...src,entry:{...src.entry,detail:"~~~"}}),/未闭合/);
});
test("field picker respects exact versions, permalink ranges and block links",()=>{
  const other=indexed(add("",2,"b"),"Other.md");
  const choices=q=>api.fieldChoices([...nodes,...other],source,q,resolve);
  for(const q of ["dentry.d_seq",ref(h,2).url,"[[Dcache#^"+dseq.entry.id+"|自定义]]"])assert.deepEqual(choices(q),[dseq]);
  assert.deepEqual(choices(ref(h,2,"b").url),[]);
  assert.deepEqual(api.expressions(code[2]),[{object:"parent",field:"d_seq"},{object:"nd",field:"seq"}]);
  assert.deepEqual(api.expressions("obj.field"),[{object:"obj",field:"field"}]);
});
test("move field tree and rename file, rebuild access index from Markdown after ID collision",()=>{
  const docs=new Map([[sourcePath,save(record(source))],[targetPath,header],["Moved.md","existing ^"+dseq.entry.id]]);
  const plan=api.planTransfer(docs,{source:targetPath,id:nodes[0].entry.id,destination:"Moved.md",mode:"move"},resolve);
  for(const e of plan.edits)docs.set(e.path,e.after);
  const all=[...docs].flatMap(([path,s])=>indexed(s,path));
  const moved=all.find(n=>n.entry.id===plan.idMap.get(dseq.entry.id));
  assert.notEqual(moved.entry.id,dseq.entry.id);
  assert.equal(api.accessIndex(all,resolve).to(moved).length,1);
  const renamed={...moved,path:"Renamed.md"};
  const updated=indexed(docs.get(sourcePath).replaceAll("Moved#","Renamed#"),sourcePath);
  assert.equal(api.accessIndex([...updated,renamed],resolve).to(renamed).length,1);
});

function setup(t,initial=text,include=true){
  const p=new api.Plugin(),views=[],files=new Map(),texts=new Map();
  const file=(path,s)=>{
    const f={path,extension:"md",stat:{mtime:1,size:s.length}};
    files.set(path,f);texts.set(path,s);return f;
  };
  p.app.vault={on(){},getMarkdownFiles:()=>[...files.values()].filter(f=>f.extension),
    getFileByPath:path=>files.get(path),getAbstractFileByPath:path=>files.get(path),
    read:async f=>texts.get(f.path),cachedRead:async f=>texts.get(f.path),
    createFolder:async path=>files.set(path,{path,children:[]}),create:async(path,s)=>file(path,s),
    process:async(f,fn)=>{texts.set(f.path,fn(texts.get(f.path)));f.stat.mtime++}};
  p.app.workspace.getLeavesOfType=()=>views;
  p.app.metadataCache={getFirstLinkpathDest:key=>files.get(resolve(key))};
  host.requestUrl=async({url})=>({status:200,text:(url.endsWith(h)?fields:code).join("\n")});
  p.onload();
  const open=(path,s)=>{
    const cm=mount(s,p.extension,path);
    views.push({view:{file:file(path,s),getMode:()=>"source",editor:{cm},save:async()=>texts.set(path,cm.state.doc.toString())}});
    return cm;
  };
  const v=open(sourcePath,initial),fieldView=include&&open(targetPath,header);
  t.after(()=>{p.onunload();for(const l of views)l.view.editor.cm.destroy();document.querySelectorAll(".co-modal").forEach(m=>m.remove())});
  return {v,fieldView,p,texts,views};
}
const q=sel=>{const el=document.querySelector(sel);assert(el,sel+" "+String(warnings.at(-1)));return el;};
const click=async sel=>{q(sel).click();await tick()};
const type=(sel,value)=>{const el=q(sel);el.value=value;el.dispatchEvent(new window.Event("input",{bubbles:true}))};
test("select line with two operands, navigate both ways, restore filters and undo only one access",async t=>{
  const {p,v,fieldView}=setup(t);
  p.read(v,origin[0].entry);await tick();
  await click('.co-reader [data-line="3"] .co-preview-number');
  await click(".co-reader .co-link-field");
  const choose=async(object,op)=>{
    const button=[...document.querySelectorAll(".co-access-bar button")].find(b=>b.textContent.startsWith(object+" →"));
    assert(button);button.click();q(".co-access-op").value=op;
    assert.equal(q(".co-access-object").value,object);
    if(object==="nd")type(".co-field-search","nameidata.seq");
    await click(".co-access-save");
  };
  await choose("parent","校验");
  assert.equal(api.accesses(api.parseEntries(v.state.doc.toString())[2].detail).length,1);
  await click('.co-reader [data-line="3"] .co-preview-number');
  await click(".co-reader .co-link-field");await choose("nd","读取");
  const saved=v.state.doc.toString();p.index.clear();
  const entry=api.parseEntries(saved)[2];
  assert.equal(api.accesses(entry.detail).length,2);
  assert.equal(entry.target,"#^co-root");assert.equal(fieldView.state.doc.toString(),header);
  await click('.co-reader [title="关联字段 check()"]');
  await click(".co-access-list .co-index-result");
  assert.equal(p.reader.root.title,"struct dentry");
  assert.equal(+q(".co-reader .co-target").dataset.line,2);
  await click('.co-reader .co-field-row .co-field-trigger');
  await click('.co-reader [title="已记录访问 d_seq"]');
  type('.co-access-bar input[type="search"]',"lookup_fast");
  const op=q('.co-access-bar select[aria-label="筛选操作"]');op.value="校验";op.onchange();
  q(".co-access-list").scrollTop=32;
  await click(".co-access-list .co-index-result");
  assert.equal(p.reader.root.title,"lookup_fast()");
  assert.equal(+q(".co-reader .co-target").dataset.line,3);
  await click('.co-reader [title="后退"]');
  assert.equal(p.reader.root.title,"struct dentry");
  assert.equal(q('.co-access-bar input[type="search"]').value,"lookup_fast");
  assert.equal(q('.co-access-bar select[aria-label="筛选操作"]').value,"校验");
  assert.equal(q(".co-access-list").scrollTop,32);
  document.querySelector(".co-access-modal").remove();
  await click('.co-reader [title="后退"]');
  assert.equal(p.reader.root.title,"lookup_fast()");
  await click(".co-access-unlink");
  assert.equal(api.accesses(api.parseEntries(v.state.doc.toString())[2].detail).length,1);
  assert(undo(v));assert.equal(v.state.doc.toString(),saved);
});
test("linking a line survives Modal.open saving its own selection, even without a recorded field",async t=>{
  const {p,v}=setup(t);
  const line="    spin_lock_nested(&dentry->d_lock, 2);";
  host.requestUrl=async()=>({status:200,text:code.with(2,line).join("\n")});
  p.read(v,origin[0].entry);await tick();
  await click('.co-reader [data-line="3"] .co-preview-number');
  await click(".co-reader .co-link-field");
  assert.doesNotMatch(q(".co-access-modal").textContent,/TypeError/);
  assert.equal(q(".co-access-selection").textContent,line.trim());
  assert.equal(q(".co-access-line").value,"3");
  assert.equal(q(".co-access-object").value,"dentry");
  assert.equal(q(".co-field-search").value,"d_lock");
  assert(q(".co-access-more").open);
  assert.match(q(".co-field-choices").textContent,/未找到同版本字段/);
  assert.equal(v.state.doc.toString(),text);
});

test("pointer release on the field button keeps the original click target while source text remains selected",async t=>{
  const {p,v}=setup(t);
  p.read(v,origin[0].entry);await tick();
  const cell=q('.co-reader [data-line="3"] .co-preview-text');
  const node=cell.firstChild.firstChild||cell.firstChild;
  const sel=window.getSelection(),range=document.createRange(),word="parent->d_seq",start=node.textContent.indexOf(word);
  range.setStart(node,start);range.setEnd(node,start+word.length);
  sel.removeAllRanges();sel.addRange(range);
  cell.dispatchEvent(new window.MouseEvent("pointerup",{bubbles:true}));
  const link=q(".co-reader .co-link-field");
  sel.removeAllRanges();sel.addRange(range);
  for(const event of ["pointerdown","pointerup"])link.dispatchEvent(new window.MouseEvent(event,{bubbles:true}));
  assert(link.isConnected,"pointerup replaced the button before click");
  link.click();await tick();
  assert.equal(q(".co-access-selection").textContent,word);
  assert.equal(q(".co-access-object").value,"parent");
  assert.equal(q(".co-field-search").value,"d_seq");
  await click('.co-quick-op[data-operation="读取"]');
  const entry=api.parseEntries(v.state.doc.toString())[2];
  assert.equal(api.accesses(entry.detail)[0].qualified,"dentry.d_seq");
});

test("inline selection prefill and first-time definition from permanent link",async t=>{
  const {p,v,texts}=setup(t,text,false);
  p.read(v,origin[0].entry);await tick();
  const cell=q('.co-reader [data-line="3"] .co-preview-text');
  const node=cell.firstChild.firstChild||cell.firstChild;
  const sel=window.getSelection(),range=document.createRange();
  const pos=node.textContent.indexOf("parent->d_seq");
  range.setStart(node,pos);range.setEnd(node,pos+"parent->d_seq".length);
  sel.removeAllRanges();sel.addRange(range);
  cell.dispatchEvent(new window.Event("pointerup",{bubbles:true}));
  await click(".co-link-field");
  assert.equal(q(".co-access-object").value,"parent");
  assert.equal(q(".co-field-search").value,"d_seq");
  type(".co-field-search",ref(h,2).url);
  await click(".co-access-bar button");
  await click(".co-node-form:has(.co-archive-mode) > .co-form-actions .mod-cta");
  assert.equal(texts.size>=2,true);assert.equal(v.state.doc.toString(),text);
  await click(".co-access-save");
  assert.equal(api.accesses(api.parseEntries(v.state.doc.toString())[2].detail).length,1);
});
test("edit ordinary prose without exposing or losing access metadata, stale range needs repair",async t=>{
  const doc=save(record(source));
  const {p,v}=setup(t,doc);
  p.edit(v,api.parseEntries(doc)[2]);await tick();
  const detail=q(".co-modal textarea");
  assert.equal(detail.value,source.entry.detail);
  detail.value="新说明";
  await click(".co-modal .mod-cta");
  const next=api.parseEntries(v.state.doc.toString())[2];
  assert.equal(api.accesses(next.detail).length,1);
  assert.equal(api.accessDetail(next.detail).includes("<!-- co-access"),false);
  assert.equal(api.accessDetail(next.detail).startsWith("新说明"),true);
  assert(undo(v));assert.equal(v.state.doc.toString(),doc);
});
test("replace dangling target and preserve both the call and scenario text, undo restores the broken record",async t=>{
  const doc=save(record(source)).replace("Dcache#^"+dseq.entry.id,"Deleted#^co-gone");
  const {p,v}=setup(t,doc);
  p.fieldAccess(v,api.parseEntries(doc)[2]);await tick();
  assert.match(q(".co-access-list").textContent,/待修复/);
  await click(".co-access-edit");
  assert.equal(q(".co-access-note").value,"复核父目录");
  await click(".co-access-save");
  const after=api.parseEntries(v.state.doc.toString())[2];
  assert.equal(after.target,"#^co-root");
  assert.equal(api.accesses(after.detail)[0].link,"Dcache#^"+dseq.entry.id);
  assert(undo(v));assert.equal(v.state.doc.toString(),doc);
});
test("source and target are rechecked at submit; no clobber or dangling association",async t=>{
  const {p,v,fieldView}=setup(t);
  p.fieldAccess(v,source.entry,{line:3,text:"parent->d_seq"});await tick();
  fieldView.dispatch({changes:{from:0,to:fieldView.state.doc.length,insert:""}});
  await click(".co-access-save");
  assert.match(String(warnings.at(-1)),/目标已变化/);
  assert.equal(v.state.doc.toString(),text);
  assert(undo(fieldView));
  v.dispatch({changes:{from:v.state.doc.toString().indexOf("保留说明"),insert:"新"}});
  await click(".co-access-save");
  assert.match(String(warnings.at(-1)),/来源已变化/);
  assert.equal(v.state.doc.toString(),text.replace("保留说明","新保留说明"));
});
test("same-note links, version filters and re-confirmation for independently copied versions",async t=>{
  const local={...dseq,path:sourcePath};
  const input={line:3,object:"parent",operation:"校验",note:""};
  const detail=api.editAccess(source,[],undefined,{target:local,link:"#^"+local.entry.id,input});
  const localSrc={...source,entry:{...source.entry,detail}};
  assert.equal(api.accessIndex([localSrc,local],resolve).to(local).length,1);
  const headerB=add("",2,"b");
  const next=indexed(headerB,targetPath)[1];
  const migrated={...source,entry:{...source.entry,detail:record(source).entry.detail,ref:ref(c,3,"b")}};
  const all=[...nodes,next,migrated],stale=api.accessIndex(all,resolve);
  assert.equal(stale.to(next).length,0);assert.equal(stale.to(dseq).length,0);
  const rows=stale.from(migrated);
  const fixed=api.editAccess(migrated,rows,rows[0].access,{target:next,link:"Dcache#^"+next.entry.id,input});
  const repaired={...migrated,entry:{...migrated.entry,detail:fixed}};
  assert.equal(api.accessIndex([repaired,next],resolve).to(next).length,1);
  const {p,fieldView}=setup(t,save(record(source)));
  fieldView.dispatch({changes:{from:fieldView.state.doc.length,insert:"\n"+headerB}});
  p.fieldAccess(fieldView,dseq.entry);await tick();
  const versions=q('.co-access-bar select[aria-label="字段版本"]');
  assert.equal(versions.options.length,2);
  assert.equal(q(".co-access-list").querySelectorAll("button").length,1);
  versions.selectedIndex=1;versions.onchange();
  assert.equal(q(".co-access-list").querySelectorAll("button").length,0);
});

test("keyboard shortcut picks the exact member over substrings, one operation saves and undo restores the selection source",async t=>{
  const {p,v}=setup(t);
  p.read(v,origin[0].entry);await tick();
  const codePane=q(".co-reader .co-preview-code");codePane.scrollTop=54;
  const cell=q('.co-reader [data-line="3"] .co-preview-text');
  const node=cell.firstChild.firstChild||cell.firstChild;
  const sel=window.getSelection(),range=document.createRange(),word="nd->seq",start=node.textContent.indexOf(word);
  range.setStart(node,start);range.setEnd(node,start+word.length);sel.removeAllRanges();sel.addRange(range);
  cell.dispatchEvent(new window.Event("pointerup",{bubbles:true}));
  q(".co-reader .co-selection").dispatchEvent(new window.KeyboardEvent("keydown",{key:"l",bubbles:true}));
  await tick();
  assert.equal(q(".co-access-object").value,"nd");
  assert.match(q(".co-quick-fields").textContent,/nameidata.seq/);
  await click('.co-quick-op[data-operation="读取"]');
  const entry=api.parseEntries(v.state.doc.toString())[2],a=api.accesses(entry.detail)[0];
  assert.deepEqual([a.operation,a.qualified,a.object,a.line],["读取","nameidata.seq","nd",3]);
  assert.equal(q(".co-reader .co-preview-code").scrollTop,54);
  assert.equal(entry.target,"#^co-root");
  const notice=warnings.at(-1);
  notice.querySelector("button").click();await tick();
  assert.equal(v.state.doc.toString(),text);
});
test("ambiguous fields require a pick even when a recent target exists, stale undo cannot affect later work",async t=>{
  const previous=Object.getOwnPropertyDescriptor(window,"localStorage"),storage=new Map();
  Object.defineProperty(window,"localStorage",{configurable:true,value:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)}});
  t.after(()=>Object.defineProperty(window,"localStorage",previous));
  const {p,v,fieldView}=setup(t);
  const extra=add("",2).replaceAll("dentry","other");
  fieldView.dispatch({changes:{from:fieldView.state.doc.length,insert:"\n"+extra}});
  const open=async()=>{p.fieldAccess(v,api.parseEntries(v.state.doc.toString())[2],{line:3,text:"parent->d_seq"});await tick()};
  await open();
  assert.equal(q(".co-field-choices").value,"");
  assert(q(".co-quick-op").disabled);
  const matches=document.querySelectorAll(".co-quick-pick");assert.equal(matches.length,2);
  matches[1].click();
  await click('.co-quick-op[data-operation="校验"]');
  assert.equal(api.accesses(api.parseEntries(v.state.doc.toString())[2].detail)[0].qualified,"other.d_seq");
  const notice=warnings.at(-1);
  v.dispatch({changes:{from:0,insert:"more\n"}});
  const current=v.state.doc.toString();
  notice.querySelector("button").click();
  assert.equal(v.state.doc.toString(),current);
  await open();
  assert.match(q(".co-quick-pick").textContent,/other.d_seq/);
  assert(q(".co-quick-op").disabled);
});

test("context menu and pending selection survive reopen without modifying the note or guessing a substring",async t=>{
  const previous=Object.getOwnPropertyDescriptor(window,"localStorage"),storage=new Map(),menu=new Map();
  Object.defineProperty(window,"localStorage",{configurable:true,value:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)}});
  const old=host.Menu;
  host.Menu=class {
    addItem(cb){cb({setTitle:title=>({onClick:fn=>menu.set(title,fn)})})}
    showAtMouseEvent(){}
  };
  t.after(()=>{Object.defineProperty(window,"localStorage",previous);host.Menu=old});
  const {p,v,fieldView}=setup(t);
  p.read(v,origin[0].entry);await tick();
  const cell=q('.co-reader [data-line="3"] .co-preview-text');
  const node=cell.firstChild.firstChild||cell.firstChild;
  const sel=window.getSelection(),range=document.createRange(),word="nd->seq",start=node.textContent.indexOf(word);
  range.setStart(node,start);range.setEnd(node,start+word.length);sel.removeAllRanges();sel.addRange(range);
  cell.dispatchEvent(new window.Event("pointerup",{bubbles:true}));
  const original=fieldView.state.doc.toString();
  fieldView.dispatch({changes:{from:0,to:fieldView.state.doc.length,insert:add("",2)}});
  cell.dispatchEvent(new window.MouseEvent("contextmenu",{bubbles:true,cancelable:true}));
  menu.get("关联字段…")();await tick();
  assert(q(".co-quick-op").disabled);
  await click(".co-keep-access");assert.equal(v.state.doc.toString(),text);
  p.reader.close();
  fieldView.dispatch({changes:{from:0,to:fieldView.state.doc.length,insert:original}});
  p.fieldAccess(v,source.entry);await tick();
  await click(".co-resume-access");
  assert.equal(q(".co-access-object").value,"nd");
  await click('.co-quick-op[data-operation="读取"]');
  const entry=api.parseEntries(v.state.doc.toString())[2];
  assert.equal(api.accesses(entry.detail)[0].qualified,"nameidata.seq");
  p.fieldAccess(v,entry);await tick();
  assert(!document.querySelector(".co-resume-access"));
});

test("source labels resolve the exact record across nested nodes, preserve code and update on unlink and undo",async t=>{
  let initial=save(record(source));
  initial=save(record(indexed(initial,sourcePath)[0],seq,"nd","读取","访问当前值"),initial);
  const {p,v}=setup(t,initial);
  p.read(v,api.parseEntries(initial)[0]);await tick();
  const tag='.co-reader .co-preview-row[data-line="3"] .co-line-field';
  const tags=()=>[...document.querySelectorAll(tag)];
  assert.deepEqual(tags().map(x=>x.textContent),["读取nameidata.seq","校验dentry.d_seq"]);
  assert.equal(document.querySelectorAll(".co-reader .co-line-field").length,2);
  assert.match(tags()[1].title,/parent[\s\S]*复核父目录/);
  assert.equal(q('.co-reader [data-line="3"] .co-preview-text').textContent,code[2]);
  assert(!document.querySelector('.co-reader [data-node="co-root"] .co-detail-toggle'));
  assert.equal(q('.co-reader [data-node="co-call"] .co-access-open').textContent,"d_seq");
  await click('.co-reader [data-node="co-call"] .co-detail-toggle');
  assert.match(q(".co-reader-detail").textContent,/保留说明/);
  assert.doesNotMatch(q(".co-reader-detail").textContent,/co-access|复核父目录/);
  const tools=q('.co-reader [data-node="co-call"] .co-reader-item-tools');
  assert(tools.hidden);
  await click('.co-reader [data-node="co-call"] .co-reader-more');
  assert(!tools.hidden);
  await click('.co-reader [data-node="co-root"] .co-reader-more');
  assert(tools.hidden);
  tags()[1].click();await tick();
  assert.equal(document.querySelectorAll(".co-access-list .co-index-result").length,1);
  assert.match(q(".co-access-list").textContent,/dentry.d_seq/);
  assert(!document.querySelector(".co-access-line"));
  await click(".co-access-unlink");await tick();
  assert.deepEqual(tags().map(x=>x.textContent),["读取nameidata.seq"]);
  assert(undo(v));await tick();await tick();
  assert.equal(tags().length,2);
  assert.equal(v.state.doc.toString(),initial);
});
test("focused access opens one of several records on a line and offers the full list",async t=>{
  const doc=save(record(record(source),seq,"nd","写入","写入当前值"));
  const {v,p}=setup(t,doc);
  p.read(v,api.parseEntries(doc)[0]);await tick();
  await click('.co-reader .co-line-field[data-operation="写入"]');
  assert.match(q(".co-access-list").textContent,/nameidata.seq/);
  assert.doesNotMatch(q(".co-access-list").textContent,/dentry.d_seq/);
  await click(".co-access-all");
  assert.equal(document.querySelectorAll(".co-access-list .co-index-result").length,2);
  assert(q(".co-access-line"));
});
test("only live source coordinates receive labels, including inline previews",async t=>{
  const src=record(source),doc=save(src),{v}=setup(t,doc);
  const entry=src.entry;
  assert.equal(api.lineAccesses({...entry,ref:ref(c,3,"b")},[]).size,0);
  assert.equal(api.lineAccesses({...entry,ref:ref(c,2)},[]).size,0);
  await click('[data-co-id="co-root"] .co-title');
  assert.equal(q('[data-co-id="co-root"] [data-line="3"] .co-line-field').textContent,"校验dentry.d_seq");
  assert.equal(v.state.doc.toString(),doc);
});
