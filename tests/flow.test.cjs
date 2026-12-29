const test = require("node:test"), assert = require("node:assert/strict");
const {api,host,mount,tick} = require("./host.cjs");
const base = "https://github.com/torvalds/linux/blob/"+"a".repeat(40)+"/fs/dcache.c#L";
const line = (depth,id,range,title,note="",kind="") =>
  "  ".repeat(depth)+"- ["+title+"]("+base+range+") "+note+(kind?" <!-- co-type "+kind+" -->":"")+" ^co-"+id;
const sample = [
  line(0,"move","3339-L3354","d_move()","移动目录项","function"),
  line(1,"call","3351","__d_move()","","call"),
  line(2,"body","3254-L3337","__d_move()"),
  line(3,"check","3261","WARN_ON(!dentry->d_inode)","检查源目录项","block"),
  line(3,"lock","3265-L3283","lock parents","锁定父目录","block"),
  line(4,"if","3268-L3270","if (IS_ROOT(dentry))","源是根目录","flow"),
  line(4,"old","3266","old_parent = dentry->d_parent"),
  line(4,"other","3266","another()","同一行"),
  line(3,"lookup","3285","d_in_lookup(target)","检查查找状态"),
].join("\n");
function setup(t,doc=sample) {
  let requests=0;
  host.requestUrl=async()=>{requests++;return {status:200,text:"line\n".repeat(3400)}};
  const p=new api.Plugin();p.onload();
  const v=mount(doc,p.extension);
  t.after(()=>{v.destroy();p.onunload()});
  const q=s=>{const el=v.dom.querySelector(s);assert(el,s);return el};
  const steps=()=>[...v.dom.querySelectorAll(".co-flow-step")].map(el=>el.dataset.step);
  return {v,q,click:s=>q(s).click(),steps,requests:()=>requests};
}
test("flow follows a single-child path to the first fork, reads one level and preserves the editor",t=>{
  const {v,q,click,steps,requests}=setup(t);
  click('[title="折叠层级"]');
  click('[title="逻辑浏览"]');
  assert.deepEqual(steps(),["co-check","co-lock","co-lookup"]);
  assert.match(q(".co-flow-path").textContent,/d_move\(\).*调用 L3351.*__d_move\(\)/);
  assert.equal(q(".co-flow-summary").textContent,"检查源目录项");
  assert.equal(q(".co-flow-next").textContent,"3 项");
  click(".co-flow-next");
  assert.deepEqual(steps(),["co-if","co-old","co-other"]);
  assert(!v.dom.textContent.includes("添加注释"));
  assert.equal(q('[data-step="co-old"] .co-flow-code').textContent,"old_parent = dentry->d_parent");
  assert.equal(q('[data-step="co-if"] .co-flow-ref').href,base+"3268-L3270");
  click(".co-flow-order");
  assert.deepEqual(steps(),["co-old","co-other","co-if"]);
  click('[data-crumb="co-body"]');
  assert.deepEqual(steps(),["co-check","co-lock","co-lookup"]);
  click('[title="大纲"]');
  assert.equal(q(".co-arrow").getAttribute("aria-expanded"),"false");
  assert.equal(v.state.doc.toString(),sample);
  assert.equal(requests(),0);
});
test("node shortcut scopes to a single outline, supports multiple roots and refuses mixed file sorting",t=>{
  const doc=sample.replace("dcache.c#L3266","other.c#L3266")+"\n"+line(0,"root2","1","next()")+"\n\n"+line(0,"solo","2","solo()");
  const {v,q,click,steps}=setup(t,doc);
  click('[data-co-id="co-lock"] .co-show-flow');
  assert.deepEqual(steps(),["co-if","co-old","co-other"]);
  assert(!v.dom.querySelector(".co-flow-order"));
  click('[data-crumb=""]');
  assert.deepEqual(steps(),["co-move","co-root2"]);
  assert(q('[data-co-id="co-solo"] .co-row'));
  click('[title="Markdown"]');
  assert.equal(v.dom.querySelectorAll(".co-markdown").length,10);
  click('[data-co-id="co-solo"] [title="逻辑浏览"]');
  assert.deepEqual(steps(),["co-solo"]);
  assert.equal(v.state.doc.toString(),doc);
});
test("flow refreshes with edits, falls back when focus disappears and opens the right function reader",async t=>{
  const {v,click,steps}=setup(t);
  click('[title="逻辑浏览"]');
  click(".co-flow-next");
  const changed=sample.split("\n").filter(s=>!s.includes("^co-lock")&&!s.startsWith("        -")).join("\n");
  v.dispatch({changes:{from:0,to:sample.length,insert:changed}});
  assert.deepEqual(steps(),["co-check","co-lookup"]);
  click('[data-step="co-lookup"] .co-flow-code');await tick();
  assert(document.querySelector('.co-reader .co-preview-row[data-line="3285"]'));
  document.querySelector('[title="退出阅读"]').click();
  assert.deepEqual(steps(),["co-check","co-lookup"]);
});

