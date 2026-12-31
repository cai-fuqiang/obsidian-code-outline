const test=require("node:test"),assert=require("node:assert/strict");
const {api,host,window,mount,tick,undo,redo,warnings}=require("./host.cjs");
const ref=(range,path="src/lib.rs")=>api.parseRef("https://github.com/o/r/blob/"+"a".repeat(40)+"/"+path+"#L"+range);
const lines=[
  "// struct Fake {}",
  "#[derive(Clone)]",
  "pub struct Vm<T> {",
  "    pub id: u32,",
  "    data: Option<",
  "        Vec<T>>,",
  "}",
  "impl<T> Vm<T> where T: Clone {",
  "    const N: usize = 1;",
  "    #[inline]",
  "    pub async fn run(",
  "        &self,",
  "    ) {",
  '        let s = r#"fn bogus() { }"#;',
  "        fn nested() {}",
  "    }",
  "    generate!{fn fake(){}}",
  "}",
  "impl<T> Default for Vm<T> {",
  "    fn default() -> Self {todo!()}",
  "}",
  "impl Other {fn run() {}}",
  "fn helper() {}"
];
const whole=ref("1-L23");
const q=s=>{const el=document.querySelector(s);assert(el,s);return el;};
const change=(s,value)=>{const el=q(s);el.value=value;el.dispatchEvent(new window.Event("change",{bubbles:true}));};
const title=".co-editor-fields input[type=text]";
const save=()=>q(".co-node-editor .co-form-actions .mod-cta").click();
function setup(t,doc="",url=whole.url){
  host.requestUrl=async()=>({status:200,text:lines.join("\n")});
  const p=new api.Plugin();p.onload();
  const view=require("./host.cjs").archiveEditor(p,doc,url);
  p.active={editor:{cm:view},getMode:()=>"source"};
  t.after(()=>{view.destroy();p.onunload();document.querySelectorAll(".modal").forEach(el=>el.remove());});
  return {p,view,tree:()=>p.tree(view)};
}

test("class targets complete items only, keeping source ranges, separate types and trait owners",()=>{
  const groups=api.rustClasses(lines,whole);
  assert.deepEqual(groups.map(g=>g.name),["crate::Vm","crate::Other"]);
  assert.deepEqual(groups[0].members.map(m=>[m.title,m.kind,m.ref.start,m.ref.end]),[
    ["struct crate::Vm","struct",3,7],["crate::Vm::N","global",9,9],["crate::Vm::run()","function",11,16],
    ["<crate::Vm as Default>::default()","function",20,20]
  ]);
  assert.deepEqual(groups[0].members[0].fields.map(f=>[f.field,f.fieldType,f.ref.start,f.ref.end]),
    [["id","u32",4,4],["data","Option<Vec<T>>",5,6]]);
  assert.deepEqual(api.rustClasses(lines,ref("8-L18"))[0].members.map(m=>m.title),["crate::Vm::N","crate::Vm::run()"]);
  assert.deepEqual(api.rustClasses(lines,ref("8-L16")),[]);
  assert.deepEqual(api.rustClasses(lines,ref("1-L23","main.c")),[]);
  assert.deepEqual(api.rustClasses(["impl A {fn f() {}"],ref(1)),[]);
  for(const source of [["/*","impl A {fn f(){}}","*/"],["tokens! {","impl A {fn f(){}}","}"]])
    assert.deepEqual(api.rustClasses(source,ref(2)),[]);
});

test("class keeps module scope, trait signatures and implementations distinct",()=>{
  const source=["mod a {struct Foo; impl Foo {fn a(){}}}","mod b {impl Foo {fn b(){}}}",
    "pub trait T { type Out; fn a(); fn b(){} }","enum Color {Red, Blue(u8)}",
    "impl T for Color { type Out = u8; fn a(){} }"];
  const groups=api.rustClasses(source,ref("1-L5"));
  assert.deepEqual(groups.map(g=>g.name),["crate::a::Foo","crate::b::Foo","trait crate::T","crate::Color"]);
  assert.deepEqual(groups[2].members.map(m=>m.kind),["block","block","function"]);
  assert.deepEqual(groups[3].members.map(m=>m.title),["enum crate::Color","crate::Color::Red","crate::Color::Blue","<crate::Color as T>::Out","<crate::Color as T>::a()"]);
});

test("permalink modal saves a reviewed class, typed fields and methods in one undo step",async t=>{
  const {p,view,tree}=setup(t);
  p.add(view,undefined,whole.url);
  change(".co-type","class");await tick();
  assert.equal(q(title).value,"crate::Vm");
  assert.equal(q(".co-class-picker").options.length,2);
  assert.equal(q(".co-class-split").checked,true);
  assert.equal(tree().nodes.length,0);
  save();await require("./host.cjs").confirmDraft();
  assert.deepEqual(tree().nodes.map(n=>[n.depth,n.entry.title,n.entry.kind]),[
    [0,"crate::Vm","class"],[1,"struct crate::Vm","struct"],[2,"crate::Vm.id","block"],[2,"crate::Vm.data","block"],
    [1,"crate::Vm::N","global"],[1,"crate::Vm::run()","function"],[1,"<crate::Vm as Default>::default()","function"]
  ],String(warnings.at(-1)));
  const saved=tree().text;
  assert.match(saved,/co-field Vm.data 5 6/);
  assert.equal(tree().nodes[3].entry.fieldType,"Option<Vec<T>>");
  assert.equal(tree().nodes[0].entry.style.icon,"box");
  assert.equal(tree().byId.size,7);
  assert(undo(view));assert.equal(tree().text,"");assert(redo(view));
  p.edit(view,tree().nodes[0].entry);await tick();
  assert.equal(q(".co-class-split").checked,false);
  q(".co-class-split").click();
  assert.equal(document.querySelectorAll(".co-class-members input:disabled").length,4);
  q(".co-class-split").click();save();
  assert.equal(tree().text,saved);
});

test("quick class selection previews before writing, respects target and checked members",async t=>{
  const doc="- [source]("+whole.url+") ^co-root";
  const {tree,view}=setup(t,doc);
  q(".co-title").click();await tick();
  q('[data-line="2"] .co-preview-number').click();
  q('[data-line="22"] .co-preview-number').dispatchEvent(new window.MouseEvent("click",{bubbles:true,shiftKey:true}));
  q(".co-define").click();q(".co-class").click();await tick();
  assert.equal(tree().text,doc);
  q(".co-class-picker").selectedIndex=1;
  q(".co-class-picker").dispatchEvent(new window.Event("change"));
  assert.equal(q(title).value,"crate::Other");
  assert.equal(document.querySelectorAll(".co-class-members input").length,1);
  q(".co-class-members input").click();save();
  assert.equal(tree().text,doc);
  q(".co-class-members input").click();save();await require("./host.cjs").confirmDraft();
  assert.deepEqual(tree().nodes.map(n=>n.entry.title),["source","crate::Other","crate::Other::run()"],String(warnings.at(-1)));
  assert.equal(tree().nodes[2].depth,1);
  assert(undo(view));assert.equal(tree().text,doc);
});

test("changing type on an existing node keeps user title, notes, descendants and block ID",async t=>{
  const doc="- [虚拟机]("+whole.url+") 已核对 <!-- co-type block --> ^co-vm\n  - [other]("+ref(1).url+") ^co-child";
  const {p,view,tree}=setup(t,doc);
  p.edit(view,tree().nodes[0].entry);await tick();
  change(".co-type","class");
  assert.equal(q(title).value,"虚拟机");
  q(".co-class-members input").click();
  save();await require("./host.cjs").confirmDraft();
  assert.equal(tree().nodes.length,5,String(warnings.at(-1)));
  assert.equal(tree().byId.get("co-vm").entry.note,"已核对");
  assert.equal(tree().byId.get("co-child").parent.entry.id,"co-vm");
  assert(undo(view));assert.equal(tree().text,doc);
});

test("incomplete class selections allow manual save, stale preview cannot write old members",async t=>{
  const {p,view,tree}=setup(t);
  p.add(view,undefined,whole.url);await tick();change(".co-type","class");
  q(".co-editor-source input").value=ref("8-L13").url;
  save();await tick();
  assert.equal(tree().text,"");
  assert.match(q(".co-class-editor").textContent,/未识别/);
  q(".co-class-split").click();q(title).value="局部";save();await tick();
  assert.equal(tree().nodes.length,1);
  assert.equal(tree().nodes[0].entry.kind,"class");
});

