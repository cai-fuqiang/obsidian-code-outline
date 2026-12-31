import type {Item,Progress,RoundData,Suggestion} from "./reading-types";
import {parseRef,type Ref} from "./source";
import {fileRange,label,sameFile} from "./ranges";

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
      const ref=parseRef(this.p.edits[item.id]?.url||item.url||"")||undefined;
      const key=ref?.url||item.id;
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
  warning(row:Row){
    const {result,error}=this.head(row);
    if(!row.ref)return row.item.reason||"缺少固定提交，请核对位置。";
    const text=this.edit(row).text;
    if(text!==undefined&&!text.trim())return "整理稿不能为空。";
    if(text&&(text.length>160||/[\r\n]/.test(text)))return "长批注，请核对写入方式。";
    if(this.check(row))return "旧稿可能已写入，请先核对。";
    if(error)return error;
    if(result?.reason)return result.reason;
    if(result&&(!result.source||!result.path||!result.target))return "需核对源码及归属。";
    if(row.peers.some(peer=>peer.ids!==row.ids&&this.state(peer)==="未处理"))return "同一位置有多条批注，请核对合并方式。";
    if(row.ids.some(id=>!this.byId.get(id)?.item.url))return "人工关联的位置，请核对后勾选。";
    return "";
  }
  safe(row:Row){
    return this.state(row)==="未处理"&&!!this.head(row).result&&!this.warning(row)&&
      !row.ids.some(id=>this.byId.get(id)?.item.needsReview);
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
      if(query&&![item.text,this.edit(row).text,location(row),group(this.head(row))].join(" ").toLowerCase().includes(query))return false;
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
    if(rows.some(r=>this.check(r)))return "请先核对旧稿与笔记。";
    if(!this.sharedFile(rows))return "只能合并同一文件、同一提交的批注。";
    return "";
  }
  combine(rows:Row[]){
    if(this.mergeReason(rows))return false;
    rows.sort((a,b)=>a.item.seq-b.item.seq);
    const ids=rows.map(r=>r.item.id),edit=this.edit(rows[0]);
    this.p.merges.push(ids);
    this.p.edits[ids[0]]={url:edit.url,reviewed:edit.reviewed,text:rows.map(r=>this.edit(r).text??r.item.text).join("；")};
    this.p.current=ids[0];
    this.select(rows,true);
    return true;
  }
  split(row:Row){
    this.p.merges=this.p.merges.filter(ids=>ids!==row.ids);
    const edit=this.edit(row);
    // Restore each original draft rather than applying a merged paragraph
    // to the first line as well as the subsequent individual annotations.
    this.p.edits[row.ids[0]]={url:edit.url,reviewed:edit.reviewed};
    this.select([row],false);
  }
}
