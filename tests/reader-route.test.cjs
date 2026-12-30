const test=require("node:test"),assert=require("node:assert/strict");
const {api,host,window,warnings}=require("./host.cjs");
const {setup,def,source,ref,wait}=require("./reference-fixture.cjs");
const extra="  - [finish()]("+ref(30)+") <!-- co-type call --> [[End#^co-end|函数定义]] ^co-next";
const end="- [finish()]("+ref("35-L50")+") <!-- co-type function --> ^co-end";
const click=s=>{const el=document.querySelector(s);assert(el,s);el.click()};
const next=()=>click('.co-reader [title="前进"]');
const command=(p,id)=>p.commands.find(c=>c.id===id).callback();
function notes(t){
  host.requestUrl=async()=>({status:200,text:"line\n".repeat(80)});
  const {p,open}=setup(t);
  const a=open("Code/Caller.md"),b=open("Def.md",def+"\n"+extra),c=open("End.md",end);
  return {p,a,b,c,open};
}
async function walk(p,a){
  const [root,call]=api.parseEntries(source);
  const r=p.read(a,root);await wait();
  await r.follow(call);await wait();
  document.querySelector(".co-reader .co-preview-code").scrollTop=57;
  await r.follow(api.parseEntries(extra)[0]);await wait();
  assert.equal(r.root.id,"co-end");
  return r;
}
test("the hover button follows an external definition even when the caller has the same block ID",async t=>{
  host.requestUrl=async()=>({status:200,text:"line\n".repeat(40)});
  const {p,open}=setup(t);
  const text=source.replace("^co-move","^co-def");
  const a=open("Code/Caller.md",text),b=open("Def.md",def.replace(" <!-- co-type function"," 说明 <!-- co-type function"));
  const r=p.read(a,api.parseEntries(text)[0]);await wait();
  document.querySelector(".co-reader .co-embedded-title").focus();await wait();
  const card=document.querySelector(".co-reader .co-annotation-definition");
  const go=card.querySelector(".co-annotation-action");
  assert.equal(go.textContent,"进入定义");
  const brief=card.querySelector(".co-annotation-brief");
  brief.click();
  assert(card.isConnected);
  assert.ok(r.view===a);
  go.click();await wait();
  assert.ok(r.view===b);
  assert.equal(r.trail.length,1);
  click('.co-reader [title="后退"]');await wait();
  assert.ok(r.view===a);
  assert.equal(a.state.doc.toString(),text);
});
test("breadcrumbs retain every forward hop, local history and a new branch discard old futures",async t=>{
  const {p,a,b,c}=notes(t);
  const r=await walk(p,a);
  click(".co-crumb");await wait();assert.ok(r.view===a);
  next();await wait();assert.ok(r.view===b);
  assert.equal(document.querySelector(".co-reader .co-preview-code").scrollTop,57);
  next();await wait();assert.ok(r.view===c);
  click('.co-reader [title="后退"]');await wait();
  click('[data-node="co-lock"] .co-reader-name');
  assert.ok(document.querySelector('.co-reader [title="前进"]').disabled);
  click('.co-reader [title="后退"]');next();
  assert.equal(r.active,"co-lock");
  assert.equal(a.state.doc.toString(),source);
});
test("a reused block ID with changed permalink cannot be reached through forward history",async t=>{
  const {p,a,b,c}=notes(t);
  const r=await walk(p,a);click('.co-reader [title="后退"]');await wait();
  c.dispatch({changes:{from:0,to:c.state.doc.length,insert:end.replace("35-L50","36-L50")}});
  next();await wait();assert.ok(r.view===b);assert.match(warnings.at(-1),/变化/);
});
test("vault resume restores a different note and position, rejects stale targets and keeps local resume separate",async t=>{
  const storage=new Map(),old=Object.getOwnPropertyDescriptor(window,"localStorage");
  Object.defineProperty(window,"localStorage",{configurable:true,value:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)}});
  t.after(()=>Object.defineProperty(window,"localStorage",old));
  const {p,a,c,open}=notes(t);
  const r=await walk(p,a);
  document.querySelector(".co-reader .co-preview-code").scrollTop=96;
  r.close();open("Unrelated.md","hello");
  command(p,"resume-vault-reader");await wait();
  assert.ok(p.reader?.view===c);assert.equal(document.querySelector(".co-reader .co-preview-code").scrollTop,96);
  p.reader.close();
  c.dispatch({changes:{from:0,to:c.state.doc.length,insert:end.replace("35-L50","36-L50")}});
  command(p,"resume-vault-reader");await wait();
  assert.ok(!p.reader);assert.match(warnings.at(-1),/变化/);
  p.active={editor:{cm:a},getMode:()=>"source"};command(p,"resume-reader");await wait();assert.ok(p.reader.view===a);
});