test("flow uses the built styles and keeps keyboard focus on the new level and order control",t=>{
  const style=document.createElement("style");
  style.textContent=require("node:fs").readFileSync("styles.css","utf8");
  document.head.append(style);
  t.after(()=>style.remove());
  const {q,click}=setup(t);
  click('[title="逻辑浏览"]');
  assert.equal(getComputedStyle(q(".co-flow-step")).display,"grid");
  assert.equal(getComputedStyle(q(".co-flow-summary")).overflowWrap,"anywhere");
  q(".co-flow-next").focus();
  click(".co-flow-next");
  assert.equal(document.activeElement,q(".co-flow-path .co-flow-code"));
  q(".co-flow-order").focus();
  click(".co-flow-order");
  assert.equal(document.activeElement,q(".co-flow-order"));
});

test("flow masks open previews and callout details without changing their toggles",async t=>{
  const doc=sample.replace("^co-check","^co-check\n        - > [!note] guard");
  const {v,q,click,requests}=setup(t,doc);
  assert(q('[data-co-id="co-body"][data-co-site="co-call"]'));
  click('[title="显示完整大纲"]');
  click('[data-co-id="co-call"] .co-title');
  click('[data-co-id="co-check"] .co-detail-toggle');
  await tick();
  assert(q(".co-preview"));
  assert(q(".co-detail"));
  click('[title="逻辑浏览"]');
  assert(!v.dom.querySelector(".co-preview,.co-detail"));
  click(".co-group-toggle");
  assert(!v.dom.querySelector(".co-flow-view"));
  click(".co-group-toggle");
  assert(q(".co-flow-view"));
  click('[title="大纲"]');await tick();
  assert(q('[data-co-id="co-call"] .co-preview'));
  assert(q('[data-co-id="co-check"] .co-detail'));
  assert.equal(requests(),1);
  assert.equal(v.state.doc.toString(),doc);
});

const {setup:withVault,byText,wait}=require("./reference-fixture.cjs");
const checkStep=(v,id)=>v.dom.querySelector('[data-step="co-'+id+'"] .co-excerpt-check');
test("select across flow levels, adjust the selection and paste a live summary without changing the outline",async t=>{
  const {open}=withVault(t),v=open("Code/VFS.md",sample);
  let raw="",requests=0;
  Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText:async s=>{raw=s;}}});
  host.requestUrl=async()=>{requests++;throw Error("offline");};
  const action=text=>byText(v.dom,text).click();
  action("逻辑浏览");
  assert.equal(checkStep(v,"lock"),null);
  action("选择步骤");
  assert.equal(v.dom.querySelector(".co-basket-count").textContent,"0");
  checkStep(v,"lookup").click();
  checkStep(v,"lock").click();
  assert.equal(checkStep(v,"check").checked,false);
  v.dom.querySelector(".co-flow-next").click();
  assert.equal(v.dom.querySelector(".co-flow-path input").checked,true);
  checkStep(v,"if").click();
  v.dom.querySelector(".co-flow-order").click();
  assert.equal(checkStep(v,"if").checked,true);
  v.dom.querySelector('[data-crumb="co-body"]').click();
  assert.equal(checkStep(v,"lock").checked,true);
  v.dom.querySelector(".co-basket").click();await wait();
  const modal=document.querySelector(".co-excerpt-modal");
  assert.match(modal.textContent,/锁定父目录/);
  byText(modal,"移除").click();await wait();
  byText(modal,"继续选择").click();
  assert.equal(checkStep(v,"lookup").checked,false);
  assert.equal(v.dom.querySelector(".co-basket-count").textContent,"2");
  v.dom.querySelector(".co-basket").click();await wait();
  byText(document.querySelector(".co-excerpt-modal"),"复制摘录").click();await wait();
  assert.deepEqual(api.parseReferences(raw)[0].links.map(l=>[l.link,l.depth]),[
    ["Code/VFS#^co-lock",0],["Code/VFS#^co-if",1]]);
  const topic=open("总结.md","");
  topic.dispatch({changes:{from:0,insert:raw},selection:{anchor:raw.length},userEvent:"input.paste"});await wait();
  assert.equal(topic.dom.querySelectorAll(".co-ref-step").length,2);
  assert.match(topic.dom.textContent,/锁定父目录/);
  const at=sample.indexOf("锁定父目录");
  v.dispatch({changes:{from:at,to:at+5,insert:"更新锁说明"}});await wait(150);
  assert.match(topic.dom.textContent,/更新锁说明/);
  assert.equal(topic.state.doc.toString(),raw);
  v.dom.querySelector(".co-basket").click();await wait();
  byText(document,"清空").click();
  assert.equal(checkStep(v,"lock").checked,true);
  byText(document,"确认清空").click();await wait();
  assert.equal(checkStep(v,"lock").checked,false);
  assert.equal(v.dom.querySelector(".co-basket-count").textContent,"0");
  assert.equal(requests,0);
});

