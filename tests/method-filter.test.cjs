const test=require("node:test"),assert=require("node:assert/strict");
const {api,host,mount,tick,window}=require("./host.cjs");
const base="https://github.com/sample/project/blob/"+"a".repeat(40)+"/src/vm/mod.rs#L";
const node=(depth,id,range,kind="function",note="",extra="")=>
  "  ".repeat(depth)+"- ["+(kind==="function"?"Vm::"+id+"()":id)+"]("+base+range+") "+
  (note?note+" ":"")+"<!-- co-type "+kind+" -->"+extra+" ^co-"+id;
const root=node(0,"vm","1-L100","class"),blank=node(1,"blank","4-L6");
const row=id=>'[data-co-id="co-'+id+'"]';
function setup(t,text,cache){
  const p=new api.Plugin();
  if(cache)p.app.metadataCache=cache;
  p.onload();
  const view=mount(text,p.extension,t.name+".md");
  t.after(()=>{view.destroy();p.onunload()});
  const get=s=>{const el=view.dom.querySelector(s);assert(el,s);return el};
  const filter=()=>get(row("vm")+" .co-method-filter");
  const ids=()=>[...view.dom.querySelectorAll(".co-entry")].map(e=>e.dataset.coId.slice(3));
  return {view,get,filter,ids,p};
}
test("only bare direct class methods are hidden, even when branches are collapsed",t=>{
  const text=[root,node(1,"struct","1-L3","struct"),blank,node(1,"start","7-L14"),
    node(2,"nested","9","block"),node(1,"callParent","15-L20"),
    node(2,"call","16","call",""," [[#^co-target|函数定义]]"),node(1,"target","21-L25"),
    node(1,"noted","26-L27","function","有简注"),node(1,"detail","28-L29"),"    - 有详情",
    node(1,"line","30-L31"),"    - [L30]("+base+"30) 💬 行注释",
    node(1,"marked","32-L33","function",""," <!-- co-status todo -->"),
    node(1,"future","34-L35","function",""," <!-- co-future value -->"),
    node(1,"linked","36-L40"),node(1,"last","41-L45"),"",
    "[[#^co-linked|成员]]","",node(0,"other","1-L100","class"),node(1,"keep","50-L60")].join("\n");
  const {view,get,filter,ids}=setup(t,text);
  assert.equal(filter().getAttribute("aria-pressed"),"false");
  get(row("start")+" .co-arrow").click();
  const before=ids();
  assert(before.includes("blank")&&before.includes("last"));
  filter().click();
  assert.deepEqual(ids(),before.filter(id=>!["blank","last"].includes(id)));
  assert.equal(filter().getAttribute("aria-pressed"),"true");
  assert.match(filter().textContent,/已隐藏 2 个方法/);
  get(row("vm")+' [title="Markdown"]').click();
  assert(view.dom.textContent.includes("^co-blank"));
  assert(!view.dom.querySelector(row("vm")+" .co-method-filter"));
  get(row("vm")+' [title="大纲"]').click();
  assert(!ids().includes("blank"));
  filter().click();
  assert.deepEqual(ids(),before);
  assert.equal(view.state.doc.toString(),text);
});
test("incoming calls and embeds follow the resolved file and refresh without editing the class",t=>{
  let resolved,links=[{link:"vm#^co-blank"},{link:"elsewhere#^co-empty"}];
  const path=t.name+".md";
  const {ids,filter}=setup(t,[root,blank,node(1,"empty","7-L9"),node(1,"embed","10-L12"),"","[[elsewhere#^co-empty]]"].join("\n"),{
    on:(name,cb)=>{assert.equal(name,"resolved");resolved=cb;return cb},offref:cb=>assert.equal(cb,resolved),
    resolvedLinks:{"Caller.md":{[path]:1}},
    getCache:()=>({links,embeds:[{link:"vm#^co-embed"}]}),
    getFirstLinkpathDest:file=>({path:file==="vm"?path:"Other.md"})
  });
  filter().click();
  assert.deepEqual(ids(),["vm","blank","embed"]);
  links=[{link:"vm#^co-empty"}];resolved();
  assert.deepEqual(ids(),["vm","empty","embed"]);
});
test("open previews and explicit navigation stay accessible, notes update the projection",async t=>{
  host.requestUrl=async()=>({status:200,text:"fn test() {}\n".repeat(110)});
  const text=[root,blank,node(1,"open","7-L9"),node(1,"hidden","10-L12")].join("\n");
  const {ids,get,view,filter}=setup(t,text);
  get(row("open")+" .co-title").click();await tick();
  filter().click();
  assert.deepEqual(ids(),["vm","open"]);
  assert(get(row("open")+" .co-preview"));
  view.dispatch({effects:api.revealParents.of(["co-blank","co-vm"])});
  assert.deepEqual(ids(),["vm","blank","open"]);
  const from=text.lastIndexOf("<!-- co-type function");
  view.dispatch({changes:{from,insert:"有注释 "}});
  assert.deepEqual(ids(),["vm","blank","open","hidden"]);
  filter().click();
  assert.equal(view.state.doc.toString(),text.slice(0,from)+"有注释 "+text.slice(from));
});
test("filter preference survives reopening the note and stays local to the outline",t=>{
  const prior=Object.getOwnPropertyDescriptor(window,"localStorage"),store=new Map();
  Object.defineProperty(window,"localStorage",{configurable:true,value:{
    getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)
  }});
  t.after(()=>Object.defineProperty(window,"localStorage",prior));
  const text=[root,blank,"",node(0,"other","1-L30"),node(1,"ordinary","7-L9")].join("\n");
  const {filter,p}=setup(t,text);
  filter().click();
  const reopened=mount(text,p.extension,t.name+".md");
  t.after(()=>reopened.destroy());
  assert(!reopened.dom.querySelector(row("blank")));
  assert(reopened.dom.querySelector(row("ordinary")));
  assert(!reopened.dom.querySelector(row("other")+" .co-method-filter"));
  reopened.dom.querySelector(".co-method-filter").click();
  assert(reopened.dom.querySelector(row("blank")));
});
test("filtering preserves the class preview and works independently of folds and flow mode",async t=>{
  host.requestUrl=async()=>({status:200,text:"fn test() {}\n".repeat(110)});
  const text=[root,node(1,"struct","1-L3","struct"),blank,node(1,"last","10-L12")].join("\n");
  const {ids,get,filter,view}=setup(t,text);
  get(row("vm")+" .co-title").click();await tick();
  const preview=get(row("vm")+" .co-preview");
  filter().click();
  assert.equal(get(row("vm")+" .co-preview"),preview);
  assert.equal(filter().dataset.count,"2");
  get('[title="折叠层级"]').click();
  assert.deepEqual(ids(),["vm"]);
  get('[title="展开层级"]').click();
  assert.deepEqual(ids(),["vm","struct"]);
  get('[title="逻辑浏览"]').click();
  assert(!view.dom.querySelector(".co-method-filter"));
  assert(view.dom.textContent.includes("blank()"));
  get('[title="大纲"]').click();
  assert.deepEqual(ids(),["vm","struct"]);
  filter().click();
  assert.deepEqual(ids(),["vm","struct","blank","last"]);
});
