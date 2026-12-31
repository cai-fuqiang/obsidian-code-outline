const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {api:a}=require('./host.cjs');
const path="VFS-Call-Chain.md",read=p=>fs.readFileSync((p==="VFS-Call-Chain.md"||p==="VFS-Summary.md"?"tests/fixtures/mixed-vfs/":"examples/")+p,"utf8");
const md=read(path),summary=read("VFS-Summary.md"),walk=read("VFS-Path-Walk.md");
const catalog=(doc=md)=>new a.ReferenceCatalog({},a.indexedEntries(path,doc));
const root={type:"tree",id:"co-lookup",path},meta={title:"Test",intro:"",shareId:a.publicId()};
const store=new a.SourceStore(async()=>Array.from({length:2600},(_,i)=>"line "+(i+1)).join("\n"));
const generate=(data,c,registry=a.emptyRegistry())=>a.generate(data,meta,registry,c,store);

test("VFS one, tree, deselection and field evidence retain exact union without private records",async()=>{
  const c=catalog(),s=a.selectRecords(root,c,md);
  assert.equal(a.selectRecords({...root,type:"single"},c,md).rows.length,1);
  assert.equal(s.rows.length,6);
  s.rows[1].selected=false;
  const p=await generate(s,c),x=p.article;
  assert.equal(x.nodes.length,5);assert.equal(x.sources.length,1);
  assert.deepEqual(x.sources[0].segments,[{start:1656,lines:Array.from({length:47},(_,i)=>"line "+(1656+i))}]);
  assert.match(p.warnings.join(""),/源码仍包含/);
  assert.equal(x.nodes[2].status,"有疑问");assert.equal(x.nodes[2].evidence[0].line,1678);
  assert.equal(x.nodes[2].evidence[0].target,undefined);
  assert.doesNotMatch(JSON.stringify(x)+a.shareHTML(x),/记录父目录和默认状态|每个目录项各有|co-parent-check|VFS-Call-Chain|line 1703/);
  assert.equal(read(path),md);
});

test("summary preserves scene, repeated occurrence identity, independent explanations and reorder",async()=>{
  const c=catalog(),choose=(doc,old)=>a.selectRecords(a.flowOrigin("Summary.md",a.parseReferences(doc)[0]),c,doc,old);
  const first=choose(summary),registry=a.emptyRegistry();
  const {article:x}=await generate(first,c,registry);
  assert.deepEqual(x.steps.map(s=>s.depth),[0,1,2,2,2]);assert.equal(x.steps.filter(s=>s.context).length,3);
  assert.match(x.scene,/RCU/);assert.doesNotMatch(JSON.stringify(x),/初始化查找状态/);
  const extra="- [[VFS-Call-Chain#^co-valid|返回]] <!-- co-step id=more -->\n  > 再读一次。\n";
  const more=choose(summary.replace("<!-- /co-ref -->",extra+"<!-- /co-ref -->"));
  const next=choose(summary.replace("- [[VFS-Call",extra+"- [[VFS-Call"),a.shareBindings(more.rows));
  assert.equal(next.rows[0].stepId,more.rows[5].stepId);
  const y=(await generate(next,c,registry)).article;
  assert.equal(y.steps[0].nodeId,x.steps[4].nodeId);assert.notEqual(y.steps[0].stepId,y.steps.at(-1).stepId);
  assert.equal(y.nodes.length,5);
});

test("line annotations belong only to selected records, ranges never bridge gaps",async()=>{
  const c=catalog(walk),s=a.selectRecords({...root,id:"co-1011"},c,walk);
  assert.equal((await generate(s,c)).article.nodes[1].lines[0][0],1671);
  s.rows[1].selected=false;assert.doesNotMatch(JSON.stringify((await generate(s,c)).article),/调用方才会继续走/);
  assert.deepEqual(a.union([{start:6,end:8},{start:2,end:4},{start:1,end:2}]),[{start:1,end:4},{start:6,end:8}]);
});

