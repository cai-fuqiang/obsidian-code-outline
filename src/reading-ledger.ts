import type {App,MarkdownView} from "obsidian";
import {fingerprint} from "./editor-candidates";
import {atomic,optional,readJson,type ReadingFiles} from "./reading-files";
import type {Patch,RoundData,Written} from "./reading-types";

type Intent={path:string;digest:string;receipts:Record<string,Written>};

// The journal contains only evidence, never a replayable patch or approval.
// Called under the vault's local review lock, one atomic update per note.
export class ReadingLedger {
  private constructor(private app:App,private dir:string,private data:RoundData,private pending:Intent[]){}
  static async open(app:App,files:ReadingFiles,data:RoundData){
    const dir=files.path(data.round.id);
    const pending=await optional(readJson<Intent[]>(dir+"/writing.json"))??[];
    return new ReadingLedger(app,dir,data,pending);
  }
  async begin(patch:Patch){
    const receipts:Record<string,Written>={};
    for(const item of this.data.items){
      const blockId=patch.blocks[item.id];
      if(blockId)receipts[item.id]={blockId,revision:item.revision,path:patch.path,writtenAt:Date.now()};
    }
    const row={path:patch.path,digest:await fingerprint(patch.after),receipts};
    await this.set([...this.pending,row]);
    return row;
  }
  private async set(rows:Intent[]){
    await atomic(this.dir+"/writing.json",rows);
    this.pending=rows;
  }
  async complete(row:Intent){
    const receipts={...this.data.receipts,...row.receipts};
    await atomic(this.dir+"/receipts.json",receipts);
    this.data.receipts=receipts;
    await this.set(this.pending.filter(r=>r!==row));
  }
  async release(itemId:string){
    const row=this.pending.find(r=>r.receipts[itemId]);
    if(!row)throw Error("该项已核对，请刷新。");
    await this.set(this.pending.filter(r=>r!==row));
  }
  private async matches(row:Intent){
    const file=this.app.vault.getFileByPath(row.path);
    if(!file)return false;
    const text=await this.app.vault.read(file);
    for(const leaf of this.app.workspace.getLeavesOfType("markdown")){
      const view=leaf.view as MarkdownView;
      if(view.file?.path===row.path&&view.getMode()==="source"&&view.editor.getValue()!==text)return false;
    }
    return await fingerprint(text)===row.digest;
  }
  async reconcile(){
    for(const row of this.pending){
      const ids=Object.keys(row.receipts);
      if(ids.every(id=>this.data.receipts[id])){
        await this.set(this.pending.filter(r=>r!==row));continue;
      }
      const same=ids.every(id=>this.data.items.some(a=>a.id===id&&a.revision===row.receipts[id].revision));
      if(same&&await this.matches(row).catch(()=>false)){
        await this.complete(row);
      }else{
        this.data.blocked.push(...ids);
        this.data.issues.push(row.path+" · 写入中断，当前内容与预期不符。请核对笔记，再决定是否重新整理。");
      }
    }
  }
}
