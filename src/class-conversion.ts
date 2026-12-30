import {declaration} from "./declarations";
import {blockIdLines,nodeText,type Entry} from "./formats";
import type {FormValue} from "./modal";
import {expanded,fileRange} from "./ranges";
import {methodEvidence,rustClasses,type ClassMember} from "./rust-class";
import {legacyRustName} from "./rust-titles";
import {allocateId,applyText} from "./transfer";
import {OutlineTree,retab} from "./tree";

export function canConvertClass(entry:Entry){
  return /\.rs$/i.test(entry.ref.path)&&declaration(entry)?.field==="";
}

// Keep the declaration ID on the structure. Links to its fields and to each
// existing method must keep targeting the original blocks after wrapping.
export function prepareClass(tree:OutlineTree,id:string,lines:string[]){
  const {root,nodes}=tree.exportSubtree(id);
  const entry=root.entry,d=declaration(entry);
  if(!d||!canConvertClass(entry))throw Error("请选择 Rust 数据结构。");
  if(root.parent?.entry.kind==="class")throw Error("该数据结构已经属于 Rust class。");
  if(entry.ref.end>lines.length)throw Error("声明范围超出文件，请先修正行号。");
  const groups=rustClasses(lines,fileRange(entry.ref,1,lines.length),entry.ref);
  const matches=groups.flatMap(group=>group.members.filter(m=>m.declaration?.name===d.name&&
    m.ref.start<=entry.ref.end&&entry.ref.start<=m.ref.end).map(struct=>({group,struct})));
  if(matches.length!==1)throw Error("原范围内未找到唯一的 struct "+d.name+"，请核对结构名和行号。");
  const {group,struct}=matches[0];
  const direct=nodes.filter(n=>n.parent===root);
  const fields=direct.filter(n=>declaration(n.entry)?.field);
  const missingFields=(struct.fields||[]).filter(f=>!fields.some(n=>{
    const old=n.entry;
    return declaration(old)?.field===f.field||old.ref.url===f.ref.url&&
      struct.fields?.filter(other=>other.ref.url===f.ref.url).length===1;
  }));
  const moved=new Set<string>(),missing:ClassMember[]=[];
  const existing=new Map<string,typeof nodes>();
  for(const node of nodes.slice(1)){
    const e=node.entry;
    if(declaration(e)||e.kind==="call")continue;
    const list=existing.get(e.ref.url)??[];
    list.push(node);
    existing.set(e.ref.url,list);
  }
  for(const member of group.members){
    if(member.kind==="struct")continue;
    const matches=(existing.get(member.ref.url)||[]).filter(({entry:e})=>
      member.method?e.kind==="function"&&e.rustMethod===member.method.qualified:
      e.kind===member.kind||!e.kind||e.kind==="block");
    if(!matches.length){missing.push(member);continue;}
    for(const n of matches)if(n.parent===root)moved.add(n.entry.id);
  }
  const methods=direct.filter(n=>moved.has(n.entry.id));
  const renames=new Map<Entry,string>();
  const qualify=(e:Entry,title:string)=>{
    if(e.title!==title&&legacyRustName(e.title,title,e.ref.path))renames.set(e,title);
  };
  qualify(entry,struct.title);
  for(const {entry:e} of methods){
    const candidates=group.members.filter(m=>m.kind===e.kind&&m.ref.url===e.ref.url&&m.method?.qualified===e.rustMethod&&legacyRustName(e.title,m.title,e.ref.path));
    if(candidates.length===1)qualify(e,candidates[0].title);
  }
  for(const {entry:e} of fields){
    const name=declaration(e)?.field;
    if(struct.fields?.some(f=>f.field===name&&f.ref.url===e.ref.url))qualify(e,group.name+"."+name);
  }
  const used=new Set(blockIdLines(tree.text).keys());
  const fresh=()=>{const next=allocateId(used);used.add(next);return next;};
  const classId=fresh(),parentId=root.parent?.entry.id||"";
  const indent=entry.indent;
  const nested=root.firstChild?.entry.indent??indent+(indent.includes("\t")?"\t":"  ");
  const ref=expanded(entry.ref,group.ref);
  const draft:FormValue={ref,kind:"class",title:group.name,note:"",detail:"",lineNotes:new Map(),parentId};
  const build=(correct:boolean,complete:boolean,rename:boolean,compact=false)=>{
    const target=correct?struct.ref:entry.ref;
    if(compact&&methods.length)throw Error("原结构体下已有方法，请保留其实现范围。");
    const additions=complete&&!compact?missing:[];
    const newFields=complete?missingFields.map(field=>({...field,id:fresh()})):[];
    const changes=tree.edit(root,{...entry,title:rename?renames.get(entry)??entry.title:entry.title,kind:"struct",ref:target,parentId,fields:newFields,
      declaration:{name:d.name,ref:target,root:target}});
    if(rename)for(const [e,title] of renames){
      if(e===entry)continue;
      changes.push(...tree.edit(tree.byId.get(e.id)!,{...e,title,parentId:id}));
    }
    // Reparse the corrected subtree to retain inherited field ranges and
    // the original spelling of details, annotations and custom metadata.
    const revised=new OutlineTree(applyText(tree.text,changes));
    const original=revised.byId.get(id)!;
    const parents=new Map<string,string>([[id,classId]]);
    for(const f of newFields)parents.set(f.id,id);
    const structure=[revised.text.slice(original.entry.from,original.entry.to)];
    const fieldSlots:number[]=[],fieldRows:{start:number;text:string}[]=[];
    let cursor=original.entry.to;
    const children:{start:number;text:string}[]=[];
    for(const node of revised.nodes.slice(original.index+1,original.index+original.count+1)){
      if(node.parent!==original)continue;
      if(revised.text.slice(cursor,node.entry.from)!=="\n")throw Error("请先整理数据结构中的混排内容。");
      cursor=node.end;
      const raw=revised.text.slice(node.entry.from,node.end);
      if(moved.has(node.entry.id)){
        parents.set(node.entry.id,classId);
        children.push({start:node.entry.ref.start,text:retab(raw,node.entry.indent,nested)});
      }else{
        if(declaration(node.entry)?.field){
          fieldSlots.push(structure.length);
          fieldRows.push({start:node.entry.ref.start,text:raw});
        }
        structure.push(raw);
      }
    }
    if(newFields.length){
      fieldRows.sort((a,b)=>a.start-b.start);
      fieldSlots.forEach((slot,i)=>structure[slot]=fieldRows[i].text);
    }
    for(const member of additions){
      const child=fresh();
      parents.set(child,classId);
      children.push({start:member.ref.start,text:nodeText({...member,fields:undefined,parentId:classId,note:"",detail:"",lineNotes:new Map()},child,nested)});
    }
    children.sort((a,b)=>a.start-b.start);
    const insert=[nodeText({...draft,ref:compact?target:ref},classId,indent),retab(structure.join("\n"),indent,nested),...children.map(c=>c.text)].join("\n");
    const change={from:entry.from,to:root.end,insert};
    const next=new OutlineTree(applyText(tree.text,[change]));
    tree.verifyProtected(next,{verifiedMembers:true,rustMethods:methodEvidence(group.members)});
    const added=1+newFields.length+additions.length;
    if(next.nodes.length!==tree.nodes.length+added||
       next.byId.get(classId)?.entry.kind!=="class"||next.byId.get(id)?.entry.ref.url!==target.url||
       [...parents].some(([child,parent])=>next.byId.get(child)?.parent?.entry.id!==parent||next.byId.get(child)?.entry.unsafeMetadata))
      throw Error("转换会影响节点归属，请检查大纲缩进和声明范围。");
    return {change,parents,classId,parentId,rustMembers:group.members};
  };
  const separated=group.parts.some((p,i,parts)=>i>0&&p.ref.start>parts[i-1].ref.end+1);
  return {name:group.name,struct,ref,renames,methods:methods.map(n=>n.entry),missing,missingFields,build,separated};
}
