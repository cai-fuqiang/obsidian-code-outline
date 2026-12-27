import {App,Modal,Notice} from "obsidian";
import type {EditorView} from "@codemirror/view";
import {candidateNodes,reviewedNode,reviewRelations,deliveryState,fingerprint,type Choice} from "./editor-candidates";
import type {EditorBridge} from "./editor-bridge";
import {resolveIndexedNode} from "./definitions";
import {ProofModal} from "./proof";
import {label} from "./ranges";
import {ReferenceCatalog,nodeKey} from "./reference-catalog";
import {relations} from "./relations";
import {snippet,type SourceStore,type Ref} from "./source";
import type {VaultIndex,IndexedNode} from "./vault-index";

type Delivery=Awaited<ReturnType<EditorBridge["candidateBatches"]>>[number];
type Draft={action:string;target:string;evidence:string;condition:string;checked:boolean};
const location=(ref:Ref)=>ref.path+" "+label(ref)+" · "+ref.sha.slice(0,8);
const note=(n:IndexedNode)=>n.entry.title+" · "+nodeKey(n)+" · "+label(n.entry.ref);

export class CandidateReview extends Modal{
  private generation=0;
  private busy=false;
  private drafts=new Map<string,Draft>();
  private sources=new Map<string,string>();
  constructor(app:App,private bridge:EditorBridge,private index:VaultIndex,private store:SourceStore,
    private archive:(ref:Ref,kind:"call"|"function",done:()=>void)=>void,
    private write:(view:EditorView,source:IndexedNode,detail:string)=>boolean){super(app);}
  onClose(){this.generation++;this.contentEl.empty();}
  onOpen(){
    this.contentEl.addClass("co-modal","co-reading-map","co-review");
    this.load();
  }
  private load(id?:string){void this.draw(id).catch(e=>new Notice(String(e),9000));}
  private async draw(id?:string){
    const generation=++this.generation,root=this.contentEl;
    const queue=await this.bridge.candidateBatches();
    const {nodes,failed}=await this.index.refresh(),catalog=new ReferenceCatalog(this.app,nodes,failed);
    if(generation!==this.generation)return;
    root.empty();
    root.createEl("h2",{text:"审核编辑器候选"});
    if(!queue.length){root.createDiv({text:"没有待审核的批次。"});return;}
    const delivery=queue.find(d=>d.batch.id===id)??queue[0],{batch,receipt}=delivery;
    const live=()=>generation===this.generation&&root.isConnected&&delivery.active();
    const bar=root.createDiv("co-flex");
    const select=bar.createEl("select",{attr:{"aria-label":"投递批次"}});
    for(const d of queue)select.createEl("option",{text:d.receipt.state+" · "+location(d.batch.source)+" · "+d.batch.id}).value=d.batch.id;
    select.value=batch.id;select.onchange=()=>this.load(select.value);
    bar.createEl("button",{text:"重新核对"}).onclick=()=>this.load(batch.id);
    if(failed.length)root.createDiv({text:failed.length+" 篇笔记读取失败或窗口不一致，请先核对。"});
    const status=root.createDiv({cls:"co-parent-help",attr:{"aria-live":"polite"}});
    status.textContent="仅在本机审核。行号是定位线索，请核对函数范围和实际赋值。";
    if(receipt.writing){
      const w=receipt.writing,n=nodes.find(n=>nodeKey(n)===w.key&&!n.duplicateId);
      const hashes=n?await Promise.all(relations(n.entry.detail).map(r=>fingerprint(r.raw))):[];
      if(!live())return;
      if(n&&w.records.every(h=>hashes.includes(h))){
        status.textContent="上次写入已匹配，可仅补回执。";
        bar.createEl("button",{text:"仅补回执"}).onclick=()=>void delivery.save({batch:receipt.batch,state:deliveryState(w.results),results:w.results})
          .then(()=>this.load(batch.id),e=>new Notice(String(e)));
        return;
      }
      status.textContent="上次保存中断，记录未完全匹配。请人工核对，未自动重写。";
    }
    const body=root.createDiv("co-map-body");
    const preview=(el:HTMLElement,text:string,ref:Ref)=>el.createEl("button",{text}).onclick=()=>new ProofModal(this.app,this.store,ref,text+" · "+location(ref)).open();
    const choose=(el:HTMLElement,ref:Ref,kind:"call"|"function",value:string,set:(key:string)=>void)=>{
      const list=candidateNodes(nodes,ref,kind);
      const control=el.createEl("select",{attr:{"aria-label":kind==="call"?"来源调用点":"目标函数"}});
      control.createEl("option",{text:list.length===1?"选择节点":list.length?"有重叠范围，请选择节点":"无匹配，请检查提交、范围和块 ID"}).value="";
      for(const n of list)control.createEl("option",{text:note(n)}).value=nodeKey(n);
      control.value=value|| (list.length===1?nodeKey(list[0]):"");
      if(!value)set(control.value);
      control.onchange=()=>set(control.value);
      if(!list.length)el.createEl("button",{text:"归档预览"}).onclick=()=>this.archive(ref,kind,()=>this.load(batch.id));
      return ()=>list.find(n=>nodeKey(n)===control.value);
    };
    const sourceBar=body.createDiv("co-flex");
    preview(sourceBar,"调用点 · "+location(batch.source),batch.source);
    const source=choose(sourceBar,batch.source,"call",this.sources.get(batch.id)??"",s=>this.sources.set(batch.id,s));
    const line=sourceBar.createEl("input",{type:"number",value:String(batch.source.start),attr:{min:String(batch.source.start),max:String(batch.source.end),"aria-label":"来源行"}});
    line.hidden=batch.source.start===batch.source.end;
    if(source()?.entry.target)body.createDiv({text:"已有直接调用目标，不能覆盖。"});
    const proof=batch.items.map((item,i)=>({...item,i})).filter(i=>i.role==="evidence");
    const definitions:{i:number;ref:Ref;draft:Draft;target:()=>IndexedNode|undefined}[]=[];
    const discard=new Set<number>();
    for(const [i,item] of batch.items.entries()){
      if(item.role!=="definition")continue;
      const box=body.createDiv("co-review-row"),top=box.createDiv("co-flex");
      preview(top,"定义 · "+location(item.ref),item.ref);
      if(receipt.results[i]){top.createSpan({text:receipt.results[i]});continue;}
      const key=batch.id+":"+i;
      const draft=this.drafts.get(key)??{action:"留待下次",target:"",evidence:"",condition:"",checked:false};
      this.drafts.set(key,draft);
      const target=choose(top,item.ref,"function",draft.target,s=>draft.target=s);
      const controls=box.createDiv("co-flex");
      const action=controls.createEl("select",{cls:"co-decision",attr:{"aria-label":"处理方式"}});
      for(const text of ["留待下次","确认条件实现","记录为待确认","忽略"])action.createEl("option",{text}).value=text;
      action.value=draft.action;action.onchange=()=>draft.action=action.value;
      const evidence=controls.createEl("select",{cls:"co-evidence",attr:{"aria-label":"赋值依据"}});
      evidence.createEl("option",{text:"配对赋值依据"}).value="";
      for(const p of proof)evidence.createEl("option",{text:location(p.ref)}).value=String(p.i);
      evidence.value=draft.evidence;
      const check=box.createEl("label",{text:"已核对该赋值与目标函数 "}).createEl("input",{type:"checkbox"});
      check.checked=draft.checked;check.onchange=()=>draft.checked=check.checked;
      evidence.onchange=()=>{draft.evidence=evidence.value;draft.checked=check.checked=false;};
      controls.createEl("button",{text:"查看依据"}).onclick=()=>{
        if(!draft.evidence)return new Notice("请先配对赋值依据。");
        const ref=batch.items[+draft.evidence].ref;
        new ProofModal(this.app,this.store,ref,location(ref)).open();
      };
      const condition=box.createEl("input",{type:"text",value:draft.condition,attr:{placeholder:"适用条件或待核对的问题","aria-label":"适用条件或疑问"}});
      condition.oninput=()=>draft.condition=condition.value;
      definitions.push({i,ref:item.ref,draft,target});
    }
    const unpaired=body.createEl("details");
    unpaired.createEl("summary",{text:"赋值依据 · 未配对的项目默认保留"});
    for(const p of proof){
      const line=unpaired.createDiv("co-flex");preview(line,location(p.ref),p.ref);
      if(receipt.results[p.i]){line.createSpan({text:receipt.results[p.i]});continue;}
      const box=line.createEl("label",{text:"忽略"}).createEl("input",{type:"checkbox"});
      box.onchange=()=>{if(box.checked)discard.add(p.i);else discard.delete(p.i);};
    }
    const diff=root.createDiv("co-diff"),buttons=root.createDiv("co-flex");
    const inspect=buttons.createEl("button",{text:"预览差异"}),save=buttons.createEl("button",{text:"保存所选",cls:"mod-cta"});
    save.disabled=true;
    let revision=0;
    body.oninput=body.onchange=()=>{revision++;save.disabled=true;diff.empty();};
    const run=async(commit:boolean)=>{
      if(this.busy)return;
      this.busy=true;inspect.disabled=save.disabled=true;
      const version=revision;
      let dispatched=false;
      const check=()=>{if(!live()||version!==revision)throw Error("审核内容已变化或联动已暂停。");};
      try{
        const results=[...receipt.results],choices:Choice[]=[];
        const origin=source();
        for(const i of discard)results[i]="忽略";
        for(const {target,draft,i,ref} of definitions){
          const {action,condition,evidence,checked}=draft;
          if(action==="留待下次")continue;
          if(action==="忽略"){results[i]="忽略";continue;}
          if(!origin)throw Error("请先选择同提交的来源调用点。");
          const node=target(),confirmed=action==="确认条件实现";
          if(!node)throw Error("请先选择目标函数或单独归档。");
          const link=this.index.target(node,origin.path);
          if(!link)throw Error("目标链接无法唯一解析。");
          const proof=evidence?batch.items[+evidence].ref:undefined;
          if(confirmed&&(!proof||!checked))throw Error("必须配对并核对实际赋值依据。");
          if(proof&&discard.has(+evidence))throw Error("不能忽略正在使用的依据。");
          if(!Number.isSafeInteger(+line.value)||+line.value<batch.source.start||+line.value>batch.source.end)throw Error("行号必须在来源选区内。");
          const input={kind:confirmed?"条件实现" as const:"待确认" as const,condition,line:+line.value,evidence:proof};
          choices.push({target:node,link,input});results[i]=input.kind;
          if(proof)results[+evidence]="已配对";
          for(const r of [batch.source,ref,node.entry.ref,proof])if(r){
            const selected=snippet(await this.store.get(r),r);
            if(!selected.length)throw Error("范围超界 · "+location(r));
            if(confirmed&&r===proof&&!selected.some(s=>/(?:^|[^=!<>])=(?!=)/.test(s)))throw Error("所选依据未包含赋值，请重新核对。");
          }
        }
        check();
        if(results.every((r,i)=>r===receipt.results[i]))throw Error("请先选择要处理的项目。");
        const plan=origin?reviewRelations(origin,choices,catalog):{detail:"",diff:[],records:[]};
        const validate=async(view?:EditorView)=>{
          const snap=await this.index.refresh(view);check();
          const c=new ReferenceCatalog(this.app,snap.nodes,snap.failed);
          if(!choices.length)return;
          const src=reviewedNode(c,origin!);
          const current=choices.map(item=>({...item,target:reviewedNode(c,item.target)}));
          if(reviewRelations(src,current,c).detail!==plan.detail)throw Error("差异已变化，请重新核对。");
        };
        if(!commit){
          await validate();
          diff.empty();for(const text of plan.diff)diff.createDiv({text});
          for(const [i,r] of results.entries())if(r==="忽略"&&!receipt.results[i])diff.createDiv({text:"忽略 · "+location(batch.items[i].ref)});
          save.disabled=false;return;
        }
        const next={batch:receipt.batch,state:deliveryState(results),results};
        if(choices.length&&origin&&plan.detail!==origin.entry.detail){
          const {view}=await resolveIndexedNode(this.app,origin.path,origin.entry.id);
          await validate(view);
          const records=await Promise.all(plan.records.map(fingerprint));check();
          await delivery.save({...receipt,state:"冲突",writing:{key:nodeKey(origin),records,results}});
          await validate(view);check();
          if(!this.write(view,origin,plan.detail))throw Error("原笔记已变化，请重新核对。");
          dispatched=true;
        }else await validate();
        await delivery.save(next);
        new Notice(next.state+" · "+batch.id);
        if(live())this.load(batch.id);
      }catch(e){
        status.textContent=String(e);
        if(!dispatched&&live()&&(commit||/冲突|已变化|已删除|读取失败|重号/.test(String(e))))await delivery.save({...receipt,state:"冲突"}).catch(()=>{});
      }finally{this.busy=false;inspect.disabled=false;}
    };
    inspect.onclick=()=>void run(false);save.onclick=()=>void run(true);
  }
}
