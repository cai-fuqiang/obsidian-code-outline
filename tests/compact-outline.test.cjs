const test=require("node:test"),assert=require("node:assert/strict");
const {api,host,mount,tick}=require("./host.cjs");
const base="https://github.com/sample/project/blob/"+"a".repeat(40)+"/factory.rs#L";
const node=(depth,id,name,range,kind="function",target="",note="")=>
  "  ".repeat(depth)+"- ["+name+"()]("+base+range+") "+(note?note+" ":"")+"<!-- co-type "+kind+" -->"+
  (target?" [[#^co-"+target+"|函数定义]]":"")+" ^co-"+id;
const doc=[
  node(0,"root","handle_factory","19-L50"),
  node(1,"init-site","init_factory_command","33","call","init"),
  node(1,"init","init_factory_command","123-L133"),
  node(2,"block","init_factory_command","123","block"),
  node(2,"new-site","new_factory","126","call","new"),
  node(3,"new","new_factory","158-L177"),
  node(4,"create","Template::create","166","call","external"),
  node(1,"size-site","apply_size","27","call","size"),
  node(2,"size","apply_size","53-L108"),
].join("\n");
function setup(t,text=doc){
  host.requestUrl=async()=>({status:200,text:"fn test() {}\n".repeat(200)});
  const p=new api.Plugin();p.onload();
  const view=mount(text,p.extension);
  p.active={editor:{cm:view},getMode:()=>"source"};
  t.after(()=>{p.onunload();view.destroy()});
  const q=selector=>{const el=view.dom.querySelector(selector);assert(el,selector);return el};
  const ids=()=>[...view.dom.querySelectorAll("[data-co-id]")].map(el=>el.dataset.coId.slice(3));
  const click=selector=>q(selector).click();
  return {q,click,ids,view};
}
const row=id=>'[data-co-id="co-'+id+'"] ';
const merged=["root","init","new","create","size"];
const save=[
  node(0,"instance","VmmInstance::save_microvm","1-L20"),
  node(1,"action","VmmAction::SaveMicrovm()->VmmService::save_microvm","8","call","service"),
  node(2,"service","VmmService::save_microvm","25-L50"),
  node(3,"call","save_microvm","31","call"),
  node(4,"vm","Vm::save_microvm","60-L80"),
  node(5,"state","save_state","66","call")
].join("\n");
test("dispatch and short calls compact in both views without changing titles or links in the note",async t=>{
  const {q,click,ids,view}=setup(t,save);
  const compact=["instance","service","vm","state"];
  const full=["instance","action","service","call","vm","state"];
  const dispatch="VmmAction::SaveMicrovm → VmmService::save_microvm()";
  assert.deepEqual(ids(),compact);
  assert.deepEqual(ids().map(id=>q(row(id)).style.getPropertyValue("--co-depth")),["0","1","2","3"]);
  assert.equal(q(row("service")+".co-title").textContent,dispatch);
  assert.equal(q(row("vm")+".co-title").textContent,"Vm::save_microvm()");
  assert.equal(q(row("service")+".co-call-target").getAttribute("aria-label"),"进入定义");
  assert.equal(q(row("vm")+".co-call-target").getAttribute("aria-label"),"关联定义");
  click(row("service")+".co-title");await tick();
  assert(q(row("service")+'[data-line="25"]'));
  click(row("service")+".co-site-location");await tick();
  assert(document.querySelector('.co-reader [data-line="8"]'));
  document.querySelector('[title="退出阅读"]').click();
  click(row("instance")+".co-read");await tick();
  const items=()=>[...document.querySelectorAll(".co-reader-item")];
  assert.deepEqual(items().map(el=>el.dataset.node.slice(3)),compact);
  assert.deepEqual(items().slice(1,3).map(el=>el.dataset.site),["co-action","co-call"]);
  assert.deepEqual(items().slice(1,3).map(el=>el.querySelector(".co-reader-name").textContent),
    [dispatch,"Vm::save_microvm()"]);
  document.querySelector('.co-reader [title="显示完整大纲"]').click();
  assert.deepEqual(items().map(el=>el.dataset.node.slice(3)),full);
  document.querySelector('[title="退出阅读"]').click();
  click('[title="显示完整大纲"]');
  assert.deepEqual(ids(),full);
  assert.equal(q(row("action")+".co-title").textContent,"VmmAction::SaveMicrovm()->VmmService::save_microvm()");
  assert.equal(q(row("service")+".co-title").textContent,"VmmService::save_microvm()");
  assert.equal(q(row("call")+".co-title").textContent,"save_microvm()");
  assert.equal(view.state.doc.toString(),save);
});
test("an unlinked dispatch and a linked sibling method retain their original targets",t=>{
  const text=[
    node(0,"root","run","1-L20"),
    node(1,"action","VmmAction::SaveMicrovm → VmmService::save_microvm","8","call"),
    node(2,"service","VmmService::save_microvm","25-L50"),
    node(3,"call","save_microvm","31","call","vm"),
    node(3,"vm","vmm::Vm::save_microvm","60-L80")
  ].join("\n");
  const {ids,q,view}=setup(t,text);
  assert.deepEqual(ids(),["root","service","vm"]);
  assert.equal(q(row("service")+".co-title").textContent,"VmmAction::SaveMicrovm → VmmService::save_microvm()");
  assert.equal(q(row("service")+".co-call-target").getAttribute("aria-label"),"关联定义");
  assert.equal(q(row("vm")+".co-title").textContent,"Vm::save_microvm()");
  assert.match(q(row("vm")+".co-title").title,/vmm::Vm::save_microvm/);
  assert.equal(q(row("vm")+".co-call-target").getAttribute("aria-label"),"进入定义");
  assert.equal(view.state.doc.toString(),text);
});
test("qualified matches require a single compatible definition and an unannotated call",t=>{
  const {ids,view}=setup(t,save);
  for(const [text,id] of [
    [save.replace("[save_microvm()","[Other::save_microvm()"),"call"],
    [save.replace("[save_microvm()","[save_vm()"),"call"],
    [save.replace("->VmmService","->OtherService"),"action"],
    [save.replace("->VmmService","->step()->VmmService"),"action"],
    [save.replace("<!-- co-type call -->","分发说明 <!-- co-type call -->"),"action"],
    [save.replace(" ^co-call"," [[#^co-missing|函数定义]] ^co-call"),"call"],
    [save+"\n"+node(4,"extra","fallback","32","block"),"call"],
    [save.replace("#L31) <!-- co-type call -->","#L31) <!-- co-type function -->"),"call"]
  ]){
    view.dispatch({changes:{from:0,to:view.state.doc.length,insert:text}});
    assert(ids().includes(id),text);
  }
});
const kata=[
  node(0,"main","kata-ctl: main","1-L10").replace(" <!-- co-type function -->",""),
  node(1,"site","real_main","5","call"),
  node(2,"body","real_main","15-L70").replace(" <!-- co-type function -->",""),
  node(3,"parse","KataCtlCli::parse","16","block","","解析命令行参数"),
  node(3,"factory","handle_factory","44","call")
].join("\n");
test("a sole same-name legacy body collapses into its call without creating a link",async t=>{
  const {q,click,ids,view}=setup(t,kata);
  assert.deepEqual(ids(),["main","body","parse","factory"]);
  assert.equal(q(row("body")+".co-title").textContent,"real_main()");
  assert.equal(q(row("body")+".co-node-icon").dataset.icon,"square-function");
  assert.equal(q(row("body")+".co-call-target").getAttribute("aria-label"),"关联定义");
  assert.equal(q(row("parse")).style.getPropertyValue("--co-depth"),"2");
  click(row("body")+".co-arrow");assert.deepEqual(ids(),["main","body"]);
  click(row("body")+".co-arrow");
  click(row("body")+".co-title");await tick();
  assert(q(row("body")+'[data-line="15"]'));
  click(row("body")+".co-site-location");await tick();
  assert(document.querySelector('.co-reader [data-line="5"]'));
  document.querySelector('[title="退出阅读"]').click();
  click('[title="显示完整大纲"]');
  assert.deepEqual(ids(),["main","site","body","parse","factory"]);
  assert.equal(view.state.doc.toString(),kata);
});
test("a linked untyped definition works in both outlines",async t=>{
  const text=kata.replace(" ^co-site"," [[#^co-body|函数定义]] ^co-site");
  const {q,click,ids,view}=setup(t,text);
  assert.deepEqual(ids(),["main","body","parse","factory"]);
  assert.equal(q(row("body")+".co-call-target").getAttribute("aria-label"),"进入定义");
  click(row("main")+".co-read");await tick();
  const items=[...document.querySelectorAll(".co-reader-item")];
  assert.deepEqual(items.map(el=>el.dataset.node),["co-main","co-body","co-parse","co-factory"]);
  assert.equal(items[1].dataset.site,"co-site");
  assert(items[1].querySelector(".co-reader-symbol"));
  document.querySelector('[title="退出阅读"]').click();
  assert.equal(view.state.doc.toString(),text);
});
test("a manually nested function retains both notes and separates again on rename",t=>{
  const text=[
    node(0,"main","main","1-L10"),
    node(1,"site","real_main","5","call","","启动"),
    node(2,"body","real_main","15-L70","function","","解析参数")
  ].join("\n");
  const {q,ids,view}=setup(t,text);
  assert.deepEqual(ids(),["main","body"]);
  assert.equal(q(row("body")+".co-site-note").textContent,"启动");
  assert.equal(q(row("body")+".co-note").textContent,"启动解析参数");
  view.dispatch({changes:{from:text.lastIndexOf("real_main"),insert:"other_"}});
  assert.deepEqual(ids(),["main","site","body"]);
});
test("an unlinked call needs a single distinct body from the same revision",t=>{
  const {ids,view}=setup(t,kata);
  for(const text of [
    kata.replace("15-L70","5"),
    kata.replace("15-L70","3-L7"),
    kata.replace(" ^co-body"," <!-- co-type block --> ^co-body"),
    kata.replace(" ^co-site"," [[#^co-gone|函数定义]] ^co-site"),
    kata.replace(" ^co-site"," [[Other#^co-body|函数定义]] ^co-site"),
    kata.replace("a".repeat(40)+"/factory.rs#L15","b".repeat(40)+"/factory.rs#L15"),
    kata+"\n"+node(2,"extra","other","41","block"),
    kata.replace("    - [real_main","  - [real_main")
  ]){
    view.dispatch({changes:{from:0,to:view.state.doc.length,insert:text}});
    assert(ids().includes("site")&&ids().includes("body"),text);
  }
});
test("a merged call stays beside the preceding guard in both outlines",async t=>{
  const text=[
    node(0,"root","template_path","70-L84"),
    node(1,"guard","let Some(pool) else","72-L74","block"),
    node(1,"site","vm_config_value","80","call","body"),
    node(2,"body","vm_config_value","92-L106"),
    node(3,"child","serialize","96","block"),
    node(1,"sort","sort_all_objects","81","block")
  ].join("\n");
  const {q,click,ids,view}=setup(t,text);
  const expected=[["root",0],["guard",1],["body",1],["child",2],["sort",1]];
  assert.deepEqual(ids().map(id=>[id,Number(q(row(id)).style.getPropertyValue("--co-depth"))]),expected);
  click(row("root")+".co-read");await tick();
  const levels=()=>[...document.querySelectorAll(".co-reader-item")].map(el=>
    [el.dataset.node.slice(3),Number(el.style.getPropertyValue("--level"))]);
  assert.deepEqual(levels(),expected);
  assert(document.querySelector('.co-reader-item[data-node="co-guard"] > .co-reader-dot'));
  document.querySelector('.co-reader-item[data-node="co-body"] [title="收起分支"]').click();
  assert.deepEqual(levels(),expected.filter(([id])=>id!=="child"));
  document.querySelector('[title="退出阅读"]').click();
  assert.equal(view.state.doc.toString(),text);
});
test("live outline merges sibling and nested definitions, with independent call and definition navigation",async t=>{
  const {q,click,ids,view}=setup(t);
  assert.deepEqual(ids(),merged);
  assert.equal(q(row("size")).style.getPropertyValue("--co-depth"),"1");
  assert.equal(q(row("new")).style.getPropertyValue("--co-depth"),"2");
  assert.equal(q(row("init")+".co-ref").textContent,"L123–133");
  assert.equal(q(row("init")+".co-site-location").textContent,"L33");
  click(row("init")+".co-title");await tick();
  assert(q(row("init")+'.co-open'));
  assert(q(row("init")+'[data-line="123"]'));
  click(row("init")+".co-site-location");await tick();
  assert(document.querySelector('.co-reader [data-line="33"]'));
  document.querySelector('[title="退出阅读"]').click();
  click(row("size")+".co-call-target");await tick();
  assert(document.querySelector('.co-reader [data-line="53"]'));
  document.querySelector('[title="退出阅读"]').click();
  click(row("init")+".co-arrow");
  assert.deepEqual(ids(),["root","init","size"]);
  click(row("init")+".co-arrow");await tick();
  assert.deepEqual(ids(),merged);
  assert(q(row("init")+'[data-line="123"]'));
  assert.equal(view.state.doc.toString(),doc);
});
test("original folds remain reachable, including a folded call wrapping a leaf definition",async t=>{
  const {q,click,ids,view}=setup(t);
  click('[title="显示完整大纲"]');
  assert.equal(ids().length,9);
  click(row("new-site")+".co-arrow");
  click(row("size-site")+".co-arrow");
  click('[title="合并重复节点"]');
  assert.deepEqual(ids(),["root","init","new","size"]);
  assert.equal(q(row("new")+".co-arrow").getAttribute("aria-expanded"),"false");
  click(row("new")+".co-arrow");
  click(row("size")+".co-title");await tick();
  assert.deepEqual(ids(),merged);
  assert(q(row("size")+'[data-line="53"]'));
  click('[title="显示编号"]');assert.equal(ids().length,9);
  click('[title="隐藏编号"]');assert.deepEqual(ids(),merged);
  click('[title="Markdown"]');assert.equal(view.dom.querySelectorAll(".co-markdown").length,9);
  click('[title="大纲"]');assert.deepEqual(ids(),merged);
  click('[title="逻辑浏览"]');assert(q(".co-flow-view"));
  click('[title="大纲"]');assert.deepEqual(ids(),merged);
  assert.equal(view.state.doc.toString(),doc);
});
test("preserves separately opened source panels, annotations, distinct sites, and invalid targets",async t=>{
  const text=doc.replace("<!-- co-type block -->","说明 <!-- co-type block -->")
    .replace("#^co-new|","Other#^co-new|")+"\n"+node(1,"second","init_factory_command","41","call","init");
  const {ids,click,q,view}=setup(t,text);
  assert.deepEqual(ids(),["root","init-site","init","block","new-site","new","create","size","second"]);
  click('[title="显示完整大纲"]');
  click(row("size-site")+".co-title");await tick();
  assert(q(row("size-site")+'[data-line="27"]'));
  click(row("size-site")+".co-title");
  click('[title="合并重复节点"]');
  assert(!ids().includes("size-site"));
  const at=text.indexOf("#^co-size|");
  view.dispatch({changes:{from:at,to:at+9,insert:"#^co-gone"}});
  assert(ids().includes("size-site"));assert(ids().includes("size"));
});

