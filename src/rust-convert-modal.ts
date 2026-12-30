import {CodeOutlineModal} from "./modal-base";
import type {App} from "obsidian";
import type {SourceStore} from "./source";
import type {FormValue} from "./modal";
import type {OutlineTree} from "./tree";
import {kindStyle} from "./kinds";
import {label} from "./ranges";
import {rustInspect} from "./rust-members";
import {allocateId} from "./transfer";

export class RustConvertModal extends CodeOutlineModal{
  private live=false;
  constructor(app:App,private store:SourceStore,private tree:OutlineTree,private id:string,
    private commit:(value:FormValue)=>boolean){super(app,"title");}
  onClose(){this.live=false;this.contentEl.empty();}
  onOpen(){
    this.live=true;
    const root=this.contentEl;
    root.addClass("co-modal","co-rust-convert");
    root.createEl("h2",{text:"识别并转换 Rust 节点"});
    const summary=root.createDiv({text:"正在核对固定提交的源码…"});
    void this.preview(summary).catch(err=>{summary.textContent=err instanceof Error?err.message:String(err);});
  }
  private async preview(summary:HTMLElement){
    const root=this.contentEl,n=this.tree.byId.get(this.id)!,e=n.entry;
    const inspect=rustInspect(this.store);
    const {issue,fn,part,owner}=await inspect(e);
    if(!this.live)return;
    if(issue||!part||!owner)throw Error(issue||"请选取一段完整的 struct、enum、trait、impl 或成员方法。");
    if(fn&&fn.method)throw Error("同行方法请从所属 Rust class 按限定名补录。");
    if(n.parent?.entry.kind==="class"){
      const base=await inspect(n.parent.entry);
      if(!this.live)return;
      if(base.owner!==owner)throw Error("该节点与上级 Class 的类型不一致。");
    }
    const struct=part.role==="struct"&&part.members[0].declaration;
    const kind=fn?"function":struct?"struct":"class";
    const title=fn?.title??(struct?part.members[0].title:owner);
    const used=new Set(this.tree.byId.keys());
    const fresh=()=>{const id=allocateId(used);used.add(id);return id;};
    const value:FormValue={...e,kind,title,parentId:n.parent?.entry.id??"",style:kindStyle(kind)};
    if(struct){
      if(e.ref.url!==struct.ref.url)throw Error("请先把范围修正为完整声明 "+label(struct.ref)+"。");
      value.declaration=struct;
      value.fields=part.members[0].fields?.map(field=>({...field,id:fresh()}));
    }else if(!fn){
      value.classMembers=part.members.filter(m=>!this.tree.nodes.some(other=>other!==n&&
        other.entry.ref.url===m.ref.url&&other.entry.kind===m.kind&&other.entry.rustMethod===m.method?.qualified))
        .map(m=>({...m,id:fresh(),fields:undefined}));
    }
    summary.textContent=e.title+" · "+label(e.ref)+" → "+(fn?"成员方法 "+fn.title:part.label);
    root.createDiv({cls:"co-parent-help",text:"原块 ID、简注、详情、批注和子树保留。已归档的独立方法可在转换后关联。"});
    const choice=(text:string)=>{
      const row=root.createEl("label"),box=row.createEl("input",{type:"checkbox"});
      row.createSpan({text});return box;
    };
    const keep=choice("保留原显示名「"+e.title+"」");
    const count=value.classMembers?.length||value.fields?.length;
    const include=count?choice("同时添加 "+count+" 个已识别成员或字段"):undefined;
    if(include)include.checked=true;
    const actions=root.createDiv("co-form-actions");
    actions.createEl("button",{text:"取消"}).onclick=()=>this.close();
    actions.createEl("button",{text:"确认转换",cls:"mod-cta"}).onclick=()=>{
      if(this.commit({...value,title:keep.checked?e.title:title,fields:include?.checked?value.fields:undefined,
          classMembers:include?.checked?value.classMembers:undefined}))this.close();
    };
  }
}