test("basket is explicit, missing, duplicate, offline, range and sensitive fields fail closed",async()=>{
  const c=catalog(),basket=new a.Excerpt([c.locate(path,"co-lookup"),c.locate(path,"co-walk")]);
  const o={type:"basket",choices:basket.review(c).map(r=>r.item)},s=a.selectRecords(o,c);
  assert.equal((await generate(s,c)).article.nodes.length,2);assert.equal(basket.size,2);
  for(const broken of [catalog(""),catalog(md+"\n"+md)])await assert.rejects(generate(a.selectRecords(o,broken),broken));
  for(const loader of [async()=>{throw Error("offline")},async()=>"small"])
    await assert.rejects(a.generate(s,meta,a.emptyRegistry(),c,new a.SourceStore(loader)),/lookup_fast/);
  for(const value of ["/Users/alice/secret","C:\\private\\repo","ghp_12345678abc","token=supersecret"]){
    await assert.rejects(a.generate(s,{...meta,intro:value},a.emptyRegistry(),c,store),/凭证/);
  }
  const {article}=await a.generate(s,{...meta,intro:"![[Private.png]] [[Private#^secret|说明]] <!-- PRIVATE --> [click](javascript:PRIVATE) %%PRIVATE%%"},a.emptyRegistry(),c,store);
  assert.doesNotMatch(JSON.stringify(article),/private|javascript:|#\^/i);
});

test("standalone reader treats source as text, rejects stale source, navigates to a line",async t=>{
  const c=catalog(),s=a.selectRecords(root,c,md);
  const {article}=await generate(s,c);
  article.sources[0].segments[0].lines[0]='</script><script>window.leak=true</script>';
  article.nodes[0].detail='**说明**\n\n![image](https://invalid.example/) [x](javascript:alert(1))';
  const html=a.shareHTML(article),{JSDOM}=require("jsdom");
  const dom=new JSDOM(html,{url:"file:///test.html",runScripts:"dangerously",beforeParse(win){
    win.matchMedia=()=>({matches:false});
  }});
  t.after(()=>dom.window.close());
  const w=dom.window,d=w.document;
  assert.equal(d.querySelector(".item.current .name"),d.querySelector(".name"));
  assert.equal(w.leak,undefined);assert.equal(d.querySelectorAll('img,a[href^="javascript"]').length,0);
  assert.match(d.querySelector(".row code").textContent,/window.leak/);
  assert.equal(d.querySelector("details strong").textContent,"说明");
  d.querySelectorAll(".name")[5].click();
  await new Promise(r=>setTimeout(r,30));
  d.querySelector('[aria-label="定位 L1683"]').click();
  await new Promise(r=>setTimeout(r,30));
  assert.equal(d.querySelector(".item.current .name"),d.querySelectorAll(".name")[5]);
  assert.match(w.location.hash,/line=1683/);assert.equal(d.querySelector(".target .number").textContent,"1683");
  w.location.hash=w.location.hash.replace(/source=[^&]+/,"source=old");
  await new Promise(r=>setTimeout(r,30));
  assert.match(d.querySelector(".error").textContent,/版本已变化/);
});

test("exclusive save keeps existing bytes on collision and cancellation",async t=>{
  const dir=fs.mkdtempSync(require("node:os").tmpdir()+"/co-save-");
  t.after(()=>fs.rmSync(dir,{recursive:true}));
  assert.throws(()=>a.htmlName("../outside.html"));
  for(const code of [0,10,31])assert.throws(()=>a.htmlName("a"+String.fromCharCode(code)+"b"));
  await a.writeNew(dir,"page","old",()=>{});
  await assert.rejects(a.writeNew(dir,"page.html","new",()=>{}),/同名/);
  await assert.rejects(a.writeNew(dir,"cancel","cancel",()=>{throw Error("cancel")}));
  assert.deepEqual(fs.readdirSync(dir),["page.html"]);assert.equal(fs.readFileSync(dir+"/page.html","utf8"),"old");
});

test("cross-note call cycle is finite, only explicit targets resolve, same path across commits stays distinct",async()=>{
  const {ref}=require("./reference-fixture.cjs");
  const make=(id,other,sha)=>[
    "- [fn]("+ref("1-L4",sha)+") <!-- co-type function --> ^co-"+id,
    "  - [call]("+ref("2",sha)+") <!-- co-type call --> [["+other+"#^co-"+other+"|函数定义]] ^co-use"
  ].join("\n");
  const nodes=[...a.indexedEntries("A.md",make("A","B","a")),...a.indexedEntries("B.md",make("B","A","b"))];
  const c=new a.ReferenceCatalog({},nodes);
  const basket=new a.Excerpt(nodes),o={type:"basket",choices:basket.review(c).map(r=>r.item)};
  const s=a.selectRecords(o,c),calls=[];
  const loader=new a.SourceStore(async url=>{calls.push(url);return "A\nB\nC\nD"});
  const {article:x}=await a.generate(s,meta,a.emptyRegistry(),c,loader);
  assert.equal(x.nodes[1].call,x.nodes[2].nodeId);assert.equal(x.nodes[3].call,x.nodes[0].nodeId);
  assert.equal(calls.length,2);assert.equal(x.sources.length,2);
  s.rows[2].selected=false;
  assert.equal((await generate(s,c)).article.nodes[1].call,"");
});

test("local mapping gets separate warning and a private source cannot be fetched publicly",async()=>{
  const c=catalog(),s=a.selectRecords({...root,type:"single"},c,md);
  const local={get:async()=>Array(3000).fill("local"),local:{mapping:()=>({root:"/Users/alice/repo"})}};
  const preview=await a.generate(s,meta,a.emptyRegistry(),c,local);
  assert.equal(preview.local.length,1);assert.doesNotMatch(a.shareHTML(preview.article),/alice\/repo/);
  const privateDoc=md.replaceAll("https://github.com/","co-git://");
  const privateCatalog=catalog(privateDoc);
  await assert.rejects(generate(a.selectRecords(root,privateCatalog,privateDoc),privateCatalog),/未绑定/);
});

test("a segmented Rust class exports no source from the gap",async()=>{
  const text="- [Vm](https://github.com/o/r/blob/"+"a".repeat(40)+"/src/lib.rs#L1-L10) <!-- co-type class --> <!-- co-ranges 1-2,9-10 --> ^co-vm";
  const c=catalog(text),s=a.selectRecords({...root,id:"co-vm"},c,text);
  const {article}=await generate(s,c);
  assert.deepEqual(article.sources[0].segments,[{start:1,lines:["line 1","line 2"]},{start:9,lines:["line 9","line 10"]}]);
  assert.doesNotMatch(a.shareHTML(article),/line 5/);
});
