const {api}=require("../host.cjs");
const {ref}=require("../reference-fixture.cjs");
const files=require("./rust-hierarchy.cjs");
module.exports=function sample(){
  const notes=new Map(),saved={};
  function write(key,path,range,kind,links=[]){
    const file="src/"+path+".rs",pin=api.parseRef(ref(range,"a",file)),lines=files[file].split("\n");
    const md=path.replaceAll("/","-")+".md";
    const part=api.rustSymbols(lines,pin).flatMap(s=>s.parts??[]).find(p=>p.ref.url===pin.url);
    const value={title:part.info?.header??"VirtSandbox",kind,ref:pin,note:"",detail:"",lineNotes:new Map(),
      parentId:"",rustInfo:part.info,classMembers:part.members.map((m,i)=>({...m,id:"co-"+key+i}))};
    for(const [id,rel] of links){
      const target=saved[id],link=(target.path===md?"":target.path.slice(0,-3))+"#^"+target.entry.id;
      value.detail=api.editRelation({path:md,entry:{...value,id:"co-new"}},undefined,{target,link,
        input:{kind:rel,line:pin.start,condition:"人工确认 · 样例"}});
    }
    const result=api.archiveEdit(api.inspectArchive(notes.get(md)??"",pin,lines),value,{});
    notes.set(md,result.text);saved[key]={path:md,entry:result.entry};
  }
  const owner=["virt","Rust实现所属类型"],trait=["api","RustTrait声明"];
  write("persist","persist",1,"trait");
  write("inspect","inspect",1,"trait");
  write("api","api","3-L6","trait",[["persist","Rust父Trait"],["inspect","Rust父Trait"]]);
  write("virt","virt",1,"class");
  write("inherent","virt","2-L4","impl",[owner]);
  write("start","virt/api","3-L5","impl",[owner,trait]);
  write("save","virt/state",2,"impl",[owner,["persist","RustTrait声明"]]);
  write("check","virt/state",3,"impl",[owner,["inspect","RustTrait声明"]]);
  write("mock","mock","5-L8","impl",[trait]);
  return {notes,saved};
};
