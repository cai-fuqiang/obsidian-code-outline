const test=require("node:test"),assert=require("node:assert/strict");
const {api,host,undo,warnings,window}=require("./host.cjs");
const {setup,source,def,ref,byText,wait}=require("./reference-fixture.cjs");
const indexed=(path,s)=>api.parseEntries(s).map(entry=>({entry,path}));
const all=()=>[...indexed("Code/Caller.md",source),...indexed("Def.md",def)];
const fields=["- [struct dentry]("+ref("33-L39")+") <!-- co-decl struct dentry 33 39 --> ^co-struct",
  "  - [d_seq]("+ref("35")+") <!-- co-field dentry.d_seq 35 35 --> ^co-seq"].join("\n");
const storage=()=>{
  const values=new Map();
  return {values,getItem:key=>values.get(key)??null,setItem:(key,v)=>values.set(key,v)};
};
const app=name=>({vault:{adapter:{getBasePath:()=>name}}});
const modal=()=>document.querySelector(".co-excerpt-modal");
const show=async p=>{p.commands.find(c=>c.id==="open-excerpt-basket").callback();await wait();return modal();};
const pick=(el,id)=>el.querySelector('[data-node="co-'+id+'"] input.co-excerpt-check');
const count=el=>Number(el.querySelector(".co-basket-count").textContent);

test("persist only coordinates in vault scope, maintain separate arrivals and restore their order",()=>{
  const db=storage(),get=(vault="a")=>new api.ExcerptBasket(app(vault),()=>db);
  const b=get(),nodes=all(),[,call,target,child]=nodes;
  const other={...call,entry:{...call.entry,id:"co-second"}};
  const via={call,definition:target},via2={call:other,definition:target};
  b.toggle(child,via);b.toggle(child,via2);b.toggle(child);b.move(2,-1);
  const restored=get(),catalog=new api.ReferenceCatalog({},[...nodes,other]);
  assert.equal(get("b").size,0);
  assert.deepEqual(restored.review(catalog).map(r=>r.item.via?.call.id),["co-call",undefined,"co-second"]);
  assert.equal(restored.status(child,via).count,3);
  assert.ok(restored.review(catalog).every(r=>!r.error));
  assert.doesNotMatch([...db.values.values()][0],/加锁|原简注|手写内容|lineNotes|detail/);
  restored.toggle(child,via2);
  assert.equal(get().status(child,via).checked,true);
  assert.equal(get().status(child,via2).checked,false);
  restored.clear();assert.equal(get().size,0);
});

test("do not overwrite unreadable drafts, retry failed saves including an explicit clear",()=>{
  const db=storage(),get=()=>new api.ExcerptBasket(app("a"),()=>db);
  const [root]=all(),b=get();
  b.toggle(root);
  const key=[...db.values.keys()][0];
  for(const bad of ["{",'{"version":2,"items":[]}','{"version":1,"items":[{}]}']){
    db.values.set(key,bad);
    const broken=get();
    assert.equal(broken.locked,true);assert.equal(broken.toggle(root),false);
    assert.equal(db.getItem(key),bad);
    broken.clear();assert.equal(get().locked,false);
  }
  const write=db.setItem;
  db.setItem=()=>{throw Error("full")};
  b.clear();assert.match(b.warning,/清空/);
  b.toggle(root);assert.match(b.warning,/丢失/);assert.equal(b.size,1);
  db.setItem=write;b.save();assert.equal(get().size,1);assert.equal(b.warning,"");
});

