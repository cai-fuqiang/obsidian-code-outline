const test=require("node:test"),assert=require("node:assert/strict");
const {api,undo}=require("./host.cjs"),{setup,wait,ref}=require("./reference-fixture.cjs");
const path="VFS-Call-Chain.md",doc=require("fs").readFileSync("tests/fixtures/mixed-vfs/"+path,"utf8");
function tree(text=doc){
 const nodes=api.parseEntries(text).map(entry=>({entry,path}));
 const catalog=new api.ReferenceCatalog({},nodes),get=id=>catalog.locate(path,"co-"+id);
 return {nodes,get,tree:new api.CallTree(catalog,{nodes,failed:[]})};
}
test("two paths retain distinct sites, stale targets disappear and unlinked calls stay unlinked",()=>{
 const {tree:t,get}=tree(),root=t.root(get("path"),"out");
 const branches=t.children(root);
 assert.deepEqual(branches.map(r=>r.edge.site.entry.ref.start),[2415,2418]);
 const [a,b]=branches.map(r=>t.children(r));
 assert.equal(a.length,1);assert.equal(a[0].node,get("lookup"));assert.notEqual(a[0].key,b[0].key);
 const stale=tree(doc.replace(" ^co-walk\n"," ^co-gone\n").replace(" ^co-ext4\n"," ^co-lost\n"));
 assert.equal(stale.tree.children(stale.tree.root(stale.get("lookup-slow"),"out")).length,2);
});
test("dispatch candidates are separate and one undo restores all edges",async t=>{
 const {p,open}=setup(t),view=open(path,doc);
 const read=()=>{const {tree:t,get}=tree(view.state.doc.toString());return t.children(t.root(get("lookup-slow"),"out"))};
 assert.equal(read().length,3);
 const at=doc.indexOf("条件实现 [[");
 view.dispatch({changes:{from:at,to:at+4,insert:"待确认"}});
 assert.equal(read().filter(r=>!r.pending).length,2);assert(undo(view));assert.equal(read().length,3);
});
test("cycles stop on ancestors only, diamond, standalone, duplicate titles across files and versions",()=>{
 const fn=id=>"- [same]("+ref("1-L99")+") <!-- co-type function --> ^co-"+id;
 const call=(id,to)=>"  - [call]("+ref(2)+") <!-- co-type call --> [[#^co-"+to+"|函数定义]] ^co-"+id;
 const {tree:t,get,nodes}=tree([fn("a"),call("ab","b"),call("ac","c"),fn("b"),call("bd","d"),fn("c"),call("cd","d"),fn("d"),call("dd","d"),call("da","a"),call("free","a").trim()].join("\n"));
 const root=t.root(get("a"),"out");
 for(const branch of t.children(root)){
  const [d]=t.children(branch);assert(!d.back);
  assert.deepEqual(t.children(d).map(r=>r.back),[d.key,root.key]);
 }
 assert.equal(t.children(t.root(get("a"),"in"))[1].node,get("free"));
 const other={path:"B.md",entry:api.parseEntries(fn("a").replace("a".repeat(40),"b".repeat(40)))[0]};
 nodes.push(other);get("free").entry.target="B#^co-a";
 const next=new api.CallTree(new api.ReferenceCatalog({},nodes),{nodes,failed:[]});
 assert.equal(next.children(next.root(get("free"),"out"))[0].node,other);
});
test("visible rows expand independently without refreshing the vault",async t=>{
 const {p,open}=setup(t),v=open(path,doc);
 p.overview(v,tree().get("path").entry);document.querySelector(".co-tree-tab").click();await wait();
 const rows=()=>[...document.querySelectorAll(".co-call-row")];
 assert.equal(rows().length,2);
 const click=i=>rows()[i].querySelector("button").click();
 click(0);click(2);assert.equal(rows().length,4);click(0);assert.equal(rows().length,3);
 assert.match(rows()[2].textContent,/2049/);assert.equal(v.state.doc.toString(),doc);
});
test("fan-out pages share a snapshot, and stale path identities cannot navigate",()=>{
 const marker="- [root]("+ref("1-L99")+") <!-- co-type function --> ^co-root";
 const calls=Array.from({length:60},(_,i)=>"  - [site]("+ref(i+2)+") <!-- co-type call --> [[#^co-root|函数定义]] ^co-i"+i);
 const {tree:t,get,nodes}=tree([marker,...calls].join("\n"));
 const root=t.root(get("root"),"out"),rows=t.children(root,40);
 assert.equal(t.group(root).total,60);assert.equal(rows.length,40);
 const changed=nodes.map(n=>n===get("i0")?{...n,entry:{...n.entry,target:""}}:n);
 const cat=new api.ReferenceCatalog({},changed);
 assert.throws(()=>api.verifyBranch(cat,rows[0]),/变化/);api.verifyBranch(cat,rows[1]);
});
test("catalog diagnoses duplicate, missing, possible move, ambiguous suffix, IO and divergent windows separately",async t=>{
 const {nodes,get}=tree(),n=get("ext4"),link="VFS-Call-Chain#^co-ext4";
 const cat=(ns,failed=[],conflicts=[])=>new api.ReferenceCatalog({},ns,failed,conflicts);
 assert.match(cat([{...n,duplicateId:true}]).missing(link,path),/块 ID 重复/);
 assert.match(cat([]).missing(link,path),/不存在/);
 const moved={...n,path:"new.md"};
 assert.throws(()=>cat([moved]).current(n),/可能已移动.*new.md/);
 assert.match(cat(["a","b"].map(x=>({...n,path:x+"/"+path}))).missing(link,"Topic.md"),/不唯一/);
 assert.match(cat([],[path]).missing(link,path),/读取失败/);
 const {p,open}=setup(t);open(path,doc);open(path,doc+"\n");
 const snap=await p.index.refresh();
 assert.match(cat(snap.nodes,snap.failed,snap.conflicts).missing(link,path),/窗口.*不一致/);
 assert(!cat([{...n,path:"new.md"}]).lookup(link,path));
});
test("a changed role or ambiguous relation cannot navigate even with identical URL and record",()=>{
 const {tree:t,get,nodes}=tree(),[branch]=t.children(t.root(get("lookup-slow"),"out"));
 for(const [n,patch,pattern] of [[get("ext4"),{kind:"block"},/角色|函数定义/],
   [get("dispatch"),{detail:get("dispatch").entry.detail+"\n"+branch.edge.record.raw},/重复|不唯一/],
   [get("dispatch"),{detail:""},/证据/]]){
   const changed=nodes.map(x=>x===n?{...x,entry:{...x.entry,...patch}}:x);
   assert.throws(()=>api.verifyBranch(new api.ReferenceCatalog({},changed),branch),pattern);
 }
});
