const test=require("node:test"),assert=require("node:assert/strict");
const {api,host,mount,tick,undo,redo,warnings}=require("./host.cjs");
const url="https://github.com/org/demo/blob/"+"a".repeat(40)+"/dragonball/src/vm.rs#L";
const lines=[
 "fn start() {","  MachineState::save();","}",
 "struct MachineState;","impl MachineState {","  fn save() {","    Device::flush();","  }","}",
 "struct Device;","impl Device {","  fn flush() {","    work();","  }","}",
 "impl Default for Device {","  fn default() -> Self {todo!()}","}"
];
const node=(depth,id,title,range,kind="function",extra="",note="")=>
  "  ".repeat(depth)+"- ["+title+"]("+url+range+") "+(note?note+" ":"")+"<!-- co-type "+kind+" -->"+(extra?" "+extra:"")+" ^co-"+id;
const stack=[
 node(0,"root","start()","1-L3"),
 node(1,"site","MachineState::save()",2,"call","","保存入口"),
 node(2,"save","save()","6-L8","function","<!-- co-status todo --> <!-- co-extra test -->","保存分析"),
 "      <!-- co-detail -->","      详情 [[#^co-flush|下游]]","      <!-- /co-detail -->",
 "      - [L7]("+url+"7) 💬 设备",
 node(3,"flush","flush()","12-L14"),
 node(4,"work","写文件",13,"block","","一个步骤"),
 node(1,"default","<Device as Default>::default()",17)
].join("\n");
const q=(s,el=document)=>{const b=el.querySelector(s);assert(b,s+" "+warnings.at(-1));return b};
function setup(t,text=stack,others={}){
 const p=new api.Plugin(),docs=new Map(Object.entries({"Stack.md":text,...others}));
 const files=new Map([...docs].map(([path])=>[path,{path,extension:"md",stat:{size:1,mtime:1}}]));
 const writes=[],leaves=[];
 p.app.vault={getName:()=>"demo",getMarkdownFiles:()=>[...files.values()],getFileByPath:path=>files.get(path),
  read:async f=>docs.get(f.path),cachedRead:async f=>docs.get(f.path),on:()=>({}),
  process:async(f,change)=>{const after=change(docs.get(f.path));writes.push(f.path);docs.set(f.path,after);return after}};
 p.app.workspace.getLeavesOfType=()=>leaves;
 p.app.metadataCache={getFirstLinkpathDest:link=>files.get(link)||files.get(link+".md")};
 host.requestUrl=async()=>({status:200,text:lines.join("\n")});
 p.onload();
 const view=mount(text,p.extension,"Stack.md");
 p.active={file:files.get("Stack.md"),editor:{cm:view},getMode:()=>"source",save:async()=>{writes.push("Stack.md");docs.set("Stack.md",view.state.doc.toString())}};
 leaves.push({view:p.active});
 const cmd=async(id="organize-rust-methods")=>{p.commands.find(c=>c.id===id).callback();await tick();await tick();};
 const tree=()=>p.tree(view);
 const preview=async()=>{
   await cmd();q(".co-method-preview").click();
   assert(!q(".co-method-organize .mod-cta").disabled,q(".co-method-organize").textContent);
 };
 const apply=async()=>{q(".co-method-organize .mod-cta").click();await tick();await tick()};
 t.after(()=>{p.reader?.close();view.destroy();p.onunload();document.querySelectorAll(".modal").forEach(e=>e.remove())});
 return {p,view,tree,docs,writes,cmd,preview,apply};
}
test("nested methods move bottom-up, preserving real calls, fallback references and all annotations in one undo",async t=>{
 const {tree,preview,apply,view}=setup(t);
 await preview();
 assert.equal(tree().text,stack);
 assert.match(q(".co-transfer-summary").textContent,/3 个方法 · 新建 2 个 Class/);
 await apply();
 const result=tree();
 assert.equal(result.nodes.filter(n=>n.entry.kind==="class").length,2,document.querySelector(".co-method-organize")?.textContent);
 const get=id=>result.byId.get("co-"+id);
 assert.equal(get("save").parent.entry.title,"dragonball::vm::MachineState");
 assert.equal(get("flush").parent.entry.title,"dragonball::vm::Device");
 assert.equal(get("default").parent,get("flush").parent);
 assert.equal(get("work").parent,get("flush"));
 assert.equal(get("save").entry.title,"dragonball::vm::MachineState::save()");
 assert.equal(get("save").entry.status,"todo");assert.equal(get("save").entry.lineNotes.get(7),"设备");
 assert.match(result.text,/co-extra test/);assert.match(result.text,/详情 \[\[#\^co-flush\|下游\]\]/);
 assert.equal(get("site").entry.target,"#^co-save");assert.equal(get("site").entry.note,"保存入口");
 const call=result.nodes.find(n=>n.entry.target==="#^co-flush");
 assert.equal(call.parent,get("save"));assert.equal(call.entry.ref.start,7);
 const reference=result.nodes.find(n=>n.entry.note==="[[#^co-default|函数定义]]");
 assert.equal(reference.entry.kind,"block");assert.equal(reference.parent,get("root"));
 assert(undo(view));assert.equal(tree().text,stack);assert(redo(view));assert.equal(tree().text,result.text);
});
test("inline routes keep line numbers and distinguish same-named files and revisions",async t=>{
 const file="src/runtime-rs/crates/runtimes/virt_container/src/factory/vm.rs";
 const site=node(0,"site","new_hypervisor()",190,"call","[[Target#^co-def|函数定义]]").replace("dragonball/src/vm.rs",file);
 const def=node(0,"def","new_hypervisor()","113-L145","function","","保留独立定义简注");
 const {view,docs}=setup(t,site,{"Target.md":def});
 const toggle=q(".co-inline-toggle",view.dom);
 for(const [path,sha,expected] of [
   [file,"a",null],
   ["src/ops/hypervisor.rs","a","vm.rs L190 → hypervisor.rs L113–145"],
   ["src/api/factory/vm.rs","a","src/factory/vm.rs L190 → api/factory/vm.rs L113–145"],
   [file,"b","vm.rs@aaaaaaaa L190 → vm.rs@bbbbbbbb L113–145"],
 ]){
   docs.set("Target.md",def.replace("dragonball/src/vm.rs",path).replace("a".repeat(40),sha.repeat(40)));
   toggle.click();await tick();
   if(expected){
     const route=q(".co-inline-route",view.dom);
     assert.equal(route.textContent,expected);
     assert(route.title.includes(file+" L190"));
     assert(route.title.includes(path+" L113–145"));
     q(".co-inline-header button",view.dom).click();
   }else{
     assert.equal(view.dom.querySelector(".co-inline-header"),null);
     const range=q(".co-inline-link",view.dom);
     assert.equal(range.textContent,"L113–145");
     assert(range.title.includes(file+" L190 → L113–145"));
     q('.co-inline-tools [aria-label="返回现场"]',view.dom).click();
   }
   assert.equal(document.activeElement,toggle);
   assert.equal(toggle.getAttribute("aria-expanded"),"false");
 }
});
test("same-name calls share a row with the linked definition without losing controls or sibling state",async t=>{
 const name="Template::create()",code="self.config_path().is_none_or(|path| path.exists())";
 const call=id=>node(1,id,name,2,"call","[[Target#^co-create|函数定义]]");
 const doc=[node(0,"root","start()","1-L3"),call("one"),call("two")].join("\n");
 const target=[node(0,"create",name,"6-L8"),"  <!-- co-detail -->","  分析","  <!-- /co-detail -->",
   node(1,"inner","Template::new()",7,"call","[[#^co-new|函数定义]]"),
   node(1,"code",code,8,"block","","简注"),node(0,"new","Template::new()","12-L14")
 ].join("\n").replaceAll("vm.rs","template.rs");
 const {p,view,tree}=setup(t,doc,{"Target.md":target});
 const opened=[];
 p.app.workspace.openLinkText=(...args)=>opened.push(args);
 const site=q('[data-co-id="co-one"]',view.dom),peer=q('[data-co-id="co-two"]',view.dom);
 const toggle=q(".co-inline-toggle",site);
 toggle.click();await tick();
 const summary=q(".co-row > .co-inline-summary",site);
 assert.equal(q(".co-inline-preview",summary).textContent,"→ template.rs");
 assert.equal(q(".co-ref",site).textContent,"L2");
 const range=q(".co-inline-link",summary);
 assert.equal(range.textContent,"L6–8");
 assert.match(range.title,/vm\.rs L2 → .*template\.rs L6–8/);
 range.click();assert.deepEqual(opened,[["Target.md#^co-create","Stack.md",true]]);
 assert.equal(site.querySelectorAll(".co-inline-row").length,2);
 assert.equal(q('[data-definition-id="co-code"] .co-inline-name',site).textContent,code);
 assert(q(".co-inline-name wbr",site));
 assert.equal(q(".co-inline-tree",site).style.getPropertyValue("--co-inline-base"),"1");
 q('[aria-label="显示详情"]',summary).click();
 assert.equal(q(".co-inline-detail",site).hidden,false);
 q(".co-inline-preview",summary).click();await tick();
 assert.equal(site.querySelectorAll(".co-inline-source .co-preview-row").length,3);
 q(".co-inline-preview",summary).click();
 q(".co-inline-tree .co-inline-toggle",site).click();await tick();
 assert.equal(q(".co-inline-tree .co-inline-preview",site).textContent,"定义");
 assert.equal(peer.querySelector(".co-inline-summary"),null);
 toggle.click();assert.equal(site.querySelector(".co-inline-summary"),null);
 toggle.click();await tick();
 assert.equal(site.querySelectorAll(".co-inline-summary").length,2);
 q('.co-row .co-inline-summary [aria-label="返回现场"]',site).click();
 assert.equal(document.activeElement,toggle);
 assert.equal(site.querySelector(".co-inline-item"),null);
 assert.equal(tree().text,doc);
});
test("the inline book reads the caller around the clicked line and keeps the definition separate",async t=>{
 const doc=[node(0,"root","start()","1-L3"),
   node(1,"site","MachineState::save()",2,"call","[[State#^co-save|函数定义]]")].join("\n");
 const target=[node(0,"save","MachineState::save()","6-L8"),
   node(1,"flow","if enabled",7,"flow"),
   node(2,"inner","Device::flush()",7,"call","[[#^co-flush|函数定义]]"),
   "",node(0,"flush","Device::flush()","12-L14")].join("\n");
 const {p,view,tree}=setup(t,doc,{"State.md":target});
 const other=mount(target,p.extension,"State.md");t.after(()=>other.destroy());
 p.app.workspace.getLeavesOfType().push({view:{file:{path:"State.md"},editor:{cm:other},getMode:()=>"source"}});
 const expand=async root=>{
   q(".co-inline-toggle",root).click();await tick();
   const row=q('[data-definition-id="co-inner"] .co-inline-row',root);
   q(".co-inline-toggle",row).click();await tick();
   const book=q(':scope > .co-inline-actions > .co-inline-read',row);
   assert.equal(book.dataset.icon,"book-open");
   assert.equal(book.getAttribute("aria-label"),"进入函数阅读");
   assert(q(".co-inline-summary [aria-label=进入定义]",row));
   book.click();await tick();await tick();
 };
 const check=()=>{
   assert.equal(p.reader.view,other);
   assert.equal(p.reader.root.id,"co-save");
   assert.equal(p.reader.currentEntry().id,"co-inner");
   assert.deepEqual([...document.querySelectorAll(".co-reader-source .co-preview-row")].map(r=>r.dataset.line),["6","7","8"]);
   assert.equal(q(".co-reader-source .co-target").dataset.line,"7");
 };
 await expand(q('[data-co-id="co-site"]',view.dom));check();
 p.reader.close();
 p.read(view,tree().byId.get("co-root").entry);await tick();
 const reader=p.reader;
 await expand(q(".co-reader-list"));check();
 assert.equal(p.reader,reader);
 q('.co-reader [title="后退"]').click();await tick();
 assert.equal(p.reader.root.id,"co-root");
 assert.equal(tree().text,doc);assert.equal(other.state.doc.toString(),target);
});
test("annotated definitions keep separate rows and compact nested calls consume one level",async t=>{
 const {view,preview,apply}=setup(t);
 await preview();await apply();
 const style=document.createElement("style");
 style.textContent=require("node:fs").readFileSync("styles.css","utf8");
 document.head.append(style);t.after(()=>style.remove());
 const site=q('[data-co-id="co-site"]',view.dom);
 q(".co-inline-toggle",site).click();await tick();
 q(".co-inline-tree .co-inline-toggle",site).click();await tick();
 const rows=site.querySelectorAll(".co-inline-row");
 assert.equal(rows.length,3);

 for(const [i,row] of rows.entries()){
   assert.equal(getComputedStyle(row).display,"grid");
   if(i!==1)assert.equal(getComputedStyle(row).gridTemplateColumns,"minmax(0,1fr) 34% 9.5em");
   assert.equal(row.parentElement.style.getPropertyValue("--co-inline-level"),String(i+2));
   assert(q(".co-inline-heading .co-inline-name",row));
   assert(q(".co-inline-note",row));
   assert(q(".co-inline-actions .co-inline-link",row));
 }
 assert.equal(q(".co-node-icon",rows[0]).dataset.icon,"square-function");
 assert.equal(q(".co-node-icon",rows[2]).dataset.icon,"layers");
 assert.equal(q(".co-inline-note",rows[2]).textContent,"一个步骤");
 assert(q('.co-inline-actions [aria-label="进入定义"]',rows[0]));
 assert(q('.co-inline-actions [aria-label="编辑原分析"]',rows[2]));
 assert(q(".co-inline-tools .co-excerpt-check",rows[2]));
 assert(q('.co-inline-actions > [aria-label="显示详情"]',rows[0]));
 q('.co-inline-summary [aria-label="返回现场"]',rows[1]).click();
 assert.equal(site.querySelectorAll(".co-inline-row").length,2);
 assert.equal(q(".co-inline-toggle",site).getAttribute("aria-expanded"),"true");
});
test("inline expansion follows multiple hops in place, source and detail are read only, reader has its own tree",async t=>{
 const {view,preview,apply,tree,p}=setup(t);
 await preview();await apply();
 const text=tree().text;
 const site=q('[data-co-id="co-site"]');
 q(".co-inline-toggle",site).click();await tick();
 assert.match(q(".co-inline-name",site).textContent,/MachineState::save/);
 const detail=q(".co-inline-detail",site),more=q('.co-inline-actions [aria-label="显示详情"]',site);
 assert(detail.hidden);more.click();
 assert(!detail.hidden);assert.match(detail.textContent,/详情/);
 more.click();assert(detail.hidden);
 q(".co-inline-name",site).click();await tick();
 assert(q(".co-inline-source .co-preview-row",site));
 q(".co-inline-tree .co-inline-toggle",site).click();await tick();
 assert.equal(q('[data-definition-id="co-work"] .co-inline-name',site).textContent,"写文件");
 q(".co-inline-fold",site).click();assert(q(".co-inline-children",site).hidden);
 q(".co-inline-toggle",site).click();assert(!site.querySelector(".co-inline-item"));
 const ref=tree().nodes.find(n=>n.entry.note.includes("co-default")).entry;
 q('[data-co-id="'+ref.id+'"] .co-inline-toggle').click();await tick();
 assert(q('[data-definition-id="co-default"]'));
 p.read(view,tree().byId.get("co-root").entry);await tick();
 q('.co-reader [data-node="co-site"] .co-inline-toggle').click();await tick();
 assert(q('.co-reader [data-definition-id="co-save"]'));
 assert.equal(document.querySelector(".co-reader .co-inline-header"),null);
 assert.match(q(".co-reader .co-inline-link").title,/vm\.rs L2 → L6–8/);
 q('.co-reader .co-inline-tools [aria-label="返回现场"]').click();
 assert.equal(document.querySelector(".co-reader .co-inline-item"),null);
 assert(q('[data-definition-id="co-default"]',view.dom));
 assert.equal(p.reader.root.id,"co-root");assert.equal(p.reader.trail.length,0);
 assert.equal(tree().text,text);
});
const targets={
 "State.md":node(0,"class","MachineState",4,"class"),
 "Device.md":node(0,"device","dragonball::vm::Device","10-L18","class"),
 "Third.md":"引用 [[Stack#^co-work|写文件]] 和 [[Stack#^co-save]]"
};
test("multiple existing Class notes receive their method subtrees, rewrite third-party and nested links, recover together",async t=>{
 const {docs,cmd,preview,apply,writes,view}=setup(t,stack,targets);
 const original=new Map(docs);
 await preview();assert.deepEqual(docs,original);
 await apply();
 assert.deepEqual(new Set(writes),new Set(docs.keys()),document.querySelector(".co-method-organize")?.textContent);
 assert.equal(writes.at(-1),"Stack.md");
 assert.match(docs.get("Stack.md"),/State#\^co-save/);
 assert.match(docs.get("State.md"),/Device#\^co-flush/);
 assert.match(docs.get("Third.md"),/Device#\^co-work/);
 assert.equal(new api.OutlineTree(docs.get("State.md")).byId.get("co-save").parent.entry.id,"co-class");
 q('[data-co-id="co-site"] .co-inline-toggle',view.dom).click();await tick();
 q('[data-co-id="co-site"] .co-inline-tree .co-inline-toggle',view.dom).click();await tick();
 assert(q('[data-definition-id="co-work"]',view.dom));
 await cmd("recover-transfer");assert.deepEqual(docs,original,String(warnings.at(-1)));
});
test("a stale destination invalidates the entire batch before the first write",async t=>{
 const {docs,preview,apply,writes}=setup(t,stack,targets);
 await preview();docs.set("State.md",targets["State.md"]+" changed");
 await apply();assert.deepEqual(writes,[]);assert.match(q(".co-method-organize [role=alert]").textContent,/变化/);
});
test("inline recursion, duplicate IDs, missing targets and non-functions fail closed",async t=>{
 const call=(id,link)=>node(1,id,"next()",2,"call","[["+link+"|函数定义]]");
 const doc=[node(0,"root","start()","1-L3"),call("self","#^co-root"),call("broken","#^co-missing"),
  call("invalid","#^co-broken"),call("duplicate","Bad#^co-dup")].join("\n");
 const {tree}=setup(t,doc,{"Bad.md":node(0,"dup","other()",3)+"\n"+node(0,"dup","other()",4)});
 for(const id of ["self","broken","invalid","duplicate"])q('[data-co-id="co-'+id+'"] .co-inline-toggle').click();
 await tick();
 const root=q('[data-co-id="co-self"]');
 q('[data-definition-id="co-self"] .co-inline-toggle',root).click();await tick();
 assert.match(root.textContent,/递归引用/);
 for(const id of ["broken","invalid","duplicate"])assert.match(q('[data-co-id="co-'+id+'"] .co-inline-tree').textContent,/失效|重复/);
 assert.equal(tree().text,doc);
});
test("explicit duplicate merge retains the old analysis ID, note, children and prose links under the existing definition",async t=>{
 const target=node(0,"class","MachineState","4-L9","class")+"\n"+node(1,"canonical","MachineState::save()","6-L8");
 const doc=[node(0,"root","start()","1-L3"),node(1,"site","save()",2,"call","[[#^co-save|函数定义]]"),
  node(2,"save","save()","6-L8","function","","另一份分析"),node(3,"work","审阅",7,"block"),"","[[#^co-save|此前的分析]] 与普通双链 [[#^co-save|函数定义]]"].join("\n");
 const {cmd,apply,docs}=setup(t,doc,{"State.md":target});
 await cmd();
 assert.equal(q(".co-method-groups input").checked,false);assert(q(".co-method-preview").disabled);
 const mode=q(".co-method-merge");mode.value="co-canonical";mode.onchange();
 q(".co-method-preview").click();
 assert(!q(".co-method-organize .mod-cta").disabled,q(".co-method-organize").textContent);
 await apply();
 const dest=new api.OutlineTree(docs.get("State.md"));
 const moved=dest.byId.get("co-save");
 assert.equal(moved?.parent.entry.id,"co-canonical",document.querySelector(".co-method-organize")?.textContent);
 assert.equal(moved.entry.kind,"block");assert.equal(moved.entry.note,"另一份分析");
 assert.equal(dest.byId.get("co-work").parent,moved);
 assert.match(docs.get("Stack.md"),/State#\^co-canonical\|函数定义/);
 assert.match(docs.get("Stack.md"),/State#\^co-save\|此前的分析/);
 assert.match(docs.get("Stack.md"),/普通双链 \[\[State#\^co-save\|函数定义\]\]/);
 await cmd("recover-transfer");assert.equal(docs.get("Stack.md"),doc);assert.equal(docs.get("State.md"),target);
});

test("matching local Class wins over another revision, user-selected items only, stale preview cannot write",async t=>{
 const dest=node(0,"class","MachineState",4,"class");
 const doc=stack+"\n\n"+dest;
 const {cmd,view,tree,apply}=setup(t,doc,{"Other.md":dest.replace("a".repeat(40),"b".repeat(40))});
 await cmd();
 assert.equal(q(".co-method-target").value,"0");
 for(const box of [...document.querySelectorAll(".co-method-groups input")].slice(1))box.click();
 q(".co-method-preview").click();await apply();
 assert.equal(tree().byId.get("co-save").parent.entry.id,"co-class");
 assert.equal(tree().byId.get("co-flush").parent.entry.id,"co-save");
 assert.equal(tree().byId.get("co-class").entry.ref.end,8);
 assert(undo(view));assert.equal(tree().text,doc);
 await cmd();q(".co-method-preview").click();
 view.dispatch({changes:{from:0,insert:"正在编辑\n"}});await apply();
 assert.equal(tree().text,"正在编辑\n"+doc);
});

test("ID collisions in destination prevent all writes",async t=>{
 const bad=targets["State.md"]+"\n"+node(1,"save","unrelated",4,"block");
 const {cmd,writes,tree}=setup(t,stack,{"State.md":bad});
 await cmd();q(".co-method-preview").click();
 assert(q(".co-method-organize .mod-cta").disabled);
 assert.match(q(".co-method-organize [role=alert]").textContent,/同 ID/);
 assert.deepEqual(writes,[]);assert.equal(tree().text,stack);
});

test("a unique matching sibling call is reused, a different revision never receives an inferred link",async t=>{
 const doc=[node(0,"root","start()","1-L3"),node(1,"site","save()",2,"call"),
   node(1,"save","save()","6-L8"),node(1,"other","flush()",7,"call").replace("a".repeat(40),"b".repeat(40)),
   node(2,"flush","flush()","12-L14")].join("\n");
 const {tree,preview,apply}=setup(t,doc);
 await preview();await apply();
 assert.equal(tree().nodes.filter(n=>n.entry.kind==="call").length,2);
 assert.equal(tree().byId.get("co-site").entry.target,"#^co-save");
 const other=tree().byId.get("co-other");
 assert(!other.entry.target);
 assert.equal(other.firstChild.entry.note,"[[#^co-flush|函数定义]]");
});

test("inline-only source annotations keep a read-only definition tree without extra source rows",async t=>{
 const {view,preview,apply,tree}=setup(t);
 await preview();await apply();
 const text=tree().text;
 const root=()=>q('[data-co-id="co-root"]',view.dom);
 q(".co-title",root()).click();await tick();
 q(".co-layout",root()).click();await tick();
 assert(!view.dom.querySelector('[data-co-id="co-site"]'));
 const count=root().querySelectorAll(".co-preview-row").length;
 q('.co-embedded[data-node="co-site"] .co-inline-toggle',root()).click();await tick();
 q(".co-inline-name",root()).click();await tick();
 assert.match(q(".co-inline-source pre",root()).textContent,/Device::flush.*设备/);
 assert.equal(root().querySelectorAll(".co-preview-row").length,count);
 assert.equal(tree().text,text);
});

test("one batch can mix new local classes with existing external ones and restores them together",async t=>{
 const {docs,cmd,preview,apply}=setup(t,stack,{"Device.md":targets["Device.md"]});
 const original=new Map(docs);
 await preview();await apply();
 const local=new api.OutlineTree(docs.get("Stack.md"));
 assert.equal(local.byId.get("co-save").parent.entry.title,"dragonball::vm::MachineState");
 assert.equal(local.byId.get("co-save").firstChild.entry.target,"Device#^co-flush");
 assert.equal(new api.OutlineTree(docs.get("Device.md")).byId.get("co-flush").parent.entry.id,"co-device");
 await cmd("recover-transfer");assert.deepEqual(docs,original,String(warnings.at(-1)));
});

test("same-line methods organize by verified identity and skip an unmarked namesake",async t=>{
 const source=["fn caller() {}","struct Vm;","impl Vm { fn start() {} fn stop() {} }"];
 const marker=name=>"<!-- co-rust-method "+encodeURIComponent("dragonball::vm::Vm::"+name+"()")+" -->";
 const text=[node(0,"caller","caller()",1),node(1,"start","其他显示名",3,"function",marker("start")),
   node(1,"stop","start()",3,"function",marker("stop"))].join("\n");
 const {tree,preview,apply,view,cmd}=setup(t,text);
 host.requestUrl=async()=>({status:200,text:source.join("\n")});
 await preview();await apply();
 const after=tree(),a=after.byId.get("co-start"),b=after.byId.get("co-stop");
 assert.equal(a.parent,b.parent);assert.equal(a.parent.entry.kind,"class");
 assert.equal(a.entry.rustMethod,"dragonball::vm::Vm::start()");
 assert.equal(b.entry.rustMethod,"dragonball::vm::Vm::stop()");
 assert(undo(view));
 view.dispatch({changes:{from:0,to:text.length,insert:text.replace(marker("start"),"").replace(marker("stop"),"")}});
 await cmd();
 assert.match(q(".co-method-organize").textContent,/未匹配唯一/);
});