test("Alt+G opens the current note directory without reading the vault, graph navigates verified direct calls",async t=>{
  const {p,a,b,c}=notes(t);
  const r=await walk(p,a);click('.co-reader [title="后退"]');await wait();
  const root=document.querySelector(".co-reader");
  const hotkey=()=>root.dispatchEvent(new window.KeyboardEvent("keydown",{key:"g",altKey:true,bubbles:true,cancelable:true}));
  let scans=0;const refresh=p.index.refresh.bind(p.index);p.index.refresh=async(...args)=>{scans++;return refresh(...args)};
  hotkey();assert.equal(scans,0);
  const input=document.querySelector(".co-reading-map input");
  assert.equal(document.querySelectorAll(".co-map-item").length,4);
  input.value="加锁";input.dispatchEvent(new window.Event("input"));
  assert.equal(document.querySelectorAll(".co-map-item").length,1);
  input.dispatchEvent(new window.KeyboardEvent("keydown",{key:"Enter"}));await wait();
  assert.equal(r.active,"co-lock");assert.ok(r.view===b);
  hotkey();click(".co-map-tabs button:last-child");await wait();
  assert.equal(scans,1);
  assert.match(document.querySelector(".co-map-in .co-map-node").textContent,/Caller.md/);
  assert.match(document.querySelector(".co-map-out .co-map-node").textContent,/End.md/);
  assert(document.querySelector(".co-map-graph.co-has-in.co-has-out"));
  click(".co-map-out .co-map-node");assert.match(document.querySelector(".co-map-center").textContent,/finish/);
  assert(document.querySelector(".co-map-graph.co-has-in:not(.co-has-out)"));
  click(".co-map-center .co-map-node");await wait();assert.ok(r.view===c);
  assert.equal(c.state.doc.toString(),end);
});
test("map shows duplicate call sites separately, ignores unresolved targets and guards against changed sources",async t=>{
  const {p,b,c}=notes(t);
  const extra2=extra.replace("co-next","co-another").replace("L30","L31");
  b.dispatch({changes:{from:b.state.doc.length,insert:"\n"+extra2+"\n"+extra.replace("co-next","co-missing").replace("End#","Lost#")}});
  command(p,"analysis-map");click(".co-map-tabs button:last-child");await wait();
  const sites=[...document.querySelectorAll(".co-map-in .co-map-site")];
  assert.equal(sites.length,2);assert.match(sites[0].textContent,/30/);assert.match(sites[1].textContent,/31/);
  c.dispatch({changes:{from:0,to:c.state.doc.length,insert:end.replace("35-L50","36-L50")}});
  click(".co-map-center .co-map-node");await wait();assert.ok(!p.reader);
  assert.match(warnings.at(-1),/变化/);
  sites[1].click();await wait();assert.equal(p.reader.root.id,"co-another");
});

