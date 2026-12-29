import type {Kind} from "./kinds";

export const symbolRelations={
  宏引用:"macro",变量读取:"global",变量写入:"global",变量读写:"global",变量初始化:"global"
} as const;
export type SymbolRelation=keyof typeof symbolRelations;
export type SymbolSelection={line:number;name:string;kind:SymbolRelation};
export function symbolTarget(kind:string){
  return Object.hasOwn(symbolRelations,kind)?symbolRelations[kind as SymbolRelation]:undefined;
}

// Suggestions only. Scope and linkage are confirmed by the reader.
export function definitionName(kind:Kind,lines:string[]){
  const first=lines[0]?.trim()||"";
  if(kind==="macro")return /^(?:#\s*define\s+|macro_rules!\s*)([A-Za-z_]\w*)\b/.exec(first)?.[1];
  if(kind!=="global")return;
  const rust=/^(?:pub(?:\([^)]*\))?\s+)?(?:static\s+(?:mut\s+)?|const\s+)([A-Za-z_]\w*)\s*:/.exec(first);
  if(rust)return rust[1];
  const text=lines.slice(0,12).map(s=>s.replace(/\/\/.*/,"")).join(" ").replace(/\/\*.*?\*\//g," ").trim();
  if(/^(?:typedef|return|if|else|for|while|switch|extern)\b/.test(text))return;
  const head=text.split(/[=;{]/,1)[0].trim();
  if(!head||/[,()]/.test(head)||/;\s*\S/.test(text.split("=")[0]))return;
  if(/^[^=;{}]*=[^;{}]*,\s*[A-Za-z_]\w*\s*(?:[=;]|$)/.test(text))return;
  const match=/^([A-Za-z_][\w:\s*]*[\s*])([A-Za-z_]\w*)\s*(?:\[[^\]]*\]\s*)*$/.exec(head);
  if(!match||/^(?:struct|enum|union|class|static|const|volatile)$/.test(match[1].trim()))return;
  return match[2];
}

export function symbolName(expression:string|undefined,line:string){
  if(expression&&/^[A-Za-z_]\w*$/.test(expression))return expression;
  const plain=line.replace(/\/\/.*|\/\*.*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g," ");
  const names=Array.from(new Set(plain.match(/\b[A-Za-z_]\w*/g)))
    .filter(n=>!/^(?:return|if|else|while|for|sizeof|case|switch|static|const|int|void|NULL|true|false)$/.test(n));
  return names.length===1?names[0]:"";
}
