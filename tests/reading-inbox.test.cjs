const {test}=require("node:test"),assert=require("node:assert/strict");
const {mkdtempSync,mkdirSync,writeFileSync,rmSync,readFileSync}=require("node:fs");
const {tmpdir}=require("node:os");
const {setup,wait,byText}=require("./reference-fixture.cjs");
const {api,warnings}=require("./host.cjs");

const hex=n=>n.toString(16).padStart(32,"0");
const url=n=>"co-git://test/kernel/blob/"+"a".repeat(40)+"/code.c#L"+n;
const source=["int f(void) {"," int x = 0;"," x++;"," return x;","}"];
const input=(el,value,event="input")=>{el.value=value;el.dispatchEvent(new window.Event(event,{bubbles:true}));};
async function until(ready){
  const end=Date.now()+4000;
  while(!ready()){
    if(Date.now()>end)assert.fail("Timed out waiting for "+ready+" · "+warnings.at(-1)+" · "+document.body.textContent.slice(-500));
    await wait(10);
  }
}
function fixture(t,status="finished"){
  const {p,docs}=setup(t);
  const dir=mkdtempSync(tmpdir()+"/reading-inbox-");
  const files=new api.ReadingFiles(hex(42),dir),id=hex(77),folder=files.path(id);
  t.after(()=>rmSync(dir,{force:true,recursive:true}));
  p.store.get=async()=>source;
  const json=(path,data)=>writeFileSync(path,JSON.stringify(data));
  mkdirSync(folder+"/items",{recursive:true});
  json(folder+"/round.json",{id,format:1,title:"一轮",status,createdAt:1,updatedAt:2});
  [2,3,2,4].forEach((n,i)=>{
    const key=hex(i+1);
    json(folder+"/items/"+key+".json",{id:key,roundId:id,seq:i+1,createdAt:1,updatedAt:2,kind:i?"note":"question",
      revision:1,start:n,end:n,url:i===3?undefined:url(n),reason:i===3?"工作树变化":undefined,file:"/tmp/code.c",withdrawn:false,
      text:["为什么是 0","加一","初始化","返回"][i]});
  });
  const original=new Map(docs);
  const open=()=>{
    const session=new api.ReadingSession(p.app,p.store,p.archives,files,()=>{});
    const modal=new api.ReadingInbox(p.app,session);
    modal.open();
    const root=modal.contentEl,find=text=>byText(root,text);
    const click=text=>{const b=find(text);assert.ok(b&&!b.disabled,text+" should be enabled");b.click();};
    const query=selector=>root.querySelector(selector);
    const show=async()=>{
      await until(()=>find("一轮"));click("一轮");
      await until(()=>query(".co-round-source")&&!query(".co-round-foot").textContent.includes("核对中"));
    };
    return {root,find,click,query,show,close:()=>modal.close(),flush:()=>modal.view.flush()};
  };
  return {p,open,files,folder,id,json,original,docs};
}

test("real inbox previews a merge, persists review edits across reopen, never restores authority, then writes only chosen IDs",async t=>{
  const {open,files,id,docs,original}=fixture(t);
  const page=open();
  await page.show();
  assert.equal(page.query("input:checked"),null);
  assert.ok(page.find("写入所选").disabled);
  page.click("按函数归组");
  assert.match(page.query(".co-round-group").textContent,/test\/kernel.*code.c.*f\(\)/);
  page.click("选中无冲突项");
  assert.deepEqual([...page.root.querySelectorAll("input:checked")].map(e=>e.ariaLabel),["选择第 2 条"]);
  page.click("取消全选");
  page.click("合并同一位置");
  await until(()=>page.find("拆开合并")&&page.query(".co-round-source"));
  input(page.query("textarea"),"归零后再累加");
  page.click("预览差异");
  await until(()=>!page.find("写入所选").disabled);
  assert.match(page.query(".co-round-preview").textContent,/归零后再累加/);
  assert.deepEqual(docs,original);
  page.close();
  const next=open();
  await next.show();
  assert.equal(next.query("textarea").value,"归零后再累加");
  assert.ok(next.find("写入所选").disabled);
  assert.deepEqual(docs,original);
  next.click("预览差异");
  await until(()=>!next.find("写入所选").disabled);
  next.query("input:checked").click();
  assert.ok(next.find("写入所选").disabled);
  next.query('[aria-label="选择第 1 条"]').click();
  next.click("预览差异");
  await until(()=>!next.find("写入所选").disabled);
  next.click("写入所选");
  await until(()=>next.query(".co-round-right")?.textContent.includes("已写入"));
  const data=await files.load(id);
  assert.deepEqual(Object.keys(data.receipts),[hex(1),hex(3)]);
  assert.equal(data.receipts[hex(1)].blockId,data.receipts[hex(3)].blockId);
  const text=docs.get(data.receipts[hex(1)].path);
  assert.match(text,/归零后再累加/);
  assert.doesNotMatch(text,/加一/);
  assert.equal(data.items[0].text,"为什么是 0");
  next.close();
});

