const test=require("node:test"),assert=require("node:assert/strict");
const {api,host,mount,window,warnings,tick,undo}=require("./host.cjs");
const name="TEMPLATE_DEVICE_STATE_SIZE_MB";
const code=["#define "+name+" 64","static unsigned long total = 0;","int calc(void) {",
  "  total += "+name+";","  return total;","}"];
const url=(line,sha="a")=>"https://github.com/test/linux/blob/"+sha.repeat(40)+"/state.c#L"+line;
const entry=(id,title,kind,line,sha)=>"- ["+title+"]("+url(line,sha)+") <!-- co-type "+kind+" --> ^co-"+id;
const root=entry("root","calc()","function","3-L6");
const defs=[entry("size",name,"macro",1),entry("total","total","global",2),entry("old",name,"macro",1,"b"),
  entry("other",name,"block",1)].join("\n");
const q=s=>{const e=document.querySelector(s);assert(e,s+" "+warnings.at(-1));return e;};
const click=async s=>{q(s).click();await tick();};
const line=n=>'.co-preview-row[data-line="'+n+'"] .co-preview-number';
const setKind=kind=>{const k=q(".co-relation-kind");k.value=kind;k.dispatchEvent(new window.Event("change"));};
function setup(t,doc){
  const plugin=new api.Plugin(),views=[],files=new Map();
  plugin.app.vault={on(){},getMarkdownFiles:()=>[...files.values()],getFileByPath:path=>files.get(path),
    getAbstractFileByPath:path=>files.get(path),read:async file=>file.text,createFolder:async()=>{},cachedRead:async file=>file.text};
  plugin.app.workspace.getLeavesOfType=()=>views;
  plugin.app.metadataCache={getFirstLinkpathDest:key=>files.get(key+".md")};
  host.requestUrl=async()=>({status:200,text:code.join("\n")});
  plugin.onload();
  function open(path,text){
    const cm=mount(text,plugin.extension,path),file={path,text,extension:"md",stat:{mtime:1,size:text.length}};
    files.set(path,file);
    views.push({view:{file,getMode:()=>"source",editor:{cm},save:async()=>{file.text=cm.state.doc.toString();}}});
    return cm;
  }
  const view=open(doc.includes("^co-all")?"Code/linux/state.c.md":"Code.md",doc);
  if(doc===root)open("Defs.md",defs);
  plugin.active=views[0].view;
  t.after(()=>{plugin.onunload();for(const {view} of views)view.editor.cm.destroy();document.querySelectorAll(".modal").forEach(m=>m.remove());});
  return {view,plugin,entries:()=>api.parseEntries(view.state.doc.toString())};
}
test("symbol suggestions recognize common declarations, not uses or prototypes",()=>{
  for(const [kind,line,title] of [
    ["macro",code[0],name],["macro","# define FOO(x) ((x)+1)","FOO"],["macro","macro_rules! demo {","demo"],
    ["global",code[1],"total"],["global","static const struct ops *handlers[MAX];","handlers"],
    ["global","pub static mut COUNT: u32 = 1;","COUNT"],["global","int x, y;",undefined],
    ["global","int x = 1, y = 2;",undefined],["macro",code[3],undefined],["global",code[3],undefined],["global","int calc(void);",undefined],
  ])assert.equal(api.definitionName(kind,[line]),title);
  assert.equal(api.symbolName(undefined," + "+name),name);
  assert.equal(api.symbolName(undefined,code[3]),"");
  assert.equal(api.symbolName(name,code[3]),name);
});
test("definition menu saves both typed ranges and titles, preserving custom names and undo",async t=>{
  const {view,entries}=setup(t,entry("all","state.c","block","1-L6"));
  await click(".co-title");
  for(const [n,kind,title] of [[1,"macro",name],[2,"global","total"]]){
    await click(line(n));await click(".co-define");
    assert(!q(".co-"+kind).parentElement.hidden);
    await click(".co-"+kind);
    assert.equal(q(".co-quick-kind").value,kind);
    assert.equal(q(".co-quick-title").value,title);
    if(n===2)q(".co-quick-title").value="total · 总数";
    await click(".co-quick-save");await click(".co-node-editor .mod-cta");
  }
  assert.deepEqual(entries().slice(1).map(e=>[e.kind,e.title,e.style.icon,e.unsafeMetadata]),
    [["macro",name,"hash",false],["global","total · 总数","variable",false]]);
  assert(undo(view));assert.equal(entries().length,2);
});
test("changing type after loading a permalink suggests a title without overwriting manual edits",async t=>{
  const {plugin,view}=setup(t,root);
  const modal=new api.OutlineModal(plugin.app,{get:async()=>code},{ref:api.parseRef(url(2))},false,[],()=>true);
  modal.openFor(view);await tick();
  const type=q(".co-node-editor .co-type"),title=q('.co-node-editor input[placeholder="根据源码自动建议"]');
  type.value="global";type.dispatchEvent(new window.Event("change"));
  assert.equal(title.value,"total");
  title.value="累计值";title.dispatchEvent(new window.Event("input"));
  type.value="block";type.dispatchEvent(new window.Event("change"));
  assert.equal(title.value,"累计值");
  modal.close();
});
test("standalone symbol archives stay out of the inbox and are not callable",()=>{
  let doc="";
  for(const [n,title,kind] of [[1,name,"macro"],[2,"total","global"]]){
    const ref=api.parseRef(url(n)),analysis=api.inspectArchive(doc,ref,code);
    doc=api.archiveEdit(analysis,{ref,title,kind,note:"",detail:"",lineNotes:new Map(),parentId:""},{}).text;
  }
  assert(!doc.includes("co-inbox"));
  assert(api.parseEntries(doc).every(api.managed));
  assert.deepEqual(api.parseEntries(doc).map(e=>[e.kind,api.definitionNode(e)]),[["macro",false],["global",false]]);
});
test("selected identifier resolves only to typed definitions, then opens the definition and incoming site",async t=>{
  const {view,plugin,entries}=setup(t,root);
  plugin.read(view,entries()[0]);await tick();
  const cell=q('.co-reader [data-line="4"] .co-preview-text'),node=cell.firstChild.firstChild||cell.firstChild;
  const sel=window.getSelection(),range=document.createRange(),start=node.textContent.indexOf(name);
  range.setStart(node,start);range.setEnd(node,start+name.length);sel.removeAllRanges();sel.addRange(range);
  cell.dispatchEvent(new window.Event("pointerup",{bubbles:true}));
  await click(".co-reader .co-link-symbol");await click(".co-reader .co-link-macro");
  assert.equal(q(".co-relations input[type=search]").value,name);
  assert.equal(q(".co-relations input[type=number]").value,"4");
  assert.equal(document.querySelectorAll(".co-relations .co-quick-pick").length,1);
  await click(".co-relation-info button");
  assert.equal(document.querySelectorAll(".co-relations .co-quick-pick").length,2);
  await click(".co-quick-pick");await click(".co-relation-footer button");
  assert.equal(api.relations(entries()[0].detail)[0]?.kind,"宏引用",String(warnings.at(-1)));
  await click('.co-reader [data-line="4"] .co-line-symbol');
  await click(".co-reader .co-symbol-references");
  assert.match(q(".co-map-in").textContent,/引用位置 · 1.*宏引用.*calc.*来源 L4/);
  await click(".co-map-in .co-map-node");
  assert(q('.co-reader [data-line="4"].co-target .co-line-symbol'));
});
test("variable operation can be changed without losing the query and respects undo",async t=>{
  const {view,entries}=setup(t,root);
  await click(".co-title");await click(line(5));await click(".co-link-symbol");await click(".co-link-global");
  for(const k of ["变量写入","变量初始化","变量读取","变量读写"]){
    setKind(k);assert.equal(q(".co-relations input[type=search]").value,"total");
    assert.equal(document.querySelectorAll(".co-quick-pick").length,1);
  }
  await click(".co-quick-pick");
  setKind("变量写入");
  assert.equal(q(".co-relation-footer button").disabled,false);
  setKind("变量读写");
  await click(".co-relation-footer button");
  const record=api.relations(entries()[0].detail)[0];
  assert.deepEqual([record.kind,record.line,record.link],["变量读写",5,"Defs#^co-total"]);
  assert(undo(view));assert.equal(view.state.doc.toString(),root);
});
test("symbol edges reject stale or wrong types, repeated records, and retain legacy macro links",()=>{
  const [source,macro,global,,block]=api.parseEntries(root+"\n"+defs).map(entry=>({path:"code.md",entry}));
  const add=(target,kind,detail="")=>api.editRelation({...source,entry:{...source.entry,detail}},undefined,
    {target,link:"#^"+target.entry.id,input:{kind,line:4,condition:"说明"}});
  assert.throws(()=>add(macro,"变量读取"),/全局变量/);
  assert.throws(()=>add(global,"宏引用"),/宏定义/);
  const detail=add(macro,"宏引用");
  assert.throws(()=>add(macro,"宏引用",detail),/已记录/);
  assert.equal(api.relations(add(block,"宏定义"))[0].kind,"宏定义");
  const linked={...source,entry:{...source.entry,detail}};
  assert.equal(api.lineSymbols(linked.entry,[]).size,1);
  assert.equal(api.lineSymbols({...linked.entry,ref:api.parseRef(url("3-L6","b"))},[]).size,0);
  const row=api.relationIndex([linked],{lookup:()=>({...macro,entry:{...macro.entry,kind:"block"}})})[0];
  assert.match(row.error,/宏定义/);
});
