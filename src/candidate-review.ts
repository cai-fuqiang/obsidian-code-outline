import {CodeOutlineModal} from "./modal-base";
import {App,Notice,type MarkdownView} from "obsidian";
import type {EditorView} from "@codemirror/view";
import {candidateProblem,candidateNodes,reviewedNode,reviewRelations,deliveryState,reviewProof,writingIntent,verifyWriting,type Decision,type Writing} from "./editor-candidates";
import type {EditorBridge} from "./editor-bridge";
import {resolveIndexedNode} from "./definitions";
import {ProofModal} from "./proof";
import {label} from "./ranges";
import {ReferenceCatalog,nodeKey} from "./reference-catalog";
import {indexedEntries,type VaultIndex,type IndexedNode} from "./vault-index";
import type {SourceStore,Ref} from "./source";

type Draft={action:string;target:string;evidence:string;condition:string;checked:boolean};
const location=(ref:Ref)=>ref.path+" "+label(ref)+" · "+ref.sha.slice(0,8);
const note=(n:IndexedNode)=>n.entry.title+" · "+nodeKey(n)+" · "+label(n.entry.ref);

export class CandidateReview extends CodeOutlineModal{
  private generation=0;
  private busy=false;
  private drafts=new Map<string,Draft>();
  private sources=new Map<string,string>();
  private lines=new Map<string,string>();
  private discards=new Map<string,Set<number>>();
  constructor(app:App,private bridge:EditorBridge,private index:VaultIndex,private store:SourceStore,
    private archive:(ref:Ref,kind:"call"|"function",done:()=>void)=>void,
    private write:(view:EditorView,source:IndexedNode,detail:string)=>boolean){super(app);}
  onClose(){this.generation++;this.contentEl.empty();}
  onOpen(){
    this.contentEl.addClass("co-modal","co-reading-map","co-review");
    this.load();
  }
  private load(id?:string){void this.draw(id).catch(e=>new Notice(String(e),9000));}
  // Live editors and cached file stamps can both hide external edits. Check
  // only the notes involved in this decision, without saving other editors.
  private async verifyDisk(nodes:IndexedNode[],sourceView?:EditorView){
    const disk:IndexedNode[]=[];
    for(const path of new Set(nodes.map(n=>n.path))){
      const file=this.app.vault.getFileByPath(path);
      if(!file)throw Error("笔记不存在 · "+path);
      const raw=await this.app.vault.read(file).catch(()=>{throw Error("磁盘读取失败，请重试 · "+path);});
      const text=raw.replaceAll("\r\n","\n");
      if(sourceView&&path===nodes[0].path&&sourceView.state.doc.toString()!==text)
        throw Error("来源窗口与磁盘不一致，请等待保存或核对外部修改 · "+path);
      disk.push(...indexedEntries(path,text));
    }
    const stored=new ReferenceCatalog(this.app,disk);
    for(const node of nodes)reviewedNode(stored,node);
  }
  private async draw(id?:string){
    const generation=++this.generation,root=this.contentEl;
    const queue=await this.bridge.candidateBatches();
    const {nodes,failed,conflicts}=await this.index.refresh(),catalog=new ReferenceCatalog(this.app,nodes,failed,conflicts);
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
    if(failed.length)root.createDiv({text:catalog.warning+"，请处理后重新核对。"});
    const status=root.createDiv({cls:"co-parent-help",attr:{"aria-live":"polite"}});
    status.textContent="仅在本机审核。行号是定位线索，请核对函数范围和实际赋值。";
    const verify=async(w:Writing)=>{
      const snapshot=await this.index.refresh();
      const c=new ReferenceCatalog(this.app,snapshot.nodes,snapshot.failed,snapshot.conflicts);
      const checked=await verifyWriting(batch,w,c,this.store);
      await this.verifyDisk(checked);
      const latest=await this.index.refresh();
      const current=new ReferenceCatalog(this.app,latest.nodes,latest.failed,latest.conflicts);
      for(const n of checked)reviewedNode(current,n);
      if(!live())throw Error("联动已暂停或审核窗口已关闭。");
    };
    if(receipt.writing){
      const w=receipt.writing;
      const manual=(e:unknown)=>status.textContent="上次保存中断 · "+String(e)+" 请人工复核，未自动重写。";
      try{
        await verify(w);
        status.textContent="已核对磁盘、节点、条件与依据。";
        const recover=bar.createEl("button",{text:"仅补回执"});
        recover.onclick=async()=>{
          if(this.busy)return;
          this.busy=recover.disabled=true;
          try{
            await verify(w);
            await delivery.save({batch:receipt.batch,state:deliveryState(w.results),results:w.results});
            if(live())this.load(batch.id);
          }catch(e){manual(e);recover.remove();}
          finally{this.busy=false;}
        };
        return;
      }catch(e){if(!live())return;manual(e);}
    }
    const body=root.createDiv("co-map-body");
    const preview=(el:HTMLElement,text:string,ref:Ref)=>el.createEl("button",{text}).onclick=()=>new ProofModal(this.app,this.store,ref,text+" · "+location(ref)).open();
    const choose=(el:HTMLElement,ref:Ref,kind:"call"|"function",value:string,set:(key:string)=>void)=>{
      const list=candidateNodes(nodes,ref,kind);
      const control=el.createEl("select",{attr:{"aria-label":kind==="call"?"来源调用点":"目标函数"}});
      control.createEl("option",{text:list.length===1?"选择节点":list.length?"范围匹配不唯一，请选择节点":candidateProblem(nodes,ref,kind)}).value="";
      for(const n of list)control.createEl("option",{text:note(n)}).value=nodeKey(n);
      control.value=value|| (list.length===1?nodeKey(list[0]):"");
      if(value&&!control.value)el.createDiv({text:"原选择 "+value+" 在当前索引中不再匹配，请重新选择。"});
      if(!value)set(control.value);
      control.onchange=()=>set(control.value);
      if(!list.length)el.createEl("button",{text:"归档预览"}).onclick=()=>this.archive(ref,kind,()=>this.load(batch.id));
      return ()=>list.find(n=>nodeKey(n)===control.value);
    };
    const sourceBar=body.createDiv("co-flex");
    preview(sourceBar,"调用点 · "+location(batch.source),batch.source);
    const source=choose(sourceBar,batch.source,"call",this.sources.get(receipt.batch)??"",s=>this.sources.set(receipt.batch,s));
    const line=sourceBar.createEl("input",{type:"number",value:this.lines.get(receipt.batch)??String(batch.source.start),attr:{min:String(batch.source.start),max:String(batch.source.end),"aria-label":"来源行"}});
    line.oninput=()=>this.lines.set(receipt.batch,line.value);
    line.hidden=batch.source.start===batch.source.end;
    if(source()?.entry.target)body.createDiv({text:"已有直接调用目标，不能覆盖。"});
    const proof=batch.items.map((item,i)=>({...item,i})).filter(i=>i.role==="evidence");
    const definitions:{i:number;draft:Draft;target:()=>IndexedNode|undefined}[]=[];
    const discard=this.discards.get(receipt.batch)??new Set<number>();
    this.discards.set(receipt.batch,discard);
    for(const [i,item] of batch.items.entries()){
      if(item.role!=="definition")continue;
      const box=body.createDiv("co-review-row"),top=box.createDiv("co-flex");
      preview(top,"定义 · "+location(item.ref),item.ref);
      if(receipt.results[i]){top.createSpan({text:receipt.results[i]});continue;}
      const key=receipt.batch+":"+i;
      const draft=this.drafts.get(key)??{action:"留待下次",target:"",evidence:"",condition:"",checked:false};
      this.drafts.set(key,draft);
      const controls=box.createDiv("co-flex");
      const check=box.createEl("label",{text:"已核对该赋值与目标函数 "}).createEl("input",{type:"checkbox"});
      const target=choose(top,item.ref,"function",draft.target,s=>{
        if(s!==draft.target)draft.checked=check.checked=false;
        draft.target=s;
      });
      const action=controls.createEl("select",{cls:"co-decision",attr:{"aria-label":"处理方式"}});
      for(const text of ["留待下次","确认条件实现","记录为待确认","忽略"])action.createEl("option",{text}).value=text;
      action.value=draft.action;
      const evidence=controls.createEl("select",{cls:"co-evidence",attr:{"aria-label":"赋值依据"}});
      evidence.createEl("option",{text:"配对赋值依据"}).value="";
      for(const p of proof)if(receipt.results[p.i]!=="忽略")evidence.createEl("option",{text:location(p.ref)}).value=String(p.i);
      evidence.value=draft.evidence;
      check.checked=draft.checked;check.onchange=()=>draft.checked=check.checked;
      evidence.onchange=()=>{draft.evidence=evidence.value;draft.checked=check.checked=false;};
      controls.createEl("button",{text:"查看依据"}).onclick=()=>{
        if(!draft.evidence)return new Notice("请先配对赋值依据。");
        const ref=batch.items[+draft.evidence].ref;
        new ProofModal(this.app,this.store,ref,location(ref)).open();
      };
      const condition=box.createEl("input",{type:"text",value:draft.condition,attr:{placeholder:"适用条件或待核对的问题","aria-label":"适用条件或疑问"}});
      condition.oninput=()=>draft.condition=condition.value;
      const updateDecision=()=>{
        draft.action=action.value;
        check.parentElement!.hidden=action.value!=="确认条件实现";
        condition.hidden=action.value==="留待下次";
      };
      action.onchange=updateDecision;
      updateDecision();
      definitions.push({i,draft,target});
    }
    const unpaired=body.createEl("details");
    unpaired.createEl("summary",{text:"赋值依据 · 未配对的项目默认保留"});
    for(const p of proof){
      const line=unpaired.createDiv("co-flex");preview(line,location(p.ref),p.ref);
      if(receipt.results[p.i]){line.createSpan({text:receipt.results[p.i]});continue;}
      const box=line.createEl("label",{text:"忽略"}).createEl("input",{type:"checkbox"});
      box.checked=discard.has(p.i);
      box.onchange=()=>{if(box.checked)discard.add(p.i);else discard.delete(p.i);};
    }
    const diff=root.createDiv("co-diff"),buttons=root.createDiv("co-flex");
    const inspect=buttons.createEl("button",{text:"预览差异"}),save=buttons.createEl("button",{text:"保存所选",cls:"mod-cta"});
    save.disabled=true;
    let revision=0,previewHash="";
    body.oninput=body.onchange=()=>{revision++;save.disabled=true;diff.empty();};
    const run=async(commit:boolean)=>{
      if(this.busy)return;
      this.busy=true;inspect.disabled=save.disabled=true;
      const version=revision;
      let dispatched=false;
      const check=()=>{if(!live()||version!==revision)throw Error("审核内容已变化或联动已暂停。");};
      try{
        const results=[...receipt.results],choices:Decision[]=[];
        const origin=source();
        for(const i of discard)results[i]="忽略";
        for(const {target,draft,i} of definitions){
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
          if(proof&&(discard.has(+evidence)||receipt.results[+evidence]==="忽略"))throw Error("不能忽略正在使用的依据。");
          if(!Number.isSafeInteger(+line.value)||+line.value<batch.source.start||+line.value>batch.source.end)throw Error("行号必须在来源选区内。");
          const input={kind:confirmed?"条件实现" as const:"待确认" as const,condition,line:+line.value,evidence:proof};
          choices.push({target:node,link,input,index:i,proof:evidence?+evidence:undefined});results[i]=input.kind;
          if(proof)results[+evidence]="已配对";
        }
        const proofHash=await reviewProof(this.store,batch,choices);
        if(commit&&proofHash!==previewHash)throw Error("源码或赋值依据已变化，请重新预览差异。");
        check();
        if(results.every((r,i)=>r===receipt.results[i]))throw Error("请先选择要处理的项目。");
        const plan=origin?reviewRelations(origin,choices,catalog):{detail:"",diff:[],records:[]};
        const validate=async(view?:EditorView)=>{
          const snap=await this.index.refresh(view);check();
          const c=new ReferenceCatalog(this.app,snap.nodes,snap.failed,snap.conflicts);
          if(!choices.length)return;
          const src=reviewedNode(c,origin!);
          const current=choices.map(item=>({...item,target:reviewedNode(c,item.target)}));
          if(reviewRelations(src,current,c).detail!==plan.detail)throw Error("差异已变化，请重新核对。");
        };
        if(!commit){
          await validate();
          diff.empty();for(const text of plan.diff)diff.createDiv({text});
          for(const [i,r] of results.entries())if(r==="忽略"&&!receipt.results[i])diff.createDiv({text:"忽略 · "+location(batch.items[i].ref)});
          previewHash=proofHash;save.disabled=false;return;
        }
        const next={batch:receipt.batch,state:deliveryState(results),results};
        if(choices.length&&origin&&plan.detail!==origin.entry.detail){
          const {view}=await resolveIndexedNode(this.app,origin.path,origin.entry.id);
          await validate(view);
          const writing=await writingIntent(batch,origin,choices,catalog,results,proofHash);check();
          await delivery.save({...receipt,state:"冲突",writing});
          await this.verifyDisk([origin,...choices.map(item=>item.target)],view);
          await validate(view);check();
          if(!this.write(view,origin,plan.detail))throw Error("原笔记已变化，请重新核对。");
          dispatched=true;
          const owner=this.app.workspace.getLeavesOfType("markdown").map(l=>l.view as MarkdownView)
            .find(v=>(v.editor as unknown as {cm?:EditorView})?.cm===view);
          if(!owner)throw Error("来源窗口已关闭，请重新核对磁盘。");
          await owner.save();
          await verify(writing);
        }else{
          await validate();
          if(choices.length&&origin)await verify(await writingIntent(batch,origin,choices,catalog,results,proofHash));
        }
        await delivery.save(next);
        new Notice(next.state+" · "+batch.id);
        if(live())this.load(batch.id);
      }catch(e){
        status.textContent=String(e)+(dispatched?" 写入已发出，请重新核对回执。":"");
        if(!dispatched&&live()&&(commit||/冲突|已变化|已删除|读取失败|重号/.test(String(e))))await delivery.save({...receipt,state:"冲突"}).catch(()=>{});
      }finally{this.busy=false;inspect.disabled=false;}
    };
    inspect.onclick=()=>void run(false);save.onclick=()=>void run(true);
  }
}