test("read-only rounds, manual location review and an independent reading record",async t=>{
  const {open,docs,original}=fixture(t,"paused");
  const page=open();
  await page.show();
  assert.equal(page.find("预览差异"),undefined);
  assert.equal(page.query("textarea"),null);
  page.click("全部轮次");
  await until(()=>page.find("结束阅读"));
  page.click("结束阅读");
  page.click("确认结束");
  await until(()=>page.root.textContent.includes("已结束"));
  await page.show();
  page.root.querySelectorAll(".co-round-link")[3].click();
  input(page.query('[aria-label="源码永久链接"]'),url(4));
  page.click("核对源码");
  await until(()=>page.query(".co-round-source")&&page.find("忽略"));
  page.click("暂留");page.click("恢复待整理");page.click("忽略");
  await page.flush();
  assert.deepEqual(docs,original);
  page.click("预览阅读记录");
  await until(()=>page.find("新建阅读记录"));
  assert.match(page.query(".co-round-preview").textContent,/为什么是 0.*\n.*加一.*\n.*初始化.*\n.*返回/);
  assert.deepEqual(docs,original);
  page.click("新建阅读记录");
  await until(()=>docs.size===original.size+1);
  for(const [path,text] of original)assert.equal(docs.get(path),text);
  page.close();
});

test("old drafts are only read on demand, done rows cannot be imported, working rows require manual review",async t=>{
  const {open,files,docs,original,json}=fixture(t);
  mkdirSync(files.cache,{recursive:true});
  const file=files.cache+"/note-1.json.working";
  json(file,{id:"1",url:url(3),note:"旧稿"});
  json(files.cache+"/note-2.json.done",{id:"2",url:url(2),note:"完成"});
  const before=readFileSync(file,"utf8"),page=open();
  await until(()=>page.find("查看旧草稿"));
  assert.doesNotMatch(page.root.textContent,/需核对/);
  page.click("查看旧草稿");
  await until(()=>page.find("导入本机收件箱"));
  assert.ok(page.find("导入本机收件箱").disabled);
  assert.equal(page.root.querySelectorAll("input:disabled").length,1);
  page.query("input:enabled").click();page.click("导入本机收件箱");
  await until(()=>page.find("历史草稿"));
  page.click("历史草稿");
  await until(()=>page.find("已核对旧稿与笔记")&&page.find("选中无冲突项").disabled);
  assert.ok(page.query("input[type=checkbox]").disabled);
  assert.equal(readFileSync(file,"utf8"),before);
  assert.deepEqual(docs,original);
  page.close();
});

