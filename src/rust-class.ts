import {Text} from "@codemirror/state";
import type {SyntaxNode} from "@lezer/common";
import {parser} from "@lezer/rust";
import type {Declaration} from "./declarations";
import type {FieldDraft} from "./modal";
import {contains,fileRange,expanded} from "./ranges";
import {modulePath,rustCallName} from "./rust-titles";
import {rustReceiver} from "./rust-imports";
import {scanRust} from "./rust-structure";
import type {Kind} from "./kinds";
import type {Ref} from "./source";

// Only a parser result can supply the complete set of identities at a
// pinned range. Persist just the selected qualified name in Markdown.
export type MethodEvidence={url:string;qualified:string;peers:ReadonlySet<string>};
export type ClassMember={
  method?:MethodEvidence;
  legacyTitle?:string;
  kind:"struct"|"function"|"block"|"global";
  title:string;
  ref:Ref;
  declaration?:Declaration;
  fields?:Omit<FieldDraft,"id">[];
};
export type ClassDraft=Omit<ClassMember,"fields">&{id:string;fields?:FieldDraft[]};
export type RustBound={text:string;line:number;qualified?:string};
export type RustInfo={url:string;role:"trait"|"impl";owner:string;header:string;bounds:RustBound[];excluded:string[]};
export type RustPart={info?:RustInfo;ref:Ref;label:string;members:ClassMember[];trait?:string;unresolved?:boolean;role:"trait"|"impl"|"struct"|"enum"};
export type RustClass={name:string;ref:Ref;members:ClassMember[];parts:RustPart[]};

function* items(list:SyntaxNode) {
  for(let node=list.firstChild;node;node=node.nextSibling){
    const item=node.name==="AttributeItem"?node.lastChild:node;
    if(item)yield item;
  }
}

function damaged(item:SyntaxNode,skipMethods=false){
  let error=false;
  item.cursor().iterate(n=>{
    if(skipMethods&&n.name==="FunctionItem")return false;
    if(n.type.isError)error=true;
  });
  return error;
}

export type RustVisibility="public"|"restricted"|"private";
export type RustSymbol={owner?:string;method?:MethodEvidence;legacyTitle?:string;kind:ClassMember["kind"]|"class"|"macro"|"field";title:string;ref:Ref;parts?:RustPart[];part?:RustPart};
export function methodEvidence(members:readonly {method?:MethodEvidence}[]=[]){
  const methods=new Map<string,ReadonlySet<string>>();
  for(const {method} of members)if(method)methods.set(method.url,method.peers);
  return methods;
}
export function rustClasses(lines:string[],selection:Ref,aliasesIn?:Ref):RustClass[] {
  return readRust(lines,selection,aliasesIn);
}