test("changed source, failed note, duplicate ID and field replacement remain visible and do not rebind",()=>{
  const [root,call]=all(),[,field]=indexed("fields.md",fields);
  const b=new api.ExcerptBasket(app("b"),storage);
  b.toggle(root);b.toggle(call);b.toggle(field);
  const changed={...root,entry:{...root.entry,ref:api.parseRef(ref(9))}};
  assert.equal(b.status(changed).stale,true);assert.equal(b.toggle(changed),false);
  const c=new api.ReferenceCatalog({},[changed,call,call,...indexed("fields.md",fields.replace("dentry.d_seq","dentry.d_lock"))]);
  const rows=b.review(c);
  assert.match(rows[0].error,/更换源码/);assert.match(rows[1].error,/重复/);assert.match(rows[2].error,/字段/);
  const failed=b.review(new api.ReferenceCatalog({},[root,call],["fields.md"]));
  assert.match(failed[2].error,/读取失败/);assert.equal(failed[0].error,"");
  assert.equal(b.size,3);
});

test("six selections survive view changes, reader close and reload, insert as a new block with one undo",async t=>{
  const db=storage();
  const previous=Object.getOwnPropertyDescriptor(window,"localStorage");
  Object.defineProperty(window,"localStorage",{configurable:true,value:db});
  t.after(()=>Object.defineProperty(window,"localStorage",previous));
  const {open,p}=setup(t);
  host.requestUrl=async()=>({status:200,text:"int f(){}\n".repeat(50)});
  const text=source+"\n  - [检查]("+ref(5)+") ^co-third";
  const caller=open("Code/Caller.md",text);
  byText(caller.dom,"逻辑浏览").click();byText(caller.dom,"选择步骤").click();
  const boxes=caller.dom.querySelectorAll(".co-excerpt-check");
  assert.equal(boxes.length,3);boxes.forEach(b=>b.click());
  byText(caller.dom,"大纲").click();assert.equal(count(caller.dom),3);
  byText(caller.dom,"Markdown").click();assert.equal(count(caller.dom),3);
  const dest=open("Def.md"),reader=p.read(dest,api.parseEntries(def)[0]);
  const root=reader.contentEl;
  byText(root,"选择步骤").click();
  pick(root,"def").click();pick(root,"lock").click();
  const struct=open("Struct.md",fields);
  p.read(struct,api.parseEntries(fields)[0]);
  pick(root,"seq").click();
  assert.equal(count(root),6);assert.equal(count(caller.dom),6);
  root.querySelector(".co-basket").click();await wait();
  assert.equal(byText(modal(),"插入当前笔记").disabled,true);
  byText(modal(),"继续选择").click();reader.close();
  assert.equal(p.basket.size,6);
  p.onunload();
  const next=setup(t);
  next.docs.set("Code/Caller.md",text);next.docs.set("Struct.md",fields);
  const prior="说明\n\n后文",topic=next.open("Topic.md",prior);
  topic.dispatch({selection:{anchor:3}});
  const m=await show(next.p);
  assert.equal(m.querySelectorAll(".co-excerpt-row").length,6);
  m.querySelector('[aria-label="上移第 6 步"]').click();await wait();
  byText(m,"插入当前笔记").click();await wait();
  assert.equal(modal(),null,warnings.at(-1));
  const [block]=api.parseReferences(topic.state.doc.toString());
  assert.deepEqual(block.links.map(l=>l.link.split("#^")[1]),["co-move","co-call","co-third","co-def","co-seq","co-lock"]);
  assert.equal(next.p.basket.size,6);
  undo(topic);assert.equal(topic.state.doc.toString(),prior);
  assert.equal(caller.state.doc.toString(),text);assert.equal(dest.state.doc.toString(),def);
  assert.equal(struct.state.doc.toString(),fields);
});

