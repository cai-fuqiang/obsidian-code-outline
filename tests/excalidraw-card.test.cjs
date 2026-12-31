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
    assert.equal(new Set(els.map(e=>e.groupIds.at(-1))).size,1);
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

async function drawing(t){
  const {p,open,copy}=fixture(t);
  const md=sample("include/linux/dcache.h")
    .replace(" ^co-dseq"," <!-- co-datatype seqcount_t --> <!-- co-fieldset 并发 --> ^co-dseq")
    .replace(" ^co-dparent"," <!-- co-fieldset 并发 --> ^co-dparent");
  const cm=open("Code/目录项.md",md);
  const scene=copy(cm,"co-dentry",box=>box.querySelector(".mod-cta").click());
  await tick();
  for(const e of scene){
    e.x=e.x*2-71;e.y=e.y*2+312;e.height*=2;e.width*=2;
    e.frameId="frame";
  }
  scene[0].boundElements=[{type:"arrow",id:"arrow"}];
  const batches=[];
  const view={
    file:{path:"图.md"},getViewType:()=>"excalidraw",getViewElements:()=>scene,
    selected:scene.slice(),getViewSelectedElements:()=>view.selected,
    addElements:async opts=>{
      batches.push(opts);
      scene.push(...opts.newElements);
      return true;
    },
    excalidrawAPI:{selectElements:els=>view.selected=els}
  };
  p.app.workspace.activeLeaf={view};
  const run=async(action="add-members")=>{
    const cmd=p.commands.find(c=>c.id==="excalidraw-card-"+action);
    assert(cmd.checkCallback(false));await tick();
    return document.querySelector(action==="details"?".co-card-details":".co-card-picker");
  };
  return {p,cm,md,scene,view,batches,run};
}

test("append a named selection as nested groups without rewriting the original card or note",async t=>{
  const {cm,md,scene,batches,run}=await drawing(t);
  const original=structuredClone(scene),box=await run();
  assert.equal(box.querySelectorAll("label").length,3);
  const submit=box.querySelector(".mod-cta");
  assert(submit.disabled);
  const search=box.querySelector("input[type=search]");
  search.value="seqcount_t";search.dispatchEvent(new window.Event("input"));
  assert.equal(box.querySelectorAll("label:not([hidden])").length,1);
  box.querySelector(".co-group-options button").click();
  assert.equal(box.querySelector("input[type=text]").value,"并发");
  assert.equal(submit.textContent,"添加 2 个成员");
  submit.click();submit.click();await tick();
  assert.equal(batches.length,1);
  assert.deepEqual(scene.slice(0,2),original);
  const added=batches[0].newElements;
  assert.deepEqual(added.filter(e=>e.text).map(e=>e.text),["并发","d_seq","d_parent"]);
  assert.equal(added[1].x,scene[0].x);
  assert.equal(added[1].width,scene[0].width);
  assert.equal(added[1].height,56);
  assert(added.every(e=>e.frameId==="frame"&&e.y>392&&!e.link));
  assert.deepEqual(added[1].groupIds.slice(1),added[0].groupIds);
  assert.deepEqual(added[1].groupIds,added[2].groupIds);
  assert.notEqual(added[1].groupIds[0],added[3].groupIds[0]);
  assert.equal(added[0].groupIds.at(-1),scene[0].groupIds[0]);
  assert(!JSON.stringify(added).includes("seqcount_t"));
  const next=await run();
  assert.equal(next.querySelectorAll("label").length,1);
  next.querySelector("label input").click();
  next.querySelector(".mod-cta").click();await tick();
  assert.equal(batches[1].newElements.length,2);
  assert.equal(scene.at(-2).y,added[3].y+62);
  assert.equal(await run(),null);
  assert.match(warnings.at(-1),/已包含全部成员/);
  assert.equal(cm.state.doc.toString(),md);
});

test("a member selected after reload resolves by group and source, reads field types only on request",async t=>{
  const {p,scene,view,run}=await drawing(t);
  const box=await run();
  box.querySelector(".co-group-options button").click();
  box.querySelector(".mod-cta").click();await tick();
  scene.splice(0,scene.length,...JSON.parse(JSON.stringify(scene)));
  let reads=0;
  p.store.get=async ref=>{
    reads++;assert.equal(ref.start,87);
    const lines=Array(90).fill("");lines[86]="struct dentry *d_parent;";return lines;
  };
  let opened;
  p.openIndexed=async node=>{opened=node.entry};
  view.selected=[scene[4]];
  scene[4].text="手动改名";
  const field=await run("details");
  assert.match(field.textContent,/seqcount_t/);
  assert(!field.querySelector(".co-card-member"));
  field.querySelector("button").click();assert.equal(opened.id,"co-dseq");
  view.selected=scene.slice(5,7);
  const parent=await run("details");
  assert.equal(reads,0);
  assert.equal(parent.querySelector("h2").textContent,"d_parent");
  parent.querySelector("button").click();await tick();
  assert.equal(reads,1);
  assert.match(parent.textContent,/struct dentry \*/);
  parent.querySelector("button").click();
  scene[5].customData.codeOutlineMember.url="changed";
  view.selected=[scene[5]];
  assert.equal(await run("details"),null);
  assert.match(warnings.at(-1),/成员已变化/);
});

test("refuse ambiguous, locked, legacy or stale drawings and late changes to the source",async t=>{
  const {cm,scene,view,batches,run}=await drawing(t);
  scene[0].locked=true;
  assert.equal(await run(),null);
  scene[0].locked=false;
  scene.push({...scene[0],id:"old",customData:undefined});
  assert.equal(await run(),null);assert.match(warnings.at(-1),/旧版/);
  scene.pop();
  const box=await run();
  box.querySelector("label input").click();
  const submit=box.querySelector(".mod-cta");
  view.file.path="不同画布.md";submit.click();await tick();
  assert.match(warnings.at(-1),/画布或选区/);
  view.file.path="图.md";cm.dispatch({changes:{from:0,insert:"\n"}});
  submit.click();await tick();
  assert.match(warnings.at(-1),/笔记已变化/);
  assert.equal(batches.length,0);
});

test("optional Excalidraw scripts invoke only the active drawing's plugin commands",async()=>{
  const commands=[],toasts=[];
  const view={app:{workspace:{},commands:{executeCommandById:id=>commands.push(id)}}};
  const ea={targetView:view,getExcalidrawAPI:()=>({setToast:t=>toasts.push(t)})};
  for(const f of fs.readdirSync("scripts/excalidraw").filter(f=>f.endsWith(".md"))){
    const script=new Function("ea",fs.readFileSync("scripts/excalidraw/"+f,"utf8"));
    view.app.workspace.activeLeaf={view:{}};
    script(ea);
    view.app.workspace.activeLeaf={view};
    script(ea);
  }
  assert.equal(toasts.length,2);
  assert.deepEqual(commands.sort(),["code-outline:excalidraw-card-add-members","code-outline:excalidraw-card-details"]);
});

test("closing the picker during source revalidation cancels the append",async t=>{
  const {p,run,batches}=await drawing(t);
  const box=await run();
  box.querySelector("label input").click();
  const refresh=p.index.refreshForLink.bind(p.index);
  let resume;
  p.index.refreshForLink=(...args)=>new Promise(resolve=>{resume=()=>resolve(refresh(...args));});
  box.querySelector(".mod-cta").click();
  box.remove();
  resume();await tick();
  assert.equal(batches.length,0);
});
