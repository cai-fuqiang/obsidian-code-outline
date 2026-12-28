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
test("live outline merges sibling and nested definitions, with independent call and definition navigation",async t=>{
  const {q,click,ids,view}=setup(t);
  assert.deepEqual(ids(),merged);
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
  click('[title="流程"]');assert(q(".co-flow-view"));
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
