import {blockLink} from "./archive";
import {declaration} from "./declarations";
import type {Entry} from "./formats";
import {shortRustTitle} from "./rust-titles";

const themes={
  struct:{ink:"#175c99",tint:"#eaf4ff",border:"#87b9e8"},
  class:{ink:"#126674",tint:"#e0f7fa",border:"#71bdc9"},
  function:{ink:"#6440aa",tint:"#f2edff",border:"#b7a0eb"},
  call:{ink:"#096750",tint:"#e2f8ef",border:"#77c7ad"}
};

export type CardKind=keyof typeof themes;
type Source={id:string;url:string};
export type DrawingElement={
  id:string;type:string;x:number;y:number;width:number;height:number;angle:number;
  groupIds:string[];frameId:string|null;link:string|null;locked:boolean;
  customData?:{codeOutline?:Source&{version:number;kind:string};codeOutlineMember?:Source;codeOutlineSection?:boolean};
};

export const memberName=(e:Entry,owner:Entry)=>declaration(e)?.field||shortRustTitle(e,owner)||e.title;

// Keep a single line even for long Rust paths. Excalidraw remeasures text on paste.
function fit(ctx:CanvasRenderingContext2D,value:string,px:number,limit=216){
  ctx.font=px+"px Helvetica, Arial, sans-serif";
  const clean=value.replace(/\s+/g," ").trim().replaceAll("[[","［［").replaceAll("%%","％％");
  const measure=(s:string)=>Math.ceil(ctx.measureText(s).width)+1;
  if(measure(clean)<=limit)return {text:clean,width:measure(clean)};
  const chars=Array.from(clean);
  const part=(n:number)=>chars.slice(0,n).join("")+"…";
  let lo=0,hi=chars.length;
  while(hi-lo>1){
    const mid=Math.floor((lo+hi)/2);
    if(measure(part(mid))<=limit)lo=mid;
    else hi=mid;
  }
  return {text:part(lo),width:measure(part(lo))};
}

const id=()=>crypto.randomUUID().replaceAll("-","").slice(0,8);

// Excalidraw group IDs run from the innermost row to the outermost card.
// Only create new elements. Existing IDs, bindings and manual edits stay intact.
export function cardElements(path:string,entry:Entry,kind:CardKind,selected:Entry[],section:string,
  append?:{header:DrawingElement;bottom:number}){
  const ctx=document.createElement("canvas").getContext("2d");
  if(!ctx)throw Error("无法测量卡片文字。");
  const theme=themes[kind],header=append?.header,scale=header?header.height/40:1;
  const originX=header?.x??0,originY=append?append.bottom+3*scale:0;
  const groups=header?.groupIds??[id()],frameId=header?.frameId??null;
  const limit=header?header.width/scale-32:216;
  const title=fit(ctx,shortRustTitle(entry)||entry.title,17);
  const caption=section&&selected.length?fit(ctx,section,13,limit):undefined;
  const rows=selected.map(e=>fit(ctx,memberName(e,entry),15,limit));
  const width=header?header.width/scale:Math.max(104,title.width+32,(caption?.width??0)+32,...rows.map(r=>r.width+32));
  const updated=Date.now(),elements:DrawingElement[]=[];
  function element(type:string,x:number,y:number,w:number,h:number,strokeColor:string,backgroundColor:string,
    groupIds:string[],customData:DrawingElement["customData"],extra:object={}){
    const shape={id:id(),type,x:originX+x*scale,y:originY+y*scale,width:w*scale,height:h*scale,angle:0,strokeColor,backgroundColor,
      fillStyle:"solid",strokeWidth:1,strokeStyle:"solid",roughness:0,opacity:100,groupIds,customData,
      frameId,roundness:null,seed:Math.floor(Math.random()*2147483647),version:1,
      versionNonce:0,isDeleted:false,boundElements:null,updated,link:null,locked:false,...extra};
    elements.push(shape);
  }
  function text(row:ReturnType<typeof fit>,x:number,y:number,size:number,color:string,
    groupIds:string[],data?:DrawingElement["customData"]){
    element("text",x,y,row.width,size*1.25,color,"transparent",groupIds,data,{
      text:row.text,originalText:row.text,rawText:row.text,fontSize:size*scale,fontFamily:2,
      textAlign:"left",verticalAlign:"top",containerId:null,autoResize:true,lineHeight:1.25});
  }
  let top=0;
  if(!header){
    element("rectangle",0,0,width,40,theme.border,theme.tint,groups,
      {codeOutline:{version:1,id:entry.id,kind,url:entry.ref.url}},
      {roundness:{type:3,value:9},link:blockLink(path,entry,undefined,"native")});
    text(title,(width-title.width)/2,9,17,theme.ink,groups);
    top=43;
  }
  const sectionGroups=caption?[id(),...groups]:groups;
  if(caption){
    text(caption,15,top+4,13,theme.ink,sectionGroups,{codeOutlineSection:true});
    top+=24;
  }
  rows.forEach((row,i)=>{
    const y=top+31*i,groupIds=[id(),...sectionGroups],e=selected[i];
    const data={codeOutlineMember:{id:e.id,url:e.ref.url}};
    element("rectangle",0,y,width,28,theme.border,"#ffffff",groupIds,data,{roundness:{type:3,value:6}});
    text(row,15,y+4,15,"#34475f",groupIds,data);
  });
  return elements;
}