test("archive stores a whole class as one outline and rejects conflicting or out-of-range drafts",async t=>{
  let value;
  const store=new api.SourceStore(async()=>lines.join("\n"));
  const dialog=new api.OutlineModal({},store,{ref:whole},false,[],v=>{value=v;return true;});
  dialog.open();t.after(()=>dialog.close());
  change(".co-type","class");await tick();save();
  const plan=api.inspectArchive("",whole,lines);
  const first=api.archiveEdit(plan,value,{});
  assert.equal(first.entry.kind,"class");assert(api.managed(first.entry));
  assert.equal(api.parseEntries(first.text).length,7);
  assert.throws(()=>api.archiveEdit(api.inspectArchive(first.text,whole,lines),value,{duplicate:first.entry.id}),/已有分析/);
  value.classMembers[1].ref=ref(24);
  assert.throws(()=>api.archiveEdit(plan,value,{}),/范围/);
});

test("large impl blocks keep every method and its pinned line range in order",()=>{
  const source=["// prelude","impl<T> Store<T> {"];
  for(let i=0;i<300;i++)source.push("    pub fn read_"+i+"(&self) {","        work();","    }");
  source.push("}","fn unrelated() {}");
  const [{members}]=api.rustClasses(source,ref("2-L903"));
  assert.equal(members.length,300);
  for(const [i,m] of members.entries()){
    assert.equal(m.title,"crate::Store::read_"+i+"()");
    assert.equal(m.ref.url,ref((3+i*3)+"-L"+(5+i*3)).url);
  }
});

const machine=Array.from({length:75},()=>"");
for(const [line,text] of Object.entries({
  15:"pub struct StateMachine<T> {",16:"  function: StateFn<T>,",17:"  end_state: bool,",18:"}",
  22:"type StateFn<T> = fn(&mut T) -> StateMachine<T>;",24:"impl<T> StateMachine<T> {",
  31:"  pub fn new() -> Self {",35:"    todo!()",36:"  }",
  43:"  fn next() {",45:"  }",53:"  pub fn finish() {",55:"  }",
  64:"  fn run(&self) {",72:"  }",73:"}",75:"impl Other {fn stop(){}}"
}))machine[line-1]=text;
const legacy=[
  "<!-- code-outline format=1 -->","## 待归类",
  "- [StateMachine]("+ref("15-L22").url+") 原注释 <!-- co-type struct --> <!-- co-decl struct StateMachine 15 22 --> <!-- co-selected 15 15 --> <!-- co-future info --> ^co-machine",
  "  <!-- co-detail -->","  [[#^co-state|查看字段]]","  <!-- /co-detail -->",
  "  - [L17]("+ref(17).url+") 💬 结束标志",
  "  - [finish()]("+ref("53-L55").url+") <!-- co-type function --> ^co-finish",
  "  - [next()]("+ref("43-L45").url+") <!-- co-type function --> ^co-next",
  "    - [解释]("+ref(44).url+") <!-- co-type block --> ^co-log",
  "  - [State]("+ref(16).url+") 类型关系 <!-- co-type block --> <!-- co-field StateMachine.State 16 16 --> <!-- co-datatype StateFn%3CT%3E --> ^co-state",
  "  - [new()]("+ref("31-L36").url+") 用于初始化 <!-- co-type function --> ^co-new",
  "- [other]("+ref(75).url+") ^co-other"
].join("\n");
function oldMachine(t,doc=legacy){
  const env=setup(t,doc);
  host.requestUrl=async()=>({status:200,text:machine.join("\n")});
  return {...env,entry:()=>env.tree().byId.get("co-machine").entry};
}
const convertSave=".co-class-conversion .mod-cta";
test("fixed declaration editor corrects a broad Rust range, including selection metadata, without touching children",async t=>{
  const {p,view,tree,entry}=oldMachine(t);
  p.edit(view,entry());await tick();
  q(".co-declaration-range").value="15-18";save();await tick();
  const expected=legacy.replace("#L15-L22","#L15-L18").replace("StateMachine 15 22","StateMachine 15 18");
  assert.equal(tree().text,expected,String(warnings.at(-1)));
  assert(undo(view));assert.equal(tree().text,legacy);
  p.edit(view,entry());await tick();
  q('.co-form-preview [data-line="18"] .co-preview-number').dispatchEvent(new window.MouseEvent("click",{bubbles:true,shiftKey:true}));
  assert.equal(q(".co-declaration-range").value,"L15–18");
  save();assert.equal(tree().text,expected);
});
test("structure conversion matches old method links and renamed fields, keeps notes, aliases and nested IDs, and undoes atomically",async t=>{
  const {p,view,tree,entry}=oldMachine(t);
  p.edit(view,entry());await tick();
  q(".co-convert-class").click();await tick();
  assert.equal(tree().text,legacy);
  const preview=q(".co-class-conversion").textContent;
  assert.match(preview,/L15–22 → L15–18/);
  assert.match(preview,/type crate::StateFn/);
  assert.equal(q(convertSave).disabled,false,preview);
  q(convertSave).click();await tick();
  const result=tree(),root=result.nodes[0],structure=result.byId.get("co-machine");
  assert.equal(root.entry.kind,"class",String(warnings.at(-1)));
  assert.equal(root.entry.ref.url,ref("15-L73").url);
  assert.equal(structure.parent,root);
  assert.equal(structure.entry.ref.url,ref("15-L18").url);
  assert.equal(structure.entry.detail,"[[#^co-state|查看字段]]");
  assert.equal(structure.entry.lineNotes.get(17),"结束标志");
  assert.equal(result.byId.get("co-state").entry.fieldType,"StateFn<T>");
  assert.deepEqual(result.nodes.filter(n=>n.parent===structure).map(n=>n.entry.title).sort(),["State","crate::StateMachine.end_state"]);
  assert.deepEqual(result.nodes.filter(n=>n.parent===root).map(n=>n.entry.title),["struct crate::StateMachine","type crate::StateFn","crate::StateMachine::new()","crate::StateMachine::next()","crate::StateMachine::finish()","crate::StateMachine::run()"]);
  assert.equal(result.byId.get("co-new").entry.note,"用于初始化");
  assert.equal(result.byId.get("co-log").parent.entry.id,"co-next");
  assert.equal(result.byId.get("co-other").parent,undefined);
  assert(!document.querySelector(".co-node-editor"));
  p.edit(view,root.entry);await tick();q(".co-class-split").click();
  assert.equal(document.querySelectorAll(".co-class-members input:checked").length,0);
  q(".co-node-editor .co-form-actions button:not(.co-danger-link)").click();
  assert(undo(view));assert.equal(tree().text,legacy);
});
test("range repair blocks lost annotations and individual fields, updates inherited field links, and enforces field ownership",async t=>{
  const old=legacy.replace("co-selected 15 15","co-selected 22 22")
    .replace("  - [finish()", "  - [inherited]("+ref("15-L22").url+") <!-- co-type block --> <!-- co-field StateMachine.all 15 22 --> ^co-all\n  - [finish()");
  const {p,view,tree,entry}=oldMachine(t,old);
  p.edit(view,entry());await tick();
  q(".co-declaration-range").value="15-16";save();
  assert.match(warnings.at(-1),/行批注/);
  q(".co-declaration-range").value="17-18";save();
  assert.match(warnings.at(-1),/字段.*State/);
  assert.equal(tree().text,old);
  q(".co-declaration-range").value="15-18";save();await tick();
  assert.equal(tree().byId.get("co-all").entry.ref.url,ref("15-L18").url);
  assert.match(tree().text,/co-field StateMachine.all 15 18/);
  assert.doesNotMatch(tree().text,/co-selected/);
  p.edit(view,tree().byId.get("co-all").entry);await tick();
  q(".co-declaration-range").value="22";save();assert.match(warnings.at(-1),/结构体范围/);
  q(".co-declaration-range").value="17";save();
  assert.equal(tree().byId.get("co-all").entry.ref.url,ref(17).url);
});
test("context conversion of a legacy block can keep original bounds, skip extras and refuses a stale note",async t=>{
  const old=legacy.replace("co-type struct","co-type block");
  const {p,view,tree,entry}=oldMachine(t,old);
  p.order(view,entry(),{type:"convertClass"});await tick();
  view.dispatch({changes:{from:old.length,insert:"\n编辑中"}});
  q(convertSave).click();assert.equal(tree().text,old+"\n编辑中");
  q(".co-class-conversion .co-form-actions button").click();
  p.order(view,entry(),{type:"convertClass"});await tick();
  for(const box of document.querySelectorAll(".co-class-conversion input"))box.click();
  q(convertSave).click();await tick();
  assert.equal(entry().kind,"struct");
  assert.equal(entry().ref.url,ref("15-L22").url);
  assert.equal(tree().nodes.length,8);
  assert.equal(tree().byId.get("co-machine").parent.entry.kind,"class");
});

