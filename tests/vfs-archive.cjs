const fs=require("node:fs");
const {api}=require("./host.cjs");
const path="Code/linux/fs/namei.c.md";
const names=[path,"Flows/linux/缓存命中.md","Flows/linux/缓存未命中.md","VFS-缓存查找.md"];
const mixed=fs.readFileSync("tests/fixtures/mixed-vfs/VFS-Call-Chain.md","utf8");
const files=new Map(names.map(n=>[n,fs.readFileSync("examples/"+n,"utf8")]));
const lines=Array(2500).fill("");
for(const [line,text] of Object.entries({
  1656:"int lookup_fast(void) {",1666:"  if (rcu) {",1689:"  }",1691:"  return dentry;",1702:"}",
  2036:"int walk_component(void) {",2049:"  lookup_fast();",2060:"}"
}))lines[line-1]=text;
const targets=api.parseEntries(files.get(path)).filter(e=>["co-fast-call","co-lookup"].includes(e.id));

// Use real indexing, archive analysis and writes with only the vault I/O in memory.
function vaultFixture(){
  const docs=new Map(files),leaves=[];
  const metadata=new Map();
  const file=path=>{
    if(!docs.has(path))return;
    if(!metadata.has(path))metadata.set(path,{path,extension:"md",stat:{mtime:1,size:docs.get(path).length}});
    return metadata.get(path);
  };
  const read=async f=>docs.get(f.path);
  const vault={getMarkdownFiles:()=>[...docs.keys()].map(file),getFileByPath:file,getAbstractFileByPath:file,
    cachedRead:read,read,createFolder:async()=>{},process:async(f,fn)=>{docs.set(f.path,fn(await read(f)));f.stat.mtime++;}};
  const app={vault,workspace:{getLeavesOfType:()=>leaves},metadataCache:{getFirstLinkpathDest:key=>file(key+".md")}};
  const index=new api.VaultIndex(app),store=new api.SourceStore(async()=>lines.join("\n"));
  const service=new api.ArchiveService(app,store,index,()=>new Set());
  return {app,index,service,docs,leaves};
}
module.exports={path,files,lines,mixed,targets,vaultFixture};
