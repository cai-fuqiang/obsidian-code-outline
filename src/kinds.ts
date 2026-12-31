import { plain, Style } from "./style";

export const kinds={
  function:{label:"函数定义",color:"purple",icon:"square-function"},
  class:{label:"Rust class",color:"cyan",icon:"box"},
  trait:{label:"Rust Trait 定义",color:"purple",icon:"network"},
  impl:{label:"Rust Impl 实现",color:"cyan",icon:"braces"},
  struct:{label:"数据结构",color:"blue",icon:"boxes"},
  macro:{label:"宏定义",color:"pink",icon:"hash"},
  global:{label:"全局变量",color:"cyan",icon:"variable"},
  block:{label:"逻辑块",color:"blue",icon:"layers"},
  flow:{label:"控制流",color:"orange",icon:"git-branch"},
  call:{label:"函数调用",color:"green",icon:"arrow-up-right"},
} as const;
export type Kind=keyof typeof kinds;
export type Semantics={kind?:Kind; target?:string};
export function kindStyle(kind?:Kind):Style {
  if(!kind)return {...plain};
  const {color,icon}=kinds[kind];
  return {color,icon};
}

export function kindSelector(parent:HTMLElement,kind:Kind|undefined,cls:string) {
  const select=parent.createEl("select",{cls,attr:{"aria-label":"节点类型"}});
  select.createEl("option",{text:"普通节点"}).value="";
  for(const [id,item] of Object.entries(kinds)) select.createEl("option",{text:item.label}).value=id;
  select.value=kind||"";
  return select;
}

// In prose Dataview treats [key::value] inside a wiki alias as an inline field.
// Move only a conventional symbol qualifier outside the link, never arbitrary Markdown.
const qualifier=/^(?:(?:struct |trait |enum |type )?(?:[A-Za-z_]\w*::)+|<\w+(?:::\w+)* as \w+(?:::\w+)*>::)/;
export function qualifiedLink(title:string,target:string){
  const prefix=qualifier.exec(title)?.[0]??"";
  const name=title.slice(prefix.length);
  if(prefix&&/^\w+(?:\.\w+)*(?:\(\))?$/.test(name))return prefix+"[["+target+"|"+name+"]]";
  return "[["+target+"|"+title+"]]";
}
export function pastedBlockLink(raw:string){
  const link=raw.replace(qualifier,"");
  return link.startsWith("[[")?link:raw;
}

// Keep native wiki links outside comments so Obsidian can update them on a rename.
export function targetParts(link:string) {
  const match=/^([^#|[\]\r\n]*)#\^(co-[a-zA-Z0-9-]+)$/.exec(link);
  if(match)return {file:match[1],id:match[2]};
}
export function typeMarker({kind,target}:Semantics) {
  if(!kind)return "";
  if(target && (kind!=="call" || !targetParts(target)))throw Error("函数定义引用无效");
  return " <!-- co-type "+kind+" -->"+(target?" [["+target+"|函数定义]]":"");
}