test("forward stops when the caller was rebound during reading",async t=>{
  const {p,a,b}=notes(t);
  const r=await walk(p,a);
  click('.co-reader [title="后退"]');await wait();
  const changed=b.state.doc.toString().replace("End#^co-end","Def#^co-def");
  b.dispatch({changes:{from:0,to:b.state.doc.length,insert:changed}});
  await wait();next();await wait();
  assert.ok(r.view===b);assert.match(warnings.at(-1),/调用点已变化/);
});

test("tracing in reader keeps real history, jumps to a verified site and returns to the initial scroll position",async t=>{
  const {p,a,b,c}=notes(t);
  const r=await walk(p,a),prior=r.trail.length;
  const code=()=>document.querySelector(".co-reader .co-preview-code");
  r.nav.jump(42,42,false);code().scrollTop=87;
  click('.co-reader [aria-label="追溯入口"]');await wait();
  assert.equal(r.trail.length,prior);
  click(".co-entry-group .mod-cta");await wait();
  assert.equal(r.root.id,"co-move");assert.equal(r.trail.length,prior+1);
  assert.equal(document.querySelectorAll(".co-crumb").length,prior+1);
  assert.match(document.querySelector(".co-reader-route [aria-current]").textContent,/d_move/);
  click('.co-reader [title="后退"]');await wait();
  assert.equal(r.root.id,"co-end");assert.equal(code().scrollTop,87);assert.equal(r.nav.line(),42);
  click(".co-reader-route .co-entry-line");await wait();
  assert.equal(r.root.id,"co-move");
  assert.equal(r.currentEntry().id,"co-call");assert.equal(r.nav.line(),3);
  assert(document.querySelector('.co-reader .co-preview-row[data-line="8"]'));
  click('.co-reader [title="后退"]');await wait();assert.equal(r.root.id,"co-end");
  const changed=a.state.doc.toString().replace("Def#^co-def","Def#^co-other");
  a.dispatch({changes:{from:0,to:a.state.doc.length,insert:changed}});
  click(".co-reader-route .co-entry-function");await wait();
  assert.equal(r.root.id,"co-end");assert.match(warnings.at(-1),/变化/);
});
test("sidebar tree starts at the selected definition, independent of active note",async t=>{
  const {p}=notes(t);
  const g=await p.library.entries.fresh(),node=g.catalog.locate("Def.md","co-def");
  await p.library.entries.visit(node,undefined,undefined,undefined,"tree");await wait();
  const tree=document.querySelector(".co-reading-map");
  assert.match(tree.querySelector(".co-map-node").textContent,/__d_move/);
  assert.equal(tree.querySelector('[aria-label="展开方向"]').value,"in");
  assert.match(tree.querySelector(".co-call-row").textContent,/L3/);
});

