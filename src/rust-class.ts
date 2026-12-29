import {Text} from "@codemirror/state";
import type {SyntaxNode} from "@lezer/common";
import {parser} from "@lezer/rust";
import type {Declaration} from "./declarations";
import type {FieldDraft} from "./modal";
import {contains,fileRange,expanded} from "./ranges";
import type {Ref} from "./source";

export type ClassMember={
  kind:"struct"|"function"|"block"|"global";
  title:string;
  ref:Ref;
  declaration?:Declaration;
  fields?:Omit<FieldDraft,"id">[];
};
export type ClassDraft=Omit<ClassMember,"fields">&{id:string;fields?:FieldDraft[]};
export type RustClass={name:string;ref:Ref;members:ClassMember[]};

function* items(list:SyntaxNode) {
  for(let node=list.firstChild;node;node=node.nextSibling){
    const item=node.name==="AttributeItem"?node.lastChild:node;
    if(item)yield item;
  }
}

// Parse the whole file so a selection inside a comment, macro or method can
// never turn into a top-level item just because its surrounding lines are gone.
export function rustClasses(lines:string[],selection:Ref,aliasesIn?:Ref):RustClass[] {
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
  const groups=new Map<string,RustClass>();
  const aliases=new Map<string,ClassMember>();
  function visit(list:SyntaxNode,scope:string) {
    for(const item of items(list)){
      if(item.from>=end)break;
      if(item.to<=start)continue;
      const body=item.getChild("DeclarationList");
      if(item.name==="ModItem"&&body){
        visit(body,scope+raw(item.getChild("BoundIdentifier"))+"::");
        continue;
      }
      if(aliasesIn&&item.name==="TypeItem"&&item.getChild(";")){
        const name=raw(item.getChild("TypeIdentifier"));
        aliases.set(scope+name,{kind:"block",title:"type "+name,ref:range(item)});
      }
      if(!["StructItem","EnumItem","ImplItem","TraitItem"].includes(item.name))continue;
      const ref=range(item);
      if(!contains(selection,ref))continue;
      // Error recovery may synthesize closing delimiters for incomplete input.
      let invalid=false;
      item.cursor().iterate(n=>{if(n.type.isError)invalid=true;});
      if(invalid)continue;
      const impl=item.name==="ImplItem",trait=item.name==="TraitItem";
      const separator=item.getChild("for");
      const types=Array.from(items(item)).filter(n=>path(n));
      const name=impl?path(types.at(-1)):raw(item.getChild("TypeIdentifier"));
      if(!name||impl&&(!body||types.length!==(separator?2:1)))continue;
      const key=scope+(trait?"trait ":"")+name;
      const group=groups.get(key)??{name:key,ref,members:[] as ClassMember[]};
      group.ref=expanded(group.ref,ref);
      groups.set(key,group);
      const members=group.members;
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
        members.push({kind:"struct",title:"struct "+name,ref,declaration,fields});
      }else if(item.name==="EnumItem"){
        members.push({kind:"block",title:"enum "+name,ref});
        for(const variant of item.getChild("EnumVariantList")?.getChildren("EnumVariant")||[]){
          members.push({kind:"block",title:name+"::"+raw(variant.getChild("Identifier")),ref:range(variant)});
        }
      }else if(body){
        const owner=separator?"<"+name+" as "+path(types[0])+">":name;
        for(const member of items(body)){
          const fn=member.name==="FunctionItem",constant=member.name==="ConstItem";
          if(!fn&&!constant&&!["TypeItem","AssociatedType"].includes(member.name))continue;
          const id=member.getChild(fn||constant?"BoundIdentifier":"TypeIdentifier");
          if(!id)continue;
          const kind=fn&&member.getChild("Block")?"function":constant?"global":"block";
          members.push({kind,title:owner+"::"+raw(id)+(fn?"()":""),ref:range(member)});
        }
      }
    }
  }
  visit(parser.parse(text).topNode,"");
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
  return [...groups.values()].filter(group=>group.members.length);
}