test("keyboard review persists filters, interrupted writes wait for manual review, no action edits Markdown before confirmation",async t=>{
  const {open,json,folder,docs,original}=fixture(t);
  json(folder+"/writing.json",[{path:"Code/Changed.md",digest:"unknown",receipts:{
    [hex(2)]:{path:"Code/Changed.md",revision:1,writtenAt:42,blockId:"co-changed"}
  }}]);
  const page=open();
  await page.show();
  const key=(el,key)=>el.dispatchEvent(new window.KeyboardEvent("keydown",{key,bubbles:true}));
  key(page.query('[aria-current="true"]'),"ArrowDown");
  assert.match(page.query(".co-round-right").textContent,/写入中断/);
  assert.ok(page.query('[aria-label="选择第 2 条"]').disabled);
  page.click("人工核对");page.click("已核对原文");
  await until(()=>page.query('[aria-label="选择第 2 条"]:enabled')&&page.query(".co-round-source"));
  assert.equal(page.query("input:checked"),null);
  key(page.query('[aria-current="true"]')," ");
  assert.ok(page.query('[aria-label="选择第 2 条"]').checked);
  input(page.query('[aria-label="筛选批注"]'),"疑问","change");
  input(page.query("input[type=search]"),"为什么");
  await page.flush();
  page.close();
  const next=open();
  await next.show();
  assert.equal(next.query("input[type=search]").value,"为什么");
  assert.equal(next.query('[aria-label="筛选批注"]').value,"疑问");
  assert.equal(next.root.querySelectorAll(".co-round-link").length,1);
  assert.deepEqual(docs,original);
  next.close();
});

test("diff shows original and changed Markdown, and editing a target or mode invalidates approval",async t=>{
  const {open,docs}=fixture(t);
  const file="Code/kernel/code.c.md",before="- [f()]("+url("1-L5")+") 旧注释 <!-- co-type function --> ^co-original";
  docs.set(file,before);docs.set("Other.md",before);
  const page=open();
  await page.show();
  page.root.querySelectorAll(".co-round-link")[1].click();
  input(page.query('[aria-label="目标笔记"]'),file,"change");
  await until(()=>page.query('[aria-label="写入方式"]'));
  input(page.query('[aria-label="写入方式"]'),"note","change");
  page.query('[aria-label="选择第 2 条"]').click();
  page.click("预览差异");
  await until(()=>!page.find("写入所选").disabled);
  assert.match(page.query(".co-round-remove").textContent,/旧注释/);
  assert.match(page.query(".co-round-add").textContent,/旧注释 · 加一/);
  page.click("返回整理");
  input(page.query('[aria-label="目标笔记"]'),"Other.md","change");
  await until(()=>page.query('[aria-label="写入方式"]'));
  assert.ok(page.find("写入所选").disabled);
  assert.equal(docs.get(file),before);assert.equal(docs.get("Other.md"),before);
  await page.flush();
  page.close();
});

test("merged selections stay checked and previewable without repeat merges or stacked notices",async t=>{
  const {open,docs,original,files,id}=fixture(t);
  const page=open();
  await page.show();
  const select=n=>page.query('[aria-label="选择第 '+n+' 条"]').click();
  const merge=page.find("合并所选");
  assert.ok(merge.disabled);
  select(2);
  assert.ok(merge.disabled);
  select(1);
  page.click("合并所选");
  assert.ok(merge.disabled);
  await until(()=>page.find("拆开合并")&&page.query("textarea:enabled"));
  assert.equal(page.root.querySelectorAll("input:checked").length,2);
  assert.match(page.query(".co-round-foot").textContent,/已合并为 1 组/);
  assert.match(page.query(".co-round-right").textContent,/预览差异/);
  input(page.query("textarea"),"核对计数器");
  const count=warnings.length;
  for(let i=0;i<6;i++)merge.click();
  assert.equal(warnings.length,count);
  assert.equal(page.query("textarea").value,"核对计数器");
  assert.ok(page.find("写入所选").disabled);
  page.click("预览差异");
  await until(()=>!page.find("写入所选").disabled);
  assert.match(page.query(".co-round-preview").textContent,/核对计数器/);
  assert.ok(merge.disabled);
  page.click("返回整理");
  select(3);
  assert.ok(merge.disabled);
  assert.match(merge.title,/拆开/);
  select(3);
  await page.flush();
  assert.deepEqual((await files.load(id)).progress.merges,[[hex(1),hex(2)]]);
  page.close();
  const next=open();
  await next.show();
  assert.ok(next.find("合并所选").disabled);
  assert.equal(next.query("textarea").value,"核对计数器");
  next.click("拆开合并");
  assert.equal(next.query("input:checked"),null);
  next.query('[aria-label="选择第 1 条"]').click();
  next.query('[aria-label="选择第 2 条"]').click();
  assert.ok(!next.find("合并所选").disabled);
  assert.deepEqual(docs,original);
  await next.flush();
  next.close();
});

