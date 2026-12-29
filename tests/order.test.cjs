const test=require("node:test"),assert=require("node:assert/strict");
const {api,host,window,mount,tick,undo,redo}=require("./host.cjs");
const base="https://github.com/torvalds/linux/blob/"+"a".repeat(40)+"/fs/namei.c#L";
const item=(id,line,depth=1,kind="",url=base)=>"  ".repeat(depth)+"- ["+id+"]("+url+line+") "+(kind?"<!-- co-type "+kind+" --> ":"")+"^co-"+id;
const group="<!-- code-outline format=1 -->\n## VFS";
const root=item("root","1-L100",0,"function");
const branch=[item("branch","30-L40",1,"flow"),"    <!-- co-detail -->","    [[Dentry]]","    <!-- /co-detail -->","    - [L31]("+base+"31) 💬 keep",item("child",32,2)].join("\n");
const doc=[group,root,item("first",10),branch,item("last",90),item("outside","1-L100",0),"","普通笔记","",group,item("other",4,0)].join("\n");
const get=(tree,id)=>tree.byId.get("co-"+id);
const ids=tree=>tree.nodes.map(n=>n.entry.title).join(" ");
function apply(tree,edits){
  let text=tree.text;
  for(const {from,to,insert} of [...edits].reverse())text=text.slice(0,from)+insert+text.slice(to);
  return new api.OutlineTree(text);
}
const value=(n,placement)=>({ref:api.parseRef(base+n),title:"new",note:"",detail:"",parentId:"co-root",lineNotes:new Map(),placement});
test("auto insert uses call-site lines, keeps ties stable, and manual placement can override",()=>{
  const tree=new api.OutlineTree(doc);
  const add=v=>ids(apply(tree,tree.add(v,"co-new",{from:0,to:0,text:""},get(tree,"root"))));
  assert.equal(add({...value(25),kind:"call",target:"#^co-last"}),"root first new branch child last outside other");
  assert.equal(add(value(30)),"root first branch child new last outside other");
  assert.equal(add(value(1,{at:"after",ref:"co-branch"})),"root first branch child new last outside other");
  assert.equal(add({...value(1),kind:"function"}),"root first branch child last new outside other");
  assert.equal(add(value(5,{at:"last"})),"root first branch child last new outside other");
});
test("manual moves preserve complete raw subtrees, heading, and neighboring blocks",()=>{
  const tree=new api.OutlineTree(doc);
  const move=(id,type,target,cross=false)=>apply(tree,tree.move(get(tree,id),{type,target:target&&"co-"+target,cross}).changes);
  const earlier=move("branch","first");
  assert.equal(ids(earlier),"root branch child first last outside other");
  assert(earlier.text.includes(branch));assert.equal(get(earlier,"child").parent.entry.id,"co-branch");
  assert.equal(ids(move("first","after","branch")),"root branch child first last outside other");
  assert.equal(ids(move("branch","last")),"root first last branch child outside other");
  const top=move("outside","first");
  assert.equal(ids(top),"outside root first branch child last other");assert(top.text.startsWith(group+"\n"+item("outside","1-L100",0)));
  assert.throws(()=>move("branch","inside","child",true));
  assert.throws(()=>move("branch","before","other",true));
  assert.throws(()=>move("last","before","child"));
  assert.equal(get(move("last","before","child",true),"last").parent.entry.id,"co-branch");
  assert.equal(get(move("branch","indent"),"branch").parent.entry.id,"co-first");
  const out=move("branch","outdent");
  assert(!get(out,"branch").parent);assert.equal(ids(out),"root first last branch child outside other");
});
test("sort reorders only comparable slots, preserves nested notes and is stable",()=>{
  const tree=new api.OutlineTree([root,item("high",80),item("other",1,1,"",base.replace("namei","other")),
    item("equal",30),item("definition",2,1,"function"),branch,item("old",1,1,"",base.replace("a".repeat(40),"b".repeat(40))),item("low",3)].join("\n"));
  const sorted=apply(tree,tree.sortChildren(get(tree,"root")));
  assert.equal(ids(sorted),"root low other equal definition branch child old high");
  assert(sorted.text.includes(branch));
  assert.equal(apply(sorted,sorted.sortChildren(get(sorted,"root"))).text,sorted.text);
});

