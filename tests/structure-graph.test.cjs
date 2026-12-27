const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const {api}=require("./host.cjs");
function fixture(){
 const nodes=["Call-Chain","Structures"].flatMap(n=>{
  const path="VFS-"+n+".md";return api.parseEntries(fs.readFileSync("examples/"+path,"utf8")).map(entry=>({entry,path}));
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