test("selection reveals the reader outline temporarily and respects manual toggles",t=>{
  const {open,p}=setup(t);
  host.requestUrl=async()=>({status:200,text:"x\n".repeat(50)});
  for(const [path,text,id] of [["Def.md",def,"lock"],["Struct.md",fields,"seq"]]){
    const reader=p.read(open(path,text),api.parseEntries(text)[0]),root=reader.contentEl;
    // jsdom doesn't evaluate the narrow reader's container query.
    root.createEl("style",{text:".co-reader-list {display:none} .co-show-tree .co-reader-list {display:block}"});
    const shell=root.querySelector(".co-reader-shell"),toggle=root.querySelector('[title="切换大纲"]');
    const select=()=>byText(root,"选择步骤").click(),finish=()=>byText(root,"收起选择").click();
    const visible=()=>getComputedStyle(root.querySelector(".co-reader-list")).display!=="none";
    const hidden=()=>shell.classList.contains("co-hide-tree");
    assert.ok(!visible()&&!hidden());
    select();
    assert.ok(visible()&&!hidden());
    pick(root,id).click();
    finish();
    assert.ok(!visible()&&!hidden());
    assert.equal(pick(root,id),null);

    toggle.click();
    assert.ok(visible());
    toggle.click();
    assert.ok(hidden());
    select();
    assert.ok(visible()&&!hidden());
    assert.ok(pick(root,id).checked);
    finish();
    assert.ok(hidden()&&!visible());

    select();
    toggle.click();
    assert.ok(hidden()&&!visible());
    toggle.click();
    finish();
    assert.ok(visible()&&!hidden());
    reader.close();
  }
});

test("back restores the call site but a direct jump to a historical root selects independently",async t=>{
  const {open,p}=setup(t);
  host.requestUrl=async()=>({status:200,text:"x\n".repeat(50)});
  const dest=open("Def.md"),struct=open("Struct.md",fields),caller=open("Code/Caller.md");
  const reader=p.read(caller,api.parseEntries(source)[0]),root=reader.contentEl;
  byText(root,"选择步骤").click();
  await reader.follow(api.parseEntries(source)[1]);
  pick(root,"lock").click();
  p.read(struct,api.parseEntries(fields)[0]);
  root.querySelector('[title="后退"]').click();
  assert.ok(pick(root,"lock").checked);
  p.read(struct,api.parseEntries(fields)[0]);
  p.read(dest,api.parseEntries(def)[0]);
  assert.equal(pick(root,"lock").checked,false);
  pick(root,"lock").click();
  const rows=p.basket.review(new api.ReferenceCatalog({},all()));
  assert.deepEqual(rows.map(row=>row.item.via?.call.id),["co-call",undefined]);
});

test("two mounted flows and the direct reader share checks and clean up subscriptions",async t=>{
  const {open,p}=setup(t);
  host.requestUrl=async()=>({status:200,text:"x\n".repeat(50)});
  const a=open("Def.md"),b=open("Def.md");
  for(const v of [a,b]){byText(v.dom,"逻辑浏览").click();byText(v.dom,"选择步骤").click();}
  const first=v=>v.dom.querySelector(".co-flow-path input");
  first(a).click();assert.equal(first(b).checked,true);
  const reader=p.read(b,api.parseEntries(def)[0]);
  byText(reader.contentEl,"选择步骤").click();
  assert.equal(pick(reader.contentEl,"lock").checked,true);
  pick(reader.contentEl,"lock").click();
  assert.equal(first(a).checked,false);assert.equal(first(b).checked,false);
  reader.close();a.destroy();b.destroy();
  assert.equal(p.basket.listeners.size,0);
});

test("guard destination selection, text and active editor, block literal lines and inline prose",async t=>{
  const {open,p}=setup(t);
  p.basket.toggle(all()[0]);
  for(const text of ["---\n\n---","~~~\n\n~~~","正文"]){
    const v=open("T"+text.length+".md",text);
    v.dispatch({selection:{anchor:text.includes("\n")?4:0}});
    const m=await show(p);
    assert.ok(byText(m,"插入当前笔记").disabled);byText(m,"继续选择").click();
  }
  const topic=open("Topic.md","\n");
  for(const change of [()=>topic.dispatch({selection:{anchor:1}}),()=>topic.dispatch({changes:{from:1,insert:"\n"}}),()=>open("Other.md","")]){
    const m=await show(p);
    assert.ok(!byText(m,"插入当前笔记").disabled);
    change();const before=topic.state.doc.toString();
    byText(m,"插入当前笔记").click();await wait();
    assert.match(warnings.at(-1),/笔记或光标/);
    assert.equal(topic.state.doc.toString(),before);byText(m,"继续选择").click();
  }
});

