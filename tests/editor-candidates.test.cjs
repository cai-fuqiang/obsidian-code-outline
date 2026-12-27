const test=require("node:test"),assert=require("node:assert/strict");
const {api,undo}=require("./host.cjs"),{setup}=require("./reference-fixture.cjs");
const path="VFS-Call-Chain.md",doc=require("fs").readFileSync("examples/"+path,"utf8");
const nodes=api.parseEntries(doc).map(entry=>({entry,path})),get=id=>nodes.find(n=>n.entry.id==="co-"+id);
const source=get("dispatch"),existing=api.relations(source.entry.detail),id="123-test";
const inputs=existing.map(r=>({target:get(r.link.slice(5)),link:r.link,input:r}));
const batch={version:1,id,source:source.entry.ref.url,items:inputs.flatMap(r=>[{role:"definition",url:r.target.entry.ref.url},{role:"evidence",url:r.input.evidence.url}])};
const decode=data=>api.decodeCandidates("relation-"+id+".json",JSON.stringify({...batch,...data}));
const blank={...source,entry:{...source.entry,detail:""}};
test("strict versioned queue rejects extra data, noncanonical locations, invalid roles, ID mismatch and oversized batches",()=>{
 assert.equal(decode({}).items.length,6);
 for(const data of [{version:2},{id:"x"},{path:"/home/me"},{source:batch.source+"-L1732"},{source:batch.source.replace("1732","0")},{items:[]},{items:[{role:"command",url:batch.source}]},{items:[{...batch.items[0],body:"x"}]},{items:Array(66).fill(batch.items[0])}])assert.throws(()=>decode(data));
 assert.throws(()=>api.decodeCandidates("relation-x.json"," ".repeat(65537)),/拆批/);
});
test("review matches only exact revisions and ranges, never infers by name",()=>{
 const r=decode({}).items[0].ref;
 assert.deepEqual(api.candidateNodes(nodes,r,"function"),[get("ext4")]);
 assert.deepEqual(api.candidateNodes(nodes,{...r,sha:"b".repeat(40),url:r.url.replace(r.sha,"b".repeat(40))},"function"),[]);
 assert.deepEqual(api.candidateNodes(nodes,api.parseRef(r.url.split("#")[0]+"#L1788"),"function"),[get("ext4")]);
});
test("preview is atomic, exact redelivery is a no-op, conflicting evidence and direct calls block writes",()=>{
 const first=api.reviewRelations(blank,inputs.slice(0,2));
 assert.equal(api.relations(first.detail).length,2);
 assert.equal(api.reviewRelations(source,inputs).detail,source.entry.detail);
 assert.throws(()=>api.reviewRelations({...blank,entry:{...blank.entry,target:"#^co-ext4"}},inputs),/直接/);
 assert.throws(()=>api.reviewRelations(source,[{...inputs[0],input:{...existing[0],evidence:existing[1].evidence}}]),/冲突/);
 assert.throws(()=>api.reviewRelations(blank,[inputs[0],{...inputs[1],input:{...existing[1],condition:""}}]));
 assert.equal(blank.entry.detail,"");
 const pending={...inputs[2],input:{...existing[2],kind:"待确认",evidence:undefined}};
 const withPending=api.reviewRelations(blank,[...inputs.slice(0,2),pending]).detail;
 const current={...blank,entry:{...blank.entry,detail:withPending}};
 assert.equal(api.reviewRelations(current,[inputs[2]]).detail,source.entry.detail);
});
test("two decisions form one undo step, stale target and duplicate windows refuse writes",async t=>{
 const {open,p}=setup(t),raw=doc.replace(/^    <!-- co-relation .* --> L1732 .*\n/gm,"");
 const v=open(path,raw),snapshot=await p.index.refresh(v);
 const source=snapshot.nodes.find(n=>n.entry.id==="co-dispatch");
 const result=api.reviewRelations(source,inputs.slice(0,2));
 assert(p.writeCandidates(v,source,result.detail));
 assert.equal((v.state.doc.toString().match(/L1732 条件实现/g)||[]).length,2);
 assert(undo(v));assert.equal(v.state.doc.toString(),raw);
 open(path,doc);assert((await p.index.refresh()).failed.includes(path));
 const stale={...get("ext4"),entry:{...get("ext4").entry,title:"different"}};
 assert.throws(()=>api.reviewedNode(new api.ReferenceCatalog({},nodes),stale),/变化/);
});