const vmPath="src/dragonball/src/vm/mod.rs";
const vmRef=range=>ref(range,vmPath);
const vmSource=[
  "pub struct MachineState {",
  "    cpu: usize,",
  "}",
  "impl MachineState {",
  "    const LIMIT: usize = 1;",
  "    fn save(&self) {",
  "        self.flush();",
  "    }",
  "    fn flush(&self) {}",
  "}",
  "impl Default for MachineState {",
  "    fn default() -> Self { todo!() }",
  "}",
  "impl Device { fn flush(&self) {} }",
  "fn snapshot() {}",
  "mod inner { impl MachineState { fn save(&self) {} } }"
];
const full="dragonball::vm::MachineState";
const oldVM=[
  "## 快照",
  "- [MachineState]("+vmRef("1-L13").url+") <!-- co-type class --> ^co-vm",
  "  - [struct MachineState]("+vmRef("1-L3").url+") <!-- co-type struct --> <!-- co-decl struct MachineState 1 3 --> ^co-struct",
  "    - [cpu]("+vmRef(2).url+") <!-- co-type block --> <!-- co-field MachineState.cpu 2 2 --> ^co-cpu",
  "  - [MachineState::LIMIT]("+vmRef(5).url+") <!-- co-type global --> ^co-global",
  "  - [save()]("+vmRef("6-L8").url+") 保存状态 <!-- co-type function --> <!-- co-future  x --> ^co-save",
  "    <!-- co-detail -->","    [[#^co-cpu|字段]]","    <!-- /co-detail -->",
  "    - [flush()]("+vmRef(7).url+") <!-- co-type call --> [[#^co-flush|函数定义]] ^co-call",
  "  - [dragonball::vm::flush()]("+vmRef(9).url+") <!-- co-type function --> ^co-flush",
  "  - [<MachineState as Default>::default()]("+vmRef(12).url+") <!-- co-type function --> ^co-default",
  "  - [用户说明]("+vmRef(9).url+") <!-- co-type function --> ^co-custom",
  "  - [Other::flush()]("+vmRef(9).url+") <!-- co-type function --> ^co-other",
  "  - [save()]("+vmRef("6-L8").url+") <!-- co-type block --> ^co-block",
  "- [snapshot()]("+vmRef(15).url+") <!-- co-type function --> ^co-fn"
].join("\n");

test("MachineState titles keep module and receiver in storage and use the matching parent only for presentation",async t=>{
  const {p,view,tree}=setup(t,"",vmRef(1).url);
  host.requestUrl=async()=>({status:200,text:vmSource.join("\n")});
  p.add(view,undefined,vmRef("1-L13").url);
  change(".co-type","class");await tick();save();await require("./host.cjs").confirmDraft();
  assert.deepEqual(tree().nodes.map(n=>n.entry.title),[full,"struct "+full,full+".cpu",full+"::LIMIT",
    full+"::save()",full+"::flush()","<"+full+" as Default>::default()"]);
  const buttons=[...view.dom.querySelectorAll(".co-title")];
  assert.deepEqual(buttons.map(b=>b.textContent),["MachineState","struct MachineState","cpu","LIMIT","save()","flush()","<MachineState as Default>::default()"]);
  assert.match(buttons[4].title,/dragonball::vm::MachineState::save/);
  buttons[0].click();await tick();
  assert([...view.dom.querySelectorAll(".co-embedded-label")].some(s=>s.textContent==="save()"));
  assert.equal(api.rustClasses(vmSource,vmRef(16))[0].members[0].title,"dragonball::vm::inner::MachineState::save()");
});

test("title repair previews exact old names, keeps prose, links and IDs intact, and runs atomically",async t=>{
  const {p,view,tree}=setup(t,oldVM);
  let reads=0;
  host.requestUrl=async()=>{reads++;return {status:200,text:vmSource.join("\n")};};
  const open=async()=>{p.commands.find(c=>c.id==="qualify-rust-titles").callback();await tick();};
  const button=".co-title-migration .mod-cta";
  await open();
  assert.equal(reads,1);
  assert.equal(tree().text,oldVM);
  assert.equal(document.querySelectorAll(".co-title-migration .co-class-members input").length,8,q(".co-title-migration").textContent);
  q(button).click();await tick();
  const expected=oldVM.replace("[MachineState]","["+full+"]").replace("[struct MachineState]","[struct "+full+"]")
    .replace("[cpu]","["+full+".cpu]").replace("[MachineState::LIMIT]","["+full+"::LIMIT]")
    .replace("[save()]","["+full+"::save()]").replace("[dragonball::vm::flush()]","["+full+"::flush()]")
    .replace("[<MachineState as","[<"+full+" as").replace("[snapshot()]","[dragonball::vm::snapshot()]");
  assert.equal(tree().text,expected,String(warnings.at(-1)));
  await open();assert(q(button).disabled);
  q(".co-title-migration .co-form-actions button").click();
  assert(undo(view));assert.equal(tree().text,oldVM);
  await open();
  q(".co-title-migration .co-class-members input").click();
  q(button).click();await tick();
  assert.equal(tree().text,expected.replace("["+full+"]","[MachineState]"));
  await open();
  view.dispatch({changes:{from:0,insert:"修改中\n"}});
  q(button).click();
  assert.equal(tree().text,"修改中\n"+expected.replace("["+full+"]","[MachineState]"));
});

test("migration skips ambiguous ranges and unavailable files and does not rewrite during normal editing",async t=>{
  const doc=["- [save()]("+vmRef(1).url+") <!-- co-type function --> ^co-ambiguous",
    "- [run()]("+ref(1,"src/missing.rs").url+") <!-- co-type function --> ^co-offline",
    "- [run()]("+vmRef(2).url+") <!-- co-type function --> ^co-run"].join("\n");
  const {p,view,tree}=setup(t,doc);
  host.requestUrl=async({url})=>{
    if(url.includes("missing.rs"))throw Error("offline");
    return {status:200,text:"impl X {fn save(){}} impl Y {fn save(){}}\nfn run(){}"};
  };
  p.edit(view,tree().byId.get("co-run").entry);await tick();save();await tick();
  assert.equal(tree().text,doc);
  p.commands.find(c=>c.id==="qualify-rust-titles").callback();await tick();
  assert.match(q(".co-title-migration").textContent,/missing.rs/);
  q(".co-title-migration .mod-cta").click();
  assert.equal(tree().text,doc.replace("[run()]("+vmRef(2).url,"[dragonball::vm::run()]("+vmRef(2).url));
});

test("full method titles identify a self call even when a second type defines the same method",async t=>{
  const {p,view,tree}=setup(t,"",vmRef(1).url);
  host.requestUrl=async()=>({status:200,text:vmSource.join("\n")});
  p.add(view,undefined,vmRef("6-L8").url);
  change(".co-type","function");await tick();
  assert.equal(q(title).value,full+"::save()");
  save();await tick();
  assert.equal(q(".co-title").textContent,"MachineState::save()");
  q(".co-title").click();await tick();
  q('[data-line="7"] .co-preview-number').click();q(".co-call").click();
  assert.equal(q(".co-quick-title").value,full+"::flush()");
  q(".co-quick-save").click();await tick();
  assert.equal(tree().nodes[1].entry.title,full+"::flush()");
  q(".co-title").click();await tick();
  q(".co-call-target").click();q(".co-local-definition").click();await tick();
  assert.equal(q(".co-definition-input").value,vmRef(9).url);
});

test("qualified methods with identical local names keep their modules, prose and old class members stay intact",async t=>{
  const other="device::vm::MachineState";
  const doc=["- [snapshot()]("+vmRef(15).url+") <!-- co-type function --> ^co-caller",
    "  - ["+full+"::save()]("+vmRef("6-L8").url+") <!-- co-type function --> ^co-a",
    "  - ["+other+"::save()]("+ref("2-L5","device/src/vm.rs").url+") <!-- co-type function --> ^co-b",
    "  - [检查 MachineState::save()]("+vmRef(7).url+") <!-- co-type block --> ^co-prose",
    "",oldVM].join("\n");
  const {p,view,tree}=setup(t,doc);
  assert.deepEqual([...view.dom.querySelectorAll(".co-title")].slice(1,4).map(b=>b.textContent),
    [full+"::save()",other+"::save()","检查 MachineState::save()"]);
  host.requestUrl=async()=>({status:200,text:vmSource.join("\n")});
  p.edit(view,tree().byId.get("co-vm").entry);await tick();
  q(".co-class-split").click();
  assert.equal(document.querySelectorAll(".co-class-members input:disabled").length,5);
  assert.equal(document.querySelectorAll(".co-class-members input:checked").length,0);
  assert.equal(tree().text,doc);
});

test("permalink structure and constant suggestions use their Rust scope and respect manual titles",async t=>{
  const {p,view,tree}=setup(t,"",vmRef(1).url);
  host.requestUrl=async()=>({status:200,text:vmSource.join("\n")});
  p.add(view,undefined,vmRef("1-L3").url);
  change(".co-type","struct");await tick();
  assert.equal(q(title).value,"struct "+full);
  save();await tick();
  assert.equal(tree().nodes[0].entry.title,"struct "+full);
  assert.match(tree().text,/co-decl struct MachineState 1 3/);
  p.add(view,tree().nodes[0].entry,vmRef(5).url);
  change(".co-type","global");await tick();
  assert.equal(q(title).value,full+"::LIMIT");
  q(title).value="最大数量";q(title).dispatchEvent(new window.Event("input"));
  change(".co-type","block");change(".co-type","global");
  save();await tick();
  assert.equal(tree().nodes[1].entry.title,"最大数量");
});

