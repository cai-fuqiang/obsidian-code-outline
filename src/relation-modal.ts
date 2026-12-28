import {CodeOutlineModal} from "./modal-base";
import {StructureGraphView} from "./structure-graph-view";
import {StructureGraph} from "./structure-graph";
import {declaration} from "./declarations";
import {App,Notice} from "obsidian";
import type {EditorView} from "@codemirror/view";
import {parseRef,type SourceStore} from "./source";
import {renderPreview} from "./preview";
import {fileRange,label} from "./ranges";
import {sameRevision} from "./field-access";
import {ReferenceCatalog,nodeKey} from "./reference-catalog";
import {editRelation,relationIndex,relationKinds,type Relation} from "./relations";
import {searchNodes,type IndexedNode,type VaultIndex} from "./vault-index";

export class RelationModal extends CodeOutlineModal{
  private live=false;
  private dispose?:()=>void;
  constructor(private host:App,private view:EditorView,private index:VaultIndex,private store:SourceStore,
    private node:IndexedNode,private commit:(detail:string)=>boolean,private visit:(node:IndexedNode)=>Promise<void>){super(host);}
  onClose(){this.live=false;this.dispose?.();this.contentEl.empty();}
  onOpen(){
    this.live=true;
    this.contentEl.addClass("co-modal","co-access-modal","co-relations","co-reading-map");
    void this.draw().catch(e=>new Notice(String(e)));
  }
  private async snapshot(){
    const {nodes,failed,conflicts}=await this.index.refresh(this.view);
    const catalog=new ReferenceCatalog(this.host,nodes,failed,conflicts);
    const source=catalog.current(this.node);
    if(source.entry.unsafeMetadata||declaration(source.entry)?.qualified!==declaration(this.node.entry)?.qualified)
      throw Error("声明已变化或元数据损坏，请重新选择。");
    if(source.entry.detail!==this.node.entry.detail||source.entry.kind!==this.node.entry.kind)throw Error("来源已变化，请重新打开。");
    return {nodes,catalog,source,failed};
  }
  private async draw(){
    const {nodes,catalog,source,failed}=await this.snapshot();
    if(!this.live)return;
    const root=this.contentEl,e=source.entry;
    root.createEl("h2",{text:"源码关系 · "+e.title});
    if(failed.length)root.createDiv({text:catalog.warning});
    const graphView=async()=>{
      const current=await this.snapshot();
      if(!this.live)return;
      if(!declaration(current.source.entry))throw Error("声明已变化，请重新选择。");
      new StructureGraphView(this.host,new StructureGraph(current.nodes,current.catalog),current.source,this.store,
        async()=>(await this.snapshot()).catalog,current.catalog.warning,graphView).open();
    };
    if(declaration(e))root.createEl("button",{text:"展开关系图",cls:"mod-cta"}).onclick=()=>void graphView().catch(e=>new Notice(String(e)));
    const form=root.createEl("details");
    form.createEl("summary",{text:"添加或修改关系"});
    const bar=form.createDiv("co-access-bar");
    const kind=bar.createEl("label",{text:"关系"}).createEl("select",{cls:"co-relation-kind"});
    for(const text of relationKinds)kind.createEl("option",{text}).value=text;
    kind.value=e.kind==="call"?"条件实现":"依赖";
    const line=bar.createEl("label",{text:"来源行"}).createEl("input",{type:"number",value:String(e.ref.start)});
    const query=form.createEl("label",{text:"搜索目标节点"}).createEl("input",{type:"search"});
    const choices=form.createEl("select",{attr:{"aria-label":"目标定义或字段"}});
    const condition=form.createEl("label",{text:"适用条件或疑问"}).createEl("input",{type:"text"});
    const proof=form.createEl("label",{text:"依据永久链接（条件实现须填实际赋值位置）"}).createEl("input",{type:"text"});
    let prior:Relation|undefined;
    let results:IndexedNode[]=[];
    const refresh=()=>{
      choices.empty();
      choices.createEl("option",{text:"选择目标"}).value="";
      results=searchNodes(nodes,query.value).filter(n=>!n.duplicateId&&!n.shared&&(kind.value!=="条件实现"||n.entry.kind==="function")).slice(0,100);
      results.forEach((n,i)=>choices.createEl("option",{text:n.entry.title+" · "+n.path+" · "+label(n.entry.ref)+" · "+n.entry.ref.sha.slice(0,8)}).value=String(i));
    };
    query.oninput=refresh;
    kind.onchange=()=>{
      const prior=choices.value?results[Number(choices.value)]:undefined;
      refresh();
      if(prior&&results.includes(prior))choices.value=String(results.indexOf(prior));
    };
    refresh();
    const preview=root.createDiv("co-relation-preview");
    const show=(ref:typeof e.ref)=>{this.dispose?.();preview.empty();this.dispose=renderPreview(preview,ref,this.store);};
    const save=form.createEl("button",{text:"确认保存",cls:"mod-cta"});
    form.createEl("button",{text:"预览依据"}).onclick=()=>{
      const ref=parseRef(proof.value.trim());if(ref)show(ref);else new Notice("请填写有效永久链接。");
    };
    save.onclick=async()=>{
      if(!choices.value)return new Notice("请选择目标节点。");
      save.disabled=true;
      try{
        const target=results[Number(choices.value)],evidence=parseRef(proof.value.trim())||undefined;
        if(proof.value.trim()&&!evidence)throw Error("依据链接无效。");
        const input={kind:kind.value as Relation["kind"],line:Number(line.value),condition:condition.value,evidence};
        if(evidence)await this.store.get(evidence).then(lines=>{if(lines.length<evidence.end)throw Error("依据超出源码范围。");});
        const latest=await this.snapshot(),current=latest.catalog.current(target);
        if(!this.live)return;
        const link=this.index.target(current,source.path);
        if(!link)throw Error("目标链接无法唯一解析。");
        if(this.commit(editRelation(source,prior,{input,target:current,link})))this.close();
      }catch(err){new Notice(String(err));}
      finally{save.disabled=false;}
    };
    const graph=root.createDiv("co-map-graph");
    const incoming=graph.createDiv("co-map-in"),center=graph.createDiv("co-map-center"),outgoing=graph.createDiv("co-map-out");
    incoming.createEl("h3",{text:"指向本节点"});center.createEl("h3",{text:e.title});outgoing.createEl("h3",{text:"本节点指向"});
    const rows=relationIndex(nodes,catalog);
    for(const {source:from,record:r,target,error} of rows){
      const own=from===source;
      if(!own&&(error||target!==source))continue;
      const dest=own?target:from;
      const confirmed=!error&&r.kind!=="待确认";
      if(confirmed)graph.addClass(own?"co-has-out":"co-has-in");
      const item=(own?outgoing:incoming).createDiv(confirmed?"co-map-edge":"co-unconfirmed");
      const b=item.createEl("button",{cls:"co-map-node",text:r.kind+" · "+(dest?.entry.title||r.link)});
      b.disabled=!!error;
      b.onclick=()=>void this.visit(dest!).then(()=>this.close(),e=>new Notice(String(e)));
      item.createDiv({text:error||r.condition+(!sameRevision(from.entry.ref,target!.entry.ref)?" · 跨版本":"")});
      if(!error)item.createEl("button",{text:"来源 L"+r.line}).onclick=()=>show(fileRange(from.entry.ref,r.line,r.line));
      if(r.evidence)item.createEl("button",{text:"依据 "+label(r.evidence)}).onclick=()=>show(r.evidence!);
      if(!own)continue;
      item.createEl("button",{text:error?"修复":"编辑"}).onclick=()=>{
        prior=r;form.open=true;line.value=String(r.line);kind.value=r.kind;condition.value=r.condition;
        proof.value=r.evidence?.url||"";query.value=target?.entry.id||"";refresh();
        const i=results.findIndex(n=>target&&nodeKey(n)===nodeKey(target));
        choices.value=i<0?"":String(i);query.focus();
      };
      item.createEl("button",{text:"解除",cls:"co-relation-remove"}).onclick=()=>{
        void this.snapshot().then(({source:fresh})=>{
          if(this.live&&this.commit(editRelation(fresh,r)))this.close();
        }).catch(err=>new Notice(String(err)));
      };
    }
    if(!incoming.querySelector("button")&&!outgoing.querySelector("button"))form.open=true;
  }
}