const q=(selector,el=document)=>{const node=el.querySelector(selector);assert(node,selector);return node};
const grip=(id,el=document)=>q('[data-order-id="co-'+id+'"]',el);
function setup(t) {
  const original=Object.getOwnPropertyDescriptor(window,"localStorage"),storage=new Map();
  Object.defineProperty(window,"localStorage",{configurable:true,value:{
    getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)
  }});
  const menu=new Map();
  host.Menu=class {
    addItem(cb) {
      cb({setTitle:title=>({onClick:run=>menu.set(title,run)})});
    }
    addSeparator(){}
    showAtMouseEvent(){}
  };
  host.requestUrl=async()=>({status:200,text:"fn();\n".repeat(110)});
  let plugin,v;
  const close=()=>{plugin?.onunload();v?.destroy()};
  const open=(text=doc,path="Sample.md")=>{
    close();plugin=new api.Plugin();plugin.onload();v=mount(text,plugin.extension,path);
    plugin.active={editor:{cm:v},getMode:()=>"source"};
    return v;
  };
  t.after(()=>{close();Object.defineProperty(window,"localStorage",original)});
  return {view:open(),open,menu,tree:()=>new api.OutlineTree(v.state.doc.toString()),storage};
}
function key(el,key,shiftKey=false) {
  const event=new window.KeyboardEvent("keydown",{key,altKey:key.startsWith("Arrow"),shiftKey,bubbles:true,cancelable:true});
  el.dispatchEvent(event);
  assert(event.defaultPrevented,key);
}
test("call menu groups copy formats and opens the linked definition without changing the note",async t=>{
  const {open,menu}=setup(t);
  const {source}=require("./reference-fixture.cjs");
  const view=open(source,"Code/Caller.md");
  grip("call").click();
  assert(menu.has("谁引用了它"));assert(menu.has("标为待分析"));
  assert(!menu.has("普通双链"));assert(!menu.has("可展开卡片"));
  menu.get("复制…")();
  assert(menu.has("普通双链"));assert(menu.has("可展开卡片"));
  menu.get("进入或关联定义")();await tick();
  const form=q(".co-definition-modal");
  assert.equal(q(".co-deep-definition",form).textContent,"进入当前定义");
  assert.equal(q(".co-unlink",form).textContent,"解除关联");
  q(".co-later",form).click();
  assert.equal(view.state.doc.toString(),source);
});
test("keyboard moves are atomic, subtree and numbering survive folding, undo and redo",async t=>{
  const {view,tree,open}=setup(t);
  q('[title="显示编号"]').click();
  const ordinal=id=>q(".co-ordinal",grip(id).parentElement).title;
  assert.equal(ordinal("child"),"1.2.1");assert.equal(ordinal("other"),"1");
  q(".co-arrow",grip("branch").parentElement).click();
  assert.equal(ordinal("last"),"1.3");
  key(grip("branch"),"ArrowUp");await tick();
  assert.equal(ids(tree()),"root branch child first last outside other");
  assert(tree().text.includes(branch));assert.equal(ordinal("branch"),"1.1");
  assert.equal(document.activeElement,grip("branch"));
  assert(undo(view));assert.equal(tree().text,doc);assert(redo(view));
  key(grip("branch"),"ArrowDown",true);
  assert.equal(ids(tree()),"root first last branch child outside other");
  key(grip("branch"),"Tab");
  assert.equal(get(tree(),"branch").parent.entry.title,"last");
  key(grip("branch"),"Tab",true);
  assert.equal(get(tree(),"branch").parent.entry.title,"root");
  assert(tree().text.includes(branch));
  open(tree().text);assert.equal(ordinal("branch"),"1.3");
  open(doc,"other.md");assert(!document.querySelector(".co-ordinal"));
});
function drag(id,target,clientY,shiftKey=false,host=document) {
  const dataTransfer={setData(){}};
  const emit=(el,type)=>{
    const e=new window.MouseEvent(type,{clientY,shiftKey,bubbles:true,cancelable:true});
    Object.defineProperty(e,"dataTransfer",{value:dataTransfer});el.dispatchEvent(e);
  };
  const line=grip(target,host).closest(".co-row,.co-reader-item");
  line.getBoundingClientRect=()=>({top:0,height:100});
  emit(grip(id,host),"dragstart");emit(line,"dragover");
  const hint=line.dataset.coDrop;
  emit(line,"drop");
  assert.equal(line.dataset.coDrop,undefined);
  return hint;
}
test("drag shows insertion edge, Shift allows reparent, rejects cycles and cross-outline drops",t=>{
  const {tree,view}=setup(t);
  assert.equal(drag("branch","child",50,true),undefined);
  assert.equal(drag("last","child",90),undefined);
  assert.equal(drag("last","other",50,true),undefined);
  assert.equal(tree().text,doc);
  assert.equal(drag("last","branch",10),"before");
  assert.equal(ids(tree()),"root first last branch child outside other");
  assert.equal(drag("last","branch",90),"after");
  assert.equal(tree().text,doc);
  assert.equal(drag("last","branch",50,true),"inside");
  assert.equal(get(tree(),"last").parent.entry.title,"branch");
  assert(undo(view));assert.equal(tree().text,doc);
});
test("manual order persists locally, choosing a sibling and sorting affect only that parent",async t=>{
  const {open,menu,tree,storage}=setup(t);
  grip("last").click();menu.get("移到指定节点之前…")();await tick();
  assert.equal(q(".co-insert-at").value,"before");
  const ref=q(".co-insert-ref");
  assert.deepEqual([...ref.options].map(opt=>opt.value),["co-first","co-branch"]);
  ref.value="co-first";
  q(".co-modal button[type=submit]").click();
  assert.equal(ids(tree()),"root last first branch child outside other");
  const manual=()=>JSON.parse([...storage].find(([k])=>k.includes(":order:"))[1]).manual;
  assert.deepEqual(manual(),["co-root"]);
  open(tree().text);
  grip("root").click();assert(menu.has("新子节点改为按源码行号插入"));
  menu.get("按源码行号整理子节点")();
  assert.equal(tree().text,doc);
  assert.deepEqual(manual(),[]);
});
test("reader uses the same ordering, keeps root fixed and updates Markdown",async t=>{
  const {tree,view}=setup(t);
  q(".co-read").click();await tick();
  const reader=q(".co-reader");
  q('[title="显示编号"]',reader).click();
  assert.equal(q(".co-ordinal",grip("branch",reader).parentElement).title,"1.2");
  assert(!grip("root",reader).draggable);
  key(grip("first",reader),"Tab",true);
  assert.equal(tree().text,doc);
  assert.equal(drag("branch","first",5,false,reader),"before");await tick();
  assert.equal(ids(tree()),"root branch child first last outside other");
  assert.equal(q(".co-ordinal",grip("branch",reader).parentElement).title,"1.1");
  key(grip("branch",reader),"ArrowDown");await tick();
  assert.equal(tree().text,doc);
  assert(undo(view));await tick();
  assert.equal(q(".co-ordinal",grip("first",reader).parentElement).title,"1.2");
});
test("numbering keeps the active source panel and pending line annotation intact",async t=>{
  const {tree}=setup(t);
  q('[data-co-id="co-branch"] .co-title').click();await tick();
  q(".co-line-note-text").click();
  const draft=q(".co-line-input");draft.value="uncommitted";
  q('[title="显示编号"]').click();
  q('[title="隐藏编号"]').click();
  assert.equal(q(".co-line-input"),draft);assert.equal(draft.value,"uncommitted");
  assert.equal(tree().text,doc);
});
test("moving after an ambiguous trailing list continuation is rejected",()=>{
  const tree=new api.OutlineTree([root,item("end",10,0),"  ordinary Markdown"].join("\n"));
  assert.throws(()=>tree.move(get(tree,"root"),{type:"last"}),/混排/);
});
test("new entries respect the saved parent policy after reopening the note",t=>{
  const {open,menu,tree}=setup(t);
  grip("root").click();menu.get("新子节点改为手动排序")();
  open(doc);
  function add(line) {
    q('[data-co-id="co-root"] [title="添加子节点"]').click();
    const [url,title]=document.querySelectorAll(".co-modal input[type=text]");
    url.value=base+line;
    title.value="added"+line;
    title.dispatchEvent(new window.Event("input"));
    q(".co-modal button[type=submit]").click();
    return tree().nodes.filter(n=>n.parent?.entry.id==="co-root").map(n=>n.entry.ref.start);
  }
  assert.deepEqual(add(2),[10,30,90,2]);
  grip("root").click();menu.get("按源码行号整理子节点")();
  open(tree().text);
  assert.deepEqual(add(7),[2,7,10,30,90]);
});