test("repair a missing source in place, confirm repeated replacement, never edit the sources",async t=>{
  const {open,p}=setup(t);
  const [root,call,target]=all();
  p.basket.toggle(root);p.basket.toggle(call);
  const trimmed=source.split("\n").slice(0,3).join("\n"),v=open("Code/Caller.md",trimmed);
  const m=await show(p);
  assert.ok(byText(m,"复制摘录").disabled);assert.match(m.textContent,/节点已删除/);
  byText(m,"重新选择").click();await wait();
  const results=document.querySelectorAll(".co-index-result");
  results[0].click();await wait();assert(byText(m,"确认替换"));byText(m,"取消").click();
  byText(m,"重新选择").click();await wait();document.querySelectorAll(".co-index-result")[1].click();await wait();byText(m,"确认替换").click();await wait();
  assert.equal(byText(m,"复制摘录").disabled,false);
  assert.equal(p.basket.status(target).checked,true);
  assert.equal(v.state.doc.toString(),trimmed);
  assert.deepEqual([...m.querySelectorAll("strong")].map(e=>e.textContent),["1. d_move()","2. __d_move()"]);
});

test("exporting existing repeated references stays isolated from the basket",async t=>{
  const {open,p}=setup(t);
  const [root,call]=all();p.basket.toggle(root);
  const v=open("Topic.md",api.flowText([call,call].map(node=>({node,depth:0}))));
  await wait();byText(v.dom,"白板流程图").click();await wait();
  assert.equal(modal().querySelectorAll(".co-excerpt-row").length,2);
  byText(modal(),"移除").click();await wait();byText(modal(),"取消").click();
  assert.equal(p.basket.size,1);assert.equal(p.basket.status(root).checked,true);
});

test("changing the first step keeps the selected folder, a collision after preview requires confirmation",async t=>{
  const {open,p,docs}=setup(t);
  const [root,,target]=all(),writes=[];
  p.app.vault.getAbstractFileByPath=path=>docs.has(path)?{path}:null;
  p.app.vault.createFolder=async()=>{};p.app.vault.create=async(path,text)=>{writes.push(path);docs.set(path,text);return {path}};
  p.app.workspace.getLeaf=()=>({openFile:async()=>{}});
  open("Topic.md","");p.basket.toggle(root);p.basket.toggle(target);
  const m=await show(p);
  assert.match(m.textContent,/Flows\/linux\/流程总结.md/);
  m.querySelector('[aria-label="上移第 2 步"]').click();await wait();
  assert.match(m.textContent,/Flows\/linux\/流程总结.md/);
  docs.set("Flows/linux/流程总结.md","prior");
  byText(m,"新建流程笔记").click();await wait();
  assert.deepEqual(writes,[]);assert.match(m.textContent,/Flows\/linux\/流程总结 2.md/);
  byText(m,"新建流程笔记").click();await wait();
  assert.deepEqual(writes,["Flows/linux/流程总结 2.md"]);assert.equal(p.basket.size,2);
  assert.equal(docs.get("Flows/linux/流程总结.md"),"prior");
});

test("edits during an asynchronous source check and stale basket previews cannot write",async t=>{
  const {open,p}=setup(t);
  const [root,call]=all();
  const v=open("Code/Caller.md"),topic=open("Topic.md","");
  p.basket.toggle(root);
  const m=await show(p),refresh=p.index.refresh.bind(p.index);
  let release;
  p.index.refresh=async view=>{
    const result=await refresh(view);
    await new Promise(resolve=>release=resolve);
    return result;
  };
  byText(m,"插入当前笔记").click();await wait();
  v.dispatch({changes:{from:0,insert:"说明\n"}});
  release();await wait();
  assert.equal(topic.state.doc.length,0);assert.match(warnings.at(-1),/读取期间笔记已变化/);
  byText(m,"插入当前笔记").click();await wait();
  p.index.refresh=refresh;p.basket.toggle(call);release();await wait();
  assert.equal(topic.state.doc.length,0);
  assert.equal(m.querySelectorAll(".co-excerpt-row").length,2);
});

