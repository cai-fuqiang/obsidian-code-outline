const test=require("node:test"),assert=require("node:assert/strict");
const {api,host,confirmDraft,warnings,undo,redo}=require("./host.cjs");
const {ref,wait,setup,byText}=require("./reference-fixture.cjs");
const files=require("./fixtures/rust-hierarchy.cjs");
function q(s,root=document){
  const el=root.querySelector(s);assert(el,s+" · "+root.textContent?.slice(-250)+" · "+warnings.at(-1));return el;
}
function fixture(t){
  const {p,open,docs}=setup(t);docs.clear();
  const requests=[];
  host.requestUrl=async({url})=>{
    requests.push(url);
    const key=Object.keys(files).find(k=>url.endsWith("/"+k));
    if(!key)throw Error(url);
    return {status:200,text:files[key]};
  };
  p.app.vault.process=async(f,fn)=>docs.set(f.path,fn(docs.get(f.path)));
  const archive=async(path,range,kind="trait",before)=>{
    let saved;
    const r=api.parseRef(ref(range,"a","src/"+path+".rs"));
    p.archiveOnly(undefined,{kind,ref:r},node=>saved=node);
    await wait();
    const root=q(".co-node-editor");
    if(before)await before(root);
    q(".co-form-actions .mod-cta",root).click();await wait();
    if(document.querySelector(".co-workbench"))await confirmDraft();
    assert(saved,root.textContent.slice(-350)+" · "+warnings.at(-1));
    assert.equal(saved.entry.kind,kind);
    return saved;
  };
  return {archive,p,open,docs,requests};
}
async function select(root,title,part){
  const entry=[...root.querySelectorAll(".co-rust-search")].find(el=>el.querySelector("summary").textContent===title);
  assert(entry,title+" · "+root.textContent);
  entry.open=true;await wait();
  const choice=[...entry.querySelectorAll("button")].find(el=>el.textContent.includes(part));
  assert(choice,part+" · "+entry.textContent);
  choice.click();await wait();
}
test("archive through real editors, split review, two direct bounds, impl ownership, unlink and undo",async t=>{
  const {archive,p,open,docs,requests}=fixture(t);
  await archive("persist",1);
  await archive("inspect",1);
  const apiNode=await archive("api","3-L6","trait",root=>{
    assert.equal(root.querySelectorAll(".co-rust-match input:checked").length,2,root.textContent.slice(-500));
  });
  assert.deepEqual(api.relations(apiNode.entry.detail).map(r=>r.kind),["Rust父Trait","Rust父Trait"]);
  assert.deepEqual(api.parseEntries(docs.get(apiNode.path)).map(e=>e.kind),["trait","block","function"]);
  const owner=await archive("virt",1,"class");
  const impl=await archive("virt/api","3-L5","impl",root=>select(root,"选择所属 Class","VirtSandbox"));
  assert.deepEqual(api.relations(impl.entry.detail).map(r=>r.kind).sort(),["RustTrait声明","Rust实现所属类型"].sort());
  const v=open(impl.path);
  const view=p.app.workspace.getLeavesOfType()[0].view;
  view.save=async()=>docs.set(impl.path,v.state.doc.toString());
  const before=v.state.doc.toString();
  const show=async()=>{
    p.order(v,p.tree(v).nodes[0].entry,{type:"rustMembers"});await wait();
    return q(".co-rust-members");
  };
  const panel=await show();
  assert.match(panel.textContent,/所属 Class/);
  const buttons=panel.querySelectorAll(".co-rust-unlink");
  assert.equal(buttons.length,2);buttons[1].click();
  q(".co-rust-save",panel).click();await wait();
  assert(!panel.isConnected,panel.textContent);
  assert.deepEqual(api.relations(p.tree(v).nodes[0].entry.detail).map(r=>r.kind),["Rust实现所属类型"]);
  assert(undo(v));assert.equal(v.state.doc.toString(),before);assert(redo(v));
  const reopened=await show();assert.match(reopened.textContent,/已排除/);
  const graph=await api.hierarchy(p.app,p.index);
  assert.equal([...graph.owners.values()][0][0].path,owner.path);
  assert.equal(graph.impls.size,0);
  assert(!requests.some(url=>url.includes("/git/trees/")));
});
test("two independent empty Trait records survive index rebuild, edits and binding without any source read",async t=>{
  const {p,open,requests,archive,docs}=fixture(t);
  const def=await archive("persist",1);
  const before=docs.get(def.path);
  const v=open("Start.md","- [Virt]("+ref(1,"a","src/virt.rs")+") <!-- co-type class --> ^co-root");
  const original=v.state.doc.toString();
  requests.length=0;
  for(let i=0;i<2;i++){
    p.order(v,p.tree(v).nodes[0].entry,{type:"newTrait"});await wait();
    q(".co-trait-save").click();await wait();
  }
  p.index.clear();
  const records=(await p.index.refresh()).traits;
  assert.equal(records.length,2);
  assert.notEqual(records[0].id,records[1].id);
  assert.equal(p.tree(v).nodes.length,1);
  assert.equal(document.querySelectorAll(".co-trait-record").length,2);
  q(".co-trait-record button").click();await wait();
  const root=q(".co-trait-modal");
  q('[aria-label="Trait 名称"]',root).value="我的想法";
  q("textarea",root).value="详情\n第二行";
  q("select",root).value="doing";
  await select(root,"关联定义","Persist");
  q(".co-trait-save",root).click();await wait();
  const bound=api.traitRecords("Start.md",v.state.doc.toString())[0];
  assert.equal(bound.id,records[0].id);assert.equal(bound.status,"doing");assert.equal(bound.title,"我的想法");
  assert.equal(bound.detail,"详情\n第二行");
  assert.equal(bound.links[0].url,def.entry.ref.url);
  assert.equal(docs.get(def.path),before);
  assert(v.state.doc.toString().startsWith(original));
  assert.deepEqual(requests,[]);
});
test("late parent discovery reads the index only, exclusion and re-recognition survive save",async t=>{
  const {archive,p,open,requests}=fixture(t);
  const child=await archive("api","3-L6");
  const v=open(child.path);
  assert.equal(child.entry.detail,"");
  await archive("persist",1);
  const before=v.state.doc.toString(),count=requests.length;
  const graph=await api.hierarchy(p.app,p.index);
  const n=graph.catalog.current(child);
  assert.deepEqual(graph.matches(n.entry.ref,n.entry.rustInfo,n).map(m=>m.state),["已识别，待保存","待关联"]);
  assert.equal(requests.length,count);assert.equal(v.state.doc.toString(),before);
  const edit=async()=>{p.edit(v,p.tree(v).nodes[0].entry);await wait();return q(".co-node-editor");};
  const form=await edit();q(".co-rust-match input",form).click();q(".co-form-actions .mod-cta",form).click();await wait();
  assert.equal(p.tree(v).nodes[0].entry.rustInfo.excluded.length,1,warnings.at(-1));
  const next=await edit();assert.equal(q(".co-rust-match input",next).checked,false);
  byText(next,"重新识别父 Trait").click();
  q(".co-form-actions .mod-cta",next).click();await wait();
  assert.equal(api.relations(p.tree(v).nodes[0].entry.detail).length,1,warnings.at(-1));
});