test("create a distinct summary note from the focused function and selected steps, never overwrite",async t=>{
  const {open,p,docs}=withVault(t),v=open("Code/VFS.md",sample);
  const prior="Flows/linux/流程总结.md",opened=[];
  docs.set(prior,"之前的总结");
  p.app.vault.getAbstractFileByPath=path=>docs.has(path)?{path}:null;
  p.app.vault.createFolder=async()=>{};p.app.vault.create=async(path,text)=>{assert.ok(!docs.has(path));docs.set(path,text);return {path};};
  p.app.workspace.getLeaf=kind=>({openFile:async file=>{assert.equal(kind,"tab");opened.push(file.path);}});
  byText(v.dom,"逻辑浏览").click();byText(v.dom,"选择步骤").click();
  v.dom.querySelector(".co-flow-path input").click();
  checkStep(v,"check").click();
  v.dom.querySelector(".co-basket").click();await wait();
  const create=byText(document.querySelector(".co-excerpt-modal"),"新建流程笔记");
  create.click();create.click();await wait();
  assert.deepEqual(opened,["Flows/linux/流程总结 2.md"]);
  assert.equal(docs.get(prior),"之前的总结");
  assert.deepEqual(api.parseReferences(docs.get(opened[0]))[0].links.map(l=>l.link),["Code/VFS#^co-body","Code/VFS#^co-check"]);
  assert.equal(v.state.doc.toString(),sample);
});

test("selections span multiple flows and a changed source requires review before saving",async t=>{
  const {open,p,docs}=withVault(t);
  const text=sample+"\n\n"+line(0,"second","10","second()");
  const v=open("A.md",text);
  const first=()=>v.dom.querySelector('[data-co-id="co-move"]');
  const second=()=>v.dom.querySelector('[data-co-id="co-second"]');
  for(const get of [first,second]){
    byText(get(),"逻辑浏览").click();
    byText(get(),"选择步骤").click();
    assert.equal(get().querySelector(".co-basket-count").textContent,get===first?"0":"1");
    get().querySelector(".co-flow-step input").click();
    assert.ok(get().querySelector(".co-flow-step.co-in-basket .co-flow-number.co-selecting input:checked"));
  }
  byText(first(),"收起选择").click();
  assert.ok(checkStep(v,"second").checked);
  first().querySelector(".co-flow-select").click();
  assert.ok(checkStep(v,"check").checked);
  first().querySelector(".co-basket").click();await wait();
  const modal=document.querySelector(".co-excerpt-modal");
  assert.equal(modal.querySelectorAll(".co-excerpt-row").length,2);
  const at=text.indexOf("检查源目录项");
  v.dispatch({changes:{from:at,to:at+6,insert:"新的解释"}});
  let writes=0;
  p.app.vault.getAbstractFileByPath=()=>null;
  p.app.vault.create=async()=>{writes++;throw Error("read only");};
  byText(modal,"新建流程笔记").click();await wait();
  assert.equal(writes,0);
  assert.match(modal.textContent,/新的解释/);
  byText(modal,"新建流程笔记").click();await wait();
  assert.equal(writes,1);
  assert.equal(byText(modal,"复制摘录").disabled,false);
  byText(modal,"继续选择").click();
  assert.ok(checkStep(v,"check").checked);
  assert.equal(docs.get("A.md"),text);
});
