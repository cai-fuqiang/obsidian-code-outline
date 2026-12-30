const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const {api}=require("./host.cjs");
function fixture(){
 const nodes=["Call-Chain","Structures"].flatMap(n=>{
  const path="VFS-"+n+".md";return api.parseEntries(fs.readFileSync("tests/fixtures/mixed-vfs/"+path,"utf8")).map(entry=>({entry,path}));
 });
 const get=id=>nodes.find(n=>n.entry.id==="co-"+id);
 const graph=()=>new api.StructureGraph(nodes,new api.ReferenceCatalog({},nodes));
 return {nodes,get,graph};
}
test("fields share a type card, membership is not embedding and self loops retain evidence",()=>{
 const {get,graph}=fixture(),g=graph(),root=get("dentry");
 assert.equal(g.card(get("dseq")),root);
 const v=g.visible(root,new Set([root]),"out");
 assert.deepEqual(v.edges.map(e=>e.record.kind),["保护","指针","指针"]);
 assert.equal(v.edges[1].to,root);assert.equal(v.edges[0].target,get("dparent"));
 assert.equal(g.visible(root,new Set([root]),"both","保护").edges.length,1);
});
test("four hops cross notes, stale versions, deleted edges and rebinding",()=>{
 const {get,nodes,graph}=fixture(),start=get("file"),all=new Set(nodes),g=graph();
 assert.equal(g.visible(start,all,"out").cards.size,5);
 assert.equal(g.visible(start,all,"both").edges.length,6);
 const d=get("dentry"),copy={...d,path:"other.md",entry:{...d.entry,ref:api.parseRef(d.entry.ref.url.replace(d.entry.ref.sha,"b".repeat(40)))}};
 nodes.push(copy);const field=get("path-dentry"),old=field.entry.detail;
 field.entry.detail=old.replace("VFS-Call-Chain","other");
 assert.equal(graph().visible(start,all,"out").cards.size,2);
 field.entry.detail="";assert.equal(graph().visible(start,all,"out").cards.size,2);
 field.entry.detail=old;assert.equal(graph().visible(start,all,"out").cards.size,5);
 field.entry.detail+="\n"+old.replace(/ · .+$/," · 第二个条件");
 const v=graph().visible(start,all,"out");assert.equal(v.cards.size,5);
 assert.equal(v.edges.filter(e=>e.target===d&&e.source===field).length,2);
});

test("field entry follows only that endpoint including direction within one card",()=>{
 const {get,graph}=fixture(),g=graph(),seq=get("dseq"),parent=get("dparent"),inode=get("dentry-d-inode");
 const show=(field,dir)=>g.visible(field,new Set([field]),dir).edges.map(e=>e.record.kind);
 assert.deepEqual(show(seq,"both"),["保护"]);assert.deepEqual(show(seq,"in"),[]);
 assert.deepEqual(show(parent,"in"),["保护"]);assert.deepEqual(show(parent,"out"),["指针"]);
 for(const id of ["file-f-path","path-dentry","dentry-d-inode","inode-i-sb"])
   assert.equal(g.visible(get(id),new Set([get(id)]),"out").cards.size,2);
 const both=g.visible(seq,new Set([seq,inode]),"out");assert.equal(both.edges.length,2);
 assert.equal(g.visible(seq,new Set([get("dentry")]),"out","",new Set([inode])).cards.size,1);
});
function connect(a,b,condition="测试依赖"){
 const link=(a.path===b.path?"":b.path.slice(0,-3))+"#^"+b.entry.id;
 a.entry.detail=api.editRelation(a,undefined,{link,target:b,input:{kind:"依赖",condition,line:a.entry.ref.start}});
}
test("diamond shares one target and either arm can collapse independently, including cycles",()=>{
 const {get,graph,nodes}=fixture(),a=get("file"),b=nodes.find(n=>n.path==="VFS-Structures.md"&&n.entry.id==="co-path"),c=get("inode"),d=get("super-block");
 connect(a,c);connect(b,d);connect(d,a);
 const g=graph(),open=new Set([a,b,c,d]),show=()=>g.visible(a,open,"out");
 assert.equal(show().edges.filter(e=>e.to===d).length,2);assert.equal(show().cards.get(d),2);
 for(const arm of [b,c]){
   open.delete(arm);assert(show().cards.has(d));assert.equal(show().edges.filter(e=>e.to===d).length,1);open.add(arm);
 }
 open.delete(b);open.delete(c);assert(!show().cards.has(d));assert.equal(show().cards.size,3);
});
test("siblings share a target, parallel conditions survive, same-name revisions stay separate",()=>{
 const {get,nodes,graph}=fixture(),a=get("dseq"),b=get("dparent"),d=get("inode");
 const copy={...d,path:"Other.md",entry:{...d.entry,ref:api.parseRef(d.entry.ref.url.replace(d.entry.ref.sha,"b".repeat(40)))}};
 nodes.push(copy);connect(a,d);connect(a,d,"另一条件");connect(b,d);connect(b,copy);
 const g=graph(),open=new Set([a,b]),show=()=>g.visible(a,open,"out","依赖");
 assert.equal(show().cards.size,3);assert.equal(show().edges.length,4);
 open.delete(a);assert.equal(show().cards.size,3);assert.equal(show().edges.length,2);
 open.delete(b);assert.equal(show().cards.size,1);
});
test("invalid edges report the actual endpoint failure and never bind to another commit",()=>{
 const {nodes,get,graph}=fixture(),n=get("inode"),old=n.entry.ref;
 n.entry.ref=api.parseRef(old.url.replace(old.sha,"b".repeat(40)));
 assert.match(graph().problems.join(" "),/目标.*提交/);
 n.entry.ref=old;n.duplicateId=true;assert.match(graph().problems.join(" "),/块 ID 重复/);
 nodes.splice(nodes.indexOf(n),1);assert.match(graph().problems.join(" "),/目标.*不存在/);
});