test("new Trait from a selector is independent and pending until the actual source is confirmed",async t=>{
  const {archive,p,docs,open}=fixture(t);
  const impl=await archive("virt/api","3-L5","impl",root=>{
    const add=q(".co-rust-picker details:last-child",root);
    byText(add,"保存空节点").click();
  });
  const text=docs.get(impl.path);
  const [empty]=api.traitRecords(impl.path,text);
  assert.equal(empty.links[0].link,"#^"+impl.entry.id);
  assert.equal(api.relations(impl.entry.detail).length,0);
  const def=await archive("api","3-L6");
  const v=open(impl.path);
  const view=p.app.workspace.getLeavesOfType()[0].view;
  view.save=async()=>docs.set(impl.path,v.state.doc.toString());
  q(".co-trait-record button").click();await wait();
  await select(q(".co-trait-modal"),"关联定义","Sandbox");
  q(".co-trait-save").click();await wait();
  const rec=q(".co-rust-members");
  assert.match(rec.textContent,/待核对 · 将写入/);
  byText(rec,"核对并关联").click();await wait();
  const check=q(".co-rust-save");check.click();await wait();
  const current=p.tree(v).byId.get(impl.entry.id).entry;
  assert.equal(api.relations(current.detail)[0].link,p.index.target(def,impl.path));
  assert.equal(api.traitRecords(impl.path,v.state.doc.toString())[0].id,empty.id);
  assert.equal(p.tree(v).nodes.length,2);
});
test("manual parents support a diamond, reject cycles, stale targets, duplicate IDs and ambiguous imports",async t=>{
  const {p,docs}=fixture(t);
  const make=(name,path=name)=>{
    const refObj=api.parseRef(ref(1,"a","src/"+path+".rs"));
    return api.archiveEdit(api.inspectArchive("",refObj,["trait "+name+" {}"]),
      {kind:"trait",ref:refObj,title:name,note:"",detail:"",parentId:"",lineNotes:new Map()},{}).text;
  };
  for(const name of ["A","B","C","D"])docs.set(name+".md",make(name));
  const graph=()=>api.hierarchy(p.app,p.index,true);
  const link=async(name,parents)=>{
    const g=await graph(),find=x=>g.nodes.find(n=>n.entry.title===x);
    const node=find(name),e=node.entry;
    const review={info:e.rustInfo,choices:parents.map(p=>({node:find(p),kind:"Rust父Trait"})),remove:[]};
    const detail=api.applyReview(g,p.index,node,review,e.detail);
    const tree=new api.OutlineTree(docs.get(node.path));
    docs.set(node.path,api.applyText(tree.text,tree.edit(tree.nodes[0],{...e,detail,parentId:""})));
  };
  await link("A",["B","C"]);await link("B",["D"]);await link("C",["D"]);
  await assert.rejects(link("D",["A"]),/循环/);await assert.rejects(link("A",["A"]),/自身/);
  const g=await graph(),n=name=>g.nodes.find(n=>n.entry.title===name);
  assert.equal(g.parents.get(n("A")).length,2);
  assert.equal(g.parents.get(n("B"))[0],g.parents.get(n("C"))[0]);
  const prior=n("D"),source=n("B"),before=docs.get("B.md");
  docs.set("D.md",docs.get("D.md").replace("[D]","[改名]"));
  const fresh=await graph();
  assert.throws(()=>api.applyReview(fresh,p.index,source,{info:source.entry.rustInfo,choices:[{node:prior,kind:"Rust父Trait"}],remove:[]},source.entry.detail),/目标已变化/);
  docs.set("D.md",docs.get("D.md")+"\n另一个块 ^"+prior.entry.id);
  assert.equal((await graph()).parents.size,1);
  assert.equal(docs.get("B.md"),before);
});
test("changing the parent during member review blocks the final archive write",async t=>{
  const {archive,p,docs}=fixture(t);
  const target=await archive("persist",1);
  p.archiveOnly(undefined,{kind:"trait",ref:api.parseRef(ref("3-L6","a","src/api.rs"))});
  await wait();q(".co-node-editor .co-form-actions .mod-cta").click();await wait();
  const workbench=q(".co-workbench");
  byText(workbench,"预览差异").click();await wait();
  docs.set(target.path,docs.get(target.path).replace("[pub trait Persist]","[已经改变的名称]"));
  byText(workbench,"确认写入").click();await wait();
  assert(workbench.isConnected);
  assert.match(workbench.textContent+warnings.at(-1),/目标已变化|关联.*变化/);
  assert.equal(docs.size,1);
});