test("route lines keep caller context and merge nested call sites with their definitions",async t=>{
  host.requestUrl=async()=>({status:200,text:"line\n".repeat(110)});
  const {p,open}=setup(t);
  const note=[
    "- [new()]("+ref("50-L58")+") <!-- co-type function --> ^co-new",
    "  - [template_path()]("+ref(55)+") <!-- co-type call --> [[#^co-path|函数定义]] ^co-path-site",
    "    - [template_path()]("+ref("70-L84")+") <!-- co-type function --> ^co-path",
    "      - [vm_config_value()]("+ref(80)+") <!-- co-type call --> [[#^co-value|函数定义]] ^co-value-site",
    "        - [vm_config_value()]("+ref("92-L106")+") <!-- co-type function --> ^co-value",
    "          - [config]("+ref(95)+") <!-- co-type block --> ^co-config"
  ].join("\n");
  const view=open("Factory.md",note);
  const graph=await p.library.entries.fresh(),value=graph.catalog.locate("Factory.md","co-value");
  const route=graph.trace(value).next().groups[0].routes[0];
  await p.library.entries.visit(value,route);await wait();
  const r=p.reader;
  const jump=async line=>{
    const button=[...document.querySelectorAll(".co-reader-route .co-entry-line")].find(b=>b.textContent==="L"+line);
    assert(button);button.click();await wait();
  };
  const check=(owner,site,line,start,end)=>{
    assert.equal(r.root.id,"co-"+owner);
    assert.equal(r.currentEntry().id,"co-"+site+"-site");
    assert.equal(document.querySelector(".co-reader-route [aria-current]").textContent,"当前 · L"+line);
    const rows=[...document.querySelectorAll(".co-reader-item")];
    assert.equal(rows.filter(row=>row.dataset.node==="co-"+site||row.dataset.node==="co-"+site+"-site").length,1);
    const active=document.querySelector(".co-reader-item.is-active");
    assert.equal(active.dataset.site,"co-"+site+"-site");
    assert(active.querySelector('[title="展开分支"]'));
    assert(!document.querySelector('.co-reader-item[data-node="co-config"]'));
    for(const n of [start,end])assert(document.querySelector('.co-reader .co-preview-row[data-line="'+n+'"]'));
    assert.equal(document.querySelector(".co-reader .co-preview-row.co-target").dataset.line,String(line));
  };
  await jump(80);check("path","value",80,70,84);
  await jump(55);check("new","path",55,50,58);
  click('.co-reader [title="后退"]');await wait();check("path","value",80,70,84);
  click('.co-reader [title="前进"]');await wait();check("new","path",55,50,58);
  click('.co-reader-item.is-active [title="展开分支"]');
  assert(document.querySelector('.co-reader-item[data-node="co-config"]'));
  assert.equal(r.nav.line(),55);
  click('.co-reader-route .co-entry-function:last-child');await wait();
  assert.equal(r.root.id,"co-value");
  assert.equal(view.state.doc.toString(),note);
});

