// Optional offline walkthrough: node tests/kernel-access.cjs /path/to/linux
// Real HEAD sources, synthetic permalinks, in-memory notes and Obsidian host.
const assert=require("node:assert/strict"),{execFileSync}=require("node:child_process");
const {api,host,window,mount,tick,warnings}=require("./host.cjs");
const git=(...args)=>execFileSync("git",["-C",process.argv[2],...args],{encoding:"utf8"});
const sha=git("rev-parse","HEAD").trim();
const sources=new Map(),notes=new Map(),links=[];
const path=file=>"Code/linux/"+file+".md";
function archive(file,pattern,expected,member){
  if(!sources.has(file))sources.set(file,git("show",sha+":"+file).split("\n"));
  const lines=sources.get(file);
  for(let i=0;i<lines.length;i++){
    if(!pattern.test(lines[i]))continue;
    const ref=api.parseRef("https://github.com/fixture/linux/blob/"+sha+"/"+file+"#L"+(i+1));
    const a=api.inspectArchive(notes.get(path(file))||"",ref,lines);
    if((member?a.structure?.name:a.fn?.title)!==expected)continue;
    const saved=api.archiveEdit(a,{ref,title:"",note:"",detail:"",lineNotes:new Map(),parentId:""},{member,parent:a.parents[0]?.id});
    notes.set(path(file),saved.text);
    console.log(expected,member||"",file,"L"+(i+1));
    return {path:path(file),id:saved.entry.id,line:i+1,qualified:member&&expected+"."+member};
  }
  throw Error("No source match: "+file+" "+expected);
}
const dseq=archive("include/linux/dcache.h",/\bd_seq\s*;/,"dentry","d_seq");
const seq=archive("fs/namei.c",/\bseq\s*,\s*next_seq/,"nameidata","seq");
const upper=archive("fs/overlayfs/ovl_entry.h",/\*__upperdentry\s*;/,"ovl_inode","__upperdentry");
const check=archive("fs/namei.c",/read_seqcount_retry\(&parent->d_seq/,"lookup_fast()");
links.push([check,dseq,"parent","校验"],[check,seq,"nd","读取"]);
links.push([archive("fs/dcache.c",/raw_seqcount_begin\(&dentry->d_seq/,"__d_lookup_rcu()"),dseq,"dentry","读取"]);
links.push([archive("fs/dcache.c",/write_seqcount_begin\(&dentry->d_seq/,"__d_move()"),dseq,"dentry","写入"]);
links.push([archive("fs/overlayfs/inode.c",/oi->__upperdentry =/,"ovl_inode_init()"),upper,"oi","初始化"]);
links.push([archive("fs/overlayfs/util.c",/OVL_I\(inode\)->__upperdentry =/,"ovl_inode_update()"),upper,"OVL_I(inode)","写入"]);
links.push([archive("fs/overlayfs/ovl_entry.h",/READ_ONCE\(oi->__upperdentry\)/,"ovl_upperdentry_dereference()"),upper,"oi","读取"]);
const files=new Map([...notes].map(([path,text])=>[path,{path,extension:"md",stat:{mtime:1,size:text.length}}]));
const resolve=link=>files.get(link)||files.get(link+".md");
host.requestUrl=async({url})=>({status:200,text:sources.get(url.split(sha+"/")[1]).join("\n")});
function session(){
  const plugin=new api.Plugin(),views=new Map();
  plugin.app.vault={on(){},getFileByPath:file=>files.get(file),getMarkdownFiles:()=>[...files.values()],cachedRead:async file=>notes.get(file.path)};
  plugin.app.metadataCache={getFirstLinkpathDest:resolve};
  plugin.app.workspace.getLeavesOfType=()=>[...views].map(([path,cm])=>({view:{editor:{cm},file:files.get(path),getMode:()=>"source"}}));
  plugin.onload();
  for(const [path,text] of notes)views.set(path,mount(text,plugin.extension,path));
  const entry=n=>api.parseEntries(views.get(n.path).state.doc.toString()).find(e=>e.id===n.id);
  const close=()=>{
    plugin.onunload();
    for(const [path,v] of views){notes.set(path,v.state.doc.toString());v.destroy();}
  };
  return {plugin,views,entry,close};
}
const q=sel=>{const el=document.querySelector(sel);assert(el,sel+" "+String(warnings.at(-1)));return el;};
(async()=>{
  const first=session();
  try{
    for(const [source,target,object,operation] of links){
      const start=performance.now();
      first.plugin.fieldAccess(first.views.get(source.path),first.entry(source),{line:source.line,text:object+"->"+target.qualified.split(".")[1]});
      await tick();
      const manual=object.includes("(");
      if(manual){
        const search=q(".co-field-search");
        search.value=target.qualified;search.dispatchEvent(new window.Event("input"));
        q(".co-access-object").value=object;
        q(".co-access-op").value=operation;
        q(".co-access-save").click();
      }else{
        assert.equal(q(".co-access-object").value,object);
        assert.equal(q('.co-quick-pick[aria-pressed="true"] strong').textContent,target.qualified);
        q('.co-quick-op[data-operation="'+operation+'"]').click();
      }
      await tick();
      console.log(target.qualified,manual?"manual":"2 actions",Math.round(performance.now()-start)+" ms (mock host)");
      assert(!document.querySelector(".co-access-modal"),String(warnings.at(-1)));
    }
  }finally{first.close();}
  const second=session();
  try{
    second.plugin.index.clear();
    const snapshot=await second.plugin.index.refresh();
    const lookup=api.accessIndex(snapshot.nodes,link=>resolve(link)?.path);
    for(const [target,total] of [[dseq,3],[seq,1],[upper,3]]){
      const rows=lookup.to({path:target.path,entry:second.entry(target)});
      assert.equal(rows.length,total);
      console.log(target.qualified,rows.map(r=>r.owner.entry.title+" "+r.access.operation+" "+r.access.object).join(", "));
      second.plugin.fieldAccess(second.views.get(target.path),second.entry(target));
      await tick();
      q(".co-access-list .co-index-result").click();await tick();
      assert.equal(Number(q(".co-reader .co-target").dataset.line),rows[0].access.line);
      q('.co-reader [title="后退"]').click();await tick();
      assert.equal(q(".co-access-list").querySelectorAll("button").length,total);
      document.querySelector(".co-access-modal").remove();
      second.plugin.reader.close();
    }
    console.log(sha,links.length,"access records survived host recreation, index rebuild and navigation");
  }finally{second.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
