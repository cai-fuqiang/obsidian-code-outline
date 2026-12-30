import {App,MarkdownView,Notice} from "obsidian";
import type {EditorView} from "@codemirror/view";
import {isolateHistory} from "@codemirror/commands";
import {filePath} from "./definitions";
import {CodeOutlineModal} from "./modal-base";
import {citationLabel,citationParts,citationPath,citationSignature,citationSteps,selectFlow} from "./flow-citation";
import {inProse,verifyOutlines} from "./reference-boundary";
import {ReferenceCatalog} from "./reference-catalog";
import {citationText,parseReferences,type ReferenceBlock,type FlowCitation} from "./reference-format";
import {wikiLinks} from "./transfer";
import type {IndexedFlow,IndexSnapshot,VaultIndex} from "./vault-index";

type Choice={flow:IndexedFlow;ref:FlowCitation;signature:string};
const message=(e:unknown)=>e instanceof Error?e.message:String(e);

class CitationModal extends CodeOutlineModal {
  private live=false;
  constructor(app:App,private load:()=>Promise<IndexSnapshot>,private save:(choice:Choice,live:()=>boolean)=>Promise<void>,
    private original?:{path?:string;ref:FlowCitation}){
    super(app);this.shouldRestoreSelection=false;
  }
  async onOpen(){
    this.live=true;
    const root=this.contentEl;
    root.addClass("co-modal","co-cite-modal");
    root.createEl("h2",{text:this.original?"更改流程引用":"插入流程引用"});
    const status=root.createDiv({cls:"co-parent-help",text:"正在读取流程…",attr:{role:"status"}});
    try{
      const snapshot=await this.load();
      if(!this.live)return;
      const catalog=new ReferenceCatalog(this.app,snapshot.nodes,snapshot.failed,snapshot.conflicts);
      const flows=(snapshot.flows??[]).filter(f=>!f.conflict).sort((a,b)=>a.path.localeCompare(b.path)||a.line-b.line);
      if(!flows.length){
        status.textContent=catalog.warning|| (snapshot.flows?.length?"流程 ID 冲突，请先修复。":"暂无可引用的流程。请先用「新建流程笔记」保存步骤。");
        return;
      }
      status.textContent=[catalog.warning,flows.length!==snapshot.flows?.length?"已跳过 ID 冲突的流程。":""].filter(Boolean).join(" · ");
      const search=root.createEl("input",{type:"search",attr:{placeholder:"搜索流程、笔记或步骤", "aria-label":"搜索流程"}});
      const field=(host:HTMLElement,name:string)=>{
        const label=host.createEl("label",{text:name});
        return label.createEl("select",{attr:{"aria-label":name}});
      };
      const list=field(root,"来源流程");
      const range=root.createDiv("co-flow-output"),mode=field(range,"引用范围"),first=field(range,"起始步骤"),last=field(range,"结束步骤");
      for(const [value,text] of [["all","整条调用链"],["one","某一步"],["range","连续片段"]])
        mode.createEl("option",{text,value});
      const preview=root.createDiv({cls:"co-cite-preview",attr:{"aria-live":"polite"}});
      const actions=root.createDiv("co-form-actions");
      actions.createEl("button",{text:"取消"}).onclick=()=>this.close();
      const confirm=actions.createEl("button",{text:this.original?"保存引用":"插入引用",cls:"mod-cta"});
      let choice:Choice|undefined,busy=false;
      const current=()=>list.value?flows[Number(list.value)]:undefined;
      const update=()=>{
        first.parentElement!.hidden=mode.value==="all";
        last.parentElement!.hidden=mode.value!=="range";
        choice=undefined;
        const flow=current();
        if(!flow)preview.textContent=list.options.length?"请选择来源流程":"没有匹配的流程";
        else try{
          const ref:FlowCitation={flow:flow.id};
          if(mode.value!=="all"){
            if(!first.value)throw Error("请选择步骤");
            ref.first=first.value;
            if(mode.value==="range"){
              if(!last.value)throw Error("请选择结束步骤");
              ref.last=last.value;
            }
          }
          const parts=citationParts(catalog,citationSteps(flow,ref));
          preview.textContent=citationLabel(parts);
          if(ref.last&&ref.first===ref.last)throw Error("引用单步请选择「某一步」，或选择更靠后的结束步骤。");
          if(parts.some(p=>!p.node))preview.createDiv({cls:"is-error",text:"部分源码引用失效，请在原流程核对。"});
          choice={flow,ref,signature:citationSignature(parts)};
        }catch(e){preview.textContent=message(e);}
        confirm.disabled=busy||!choice;
      };
      const populate=()=>{
        const flow=current();
        first.empty();last.empty();
        if(flow){
          for(const l of flow.steps){
            const node=catalog.lookup(l.link,l.source),step=l.step!;
            const location=node?" · L"+node.entry.ref.start:" · 失效";
            const text=step.ordinal+". "+(node?.entry.title||l.alias.slice(1)||l.link)+location+
              (step.note?" · "+step.note.split("\n")[0].slice(0,32):"");
            for(const field of [first,last])field.createEl("option",{text,value:step.id});
          }
          last.selectedIndex=flow.steps.length-1;
        }
        update();
      };
      const corpus=flows.map(f=>[f.title,f.path,f.intro,...f.steps.map(l=>
        [l.alias,l.node?.entry.title,l.step?.note].join(" "))].join(" ").toLowerCase());
      const filter=()=>{
        const terms=search.value.trim().toLowerCase().split(/\s+/);
        list.empty();
        flows.forEach((f,i)=>{
          if(terms.every(t=>corpus[i].includes(t)))list.createEl("option",{
            value:String(i),text:f.title+" · "+f.steps.length+" 步 · "+f.path+" L"+f.line
          });
        });
        populate();
      };
      search.oninput=filter;list.onchange=populate;
      mode.onchange=first.onchange=last.onchange=update;
      filter();
      if(this.original){
        const {path,ref}=this.original;
        list.value=String(flows.findIndex(f=>f.path===path&&f.id===ref.flow));
        mode.value=ref.last?"range":ref.first?"one":"all";
        populate();
        if(ref.first)first.value=ref.first;
        if(ref.last)last.value=ref.last;
        update();
      }
      confirm.onclick=async()=>{
        if(!choice||busy)return;
        busy=true;confirm.disabled=true;
        try{await this.save(choice,()=>this.live);if(this.live)this.close();}
        catch(e){if(this.live){status.textContent=message(e);new Notice(message(e));}}
        finally{busy=false;confirm.disabled=!choice;}
      };
      search.focus();
    }catch(e){if(this.live)status.textContent=message(e);}
  }
  onClose(){this.live=false;this.contentEl.empty();}
}