test("the selected route continues through the actual caller and the nested outline without adding history",async t=>{
  host.requestUrl=async()=>({status:200,text:"line\n".repeat(130)});
  const {p,open}=setup(t);
  const start=[
    "- [new_factory()]("+ref("1-L8")+") <!-- co-type function --> ^co-factory",
    "  - [vm::save()]("+ref(3)+") <!-- co-type call --> [[#^co-save|函数定义]] ^co-save-site",
    "    - [vm::save()]("+ref("10-L20")+") <!-- co-type function --> ^co-save",
    "      - [save_vm()]("+ref(15)+") <!-- co-type call --> [[VM#^co-vm|函数定义]] ^co-vm-site"
  ].join("\n");
  const vm=[
    "- [save_vm()]("+ref("21-L30")+") <!-- co-type function --> ^co-vm",
    "  - [Hypervisor::save_vm()]("+ref("31-L40")+") <!-- co-type function --> ^co-hyper",
    "    - [save_microvm()]("+ref(35)+") <!-- co-type call --> [[#^co-micro|函数定义]] ^co-micro-site",
    "      - [Vm::save_microvm()]("+ref("41-L60")+") <!-- co-type function --> ^co-micro",
    "        - [save_microvm_paused()]("+ref("61-L90")+") <!-- co-type function --> ^co-paused",
    "          - [save_to_file()]("+ref(75)+") <!-- co-type block --> ^co-write",
    "    - [resume()]("+ref("91-L98")+") <!-- co-type function --> ^co-resume"
  ].join("\n");
  open("Factory.md",start);const v=open("VM.md",vm);
  const graph=await p.library.entries.fresh(),save=graph.catalog.locate("Factory.md","co-save");
  const route=graph.trace(save).next().groups[0].routes[0];
  await p.library.entries.visit(save,route);await wait();
  const r=p.reader,select=id=>click('[data-node="co-'+id+'"] .co-reader-name');
  const crumbs=()=>Array.from(document.querySelectorAll(".co-crumb"),b=>b.textContent);
  const chain=()=>Array.from(document.querySelectorAll(".co-reader-route .co-entry-function"),b=>b.textContent);
  select("vm-site");await wait();select("paused");await wait();
  const parents=["vm::save()","save_vm()","Hypervisor::save_vm()","Vm::save_microvm()"];
  assert.deepEqual(crumbs(),parents);
  assert.deepEqual(chain(),["new_factory()",...parents,"当前 · save_microvm_paused()"]);
  assert.equal(r.trail.length,1);assert.equal(r.past.length,1);
  assert.equal(route.edges.length,1);
  document.querySelectorAll(".co-crumb")[2].click();await wait();
  assert.equal(r.active,"co-hyper");assert.deepEqual(crumbs(),[...parents.slice(0,2),parents[3],"save_microvm_paused()"]);
  assert.deepEqual(chain().slice(-3),["当前 · Hypervisor::save_vm()",parents[3],"save_microvm_paused()"]);
  click('.co-reader [title="后退"]');await wait();
  assert.equal(r.active,"co-paused");
  select("write");await wait();
  assert.equal(chain().at(-1),"当前 · save_to_file()");
  document.querySelectorAll(".co-reader-route .co-entry-function")[3].click();await wait();
  assert.equal(r.active,"co-hyper");assert.ok(r.view===v);
  click(".co-crumb");await wait();assert.equal(r.root.id,"co-save");
  assert.equal(chain().at(-1),"save_to_file()");
  next();await wait();assert.equal(chain()[3],"当前 · Hypervisor::save_vm()");
  assert.equal(chain().at(-1),"save_to_file()");
  click(".co-crumb");await wait();select("vm-site");await wait();
  assert.equal(chain().at(-1),"save_to_file()");
  select("vm");await wait();
  assert.equal(chain().at(-1),"save_to_file()");
  assert(document.querySelector('.co-reader-item[data-node="co-write"]'));
  click('.co-crumbs .co-crumb:last-child');await wait();assert.equal(r.active,"co-write");
  select("hyper");await wait();
  select("resume");await wait();
  assert.deepEqual(chain().slice(2),["save_vm()","Hypervisor::save_vm()","当前 · resume()"]);
  assert(!document.querySelector(".co-crumbs").textContent.includes("paused"));
  click(".co-reader-route .co-entry-function");await wait();
  assert.equal(chain().at(-1),"resume()");
  document.querySelectorAll(".co-reader-route .co-entry-function")[1].click();await wait();
  assert.equal(chain().at(-1),"resume()");
  click(".co-reader-route .co-entry-function:last-child");await wait();
  assert.equal(r.active,"co-resume");
  assert.equal(v.state.doc.toString(),vm);
});

test("the long-route toggle survives picker, definition, line, back and panel navigation",async t=>{
  host.requestUrl=async()=>({status:200,text:"line\n".repeat(120)});
  const {p,open}=setup(t);
  const note=Array.from({length:6},(_,i)=>[
    "- [f"+i+"()]("+ref((10*i+1)+"-L"+(10*i+9))+") <!-- co-type function --> ^co-f"+i,
    i<5?"  - [f"+(i+1)+"()]("+ref(10*i+3)+") <!-- co-type call --> [[#^co-f"+(i+1)+"|函数定义]] ^co-s"+i:""
  ].join("\n")).join("\n");
  const v=open("Long.md",note),nodes=api.parseEntries(note);
  const r=p.read(v,nodes.at(-1));await wait();
  click('.co-reader [aria-label="追溯入口"]');await wait();
  click(".co-entry-group .co-route-toggle");
  const buttons=()=>Array.from(document.querySelectorAll(".co-reader-route .co-entry-function"));
  const check=(expanded,count)=>{
    const b=document.querySelector(".co-reader-route .co-route-toggle");
    assert.equal(b.getAttribute("aria-expanded"),String(expanded));
    assert.match(b.textContent,expanded?/收起中间/:/展开中间/);
    assert.equal(buttons().length,count);
    assert.equal(document.querySelectorAll(".co-reader-route [aria-current]").length,1);
  };
  document.querySelectorAll(".co-entry-group .co-entry-function")[1].click();await wait();
  check(true,6);assert.equal(r.active,"co-f1");
  buttons()[2].click();await wait();check(true,6);
  click(".co-reader-route .co-entry-line");await wait();check(true,6);
  click('.co-reader [title="后退"]');await wait();check(true,6);
  click('.co-reader [title="入口路径"]');click('.co-reader [title="入口路径"]');check(true,6);
  click(".co-reader-route .co-route-toggle");check(false,4);
  assert.equal(document.querySelector(".co-reader-route [aria-current]").textContent,"当前 · f2()");
  buttons().at(-1).click();await wait();check(false,3);
  click(".co-reader-route .co-route-toggle");check(true,6);
  assert.equal(v.state.doc.toString(),note);
});

