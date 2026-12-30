// Optional fixture: fs/namei.c from the commit in examples/VFS-Path-Walk.md, supplied on stdin.
const assert=require("node:assert/strict");
const {api,host,mount,tick,window}=require("./host.cjs");
const raw=require("node:fs").readFileSync(0,"utf8");
const base="https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L";
const q=s=>{const el=document.querySelector(s);assert(el,s);return el};
const click=s=>q(s).click();
const input=(s,value)=>{const el=q(s);el.value=value;el.dispatchEvent(new window.Event("input",{bubbles:true}))};
const act=s=>click(".co-reader "+s);
async function read(start,end,branches) {
  let requests=0;
  host.requestUrl=async()=>{requests++;return {status:200,text:raw}};
  const plugin=new api.Plugin();plugin.onload();
  const v=require("./host.cjs").archiveEditor(plugin,"",base+1);
  const nodes=()=>new api.OutlineTree(v.state.doc.toString()).nodes;
  try {
    const paste=new window.Event("paste",{bubbles:true,cancelable:true});
    paste.clipboardData={getData:()=>base+start};v.contentDOM.dispatchEvent(paste);await tick();
    click(".co-select-function");assert.equal(q(".co-modal input").value,base+start+"-L"+end);
    await tick();click(".co-modal .mod-cta");await tick();click(".co-read");await tick();
    for(const [i,[a,b,title]] of branches.entries()) {
      for(const n of [a,b])act('[data-line="'+n+'"] .co-preview-number');
      act(".co-extract");assert.equal(q(".co-quick-parent").value,nodes()[i].entry.id);
      input(".co-quick-title",title);act(".co-quick-save");await tick();
      assert.equal(nodes().at(-1).depth,i+1);
      assert.equal(document.querySelectorAll(".co-reader .co-preview-code").length,1);
    }
    if(start===1656) {
      act('[data-line="1686"] .co-line-add');
      const select=q(".co-note-owner");select.value=nodes()[1].entry.id;
      select.dispatchEvent(new window.Event("change"));
      input(".co-line-input","first");act(".co-line-control");await tick();
      act(".co-line-note-text");input(".co-line-input","retry");act(".co-line-control");await tick();
      assert.equal(nodes()[1].entry.lineNotes.get(1686),"retry");
      assert.equal(v.state.doc.toString().split("retry").length,2);
      assert(!v.state.doc.toString().includes("first"));
    } else if(start===2343) {
      act(".co-compact");act('[title="函数内搜索"]');input(".co-find","lastword");
      assert.equal(q(".co-current").textContent,"lastword");
      act('[title="关闭搜索"]');
      assert(q('.co-reader [data-line="2375"]').hidden);
      act(".co-compact");
      act('[aria-label="定位子节点 L2374–2377"]');
      act('[title="编辑 LAST_DOTDOT"]');
      input(".co-modal textarea","**父目录** [[Dentry]]");click(".co-modal .mod-cta");await tick();
      assert.equal(nodes().at(-1).entry.detail,"**父目录** [[Dentry]]");
    }
    act('[title="退出阅读"]');
    assert.equal(requests,1);
    console.log(start,end,nodes().map(n=>n.entry.title),requests,"request");
  } finally {plugin.onunload();v.destroy();}
}
async function callChain() {
  let requests=0;
  host.requestUrl=async()=>{requests++;return {status:200,text:raw}};
  const doc=require("node:fs").readFileSync("examples/Code/linux/fs/namei.c.md","utf8");
  const plugin=new api.Plugin();plugin.onload();
  const v=require("./host.cjs").archiveEditor(plugin,doc,base+1);
  try {
    click(".co-read");await tick();
    for(const [id,number,fn] of [["co-more",2418,"walk_component"],["co-fast-call",2049,"lookup_fast"]]) {
      assert(q('.co-reader .co-preview-row[data-line="'+number+'"] .co-preview-text').textContent.includes(fn+"("));
      act('[data-node="'+id+'"] .co-call-target');await tick();
      assert(q(".co-crumbs strong").textContent.includes(fn));
    }
    act('[data-line="1686"] .co-preview-number');act(".co-flow");
    assert.equal(q(".co-quick-title").value,"if (status == -ECHILD)");
    assert.equal(document.querySelectorAll(".co-picked").length,3);
    q(".co-quick-title").dispatchEvent(new window.KeyboardEvent("keydown",{key:"Escape",bubbles:true}));
    act('[data-line="1667"] .co-preview-number');act(".co-call");
    assert.equal(q(".co-quick-title").value,"__d_lookup_rcu()");
    act(".co-quick-save");await tick();
    const added=api.parseEntries(v.state.doc.toString()).find(e=>e.ref.start===1667);
    assert.equal(added.kind,"call");assert.equal(added.target,undefined);
    act('[title="撤销笔记修改"]');await tick();
    act(".co-crumb");await tick();assert(q('.co-reader [data-line="2418"]'));
    assert.equal(v.state.doc.toString(),doc);
    assert.equal(requests,1);
    console.log("VFS call chain, flow and call capture, undo and return verified");
  } finally {plugin.onunload();v.destroy();}
}
(async()=>{
  await callChain();
  await read(1656,1702,[[1681,1688,"d_revalidate()"],[1682,1683,"if (likely(status > 0))"]]);
  await read(2343,2436,[[2360,2435,"for (;;)"],[2373,2393,"switch (lastword)"],[2374,2377,"LAST_DOTDOT"]]);
  await read(2036,2060,[]);
})().catch(e=>{console.error(e);process.exitCode=1});
