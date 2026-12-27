// Run with node tests/vault-performance.cjs. Synthetic vault, real parser and
// link resolution pipeline. Timings are diagnostic, not portable thresholds.
const assert=require("node:assert/strict");
const {api}=require("./host.cjs");
const base="https://github.com/fixture/linux/blob/"+"a".repeat(40)+"/fs/namei.c#L";
const count=1000;
const files=Array.from({length:count},(_,i)=>({path:"Note"+i+".md",stat:{mtime:1,size:1000},i}));
const byPath=new Map(files.map(f=>[f.path,f]));
let reads=0;
const index=new api.VaultIndex({workspace:{},vault:{
  getMarkdownFiles:()=>files,
  cachedRead:async({i})=>{
    reads++;
    return ["- [fn"+i+"()]("+base+"1-L99) <!-- co-type function --> ^co-root",
      "  - [walk()]("+base+"2) <!-- co-type call --> [[Note"+((i+1)%count)+"#^co-root|函数定义]] ^co-call",
      ...Array.from({length:8},(_,n)=>"  - [step"+n+"]("+base+(n+3)+") ^co-id"+n)].join("\n");
  }
},metadataCache:{getFirstLinkpathDest:name=>byPath.get(name+".md")}});
async function run(){
  for(const phase of ["cold","cached","one change"]){
    if(phase==="one change")files[10].stat.mtime++;
    const start=performance.now(),before=reads;
    const snapshot=await index.refresh(),{nodes,links,failed}=snapshot;
    const elapsed=performance.now()-start;
    assert.equal(nodes.length,count*10);assert.equal(links.length,count);
    assert.ok(!failed.length&&links.every(l=>l.node));assert.equal(reads-before,phase==="cold"?count:phase==="cached"?0:1);
    const beforeExpand=reads,model=new api.CallTree(new api.ReferenceCatalog({},nodes),snapshot);
    const rows=model.children(model.root(nodes[0],"out"));
    const expanded=rows.length+model.children(rows[0]).length;
    assert.equal(beforeExpand,reads);assert.equal(expanded,2);
    const query=performance.now();
    assert.equal(api.searchNodes(nodes,"fn987() namei.c").length,1);
    console.log({beforeExpand,afterExpand:reads,visible:rows.length,expanded,phase,notes:count,nodes:nodes.length,reads:reads-before,indexMs:+elapsed.toFixed(1),searchMs:+(performance.now()-query).toFixed(1)});
  }
}
run().catch(e=>{console.error(e);process.exitCode=1});
