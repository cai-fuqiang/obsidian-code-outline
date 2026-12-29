import type {Entry} from "./formats/model";
import {contains,fileRange,sameFile} from "./ranges";
import type {Ref} from "./source";
import {scanC} from "./structure";

export type Declaration={name:string;root:Ref;field?:string;ref:Ref};
export type DeclarationScan={structure?:{name:string;root:Ref};declarations:Declaration[]};
const tag=/^[A-Za-z_]\w*$/;
const member=/^[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*$/;
export function validateDeclaration(d:Declaration,selection:Ref,limit?:number) {
  if(!tag.test(d.name)|| (d.field!==undefined&&!member.test(d.field)))
    throw Error("请填写结构体名和有效的字段路径，例如 d_u.d_alias。");
  if(!contains(d.root,d.ref)||!contains(d.ref,selection)||(!d.field&&d.ref.url!==d.root.url)||
      (limit!==undefined&&d.root.end>limit))
    throw Error("请检查范围。结构体须覆盖声明，声明须覆盖原选区。");
}
export function declarationMarker(d:Declaration,selection:Ref) {
  validateDeclaration(d,selection);
  const identity=d.field?"field "+d.name+"."+d.field:"decl struct "+d.name;
  return " <!-- co-"+identity+" "+d.ref.start+" "+d.ref.end+" -->"+
    (selection.url===d.ref.url?"":" <!-- co-selected "+selection.start+" "+selection.end+" -->");
}

// Keep the original bounds in the marker. An older editor may split the
// node, leaving unknown metadata on a smaller, no longer valid interval.
export function declaration(e:Entry) {
  const tokens=e.unknownMetadata.filter(t=>/^<!--\s*co-(decl|field)\b/.test(t));
  if(tokens.length!==1)return;
  const m=/^<!-- co-(decl struct|field) ([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*) (\d+) (\d+) -->$/.exec(tokens[0]);
  if(!m||Number(m[3])!==e.ref.start||Number(m[4])!==e.ref.end)return;
  const [name,...path]=m[2].split(".");
  if((m[1]==="field")!==!!path.length)return;
  return {name,field:path.join("."),qualified:m[2]};
}
export function hasDeclaration(e:Entry){
  return e.unknownMetadata.some(t=>/^<!--\s*co-(decl|field)\b/.test(t));
}

// A range correction can change only these tokens. Keep all other metadata verbatim.
export function correctedMarker(entry:Entry,ref:Ref,token:string){
  const d=declaration(entry);
  if(!d||!sameFile(entry.ref,ref))throw Error("声明范围只能在同一文件、同一提交内调整。");
  if(/^<!-- co-(decl struct|field) /.test(token))
    return token.replace(/ \d+ \d+ -->$/," "+ref.start+" "+ref.end+" -->");
  const selected=/^<!-- co-selected (\d+) (\d+) -->$/.exec(token);
  if(selected&&(Number(selected[1])<ref.start||Number(selected[2])>ref.end))return "";
  return token;
}

// Accept a type followed by ordinary pointer/scalar/array declarators.
// Nested syntax, attributes, bit widths and macro invocations stay manual.
function members(statement:string) {
  if(/[(){}:=#\\]/.test(statement))return [];
  const parts=statement.trim().split(",");
  const names:string[]=[];
  for(const [i,part] of parts.entries()){
    const m=/\b([a-zA-Z_]\w*)\s*(?:\[[\w\s]*\]\s*)*$/.exec(part);
    if(!m)return [];
    const prefix=part.slice(0,m.index).trim();
    if(i===0){
      const type=prefix.replace(/(?:\s*\*\s*(?:const|volatile|restrict|__\w+)?\s*)+$/,"").trim();
      if(!/^(?:(?:const|volatile|restrict|__\w+)\s+)*(?:(?:struct|union|enum)\s+[a-zA-Z_]\w*|(?:(?:signed|unsigned|long|short)\s+)*[a-zA-Z_]\w*)$/.test(type)||
        /^(?:struct|union|enum|const|volatile)$/.test(type))return [];
    }else if(!/^(?:\*\s*(?:const|volatile|restrict|__\w+)?\s*)*$/.test(prefix))return [];
    names.push(m[1]);
  }
  return names;
}

export function scanDeclarations(lines:string[],ref:Ref,scan=scanC(lines)):DeclarationScan {
  const empty={declarations:[]};
  const {clean,pairs}=scan;
  const enclosing=pairs.filter(p=>p.start<=ref.start&&p.close.line>=ref.end&&
    clean[p.open.line-1][p.open.column]==="{");
  // The outermost brace must belong to a named file-scope structure.
  const pair=enclosing.at(-1);
  if(pair&&enclosing.some(p=>p.open.line===pair.open.line&&p.open.column<pair.open.column))return empty;
  if(!pair||pair.functionBody)return empty;
  const {open,close}=pair;
  const prefix=clean.slice(pair.start-1,open.line-1).concat(clean[open.line-1].slice(0,open.column)).join("\n");
  const header=/(?:^|[;}])\s*((?:typedef\s+)?struct\s+([a-zA-Z_]\w*)\s*)$/.exec(prefix);
  if(!header)return empty;
  const name=header[2],first=open.line-header[1].split("\n").length+1;
  const root=fileRange(ref,first,close.line),structure={name,root};
  if(!contains(root,ref))return empty;
  const declarations:Declaration[]=[];
  if((ref.start===first&&ref.end===close.line) || ref.end<=open.line)
    declarations.push({name,root,ref:root});
  if(ref.start<open.line||ref.end>close.line)return {structure,declarations};

  // Only flatten a complete anonymous union. A declarator after the closing
  // brace (e.g. "} names;") changes the access path, so leave it manual.
  const anonymous=new Map<number,number>();
  for(const p of enclosing){
    if(p===pair||p.uncertain||p.open.line>=p.close.line)continue;
    if(/^\s*union\s*\{\s*$/.test(clean[p.open.line-1])&&/^\s*};\s*$/.test(clean[p.close.line-1]))
      anonymous.set(p.open.line,p.close.line);
  }
  let unionEnd=0;
  let depth=0,conditional=0,start=0,statement="",uncertain=false;
  for(let line=open.line;line<=close.line;line++){
    if(line===unionEnd){unionEnd=0;continue;}
    if(!start&&!depth&&!conditional&&!unionEnd&&anonymous.has(line)){
      unionEnd=anonymous.get(line)!;
      continue;
    }
    const raw=lines[line-1];
    const directive=/^\s*#\s*(\w*)/.exec(raw);
    if(directive){
      if(/^(if|ifdef|ifndef)$/.test(directive[1]))conditional++;
      if(directive[1]==="endif")conditional=Math.max(0,conditional-1);
      if(start)uncertain=true;
      continue;
    }
    const code=clean[line-1].slice(line===open.line?open.column+1:0,line===close.line?close.column:undefined);
    for(const c of code){
      if(!start&&/\s/.test(c))continue;
      start||=line;
      if(conditional)uncertain=true;
      if(c==="{")depth++;
      if(c==="}")depth--;
      if(c!==";"||depth!==0){statement+=c;continue;}
      if(!uncertain&&start<=ref.start&&line>=ref.end){
        for(const field of members(statement))declarations.push({name,root,field,ref:fileRange(ref,start,line)});
      }
      start=0;statement="";uncertain=false;
    }
    if(start)statement+=" ";
    if(line>=ref.end&&(!start||start>ref.start))break;
  }
  return {structure,declarations};
}
