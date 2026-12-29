import {externalDefinitions,localDefinitions} from "./annotation-definitions";
import { App, Notice, setIcon } from "obsidian";
import type { EditorView } from "@codemirror/view";
import { undo, redo } from "@codemirror/commands";
import { filePath, type Destination } from "./definitions";
import { parseEntries, rowsFor, noteRenderer, type Entry } from "./outline";
import { contains, descendants, label, type RangeDraft } from "./ranges";
import { expandedPosition, renderPreview, type PreviewPosition } from "./preview";
import type { Navigation } from "./navigation";
import type { SourceStore } from "./source";
import { statusLabel, styleStatus } from "./analysis-state";

type ComparisonActions={
  choose:()=>void;close:()=>void;
  edit:(view:EditorView,entry:Entry)=>void;
  status?:(view:EditorView,entry:Entry)=>void;
  annotate:(view:EditorView,entry:Entry,line:number,text:string)=>boolean;
  apply:(view:EditorView,entry:Entry,draft:RangeDraft,more:boolean)=>boolean;
};
/** The secondary code pane has its own editor, source range, notes and navigation. */
export class ComparisonPane {
  private live=true;
  private queued=false;
  private file:string;
  private entry:Entry;
  private dispose?:()=>void;
  private unloadNotes=()=>{};
  private position?:()=>PreviewPosition;
  private state?:PreviewPosition;
  private nav?:Navigation;
  private details=false;
  readonly view:EditorView;
  constructor(private app:App,private host:HTMLElement,destination:Destination,private store:SourceStore,private actions:ComparisonActions){
    this.view=destination.view;this.entry=destination.entry;this.file=filePath(this.view);this.refresh();
  }
  changed(view:EditorView){
    if(!this.live||this.queued||view!==this.view)return;
    this.queued=true;
    queueMicrotask(()=>{this.queued=false;if(this.live)this.refresh();});
  }
  private refresh(){
    if(!this.live)return;
    const previous=this.position?.()||this.state;
    this.dispose?.();this.dispose=undefined;this.position=undefined;this.nav=undefined;
    this.unloadNotes();this.unloadNotes=()=>{};
    const host=this.host;host.replaceChildren();
    const head=host.createDiv({cls:"co-compare-heading"});
    const title=head.createDiv({cls:"co-compare-title",text:this.entry.title});
    const controls=head.createDiv({cls:"co-compare-controls"});
    const button=(name:string,icon:string,run:()=>void)=>{
      const b=controls.createEl("button",{type:"button",cls:"co-reader-control",attr:{title:name,"aria-label":name}});setIcon(b,icon);b.onclick=run;return b;
    };
    button("切换对照节点","replace",this.actions.choose);
    button("关闭源码对照","x",this.actions.close);
    const snapshot=this.view.state.doc.toString();
    const rows=this.view.dom.isConnected&&filePath(this.view)===this.file?rowsFor(parseEntries(snapshot)):[];
    const at=rows.findIndex(row=>row.entry.id===this.entry.id);
    if(at<0){host.createDiv({cls:"co-preview-message",text:"对照笔记已关闭、移动或节点已删除，请重新选择。"});return;}
    const entry=rows[at].entry;
    if(entry.ref.url!==this.entry.ref.url)this.state=previous&&contains(entry.ref,this.entry.ref)?expandedPosition(previous,this.entry.ref,entry.ref):undefined;
    else this.state=previous;
    this.entry=entry;title.textContent=entry.title;
    title.title=this.file+" · "+entry.ref.repo+" · "+entry.ref.path+" "+label(entry.ref);
    button("编辑对照节点","pencil",()=>this.actions.edit(this.view,entry));
    if(this.actions.status)button("设置对照节点分析状态","list-checks",()=>this.actions.status?.(this.view,entry));
    button("撤销对照笔记修改","undo-2",()=>undo(this.view));
    button("重做对照笔记修改","redo-2",()=>redo(this.view));
    const info=host.createDiv({cls:"co-compare-info"});
    info.createSpan({text:this.file+" · "+entry.ref.path+" "+label(entry.ref)+" · "+entry.ref.sha.slice(0,8),attr:{title:entry.ref.repo+" · "+entry.ref.sha}});
    if(entry.status){const badge=info.createSpan();styleStatus(badge,entry.status);badge.title=statusLabel(entry.status);}
    const {markdown,unload}=noteRenderer(this.app,this.view);this.unloadNotes=unload;
    if(entry.note||entry.detail){
      const notes=host.createDiv({cls:"co-compare-notes"});
      if(entry.note)markdown(notes.createDiv({cls:"co-reader-note"}),entry.note);
      if(entry.detail){
        const disclosure=notes.createEl("details");disclosure.open=this.details;
        disclosure.createEl("summary",{text:"详细注释"});markdown(disclosure.createDiv({cls:"co-reader-detail"}),entry.detail);
        disclosure.ontoggle=()=>{this.details=disclosure.open;};
      }
    }
    const body=host.createDiv({cls:"co-compare-body"});
    const children=descendants(rows,at,localDefinitions(rows,()=>snapshot));
    const fresh=()=>{
      if(this.live&&this.view.dom.isConnected&&filePath(this.view)===this.file&&!this.view.state.readOnly&&this.view.state.doc.toString()===snapshot)return true;
      new Notice("对照笔记已变化，请重新选择后保存。");return false;
    };
    this.dispose=renderPreview(body,entry.ref,this.store,undefined,()=>this.actions.edit(this.view,entry),{
      editor:this.view,notes:entry.lineNotes,position:this.state,annotationRenderer:()=>noteRenderer(this.app,this.view),
      save:(line,text,position,owner)=>{
        this.state=position;return fresh()&&this.actions.annotate(this.view,owner||entry,line,text);
      },
      ranges:{externalDefinition:externalDefinitions(this.app,this.file),entry,children,inlineOnly:false,reader:true,toggleLayout:()=>{},
        edit:child=>this.actions.edit(this.view,child),
        status:this.actions.status?child=>{if(fresh())this.actions.status?.(this.view,child);}:undefined,
        locate:child=>this.nav?.jump(child.ref.start,child.ref.end,false),
        apply:(draft,more,position)=>{this.state=position;return fresh()&&this.actions.apply(this.view,entry,draft,more);},
      },
      ready:(nav,_code,position)=>{this.nav=nav;this.position=position;},
    });
  }
  close(){this.live=false;this.dispose?.();this.dispose=undefined;this.unloadNotes();this.host.replaceChildren();}
}
