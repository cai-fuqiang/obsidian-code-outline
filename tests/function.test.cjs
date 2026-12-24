const test=require("node:test"),assert=require("node:assert/strict");
const {api,host,mount,tick,window,undo,warnings}=require("./host.cjs");
const base="https://github.com/torvalds/linux/blob/"+"f".repeat(40)+"/fs/namei.c#L";
const lines=["static int walk(int x)","{","    /* } */","    if (x) {",'        puts("}");',"        x++;","    }","    return x;","}"];
const item=(id,start,end,depth=0)=>"  ".repeat(depth)+"- ["+id+"]("+base+start+"-L"+end+") ^co-"+id;
const doc=[item("walk",1,9),item("branch",4,7,1)].join("\n");
const q=(s,root=document)=>{const el=root.querySelector(s);assert(el,s);return el};
const click=(s,root)=>q(s,root).click();
function type(el,value){el.value=value;el.dispatchEvent(new window.Event("input",{bubbles:true}))}
function setup(t,text=doc) {
  host.requestUrl=async()=>({status:200,text:lines.join("\n")});
  const plugin=new api.Plugin();plugin.onload();const v=mount(text,plugin.extension);
  plugin.active={editor:{cm:v},getMode:()=>"source"};
  t.after(()=>{v.destroy();plugin.onunload();document.querySelectorAll(".co-modal,.co-reader").forEach(el=>el.remove())});
  return {v,plugin};
}
test("C scan ignores delimiter literals, skips conditional functions and expands blocks",()=>{
  const scan=api.scanC(lines);
  assert.equal(scan.functionAt(4).close.line,9);
  assert.equal(scan.blockAt(6,6).start,4);
  assert.equal(scan.blockAt(4,7,true).start,1);
  assert.equal(scan.pairAt(4,7).close.line,4);
  assert(!scan.pairAt(3,7));
  for(const l of [['#if X','x++;','#endif'],["#define FOO() 1"],["} /* broken */", "}"]]){
    const modified=api.scanC([...lines.slice(0,2),...l,...lines.slice(2)]);
    if(l[0].startsWith("#"))assert(!modified.functionAt(1));
  }
});
test("pick a whole function from one pasted line; shrink lists child impact",async t=>{
  const {v}=setup(t,"");const paste=new window.Event("paste",{bubbles:true,cancelable:true});
  paste.clipboardData={getData:()=>base+1};v.contentDOM.dispatchEvent(paste);await tick();
  click(".co-select-function");assert.equal(q(".co-modal input").value,base+"1-L9");
  click(".co-modal .mod-cta");
  assert.equal(new api.OutlineTree(v.state.doc.toString()).nodes[0].entry.ref.end,9);
  v.dispatch({changes:{from:0,to:v.state.doc.length,insert:doc}});
  click('[title="编辑节点"]');await tick();
  click('.co-modal [data-line="2"] .co-preview-number');
  click(".co-modal .mod-cta");assert(!q(".co-range-confirm").hidden);assert.equal(v.state.doc.toString(),doc);
  assert.match(warnings.at(-1),/子节点/);
  click(".co-range-confirm input");click(".co-modal .mod-cta");assert(undo(v));assert.equal(v.state.doc.toString(),doc);
});
test("search reveals folded matches temporarily; identifier, line, brace and growing selection",async t=>{
  const {v}=setup(t);click(".co-title");await tick();
  click(".co-compact");const row=n=>q('.co-preview-row[data-line="'+n+'"]');
  assert.equal(row(6).hidden,true);
  click('[title="函数内搜索"]');type(q(".co-find"),"x++");
  assert.equal(row(6).hidden,false);assert.equal(q(".co-current").textContent,"x++");
  type(q(".co-find"),":5");assert(row(5).classList.contains("co-target"));
  click('[title="关闭搜索"]');assert(row(6).hidden);
  click(".co-compact");
  const at=(n,col,type)=>{
    const cell=q(".co-preview-text",row(n));document.caretRangeFromPoint=()=>{
      const range=document.createRange();range.setStart(cell.firstChild.firstChild||cell.firstChild,col);return range;};
    cell.dispatchEvent(new window.MouseEvent(type,{bubbles:true}));delete document.caretRangeFromPoint;
  };
  at(6,8,"dblclick");assert.equal(v.dom.querySelectorAll(".co-match").length,4);
  click('[title="关闭搜索"]');at(4,7,"click");
  assert.equal(v.dom.querySelectorAll(".co-match").length,2);
  click('[title="选择代码块，再点扩大"]');assert.equal(q(".co-range-label").textContent,"L4–7");
  click('[title="选择代码块，再点扩大"]');assert.equal(q(".co-range-label").textContent,"L1–9");
  assert.equal(v.state.doc.toString(),doc);
});
test("reader keeps one source, handles bidirectional location, editing and undo without rewriting prose",async t=>{
  const {v,plugin}=setup(t,doc+"\n\nordinary");
  click(".co-read");await tick();
  const root=q(".co-reader");
  const act=s=>click(s,root);
  assert.equal(root.querySelectorAll(".co-preview").length,1);
  act('[data-node="co-branch"] .co-reader-name');
  assert.equal(root.querySelectorAll(".co-target").length,4);
  act('[data-line="6"] .co-preview-number');act(".co-extract");
  assert.equal(q(".co-quick-parent",root).value,"co-branch");
  q(".co-quick-title",root).value="increment";act(".co-quick-save");await tick();
  assert.equal(root.querySelectorAll(".co-reader-item").length,3);
  assert.equal(root.querySelectorAll(".co-preview-row").length,9);
  act('[aria-label="定位子节点 increment"]');assert.match(q(".is-active",root).textContent,/increment/);
  act('[title="编辑 increment"]');
  document.querySelectorAll(".co-modal input")[2].value="important";
  click('[title="蓝色"]');click(".co-modal .mod-cta");await tick();
  assert.match(q(".is-active",root).textContent,/important/);
  assert.equal(q(".is-active",root).dataset.color,"blue");
  act('[title="撤销笔记修改"]');await tick();act('[title="撤销笔记修改"]');await tick();
  assert.equal(v.state.doc.toString(),doc+"\n\nordinary");
  act('[title="退出阅读"]');assert(!document.querySelector(".co-reader"));
  plugin.commands.find(c=>c.id==="function-reader").callback();await tick();
  assert(q(".co-reader .co-preview-code"));
});
