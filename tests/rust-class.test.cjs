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
function setup(t,doc=""){
  host.requestUrl=async()=>({status:200,text:lines.join("\n")});
  const p=new api.Plugin();p.onload();
  const view=mount(doc,p.extension);
  p.active={editor:{cm:view},getMode:()=>"source"};
  t.after(()=>{view.destroy();p.onunload();document.querySelectorAll(".modal").forEach(el=>el.remove());});
  return {p,view,tree:()=>p.tree(view)};
}

test("class targets complete items only, keeping source ranges, separate types and trait owners",()=>{
  const groups=api.rustClasses(lines,whole);
  assert.deepEqual(groups.map(g=>g.name),["Vm","Other"]);
  assert.deepEqual(groups[0].members.map(m=>[m.title,m.kind,m.ref.start,m.ref.end]),[
    ["struct Vm","struct",3,7],["Vm::N","global",9,9],["Vm::run()","function",11,16],
    ["<Vm as Default>::default()","function",20,20]
  ]);
  assert.deepEqual(groups[0].members[0].fields.map(f=>[f.field,f.fieldType,f.ref.start,f.ref.end]),
    [["id","u32",4,4],["data","Option<Vec<T>>",5,6]]);
  assert.deepEqual(api.rustClasses(lines,ref("8-L18"))[0].members.map(m=>m.title),["Vm::N","Vm::run()"]);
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
  assert.deepEqual(groups.map(g=>g.name),["a::Foo","b::Foo","trait T","Color"]);
  assert.deepEqual(groups[2].members.map(m=>m.kind),["block","block","function"]);
  assert.deepEqual(groups[3].members.map(m=>m.title),["enum Color","Color::Red","Color::Blue","<Color as T>::Out","<Color as T>::a()"]);
});

test("permalink modal saves a reviewed class, typed fields and methods in one undo step",async t=>{
  const {p,view,tree}=setup(t);
  p.add(view,undefined,whole.url);
  change(".co-type","class");await tick();
  assert.equal(q(title).value,"Vm");
  assert.equal(q(".co-class-picker").options.length,2);
  assert.equal(q(".co-class-split").checked,true);
  assert.equal(tree().nodes.length,0);
  save();await tick();
  assert.deepEqual(tree().nodes.map(n=>[n.depth,n.entry.title,n.entry.kind]),[
    [0,"Vm","class"],[1,"struct Vm","struct"],[2,"id","block"],[2,"data","block"],
    [1,"Vm::N","global"],[1,"Vm::run()","function"],[1,"<Vm as Default>::default()","function"]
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
  assert.equal(q(title).value,"Other");
  assert.equal(document.querySelectorAll(".co-class-members input").length,1);
  q(".co-class-members input").click();save();
  assert.equal(tree().text,doc);
  q(".co-class-members input").click();save();await tick();
  assert.deepEqual(tree().nodes.map(n=>n.entry.title),["source","Other","Other::run()"],String(warnings.at(-1)));
  assert.equal(tree().nodes[2].depth,2);
  assert(undo(view));assert.equal(tree().text,doc);
});

test("changing type on an existing node keeps user title, notes, descendants and block ID",async t=>{
  const doc="- [虚拟机]("+whole.url+") 已核对 <!-- co-type block --> ^co-vm\n  - [other]("+ref(1).url+") ^co-child";
  const {p,view,tree}=setup(t,doc);
  p.edit(view,tree().nodes[0].entry);await tick();
  change(".co-type","class");
  assert.equal(q(title).value,"虚拟机");
  q(".co-class-members input").click();
  save();await tick();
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
  q(".co-class-split").click();q(title).value="局部";save();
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
  assert.throws(()=>api.archiveEdit(api.inspectArchive(first.text,whole,lines),value,{duplicate:first.entry.id}),/另存/);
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
    assert.equal(m.title,"Store::read_"+i+"()");
    assert.equal(m.ref.url,ref((3+i*3)+"-L"+(5+i*3)).url);
  }
});
