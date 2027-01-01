import type {Analysis} from "./archive";
import {sameFileIdentity} from "./ownership";
import {contains,intersects,label,rangeKey} from "./ranges";
import {keys,siblingImpact} from "./reading-node";
import type {Mode,NodeInput,Proposal} from "./reading-types";
import {parseRef,type Ref} from "./source";

type Candidate={p:Proposal;plan:{analysis:Analysis;path:string};target:string;mode:Mode};
type Child={row:Candidate;ref:Ref;middle?:NonNullable<NodeInput["middle"]>};
export const middleChain=(node?:NodeInput)=>node?.middles??(node?.middle?[node.middle]:[]);
const idOf=(row:Candidate)=>row.p.ids[0];

// This pass is shared by queue classification and actual preview. It only
// diagnoses conflicts. A containment hint is never an implicit parent change.
export function analyzeBatch(rows:Candidate[]){
  const issues=new Map<string,string>(),hierarchy=new Map<string,string[]>();
  const definitions=new Map<string,Candidate[]>(),siblings=new Map<string,Child[]>();
  const writes=new Map<string,{row:Candidate;value:string;append:boolean}[]>();
  const byId=new Map(rows.map(row=>[idOf(row),row]));
  const problem=(row:Candidate,reason:string)=>{
    for(const id of row.p.ids)if(!issues.has(id))issues.set(id,reason);
  };
  const files=new Map<string,Candidate[]>();
  const write=(key:string,row:Candidate,value:string,append=false)=>{
    const changes=writes.get(key)??[];
    changes.push({row,value,append});writes.set(key,changes);
  };
  for(const row of rows){
    const {p,target,mode,plan:{analysis:a,path}}=row;
    const {node,ref}=p,chain=middleChain(node);
    const parent=node?.parentRecord,dependency=parent?byId.get(parent):undefined;
    if(parent&&(!dependency||dependency.mode!=="block"||dependency.p.ids.length!==1||
      dependency.plan.path!==path||!contains(dependency.p.ref,ref)||contains(ref,dependency.p.ref))){
      problem(row,"拟建父级缺失，或范围、文件、版本与归档笔记不符");continue;
    }
    if(mode==="update"&&node?.base){
      const base=node.base;
      for(const k of keys)if(node[k]!==base[k])write(JSON.stringify([path,target,node.line,k]),row,node[k]);
      continue;
    }
    const file=files.get(path)??[];
    file.push(row);files.set(path,file);
    const fn=target==="@function"&&a.fn?rangeKey(a.fn.ref):"";
    let owner=parent?["local",parent]:[target,fn];
    if(!fn&&node?.kind==="function"&&mode==="block"&&target==="@pending"&&!parent&&node.manualDefinition===ref.url){
      const key=JSON.stringify([path,rangeKey(ref)]),group=definitions.get(key)??[];
      group.push(row);definitions.set(key,group);
      continue;
    }
    if(fn&&!parent){
      if(node?.functionTitle?.trim())write(JSON.stringify([path,fn,"function"]),row,node.functionTitle.trim());
      if(mode==="block"&&node?.kind==="function"){
        const key=JSON.stringify([path,fn]),group=definitions.get(key)??[];
        group.push(row);definitions.set(key,group);
        if(node.title.trim())write(JSON.stringify([path,fn,"function"]),row,node.title.trim());
        continue;
      }
    }
    if(mode==="note"||mode==="detail"){
      if(!target.startsWith("@"))write(JSON.stringify([path,target,null,mode]),row,p.text,true);
      continue;
    }
    if(mode!=="block"&&mode!=="line")continue;
    if(mode==="block"&&a.sameRange.length){problem(row,"同范围节点已存在，请核对补充方式");continue;}
    let outer=dependency?dependency.p.ref:a.tree.byId.get(target)?.entry.ref??(fn?a.fn?.ref:undefined);
    for(const middle of [...chain,undefined]){
      const r=middle?parseRef(middle.url):ref;
      if(!middle&&mode==="line"){
        if(ref.start!==ref.end||node&&(node.title||node.detail||!node.note.trim()))problem(row,"行批注只能保存一行简注");
        const key=parent||chain.length||target.startsWith("@")?JSON.stringify([path,owner,ref.url]):JSON.stringify([path,target,ref.start,"note"]);
        write(key,row,p.text,true);
        break;
      }
      if(!r||outer&&(!contains(outer,r)||contains(r,outer))||middle&&!contains(r,ref)){
        problem(row,"父级必须严格包含子节点，请核对范围、文件和版本");break;
      }
      if(!parent&&owner.length===2){
        const {peers,conflict}=siblingImpact(a.tree,target,r);
        if(conflict)problem(row,"与已有「"+conflict.entry.title+"」"+label(conflict.entry.ref)+" 冲突");
        else if(peers.length&&(middle||JSON.stringify(node?.wrap)!==JSON.stringify(peers.map(n=>n.entry.id))))
          problem(row,"选区涉及已有节点，请确认是否包裹子树");
      }
      const key=JSON.stringify([path,owner,r.url.split("#")[0]]);
      const children=siblings.get(key)??[];
      children.push({row,ref:r,middle});siblings.set(key,children);
      outer=r;owner=[...owner,rangeKey(r)];
    }
  }
  for(const file of files.values())if(file.some(r=>!sameFileIdentity(r.p.ref,file[0].p.ref)))
    for(const row of file)problem(row,"同一目标笔记对应多个源码文件，请核对归档位置");
  for(const group of definitions.values())if(group.length>1)
    for(const row of group)problem(row,"同一范围重复创建函数定义，请保留一份定义或合并");
  for(const group of writes.values()){
    if(group.length<2)continue;
    const appends=group.filter(g=>g.append);
    if(appends.length===group.length){
      if(group[0].row.mode==="line")for(const {row} of group)problem(row,"同一行有多条批注，请核对合并方式");
    }else if(appends.length||group.some(g=>g.value!==group[0].value))
      for(const {row} of group)problem(row,"同一正式节点字段、行批注或父函数标题存在不同修改");
  }
  const candidates=new Map<Candidate,Candidate[]>();
  const blocked=new Set<Candidate>();
  for(const children of siblings.values()){
    children.sort((a,b)=>a.ref.start-b.ref.start||b.ref.end-a.ref.end);
    for(const [i,a] of children.entries())for(let j=i+1;j<children.length;j++){
      const b=children[j];
      if(b.ref.start>a.ref.end)break;
      if(!intersects(a.ref,b.ref))continue;
      const ab=contains(a.ref,b.ref),ba=contains(b.ref,a.ref);
      if(ab&&ba&&a.middle&&b.middle&&a.middle.title===b.middle.title&&a.middle.kind===b.middle.kind)continue;
      const hint=ab&&ba?"相同范围有不同分析":ab||ba?"拟建节点存在包含关系，请核对层级":"拟建范围部分交叉";
      problem(a.row,hint+" · "+label(b.ref));problem(b.row,hint+" · "+label(a.ref));
      if(ab===ba||a.middle||b.middle){
        blocked.add(a.row);blocked.add(b.row);continue;
      }
      const parent=ab?a.row:b.row,child=ab?b.row:a.row;
      if(parent.p.ids.length!==1||!parent.p.node||!child.p.node||child.p.node.wrap?.length||
        child.p.node.placement?.ref||middleChain(child.p.node).length)continue;
      const options=candidates.get(child)??[];
      options.push(parent);candidates.set(child,options);
    }
  }
  for(const [child,options] of candidates){
    const parent=options.find(p=>options.every(q=>contains(q.p.ref,p.p.ref)));
    if(!parent||blocked.has(parent)||blocked.has(child))continue;
    const ids=hierarchy.get(idOf(parent))??[];
    ids.push(idOf(child));hierarchy.set(idOf(parent),ids);
  }
  return {issues,hierarchy};
}