// Parse the whole file so a selection inside a comment, macro or method can
// never turn into a top-level item just because its surrounding lines are gone.
function readRust(lines:string[],selection:Ref,aliasesIn?:Ref,standalone?:RustSymbol[],
  parsed?:{root:SyntaxNode;functions:Map<number,Pick<RustSymbol,"title"|"method">>},visibility?:Map<string,RustVisibility>):RustClass[] {
  if(!/\.rs$/i.test(selection.path)||selection.end>lines.length)return [];
  const source=Text.of(lines),text=lines.join("\n");
  const start=source.line(selection.start).from,end=source.line(selection.end).to;
  const line=(offset:number)=>source.lineAt(offset).number;
  const range=(n:SyntaxNode)=>fileRange(selection,line(n.from),line(n.to-1));
  const raw=(n?:SyntaxNode|null)=>n?text.slice(n.from,n.to):"";
  const path=(n?:SyntaxNode|null):string=>{
    if(n?.name==="GenericType")return path(n.firstChild);
    return n?.name==="TypeIdentifier"||n?.name==="ScopedTypeIdentifier"?raw(n).replace(/\s/g,""):"";
  };
  const record=(item:SyntaxNode,title:string)=>{
    const vis=item.getChild("Vis");
    visibility?.set(range(item).url+" "+title,!vis?"private":vis.getChild("(")?"restricted":"public");
  };
  const groups=new Map<string,RustClass>();
  const aliases=new Map<string,ClassMember>();
  function visit(list:SyntaxNode,scope:string) {
    const entries=Array.from(items(list));
    const receiver=rustReceiver(entries,scope,text);
    const defined=new Set(entries.filter(n=>["StructItem","EnumItem","UnionItem"].includes(n.name)).map(n=>raw(n.getChild("TypeIdentifier"))));
    for(const item of entries){
      if(item.from>=end)break;
      if(item.to<=start)continue;
      const body=item.getChild("DeclarationList");
      if(item.name==="ModItem"&&body){
        visit(body,scope+raw(item.getChild("BoundIdentifier"))+"::");
        continue;
      }
      if((aliasesIn||standalone)&&item.name==="TypeItem"&&item.getChild(";")){
        const name=raw(item.getChild("TypeIdentifier"));
        aliases.set(scope+name,{kind:"block",title:"type "+scope+name,ref:range(item)});
      }
      const ordinary=standalone&&["FunctionItem","ConstItem","StaticItem","MacroDefinition"].includes(item.name);
      if(!ordinary&&!["StructItem","EnumItem","ImplItem","TraitItem"].includes(item.name))continue;
      const ref=range(item);
      if(!contains(selection,ref))continue;
      // Incomplete containers are unsafe. Within a complete impl, a syntax
      // error isolated to one method should not hide its valid siblings.
      if(damaged(item,!!body))continue;
      if(ordinary){
        const macro=item.name==="MacroDefinition",fn=item.name==="FunctionItem";
        const name=raw(item.getChild(macro?"Identifier":"BoundIdentifier"));
        if(name&&(!fn||item.getChild("Block"))){
          const symbol:RustSymbol={kind:fn?"function":macro?"macro":"global",title:scope+name+(fn?"()":""),ref};
          if(fn)record(item,symbol.title);
          standalone.push(symbol);
          if(symbol.kind==="function")parsed?.functions.set(item.from,symbol);
        }
        continue;
      }
      const impl=item.name==="ImplItem",trait=item.name==="TraitItem";
      const separator=item.getChild("for");
      const types=Array.from(items(item)).filter(n=>path(n));
      const name=impl?path(types.at(-1)):raw(item.getChild("TypeIdentifier"));
      if(!name||impl&&(!body||types.length!==(separator?2:1)))continue;
      const qualified=impl?receiver(name):scope+name;
      const key=(trait?"trait ":"")+qualified;
      const group:RustClass=groups.get(key)??{name:key,ref,members:[],parts:[]};
      group.ref=expanded(group.ref,ref);
      groups.set(key,group);
      const members:ClassMember[]=[];
      const traitName=separator?raw(types[0]).replace(/\s+/g," "):undefined;
      const label=impl?"impl "+(traitName?traitName+" for ":"")+name:
        (trait?"trait ":item.name==="StructItem"?"struct ":"enum ")+name;
      const unresolved=impl&&qualified===scope+name&&!defined.has(name);
      const bounds:RustBound[]=[];
      const bound=(n:SyntaxNode)=>{
        const name=path(n);
        if(name)bounds.push({text:raw(n).replace(/\s+/g," "),line:line(n.from),qualified:receiver.resolve(name)});
      };
      if(trait){
        const direct=item.getChild("TraitBounds");
        if(direct)for(const n of items(direct))bound(n);
        for(const clause of item.getChild("WhereClause")?.getChildren("TypeBoundClause")??[]){
          const list=clause.getChild("TraitBounds");
          if(list&&raw(clause.firstChild)==="Self")for(const n of items(list))bound(n);
        }
      }else if(separator)bound(types[0]);
      const info:RustInfo|undefined=(trait||impl)&&body?{url:ref.url,role:trait?"trait":"impl",owner:qualified,
        header:text.slice(item.from,body.from).trim().replace(/\s+/g," "),bounds,excluded:[]}:undefined;
      group.parts.push({ref,label,members,info,trait:traitName,unresolved,role:impl?"impl":trait?"trait":item.name==="StructItem"?"struct":"enum"});
      if(item.name==="StructItem"){
        const identifier=name.replace(/^r#/,"");
        const declaration=/^[A-Za-z_]\w*$/.test(identifier)?{name:identifier,root:ref,ref}:undefined;
        const fields:NonNullable<ClassMember["fields"]>=[];
        const seen=new Set<string>();
        for(const field of item.getChild("FieldDeclarationList")?.getChildren("FieldDeclaration")||[]){
          const id=field.getChild("FieldIdentifier");
          const fieldName=raw(id).replace(/^r#/,"");
          if(!id||!declaration||!/^\w+$/.test(fieldName)||seen.has(fieldName))continue;
          const fieldType=text.slice(id.to,field.to).replace(/^\s*:\s*/,"").replace(/\s+/g," ").replace(/< | >/g,s=>s.trim());
          fields.push({field:fieldName,fieldType,note:"",ref:range(field)});
          seen.add(fieldName);
        }
        members.push({kind:"struct",title:"struct "+qualified,ref,declaration,fields});
      }else if(item.name==="EnumItem"){
        members.push({kind:"block",title:"enum "+qualified,ref});
        for(const variant of item.getChild("EnumVariantList")?.getChildren("EnumVariant")||[]){
          members.push({kind:"block",title:qualified+"::"+raw(variant.getChild("Identifier")),ref:range(variant)});
        }
      }else if(body){
        const ownerOf=(type:string)=>separator?"<"+type+" as "+path(types[0])+">":type;
        const owner=ownerOf(qualified);
        // Before import resolution, impls used the literal receiver, prefixed
        // with the lexical module only when the receiver was unqualified.
        const previous=name.includes("::")?name:scope+name;
        const legacyOwner=impl&&previous!==qualified?ownerOf(previous):undefined;
        for(const member of items(body)){
          const fn=member.name==="FunctionItem",constant=member.name==="ConstItem";
          if(fn&&damaged(member))continue;
          if(!fn&&!constant&&!["TypeItem","AssociatedType"].includes(member.name))continue;
          const id=member.getChild(fn||constant?"BoundIdentifier":"TypeIdentifier");
          if(!id)continue;
          const kind=fn&&member.getChild("Block")?"function":constant?"global":"block";
          const suffix="::"+raw(id)+(fn?"()":"");
          const symbol:ClassMember={kind,title:owner+suffix,ref:range(member)};
          if(kind==="function"&&legacyOwner)symbol.legacyTitle=legacyOwner+suffix;
          if(fn)record(member,symbol.title);
          members.push(symbol);
          if(kind==="function")parsed?.functions.set(member.from,symbol);
        }
      }
      group.members.push(...members);
    }
  }
  const prefix=modulePath(selection.path);
  visit(parsed?.root??parser.parse(text).topNode,prefix?prefix+"::":"");
  const methods=new Map<string,ClassMember[]>();
  for(const group of groups.values())for(const m of group.members){
    if(m.kind!=="function")continue;
    const list=methods.get(m.ref.url)??[];
    list.push(m);methods.set(m.ref.url,list);
  }
  for(const [url,list] of methods){
    if(list.length<2)continue;
    const peers=new Set(list.map(m=>m.title));
    if(peers.size!==list.length)continue; // No unique identity for every member.
    for(const m of list)m.method={url,qualified:m.title,peers};
  }
  if(standalone)standalone.push(...aliases.values());
  if(aliasesIn&&aliases.size)for(const group of groups.values()){
    const scope=group.name.slice(0,group.name.lastIndexOf(":")+1);
    const within=expanded(aliasesIn,group.ref);
    const used=new Set<ClassMember>();
    for(const m of group.members)for(const f of m.fields||[]){
      const name=/^([A-Za-z_]\w*)\b/.exec(f.fieldType)?.[1];
      const alias=name&&aliases.get(scope+name);
      if(alias&&contains(within,alias.ref))used.add(alias);
    }
    group.members.push(...used);
  }
  return [...groups.values()];
}

// Offsets join syntax hits to the very same members that receive peer evidence.
// They are local to this parse and never become part of a saved identity.
export function rustFunctionNodes(lines:string[],ref:Ref,root:SyntaxNode){
  const functions=new Map<number,Pick<RustSymbol,"title"|"method">>();
  if(lines.length)readRust(lines,fileRange(ref,1,lines.length),undefined,[],{root,functions});
  return functions;
}

export function ambiguousRustRange(count:number,stored:readonly {rustMethod?:string}[],hasDefinition:boolean){
  return count>1||stored.length>1||stored.some(e=>e.rustMethod)||(hasDefinition||!!stored.length)&&!count;
}

// Index once per pinned file, including inline modules. Line numbers alone
// cannot disambiguate several symbols on the same line.
export function rustSymbols(lines:string[],ref:Ref,visibility?:Map<string,RustVisibility>){
  const symbols:RustSymbol[]=[];
  if(!lines.length||!/\.rs$/i.test(ref.path))return symbols;
  for(const group of readRust(lines,fileRange(ref,1,lines.length),undefined,symbols,undefined,visibility)){
    symbols.push({kind:"class",title:group.name,ref:group.ref,parts:group.parts});
    for(const part of group.parts)for(const member of part.members){
      symbols.push({...member,owner:group.name,part});
      for(const field of member.fields||[])
        symbols.push({kind:"field",title:group.name+"."+field.field,ref:field.ref});
    }
  }
  return symbols;
}

export function rustPart(symbols:RustSymbol[],ref:Ref,kind:"trait"|"impl"){
  if(ref.ranges)return;
  const parts=symbols.flatMap(s=>s.parts??[]).filter(p=>contains(ref,p.ref));
  if(parts.length===1&&parts[0].role===kind&&parts[0].ref.url===ref.url)return parts[0];
}

function rustDefinition(symbols:RustSymbol[],ref:Ref,kind:RustSymbol["kind"]){
  const matches=symbols.filter(s=>s.kind===kind&&s.ref.start===ref.start&&
    (s.ref.end===ref.end||ref.start===ref.end));
  if(matches.length===1)return matches[0].title;
}

export function rustSuggestion(lines:string[],ref:Ref,kind?:Kind){
  if(!/\.rs$/i.test(ref.path)||kind==="block"||kind==="flow"||kind==="class")return;
  const symbols=rustSymbols(lines,ref);
  if(kind==="trait"||kind==="impl")return rustPart(symbols,ref,kind)?.info?.header;
  if(kind!=="call")return rustDefinition(symbols,ref,kind||"function");
  const text=scanRust(lines).clean.slice(ref.start-1,ref.end).join(" ");
  const methods=symbols.filter(s=>s.kind==="function"&&contains(s.ref,ref));
  const receiver=methods.length===1?methods[0].owner?.replace(/^trait /,""):undefined;
  const name=rustCallName(text,ref.path,receiver);
  if(!name)return;
  if(/^[A-Z]\w*::\w+$/.test(name)){
    const prefix=modulePath(ref.path);
    const candidates=symbols.filter(s=>s.kind==="function"&&s.title===prefix+"::"+name+"()");
    if(candidates.length===1)return candidates[0].title;
  }
  return name+"()";
}
