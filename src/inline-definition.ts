import type {EditorView} from "@codemirror/view";
import {editorInfoField,setIcon,type App,type MarkdownView} from "obsidian";
import {accessDetail} from "./field-access";
import {blockIdLines,checkBlockId,type Entry} from "./formats";
import {targetParts} from "./kinds";
import {noteRenderer} from "./note-renderer";
import {renderPreview} from "./preview";
import {label} from "./ranges";
import {shortRustTitles} from "./rust-titles";
import type {SourceStore} from "./source";
import {OutlineTree} from "./tree";
import {definitionNode} from "./vault-index";

// A definition reference carries no evidence of a call. Keep it out of
// the call graph, while offering the same read-only expansion.
export function inlineTarget(e:Entry){
  if(e.kind==="call")return e.target;
  if(e.kind==="block"&&e.unknownMetadata.includes("<!-- co-definition-ref -->"))
    return /^\[\[([^\[\]|]+)\|函数定义\]\]/.exec(e.note)?.[1];
}

async function resolve(app:App,view:EditorView,from:string,target:string){
  const part=targetParts(target);
  if(!part)throw Error("定义引用格式无效");
  const file=part.file?app.metadataCache.getFirstLinkpathDest(part.file,from):undefined;
  const path=part.file?file?.path:from;
  if(!path||file&&file.extension!=="md")throw Error("找不到定义笔记");
  const live=new Set<string>();
  if(view.state.field(editorInfoField,false)?.file?.path===path)live.add(view.state.doc.toString());
  for(const leaf of app.workspace.getLeavesOfType?.("markdown")??[]){
    const md=leaf.view as MarkdownView;
    if(md.file?.path!==path||md.getMode()!=="source")continue;
    const cm=(md.editor as {cm?:EditorView}).cm;
    if(cm?.dom.isConnected)live.add(cm.state.doc.toString());
  }
  if(live.size>1)throw Error("定义笔记的多个编辑窗口内容不一致");
  const text=live.values().next().value??await app.vault.cachedRead(file??app.vault.getFileByPath(path)!);
  checkBlockId(text,path,part.id);
  const tree=new OutlineTree(text),node=tree.byId.get(part.id);
  if(!node||node.entry.unsafeMetadata||!definitionNode(node.entry))throw Error("定义已失效，请检查关联");
  return {path,tree,node};
}

type Options={app:App;view:EditorView;store:SourceStore;open:Set<string>;embedded?:boolean};

// In source annotations, place the tree alongside the chip so its controls
// never participate in editing or folding the call site's own source range.
export function annotationDefinitions(app:App|undefined,view:EditorView,store:SourceStore){
  if(!app)return;
  const open=new Set<string>();
  return (entry:Entry,chip:HTMLElement)=>{
    if(!inlineTarget(entry))return;
    const slot=chip.createSpan("co-inline-slot");
    slot.ondblclick=event=>event.stopPropagation();
    return inlineDefinition({app,view,store,open,embedded:true},chip.parentElement!,slot,entry,0);
  };
}
const identity=(path:string,id:string)=>JSON.stringify([path,id]);