test("a changed call context must be explicitly replaced before exporting a direct selection",async t=>{
  const {open,p}=setup(t);
  const [,call,target,child]=all();
  p.basket.toggle(child,{call,definition:target});
  open("Code/Caller.md",source.replace("Def#","Other#"));
  const m=await show(p);
  assert.match(m.textContent,/调用关系已变化/);
  byText(m,"重新选择").click();await wait();
  const row=[...document.querySelectorAll(".co-index-result")].find(b=>b.textContent.includes("获取父目录锁"));
  row.click();await wait();
  assert.match(m.textContent,/改为直接选择/);
  assert.equal(p.basket.status(child).checked,false);
  byText(m,"确认替换").click();await wait();
  assert.equal(p.basket.status(child).checked,true);
  assert.equal(byText(m,"复制摘录").disabled,false);
});

test("retry after startup read failure never overwrites an unseen draft, including after clear",()=>{
  const db=storage(),read=db.getItem,get=()=>new api.ExcerptBasket(app("recover"),()=>db);
  const [a,b]=all();
  get().toggle(a);
  const [[key,original]] = db.values;
  const fail=()=>{throw Error("unavailable")};
  db.getItem=fail;
  const retry=get(),append=get(),clear=get();
  append.toggle(b);clear.toggle(b);clear.clear();
  assert.equal(db.values.get(key),original);
  db.getItem=read;
  retry.save();
  assert.equal(retry.status(a).checked,true);
  assert.equal(retry.warning,"");
  append.save();clear.save();
  assert.equal(append.status(b).checked,true);
  assert.equal(clear.size,0);
  assert.equal(clear.conflict.items.length,1);
  assert.equal(db.values.get(key),original);
  clear.save("restore");
  assert.equal(clear.status(a).checked,true);
  const unknown='{"version":2,"items":[]}';
  db.values.set(key,unknown);
  append.save("overwrite");
  assert.equal(db.values.get(key),unknown);
  assert.match(append.warning,/已变化/);
  append.save();
  assert.equal(append.conflict.items,undefined);
  assert.equal(db.values.get(key),unknown);
  append.save("overwrite");
  assert.equal(get().status(b).checked,true);
  assert.equal(append.warning,"");
  db.values.clear();db.getItem=fail;
  const fresh=get();
  db.getItem=read;fresh.toggle(b);
  assert.equal(get().status(b).checked,true);
});

test("a recovered draft and new selections remain separate until the user confirms a choice",async t=>{
  const {p}=setup(t),db=storage(),read=db.getItem;
  const get=()=>new api.ExcerptBasket(p.app,()=>db),[a,b]=all();
  get().toggle(a);
  for(const restore of [true,false]){
    db.getItem=()=>{throw Error("offline")};
    p.basket=get();
    db.getItem=read;
    p.basket.toggle(b);
    const m=await show(p);
    byText(m,"覆盖本机草稿").click();byText(m,"取消").click();
    assert.equal(get().status(a).checked,true);
    assert.equal(p.basket.status(b).checked,true);
    byText(m,restore?"恢复本机草稿":"覆盖本机草稿").click();
    byText(m,restore?"确认恢复":"确认覆盖").click();await wait();
    assert.equal(p.basket.status(restore?a:b).checked,true);
    assert.equal(get().status(restore?a:b).checked,true);
    assert.equal(m.querySelector(".co-basket-warning"),null);
    byText(m,"继续选择").click();
  }
});