test("merge controls explain incompatible versions and unreviewed legacy peers before clicking",async t=>{
  const {open,json,folder}=fixture(t);
  for(const n of [2,3]){
    const file=folder+"/items/"+hex(n)+".json";
    const item=JSON.parse(readFileSync(file,"utf8"));
    if(n===2)item.url=url(3).replace("a".repeat(40),"b".repeat(40));
    else item.needsReview=true;
    json(file,item);
  }
  const page=open();
  await page.show();
  const same=page.find("合并同一位置");
  assert.ok(same.disabled);
  assert.match(same.title,/核对旧稿/);
  for(const n of [1,2])page.query('[aria-label="选择第 '+n+' 条"]').click();
  assert.ok(page.find("合并所选").disabled);
  assert.match(page.find("合并所选").title,/同一提交/);
  page.root.querySelectorAll(".co-round-link")[2].click();
  page.click("已核对旧稿与笔记");
  assert.ok(!page.find("合并同一位置").disabled);
  await page.flush();
  page.close();
});

test("review a merged function, return, reload and write the reviewed fields with the original receipts",async t=>{
  const {open,files,id,docs,original}=fixture(t);
  const page=open();await page.show();
  page.click("合并同一位置");
  await until(()=>page.find("拆开合并")&&page.query(".co-round-source"));
  page.click("审核节点");
  const form=()=>document.querySelector(".co-workbench");
  await until(form);
  const note=()=>form().querySelectorAll(".co-editor-fields input[type=text]")[1];
  assert.equal(form().querySelectorAll(".co-draft-name").length,1);
  input(note(),"归并后的函数说明");
  byText(form(),"返回").click();await page.flush();page.close();
  assert.deepEqual(docs,original);
  const next=open();await next.show();next.click("审核节点");
  await until(form);assert.equal(note().value,"归并后的函数说明");
  byText(form(),"预览差异").click();await until(()=>!byText(form(),"确认写入").disabled);
  assert.deepEqual(docs,original);
  byText(form(),"确认写入").click();await until(()=>!form());
  const data=await files.load(id),a=data.receipts[hex(1)],b=data.receipts[hex(3)];
  assert.equal(a.blockId,b.blockId);
  assert.equal(new api.OutlineTree(docs.get(a.path)).byId.get(a.blockId).entry.note,"归并后的函数说明");
  assert.deepEqual(data.progress.drafts,{});
  next.close();
});

test("save and exit persists even a pending-only line, resumes via draft box and requires explicit confirmation",async t=>{
  const {p,open,files,id,docs,original}=fixture(t),page=open();
  await page.show();page.click("选中无冲突项");page.click("审核节点");
  const form=()=>document.querySelector(".co-workbench"),q=s=>form()?.querySelector(s);
  await until(()=>q('[data-line="4"] .co-line-add'));
  q('[data-line="4"] .co-line-add').click();
  input(q(".co-line-input"),"还没");
  input(q(".co-line-input"),"还没写完");
  assert.match(q(".co-draft-save").textContent,/保存中/);
  byText(form(),"暂存并退出").click();
  await until(()=>!form()&&!page.root.isConnected);
  assert.deepEqual(docs,original);
  const progress=(await files.load(id)).progress;
  assert.deepEqual(Object.values(progress.drafts)[0].ops.map(o=>[o.type,o.line,o.draft]),[["pending",4,"还没写完"]]);
  const box=new api.DraftBox(p.app,p.store,p.archives,()=>new api.ReadingSession(p.app,p.store,p.archives,files,()=>{}),()=>{});
  box.open();await until(()=>byText(box.contentEl,"继续审核"));
  assert.match(box.contentEl.textContent,/1 条行批注待提交/);
  byText(box.contentEl,"继续审核").click();
  await until(()=>q(".co-line-input"));
  assert.equal(q(".co-line-input").value,"还没写完");
  byText(form(),"预览差异").click();await wait(30);
  assert.ok(byText(form(),"确认写入").hidden);
  assert.deepEqual(docs,original);
  input(q(".co-line-input"),"完成了");
  byText(form(),"保存批注").click();
  await until(()=>q(".co-draft-save").textContent==="已暂存");
  byText(form(),"预览差异").click();await until(()=>!byText(form(),"确认写入").disabled);
  byText(form(),"确认写入").click();await until(()=>!form());
  const data=await files.load(id);
  assert.deepEqual(data.progress.drafts,{});
  assert.match(docs.get(data.receipts[hex(2)].path),/完成了/);
  assert.doesNotMatch(docs.get(data.receipts[hex(2)].path),/还没写完/);
});