export function insertFlowCitation(app:App,index:VaultIndex,view:EditorView,replace?:ReferenceBlock){
  const {doc,selection}=view.state,path=filePath(view),text=doc.toString();
  const from=replace?.from??selection.main.head,to=replace?.to??from;
  const refs=parseReferences(text);
  if(!path||view.state.readOnly||(!replace&&(selection.ranges.length!==1||!selection.main.empty||
    !inProse(text,from)||wikiLinks(text).some(l=>l.from<from&&from<l.to)))){
    new Notice("请将单个光标放在笔记正文中。");return;
  }
  const original=replace?.cite?{path:citationPath(app,replace.links[0].link,path),ref:replace.cite}:undefined;
  new CitationModal(app,()=>index.refresh(view),async({flow,ref,signature},live)=>{
    const snap=await index.refreshForLink(view,flow.path);
    if(!live())return;
    const active=app.workspace.getActiveViewOfType(MarkdownView);
    if(active?.getMode()!=="source"||(active.editor as {cm?:EditorView}).cm!==view||
      !view.dom.isConnected||view.state.readOnly||filePath(view)!==path||
      !view.state.doc.eq(doc)||!view.state.selection.eq(selection))throw Error("笔记或光标已变化，请重新选择。");
    const current=selectFlow(snap,flow.path,ref.flow);
    const parts=citationParts(new ReferenceCatalog(app,snap.nodes),citationSteps(current,ref));
    if(citationSignature(parts)!==signature)throw Error("流程步骤已变化，请重新打开并核对。");
    const file=[flow.path.replace(/\.md$/i,""),flow.path].find(s=>citationPath(app,s,path)===flow.path);
    if(!file)throw Error("无法确认原流程笔记路径。");
    const alias=parts.length===1?parts[0].title:current.title+(ref.first?" · "+parts[0].title+" … "+parts.at(-1)!.title:"");
    const insert=citationText(file,alias,ref);
    const next=text.slice(0,from)+insert+text.slice(to);
    verifyOutlines(text,next,from);
    const parsed=parseReferences(next);
    const added=parsed.find(r=>r.from===from&&r.to===from+insert.length&&r.cite);
    const prior=refs.filter(r=>!replace||r.from!==from);
    if(!added||parsed.length!==prior.length+1||parsed.filter(r=>r!==added).some((r,i)=>
      next.slice(r.from,r.to)!==text.slice(prior[i].from,prior[i].to)))
      throw Error("此处无法显示流程引用，请选择普通正文位置。");
    view.dispatch({changes:{from,to,insert},selection:{anchor:from+insert.length},
      annotations:isolateHistory.of("full"),scrollIntoView:true});
  },original).open();
}