test("unrelated jumps do not extend a route, and changing branches clears a retained cross-note child",async t=>{
  const {p,c}=notes(t);
  const g=await p.library.entries.fresh(),node=g.catalog.locate("Def.md","co-def");
  await p.library.entries.visit(node,g.trace(node).next().groups[0].routes[0]);await wait();
  const r=p.reader;
  await r.follow(api.parseEntries(extra)[0]);await wait();
  click(".co-crumb");await wait();
  assert.match(document.querySelector(".co-reader-route").textContent,/finish/);
  click('[data-node="co-lock"] .co-reader-name');await wait();
  assert.doesNotMatch(document.querySelector(".co-reader-route").textContent,/finish/);
  r.openDestination({view:c,entry:api.parseEntries(end)[0]});await wait();
  assert.doesNotMatch(document.querySelector(".co-reader-route .co-entry-route").textContent,/finish/);
  assert.match(document.querySelector(".co-reader-route").textContent,/当前位置 · finish/);
});

test("flow path only joins at the current route and preserves repeated calls",()=>{
  const {api}=require("./host.cjs");
  const n=id=>({path:"one.md",entry:{id,ref:{url:id}}});
  const start=n("start"),site=n("2418"),target=n("target"),inner=n("2049"),end=n("end");
  const frame=(x,via)=>({file:x.path,entry:x.entry,branch:[x.entry],via});
  const frames=[frame(n("search")),frame(target),frame(end,{call:inner,definition:end})];
  const route={root:start,edges:[{site,to:target}]};
  assert.deepEqual(api.flowPath(frames,route).map(n=>n.entry.id),["start","2418","target","2049","end"]);
  frames.push(frame(target,{call:site,definition:target}));
  assert.deepEqual(api.flowPath(frames,route).map(n=>n.entry.id),["start","2418","target","2049","end","2418","target"]);
});

test("reading path stash reopens with preview depths and verifies stale arrivals before appending",async t=>{
  const {p,a,b}=notes(t),[root,site]=api.parseEntries(source);
  const r=p.read(a,root);await wait();await r.follow(site);await wait();
  const {byText}=require("./reference-fixture.cjs");
  const modal=()=>document.querySelector(".co-excerpt-modal");
  const depths=()=>[...modal().querySelectorAll(".co-excerpt-row")].map(row=>Number(row.style.getPropertyValue("--step-depth")));
  command(p,"save-reading-flow");await wait();
  assert.deepEqual(depths(),[0,1,2]);
  byText(modal(),"暂存到摘录篮").click();await wait();
  command(p,"open-excerpt-basket");await wait();
  assert.deepEqual(depths(),[0,1,2]);assert.match(modal().querySelector(".co-basket-via")?.textContent??"",/L3 进入/);byText(modal(),"继续选择").click();
  command(p,"save-reading-flow");await wait();
  b.dispatch({changes:{from:0,to:b.state.doc.length,insert:def.replace("9-L32","8-L32")}});
  byText(modal(),"暂存到摘录篮").click();await wait();
  assert.equal(p.basket.size,3);assert.ok(modal());assert.match(warnings.at(-1),/变化|失效/);
});