test("binding an empty record to an earlier Trait proposes newly archived parents, writes only checked items",async t=>{
  const {archive,p,open,docs}=fixture(t);
  const child=await archive("api","3-L6");
  const keep=await archive("persist",1);
  await archive("inspect",1);
  const original=docs.get(keep.path);
  const v=open("Ideas.md","- [Main]("+ref(1,"a","src/virt.rs")+") <!-- co-type class --> ^co-ref");
  p.order(v,p.tree(v).nodes[0].entry,{type:"newTrait"});await wait();
  const root=q(".co-trait-modal");
  await select(root,"关联定义","Sandbox");
  assert.equal(root.querySelectorAll(".co-rust-match input:checked").length,2);
  root.querySelectorAll(".co-rust-match input")[1].click();
  q(".co-trait-save").click();await wait();
  assert(!root.isConnected,root.textContent);
  const [result]=api.parseEntries(docs.get(child.path));
  assert.equal(result.id,child.entry.id);
  assert.deepEqual(api.relations(result.detail).map(r=>r.link),[p.index.target(keep,child.path)]);
  assert.deepEqual(result.rustInfo.excluded,["crate::inspect::Inspect"]);
  assert.equal(docs.get(keep.path),original);
});
test("same-name Traits in other modules or crates, or two archived copies, never become short-name guesses",async t=>{
  const {archive,p,docs}=fixture(t);
  const child=await archive("api","3-L6");
  const parent=await archive("persist",1);
  const copy=docs.get(parent.path);
  const matches=async()=>{
    const g=await api.hierarchy(p.app,p.index,true);
    return g.matches(child.entry.ref,child.entry.rustInfo,g.catalog.current(child))[0];
  };
  docs.set("copy.md",copy);
  assert.equal((await matches()).state,"待核对");
  docs.delete(parent.path);
  docs.set("copy.md",copy.replaceAll("/src/persist.rs","/other/src/persist.rs").replaceAll("%2Fsrc%2Fpersist.rs","%2Fother%2Fsrc%2Fpersist.rs"));
  assert.equal((await matches()).state,"待关联");
  docs.set("copy.md",copy.replaceAll("a".repeat(40),"b".repeat(40)));
  assert.equal((await matches()).state,"待关联");
});


