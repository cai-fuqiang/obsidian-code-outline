const {api,mount}=require("./host.cjs");
const ref=(range,sha="a",file="fs/dcache.c")=>"https://github.com/test/linux/blob/"+sha.repeat(40)+"/"+file+"#L"+range;
const source=["<!-- code-outline format=1 -->","## d_move",
  "- [d_move()]("+ref("1-L8")+") 移动 <!-- co-type function --> ^co-move",
  "  - [调用 __d_move()]("+ref(3)+") 原简注 <!-- co-type call --> [[Def#^co-def|函数定义]] ^co-call",
  "    <!-- co-detail -->","    手写内容","    <!-- /co-detail -->"].join("\n");
const def=["<!-- code-outline format=1 -->","## __d_move",
  "- [__d_move()]("+ref("9-L32")+") <!-- co-type function --> ^co-def",
  "  - [获取父目录锁]("+ref("12-L20")+") 加锁 <!-- co-type block --> ^co-lock",
  "    - [if (IS_ROOT(dentry))]("+ref("13-L15")+") 根目录 <!-- co-type flow --> ^co-check"].join("\n");
const link="[[Code/Caller#^co-call|调用位置]]";
const card=["<!-- co-ref card v=1 -->",link,"<!-- /co-ref -->"].join("\n");
const wait=(ms=25)=>new Promise(res=>setTimeout(res,ms));
const byText=(root,name)=>[...root.querySelectorAll("button")].find(b=>b.textContent===name);
function setup(t){
  const p=new api.Plugin(),leaves=[],events={},docs=new Map([["Code/Caller.md",source],["Def.md",def]]);
  const file=path=>docs.has(path)?{path,extension:"md",stat:{mtime:1,size:docs.get(path).length}}:null;
  p.app.vault={getAbstractFileByPath:file,createFolder:async()=>{},create:async(path,text)=>docs.set(path,text),getFileByPath:file,getMarkdownFiles:()=>[...docs.keys()].map(file),on:(type,cb)=>events[type]=cb,
    cachedRead:async f=>docs.get(f.path),read:async f=>docs.get(f.path)};
  p.app.workspace.getLeavesOfType=()=>leaves;
  p.app.metadataCache={getFirstLinkpathDest:name=>file(name)||file(name+".md")};
  p.onload();
  const open=(path,text=docs.get(path))=>{
    docs.set(path,text);
    const cm=mount(text,p.extension,path);
    const view={file:file(path),editor:{cm},getMode:()=>"source"};
    leaves.push({view});p.active=view;
    return cm;
  };
  t.after(()=>{p.onunload();for(const l of leaves)l.view.editor.cm.destroy();document.body.replaceChildren();});
  return {p,open,events,docs};
}
module.exports={ref,source,def,card,link,wait,byText,setup};