test("one click on an unchecked question opens the shared editor, scopes the preview and creates a nested child",async t=>{
  const {open,docs,original,files,id}=fixture(t),page=open();
  await page.show();
  page.query('[aria-label="选择第 2 条"]').click();
  page.query(".co-round-link").click();
  const form=()=>page.query(".co-single"),q=s=>form()?.querySelector(s);
  await until(()=>q('[aria-label="父节点"]')&&q('[data-line="2"]'));
  assert.equal(q('[aria-label="节点简注"]').value,"为什么是 0");
  assert.equal(q(".co-status-select").value,"question");
  input(q('[aria-label="节点标题"]'),"初值");
  input(q("textarea"),"**推理**\n\n第二段");
  byText(form(),"插入中间父节点").click();
  q('[data-line="3"] .co-preview-number').click();
  input(q('[aria-label="中间父级标题"]'),"初始化逻辑");
  byText(form(),"仅预览本条").click();
  await until(()=>!page.find("写入所选").disabled);
  assert.deepEqual(docs,original);
  assert.doesNotMatch(page.query(".co-round-preview").textContent,/加一/);
  page.click("写入所选");
  await until(()=>page.query(".co-round-right")?.textContent.includes("已写入"));
  const data=await files.load(id),receipt=data.receipts[hex(1)];
  assert.deepEqual(data.progress.selected,[hex(2)]);
  const node=new api.OutlineTree(docs.get(receipt.path)).byId.get(receipt.blockId);
  assert.equal(node.entry.title,"初值");
  assert.equal(node.entry.status,"question");
  assert.equal(node.entry.detail,"**推理**\n\n第二段");
  assert.equal(node.parent.entry.title,"初始化逻辑");
  assert.equal(node.parent.parent.entry.kind,"function");
  page.close();
});

test("50 cross-round revisions, one group preview and one confirmation archive 45 nodes under three shared parents",async t=>{
  const {open,docs,original,files,p,json}=fixture(t);
  const dir=files.root+"/v2";
  mkdirSync(dir+"/rounds",{recursive:true});
  p.store.get=async()=>["int f(void) {",...Array(18).fill(" check();"),"}"];
  const stamp={format:2,vaultId:files.id};
  for(let n=1;n<=3;n++){
    const id=hex(n);
    json(dir+"/rounds/"+id+".json",{...stamp,id,status:"finished",title:"轮次 "+n,createdAt:n,updatedAt:100+n});
  }
  for(let i=0;i<50;i++){
    const id=hex(100+i),roundId=hex(i%3+1),line=2+Math.floor(i/3),path="test"+i%3+".c";
    const link=url(line).replace("code.c",path);
    mkdirSync(dir+"/records/"+id,{recursive:true});
    const source={url:link,sha:"a".repeat(40),repo:"local:test/kernel",path,ranges:[{start:line,end:line}]};
    json(dir+"/records/"+id+"/1.json",{...stamp,id,roundId,seq:i+1,createdAt:1+i,savedAt:2+i,rev:1,
      form:"node",action:"save",intent:"child",visibility:"review",source:i<45?source:undefined,
      localHint:{file:"/tmp/"+path,start:line,end:line},content:{kind:"call",title:"检查 "+i,note:"测试",detail:"",status:"doing",important:false}});
  }
  const page=open();
  await until(()=>page.find("预览无冲突项 · 45 条")&&!page.find("预览无冲突项 · 45 条").disabled);
  page.click("预览无冲突项 · 45 条");
  await until(()=>page.find("确认写入 3 篇"));
  assert.deepEqual(docs,original);
  page.click("确认写入 3 篇");
  await until(()=>page.root.textContent.includes("已处理 · 45 条"));
  const receipts=require("node:fs").readdirSync(dir+"/receipts");
  assert.equal(receipts.length,3);
  for(const name of receipts){
    const r=JSON.parse(readFileSync(dir+"/receipts/"+name));
    const tree=new api.OutlineTree(docs.get(r.path));
    assert.equal(tree.nodes.length,16);
    assert.equal(new Set(tree.nodes.slice(1).map(n=>n.parent.entry.id)).size,1);
    assert.equal(new Set(Object.values(r.receipts).map(a=>a.blockId)).size,15);
  }
  page.close();
});