test("an explicit single-part Class conversion keeps its physical subtree and incoming reference",async t=>{
  const {p,open,docs}=fixture(t);
  const link=ref("3-L6","a","src/api.rs"),method=ref(5,"a","src/api.rs");
  const original=["- [自定义名称]("+link+") 简注 <!-- co-type class --> ^co-legacy",
    "  <!-- co-detail -->","  原说明","  <!-- /co-detail -->","  - [L5]("+method+") 💬 行注",
    "  - [stop()]("+method+") <!-- co-type function --> ^co-stop"].join("\n");
  docs.set("Incoming.md","[[Legacy#^co-legacy]]");
  const v=open("Legacy.md",original);
  p.edit(v,p.tree(v).nodes[0].entry);await wait();
  const type=q(".co-node-editor .co-type");
  type.value="trait";type.dispatchEvent(new (require("./host.cjs").window.Event)("change"));await wait();
  q(".co-node-editor .co-form-actions .mod-cta").click();await wait();
  const tree=p.tree(v),entry=tree.byId.get("co-legacy").entry;
  assert.equal(entry.kind,"trait",warnings.at(-1));assert.equal(entry.title,"自定义名称");
  assert.equal(entry.note,"简注");assert.equal(entry.detail,"原说明");assert.equal(entry.lineNotes.get(5),"行注");
  assert.equal(tree.byId.get("co-stop").parent.entry.id,"co-legacy");
  assert.equal(docs.get("Incoming.md"),"[[Legacy#^co-legacy]]");
  assert(undo(v));assert.equal(v.state.doc.toString(),original);
});
