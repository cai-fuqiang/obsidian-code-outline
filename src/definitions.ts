import {localTitle,sameFunctionTitle} from "./rust-titles";
import {CodeOutlineModal} from "./modal-base";
import {definitionPicker,definitionReview} from "./definition-picker";
import {coversCall,matchesDefinition,methodHelp,sourceDefinitions,uniqueRustDefinition,type SourceDefinition} from "./definition-search";
import {checkBlockId,duplicateMessage} from "./formats";
import { App, editorInfoField, MarkdownView, Notice, TFile } from "obsidian";
import type { EditorView } from "@codemirror/view";
import { pastedBlockLink, targetParts } from "./kinds";
import { Entry, parseEntries } from "./outline";
import { fileRange, label } from "./ranges";
import { localFunctions, supportsStructure } from "./structure";
import { parseRef, Ref, SourceStore } from "./source";
import { IndexModal } from "./index-modal";
import { definitionNode, definitionTitle, identicalRange, sameIndexedTarget, type IndexedNode,VaultIndex } from "./vault-index";

export function localCallDefinitions(lines:string[],call:Entry):SourceDefinition[]{
  const name=/^\s*([a-zA-Z_]\w*)\s*(?:\(.*\))?\s*$/.exec(localTitle(call))?.[1];
  if(/\.rs$/i.test(call.ref.path)){
    return sourceDefinitions(call.ref,lines,name).filter(hit=>!hit.declaration&&
      (name||hit.qualified&&sameFunctionTitle(call,{...call,title:hit.qualified})));
  }
  return name?localFunctions(lines,name,call.ref.path).map(({start,end})=>({
    ref:fileRange(call.ref,start,end),owner:"",declaration:false,preview:""
  })):[];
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

type LinkAction={type:"existing";target:string;node:IndexedNode}|{type:"new";ref:Ref}|{type:"clear"};
export class DefinitionModal extends CodeOutlineModal {
  private live=false;
  constructor(private host:App,private store:SourceStore,private call:Entry,private entries:Entry[],
    private apply:(action:LinkAction)=>boolean,private index:VaultIndex,private view:EditorView,private navigate?:()=>void,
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
      select.createEl("option",{text:definitionTitle(entry)+warning+" · "+entry.ref.path+" "+label(entry.ref)+" · "+entry.id}).value=entry.id;
    }
    const input=root.createEl("label",{text:"源码永久链接或 Obsidian 块引用"}).createEl("input",{type:"text",cls:"co-definition-input"});
    input.placeholder="https://github.com/…#L123 或 [[VFS#^co-001]]";
    const info=root.createDiv({cls:"co-parent-help"});
    const suggestions=root.createDiv("co-ref-actions");
    const review=definitionReview(root,call);
    const {index,view}=this,from=filePath(view);
    const live=()=>this.live&&view.dom.isConnected&&filePath(view)===from;
    const resolve=(file?:string)=>file?this.host.metadataCache?.getFirstLinkpathDest(file,from)?.path:from;
    let candidates:IndexedNode[]=[];
    let picked:IndexedNode|undefined,localHit:SourceDefinition|undefined;
    let generation=0;
    const pending=()=>{
      const token=generation,value=input.value,leaf=this.host.workspace.activeLeaf;
      return ()=>live()&&generation===token&&input.value===value&&this.host.workspace.activeLeaf===leaf;
    };
    const available=(n:IndexedNode)=>!n.duplicateId&&!n.entry.unsafeMetadata&&canDefine(n.entry)&&
      !(n.path===from&&n.entry.id===call.id);
    const update=()=>{
      const raw=pastedBlockLink(input.value.trim()),ref=parseRef(raw);
      const link=targetParts(/^\[\[([^\]|]+)/.exec(raw)?.[1]||"");
      const path=resolve(link?.file);
      const chosen=picked??(link?candidates.find(n=>n.path===path&&n.entry.id===link.id):undefined);
      review(chosen?.entry.ref,chosen?definitionTitle(chosen.entry):"",chosen?chosen.path+"#"+chosen.entry.id:"");
      suggestions.empty();
      const same=candidates.filter(n=>!coversCall(n.entry.ref,call.ref)&&(localHit?matchesDefinition(localHit,n):
        ref?identicalRange(n.entry.ref,ref):sameFunctionTitle(call,n.entry)&&
        n.entry.ref.repo.toLowerCase()===call.ref.repo.toLowerCase()&&n.entry.ref.sha===call.ref.sha));
      if(same.length&&(!raw||ref)){
        suggestions.createSpan({text:localHit?.qualified|| (ref?"相同源码范围":"同版本同名候选")});
        for(const n of same.slice(0,6)){
          if(!index.target(n,from))continue;
          const text=definitionTitle(n.entry)+" · "+n.entry.ref.path+" "+label(n.entry.ref)+" · "+n.path+"#^"+n.entry.id;
          const b=suggestions.createEl("button",{type:"button",text,cls:"co-definition-match"});
          b.onclick=()=>choose(n.entry.ref,n);
        }
      }
      info.textContent=localHit?.needsChoice?(localHit.qualified?localHit.qualified+" · ":"")+methodHelp:
        ref?"将核对 "+ref.path+" "+label(ref)+" 的源码和已有定义。":
        chosen?"将关联 "+definitionTitle(chosen.entry)+" · "+chosen.entry.ref.path+" "+label(chosen.entry.ref):
        "复用已有节点时，所有调用点共用同一份分析。";
    };
    const choose=(ref:Ref,node?:IndexedNode)=>{
      if(!live())return;
      const target=node&&index.target(node,from);
      if(node&&!target){new Notice("无法建立可靠的笔记块引用，请检查笔记路径。");return;}
      generation++;picked=node;localHit=undefined;select.value="";input.value=target?"[["+target+"]]":ref.url;update();
    };
    input.oninput=()=>{generation++;picked=undefined;localHit=undefined;select.value="";update();};
    select.onchange=()=>{
      const entry=this.entries.find(e=>e.id===select.value);
      generation++;localHit=undefined;picked=entry?{path:from,entry}:undefined;
      input.value=entry?"[[#^"+entry.id+"]]":"";update();
    };
    update();
    const ready=index.refresh(view).then(snapshot=>{
      if(!live())return;
      candidates=snapshot.nodes.filter(available);
      update();
    }).catch(()=>{if(live())info.textContent="无法读取已有定义，请重试。";});
    if(this.proposed)choose(this.proposed.entry.ref,this.proposed);
    if(supportsStructure(call.ref.path))
      definitionPicker(root,this.store,call,async()=>{await ready;return candidates;},choose,live);
    const browse=root.createEl("button",{type:"button",cls:"co-global-definition",text:"在所有笔记中查找已有定义"});
    browse.onclick=()=>{
      const draft=parseRef(input.value.trim()),current=pending();
      new IndexModal(this.host,"查找已有函数定义",async()=>{
        const snapshot=await index.refresh(view);
        return {...snapshot,nodes:snapshot.nodes.filter(available)};
      },async (node,active)=>{
        const latest=await index.refresh(view,node.path);
        if(!current()||!active())return;
        const dest=latest.nodes.find(n=>sameIndexedTarget(node,n)&&available(n));
        if(!dest)throw Error("定义已变化，请重新搜索");
        choose(dest.entry.ref,dest);
      },draft?.url||localTitle(call),true).open();
    };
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
        const current=pending();
        try {
          const lines=await this.store.get(call.ref);
          if(!current())return;
          const found=localCallDefinitions(lines,call);
          if(found.length!==1) {
            info.textContent=found.some(hit=>hit.needsChoice)?methodHelp:
              "未找到唯一、明确的同文件定义。请粘贴永久链接或选择已有节点。";return;
          }
          generation++;picked=undefined;select.value="";localHit=found[0];
          input.value=localHit.ref.url;update();
        } catch {if(current())info.textContent="无法获取源文件，请选择已有节点。";}
        finally {lookup.disabled=false;}
      });
    }
    button("暂不关联","co-later",()=>this.close());
    const confirm=button("继续","mod-cta",async()=>{
      if(confirm.disabled||!live())return;
      const raw=pastedBlockLink(input.value.trim()),ref=parseRef(raw);
      const target=/^\[\[([^\]|]+)(?:\|[^\]]*)?\]\]$/.exec(raw)?.[1];
      const parts=target?targetParts(target):undefined;
      if(!ref&&!parts){new Notice("请粘贴完整永久链接或带块 ID 的双链。");return;}
      const path=parts&&resolve(parts.file);
      if(parts&&!path){new Notice("没有找到关联笔记，请重新选择。");return;}
      confirm.disabled=true;
      const current=pending();
      try{
        await ready;
        if(!current())return;
        const rust=ref&&/\.rs$/i.test(ref.path);
        const hits=rust?await this.store.get(ref).then(lines=>sourceDefinitions(ref,lines)).catch(()=>[]):[];
        if(!current())return;
        const prior=ref?candidates.filter(n=>n.entry.kind==="function"&&identicalRange(n.entry.ref,ref)):[];
        const expected=picked??(parts?candidates.find(n=>n.path===path&&n.entry.id===parts.id):prior[0]);
        const snapshot=await index.refreshForLink(view,path??expected?.path);
        if(!current())return;
        if(path&&snapshot.failed.includes(path)||ref&&snapshot.failed.length)
          throw Error("笔记读取失败或多个窗口内容不一致，请重试。");
        let dest:IndexedNode|undefined,link=target;
        if(ref){
          const matches=snapshot.nodes.filter(n=>n.entry.kind==="function"&&identicalRange(n.entry.ref,ref));
          candidates=snapshot.nodes.filter(available);
          if(matches.length>1||rust&&!uniqueRustDefinition(ref,hits,matches)){
            update();
            info.textContent=rust?methodHelp:"有多份定义，请从候选中选择。";return;
          }
          if(matches.length!==prior.length)throw Error("候选定义已变化，请重新选择。");
          if(!matches.length){submit({type:"new",ref});return;}
          dest=matches[0];link=index.target(dest,from);
        }else if(parts&&path){
          if(resolve(parts.file)!==path)throw Error("关联笔记已变化，请重新选择。");
          dest=snapshot.nodes.find(n=>n.path===path&&n.entry.id===parts.id);
          if(dest?.duplicateId)throw Error(duplicateMessage(path,parts.id,dest.duplicateLines));
        }
        if(expected&&(!dest||!sameIndexedTarget(expected,dest)))throw Error("选择的定义已变化，请重新选择。");
        if(!dest||!link||!available(dest))throw Error("请选择已存在的定义节点。");
        if(!review(dest.entry.ref,definitionTitle(dest.entry),dest.path+"#"+dest.entry.id,true))return;
        submit({type:"existing",target:link,node:dest});
      }catch(e){if(current())new Notice(String(e));}
      finally{confirm.disabled=false;}
    });
    input.onkeydown=e=>{if(e.key==="Enter" && !e.isComposing){e.preventDefault();confirm.click();}};
    input.focus();
  }
  onClose(){this.live=false;this.contentEl.empty();}
}
