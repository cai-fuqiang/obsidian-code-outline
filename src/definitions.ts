import {checkBlockId,duplicateMessage} from "./formats";
import { App, editorInfoField, MarkdownView, Modal, Notice, TFile } from "obsidian";
import type { EditorView } from "@codemirror/view";
import { targetParts } from "./kinds";
import { Entry, parseEntries } from "./outline";
import { fileRange, label } from "./ranges";
import { localFunctions, supportsStructure } from "./structure";
import { parseRef, Ref, SourceStore } from "./source";
import { IndexModal } from "./index-modal";
import { definitionNode, VaultIndex } from "./vault-index";

export function filePath(view:EditorView) {
  return view.state.field(editorInfoField,false)?.file?.path || "";
}
const canDefine=definitionNode;
export type Destination={view:EditorView; entry:Entry};

// Resolve by stable block ID, never by matching titles or by line number.
export async function editorForFile(app:App,file:TFile,source?:EditorView):Promise<EditorView> {
  if(source && filePath(source)===file.path && source.dom.isConnected)return source;
  const find=(editor:unknown)=>(editor as {cm?:EditorView})?.cm;
  const existing=app.workspace.getLeavesOfType("markdown").map(l=>l.view as MarkdownView)
    .find(v=>v.file?.path===file.path && v.getMode()==="source" && find(v.editor)?.dom.isConnected);
  let cm=find(existing?.editor);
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
export class DefinitionModal extends Modal {
  private live=false;
  constructor(private host:App,private store:SourceStore,private call:Entry,private entries:Entry[],
    private apply:(action:LinkAction)=>boolean,private index?:VaultIndex,private view?:EditorView) {super(host);}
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
      select.createEl("option",{text:entry.title+" · "+entry.ref.path+" "+label(entry.ref)+" · "+entry.id}).value=entry.id;
    }
    const input=root.createEl("label",{text:"GitHub 永久链接或 Obsidian 块引用"}).createEl("input",{type:"text",cls:"co-definition-input"});
    input.placeholder="https://github.com/…#L123 或 [[VFS#^co-001]]";
    const info=root.createDiv({cls:"co-parent-help"});
    const update=()=>{
      const ref=parseRef(input.value.trim());
      info.textContent=ref ? "将预览 "+ref.path+" "+label(ref)+"，确认后新增函数定义节点。" : "复用已有节点时，所有调用点共用同一份分析。";
    };
    input.oninput=()=>{select.value="";update();};
    select.onchange=()=>{input.value=select.value?"[[#^"+select.value+"]]":"";update();};
    update();
    if(this.index && this.view) {
      const index=this.index,view=this.view;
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
          select.value="";input.value="[["+target+"]]";update();
          info.textContent="已选择 "+node.path+" · "+node.entry.title+"，点击继续保存关联。";
        },draft?.url||call.title,true).open();
      };
    }
    const actions=root.createDiv({cls:"co-form-actions"});
    const button=(text:string,cls:string,run:()=>void)=>{
      const b=actions.createEl("button",{type:"button",cls,text});
      b.onclick=run;return b;
    };
    const submit=(action:LinkAction)=>{if(this.apply(action))this.close();};
    if(call.target)button("解除关联","co-unlink",()=>submit({type:"clear"}));
    if(supportsStructure(call.ref.path)) {
      const lookup=button("查找同文件定义","co-local-definition",async()=>{
        lookup.disabled=true;
        const previous=input.value;
        try {
          const name=/^\s*([a-zA-Z_]\w*)\s*(?:\(.*\))?\s*$/.exec(call.title)?.[1];
          const lines=await this.store.get(call.ref);
          if(!this.live || input.value!==previous)return;
          const found=name?localFunctions(lines,name,call.ref.path):[];
          if(found.length!==1) {
            info.textContent="未找到唯一、明确的同文件定义。请粘贴永久链接或选择已有节点。";return;
          }
          select.value="";
          input.value=fileRange(call.ref,found[0].start,found[0].end).url;update();
        } catch {info.textContent="无法获取源文件，请手动粘贴链接。";}
        finally {lookup.disabled=false;}
      });
    }
    button("稍后分析","co-later",()=>this.close());
    const confirm=button("继续","mod-cta",async()=>{
      if(confirm.disabled)return;
      const raw=input.value.trim();
      const ref=parseRef(raw);
      if(ref) {submit({type:"new",ref});return;}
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
        if(!dest||!canDefine(dest.entry))throw Error("请选择已存在的定义节点。");
        submit({type:"existing",target});
      }catch(e){if(this.live)new Notice(String(e));}
      finally{confirm.disabled=false;}
    });
    input.onkeydown=e=>{if(e.key==="Enter" && !e.isComposing){e.preventDefault();confirm.click();}};
    input.focus();
  }
  onClose(){this.live=false;this.contentEl.empty();}
}