test("single review supplements an exact match and preserves the earlier line comment and block ID",async t=>{
  const {docs,open,files,id,p}=fixture(t);
  p.app.vault.process=async(file,apply)=>docs.set(file.path,apply(docs.get(file.path)));
  const path="Code/kernel/code.c.md";
  docs.set(path,[
    "- [f()]("+url("1-L5")+") <!-- co-type function --> ^co-original",
    "  - [初始化]("+url(2)+") 早期观察 <!-- co-type block --> ^co-first",
    "    - [L2]("+url(2)+") 💬 既有行批注"
  ].join("\n"));
  const page=open();
  await page.show();
  page.query(".co-round-link").click();
  const form=()=>page.query(".co-single");
  await until(()=>form()?.querySelector('[aria-label="节点简注"]')?.value==="早期观察 · 为什么是 0"&&
    form().querySelector('[aria-label="父节点"]')?.disabled&&!form().textContent.includes("正在核对位置"));
  input(form().querySelector("textarea"),"补充解释");
  byText(form(),"仅预览本条").click();
  await until(()=>!page.find("写入所选").disabled);
  page.click("写入所选");
  await until(()=>page.query(".co-round-right")?.textContent.includes("已写入"));
  const tree=new api.OutlineTree(docs.get(path)),n=tree.byId.get("co-first");
  assert.equal(tree.nodes.length,2);
  assert.equal(n.entry.detail,"补充解释");
  assert.equal(n.entry.lineNotes.get(2),"既有行批注");
  assert.equal((await files.load(id)).receipts[hex(1)].blockId,"co-first");
  page.close();
});

