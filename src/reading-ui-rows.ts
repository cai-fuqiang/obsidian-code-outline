import {action} from "./reading-ui-parts";
import {planBatch,type BatchInput} from "./reading-merge";
import type {Edit,Item,Patch,Progress,RoundData,Suggestion} from "./reading-types";
import {parseRef,type Ref} from "./source";
import {siblingImpact} from "./reading-node";
import {contains,fileRange,label,rangeKey,sameFile,segmentedRange} from "./ranges";

export type Row={
  item:Item; ids:string[]; ref?:Ref; key:string; peers:Row[]; result?:Suggestion; error?:string;
};

export const kinds={question:"疑问",note:"观察",important:"重点"};
export const filters=["全部","未处理","待确认","疑问","重点","已选","暂留","忽略","已写入","已撤回"];
export function group(row:Row){
  const {ref,result}=row;
  return ref?[ref.repo,ref.sha,ref.path,result?.group||"待核对"].join(" / "):"待定位 · "+row.item.file;
}
export function location(row:Row){
  return row.ref?row.ref.path+" "+label(row.ref):row.item.file+" L"+row.item.start+"–"+row.item.end;
}

// Each original stays in reading order even when a single decision covers
// several of them. All changes to a merged selection operate on every ID.
export class ReadingRows {
  readonly p:Progress;
  readonly rows:Row[]=[];
  readonly byId=new Map<string,Row>();
  private locked:Set<string>;
  constructor(readonly data:RoundData){
    this.p=data.progress;
    this.locked=new Set(data.blocked);
    const sets=new Map<string,string[]>(),positions=new Map<string,Row[]>();
    for(const merge of this.p.merges)for(const id of merge)sets.set(id,merge);
    for(const item of [...data.items].sort((a,b)=>a.seq-b.seq)){
      const base=parseRef(this.p.edits[item.id]?.url||item.url||"")||undefined;
      const spans=item.record?.targetRef?.source.ranges;
      const ref=base&&spans&&spans.length>1?segmentedRange(base,spans):base;
      const key=ref?rangeKey(ref):item.id;
      const peers=positions.get(key)??[];
      positions.set(key,peers);
      const row={item,ids:sets.get(item.id)??[item.id],ref,key,peers};
      this.rows.push(row);
      this.byId.set(item.id,row);
      peers.push(row);
    }
  }
  edit(row:Row){return this.p.edits[row.ids[0]]??{};}
  head(row:Row){return this.byId.get(row.ids[0])!;}
  state(row:Row){
    const {item}=row;
    if(item.unavailable)return "只读";
    if(item.withdrawn)return "已撤回";
    if(this.data.receipts[item.id])return "已写入";
    if(this.locked.has(item.id))return "写入中断";
    const state=this.edit(row).state;
    if(state==="ignored")return "忽略";
    if(state==="later")return "暂留";
    return "未处理";
  }
  check(row:Row){
    return row.ids.some(id=>this.byId.get(id)?.item.needsReview&&!this.p.edits[id]?.reviewed);
  }
  private issues=new Map<string,string>();
  private hierarchy=new Map<string,string[]>();
  private checked?:{edits:string;results:(Suggestion|undefined)[]};
  private candidate(row:Row,edit=this.edit(row),result=row.result,ref=result?.analysis?.ref):BatchInput|undefined{
    if(!ref||!result?.analysis||!result.path||!result.target)return;
    const {analysis,path}=result,mode=edit.mode??result.mode,target=edit.target??result.target;
    const text=edit.text??row.ids.map(id=>this.byId.get(id)!.item.text).join("；");
    return {p:{ids:row.ids,node:edit.node,text,mode,target,ref,path},mode,target,
      plan:{path,analysis,exists:!!analysis.tree.text,existingOnly:[],parsed:undefined}};
  }
  // Reuse each pass across changes of filter, selection, and scroll position.
  // Preflight uses the real Markdown planner, including its parse-back checks.
  recheck(){
    if(this.data.round.format!==2)return;
    const edits=JSON.stringify(this.p.edits);
    if(this.checked?.edits===edits&&this.rows.every((r,i)=>r.result===this.checked!.results[i]))return;
    this.checked={edits,results:this.rows.map(r=>r.result)};
    this.issues.clear();this.hierarchy.clear();
    const groups=new Map<string,BatchInput[]>();
    for(const row of this.rows){
      if(row!==this.head(row)||this.state(row)!=="未处理")continue;
      const edit=this.edit(row);
      if(edit.incoming||edit.recheck||edit.adopted===false)continue;
      const c=this.candidate(row);
      if(!c)continue;
      const group=groups.get(c.plan.path)??[];
      group.push(c);groups.set(c.plan.path,group);
    }
    for(const rows of groups.values()){
      const result=planBatch(rows,new Set(rows.flatMap(r=>r.p.ids)));
      result.issues.forEach((reason,id)=>this.issues.set(id,reason));
      result.hierarchy.forEach((children,id)=>this.hierarchy.set(id,children));
    }
  }
  renderHierarchy(host:HTMLElement,row:Row,onChange:(ids:string[])=>void){
    const ids=this.hierarchy.get(row.item.id);
    if(!ids)return;
    const children=ids.map(id=>this.byId.get(id)!);
    const names=children.map(r=>"#"+r.item.seq+" "+(this.edit(r).node?.title||r.item.text)+" "+label(r.ref!));
    const box=host.createDiv("co-round-bar co-round-hierarchy");
    box.createSpan({text:"└ 建议将 "+names.join("、")+" 作为其子节点",cls:"co-round-grow"});
    action(box,"采用建议层级",()=>{
      for(const child of children){
        const edit=this.edit(child);
        this.p.edits[child.ids[0]]={...edit,target:undefined,path:row.result!.path,
          node:{...edit.node!,parentRecord:row.item.id}};
      }
      onChange([row.item.id,...children.flatMap(r=>r.ids)]);
    });
  }
  // Dry run only. The open editor may supply a suggestion which has not been
  // adopted or persisted. Never share a write token with this projection.
  structure(row:Row,edit:Edit,ref:Ref,result:Suggestion,scope:readonly string[]=this.p.selected):
      {patch?:Patch;issues:Map<string,string>}{
    const requested=new Set([...scope,...row.ids]),rows:BatchInput[]=[],seen=new Set<Row>();
    const visit=(r:Row)=>{
      if(seen.has(r)||this.state(r)!=="未处理")return;
      seen.add(r);
      const e=r===row?edit:this.edit(r);
      if(r!==row&&(e.adopted===false||e.incoming||e.recheck))return;
      const candidate=r===row?this.candidate(r,e,result,ref):this.candidate(r);
      if(!candidate||candidate.plan.path!==result.path)return;
      const parent=e.node?.parentRecord&&this.byId.get(e.node.parentRecord);
      if(parent)visit(parent);
      rows.push(candidate);
    };
    for(const r of this.rows)if(requested.has(r.item.id))visit(this.head(r));
    return planBatch(rows,requested);
  }
  warning(row:Row){
    const {result,error}=this.head(row);
    if(!row.ref)return row.item.reason||"缺少固定提交，请核对位置。";
    const {text,node,mode,incoming,recheck,adopted}=this.edit(row);
    const prior=this.edit(row).prior;
    if(row.ids.length>1&&(prior?.incoming||prior?.recheck||prior?.adopted===false))return "请先拆开合并，核对原稿。";
    if(recheck)return recheck;
    if(adopted===false)return "审核稿尚未采用，请确认归档方式";
    const issue=this.issues.get(row.ids[0]);
    if(issue)return issue;
    if(incoming)return "新修订与审核稿存在分歧";
    const parent=node?.parentRecord;
    if(parent){
      const p=this.byId.get(parent);
      if(!p?.ref||!contains(p.ref,row.ref)||this.state(p)!=="未处理"||this.edit(p).mode!=="block")return "父级待定，请核对归属";
    }
    if(node&&mode==="block"&&result?.analysis){
      const a=result.analysis;
      if(a.sameRange.length)return "同范围节点已存在";
      if(node.wrap?.length||node.relocated)return "请核对范围或子树变化";
      if(a.fn&&contains(row.ref,a.fn.ref)!==(node.kind==="function"))return "请核对完整函数范围";
      if(!a.fn&&node.kind==="function")return "无法识别完整函数";
      if(siblingImpact(a.tree,result.target,row.ref).peers.length)return "选区涉及已有节点";
    }
    if(row.item.record?.form==="quick"&&!node&&row.item.kind==="question")return "疑问尚未选择节点或行批注";
    if(text!==undefined&&!text.trim())return "整理稿不能为空。";
    if(text&&(text.length>160||/[\r\n]/.test(text)))return "长批注，请核对写入方式。";
    if(this.check(row))return "旧稿可能已写入，请先核对。";
    if(error)return error;
    if(result?.reason)return result.reason;
    if(result&&(!result.source||!result.path||!result.target))return "需核对源码及归属。";
    if(mode!=="update"&&row.peers.some(peer=>peer.ids!==row.ids&&this.state(peer)==="未处理"&&this.edit(peer).mode!=="update"&&
      (!result?.path||!this.head(peer).result?.path||this.head(peer).result?.path===result.path)))return "同一位置有多条批注，请核对合并方式。";
    if(row.ids.some(id=>!this.byId.get(id)?.item.url))return "人工关联的位置，请核对后勾选。";
    return "";
  }
  safe(row:Row,seen=new Set<string>()):boolean{
    if(seen.has(row.item.id))return false;
    seen.add(row.item.id);
    const parent=this.edit(row).node?.parentRecord;
    return this.state(row)==="未处理"&&!!this.head(row).result&&!this.warning(row)&&
      !row.ids.some(id=>this.byId.get(id)?.item.needsReview)&&(!parent||this.safe(this.byId.get(parent)!,seen));
  }
  selected(row:Row){return this.p.selected.includes(row.item.id);}
  select(rows:Row[],checked:boolean){
    const selected=new Set(this.p.selected);
    for(const row of rows)for(const id of row.ids){
      if(checked)selected.add(id);else selected.delete(id);
    }
    this.p.selected=[...selected];
  }
  visible(){
    const query=this.p.query?.trim().toLowerCase(),filter=this.p.filter??"全部";
    const rows=this.rows.filter(row=>{
      const {item}=row,state=this.state(row);
      if(this.p.topic&&item.roundId!==this.p.topic)return false;
      if(query&&![item.topic,item.record?.content.title,item.record?.content.detail,item.text,this.edit(row).text,this.head(row).result?.path,location(row),group(this.head(row))].join(" ").toLowerCase().includes(query))return false;
      if(filter==="需要判断")return state==="未处理"&&!this.safe(row);
      if(filter==="可批量确认")return this.safe(row);
      if(filter==="已选")return this.selected(row);
      if(filter==="待确认")return state==="写入中断"||state==="未处理"&&!!this.warning(row);
      return filter==="全部"||filter===state||filter===kinds[item.kind];
    });
    if(this.p.grouped)rows.sort((a,b)=>group(this.head(a)).localeCompare(group(this.head(b)))||
      (a.ref?.start??a.item.start)-(b.ref?.start??b.item.start)||(a.ref?.end??a.item.end)-(b.ref?.end??b.item.end)||a.item.seq-b.item.seq);
    return rows;
  }
  private sharedFile(rows:Row[]){
    const ref=rows[0]?.ref;
    return ref&&rows.every(r=>r.ref&&sameFile(ref,r.ref))?ref:undefined;
  }
  span(rows:Row[]){
    const ref=this.sharedFile(rows);
    if(!ref)return;
    if(this.singleMerge(rows)&&this.edit(rows[0]).touched?.includes("url"))return this.head(rows[0]).ref;
    return fileRange(ref,Math.min(...rows.map(r=>r.ref!.start)),Math.max(...rows.map(r=>r.ref!.end)));
  }
  singleMerge(rows:Row[]){
    const ids=rows[0]?.ids;
    return rows.length>1&&rows.length===ids.length&&rows.every(r=>r.ids===ids);
  }
  mergeReason(rows:Row[]){
    if(rows.length<2)return "请至少勾选两条批注。";
    if(this.singleMerge(rows))return "所选批注已合并，无需再次合并。";
    if(rows.some(r=>r.ids.length>1))return "所选批注包含合并组。如需重新组合，请先拆开合并。";
    if(rows.some(r=>this.state(r)!=="未处理"))return "只能合并未处理的批注。";
    if(rows.some(r=>this.edit(r).mode==="update"))return "正式节点修改请按字段核对。";
    if(rows.some(r=>{const e=this.edit(r);return e.incoming||e.recheck||e.adopted===false;}))
      return "请先核对修订分歧并确认归档方式。";
    if(rows.some(r=>this.check(r)))return "请先核对旧稿与笔记。";
    if(!this.sharedFile(rows))return "只能合并同一文件、同一提交的批注。";
    return "";
  }
  combine(rows:Row[]){
    if(this.mergeReason(rows))return false;
    rows.sort((a,b)=>a.item.seq-b.item.seq);
    const ids=rows.map(r=>r.item.id),edit=this.edit(rows[0]);
    this.p.merges.push(ids);
    const texts=rows.map(r=>{
      const e=this.edit(r);
      return e.node?[e.node.title,e.node.note,e.node.detail].filter(Boolean).join("\n"):e.text??r.item.text;
    });
    this.p.edits[ids[0]]={prior:edit,revision:edit.revision,url:edit.url,reviewed:edit.reviewed,text:texts.join(edit.revision?"\n\n":"；")};
    this.p.current=ids[0];
    this.select(rows,true);
    return true;
  }
  split(row:Row){
    this.p.merges=this.p.merges.filter(ids=>ids!==row.ids);
    const edit=this.edit(row);
    // Restore each original draft rather than applying a merged paragraph
    // to the first line as well as the subsequent individual annotations.
    this.p.edits[row.ids[0]]=edit.prior??{revision:edit.revision,url:edit.url,reviewed:edit.reviewed};
    this.select([row],false);
  }
}