test("v1 drafts without lastTitle use the live title or fallback ID in preview and repair",async t=>{
  const {p,docs}=setup(t),db=storage(),get=()=>new api.ExcerptBasket(p.app,()=>db);
  const b=get(),[root,,target]=all();
  b.toggle(root);b.toggle(target);
  const [[key,original]]=db.values,data=JSON.parse(original);
  data.items.forEach(item=>delete item.lastTitle);
  db.values.set(key,JSON.stringify(data));
  p.basket=get();assert.equal(p.basket.locked,false);
  docs.delete(root.path);
  const m=await show(p);
  assert.deepEqual([...m.querySelectorAll("strong")].map(h=>h.textContent),["1. co-move","2. __d_move()"]);
  byText(m,"重新选择").click();await wait();
  document.querySelectorAll(".co-index-result")[1].click();await wait();
  assert.match(m.querySelector(".co-basket-confirm").textContent,/从 co-move · Code\/Caller.md/);
  data.items[0].lastTitle=4;db.values.set(key,JSON.stringify(data));
  assert.ok(get().locked);
});

test("real Markdown block collisions block all exports, including a duplicate added after preview",async t=>{
  const {p,docs,open}=setup(t),[root,call]=all();
  const duplicate="\n\n- [另一个节点]("+ref(28)+") ^co-move";
  docs.set(root.path,source+duplicate);
  const topic=open("Topic.md","");
  p.basket.toggle(root);p.basket.toggle(call);
  const m=await show(p);
  const blocked=()=>{
    assert.match(m.querySelector(".co-excerpt-row").textContent,/块 ID 重复/);
    assert.doesNotMatch(m.querySelectorAll(".co-excerpt-row")[1].textContent,/重复/);
    for(const action of ["插入当前笔记","复制摘录","新建流程笔记","生成白板流程图"])
      assert.ok(byText(m,action).disabled,action);
  };
  blocked();
  byText(m,"重新校验").click();await wait();blocked();
  const clean=source+"\n\n~~~md"+duplicate+"\n~~~";
  const v=open(root.path,clean);
  p.active=p.app.workspace.getLeavesOfType("markdown")[0].view;
  byText(m,"重新校验").click();await wait();
  assert.equal(byText(m,"插入当前笔记").disabled,false);
  v.dispatch({changes:{from:clean.length,insert:"\n正文也有此 ID ^co-move"}});
  byText(m,"插入当前笔记").click();await wait();
  blocked();assert.equal(topic.state.doc.length,0);
});

test("outline header gaps are protected, while insertion before the marker preserves its title and root",async t=>{
  const {p,open}=setup(t);
  p.basket.toggle(all()[2]);
  const before="引言\n\n"+source.replace("## d_move\n","\n## 自定义标题\n\n");
  const v=open("Code/Caller.md",before);
  for(const at of [before.indexOf("\n##"),before.indexOf("\n- [")]){
    v.dispatch({selection:{anchor:at}});
    const m=await show(p);
    assert.ok(byText(m,"插入当前笔记").disabled);
    assert.ok(!byText(m,"复制摘录").disabled);
    byText(m,"继续选择").click();
  }
  v.dispatch({selection:{anchor:3}});
  const m=await show(p);
  byText(m,"插入当前笔记").click();await wait();
  const after=v.state.doc.toString(),tree=new api.OutlineTree(after);
  assert.equal(api.parseReferences(after).length,1);
  assert.equal(tree.markers[0].heading.title,"自定义标题");
  assert.equal(tree.markers[0].first,tree.nodes[0].entry.from);
  undo(v);assert.equal(v.state.doc.toString(),before);
});

test("the stale checkbox focuses repair for the exact call site after reordering",async t=>{
  const {p,open}=setup(t);
  host.requestUrl=async()=>({status:200,text:"x\n".repeat(50)});
  const second=source.split("\n")[3].replace("co-call","co-second");
  const text=source+"\n"+second;
  const [,a,b]=indexed("Code/Caller.md",text),[target,child]=indexed("Def.md",def);
  p.basket.toggle(child,{call:b,definition:target});
  p.basket.toggle(child,{call:a,definition:target});
  p.basket.move(0,1);
  open("Def.md",def.replace("L12-L20","L12-L21"));
  const caller=open(a.path,text),reader=p.read(caller,api.parseEntries(text)[0]);
  byText(reader.contentEl,"选择步骤").click();
  await reader.follow(b.entry);
  const box=pick(reader.contentEl,"lock");
  assert.ok(box.indeterminate);box.click();await wait();
  const rows=modal().querySelectorAll(".co-excerpt-row");
  assert.equal(rows.length,2);
  assert.equal(document.activeElement,byText(rows[1],"重新选择"));
  assert.ok(byText(rows[0],"重新选择"));
});

