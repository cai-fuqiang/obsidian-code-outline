import { parseStyle, plain, Style } from "./style";

export const kinds={
  function:{label:"函数定义",color:"purple",icon:"square-function"},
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

// Keep native wiki links outside comments so Obsidian can update them on a rename.
export function targetParts(link:string) {
  const match=/^([^#|\[\]\r\n]*)#\^(co-[a-zA-Z0-9-]+)$/.exec(link);
  if(match)return {file:match[1],id:match[2]};
}
export function typeMarker({kind,target}:Semantics) {
  if(!kind)return "";
  if(target && (kind!=="call" || !targetParts(target)))throw Error("函数定义引用无效");
  return " <!-- co-type "+kind+" -->"+(target?" [["+target+"|函数定义]]":"");
}
export function parseHeader(body:string):Semantics & {note:string;style:Style} {
  const match=/(?:^| )<!-- co-type (function|block|flow|call) -->(?: \[\[([^\[\]|]+)\|函数定义\]\])?$/.exec(body);
  if(!match || (match[2] && (match[1]!=="call" || !targetParts(match[2]))))return parseStyle(body);
  const kind=match[1] as Kind;
  const rest=body.slice(0,match.index);
  const {note,style}=parseStyle(rest);
  return {kind,target:match[2],note,style:note===rest?kindStyle(kind):style};
}
