declare function require(id:"fs"):{promises:{
  writeFile(path:string,data:string,options:{flag:string;mode:number}):Promise<void>;
  link(from:string,to:string):Promise<void>;unlink(path:string):Promise<void>;
}};
declare function require(id:"path"):{join(...parts:string[]):string};
export function htmlName(name:string){
  const file=name.trim();
  if(!file||file.startsWith(".")||/[\\/<>:"|?*]/.test(file)||Array.from(file).some(c=>c.charCodeAt(0)<32)||/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(file))
    throw Error("请输入文件名，不含目录和特殊字符。");
  return /\.html$/i.test(file)?file:file+".html";
}

// Link an already-complete sibling file. An existing file or symlink always wins the race.
export async function writeNew(directory:string,name:string,contents:string,valid:()=>void){
  const file=htmlName(name),fs=require("fs").promises,path=require("path");
  const tmp=path.join(directory,".code-outline-"+crypto.randomUUID()+".tmp");
  let created=false;
  try{
    await fs.writeFile(tmp,contents,{flag:"wx",mode:0o600});created=true;
    valid();
    await fs.link(tmp,path.join(directory,file));
  }catch(e){
    if((e as {code?:string}).code==="EEXIST")throw Error("同名文件已存在，请更换文件名。");
    throw e;
  }finally{if(created)await fs.unlink(tmp).catch(()=>{});}
}
