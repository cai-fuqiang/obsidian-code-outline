// node tests/share-example.cjs /path/to/adc21867/fs/namei.c /path/to/output
const fs=require("node:fs"),path=require("node:path"),{api:a}=require("./host.cjs");
const [input,dir,stage="B"]=process.argv.slice(2);
const source=fs.readFileSync(input,"utf8");
if(source.split("\n")[1682].trim()!=="return dentry;")throw Error("需要示例提交对应的 fs/namei.c");
const store=new a.SourceStore(async()=>source),registry=a.emptyRegistry();
const read=p=>fs.readFileSync((p==="VFS-Call-Chain.md"||p==="VFS-Summary.md"?"tests/fixtures/mixed-vfs/":"examples/")+p,"utf8");
const file="VFS-Call-Chain.md",md=read(file),flow=read("VFS-Summary.md"),walk=read("VFS-Path-Walk.md");
const archive="Code/linux/fs/namei.c.md";
const catalog=new a.ReferenceCatalog({},[...a.indexedEntries(file,md),...a.indexedEntries("Walk.md",walk),...a.indexedEntries(archive,read(archive))]);
const tree=(id,path=file)=>a.selectRecords({type:"tree",id,path},catalog,path===file?md:walk);
const summary=a.selectRecords(a.flowOrigin("Summary.md",a.parseReferences(flow)[0]),catalog,flow);
async function write(name,title,data){
  const p=await a.generate(data,{title,intro:"Linux VFS · 路径查找",shareId:a.publicId()},registry,catalog,store);
  const html=a.shareHTML(p.article);
  fs.writeFileSync(path.join(dir,stage+"-"+name+".html"),html);
  console.log(name,p.article.nodes.length,Buffer.byteLength(html));
}
(async()=>{
  const data=tree("co-lookup");data.rows[1].selected=false;
  if(stage==="A")return write("lookup","lookup_fast() · 分享范围预览",data);
  for(const title of ["缓存命中","缓存未命中"]){
    const name="Flows/linux/"+title+".md",text=read(name),[block]=a.parseReferences(text);
    await write(title,title,a.selectRecords(a.flowOrigin(name,block),catalog,text));
  }
  await write("VFS-Summary","缓存项通过验证后，函数在哪里返回？",summary);
  const calls=tree("co-path");calls.rows.push(...tree("co-walk").rows,...data.rows);
  await write("VFS-Calls","从路径分量到快速查找",calls);
  await write("VFS-Path-Walk","路径解析与行批注",tree("co-1001","Walk.md"));
})();
