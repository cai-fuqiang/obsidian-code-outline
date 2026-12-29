import {rustSymbols} from "./rust-class";
import {localTitle,sameFunctionTitle} from "./rust-titles";
import {CodeOutlineModal} from "./modal-base";
import {definitionPicker,definitionReview} from "./definition-picker";
import {coversCall} from "./definition-search";
import {checkBlockId,duplicateMessage} from "./formats";
import { App, editorInfoField, MarkdownView, Notice, TFile } from "obsidian";
import type { EditorView } from "@codemirror/view";
import { targetParts } from "./kinds";
import { Entry, parseEntries } from "./outline";
import { fileRange, label } from "./ranges";
import { localFunctions, supportsStructure } from "./structure";
import { parseRef, Ref, SourceStore } from "./source";
import { IndexModal } from "./index-modal";
import { definitionNode, identicalRange, type IndexedNode,VaultIndex } from "./vault-index";

export function localCallDefinitions(lines:string[],call:Entry){
  const local=localTitle(call);
  const name=/^\s*([a-zA-Z_]\w*)\s*(?:\(.*\))?\s*$/.exec(local)?.[1];
  if(name)return localFunctions(lines,name,call.ref.path);
  if(!/\.rs$/i.test(call.ref.path))return [];
  return rustSymbols(lines,call.ref).filter(s=>s.kind==="function"&&
    sameFunctionTitle(call,{...call,title:s.title})).map(s=>s.ref);
}

export function filePath(view:EditorView) {
  return view.state.field(editorInfoField,false)?.file?.path || "";
}
const canDefine=definitionNode;
export type Destination={view:EditorView; entry:Entry};

// Resolve by stable block ID, never by matching titles or by line number.
export async function editorForFile(app:App,file:TFile,source?:EditorView):Promise<EditorView> {
  const find=(editor:unknown)=>(editor as {cm?:EditorView})?.cm;
  const existing=app.workspace.getLeavesOfType("markdown").map(l=>l.view as MarkdownView)
    .filter(v=>v.file?.path===file.path && v.getMode()==="source" && find(v.editor)?.dom.isConnected)
    .map(v=>find(v.editor)!);
  let cm:EditorView|undefined=source?.dom.isConnected&&filePath(source)===file.path?source:existing[0];
  if(existing.some(v=>filePath(v)!==file.path||!v.state.doc.eq(cm!.state.doc)))
    throw Error("多个编辑窗口内容不一致，请先核对："+file.path);
  if(!cm) {
    const leaf=app.workspace.getLeaf("tab");
    await leaf.openFile(file,{active:false,state:{mode:"source"}});
    cm=find((leaf.view as MarkdownView).editor);
  }
  if(!cm || !cm.dom.isConnected || filePath(cm)!==file.path)
    throw Error("请在编辑视图打开关联笔记后重试。");
  return cm;
}
export async function resolveIndexedNode(app:App,path:string,id:string,source?:EditorView):Promise<Destination> {
  let view=source;
  if(!view || filePath(view)!==path || !view.dom.isConnected){
    const file=app.vault.getFileByPath(path);
    if(!file || file.extension!=="md")throw Error("笔记已移动或删除，请重新搜索。");
    view=await editorForFile(app,file,source);
  }
  checkBlockId(view.state.doc.toString(),path,id);
  const entry=parseEntries(view.state.doc.toString()).find(e=>e.id===id);
  if(!entry)throw Error("节点已删除或块 ID 已改变，请重新搜索。");
  return {view,entry};
}
export async function resolveTarget(app:App,source:EditorView,target:string):Promise<Destination> {
  const link=targetParts(target);
  if(!link)throw Error("函数定义引用无效，请重新关联。");
  const path=filePath(source);
  let view=source;
  if(link.file) {
    const file=app.metadataCache.getFirstLinkpathDest(link.file,path);
    if(!file || file.extension!=="md")throw Error("没有找到关联笔记，请重新关联。");
    view=await editorForFile(app,file,source);
  }
  checkBlockId(view.state.doc.toString(),filePath(view),link.id);
  const entry=parseEntries(view.state.doc.toString()).find(e=>e.id===link.id);
  if(!entry)throw Error("定义节点已删除或块 ID 已改变，请重新关联。");
  if(!canDefine(entry))throw Error("请选择函数定义或未标注类型的旧版节点。");
  return {view,entry};
}