const fs=require("node:fs"),os=require("node:os"),{wait,byText}=require("./reference-fixture.cjs");
async function until(ready){
 const deadline=Date.now()+3000;
 while(!ready()){
   if(Date.now()>deadline)assert.fail("Timed out waiting for "+ready);
   await wait(10);
 }
}
function queue(t,p){
 const dir=fs.mkdtempSync(os.tmpdir()+"/review-"),file=dir+"/relation-"+id+".json";
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 p.bridge.folder=dir;
 fs.writeFileSync(file,JSON.stringify(batch));return file;
}
test("queue keeps partial receipts and ignores completed IDs even after undo, stale writers cannot replace them",async t=>{
 const {p}=setup(t),file=queue(t,p);
 const [a]=await p.bridge.candidateBatches(),[b]=await p.bridge.candidateBatches();
 const results=["条件实现","已配对","","","",""];
 const partial={batch:a.receipt.batch,state:api.deliveryState(results),results};
 assert.equal(partial.state,"部分完成");
 await a.save(partial);await assert.rejects(b.save(partial),/变化/);
 const [next]=await p.bridge.candidateBatches();assert.deepEqual(next.receipt,partial);
 const done=results.map(r=>r||"忽略");
 await next.save({...partial,results:done,state:api.deliveryState(done)});
 assert.deepEqual(await p.bridge.candidateBatches(),[]);
 fs.writeFileSync(file,JSON.stringify({...batch,items:batch.items.slice(0,2)}));
 assert.deepEqual(await p.bridge.candidateBatches(),[]);
 assert.match(require("./host.cjs").warnings.at(-1),/冲突/);
});
test("interrupted writes can acknowledge exact records only, with no edit or source fetch",async t=>{
 const {p,open}=setup(t),v=open(path,doc),file=queue(t,p);
 const [delivery]=await p.bridge.candidateBatches();
 await delivery.save({...delivery.receipt,state:"冲突",writing:{key:api.nodeKey(source),records:await Promise.all(existing.map(e=>api.fingerprint(e.raw))),results:batch.items.map(()=>"已处理")}});
 p.commands.find(c=>c.id==="review-candidates").callback();
 const recover=()=>byText(document.querySelector(".co-review"),"仅补回执");
 await until(recover);recover().click();
 await until(()=>document.querySelector(".co-review").textContent.includes("没有待审核"));
 assert.equal(JSON.parse(fs.readFileSync(file+".ack")).state,"已处理");
 assert(!undo(v));assert.equal(v.state.doc.toString(),doc);
});
test("unmapped internal locations cannot fall through to public source requests",async()=>{
 const local=url=>url.replace("https://github.com/","co-git://");
 const data=decode({source:local(batch.source),items:batch.items.map(i=>({...i,url:local(i.url)}))});
 let calls=0;
 const store=new api.SourceStore(async()=>{calls++;return "not expected"});
 for(const {ref} of data.items)await assert.rejects(store.get(ref),/内部仓库/);
 assert.equal(calls,0);
});
test("target deletion during review blocks the whole transaction without losing the draft",async t=>{
 const {p,open}=setup(t),raw=doc.replace(/^    <!-- co-relation .* --> L1732 .*\n/gm,"");
 const v=open(path,raw);queue(t,p);
 p.store.get=async()=>Array(5000).fill(".lookup = fn");
 p.commands.find(c=>c.id==="review-candidates").callback();await until(()=>document.querySelector(".co-review-row"));
 const root=document.querySelector(".co-review"),row=root.querySelector(".co-review-row");
 const change=(selector,value)=>{
   const el=row.querySelector(selector);el.value=value;el.dispatchEvent(new window.Event("change",{bubbles:true}));
 };
 change(".co-decision","确认条件实现");change(".co-evidence","1");
 row.querySelector("input[type=checkbox]").click();
 const input=row.querySelector("input[type=text]");input.value="ext4";input.dispatchEvent(new window.Event("input",{bubbles:true}));
 byText(root,"预览差异").click();await until(()=>!byText(root,"保存所选").disabled);
 const at=raw.indexOf(" ^co-ext4\n");v.dispatch({changes:{from:at,to:at+9,insert:" ^co-gone"}});
 const before=v.state.doc.toString();byText(root,"保存所选").click();await until(()=>!byText(root,"预览差异").disabled);
 assert.equal(v.state.doc.toString(),before);assert.equal(input.value,"ext4");assert.match(root.querySelector(".co-parent-help").textContent,/删除|变化/);
});
