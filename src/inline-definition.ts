import {basketCheck,type BasketControls} from "./excerpt-basket";
import {rowAppearance} from "./compact-rows";
import {relations} from "./relations";
import type {EditorView} from "@codemirror/view";
import {editorInfoField,setIcon,type App,type MarkdownView} from "obsidian";
import {accessDetail} from "./field-access";
import {blockIdLines,checkBlockId,type Entry} from "./formats";
import {targetParts} from "./kinds";
import {noteRenderer} from "./note-renderer";
import {renderPreview} from "./preview";
import {label,sameFile} from "./ranges";
import {sameFunctionTitle,shortRustTitles} from "./rust-titles";
import type {Ref,SourceStore} from "./source";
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

// Keep just enough of each path to distinguish files like api/mod.rs and vm/mod.rs.
function locationName(ref:Ref,other:Ref){
  const parts=ref.path.split("/"),peer=other.path.split("/");
  const file=parts.at(-1)!;
  if(ref.repo!==other.repo)return ref.repo+"/"+file;
  if(ref.path===other.path)return ref.sha===other.sha?file:file+"@"+ref.sha.slice(0,8);
  let count=1;
  while(count<parts.length&&parts.at(-count)===peer.at(-count))count++;
  return parts.slice(-count).join("/");
}

function definitionRoute(header:HTMLElement,source:Ref,target:Ref){
  const route=header.createSpan("co-inline-route");
  const full=(ref:Ref)=>ref.repo+"@"+ref.sha.slice(0,8)+"/"+ref.path;
  route.title=full(source)+" L"+source.start+" → "+full(target)+" "+label(target);
  const origin=route.createSpan();
  origin.createSpan({cls:"co-inline-file",text:locationName(source,target)});
  origin.createSpan({text:" L"+source.start});
  const destination=route.createSpan();
  destination.createSpan({text:" → "});
  destination.createSpan({cls:"co-inline-file",text:locationName(target,source)});
  destination.createSpan({text:" "+label(target)});
}

type Options={actions?:BasketControls;app:App;view:EditorView;store:SourceStore;open:Set<string>;embedded?:boolean};

// In source annotations, place the tree alongside the chip so its controls
// never participate in editing or folding the call site's own source range.
export function annotationDefinitions(app:App|undefined,view:EditorView,store:SourceStore,actions?:BasketControls){
  if(!app)return;
  const open=new Set<string>();
  return (entry:Entry,chip:HTMLElement)=>{
    if(!expandable(entry))return;
    const slot=chip.createSpan("co-inline-slot");
    slot.ondblclick=event=>event.stopPropagation();
    return inlineDefinition({app,view,store,open,actions,embedded:true},chip.parentElement!,slot,entry,0);
  };
}
export const expandable=(e:Entry)=>!!inlineTarget(e)||e.kind==="call"&&relations(e.detail).some(r=>r.kind==="条件实现");
const identity=(path:string,id:string)=>JSON.stringify([path,id]);