const traitPair=["trait A { fn run(); }","trait B { fn run(); }","struct Vm;",
  "impl A for Vm { fn run() {} } impl B for Vm { fn run() {} }"];
const pairNames=["<crate::Vm as A>::run()","<crate::Vm as B>::run()"];
async function pairForm(t,source=traitPair,doc="",end=source.length){
  const range=ref((end-1)+"-L"+end);
  const env=setup(t,doc,range.url),{p,view,tree}=env;
  host.requestUrl=async()=>({status:200,text:source.join("\n")});
  if(doc){
    p.edit(view,tree().nodes[0].entry);await tick();q(".co-class-split").click();
  }else{
    p.add(view,undefined,range.url);change(".co-type","class");await tick();
  }
  return {...env,boxes:[...document.querySelectorAll(".co-class-members input")]};
}
for(const [source,names] of [[traitPair,pairNames],
  [["struct Vm;","impl Vm { fn start() {} fn stop() {} }"],["crate::Vm::start()","crate::Vm::stop()"]]]){
  test("same-line Rust Class saves both methods and restores IDs in one undo/redo: "+names.join(", "),async t=>{
    const {tree,view,boxes}=await pairForm(t,source);
    assert.deepEqual(boxes.map(b=>b.nextElementSibling.textContent),["struct crate::Vm",...names]);
    assert(boxes.every(b=>b.checked));
    save();await require("./host.cjs").confirmDraft();
    const saved=tree(),[root,,a,b]=saved.nodes;
    assert.equal(saved.nodes.length,4,String(warnings.at(-1)));
    assert.equal(root.entry.kind,"class");
    assert.equal(saved.nodes[1].entry.kind,"struct");
    assert.equal(saved.byId.size,4);
    for(const [i,n] of [a,b].entries()){
      assert.equal(n.parent,root);assert.equal(n.entry.kind,"function");
      assert.equal(n.entry.title,names[i]);assert.equal(n.entry.ref.url,ref(source.length).url);
      assert.equal(saved.byId.get(n.entry.id),n);
    }
    assert(undo(view));assert.equal(tree().text,"");assert(redo(view));
    assert.equal(tree().text,saved.text);assert.equal(tree().byId.size,4);
  });
}

test("same-line Rust reopens, adds B after renamed A and retains independent notes and links",async t=>{
  const first=await pairForm(t);
  first.boxes[2].click();save();await require("./host.cjs").confirmDraft();
  const a=first.tree().nodes[2].entry;
  first.p.edit(first.view,a);await tick();
  q(title).value=pairNames[1];q(title).dispatchEvent(new window.Event("input"));
  document.querySelectorAll(title)[1].value="A 说明";
  save();await tick();
  first.p.forms.annotate(first.view,first.tree().byId.get(a.id).entry,4,"A 批注");
  const old=first.tree().text+"\n\n外链 [[#^"+a.id+"|A]]";
  const second=await pairForm(t,traitPair,old);
  assert.deepEqual(second.boxes.map(b=>b.disabled),[true,true,false]);
  assert.deepEqual(second.boxes.map(b=>b.checked),[false,false,true]);
  save();await require("./host.cjs").confirmDraft();
  const methods=second.tree().nodes.filter(n=>n.entry.kind==="function");
  assert.equal(methods.length,2,String(warnings.at(-1)));
  const b=methods.find(n=>n.entry.id!==a.id).entry;
  second.p.edit(second.view,b);await tick();document.querySelectorAll(title)[1].value="B 说明";save();await tick();
  second.p.forms.annotate(second.view,b,4,"B 批注");
  const final=await pairForm(t,traitPair,second.tree().text+" [[#^"+b.id+"|B]]");
  assert.deepEqual(final.boxes.map(b=>b.disabled),[true,true,true]);
  const tree=final.tree();
  const snapshot=await final.p.index.refresh(final.view);
  assert.deepEqual(snapshot.links.map(l=>l.node?.entry.rustMethod),pairNames);
  for(const [entry,alias] of [[a,"A"],[b,"B"]]){
    const current=tree.byId.get(entry.id).entry;
    assert.equal(current.lineNotes.get(4),alias+" 批注");
    assert.equal(current.note,alias+" 说明");
    assert.equal(current.title,pairNames[1]);
    assert(tree.text.includes("[[#^"+entry.id+"|"+alias+"]]"));
  }
  assert.equal(tree.byId.size,4);
});

test("same-line Rust permalink cannot append to the only recorded member, even under its other title",async t=>{
  const {tree,p,boxes}=await pairForm(t);
  boxes[2].click();save();await require("./host.cjs").confirmDraft();
  const text=tree().text,r=ref(4);
  const value={title:pairNames[1],ref:r,note:"for B",detail:"",lineNotes:new Map(),kind:"function",parentId:""};
  for(const lines of [traitPair,undefined,["","","","impl Vm { fn broken("]]){
    assert.throws(()=>api.archiveEdit(api.inspectArchive(text,r,lines),value,{}),/Class/);
  }
  assert((await p.archives.prepare(r)).analysis.rustAmbiguous);
  assert.equal(tree().text,text);
  const before=tree(),copy=text.split("\n").find(l=>l.includes(pairNames[0])).replace(pairNames[0],"另一标题").replace(/\^co-\S+$/,"^co-clone");
  assert.throws(()=>before.verifyProtected(new api.OutlineTree(text.trimEnd()+"\n"+copy),{verifiedMembers:true}),/相同定义|方法/);
});

test("same-line Rust conversion verifies existing evidence before adding missing methods",async t=>{
  const struct="- [Vm]("+ref(3).url+") <!-- co-type struct --> <!-- co-decl struct Vm 3 3 --> ^co-vm";
  const {p,view,tree}=setup(t,struct,ref(3).url);
  host.requestUrl=async()=>({status:200,text:traitPair.join("\n")});
  const convert=async()=>{
    p.order(view,tree().byId.get("co-vm").entry,{type:"convertClass"});await tick();
    q(convertSave).click();await tick();
  };
  await convert();
  assert.deepEqual(tree().nodes.slice(2).map(n=>n.entry.rustMethod),pairNames);
  const line=tree().text.split("\n").find(l=>l.includes(pairNames[0])).replace(pairNames[0],"改名");
  assert(undo(view));
  view.dispatch({changes:{from:struct.length,insert:"\n"+line}});
  await convert();
  assert.deepEqual(tree().nodes.slice(2).map(n=>n.entry.rustMethod),pairNames);
  assert.equal(tree().nodes[2].entry.title,"改名");
});

test("same-line Rust missing or unverified identities never authorize a second definition",async t=>{
  const {tree,boxes}=await pairForm(t);
  boxes[2].click();save();await require("./host.cjs").confirmDraft();
  const doc=tree().text.replace(/ <!-- co-rust-method \S+ -->/,"");
  const entry=new api.OutlineTree(doc).nodes[2].entry;
  assert.equal(entry.rustMethod,undefined);
  const line=doc.split("\n").find(l=>l.includes(pairNames[0]));
  const clone=line.replace(pairNames[0],pairNames[1]).replace(/\^co-\S+$/,"<!-- co-rust-method fake%3A%3Arun() --> ^co-clone");
  assert.throws(()=>tree().verifyProtected(new api.OutlineTree(tree().text.trimEnd()+"\n"+clone),{verifiedMembers:true}),/已有相同定义/);
  const env=await pairForm(t,traitPair,doc);
  save();await tick();
  assert.equal(env.tree().text,doc);
  assert.match(String(warnings.at(-1)),/已有相同定义|方法/);
});

test("same-line Rust archive rechecks split evidence against the destination preview",()=>{
  const range=ref("3-L4"),group=api.rustClasses(traitPair,range)[0];
  const value={kind:"class",ref:range,title:group.name,note:"",detail:"",lineNotes:new Map(),parentId:"",
    classMembers:group.members.map((m,i)=>({...m,id:"co-row"+i}))};
  for(const source of [undefined,[...traitPair.slice(0,3),"impl A for Vm { fn run() {} }"]]){
    assert.throws(()=>api.archiveEdit(api.inspectArchive("",range,source),value,{}),/方法|预览/);
  }
  const saved=api.archiveEdit(api.inspectArchive("",range,traitPair),value,{});
  const fragment="    - [解释]("+ref(4).url+") <!-- co-type block --> ^co-fragment";
  const before=new api.OutlineTree(saved.text.trimEnd()+"\n"+fragment);
  const after=new api.OutlineTree(saved.text.replace("^co-row1","^co-row1\n"+fragment));
  assert.throws(()=>before.verifyProtected(after),/所属函数/);
  const moved=api.planTransfer(new Map([["A.md",saved.text],["B.md",""]]),
    {source:"A.md",destination:"B.md",id:saved.entry.id,mode:"move"},()=>undefined);
  const dest=moved.edits.find(e=>e.path==="B.md");
  assert.deepEqual(api.parseEntries(dest.after).slice(2).map(e=>e.rustMethod),pairNames);
});

