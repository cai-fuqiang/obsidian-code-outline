const test=require("node:test"),assert=require("node:assert/strict");
const {api}=require("./host.cjs"),{ref}=require("./reference-fixture.cjs");
const vfs=require("fs").readFileSync("tests/fixtures/mixed-vfs/VFS-Call-Chain.md","utf8");
const fn=(id,sha="a")=>"- [same()]("+ref("1-L99",sha)+") <!-- co-type function --> ^co-"+id;
const call=(id,to,line=2)=>"  - [same()]("+ref(line)+") <!-- co-type call --> "+(to?"[[#^co-"+to+"|函数定义]] ":"")+"^co-"+id;
function graph(doc=vfs,extra=[],failed=[]){
 const nodes=[...api.indexedEntries("V.md",doc),...extra];
 const g=new api.ReadingGraph({},{nodes,failed});
 const n=id=>g.catalog.locate("V.md","co-"+id);
 return {nodes,g,n};
}
test("VFS counts functions, retains both sites and stops at manual boundaries",()=>{
 const {g,n}=graph(),walk=n("walk"),lookup=n("lookup"),path=n("path");
 assert.equal(g.role(path),"推测入口");assert.equal(g.role(lookup),"被调用函数");
 assert.equal(g.info(walk).up,1);assert.equal(g.info(path).down,1);
 const search=g.trace(lookup).next();
 assert.deepEqual(search.groups.map(x=>x.root.entry.id),["co-path"]);
 assert.deepEqual(search.groups[0].routes.map(r=>r.edges.map(e=>e.site.entry.ref.start)),[[2415,2049],[2418,2049]]);
 const marks=new Set([walk]);
 const first=g.trace(lookup,marks).next();
 assert.equal(first.groups[0].root,walk);
 assert.equal(g.trace(lookup,marks,new Set([walk])).next().groups[0].root,path);
 assert.equal(g.trace(walk,marks).next().groups[0].routes[0].edges.length,0);
 marks.clear();assert.equal(g.role(walk,marks),"被调用函数");
 const changed=graph(vfs.replace("[[#^co-lookup|函数定义]]",""));
 assert.equal(changed.g.role(changed.n("lookup")),"未建立关系");
 assert.throws(()=>changed.g.verify(search.groups[0].routes[0]),/变化/);
});
test("conditional evidence, unconfirmed dispatch and ambiguous records",()=>{
 const {g,n}=graph(),dispatch=n("dispatch");
 const edge=g.targets.get(dispatch)[0];assert(edge.record.evidence);assert(edge.record.condition);
 const route=g.trace(edge.to).next().groups[0].routes[0];
 const pending=graph(vfs.replaceAll("条件实现 [[","待确认 [["));
 assert.equal(pending.g.role(pending.n("ext4")),"上游待核对");
 assert.throws(()=>pending.g.verify(route),/变化/);
 const duplicate=graph(vfs.replace(edge.record.raw,edge.record.raw+"\n    "+edge.record.raw));
 assert.throws(()=>duplicate.g.verify(route),/重复|变化/);
});
test("diamond, cycle and independent roots remain distinct even with identical names",()=>{
 const {g,n}=graph([fn("a"),call("ab","b"),call("ac","c"),fn("b"),call("bd","d"),fn("c"),call("cd","d"),fn("d"),call("dd","d"),fn("e"),call("ed","d")].join("\n"));
 const found=g.trace(n("d")).next();
 assert.deepEqual(found.groups.map(x=>[x.root.entry.id,x.routes.length]),[["co-e",1],["co-a",2]]);
 assert(found.cycle);assert.equal(g.trace(n("d"),new Set([n("a")])).next().groups[0].root,n("a"));
 const loop=graph([fn("a"),call("ab","b"),fn("b"),call("ba","a")].join("\n"));
 const result=loop.g.trace(loop.n("b")).next();assert(result.cycle);assert.equal(result.groups.length,0);
});
test("no inferred roots from standalone, shared, unresolved, cross SHA, incomplete or corrupt evidence",()=>{
 const {g,n}=graph([call("free","a").trim(),fn("a"),call("ab","b"),fn("b"),call("bc","c"),fn("c","b"),fn("d"),call("missing","zzz"),fn("f"),call("ff",""),fn("z")].join("\n"));
 assert.equal(g.role(n("a")),"上游待核对");assert.equal(g.info(n("a")).up,0);
 assert.equal(g.info(n("a")).sites[0].entry.id,"co-free");
 assert.equal(g.role(n("c")),"上游待核对");assert.equal(g.info(n("b")).down,0);
 assert.equal(g.role(n("z")),"未建立关系");assert.equal(g.info(n("f")).down,0);
 assert.match(g.info(n("missing")).issues.join(),/目标/);
 const incomplete=graph(vfs,[],["Lost.md"]);assert.equal(incomplete.g.role(incomplete.n("path")),"上游待核对");
 const shared={...n("a"),shared:{origin:n("a").entry.ref,root:"co-a"}};
 assert.match(g.role(shared),/共享/);
 const dup=graph([fn("a"),fn("a")].join("\n"));
 assert.match(dup.g.info(dup.nodes[0]).issues.join(),/重复/);
});
test("high fan-in and repeated diamonds stop mid expansion and resume without dropping sites",()=>{
 const branches=Array.from({length:2101},(_,i)=>call("i"+i,"b"));
 const {g,n}=graph([fn("a"),...branches,fn("b")].join("\n"));
 const scan=g.trace(n("b"));
 const first=scan.next();assert(first.partial);assert(first.groups.length===0);
 assert.equal(scan.next().groups[0].routes.length,10);
 assert.equal(scan.next().groups[0].routes.length,20);
 const doc=[];
 for(let i=0;i<6;i++)doc.push(fn("r"+i),call("l"+i,"a"+i),call("m"+i,"b"+i),fn("a"+i),call("y"+i,"r"+(i+1)),fn("b"+i),call("z"+i,"r"+(i+1)));
 const d=graph([...doc,fn("r6")].join("\n")),s=d.g.trace(d.n("r6"));
 let page=s.next();assert(page.partial);
 for(let i=0;i<10&&page.partial;i++)page=s.next();
 assert.equal(page.groups[0].routes.length,64);assert(!page.partial);
});
test("32-level continuation preserves a deep route, and a pure cycle needs no duplicate leaf root",()=>{
 const doc=[];
 for(let i=0;i<36;i++)doc.push(fn("n"+i),call("e"+i,"n"+(i+1)));
 const {g,n}=graph([...doc,fn("n36")].join("\n"));
 const s=g.trace(n("n36"));
 assert(s.next().partial);assert.equal(s.next().groups[0].routes[0].edges.length,36);
 const loop=graph([fn("leaf"),fn("a"),call("ab","b"),fn("b"),call("ba","a"),call("bc","leaf")].join("\n"));
 const rows=loop.g.sections().get("待核对或循环");
 assert.equal(rows.length,1);assert(!rows.includes(loop.n("leaf")));
});
test("same title and block across notes need an explicit link, shared copies and ordinary links add no edges",()=>{
 const extra=api.indexedEntries("B.md",fn("a"));
 const doc=[fn("a"),call("hit","a").replace("[[#","[[B#"),fn("x")+"\n",fn("y")].join("\n");
 const {g,n}=graph(doc,extra);
 assert.equal(g.info(n("a")).up,0);assert.equal(g.info(extra[0]).up,1);
 assert.equal(g.trace(extra[0]).next().groups[0].root,n("a"));
 assert.equal(g.info(n("y")).up,0);
 const shared={...n("a"),shared:{origin:n("a").entry.ref,root:"co-a"}};
 const other=graph(fn("x")+"\n[[#^co-a]]", [shared]);
 assert.equal(other.g.incoming.size,0);assert.equal(other.g.functions.length,1);
 const broken={...n("a"),entry:{...n("a").entry,unsafeMetadata:true}};
 const bad=new api.ReadingGraph({},{nodes:[broken,n("hit"),...extra],failed:[]});
 assert.equal(bad.info(extra[0]).up,0);assert.match(bad.info(extra[0]).issues.join(),/损坏/);
});
test("fan-out tree paginates and recognition rejects a newly introduced upstream or changed owner",()=>{
 const calls=Array.from({length:85},(_,i)=>call("site"+i,"b"));
 const doc=[fn("a"),...calls,fn("b")].join("\n");
 const {g,n}=graph(doc),root=g.tree.root(n("a"),"out");
 assert.equal(g.tree.group(root).total,85);assert.equal(g.tree.children(root,40).length,40);
 const route=g.trace(n("b")).next().groups[0].routes[0];
 assert.throws(()=>graph([fn("x"),call("up","a"),doc].join("\n")).g.verify(route),/变化/);
 assert.throws(()=>graph(doc.replace(fn("a"),fn("a")+"\n"+fn("z"))).g.verify(route),/归属/);
});
