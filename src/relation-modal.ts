import {symbolTarget,type SymbolSelection} from "./symbols";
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
import {relationPicker} from "./relation-picker";
import {ReferenceCatalog} from "./reference-catalog";
import {editRelation,relationIndex,relationKinds,rustRelation,type Relation} from "./relations";
import type {IndexedNode,VaultIndex} from "./vault-index";

export class RelationModal extends CodeOutlineModal{
  private live=false;
  private dispose?:()=>void;
  constructor(private host:App,private view:EditorView,private index:VaultIndex,private store:SourceStore,
    private node:IndexedNode,private commit:(detail:string)=>boolean,private visit:(node:IndexedNode,line?:number)=>Promise<void>,
    private inferred?:string,private symbolSelection?:SymbolSelection,private rust?:()=>void){super(host);}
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
    if(source.entry.fieldType!==this.node.entry.fieldType||source.entry.detail!==this.node.entry.detail||source.entry.kind!==this.node.entry.kind)throw Error("来源已变化，请重新打开。");
    return {nodes,catalog,source,failed};
  }
  private async draw(){
    const {nodes,catalog,source,failed}=await this.snapshot();
    if(!this.live)return;
    const root=this.contentEl,e=source.entry;
    const decl=declaration(e),field=decl?.field;
    root.createEl("h2",{text:this.symbolSelection?"关联符号 · "+e.title:field?"字段关系 · "+decl.qualified:"源码关系 · "+e.title});
    root.createDiv({cls:"co-parent-help",text:"来源 · "+e.ref.path+" · "+label(e.ref)+" · "+e.ref.sha.slice(0,8)});
    if(this.rust)root.createEl("button",{text:"Rust 成员与归属…"}).onclick=()=>{this.close();this.rust!();};
    if(failed.length)root.createDiv({text:catalog.warning});
    const graphView=async()=>{
      const current=await this.snapshot();
      if(!this.live)return;
      if(!declaration(current.source.entry))throw Error("声明已变化，请重新选择。");
      new StructureGraphView(this.host,new StructureGraph(current.nodes,current.catalog),current.source,this.store,
        async()=>(await this.snapshot()).catalog,current.catalog.warning,graphView).open();
    };

    const form=root.createEl("details");
    form.createEl("summary",{text:"添加或修改关系"});
    const bar=form.createDiv("co-access-bar");
    const kind=bar.createEl("label",{text:"关系"}).createEl("select",{cls:"co-relation-kind"});
    for(const text of relationKinds){
      const option=kind.createEl("option",{text:text==="宏定义"?"宏定义（兼容旧节点）":text});
      option.value=text;
      if(this.symbolSelection&&!symbolTarget(text))option.hidden=true;
    }
    kind.value=this.symbolSelection?.kind||(e.kind==="call"?"条件实现":field?(/\*/.test(e.fieldType||this.inferred||"")?"指针":"内嵌"):"依赖");
    const line=bar.createEl("label",{text:"来源行"}).createEl("input",{type:"number",value:String(this.symbolSelection?.line??e.ref.start)});
    const help=form.createDiv("co-parent-help");
    const results=form.createDiv();
    const extra=form.createEl("details");
    const footer=form.createDiv("co-relation-footer");
    const selected=footer.createDiv({cls:"co-relation-selected",attr:{"aria-live":"polite"}});
    const save=footer.createEl("button",{text:"确认保存",cls:"mod-cta"});
    let saving=false;
    const picker=relationPicker(results,source,nodes,kind,target=>{
      save.disabled=saving||!target;
      selected.textContent=target?"已选 "+target.entry.title+" · "+target.entry.ref.path+" · "+label(target.entry.ref):"点选一项目标后保存";
    },this.inferred);
    const caption=extra.createEl("summary");
    const condition=extra.createEl("label",{text:"适用条件或疑问"}).createEl("input",{type:"text"});
    const proof=extra.createEl("label",{text:"依据永久链接（条件实现须填实际赋值位置）"}).createEl("input",{type:"text"});
    let prior:Relation|undefined;
    const configure=()=>{
      const simple=picker.isType()||!!symbolTarget(kind.value);
      help.hidden=!picker.isType();
      help.textContent="字段直接保存该类型的值时选「内嵌」，保存指针时选「指针」。";
      caption.textContent=simple?"补充说明和依据（选填）":"适用条件与依据";
      extra.open=!simple||!!prior;
    };
    configure();
    if(this.symbolSelection){form.open=true;picker.reset(undefined,this.symbolSelection.name);}
    kind.onchange=()=>{
      const target=picker.target(),required=symbolTarget(kind.value);
      if(!required||target?.entry.kind!==required)picker.reset(undefined,required?picker.query():"");
      configure();
    };
    const preview=root.createDiv("co-relation-preview");
    const show=(ref:typeof e.ref)=>{this.dispose?.();preview.empty();this.dispose=renderPreview(preview,ref,this.store);};
    extra.createEl("button",{text:"预览依据"}).onclick=()=>{
      const ref=parseRef(proof.value.trim());if(ref)show(ref);else new Notice("请填写有效永久链接。");
    };
    save.onclick=async()=>{
      const target=picker.target();
      if(!target)return new Notice("请选择目标节点。");
      saving=true;save.disabled=true;
      try{
        const evidence=parseRef(proof.value.trim())||undefined;
        if(proof.value.trim()&&!evidence)throw Error("依据链接无效。");
        const note=condition.value.trim()||(picker.isType()?field+" 的类型定义":
          symbolTarget(kind.value)?kind.value+" "+target.entry.title:"");
        const input={kind:kind.value as Relation["kind"],line:Number(line.value),condition:note,evidence};
        if(evidence)await this.store.get(evidence).then(lines=>{if(lines.length<evidence.end)throw Error("依据超出源码范围。");});
        const latest=await this.snapshot(),current=latest.catalog.current(target);
        if(!this.live||picker.target()!==target)return;
        if(symbolTarget(input.kind)&&(current.entry.kind!==target.entry.kind||current.entry.title!==target.entry.title))
          throw Error("符号定义已变化，请重新选择。");
        if(declaration(current.entry)?.qualified!==declaration(target.entry)?.qualified)
          throw Error("目标声明已变化，请重新选择。");
        const link=this.index.target(current,source.path);
        if(!link)throw Error("目标链接无法唯一解析。");
        if(this.commit(editRelation(source,prior,{input,target:current,link})))this.close();
      }catch(err){new Notice(String(err));}
      finally{saving=false;save.disabled=!picker.target();}
    };
    if(decl)root.createEl("button",{text:"展开关系图"}).onclick=()=>void graphView().catch(e=>new Notice(String(e)));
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
      const symbol=!!symbolTarget(r.kind)||r.kind==="宏定义";
      b.onclick=()=>void this.visit(dest!,!own&&symbol?r.line:undefined).then(()=>this.close(),e=>new Notice(String(e)));
      item.createDiv({text:error||r.condition+(!sameRevision(from.entry.ref,target!.entry.ref)?" · 跨版本":"")});
      if(!own&&symbol)item.createDiv({text:from.entry.ref.repo+" · "+from.entry.ref.path+" · "+from.entry.ref.sha.slice(0,8)});
      if(!error)item.createEl("button",{text:"来源 L"+r.line}).onclick=()=>show(fileRange(from.entry.ref,r.line,r.line));
      if(r.evidence)item.createEl("button",{text:"依据 "+label(r.evidence)}).onclick=()=>show(r.evidence!);
      if(!own)continue;
      if(rustRelation(r.kind))continue; // Repair through the receiver-aware checks.
      item.createEl("button",{text:error?"修复":"编辑"}).onclick=()=>{
        for(const option of kind.options)option.hidden=false;
        prior=r;form.open=true;line.value=String(r.line);kind.value=r.kind;
        condition.value=symbolTarget(r.kind)&&r.condition===r.kind+" "+target?.entry.title?"":r.condition;
        proof.value=r.evidence?.url||"";picker.reset(target);configure();picker.focus();
      };
      item.createEl("button",{text:"解除",cls:"co-relation-remove"}).onclick=()=>{
        void this.snapshot().then(({source:fresh})=>{
          if(this.live&&this.commit(editRelation(fresh,r)))this.close();
        }).catch(err=>new Notice(String(err)));
      };
    }
    const empty=!incoming.querySelector("button")&&!outgoing.querySelector("button");
    graph.hidden=empty;
    if(e.kind==="macro"||e.kind==="global"){
      const count=incoming.querySelectorAll(".co-map-node").length;
      incoming.querySelector("h3")!.textContent="引用位置 · "+count;
      if(!count)root.createDiv({cls:"co-parent-help",text:"尚未记录引用。选中使用处的标识符，点「关联符号」。"});
    }
    if(this.symbolSelection)picker.focus();
    if(empty||field&&!rows.some(r=>r.source===source&&(r.record.kind==="指针"||r.record.kind==="内嵌"))){
      form.open=true;
      if(field)picker.focus();
    }
  }
}