const linkLines=[...traitPair,"fn caller() {","    <Vm as B>::run();","}"];
const caller=["- [caller()]("+ref("5-L7").url+") <!-- co-type function --> ^co-caller",
  "  - ["+pairNames[1]+"]("+ref(6).url+") 调用说明 <!-- co-type call --> ^co-site"].join("\n");
async function linkPair(t,{both=false,rename=false,none=false}={}){
  const first=await pairForm(t,linkLines,"",4);
  if(!both)first.boxes[2].click();
  if(none)first.boxes[1].click();
  save();await require("./host.cjs").confirmDraft();
  const a=first.tree().nodes[2]?.entry;
  if(!none)assert.equal(a.rustMethod,pairNames[0]);
  if(rename){
    first.p.edit(first.view,a);await tick();
    q(title).value=pairNames[1];q(title).dispatchEvent(new window.Event("input"));save();await tick();
  }
  const before=first.tree().text+"\n\n"+caller;
  const env=setup(t,before,ref(4).url);
  host.requestUrl=async({url})=>({status:200,text:url.includes("/git/trees/")?'{"tree":[]}':linkLines.join("\n")});
  const call=env.tree().byId.get("co-site").entry;
  const show=async()=>{
    env.p.linkDefinition(env.view,call);await tick();
    return q(".co-definition-input");
  };
  return {...env,call,show,a,before};
}
function enterLink(input,value){
  input.value=value;input.dispatchEvent(new window.Event("input"));
}
for(const action of ["click","repeat","Enter","rename","empty"]){
  test("F6-R1 ambiguous permalink keeps input, target and history: "+action,async t=>{
    const {view,tree,show,before}=await linkPair(t,{rename:action==="rename",none:action==="empty"});
    const input=await show(),button=q(".co-definition-modal .mod-cta");
    enterLink(input,ref(4).url);
    const submit=()=>action==="Enter"?input.dispatchEvent(new window.KeyboardEvent("keydown",{key:"Enter"})):button.click();
    submit();
    if(action!=="click"){submit();await tick();submit();}
    await tick();
    const target=tree().byId.get("co-site").entry.target;
    assert.deepEqual({input:input.value,target,open:input.isConnected},{input:ref(4).url,target:undefined,open:true});
    assert.equal(tree().text,before);assert(!undo(view));
    assert.match(q(".co-definition-modal").textContent,/Class/);
  });
}
test("F6-R1 same-file B lookup cannot turn a renamed A into B",async t=>{
  const {show,tree,before}=await linkPair(t,{rename:true});
  const input=await show();
  q(".co-local-definition").click();await tick();
  const button=q(".co-definition-modal .mod-cta");
  button.click();button.click();await tick();
  assert.equal(tree().text,before);assert.doesNotMatch(input.value,/\[\[/);
  assert.match(q(".co-definition-modal").textContent,/Class/);
});
test("F6-R1 repository offers A only under impl A, never B or declarations",async t=>{
  const {show,a}=await linkPair(t,{rename:true});
  await show();await q(".co-repo-search").onclick();
  const rows=[...document.querySelectorAll(".co-repo-hit")];
  assert.equal(rows.length,4);
  const row=name=>rows.find(r=>r.querySelector("summary").textContent.includes(name));
  assert.equal(row("impl B").querySelectorAll(".co-repo-reuse,.co-repo-pick").length,0);
  assert.match(row("impl B").textContent,/Class/);
  for(const name of ["trait A","trait B"])assert(!row(name).querySelector(".co-repo-reuse"));
  const reuse=row("impl A").querySelector(".co-repo-reuse");
  for(const s of [pairNames[0],pairNames[1],a.id])assert(reuse.textContent.includes(s),s);
});
test("F6-R1 deep B lookup excludes renamed A",async t=>{
  const {p,view,call,before}=await linkPair(t,{rename:true});
  await p.deep(view,call);await tick();
  assert.equal(document.querySelectorAll(".co-index-result").length,0);
  assert.equal(view.state.doc.toString(),before);
  assert.match(document.body.textContent+" "+warnings.at(-1),/Class/);
});
test("F6-R1 explicit B block resolves by its actual method after reopening",async t=>{
  const {show,view,tree,before}=await linkPair(t,{both:true,rename:true});
  const b=tree().nodes.find(n=>n.entry.rustMethod===pairNames[1]).entry;
  enterLink(await show(),"[[#^"+b.id+"]]");
  q(".co-definition-modal .mod-cta").click();await tick();
  const entries=api.parseEntries(tree().text),target=entries.find(e=>e.id==="co-site").target;
  assert.equal(entries.find(e=>"#^"+e.id===target).rustMethod,pairNames[1]);
  assert(undo(view));assert.equal(tree().text,before);assert(redo(view));
  assert.equal(tree().byId.get("co-site").entry.target,target);
});

for(const route of ["link","deep"]){
  test("F6-R1 "+route+" accepts a display-only rename of a same-note target",async t=>{
    const {view,tree,show,p,call}=await linkPair(t,{both:true});
    const b=tree().nodes.find(n=>n.entry.rustMethod===pairNames[1]).entry;
    let submit;
    if(route==="link"){
      const input=await show();enterLink(input,ref(4).url);
      [...document.querySelectorAll(".co-definition-match")].find(e=>e.textContent.includes(b.id)).click();
      submit=q(".co-definition-modal .mod-cta");
    }else{
      await p.deep(view,call);await tick();submit=q(".co-index-result");
    }
    const from=tree().text.indexOf(pairNames[1],b.from);
    view.dispatch({changes:{from,to:from+pairNames[1].length,insert:"改名"}});
    const changed=tree().text;
    submit.click();await tick();
    const entries=api.parseEntries(tree().text),target=entries.find(e=>e.id===call.id).target;
    const dest=entries.find(e=>"#^"+e.id===target);
    assert.equal(dest?.rustMethod,pairNames[1]);assert.equal(dest.title,"改名");
    assert(undo(view));assert.equal(tree().text,changed);
  });
}

test("a partial Rust selection can preview one impl, then all parts without including other types",async t=>{
  const {p,view,tree}=setup(t);
  const source=["struct Other;","pub struct VirtSandbox { sid: String }","impl Other {fn wrong() {}}",
    "impl VirtSandbox {","    pub async fn new() {}","}","#[async_trait]","impl Sandbox for VirtSandbox {",
    "    async fn start(&self) {}","}"];
  host.requestUrl=async()=>({status:200,text:source.join("\n")});
  p.add(view,undefined,ref(9).url);change(".co-type","class");await tick();
  assert.match(q(".co-class-related button").textContent,/完整 impl Sandbox for VirtSandbox/);
  q(".co-class-related button").click();await tick();
  assert.equal(q(".co-editor-source input").value,ref("8-L10").url);
  assert.equal(q(title).value,"crate::VirtSandbox");
  assert.equal(document.querySelectorAll(".co-class-members input").length,1);
  q(".co-class-related button").click();await tick();
  assert.equal(q(".co-editor-source input").value,ref("2-L10").url);
  assert.deepEqual([...document.querySelectorAll(".co-class-part")].map(h=>h.textContent),[
    "struct VirtSandbox · L2","impl VirtSandbox · L4–6","impl Sandbox for VirtSandbox · L8–10"]);
  assert.equal(tree().nodes.length,0);
  save();await require("./host.cjs").confirmDraft();
  assert.deepEqual(tree().nodes.map(n=>[n.entry.title,n.entry.ref.start,n.entry.ref.end]),[
    ["crate::VirtSandbox",2,10],["struct crate::VirtSandbox",2,2],["crate::VirtSandbox.sid",2,2],
    ["crate::VirtSandbox::new()",5,5],["<crate::VirtSandbox as Sandbox>::start()",9,9]]);
  assert(undo(view));assert.equal(tree().text,"");
});

test("explicit crate imports, aliases, inline modules and super paths resolve the receiver outside the selection",()=>{
  const path="runtime/virt_container/src/sandbox/startup.rs";
  const source=["use super::{SandboxInner, VirtSandbox};",
    "use crate::{sandbox::{VirtSandbox as VS}, other::Different};",
    "impl VirtSandbox { pub(super) async fn start(&self) {} }",
    "impl crate::sandbox::VirtSandbox { fn prepare() {} }",
    "impl Persist for VS { fn save(&self) {} }",
    "mod child { impl super::super::VirtSandbox { fn stop(&self) {} } }",
    "mod unrelated { struct VirtSandbox; impl VirtSandbox {fn stop() {}} }",
    "mod unknown { use super::*; impl VirtSandbox {fn stop() {}} }"];
  const groups=api.rustClasses(source,ref("3-L8",path));
  assert.deepEqual(groups.map(g=>g.name),["virt_container::sandbox::VirtSandbox",
    "virt_container::sandbox::startup::unrelated::VirtSandbox","virt_container::sandbox::startup::unknown::VirtSandbox"]);
  const name=groups[0].name;
  assert.deepEqual(groups[0].members.map(m=>m.title),[name+"::start()",name+"::prepare()","<"+name+" as Persist>::save()",name+"::stop()"]);
  const clash=["use crate::first::Vm;","use crate::second::Vm;","impl Vm {fn f() {}}"];
  assert.equal(api.rustClasses(clash,ref(3,path))[0].name,"virt_container::sandbox::startup::Vm");
});

test("an isolated method parse error does not erase valid siblings or turn an unfinished impl into a class",()=>{
  const source=["impl Vm {"," fn first() {}"," fn damaged() { let x = ; }"," fn last() {}","}"];
  const groups=api.rustClasses(source,ref("1-L5"));
  assert.deepEqual(groups[0].members.map(m=>m.title),["crate::Vm::first()","crate::Vm::last()"]);
  assert.deepEqual(api.rustClasses(source.slice(0,4),ref("1-L4")),[]);
});

test("Rust class search runs only on request and exposes pinned impl links without changing the draft",async t=>{
  const path="virt_container/src/sandbox.rs",base=ref(1,path);
  const {p,view,tree}=setup(t,"",base.url);
  const sibling="virt_container/src/sandbox/startup.rs";
  const calls=[];
  host.requestUrl=async({url})=>{
    calls.push(url);
    if(url.includes("/git/trees/"))return {status:200,text:JSON.stringify({tree:[
      path,sibling,"virt_container/src/other.rs","unrelated/src/sandbox/startup.rs"
    ].map(path=>({type:"blob",size:300,path}))})};
    if(url.endsWith(path))return {status:200,text:"pub struct VirtSandbox;"};
    if(url.endsWith(sibling))return {status:200,text:["use super::VirtSandbox;","#[async_trait]",
      "impl Sandbox for VirtSandbox {"," #[instrument] async fn start(&self) {}","}"].join("\n")};
    return {status:200,text:"struct VirtSandbox; impl VirtSandbox {fn wrong() {}}"};
  };
  p.add(view,undefined,base.url);change(".co-type","class");await tick();
  assert.equal(calls.length,1);
  await q(".co-class-related button").onclick();
  assert.equal(calls.length,4);assert(!calls.some(s=>s.includes("unrelated")));
  assert.match(q(".co-class-results").textContent,/impl Sandbox for VirtSandbox.*sandbox\/startup.rs L3–5.*start\(\)/);
  assert.doesNotMatch(q(".co-class-results").textContent,/wrong/);
  assert.ok(q(".co-class-results button").title.endsWith(ref("3-L5",sibling).url));
  assert.equal(q(".co-editor-source input").value,base.url);
  assert.equal(tree().nodes.length,0);
});

test("review class edits field and method annotations before a single editor transaction",async t=>{
  const {p,tree,view}=setup(t);
  p.add(view,undefined,whole.url);change(".co-type","class");await tick();save();await tick();
  const root=q(".co-workbench");
  const pick=async name=>{
    [...root.querySelectorAll(".co-draft-name")].find(b=>b.querySelector("span").textContent===name).click();await tick();
  };
  const write=(input,text)=>{input.value=text;input.dispatchEvent(new window.Event("input"));};
  await pick("id");
  write(root.querySelectorAll(".co-editor-fields input[type=text]")[1],"序号");
  await pick("run()");
  write(root.querySelector(".co-editor-fields textarea"),"**运行**");
  root.querySelector('[data-line="14"] .co-line-add').click();
  write(root.querySelector(".co-line-input"),"检查原始字符串");
  root.querySelector(".co-line-input").dispatchEvent(new window.KeyboardEvent("keydown",{key:"Enter"}));
  await pick("id");assert.equal(tree().text,"");
  await require("./host.cjs").confirmDraft();
  const entries=tree().nodes.map(n=>n.entry);
  assert.equal(entries[2].note,"序号");assert.equal(entries[2].fieldType,"u32");
  assert.equal(entries[5].detail,"**运行**");assert.equal(entries[5].lineNotes.get(14),"检查原始字符串");
  assert(undo(view));assert.equal(tree().text,"");
});

const segmentedSource=["struct Vm { id: usize }","struct Hidden;","impl Vm {","    fn start() {}","}",
  "impl Hidden { fn wrong() {} }","// ignored","impl Stop for Vm {","    fn stop() {}","}"];
const previewRows=()=>[...document.querySelectorAll(".co-editor-source .co-preview-row")].map(r=>Number(r.dataset.line));
const rangeButton=(index,action)=>document.querySelectorAll(".co-class-range-"+action)[index].click();
const applyRange=async text=>{
  q(".co-class-range-edit input").value=text;
  q(".co-class-range-apply").click();await tick();
};
test("segmented class reviews only chosen parts, saves exact lines, keeps member ownership and undo",async t=>{
  const {p,view,tree}=setup(t);
  host.requestUrl=async()=>({status:200,text:segmentedSource.join("\n")});
  p.add(view,undefined,ref(1).url);change(".co-type","class");await tick();
  q(".co-class-range-all").click();await tick();
  assert.deepEqual(previewRows(),[1,3,4,5,8,9,10]);
  assert.equal(document.querySelectorAll(".co-class-range-row").length,3);
  assert.equal(document.querySelectorAll(".co-class-picker option").length,1);
  assert.doesNotMatch(q(".co-class-members").textContent,/Hidden|wrong/);
  rangeButton(1,"remove");await tick();
  assert.deepEqual(previewRows(),[1,8,9,10]);
  assert.doesNotMatch(q(".co-class-members").textContent,/start/);
  save();await tick();
  assert.deepEqual([...document.querySelectorAll(".co-workbench .co-preview-row")].map(r=>+r.dataset.line),[1,8,9,10]);
  await require("./host.cjs").confirmDraft();
  assert.deepEqual(tree().nodes.map(n=>n.entry.title),["crate::Vm","struct crate::Vm","crate::Vm.id","<crate::Vm as Stop>::stop()"]);
  const entry=tree().nodes[0].entry,stored=tree().text;
  assert.match(stored,/<!-- co-ranges 1-1,8-10 -->/);
  assert.deepEqual(api.snippet(segmentedSource,entry.ref),[segmentedSource[0],...segmentedSource.slice(7)]);
  assert.deepEqual(api.rustClasses(segmentedSource,entry.ref)[0].parts.map(p=>p.ref.start),[1,8]);
  assert.equal(api.identicalRange(entry.ref,ref("1-L10")),false);
  assert.equal(api.inspectArchive(stored,ref("4"),segmentedSource).classOwners.length,0);
  assert(undo(view));assert.equal(tree().text,"");assert(redo(view));
  p.edit(view,tree().nodes[0].entry);await tick();
  assert.deepEqual(previewRows(),[1,8,9,10]);
  rangeButton(1,"remove");await tick();
  assert.match(warnings.at(-1),/已有成员/);assert.deepEqual(previewRows(),[1,8,9,10]);
  q(".co-class-range-include").click();await tick();
  q(".co-class-split").click();
  assert.equal(document.querySelectorAll(".co-class-members input:checked").length,1);
  save();await require("./host.cjs").confirmDraft();
  assert.match(tree().text,/co-ranges 1-1,3-5,8-10/);
  assert.equal(tree().nodes[0].entry.id,entry.id);
  assert.equal(tree().nodes.filter(n=>n.entry.title==="crate::Vm::start()").length,1);
  assert(undo(view));assert.equal(tree().text,stored);
});

test("parent-only ranges can be inserted, changed without moving endpoints, removed and reopened",async t=>{
  const {p,view,tree}=setup(t);
  p.add(view,undefined,ref("19-L21").url);change(".co-type","class");await tick();
  q(".co-class-split").click();
  q(".co-class-range-add").click();await applyRange("3-7");
  assert.deepEqual(previewRows(),[3,4,5,6,7,19,20,21]);
  q(".co-class-range-add").click();await applyRange("7-9");
  assert.match(q(".co-class-ranges [role=alert]").textContent,/重叠/);
  await applyRange("25");assert.match(warnings.at(-1),/超出文件/);
  q(".co-class-gaps").click();
  assert.equal(document.querySelector('.co-editor-source [data-line="11"] .co-line-add'),null);
  q('.co-editor-source [data-line="11"] .co-preview-number').click();
  q('.co-editor-source [data-line="12"] .co-preview-number').dispatchEvent(new window.MouseEvent("click",{bubbles:true,shiftKey:true}));
  assert.equal(q(".co-class-range-edit input").value,"L11–12");
  q(".co-class-range-apply").click();await tick();
  save();await tick();
  assert.match(tree().text,/co-ranges 3-7,11-12,19-21/);
  const entry=tree().nodes[0].entry;
  p.edit(view,entry);await tick();
  rangeButton(1,"modify");await applyRange("L9–16");
  assert.deepEqual(previewRows(),[3,4,5,6,7,9,10,11,12,13,14,15,16,19,20,21]);
  save();await tick();
  assert.match(tree().text,/co-ranges 3-7,9-16,19-21/);
  assert.equal(tree().nodes[0].entry.ref.url,entry.ref.url);
  p.edit(view,tree().nodes[0].entry);await tick();
  rangeButton(1,"remove");await tick();rangeButton(0,"remove");await tick();
  save();await tick();
  assert.doesNotMatch(tree().text,/co-ranges/);
  assert.equal(tree().nodes[0].entry.ref.url,ref("19-L21").url);
  assert.equal(tree().nodes[0].entry.id,entry.id);
});

test("segment metadata fails closed and notes in a middle segment prevent accidental removal",async t=>{
  const doc="- [Vm]("+ref("3-L21").url+") <!-- co-type class --> <!-- co-ranges 3-7,9-12,19-21 --> ^co-vm";
  for(const bad of ["3-7,7-21","3-2,19-21","3-7,19-20","3-7","3-7,9-12,19-21 --> <!-- co-ranges 3-7,19-21"]){
    assert.equal(api.parseEntries(doc.replace("3-7,9-12,19-21",bad))[0].unsafeMetadata,true);
  }
  assert.equal(api.parseEntries(doc.replace("co-type class","co-type function"))[0].unsafeMetadata,true);
  const annotated=doc+"\n  - [L10]("+ref(10).url+") 💬 keep";
  assert.equal(api.parseEntries(doc+"\n  - [L8]("+ref(8).url+") 💬 outside")[0].unsafeMetadata,true);
  const {p,view,tree}=setup(t,annotated);
  p.edit(view,tree().nodes[0].entry);await tick();
  rangeButton(1,"remove");await tick();
  assert.match(warnings.at(-1),/行批注 L10/);
  rangeButton(1,"modify");await applyRange("10-15");save();await tick();
  assert.equal(tree().text,annotated.replace("9-12","10-15"));
});

test("converting an existing continuous class updates its open preview and preserves annotations and metadata",async t=>{
  const doc="- [Vm]("+ref("1-L10").url+") note <!-- co-type class --> <!-- co-extra keep --> ^co-vm";
  const {p,view,tree}=setup(t,doc);
  host.requestUrl=async()=>({status:200,text:segmentedSource.join("\n")});
  q(".co-title").click();await tick();
  assert.equal(document.querySelectorAll(".co-preview-row").length,10);
  p.edit(view,tree().nodes[0].entry);await tick();
  q(".co-class-range-all").click();await tick();
  q('.co-editor-source [data-line="9"] .co-line-add').click();
  const field=q(".co-editor-source .co-line-input");
  field.value="stop";field.dispatchEvent(new window.KeyboardEvent("keydown",{key:"Enter"}));
  save();await tick();
  assert.match(tree().text,/note <!-- co-type class --> <!-- co-extra keep --> <!-- co-ranges 1-1,3-5,8-10 -->/);
  assert.equal(tree().nodes[0].entry.lineNotes.get(9),"stop");
  assert.deepEqual([...document.querySelectorAll(".co-preview-row")].map(r=>+r.dataset.line),[1,3,4,5,8,9,10]);
  assert.equal(q(".co-ref").textContent,"3 段");
  assert(undo(view));assert.equal(tree().text,doc);
});

function draftStorage(t){
  const previous=Object.getOwnPropertyDescriptor(window,"localStorage"),values=new Map();
  const storage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};
  Object.defineProperty(window,"localStorage",{configurable:true,value:storage});
  t.after(()=>Object.defineProperty(window,"localStorage",previous));
  return {values,storage,records:()=>JSON.parse([...values.entries()].find(([k])=>k.includes("class-drafts:"))?.[1]??"[]")};
}
const draftButton=(text,scope=".co-workbench")=>[...q(scope).querySelectorAll("button")].find(b=>b.textContent===text);
async function draftWait(fn){
  for(let i=0;i<160;i++){if(fn())return;await tick();}
  assert.fail(String(fn)+" · "+warnings.at(-1)+" · "+document.body.textContent.slice(-300));
}
const writeDraft=(input,text)=>{input.value=text;input.dispatchEvent(new window.Event("input"));};
for(const edit of [false,true])test("Rust draft box restores selected members, unsent line and notes in a fresh plugin · "+(edit?"edit":"archive"),async t=>{
  const {records}=draftStorage(t);
  const doc=edit?"unrelated private text\n\n- [Vm]("+whole.url+") <!-- co-type class --> ^co-vm":"";
  const {p,tree,view}=setup(t,doc);
  if(edit){p.edit(view,tree().nodes[0].entry);await tick();q(".co-class-split").click();}
  else{p.add(view,undefined,whole.url);change(".co-type","class");}
  await tick();
  q(".co-class-members input").click();
  save();await tick();
  const pick=async name=>{[...q(".co-workbench").querySelectorAll(".co-draft-name")].find(b=>b.querySelector("span").textContent===name).click();await tick();};
  await pick("run()");
  writeDraft(q(".co-workbench textarea"),"**运行**");
  q('.co-workbench [data-line="14"] .co-line-add').click();
  writeDraft(q(".co-workbench .co-line-input"),"正在编辑");
  draftButton("暂存并退出").click();
  await draftWait(()=>!document.querySelector(".co-workbench,.co-node-editor"));
  assert.equal(records().length,1);
  assert.doesNotMatch(JSON.stringify(records()),/unrelated private text|fn nested/);
  assert.equal(tree().text,doc);
  const fresh=setup(t,doc);
  const command=fresh.p.commands.find(c=>c.id==="draft-box");
  command.callback();await tick();
  assert.match(q(".co-draft-box").textContent,/正在编辑/);
  draftButton("继续审核",".co-draft-box").click();
  await draftWait(()=>document.querySelector(".co-workbench .co-line-input"));
  assert.equal(q(".co-workbench .co-line-input").value,"正在编辑");
  assert.equal(q(".co-workbench textarea").value,"**运行**");
  assert.equal(q(".co-workbench .co-draft-save").textContent,"已暂存");
  assert.equal(fresh.tree().text,doc);
  draftButton("保存批注").click();
  await require("./host.cjs").confirmDraft();
  const entries=fresh.tree().nodes.map(n=>n.entry);
  assert.equal(entries.find(e=>e.title.endsWith("run()")).lineNotes.get(14),"正在编辑");
  assert.ok(!entries.some(e=>e.kind==="struct"));
  assert.equal(records().length,0);
});
test("failed Rust save keeps the form open, retries, then deletion requires confirmation",async t=>{
  const {records,storage}=draftStorage(t),set=storage.setItem;
  const {p,tree,view}=setup(t);
  p.add(view,undefined,whole.url);change(".co-type","class");await tick();save();await tick();
  storage.setItem=()=>{throw Error("quota");};
  writeDraft(q(".co-workbench textarea"),"保留修改");
  draftButton("暂存并退出").click();
  await draftWait(()=>document.querySelector(".co-draft-save")?.textContent==="保存失败");
  assert.equal(q(".co-workbench textarea").value,"保留修改");
  storage.setItem=set;
  draftButton("暂存并退出").click();
  await draftWait(()=>!document.querySelector(".co-workbench"));
  assert.equal(records().length,1);
  p.commands.find(c=>c.id==="draft-box").callback();await tick();
  draftButton("删除草稿",".co-draft-box").click();
  assert.equal(records().length,1);draftButton("确认删除",".co-draft-box").click();await tick();
  assert.equal(records().length,0);assert.equal(tree().text,"");
});

test("Rust draft box refuses an outdated deletion and keeps recoverable text if the target changed",async t=>{
  const {records}=draftStorage(t),{p,tree,view}=setup(t);
  p.add(view,undefined,whole.url);change(".co-type","class");await tick();save();await tick();
  writeDraft(q(".co-workbench textarea"),"原审核内容");
  await draftWait(()=>records().length===1);
  const cmd=p.commands.find(c=>c.id==="draft-box");
  cmd.callback();await tick();
  writeDraft(q(".co-workbench textarea"),"最新审核内容");
  await draftWait(()=>JSON.stringify(records()).includes("最新审核内容"));
  draftButton("删除草稿",".co-draft-box").click();draftButton("确认删除",".co-draft-box").click();await tick();
  assert.match(String(warnings.at(-1)),/其他窗口/);
  assert.equal(records().length,1);
  draftButton("返回").click();await tick();
  view.dispatch({changes:{from:0,insert:"外部修改"}});
  draftButton("刷新",".co-draft-box").click();await tick();
  draftButton("继续审核",".co-draft-box").click();
  await draftWait(()=>String(warnings.at(-1)).includes("目标已被其他源码或笔记占用"));
  assert.equal(records().length,1);
  assert.equal(tree().text,"外部修改");
  view.dispatch({changes:{from:0,to:view.state.doc.length,insert:"# src/lib.rs"}});
  draftButton("继续审核",".co-draft-box").click();
  await draftWait(()=>String(warnings.at(-1)).includes("目标笔记已变化"));
  assert.equal(records().length,1);
  assert.equal(tree().text,"# src/lib.rs");
  assert.match(q(".co-draft-box").textContent,/最新审核内容/);
});

function multiDrag(scope,start,end,modifier={}){
  const number=n=>q(scope+' [data-line="'+n+'"] .co-preview-number');
  const handle=number(start),target=number(end);
  document.elementFromPoint=()=>target;
  try{
    for(const type of ["pointerdown","pointermove","pointerup","click"])
      handle.dispatchEvent(new window.MouseEvent(type,{bubbles:true,cancelable:true,...modifier}));
  }finally{delete document.elementFromPoint;}
}

test("class range list accepts several comma-separated spans in a single edit",async t=>{
  const {p,view}=setup(t);
  host.requestUrl=async()=>({status:200,text:segmentedSource.join("\n")});
  p.add(view,undefined,ref(1).url);change(".co-type","class");await tick();
  q(".co-class-range-add").click();await applyRange("8-10，3-5");
  assert.deepEqual(previewRows(),[1,3,4,5,8,9,10]);
  assert.equal(document.querySelectorAll(".co-class-members input:checked").length,3);
});

test("Cmd drag and append in the modal combine Rust declarations before automatic member review",async t=>{
  const {p,view,tree}=setup(t);
  host.requestUrl=async()=>({status:200,text:segmentedSource.join("\n")});
  p.add(view,undefined,ref(1).url);await tick();
  multiDrag(".co-editor-source",5,3,{metaKey:true});await tick();
  assert.equal(q(".co-type").value,"class");
  assert.equal(q(".co-selected-range").textContent,"L1、L3–5");
  q(".co-editor-source .co-append-range").click();
  multiDrag(".co-editor-source",8,10);await tick();
  assert.equal(q(".co-selected-range").textContent,"L1、L3–5、L8–10");
  assert.doesNotMatch(q(".co-class-members").textContent,/wrong|Hidden/);
  assert(!document.querySelector('.co-editor-source [data-line="6"] .co-line-add'));
  save();await tick();await require("./host.cjs").confirmDraft();
  assert.match(tree().text,/co-ranges 1-1,3-5,8-10/);
  assert.deepEqual(tree().nodes.map(n=>n.entry.title),["crate::Vm","struct crate::Vm","crate::Vm.id","crate::Vm::start()","<crate::Vm as Stop>::stop()"]);
  assert(undo(view));assert.equal(tree().text,"");
});

test("outline Ctrl drag keeps just the selected Rust parts through archive and review",async t=>{
  const doc="- [source]("+ref("1-L10").url+") ^co-source";
  const {tree}=setup(t,doc);
  host.requestUrl=async()=>({status:200,text:segmentedSource.join("\n")});
  q(".co-title").click();await tick();
  const scope='[data-co-id="co-source"]';
  q(scope+' [data-line="1"] .co-preview-number').click();
  multiDrag(scope,8,10,{ctrlKey:true});
  assert.equal(q(scope+" .co-range-label").textContent,"L1、L8–10");
  q(scope+" .co-class").click();await tick();
  assert.deepEqual(previewRows(),[1,8,9,10]);
  save();await tick();await require("./host.cjs").confirmDraft();
  assert.match(tree().text,/co-ranges 1-1,8-10/);
  assert.doesNotMatch(tree().text,/Hidden|start\(\)|co-inbox/);
});

test("comment-only archive reuses class, then its analysis block, with no syntax-derived function",()=>{
  const data=["/// VM memory","/// other","#[derive(Clone)]","pub enum Region {","    Default,","}"];
  const root="- [Region]("+ref("1-L6").url+") <!-- co-type class --> ^co-region";
  const plan=api.inspectArchive(root,ref("1-L2"),data);
  assert.equal(plan.parents[0].id,"co-region");
  const saved=api.archiveEdit(plan,{ref:plan.ref,kind:"block",note:"",title:"VM",parentId:"",lineNotes:new Map(),detail:""},{});
  assert.equal(api.inspectArchive(saved.text,ref(2),data).parents[0].id,saved.entry.id);
  assert.doesNotMatch(saved.text,/co-inbox/);
});

test("direct supertraits retain generic spelling and bound lines, rejecting guessed imports and unrelated predicates",()=>{
  const lines=[
    "use crate::{storage::Store, io::Read as Input};",
    "pub trait A<T: Read>: Store<T> + 'static",
    "where T: Send, Self: Input + Unknown, Self::Item: NotAParent {",
    "  fn read() where Self: Internal;",
    "  fn write() {}",
    "}"
  ];
  const r=ref("2-L6","src/api.rs"),part=api.rustPart(api.rustSymbols(lines,r),r,"trait");
  assert.deepEqual(part.info.bounds,[
    {text:"Store<T>",line:2,qualified:"crate::storage::Store"},
    {text:"Input",line:3,qualified:"crate::io::Read"},
    {text:"Unknown",line:3,qualified:undefined}
  ]);
  assert.deepEqual(part.members.map(m=>m.kind),["block","function"]);
  const ambiguous=["use crate::one::X;","use crate::two::X;","trait A: X {}"];
  assert.equal(api.rustPart(api.rustSymbols(ambiguous,ref(3)),ref(3),"trait").info.bounds[0].qualified,undefined);
  const normal=["trait D {}","trait B: D {}","trait C {}","trait A: B + C {}"];
  assert.deepEqual(api.rustPart(api.rustSymbols(normal,ref(4)),ref(4),"trait").info.bounds.map(b=>b.qualified),["crate::B","crate::C"]);
});
test("complete empty marker and generic implementations are separate, not a whole Class or ambiguous same-line choices",()=>{
  const code=["trait Marker {}","impl From<A> for Vm {}","impl From<B> for Vm {}"];
  const syms=api.rustSymbols(code,ref(1));
  assert.deepEqual(api.rustPart(syms,ref(1),"trait").members,[]);
  for(const i of [2,3])assert.equal(api.rustPart(syms,ref(i),"impl").info.header,code[i-1].slice(0,-3));
  assert.equal(api.rustPart(syms,ref("2-L3"),"impl"),undefined);
  assert.equal(api.rustPart(api.rustSymbols([code.slice(1).join(" ")],ref(1)),ref(1),"impl"),undefined);
});

for(const [kind,path,range] of [["trait","api","3-L6"],["impl","virt/api","3-L5"]]){
  test("resume "+kind+" split draft with the original relation and pinned header",async t=>{
    const {records}=draftStorage(t);
    const {setup,ref}=require("./reference-fixture.cjs");
    const {notes}=require("./fixtures/hierarchy-notes.cjs")();
    const files=require("./fixtures/rust-hierarchy.cjs");
    const prepare=()=>{
      const {p,docs}=setup(t);docs.clear();
      const parent=kind==="impl"?"api.md":"persist.md";
      docs.set(parent,notes.get(parent));
      host.requestUrl=async({url})=>({status:200,text:files[Object.keys(files).find(k=>url.endsWith("/"+k))]});
      return {p,docs};
    };
    const {p}=prepare();
    p.archiveOnly(undefined,{ref:api.parseRef(ref(range,"a","src/"+path+".rs")),kind});
    await draftWait(()=>document.querySelector(".co-rust-match input:checked"));
    q(".co-node-editor .co-form-actions .mod-cta").click();
    await draftWait(()=>document.querySelector(".co-workbench textarea"));
    writeDraft(q(".co-workbench textarea"),"保留草稿");
    draftButton("暂存并退出").click();
    await draftWait(()=>!document.querySelector(".co-workbench,.co-node-editor"));
    assert.equal(records()[0].form.kind,kind);
    const fresh=prepare();
    fresh.p.commands.find(c=>c.id==="draft-box").callback();await tick();
    draftButton("继续审核",".co-draft-box").click();
    await draftWait(()=>document.querySelector(".co-workbench textarea"));
    await require("./host.cjs").confirmDraft();
    const out=[...fresh.docs].find(([name])=>name.includes("/src/"))[1];
    const [saved]=api.parseEntries(out);
    assert.equal(saved.kind,kind);assert.equal(saved.rustInfo.role,kind);
    assert.equal(api.relations(saved.detail)[0].kind,kind==="trait"?"Rust父Trait":"RustTrait声明");
    assert.match(out,/保留草稿/);assert.equal(records().length,0);
  });
}
