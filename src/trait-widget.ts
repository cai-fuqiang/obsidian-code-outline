import {StateField,type EditorState} from "@codemirror/state";
import {Decoration,WidgetType,EditorView} from "@codemirror/view";
import {editorInfoField,editorLivePreviewField} from "obsidian";
import {statusLabel} from "./analysis-state";
import {traitRecords,unnamed,type TraitRecord} from "./trait-record";
import {eligible,hierarchy} from "./rust-hierarchy";
import {TraitModal,type RustHost} from "./trait-modal";

export function traitExtension(ctx:RustHost){
  class TraitWidget extends WidgetType{
    constructor(private record:TraitRecord){super();}
    eq(other:TraitWidget){return this.record.raw===other.record.raw&&this.record.path===other.record.path;}
    toDOM(view:EditorView){
      const t=this.record,root=createDiv();
      root.addClass("co-trait-record");
      root.dataset.id=t.id;
      const label=t.links.some(l=>l.role==="定义")?"已关联定义":"待关联定义";
      const edit=root.createEl("button",{type:"button",text:t.title||unnamed,attr:{title:"编辑 Trait · "+t.path+"#^"+t.id}});
      edit.onclick=()=>new TraitModal(ctx,t.path,view,t).open();
      root.createSpan({text:[label,t.status&&statusLabel(t.status),t.note].filter(Boolean).join(" · ")});
      if(t.detail){
        const more=root.createEl("details");
        more.createEl("summary",{text:"详情"});more.createDiv({text:t.detail});
      }
      const def=t.links.find(l=>l.role==="定义");
      if(def)root.createEl("button",{type:"button",text:"定位定义"}).onclick=async()=>{
        const graph=await hierarchy(ctx.app,ctx.index);
        const n=graph.catalog.lookup(def.link,t.path);
        if(n&&eligible(n)&&n.entry.ref.url===def.url&&n.entry.kind==="trait")await ctx.openIndexed(n,view);
        else new TraitModal(ctx,t.path,view,t).open();
      };
      return root;
    }
  }
  const build=(state:EditorState)=>{
    if(!state.field(editorLivePreviewField,false))return Decoration.none;
    const path=state.field(editorInfoField,false)?.file?.path;
    if(!path)return Decoration.none;
    const records=traitRecords(path,state.doc.toString());
    return Decoration.set(records.filter(t=>!t.duplicate).map(t=>
      Decoration.replace({block:true,widget:new TraitWidget(t)}).range(t.from,t.to)));
  };
  return StateField.define({
    create:build,
    update:(old,tr)=>tr.docChanged||tr.startState.field(editorLivePreviewField,false)!==tr.state.field(editorLivePreviewField,false)||
      tr.startState.field(editorInfoField,false)?.file?.path!==tr.state.field(editorInfoField,false)?.file?.path?build(tr.state):old,
    provide:f=>EditorView.decorations.from(f)
  });
}
