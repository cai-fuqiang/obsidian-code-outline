const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const {api,window,tick,warnings}=require("./host.cjs");
const {setup,ref,source}=require("./reference-fixture.cjs");
const sample=path=>fs.readFileSync("examples/advanced/Code/linux/"+path+".md","utf8");
function fixture(t){
  const {p,open}=setup(t);
  let copied="";
  t.mock.method(window.HTMLCanvasElement.prototype,"getContext",()=>({measureText:s=>({width:Array.from(s).reduce((w,ch)=>w+(ch.codePointAt(0)>255?15:8),0)})}));
  const prior=Object.getOwnPropertyDescriptor(navigator,"clipboard");
  Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText:async s=>{copied=s}}});
  t.after(()=>{if(prior)Object.defineProperty(navigator,"clipboard",prior);else delete navigator.clipboard});
  function copy(view,id,pick){
    copied="";
    const before=view.state.doc.toString();
    p.order(view,p.tree(view).byId.get(id).entry,{type:"copyExcalidraw"});
    if(pick)pick(document.querySelector(".co-card-picker"));
    else assert.equal(view.state.doc.toString(),before);
    if(!copied)return;
    const data=JSON.parse(copied);
    assert.equal(data.type,"excalidraw/clipboard");
    const els=data.elements;
    assert.equal(new Set(els.map(e=>e.id)).size,els.length);
    assert.equal(new Set(els.map(e=>e.groupIds[0])).size,1);
    assert.equal(els.filter(e=>e.link).length,1);
    assert(els[0].width<=248&&els[0].height===40);
    for(const e of els)assert(e.x>=0&&e.y>=0&&e.x+e.width<=els[0].width&&e.y+e.height<=els.at(-2).y+els.at(-2).height);
    return els;
  }
  return {p,open,copy};
}
test("legacy struct declaration allows only selected rows in outline order across search",async t=>{
  const {open,copy}=fixture(t);
  const md=sample("include/linux/dcache.h").replace("co-type struct","co-type block");
  const view=open("Code/目录项.md",md);
  const card=copy(view,"co-dentry",box=>{
    const rows=box.querySelectorAll("label"),search=box.querySelector("input");
    assert.equal(rows.length,3);
    rows[2].querySelector("input").click();
    search.value="seq";search.dispatchEvent(new window.Event("input"));
    assert(rows[2].hidden&&!rows[0].hidden);
    rows[0].querySelector("input").click();
    assert.equal(box.querySelector(".mod-cta").textContent,"复制 2 个成员");
    box.querySelector(".mod-cta").click();
  });
  assert.equal(card[0].link,"[[Code/目录项#^co-dentry|struct dentry]]");
  assert.deepEqual(card.filter(e=>e.text).map(e=>e.text),["struct dentry","d_seq","d_inode"]);
  assert(!JSON.stringify(card).includes("d_parent"));
  assert(!JSON.stringify(card).includes("co-relation"));
  await tick();
  const header=copy(view,"co-dentry",box=>{
    box.querySelector("label input").click();box.querySelector("button").click();
    assert.equal(box.querySelector(".mod-cta").textContent,"只复制名称");
    box.querySelector(".mod-cta").click();
  });
  assert.equal(header.length,2);
  assert.notEqual(header[0].groupIds[0],card[0].groupIds[0]);
  assert.equal(copy(view,"co-dseq"),undefined);
  assert.equal(view.state.doc.toString(),md);
});
test("a changed note invalidates the member picker without touching the clipboard",t=>{
  const {open,copy}=fixture(t);
  const view=open("Code/目录项.md",sample("include/linux/dcache.h"));
  assert.equal(copy(view,"co-dentry",box=>{
    view.dispatch({changes:{from:0,insert:"\n"}});
    box.querySelector(".mod-cta").click();
  }),undefined);
  assert.match(warnings.at(-1),/已变化/);
});
test("function cards omit nested sites and notes and keep calls distinct from definitions",t=>{
  const {open,copy}=fixture(t);
  const md=sample("fs/namei.c").replace("查找并进入当前路径分量","**摘录** "+"长".repeat(180));
  const view=open("Code/源.md",md);
  const card=copy(view,"co-walk");
  assert.equal(card.length,2);
  assert.equal(card[1].text,"walk_component()");
  assert(!JSON.stringify(card).includes("摘录"));
  const wide=copy(open("Wide.md",md.replaceAll("[walk_component()]", "["+"超长".repeat(99)+"]")),"co-walk");
  assert(wide[1].text.endsWith("…"));
  assert.equal(copy(view,"co-fast-call")[0].customData.codeOutline.kind,"call");
  assert.equal(copy(view,"co-fast-call")[0].link,"[[Code/源#^co-fast-call|lookup_fast()]]");
  assert.equal(copy(open("Duplicate.md",source+"\n\n重复 ^co-move"),"co-move"),undefined);
  assert.match(warnings.at(-1),/重复/);
});
test("selected group opens the live source, rejects ambiguous or rebound cards",async t=>{
  const {p,open,copy}=fixture(t),view=open("Code/Caller.md");
  const selected=copy(view,"co-move"),cmd=p.commands.find(c=>c.id==="excalidraw-card-details");
  let opened;
  p.openIndexed=async node=>{opened=node.entry};
  assert.equal(cmd.checkCallback(true),false);
  p.app.workspace.activeLeaf={view:{getViewType:()=>"excalidraw",getViewSelectedElements:()=>selected}};
  assert(cmd.checkCallback(true));assert(!opened);
  cmd.checkCallback(false);await tick();
  const box=document.querySelector(".co-card-details");
  assert.match(box.textContent,/调用 __d_move/);
  box.querySelector("button").click();assert.equal(opened.id,"co-move");
  opened=undefined;selected.push(selected[0]);cmd.checkCallback(false);await tick();
  assert(!opened);assert.match(warnings.at(-1),/选中一张/);
  selected.pop();
  view.dispatch({changes:{from:0,to:source.length,insert:source.replace(ref("1-L8"),ref("1-L9"))}});
  cmd.checkCallback(false);await tick();assert(!opened);assert.match(warnings.at(-1),/已变化/);
});