test("module names stay visible for ambiguous siblings and update after editing another row",t=>{
  const text=[
    node(0,"root","run","1-L30"),
    node(1,"first","dragonball::vm::save","5","call"),
    node(1,"second","other::vm::save","6","call"),
    node(2,"child","device::save","8-L20"),
    node(1,"block","device::save","21","block"),
  ].join("\n");
  const {q,view}=setup(t,text);
  const caption=id=>q(row(id)+".co-title").textContent;
  assert.equal(caption("first"),"dragonball::vm::save()");
  assert.equal(caption("second"),"other::vm::save()");
  assert.equal(caption("child"),"save()");
  assert.equal(caption("block"),"device::save()");
  const from=text.indexOf("other::vm::save");
  view.dispatch({changes:{from,to:from+"other::vm::save".length,insert:"load"}});
  assert.equal(caption("first"),"save()");
});

test("embedded siblings keep ambiguous prefixes including a collision with an old short title",async t=>{
  const text=[
    node(0,"root","run","1-L30"),
    node(1,"first","vm::load","5","call"),
    node(1,"second","load","6","call"),
    node(1,"third","vm::save","7","call"),
    node(1,"fourth","other::save","8","call"),
    node(1,"last","vm::stop","9","call"),
  ].join("\n");
  const {view,click}=setup(t,text);
  click(row("root")+".co-title");await tick();
  assert.deepEqual([...view.dom.querySelectorAll(".co-embedded-label")].map(el=>el.textContent),
    ["vm::load()","load()","vm::save()","other::save()","stop()"]);
});

test("a file-derived call still compacts with an older local definition but not another module",t=>{
  const text=[
    node(0,"root","run","1-L30"),
    node(1,"site","dragonball::vm::load","5","call","body"),
    node(2,"body","load","31-L40"),
  ].join("\n").replaceAll("/factory.rs","/dragonball/src/vm.rs");
  const {q,ids,view}=setup(t,text);
  assert.deepEqual(ids(),["root","body"]);
  assert.match(q(row("body")+".co-title").title,/dragonball::vm::load/);
  const from=text.indexOf("[load()")+1;
  view.dispatch({changes:{from,insert:"other::"}});
  assert.deepEqual(ids(),["root","site","body"]);
});