test("single preview after reopening a two-source workbench never writes or discards the other node or its pending line",async t=>{
  const {open,files,id,docs,original}=fixture(t),page=open();
  await page.show();
  for(const n of [1,2]){
    page.root.querySelectorAll(".co-round-link")[n-1].click();
    await until(()=>page.query('.co-single [aria-label="父节点"]'));
    input(page.query('.co-single [aria-label="节点标题"]'),"节点"+n);
    page.click("加入待写入");
    await until(()=>!page.query(".co-single")&&!page.root.inert);
  }
  page.click("审核节点");
  const form=()=>document.querySelector(".co-workbench"),q=s=>form()?.querySelector(s);
  const choose=async title=>{
    await until(()=>[...form()?.querySelectorAll(".co-draft-name")??[]].some(n=>n.textContent.includes(title)));
    [...form().querySelectorAll(".co-draft-name")].find(n=>n.textContent.includes(title)).click();
    await until(()=>q(".co-editor-fields input[type=text]")?.value===title);
  };
  await choose("节点1");
  input(q(".co-editor-fields textarea"),"A 工作台说明");
  await choose("节点2");
  input(q(".co-editor-fields textarea"),"B 工作台说明");
  await until(()=>q('[data-line="3"] .co-line-add'));
  q('[data-line="3"] .co-line-add').click();input(q(".co-line-input"),"B 未提交");
  byText(form(),"暂存并退出").click();
  await until(()=>!form()&&!page.root.isConnected);
  const next=open();await next.show();
  next.query(".co-round-link").click();
  await until(()=>next.query('.co-single [aria-label="父节点"]'));
  input(next.query('.co-single [aria-label="节点标题"]'),"重新编辑 A");
  next.click("仅预览本条");
  await until(form);
  assert.doesNotMatch(form().textContent,/节点2|B 工作台说明|B 未提交/);
  byText(form(),"预览差异").click();
  await until(()=>!byText(form(),"确认写入").disabled);
  assert.deepEqual(docs,original);
  byText(form(),"确认写入").click();await until(()=>!form());
  const data=await files.load(id),receipt=data.receipts[hex(1)];
  assert.deepEqual(Object.keys(data.receipts),[hex(1)]);
  assert.deepEqual(data.progress.selected,[hex(2)]);
  assert.match(docs.get(receipt.path),/A 工作台说明/);
  assert.doesNotMatch(docs.get(receipt.path),/节点2|B 未提交|B 工作台说明/);
  assert.match(JSON.stringify(data.progress.drafts),/B 未提交/);
  assert.match(JSON.stringify(data.progress.drafts),/B 工作台说明/);
  next.close();
});

function quickQuestions(ctx){
  const {files,json}=ctx,dir=files.root+"/v2",roundId=hex(70),stamp={format:2,vaultId:files.id};
  mkdirSync(dir+"/rounds",{recursive:true});
  json(dir+"/rounds/"+roundId+".json",{...stamp,id:roundId,status:"finished",title:"问题",createdAt:1,updatedAt:5});
  for(const n of [2,3]){
    const id=hex(n);
    mkdirSync(dir+"/records/"+id,{recursive:true});
    json(dir+"/records/"+id+"/1.json",{...stamp,id,roundId,seq:n,createdAt:n,savedAt:n,rev:1,
      form:"quick",action:"save",intent:"decide",visibility:"review",
      source:{url:url(n),sha:"a".repeat(40),repo:"local:test/kernel",path:"code.c",ranges:[{start:n,end:n}]},
      localHint:{file:"/tmp/code.c",start:n,end:n},content:{kind:"",title:"",note:"疑问"+n,detail:"",status:"question",important:false}});
  }
  return dir;
}

test("opening, navigating and leaving quick questions never adopts suggestions or changes the safe count",async t=>{
  const ctx=fixture(t),dir=quickQuestions(ctx),page=ctx.open();
  await until(()=>page.find("预览无冲突项 · 0 条"));
  page.query(".co-round-link").click();
  await until(()=>page.query('.co-single [aria-label="父节点"]'));
  page.click("下一条");
  await until(()=>page.query(".co-single-raw")?.textContent.includes("疑问3")&&page.query('.co-single [aria-label="父节点"]'));
  page.click("‹ 返回待审");
  await until(()=>!page.query(".co-single")&&!page.root.inert);
  await page.flush();
  const state=()=>JSON.parse(readFileSync(dir+"/review/queue.json"));
  for(const id of [hex(2),hex(3)])assert.deepEqual(state().edits[id],{revision:1});
  assert.deepEqual(state().selected,[]);
  page.query(".co-round-link").click();
  await until(()=>page.query('.co-single [aria-label="父节点"]'));
  input(page.query(".co-single textarea"),"修改后保留正文");
  page.click("‹ 返回待审");
  await until(()=>!page.query(".co-single")&&!page.root.inert);
  await page.flush();
  assert.equal(state().edits[hex(2)].node.detail,"修改后保留正文");
  assert.equal(state().edits[hex(2)].adopted,false);
  assert.deepEqual(state().selected,[]);
  await until(()=>page.find("预览无冲突项 · 0 条"));
  page.close();
});