test("stash snapshots each arrival and displayed depth once, independent of later edits",()=>{
  const db=storage(),basket=new api.ExcerptBasket(app("route"),()=>db);
  const nodes=all(),[root,call,target]=nodes,catalog=new api.ReferenceCatalog({},nodes);
  const session=new api.Excerpt([root,call]);session.toggle(target,{call,definition:target});
  session.arrange([0,1,2]);const rows=session.review(catalog);
  basket.appendReviewed(rows);rows[2].item.via.call.id="co-mutated";rows[2].item.node.id="co-other";
  assert.equal(basket.review(catalog)[2].item.via.call.id,call.entry.id);
  assert.deepEqual(new api.ExcerptBasket(app("route"),()=>db).review(catalog).map(r=>r.depth),[0,1,2]);
});

test("VFS L2418 stash appends flat, nested and repeated manual steps to a nonempty draft and exports v2",async t=>{
  const db=storage(),prev=Object.getOwnPropertyDescriptor(window,"localStorage");
  Object.defineProperty(window,"localStorage",{configurable:true,value:db});
  t.after(()=>Object.defineProperty(window,"localStorage",prev));
  const {open,p}=setup(t),path="Code/linux/fs/namei.c.md",text=require("fs").readFileSync("examples/"+path,"utf8");
  host.requestUrl=async()=>({status:200,text:"line\n".repeat(2500)});
  const view=open(path,text),nodes=indexed(path,text),catalog=new api.ReferenceCatalog(p.app,nodes);
  const r=p.read(view,nodes[0].entry);await wait();await r.follow(nodes.find(n=>n.entry.id==="co-more").entry);await wait();
  p.basket.toggle(nodes.at(-1));
  const expected=[[nodes.at(-1).entry.id,0]];
  const action=async name=>{byText(modal(),name).click();await wait();};
  const rows=()=>[...modal().querySelectorAll(".co-excerpt-row")];
  let notices=0;p.basket.subscribe(()=>notices++);
  for(const mode of ["按调用路径组织","按选择顺序平铺","手动"]){
    p.commands.find(c=>c.id==="save-reading-flow").callback();await wait();
    const ids=r.flowNodes().map(n=>n.entry.id);
    assert.ok(ids.includes("co-more")&&!ids.includes("co-resume"));
    await action(mode==="手动"?"按选择顺序平铺":mode);
    if(mode==="手动"){
      const at=ids.indexOf("co-more");
      for(let i=0;i<2;i++){byText(rows()[at],"再添加一次").click();await wait();ids.splice(at,0,"co-more");}
      byText(rows()[at],"缩进").click();await wait();
    }
    const depths=rows().map(row=>+row.style.getPropertyValue("--step-depth"));
    assert.equal(depths[0],0);assert.equal(depths.length,ids.length);
    expected.push(...ids.map((id,i)=>[id,depths[i]]));
    const before=notices;await action("暂存到摘录篮");assert.equal(notices,before+1);
    const restored=new api.ExcerptBasket(p.app,()=>db).review(catalog);
    assert.deepEqual(restored.map(r=>[r.item.node.id,r.depth]),expected);
    const links=api.parseReferences(api.flowText(restored))[0].links;
    assert.deepEqual(links.map(l=>[l.link.split("#^")[1],l.depth]),expected);
    assert.equal(new Set(links.map(l=>l.id)).size,links.length);
  }
});