// Each occurrence has its own path. Never put virtual nodes into the editor
// tree, ordering model, or vault index.
export function inlineDefinition(options:Options,host:HTMLElement,controls:HTMLElement,entry:Entry,
  level:number,from=options.view.state.field(editorInfoField,false)?.file?.path||"",
  ancestors=new Set<string>(),branch="",expected=""):()=>void{
  const target=inlineTarget(entry);
  if(!target){
    const stops:(()=>void)[]=[];
    if(entry.kind==="call")for(const r of relations(entry.detail)){
      if(r.kind!=="条件实现"||!r.evidence)continue;
      const box=host.createEl("details",{cls:"co-inline-condition"});
      const head=box.createEl("summary",{text:"条件实现 · "+r.condition+" · L"+r.line});
      box.createEl("a",{text:"依据 · "+r.evidence.path+" "+label(r.evidence),attr:{href:r.evidence.url}});
      const current=(url:string)=>encodeURIComponent(url).replaceAll("-","%2D");
      if(current(entry.ref.url)!==r.origin){box.createSpan({text:"来源已变化，请核对"});continue;}
      stops.push(inlineDefinition(options,box,head,{...entry,target:r.link},level,from,ancestors,branch+r.row,r.destination));
    }
    return ()=>stops.forEach(stop=>stop());
  }
  const {app,view,store,open}=options;
  const key=branch+JSON.stringify([from,entry.id,target]);
  const toggle=controls.createEl("button",{type:"button",cls:"co-inline-toggle"});
  const panel=host.createDiv("co-inline-tree");
  panel.style.setProperty("--co-inline-level",String(level));
  // Anchor the first branch to the physical call. All subsequent links
  // inherit that anchor, so deep calls still have room to indent.
  if(!controls.closest(".co-inline-tree"))panel.style.setProperty("--co-inline-base",String(Math.max(0,level-1)));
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
      if(expected&&encodeURIComponent(node.entry.ref.url).replaceAll("-","%2D")!==expected)throw Error("条件实现已变化，请核对");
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
      const local=sameFile(entry.ref,node.entry.ref);
      const back=()=>{toggle.click();toggle.focus();};
      // Only a direct, unannotated call can share its row. Reader captions,
      // conditional implementations and source chips have their own layouts.
      const callHeading=controls.parentElement;
      const compact=entry.kind==="call"&&!expected&&!entry.note&&!node.entry.note&&
        sameFunctionTitle(entry,node.entry)&&callHeading?.matches(".co-left,.co-inline-heading")&&
        !callHeading.querySelector(".co-arrow,.co-inline-fold")?callHeading:undefined;
      if(!local&&!compact){
        const header=panel.createDiv("co-inline-header");
        definitionRoute(header,entry.ref,node.entry.ref);
        header.createEl("button",{type:"button",text:"返回现场"}).onclick=back;
      }
      for(const n of nodes){
        const e=n.entry;
        const outer=n===node?panel:containers.get(n.parent!.entry.id)!;
        const item=outer.createDiv("co-inline-item");
        item.dataset.definitionId=e.id;
        // A shared definition adds no extra level between the call and its children.
        const depth=level+n.depth-node.depth-(compact?1:0);
        const shared=n===node&&compact;
        item.style.setProperty("--co-inline-level",String(depth));
        if(depth&&!shared)item.addClass("co-inline-nested");
        if(depth>6)item.addClass("co-inline-deep");
        const row=item.createDiv(shared?"co-inline-summary":"co-inline-row");
        if(shared){
          shared.after(row);
          dispose.push(()=>row.remove());
        }
        const heading=shared?row:row.createDiv("co-inline-heading");
        const {kind,color,icon}=rowAppearance({entry:e});
        if(kind)heading.dataset.kind=kind;
        heading.dataset.color=color;
        const children=item.createDiv("co-inline-children");
        containers.set(e.id,children);
        if(!shared&&n.firstChild){
          const arrow=heading.createEl("button",{type:"button",cls:"co-inline-fold"});
          const fold=(closed:boolean)=>{
            children.hidden=closed;
            arrow.title=closed?"展开子树":"折叠子树";
            arrow.setAttribute("aria-label",arrow.title);
            arrow.setAttribute("aria-expanded",String(!closed));
            setIcon(arrow,closed?"chevron-right":"chevron-down");
          };
          fold(false);arrow.onclick=()=>fold(!children.hidden);
        }else if(!shared&&!inlineTarget(e))heading.createSpan("co-inline-dot");
        const slot=expandable(e)?heading.createSpan("co-inline-slot"):undefined;
        if(!shared&&icon!=="none")setIcon(heading.createSpan("co-node-icon"),icon);
        const caption=shared?(local?"定义":"→ "+locationName(e.ref,entry.ref)):labels.get(e)??e.title;
        const name=heading.createEl("button",{type:"button",cls:shared?"co-inline-preview":"co-inline-name"});
        if(shared)name.textContent=caption;
        else {
          // Prefer syntax boundaries to breaking a method name in the middle.
          for(const part of caption.split(/(?=\.\w)|(?<=::)|(?<=\()(?=\|)/)){
            if(name.firstChild)name.createEl("wbr");
            name.append(part);
          }
        }
        name.title=e.title+" · "+path+" · "+e.ref.path+" "+label(e.ref);
        if(shared){
          name.title="查看定义源码 · "+name.title;
          name.setAttribute("aria-label","查看定义源码 · "+e.title);
        }
        const source=item.createDiv("co-inline-source");
        source.hidden=true;
        let stop:(()=>void)|undefined;
        dispose.push(()=>stop?.());
        name.setAttribute("aria-expanded","false");
        name.onclick=()=>{
          source.hidden=!source.hidden;
          row.classList.toggle("co-open",!source.hidden);
          name.setAttribute("aria-expanded",String(!source.hidden));
          if(source.hidden){stop?.();stop=undefined;source.empty();return;}
          // A nested interactive preview would be picked up by the enclosing
          // source selection, navigation and line annotation handlers.
          if(options.embedded){
            const pre=source.createEl("pre",{text:"正在读取源码…"});
            void store.get(e.ref,false).then(lines=>{
              if(e.ref.end>lines.length)throw Error("定义超出源码范围");
              pre.textContent=(e.ref.ranges??[e.ref]).flatMap(r=>lines.slice(r.start-1,r.end).map((line,i)=>{
                const n=r.start+i,note=e.lineNotes.get(n);
                return n+"  "+line+(note?"  💬 "+note:"");
              })).join("\n");
            }).catch(error=>{pre.textContent=String(error);});
            return;
          }
          stop=renderPreview(source,e.ref,store,undefined,undefined,{
            notes:e.lineNotes,readOnly:true,save:()=>false,annotationRenderer:()=>noteRenderer(app,path)});
        };
        if(!shared){
          const note=row.createDiv("co-inline-note");
          if(e.note)renderer.markdown(note,e.note);
          else row.addClass("co-inline-no-note");
        }
        const actions=row.createDiv("co-inline-actions");
        const tools=actions.createSpan("co-inline-tools");
        const tool=(icon:string,title:string,run:()=>void,parent:HTMLElement=tools)=>{
          const button=parent.createEl("button",{type:"button",attr:{title,"aria-label":title}});
          setIcon(button,icon);
          button.onclick=run;
          return button;
        };
        const detail=accessDetail(e.detail);
        if(detail.trim()){
          const body=item.createDiv("co-inline-detail");
          body.hidden=true;
          const more=tool("message-square-text","显示详情",()=>{
            body.hidden=!body.hidden;
            more.title=body.hidden?"显示详情":"隐藏详情";
            more.setAttribute("aria-label",more.title);
            more.setAttribute("aria-expanded",String(!body.hidden));
          },actions);
          more.setAttribute("aria-expanded","false");
          renderer.markdown(body,detail);
        }
        if((local||shared)&&n===node)tool("corner-up-left","返回现场",back);
        if(options.actions){
          const current={path,entry:e};
          const action=options.actions.original;
          if(action){
            if(shared)tool("arrow-up-right","进入定义",()=>action(current,"read"));
            else {
              const book=tool("book-open",n===node?"进入定义":"进入函数阅读",()=>action(current,"source"),actions);
              book.addClass("co-inline-read");
              book.title="进入函数阅读 · "+e.ref.path+" "+label(e.ref);
            }
            tool("pencil","编辑原分析",()=>action(current,"edit"));
          }
          const via=entry.kind==="call"&&!expected?{call:{path:from,entry},definition:{path,entry:node.entry}}:undefined;
          const pick=tools.createSpan("co-inline-pick");
          dispose.push(options.actions.basket.subscribe(basketCheck(pick,options.actions,current,via)));
        }
        const link=actions.createEl("button",{type:"button",cls:"co-inline-link",text:label(e.ref),attr:{title:"打开原节点 · "+path}});
        if((local||shared)&&n===node)link.title+="\n"+entry.ref.path+" L"+entry.ref.start+" → "+
          (local?"":e.ref.path+" ")+label(e.ref);
        if(shared)link.setAttribute("aria-label","打开定义 · "+e.title+" "+label(e.ref));
        link.onclick=()=>void app.workspace.openLinkText(path+"#^"+e.id,from,true);
        if(slot){
          const visited=new Set(ancestors);
          for(let p=n.parent;p&&p.index>=node.index;p=p.parent)visited.add(identity(path,p.entry.id));
          dispose.push(inlineDefinition(options,item,slot,e,depth+1,path,visited,key));
        }
        item.appendChild(children);
      }
    }catch(error){
      if(token!==generation)return;
      clear();
      panel.textContent=error instanceof Error?error.message:String(error);
      if(entry.kind==="call"&&options.actions?.original&&!expected)
        panel.createEl("button",{type:"button",text:"重选目标"}).onclick=()=>options.actions!.original!({path:from,entry},"link");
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
