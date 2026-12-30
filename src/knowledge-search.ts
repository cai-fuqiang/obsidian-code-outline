import {declaration} from "./declarations";
import {searchFields,type IndexedNode} from "./vault-index";

export const identity=(n:IndexedNode)=>JSON.stringify([n.path,n.entry.id,n.entry.ref.url]);
export const revision=(n:IndexedNode)=>n.entry.ref.repo.toLowerCase()+"@"+n.entry.ref.sha;
const collator=new Intl.Collator(undefined,{numeric:true});
export const compare=(a:string,b:string)=>collator.compare(a,b);

export function parseIdentity(key:string):[string,string,string]{
  const parts:unknown=JSON.parse(key);
  if(!Array.isArray(parts)||parts.length!==3||!parts.every(value=>typeof value==="string"))
    throw Error("无效的节点标识。");
  return [parts[0],parts[1],parts[2]];
}
export const fileKey=(n:IndexedNode)=>n.entry.ref.repo.toLowerCase()+"/"+n.entry.ref.path;

export function nodeKind({entry:e}:IndexedNode){
  const decl=declaration(e);
  return decl?.field?"field":decl?"struct":e.kind||"plain";
}

// Compute suffixes against the full snapshot, so filtering never changes a label.
export function fileLabels(nodes:IndexedNode[]){
  const files=new Map<string,string[]>();
  const counts=new Map<string,number>();
  for(const node of nodes){
    const key=fileKey(node);
    if(files.has(key))continue;
    const parts=node.entry.ref.path.split("/");
    const labels=[parts.slice(-2).join("/")];
    for(let i=3;i<=parts.length;i++)labels.push(parts.slice(-i).join("/"));
    for(const label of labels)counts.set(label,(counts.get(label)||0)+1);
    files.set(key,labels);
  }
  return new Map([...files].map(([key,labels])=>[key,labels.find(s=>counts.get(s)===1)||key]));
}

export function searchRecord(node:IndexedNode,business?:string,qualified?:string){
  const title=node.entry.title;
  const lower=title.toLowerCase();
  const offset=/^(?:(?:pub|async|unsafe|struct|fn|enum|class|union|function)\s+)+/i.exec(title)?.[0].length||0;
  const initials:number[]=[];
  for(let i=offset;i<title.length;i++){
    if(/[\p{L}\p{N}]/u.test(title[i])&&(i===offset||/[\s_:./-]/.test(title[i-1])||
      (/[a-z]/.test(title[i-1])&&/[A-Z]/.test(title[i]))))initials.push(i);
  }
  return {node,business:business?.toLowerCase(),id:identity(node),kind:nodeKind(node),revision:revision(node),file:fileKey(node),
    lower,offset,name:lower.slice(offset).replace(/\(\)$/,""),initials,
    short:initials.map(i=>lower[i]).join(""),
    path:(fileKey(node)+"\n"+node.path).toLowerCase(),
    fields:[...searchFields(node),qualified].filter((v):v is string=>!!v).map(text=>({text,lower:text.toLowerCase()}))};
}
export type RecordData=ReturnType<typeof searchRecord>;
export type Hit={record:RecordData;score:number;positions:number[];excerpt:string;priority:number};

function rank(record:RecordData,terms:string[],priority:number):Hit|undefined{
  const {name,offset,lower,short,initials}=record;
  const positions:number[]=[];
  let score=0,excerpt="";
  for(const term of terms){
    // A complete abbreviation ("nf" for new_factory) beats an incidental
    // substring ("nf" in Config), even when Config sorts earlier by path.
    const index=lower.indexOf(term);
    if(term.length>1&&term===short&&index!==offset&&index!==0){
      score=Math.max(score,1.5);positions.push(...initials);continue;
    }
    if(index!==-1){
      score=Math.max(score,term===name||term===lower||name.endsWith("::"+term)?0:index===offset||index===0?1:2);
      for(let i=0;i<term.length;i++)positions.push(index+i);
      continue;
    }
    if(record.business?.includes(term)){
      score=Math.max(score,record.business===term?0.5:2);continue;
    }
    const start=short.indexOf(term);
    if(start!==-1){
      score=Math.max(score,3);
      positions.push(...initials.slice(start,start+term.length));continue;
    }
    let pos=offset-1;
    const before=positions.length;
    for(let i=0;i<term.length;i++){
      pos=lower.indexOf(term[i],pos+1);
      if(pos===-1)break;
      positions.push(pos);
    }
    if(pos!==-1){score=Math.max(score,4);continue;}
    positions.length=before;
    const field=record.fields.find(f=>f.lower.includes(term));
    if(!field)return;
    const path=record.path.includes(term);
    if(!excerpt||!path){
      const at=field.lower.indexOf(term);
      const from=Math.max(at-16,0);
      excerpt=(from?"…":"")+field.text.slice(from,at+term.length+36).replace(/\s+/g," ");
    }
    score=Math.max(score,path?5:6);
  }
  return {record,score,positions,excerpt,priority};
}

export function ranked(records:RecordData[],terms:string[],favorites:Set<string>,recent:string[],category?:(node:IndexedNode)=>number){
  const hits:Hit[]=[];
  const order=new Map(recent.map((id,i)=>[id,i+1]));
  for(const record of records){
    const hit=rank(record,terms,favorites.has(record.id)?0:order.get(record.id)??recent.length+1);
    if(hit)hits.push(hit);
  }
  return hits.sort((a,b)=>a.score-b.score||(category?category(a.record.node)-category(b.record.node):0)||a.priority-b.priority||compare(a.record.file,b.record.file)||
    a.record.node.entry.ref.start-b.record.node.entry.ref.start||compare(a.record.node.path,b.record.node.path));
}

export function highlight(el:HTMLElement,text:string,positions:number[]){
  if(!positions.length){el.textContent=text;return;}
  const marked=new Set(positions);
  for(let i=0;i<text.length;){
    const start=i++,match=marked.has(start);
    while(i<text.length&&marked.has(i)===match)i++;
    if(match)el.createEl("mark",{text:text.slice(start,i)});
    else el.append(text.slice(start,i));
  }
}