test("identical supplement retains an unset status and acknowledges without any Markdown write",async t=>{
  const ctx=fixture(t),dir=quickQuestions(ctx),{docs,p,open}=ctx;
  const path="Code/kernel/code.c.md",before=[
    "- [f()]("+url("1-L5")+") <!-- co-type function --> ^co-original",
    "  - [初始化]("+url(2)+") 疑问2 <!-- co-type block --> ^co-first"
  ].join("\n");
  docs.set(path,before);
  let writes=0;
  p.app.vault.process=async()=>{writes++;throw Error("no rewrite expected");};
  const page=open();
  await until(()=>page.find("预览无冲突项 · 0 条"));
  page.query(".co-round-link").click();
  await until(()=>page.query('.co-single [aria-label="父节点"]')?.disabled);
  assert.equal(page.query(".co-single .co-status-select").value,"");
  page.click("内容已存在，仅标记已核对");
  await until(()=>page.find("确认写入 1 篇"));
  assert.match(page.query(".co-round-preview").textContent,/内容一致/);
  page.click("确认写入 1 篇");
  await until(()=>page.root.textContent.includes("已处理 · 1 条"));
  assert.equal(writes,0);assert.equal(docs.get(path),before);
  const file=require("node:fs").readdirSync(dir+"/receipts")[0];
  assert.equal(JSON.parse(readFileSync(dir+"/receipts/"+file)).receipts[hex(2)].blockId,"co-first");
  page.close();
});

test("single review stacks two middle parents, restores them and matches actual Markdown, preserving long input",async t=>{
  const {open,files,id,docs}=fixture(t),page=open();await page.show();
  page.query(".co-round-link").click();
  const q=sel=>page.query(".co-single "+sel);
  await until(()=>q('[aria-label="父节点"]')&&q('[data-line="4"]'));
  input(q('[aria-label="节点标题"]'),"当前子项");
  const detail="**中文推理**\n\n"+"- 保留 Markdown 解释\n".repeat(70).trimEnd();
  input(q('textarea'),detail);
  for(const line of [3,4]){
    page.click("插入中间父节点");
    q('[data-line="'+line+'"] .co-preview-number').click();
    input(q('[aria-label="中间父级标题"]'),"中间层"+line);
  }
  assert.equal(q("textarea").value,detail);
  assert.equal(q(".co-plan-row [aria-current=true]").textContent.includes("当前子项"),true);
  const names=()=>[...page.root.querySelectorAll(".co-plan-row summary")].map(s=>s.children[1].textContent);
  assert.deepEqual(names(),["f()","中间层4","中间层3","当前子项"]);
  page.click("撤销层级");assert.deepEqual(names(),["f()","中间层3","当前子项"]);
  page.click("重做层级");const expected=names();assert.equal(expected.length,4);
  q('textarea').focus();q('textarea').setSelectionRange(10,18);
  page.click("逻辑块");
  assert.equal(document.activeElement,q('textarea'));
  assert.equal(q('textarea').selectionStart,10);
  assert.equal(q('textarea').selectionEnd,18);
  page.click("仅预览本条");
  await until(()=>!page.find("写入所选").disabled);page.click("写入所选");
  await until(()=>page.query(".co-round-right")?.textContent.includes("已写入"));
  const a=(await files.load(id)).receipts[hex(1)];
  const tree=new api.OutlineTree(docs.get(a.path));
  assert.deepEqual(tree.nodes.map(n=>n.entry.title),expected);
  assert.deepEqual(tree.nodes.map(n=>n.depth),[0,1,2,3]);
  assert.equal(tree.byId.get(a.blockId).entry.detail,detail);
  page.close();
});

test("continuous review keeps the list highlight on the same source as the editor",async t=>{
  const {open}=fixture(t),page=open();
  await page.show();
  page.query(".co-round-link").click();
  await until(()=>page.query('.co-single [aria-label="父节点"]'));
  page.click("下一条");
  await until(()=>page.query(".co-editor-header")?.textContent.includes("#2"));
  assert.match(page.query('.co-round-link[aria-current=true]').textContent,/#2/);
  assert.equal(page.root.querySelectorAll('.co-round-link[aria-current=true]').length,1);
  page.close();
});
