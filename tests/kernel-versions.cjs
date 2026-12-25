// Optional integration check: node tests/kernel-versions.cjs /path/to/old-linux /path/to/new-linux
// Read immutable local Git sources. The generated note only exists in memory.
const assert=require("node:assert/strict"),{execFileSync}=require("node:child_process");
const {api}=require("./host.cjs");
function read(directory,path){
  const git=(...args)=>execFileSync("git",["-C",directory,...args],{encoding:"utf8"}).trimEnd();
  const sha=git("rev-parse","HEAD");
  const lines=git("show",sha+":"+path).split("\n");
  const ref=api.parseRef("https://github.com/fixture/linux/blob/"+sha+"/"+path+"#L1");
  return {ref,lines};
}
for(const path of ["fs/namei.c","fs/overlayfs/namei.c"]){
  const old=read(process.argv[2],path),next=read(process.argv[3],path);
  const {pairs,clean}=api.scanSource(old.lines,path);
  const entries=pairs.filter(p=>p.functionBody&&!p.uncertain).map((p,i)=>{
    const header=clean.slice(p.start-1,p.open.line).join(" ");
    const title=/\b([a-zA-Z_]\w*)\s*\(/.exec(header)?.[1]||"function";
    const url=api.migratedRef(old.ref,{start:p.start,end:p.close.line}).url;
    return "<!-- code-outline format=1 -->\n## "+title+"()\n- ["+title+"()]("+url+") test <!-- co-type function --> ^co-node-"+i;
  });
  const tree=new api.OutlineTree(entries.join("\n\n"));
  assert.equal(tree.nodes.length,entries.length);
  const rows=api.planFile(tree,old.ref,next.ref,old.lines,next.lines);
  const picks=rows.map(row=>({row,action:row.kind==="review"?"copy":row.choices.length?"share":"skip"}));
  const text=api.applyText(tree.text,api.applyFile(tree,picks,"next"));
  const nodes=api.parseEntries(text).map(entry=>({path:path+".md",entry}));
  const resolved=api.withReuse({nodes,failed:[]}).nodes.filter(n=>n.entry.ref.sha===next.ref.sha);
  assert.equal(resolved.length,picks.filter(p=>p.action!=="skip").length);
  for(const {entry,shared} of resolved){
    const row=rows.find(r=>r.target?.url===entry.ref.url);
    assert(row);
    if(shared)assert.deepEqual(api.snippet(next.lines,entry.ref),api.snippet(old.lines,row.entry.ref));
    else assert.equal(entry.status,"review");
  }
  const again=api.planFile(new api.OutlineTree(text),old.ref,next.ref,old.lines,next.lines);
  assert(!again.some(row=>row.choices.length));
  console.log(path,entries.length,Object.fromEntries(["same","shift","review","manual"].map(k=>[k,rows.filter(r=>r.kind===k).length])));
}