type LinkAction={type:"existing";target:string}|{type:"new";ref:Ref}|{type:"clear"};
export class DefinitionModal extends CodeOutlineModal {
  private live=false;
  constructor(private host:App,private store:SourceStore,private call:Entry,private entries:Entry[],
    private apply:(action:LinkAction)=>boolean,private index?:VaultIndex,private view?:EditorView,private navigate?:()=>void,
    private proposed?:IndexedNode) {super(host);}
  onOpen() {
    this.live=true;
    const root=this.contentEl;
    root.addClass("co-modal","co-definition-modal");
    const call=this.call;
    root.createEl("h2",{text:"关联函数定义 · "+call.title});
    root.createDiv({cls:"co-parent-help",text:"调用位置保留在 "+call.ref.path+" "+label(call.ref)});
    if(call.target)root.createDiv({cls:"co-parent-path",text:"当前定义 [["+call.target+"]] · 改绑或解除不会删除原定义"});
    const labelInput=root.createEl("label",{text:"复用已有节点"});
    const select=labelInput.createEl("select",{cls:"co-existing-definition"});
    select.createEl("option",{text:"选择本篇笔记中的函数或旧版节点"}).value="";
    for(const entry of this.entries) {
      if(!canDefine(entry) || entry.id===call.id)continue;
      const warning=coversCall(entry.ref,call.ref)?"（包含调用点）":"";
      select.createEl("option",{text:entry.title+warning+" · "+entry.ref.path+" "+label(entry.ref)+" · "+entry.id}).value=entry.id;
    }
    const input=root.createEl("label",{text:"源码永久链接或 Obsidian 块引用"}).createEl("input",{type:"text",cls:"co-definition-input"});
    input.placeholder="https://github.com/…#L123 或 [[VFS#^co-001]]";
    const info=root.createDiv({cls:"co-parent-help"});
    const suggestions=root.createDiv("co-ref-actions");
    const review=definitionReview(root,call);
    let candidates:IndexedNode[]=[];
    let picked:IndexedNode|undefined;
    const update=()=>{
      const ref=parseRef(input.value.trim());
      const link=targetParts(/^\[\[([^\]|]+)/.exec(input.value.trim())?.[1]||"");
      const path=link?.file?this.host.metadataCache?.getFirstLinkpathDest(link.file,this.view?filePath(this.view):"")?.path:this.view?filePath(this.view):"";
      const chosen=picked??(link?candidates.find(n=>n.path===path&&n.entry.id===link.id):undefined);
      review(chosen?.entry.ref,chosen?.entry.title,chosen?chosen.path+"#"+chosen.entry.id:"");
      suggestions.empty();
      const same=candidates.filter(n=>!coversCall(n.entry.ref,call.ref)&&(ref?identicalRange(n.entry.ref,ref):
        sameFunctionTitle(call,n.entry)&&n.entry.ref.repo.toLowerCase()===call.ref.repo.toLowerCase()&&n.entry.ref.sha===call.ref.sha));
      if(same.length&&(!input.value||ref)&&this.index&&this.view){
        suggestions.createSpan({text:ref?"相同源码范围":"同版本同名候选"});
        for(const n of same.slice(0,6)){
          const target=this.index.target(n,filePath(this.view));
          if(!target)continue;
          const b=suggestions.createEl("button",{type:"button",text:n.path+" · "+label(n.entry.ref),cls:"co-definition-match"});
          b.title=n.entry.title+" · "+n.entry.ref.path+" · "+n.entry.id;
          b.onclick=()=>{picked=n;select.value="";input.value="[["+target+"]]";update();};
        }
      }
      info.textContent=ref ? "将预览 "+ref.path+" "+label(ref)+"，确认后归档并关联。" :
        chosen?"将关联 "+chosen.entry.title+" · "+chosen.entry.ref.path+" "+label(chosen.entry.ref):"复用已有节点时，所有调用点共用同一份分析。";
    };
    input.oninput=()=>{picked=undefined;select.value="";update();};
    select.onchange=()=>{picked=undefined;input.value=select.value?"[[#^"+select.value+"]]":"";update();};
    update();
    if(this.index && this.view) {
      const index=this.index,view=this.view;
      const ready=index.refresh(view).then(snapshot=>{
        if(!this.live)return;
        candidates=snapshot.nodes.filter(n=>!n.duplicateId&&canDefine(n.entry)&&
          !(n.path===filePath(view)&&n.entry.id===call.id));
        update();
      }).catch(()=>{if(this.live)info.textContent="无法读取已有定义，请重试。";});
      const choose=(ref:Ref,node?:IndexedNode)=>{
        const target=node&&index.target(node,filePath(view));
        if(node&&!target){new Notice("无法建立可靠的笔记块引用，请检查笔记路径。");return;}
        picked=node;select.value="";input.value=target?"[["+target+"]]":ref.url;update();
      };
      if(this.proposed)choose(this.proposed.entry.ref,this.proposed);
      if(supportsStructure(call.ref.path))
        definitionPicker(root,this.store,call,async()=>{await ready;return candidates;},choose,()=>this.live);
      const browse=root.createEl("button",{type:"button",cls:"co-global-definition",text:"在所有笔记中查找已有定义"});
      browse.onclick=()=>{
        const draft=parseRef(input.value.trim());
        new IndexModal(this.host,"查找已有函数定义",async()=>{
          const snapshot=await index.refresh(view);
          return {...snapshot,nodes:snapshot.nodes.filter(n=>!(n.path===filePath(view) && n.entry.id===call.id))};
        },async node=>{
          if(!this.live)throw Error("关联窗口已关闭");
          const latest=await index.refresh(view);
          if(!this.live)throw Error("关联窗口已关闭");
          const current=latest.nodes.find(n=>n.path===node.path && n.entry.id===node.entry.id && n.entry.ref.url===node.entry.ref.url && canDefine(n.entry));
          if(!current)throw Error("定义已变化，请重新搜索");
          const target=index.target(current,filePath(view));
          if(!target)throw Error("无法建立可靠的笔记块引用，请检查笔记路径");
          picked=current;select.value="";input.value="[["+target+"]]";update();
          info.textContent="已选择 "+node.path+" · "+node.entry.title+"，点击继续保存关联。";
        },draft?.url||localTitle(call),true).open();
      };
    }
    if(this.navigate){
      const separate=root.createEl("button",{text:call.target?"进入当前定义":"查找匹配定义或独立归档",cls:"co-deep-definition"});
      separate.onclick=()=>{this.close();this.navigate?.();};
      if(!call.target)root.createDiv({cls:"co-parent-help",text:"独立归档优先查找同版本已有分析。粘贴永久链接后点「继续」预览归档位置并回写调用链接。"});
    }
    const actions=root.createDiv({cls:"co-form-actions"});
    const button=(text:string,cls:string,run:()=>void|Promise<void>)=>{
      const b=actions.createEl("button",{type:"button",cls,text});
      b.onclick=()=>void run();return b;
    };
    const submit=(action:LinkAction)=>{if(this.apply(action))this.close();};
    if(call.target)button("解除关联","co-unlink",()=>submit({type:"clear"}));
    if(supportsStructure(call.ref.path)) {
      const lookup=button("查找同文件定义","co-local-definition",async()=>{
        lookup.disabled=true;
        const previous=input.value;
        try {
          const lines=await this.store.get(call.ref);
          if(!this.live || input.value!==previous)return;
          const found=localCallDefinitions(lines,call);
          if(found.length!==1) {
            info.textContent="未找到唯一、明确的同文件定义。请粘贴永久链接或选择已有节点。";return;
          }
          picked=undefined;select.value="";
          input.value=fileRange(call.ref,found[0].start,found[0].end).url;update();
        } catch {info.textContent="无法获取源文件，请手动粘贴链接。";}
        finally {lookup.disabled=false;}
      });
    }
    button("暂不关联","co-later",()=>this.close());
    const confirm=button("继续","mod-cta",async()=>{
      if(confirm.disabled)return;
      const raw=input.value.trim();
      const ref=parseRef(raw);
      if(ref) {
        const matches=candidates.filter(n=>n.entry.kind==="function"&&identicalRange(n.entry.ref,ref));
        if(matches.length>1){new Notice("有多份定义，请从候选中选择。");return;}
        if(!matches.length){submit({type:"new",ref});return;}
        const target=this.index?.target(matches[0],filePath(this.view!));
        if(!target){new Notice("无法确认目标，请重选。");return;}
        picked=matches[0];input.value="[["+target+"]]";update();
        return confirm.click();
      }
      const target=/^\[\[([^\]|]+)(?:\|[^\]]*)?\]\]$/.exec(raw)?.[1];
      const parts=target && targetParts(target);
      if(!target || !parts) {new Notice("请粘贴完整永久链接或带块 ID 的双链。");return;}
      if(!this.view||!this.index)return;
      const from=filePath(this.view);
      const path=parts.file?this.host.metadataCache?.getFirstLinkpathDest(parts.file,from)?.path:from;
      if(!path){new Notice("没有找到关联笔记，请重新选择。");return;}
      confirm.disabled=true;
      try{
        const snapshot=await this.index.refresh(this.view);
        if(!this.live||raw!==input.value.trim()||from!==filePath(this.view))return;
        if(snapshot.failed.includes(path))throw Error("读取关联笔记失败，请重试。");
        const dest=snapshot.nodes.find(n=>n.path===path&&n.entry.id===parts.id);
        if(dest?.duplicateId)throw Error(duplicateMessage(path,parts.id,dest.duplicateLines));
        if(parts.file&&this.host.metadataCache.getFirstLinkpathDest(parts.file,from)?.path!==path)
          throw Error("关联笔记已变化，请重新选择。");
        if(!dest||!canDefine(dest.entry))throw Error("请选择已存在的定义节点。");
        if(picked&&(picked.path!==dest.path||picked.entry.id!==dest.entry.id||picked.entry.ref.url!==dest.entry.ref.url))
          throw Error("选择的定义已变化，请重新选择。");
        if(!review(dest.entry.ref,dest.entry.title,dest.path+"#"+dest.entry.id,true))return;
        submit({type:"existing",target});
      }catch(e){if(this.live)new Notice(String(e));}
      finally{confirm.disabled=false;}
    });
    input.onkeydown=e=>{if(e.key==="Enter" && !e.isComposing){e.preventDefault();confirm.click();}};
    input.focus();
  }
  onClose(){this.live=false;this.contentEl.empty();}
}