// Each occurrence has its own path. Never put virtual nodes into the editor
// tree, ordering model, or vault index.
export function inlineDefinition(options:Options,host:HTMLElement,controls:HTMLElement,entry:Entry,
  level:number,from=options.view.state.field(editorInfoField,false)?.file?.path||"",
  ancestors=new Set<string>(),branch=""):()=>void{
  const target=inlineTarget(entry);
  if(!target)return ()=>{};
  const {app,view,store,open}=options;
  const key=branch+JSON.stringify([from,entry.id,target]);
  const toggle=controls.createEl("button",{type:"button",cls:"co-inline-toggle"});
  const panel=host.createDiv("co-inline-tree");
  panel.style.setProperty("--co-inline-level",String(level));
  let generation=0;
  const dispose:(()=>void)[]=[];
  const clear=()=>{
    generation++;
    for(const stop of dispose.splice(0))stop();
    panel.empty();
  };
  const render=async()=>{
    clear();
    const token=generation;
    const expanded=open.has(key);
    const caption=expanded?"收起关联定义":"原地展开关联定义";
    toggle.title=caption;toggle.setAttribute("aria-label",caption);
    toggle.setAttribute("aria-expanded",String(expanded));
    setIcon(toggle,expanded?"chevron-down":"chevron-right");
    panel.hidden=!expanded;
    if(!expanded)return;
    panel.textContent="正在读取定义…";
    try{
      const {tree,path,node}=await resolve(app,view,from,target);
      if(token!==generation)return;
      const root=identity(path,node.entry.id);
      if(ancestors.has(root)){panel.textContent="递归引用 · "+node.entry.title;return;}
      const nodes=tree.nodes.slice(node.index,node.index+node.count+1);
      const ids=blockIdLines(tree.text);
      if(nodes.some(n=>ids.get(n.entry.id)?.length!==1||n.entry.unsafeMetadata))
        throw Error("定义子树含重复块 ID 或异常元数据");
      const labels=shortRustTitles(nodes.map(n=>({entry:n.entry,parent:n===node?"":n.parent!.entry.id,
        owner:n===node?undefined:n.parent?.entry})));
      const renderer=noteRenderer(app,path);
      dispose.push(renderer.unload);
      const containers=new Map<string,HTMLElement>();
      panel.empty();
      for(const n of nodes){
        const e=n.entry;
        const outer=n===node?panel:containers.get(n.parent!.entry.id)!;
        const item=outer.createDiv("co-inline-item");
        item.dataset.definitionId=e.id;
        const row=item.createDiv("co-inline-row");
        const children=item.createDiv("co-inline-children");
        containers.set(e.id,children);
        if(n.firstChild){
          const arrow=row.createEl("button",{type:"button",cls:"co-inline-fold"});
          const fold=(closed:boolean)=>{
            children.hidden=closed;
            arrow.title=closed?"展开子树":"折叠子树";
            arrow.setAttribute("aria-label",arrow.title);
            arrow.setAttribute("aria-expanded",String(!closed));
            setIcon(arrow,closed?"chevron-right":"chevron-down");
          };
          fold(false);arrow.onclick=()=>fold(!children.hidden);
        }else if(!inlineTarget(e))row.createSpan({cls:"co-inline-dot",text:"·"});
        const name=row.createEl("button",{type:"button",cls:"co-inline-name",text:labels.get(e)??e.title});
        name.title=e.title+" · "+path+" · "+e.ref.path+" "+label(e.ref);
        const source=item.createDiv("co-inline-source");
        source.hidden=true;
        let stop:(()=>void)|undefined;
        dispose.push(()=>stop?.());
        name.setAttribute("aria-expanded","false");
        name.onclick=()=>{
          source.hidden=!source.hidden;
          name.setAttribute("aria-expanded",String(!source.hidden));
          if(source.hidden){stop?.();stop=undefined;source.empty();return;}
          // A nested interactive preview would be picked up by the enclosing
          // source selection, navigation and line annotation handlers.
          if(options.embedded){
            const pre=source.createEl("pre",{text:"正在读取源码…"});
            void store.get(e.ref,false).then(lines=>{
              if(e.ref.end>lines.length)throw Error("定义超出源码范围");
              pre.textContent=lines.slice(e.ref.start-1,e.ref.end).map((line,i)=>{
                const n=e.ref.start+i,note=e.lineNotes.get(n);
                return n+"  "+line+(note?"  💬 "+note:"");
              }).join("\n");
            }).catch(error=>{pre.textContent=String(error);});
            return;
          }
          stop=renderPreview(source,e.ref,store,undefined,undefined,{
            notes:e.lineNotes,readOnly:true,save:()=>false,annotationRenderer:()=>noteRenderer(app,path)});
        };
        if(e.note)renderer.markdown(row.createDiv("co-inline-note"),e.note);
        const detail=accessDetail(e.detail);
        if(detail.trim()){
          const details=item.createEl("details");
          details.createEl("summary",{text:"详情"});
          renderer.markdown(details.createDiv(),detail);
        }
        const link=row.createEl("button",{type:"button",cls:"co-inline-link",text:label(e.ref),attr:{title:"打开原节点 · "+path}});
        link.onclick=()=>void app.workspace.openLinkText(path+"#^"+e.id,from,true);
        if(inlineTarget(e)){
          const visited=new Set(ancestors);
          for(let p=n.parent;p&&p.index>=node.index;p=p.parent)visited.add(identity(path,p.entry.id));
          const slot=row.createSpan("co-inline-slot");
          row.insertBefore(slot,name);
          dispose.push(inlineDefinition(options,item,slot,e,0,path,visited,key));
        }
        item.appendChild(children);
      }
    }catch(error){
      if(token===generation)panel.textContent=error instanceof Error?error.message:String(error);
    }
  };
  toggle.onclick=event=>{
    event.stopPropagation();
    if(!open.delete(key))open.add(key);
    void render();
  };
  void render();
  return clear;
}