test("split from the node menu moves raw Markdown after its own outline in one undo step",t=>{
  const {view,menu,tree}=setup(t);
  grip("branch").click();
  menu.get("拆分为独立大纲…")();
  const panel=q(".co-split-outline");
  assert.match(panel.textContent,/其下的 1 个节点/);
  assert.equal(q(".co-outline-input",panel).placeholder,"branch");
  assert.equal(tree().text,doc);
  q(".mod-cta",panel).click();
  const moved=branch.replace(/^  /gm,"");
  const expected=doc.replace(branch+"\n","").replace("\n\n普通笔记","\n\n<!-- code-outline format=1 -->\n## branch\n"+moved+"\n\n普通笔记");
  assert.equal(tree().text,expected);
  assert.equal(view.dom.querySelectorAll(".co-toolbar").length,3);
  assert.equal(get(tree(),"branch").entry.lineNotes.get(31),"keep");
  assert.equal(get(tree(),"child").block,"co-branch");
  assert(undo(view));assert.equal(tree().text,doc);
  assert(redo(view));assert.equal(tree().text,expected);
});

test("new outline can search another group for an existing node and preserves the source draft",t=>{
  const {view,tree}=setup(t);
  q('[data-co-id="co-other"] .co-new-outline').click();
  const draft=q(".co-modal input");
  draft.value=base+"1";
  q(".co-use-existing").click();
  assert(q(".co-editor-focus").hidden);
  const panel=q(".co-split-outline"),search=q(".co-split-search",panel),select=q(".co-split-select",panel);
  assert(q('option[value="co-other"]',select).disabled);
  search.value="CO-BRANCH";search.dispatchEvent(new window.Event("input"));
  assert.equal(select.value,"co-branch");
  q(".co-outline-input",panel).value="单独分析";
  q(".co-outline-modes button").click();
  assert.equal(draft.value,base+"1");assert(panel.hidden);
  assert(!q(".co-editor-focus").hidden);
  q(".co-use-existing").click();
  q(".mod-cta",panel).click();
  assert.equal(tree().markers[1].heading.title,"单独分析");
  assert.equal(get(tree(),"branch").entry.title,"branch");
  assert.equal(get(tree(),"branch").parent,undefined);
  assert(tree().text.endsWith("普通笔记\n\n"+group+"\n"+item("other",4,0)));
  assert(undo(view));assert.equal(tree().text,doc);
});

test("first root leaves the heading with its siblings, and a trailing nested node splits at EOF",()=>{
  const text=[group,root,branch,item("outside",1,0)].join("\n");
  const tree=new api.OutlineTree(text);
  const first=apply(tree,tree.splitOutline("co-root","Top"));
  assert(first.text.startsWith(group+"\n"+item("outside",1,0)+"\n\n"));
  assert(first.text.endsWith("## Top\n"+root+"\n"+branch));
  assert.throws(()=>first.splitOutline("co-root",""),/唯一根/);
  const tail=apply(first,first.splitOutline("co-branch",""));
  assert.equal(tail.markers.length,3);
  assert.equal(get(tail,"child").parent.entry.id,"co-branch");
  assert(tail.text.endsWith(branch.replace(/^  /gm,"")));
  assert.throws(()=>new api.OutlineTree(text+"\n  - [ ] 普通任务").splitOutline("co-branch",""),/混排/);
  assert.throws(()=>new api.OutlineTree(text+"\n\n重复 ^co-child").splitOutline("co-branch",""),/重复块/);
});
