import {CodeOutlineModal} from "./modal-base";
import {App,Notice} from "obsidian";
import {Excerpt,type Choice} from "./excerpt";
import {label} from "./ranges";
import type {ReferenceCatalog} from "./reference-catalog";
import {canvasData,extendCanvas} from "./reference-canvas";
import {FlowOutput,appendToNote} from "./flow-output";
import {flowText,parseReferences} from "./reference-format";
import {ExcerptBasket} from "./excerpt-basket";
import type {BasketTarget} from "./reference-insert";
import type {VaultIndex} from "./vault-index";
import {IndexModal} from "./index-modal";
import {parseRef} from "./source";

type Options={compose?:boolean;stash?:ExcerptBasket;existing?:boolean;share?:(items:Choice[])=>void;index:VaultIndex;target:BasketTarget;focus?:Choice;finishReader:()=>void}|{path:string};
type Format="existing"|"copy"|"insert"|"canvas"|"summary"|"append";

function outputPath(app:App,source:string,format:"canvas"|"summary"){
  const canvas=format==="canvas";
  const name=source.replace(/\.md$/i,"")+(canvas?" - 源码流程图":" - 流程总结");
  const ext=canvas?".canvas":".md";
  let path=name+ext;
  for(let i=2;app.vault.getAbstractFileByPath?.(path);i++)path=name+" "+i+ext;
  return path;
}
async function saveExcerptFile(app:App,path:string,content:string){
  const canvas=path.endsWith(".canvas");
  // Creation only. A failed open must never cause a second write.
  const file=await app.vault.create(path,content);
  return async()=>{
    try{await app.workspace.getLeaf("tab").openFile(file,{active:true});}
    catch{new Notice("已保存 "+path+(canvas?"，请启用 Obsidian 白板核心插件后打开。":"，请在文件列表中打开。"),9000);}
  };
}

export function callDepths(rows:ReturnType<Excerpt["review"]>){
  let depth=0;
  return rows.map(r=>depth=/^(调用 ·|条件实现 ·|包含)/.test(r.label)?depth+1:0);
}

export class ExcerptModal extends CodeOutlineModal {
  private live=false;
  private busy=false;
  private generation=0;
  constructor(private host:App,private session:Excerpt,private load:()=>Promise<ReferenceCatalog>,private done:()=>void,
    private options:Options){super(host);this.shouldRestoreSelection=false;}
  private output?:FlowOutput;
  private destination?:{path:string;text:string;id:string};
  private merge=false;
  private unsubscribe?:()=>void;
  private picker?:IndexModal;
  private focusStep?:{index:number;action:string};
  onOpen(){
    this.live=true;
    this.contentEl.addClass("co-modal","co-excerpt-modal");
    if(this.session instanceof ExcerptBasket)this.unsubscribe=this.session.subscribe(()=>void this.render());
    else void this.render();
  }
  onClose(){
    this.live=false;
    this.unsubscribe?.();this.picker?.close();
    this.contentEl.empty();this.done();
  }
  private confirm(message:string,action:string,run:()=>void){
    const root=this.contentEl;
    root.querySelector(".co-basket-confirm")?.remove();
    const panel=root.createDiv("co-basket-confirm");
    panel.createDiv({text:message});
    const buttons=panel.createDiv("co-ref-actions");
    const cancel=buttons.createEl("button",{text:"取消"});
    cancel.onclick=()=>panel.remove();
    buttons.createEl("button",{text:action}).onclick=run;
    cancel.focus();
    return panel;
  }
  private repair(i:number,session:ExcerptBasket,index:VaultIndex,valid:()=>boolean){
    const revision=session.revision;
    const refresh=()=>index.refresh();
    this.picker=new IndexModal(this.host,"选择替代节点",refresh,async node=>{
      const catalog=await this.load();
      if(!valid())return;
      const candidate=session.replacement(i,node,catalog);
      const original=session.review(catalog)[i].item;
      const describe=(item:Choice)=>(item.lastTitle||item.node.id)+" · "+item.node.path+" · "+item.node.url;
      const drop=original.via&&!candidate.via;
      const panel=this.confirm("第 "+(i+1)+" 步，从 "+describe(original)+" 改为 "+describe(candidate)+
        (drop?"。原调用上下文不再适用，将改为直接选择。":"。"),"确认替换",()=>{
        if(!valid())return;
        this.busy=true;
        void this.load().then(latest=>{
          if(!this.live||session.revision!==revision||!this.contentEl.contains(panel))return;
          const checked=session.replacement(i,node,latest);
          if(JSON.stringify(checked)!==JSON.stringify(candidate))throw Error("来源已变化，请重新选择。");
          session.replace(i,checked);
        }).catch(e=>new Notice(String(e))).finally(()=>{this.busy=false;});
      });
    });
    this.picker.open();
  }
  private async render(){
    const root=this.contentEl,session=this.session,token=++this.generation;
    const basket=session instanceof ExcerptBasket?session:undefined;
    const options="index" in this.options?this.options:undefined;
    const revision=session.revision;
    const live=()=>this.live&&token===this.generation&&revision===session.revision;
    const valid=()=>live()&&!this.busy;
    const catalog=await this.load().catch(e=>{if(live())new Notice(String(e));});
    if(!live())return;
    if(!catalog){
      root.empty();
      root.createEl("button",{text:"读取失败，重新加载"}).onclick=()=>void this.render();
      return;
    }
    const scroll=root.querySelector(".co-excerpt-list")?.scrollTop??0;
    root.empty();
    const rows=session.review(catalog);
    root.createEl("h2",{text:(options?.compose?"流程预览":basket?"摘录篮":"白板流程图")+" · "+rows.length+" 步"});
    if(basket?.warning){
      const warning=root.createDiv({cls:"co-basket-warning",text:basket.warning});
      if(basket.locked)warning.createEl("button",{text:"重置草稿"}).onclick=()=>
        this.confirm("重置后将丢弃无法读取的草稿。","确认重置",()=>{if(valid())basket.clear();});
      else if(basket.conflict){
        const old=basket.conflict.items;
        if(old)warning.createEl("button",{text:"恢复本机草稿"}).onclick=()=>
          this.confirm("恢复本机的 "+old.length+" 步，将丢弃本次的 "+rows.length+" 步。","确认恢复",()=>{
            if(valid())basket.save("restore");
          });
        warning.createEl("button",{text:"覆盖本机草稿"}).onclick=()=>
          this.confirm("用本次的 "+rows.length+" 步覆盖本机旧草稿，旧数据将丢失。","确认覆盖",()=>{
            if(valid())basket.save("overwrite");
          });
      }else warning.createEl("button",{text:"重试保存"}).onclick=()=>{if(valid())basket.save();};
    }
    root.createDiv({cls:"co-parent-help",text:options?.compose?"先核对场景、来源和顺序。可以先建空白流程笔记，加入第一步时再生成流程块。":!basket?
      "将新建独立白板，可拖动节点和编辑连线。箭头表示已确认的直接调用。":
      !rows.length?"在逻辑浏览或阅读窗口点「选择步骤」，勾选要保留的节点。":
      "按勾选顺序整理，输出后仍保留。"+(rows.some(r=>r.item.via)?"如需在总结里保留调用位置，请一并勾选调用点。":"")});
    const output=this.output??=new FlowOutput(this.host,rows[0]?.node?.entry.ref.repo);
    const preview=root.createDiv("co-flow-output");
    let updatePath=()=>{};
    if(options){
      const input=(name:"title"|"folder"|"intro",caption:string)=>{
        const label=preview.createEl("label",{text:caption});
        const field=name==="intro"?label.createEl("textarea"):label.createEl("input",{type:"text"});
        field.value=output[name];field.oninput=()=>{output[name]=field.value;updatePath();};
        return field;
      };
      input("title","流程名");input("folder","新笔记目录");
      input("intro","场景引言").placeholder="源码推导 / 实测 / 待验证";
      const project=preview.createEl("select",{attr:{"aria-label":"已有笔记"}});
      project.createEl("option",{text:"选择已有笔记或流程…"}).value="";
      for(const file of this.host.vault.getMarkdownFiles())project.createEl("option",{text:file.path}).value=file.path;
      const flow=preview.createEl("select",{attr:{"aria-label":"目标流程"}});
      flow.hidden=true;
      const show=()=>{
        const dest=this.destination;
        flow.empty();flow.hidden=!dest;
        if(!dest)return;
        project.value=dest.path;
        flow.createEl("option",{text:"在末尾新建流程"}).value="";
        for(const b of parseReferences(dest.text))if(b.id){
          const option=flow.createEl("option",{text:b.title+" · L"+(b.lineStart+1)+(b.conflict?" · ID 重复":"")});
          option.value=b.id;option.disabled=!!b.conflict;
        }
        flow.value=dest.id;
      };
      show();
      project.onchange=async()=>{
        const path=project.value;this.destination=undefined;show();
        if(!path)return;
        try{
          const snap=await options.index.refresh(options.target.view,path);
          if(!live()||path!==project.value)return;
          if(snap.requestedText===undefined||snap.failed.includes(path))throw Error("目标读取失败或窗口冲突。");
          const blocks=parseReferences(snap.requestedText).filter(b=>b.id&&!b.conflict);
          this.destination={path,text:snap.requestedText,id:blocks.length===1?blocks[0].id!:""};show();
        }catch(e){new Notice(String(e));}
      };
      flow.onchange=()=>{if(this.destination)this.destination.id=flow.value;};
      const tools=root.createDiv("co-ref-actions");
      const arrange=(name:string,fn:()=>void)=>tools.createEl("button",{text:name}).onclick=()=>{
        if(valid()){fn();if(!basket)void this.render();}
      };
      arrange("按选择顺序平铺",()=>session.arrange(rows.map(()=>0)));
      arrange("按调用路径组织",()=>session.arrange(callDepths(rows)));
      arrange(this.merge?"分开显示":"合并显示调用点与定义",()=>{this.merge=!this.merge;if(basket)void this.render();});
      arrange("搜索添加",()=>new IndexModal(this.host,"搜索添加源码",()=>options.index.refresh(options.target.view),node=>{
        if(valid()){session.append([node]);if(!basket)void this.render();}
      }).open());
    }
    const list=root.createDiv("co-excerpt-list");
    const change=(fn:()=>void)=>{if(valid()){fn();if(!basket)void this.render();}};
    for(const [i,{node,item,depth,label:relation,context,error}] of rows.entries()){
      const row=list.createDiv("co-excerpt-row");
      row.style.setProperty("--step-depth",String(Math.min(4,depth)));
      if(this.merge&&relation.startsWith("调用 ·")&&i>0){
        const prior=list.children[i-1] as HTMLElement;
        prior.createSpan({text:" → "+node?.entry.title+" · "+node?.entry.ref.path});
        row.hidden=true;
      }
      const heading=row.createDiv("co-ref-actions");
      heading.createEl("strong",{text:(i+1)+". "+(node?.entry.title||item.lastTitle||item.node.id)});
      for(const [text,by] of [["上移",-1],["下移",1],["移除",0]] as const){
        const b=heading.createEl("button",{type:"button",text,attr:{"aria-label":text+"第 "+(i+1)+" 步"}});
        b.disabled=i+by<0||i+by>=rows.length;
        b.onclick=()=>change(()=>{
          this.focusStep={index:by?i+by:Math.min(i,rows.length-2),action:text};
          if(by)session.move(i,by);else session.remove(i);
        });
      }
      if(options){
        heading.createEl("button",{text:"再添加一次"}).onclick=()=>change(()=>session.again(i));
        for(const by of [-1,1]){
          const b=heading.createEl("button",{text:by>0?"缩进":"提升"});
          b.disabled=by>0?!i||depth>rows[i-1].depth:!depth;
          b.onclick=()=>change(()=>{
            const levels=rows.map(r=>r.depth);levels[i]+=by;
            for(let j=i+1;j<levels.length&&levels[j]>depth;j++)levels[j]+=by;
            session.arrange(levels);
          });
        }
      }
      if(item.canvasNote)row.createDiv({text:item.canvasNote.replace(/^<!-- co-step .*? -->/,"").trim()});
      if(error&&basket&&options){
        const repair=heading.createEl("button",{text:"重新选择",attr:{"aria-label":"重新选择第 "+(i+1)+" 步"}});
        repair.onclick=()=>{if(valid())this.repair(i,basket,options.index,valid);};
        if(options.focus===item)this.focusStep={index:i,action:"重新选择"};
      }
      if(node?.entry.note)row.createDiv({cls:"co-excerpt-note",text:node.entry.note});
      row.createDiv({cls:"co-ref-relation"+(error?" is-error":""),text:relation});
      if(context)row.createDiv({text:context});
      if(item.via){
        const call=item.via.call;
        row.createDiv({cls:"co-basket-via",text:"经 "+call.path+" · L"+parseRef(call.url)!.start+" 进入"});
      }
      const ref=parseRef(item.node.url)!;
      row.createDiv({cls:"co-parent-help",text:[item.node.path,ref.path,label(ref),ref.sha.slice(0,8)].join(" · ")});
    }
    list.scrollTop=scroll;
    if(options)options.focus=undefined;
    if(this.focusStep){
      const {index,action}=this.focusStep;
      this.focusStep=undefined;
      const selected=list.children[index];
      const button=selected?.querySelector<HTMLButtonElement>('button[aria-label^="'+action+'"]:enabled')
        ??selected?.querySelector<HTMLButtonElement>("button:enabled");
      button?.focus({preventScroll:true});
      button?.scrollIntoView?.({block:"nearest"});
    }
    const source="path" in this.options?this.options.path:rows[0]?.item.node.path;
    const paths={summary:"",canvas:source?outputPath(this.host,source,"canvas"):""};
    const blocked=!rows.length||rows.some(r=>r.error);
    if(source||options){
      const hints=root.createDiv("co-basket-target");
      if(options){
        hints.createDiv({text:options.target.hint});
        const hint=hints.createDiv();
        updatePath=()=>{try{paths.summary=output.path();hint.textContent="新建流程 · "+paths.summary;}
          catch(e){paths.summary="";hint.textContent=String(e);}};
        updatePath();
      }
      if(source)hints.createDiv({text:"生成白板 · "+paths.canvas});
    }
    const actions=root.createDiv("co-ref-actions");
    const buttons:HTMLButtonElement[]=[];
    const boards=this.host.vault.getFiles?.().filter(f=>f.extension==="canvas")||[];
    let picked:string|undefined;
    const isOpen=(path:string)=>this.host.workspace.getLeavesOfType("canvas")
      .some(leaf=>leaf.view.getState?.().file===path||leaf.getViewState?.().state?.file===path);
    const submit=async(format:Format,approved?:{path:string;before:string;after:string})=>{
      if(!valid()||blocked&&!(format==="summary"&&!rows.length))return;
      this.busy=true;preview.inert=true;
      for(const button of buttons)button.disabled=true;
      try{
        const snapshot=await this.load(),current=session.review(snapshot);
        if(!live())return;
        if(current.length!==rows.length||current.some((r,i)=>r.error||r.depth!==rows[i].depth||
          r.label!==rows[i].label||r.context!==rows[i].context||r.node?.entry.title!==rows[i].node?.entry.title||
          r.node?.entry.note!==rows[i].node?.entry.note)){
          new Notice("节点或调用关系已变化，请核对摘录。");await this.render();return;
        }
        const steps=current.map(r=>({node:r.node!,depth:r.depth}));
        const board=()=>canvasData(snapshot,steps.map(r=>r.node),current.map(r=>r.item.canvasNote));
        if(format==="existing"&&options){
          const dest=this.destination;
          if(!dest)throw Error("请选择目标笔记及流程。");
          await appendToNote(this.host,options.index,dest.path,dest.text,dest.id,steps,output,live);
          this.close();new Notice("已加入 · "+dest.path);
        }else if(format==="insert"){
          if(!options?.target.insert)return;
          options.target.insert(options.index,steps,output.intro,options.compose?output.title:undefined);
          this.close();options.target.view?.focus();
        }else if(format==="append"){
          const path=picked;
          const file=path&&this.host.vault.getFileByPath(path);
          if(!path||!file||file.extension!=="canvas"||file.path!==path)throw Error("请选择已有白板。");
          if(isOpen(path))throw Error("请先保存并关闭待更新的白板。");
          const before=await this.host.vault.read(file);
          if(!live()||picked!==path)return;
          const merged=extendCanvas(before,board());
          if(!approved){
            if(!merged.nodes){new Notice("白板已包含全部步骤，文件未改动。");return;}
            const panel=this.confirm("向 "+path+" 追加 "+merged.nodes+" 张卡片、"+merged.edges+
              " 条连线。保留原有文字、位置和连线，不删除旧步骤。","确认追加",()=>{
              if(!valid()||picked!==path||!root.contains(panel))return;
              panel.remove();
              void submit("append",{path,before,after:merged.text});
            });
            return;
          }
          if(path!==approved.path||before!==approved.before||merged.text!==approved.after)
            throw Error("白板或来源已变化，请重新预览。");
          await this.host.vault.process(file,raw=>{
            if(!live()||picked!==path||file.path!==path||raw!==before||isOpen(path))
              throw Error("白板已打开或内容有变化，请重新预览。");
            return merged.text;
          });
          new Notice("已追加 "+merged.nodes+" 张卡片 · "+path);
          if(this.live)this.close();
        }else if(format==="copy"){
          await navigator.clipboard.writeText(flowText(steps,output.intro));
          if(this.live){new Notice("已复制摘录，请粘贴到专题笔记空行。");this.close();}
        }else if(format==="canvas"||format==="summary"){
          if(paths[format]!== (format==="summary"?output.path():outputPath(this.host,source!,format))){
            new Notice("目标文件已存在，请核对新路径。");await this.render();return;
          }
          const content=format==="canvas"?JSON.stringify(board(),null,2):output.content(steps);
          if(format==="summary"){
            await output.folders();
            if(!live()||paths.summary!==output.path())throw Error("目录、名称或草稿已变化，请重试。");
          }
          const open=await saveExcerptFile(this.host,paths[format],content);
          if(format==="summary")output.remember();
          if(this.live){this.close();options?.finishReader();}
          await open();
        }
      }catch(e){
        const error={existing:"未能加入流程",append:"未能追加白板",canvas:"未能创建白板",summary:"未能新建总结笔记",copy:"未能复制",insert:"未能插入"};
        if(this.live)new Notice(error[format]+"，已保留选择。"+String(e));
      }finally{
        this.busy=false;preview.inert=false;
        for(const button of buttons)button.disabled=false;
      }
    };
    const add=(text:string,format:Format,primary=false)=>{
      const b=actions.createEl("button",{text,cls:primary?"mod-cta":""});
      b.disabled=blocked&&!(format==="summary"&&!rows.length&&options?.compose)||format==="insert"&&!options?.target.insert;
      b.onclick=()=>submit(format);
      if(!b.disabled)buttons.push(b);
    };
    if(options)add("插入当前笔记","insert",!!options.target.insert);
    else add("生成白板流程图","canvas",true);
    add("复制摘录","copy",!!options&&!options.target.insert);
    if(options){
      add("加入已有流程","existing",options.existing);
      if(options.stash){
        const stash=actions.createEl("button",{text:"暂存到摘录篮"});
        stash.disabled=blocked;
        stash.onclick=()=>{if(valid()){options.stash!.append(rows.map(r=>r.node!));this.close();}};
      }
      if(options?.share){
        const share=actions.createEl("button",{text:"导出分享页"});
        share.disabled=!rows.length;
        share.onclick=()=>{if(valid())options.share!(rows.map(r=>r.item));};
      }
      add("新建流程笔记","summary",options.compose&&!options.existing);
      add("生成白板流程图","canvas");
      if(rows.some(r=>r.error))actions.createEl("button",{text:"重新校验"}).onclick=()=>{if(valid())void this.render();};
    }
    if(boards.length&&!blocked){
      const more=root.createEl("details",{cls:"co-canvas-extend"});
      more.createEl("summary",{text:"追加到已有白板"});
      const form=more.createDiv("co-ref-actions");
      const pick=form.createEl("select",{attr:{"aria-label":"选择要追加的白板"}});
      pick.createEl("option",{text:"选择已关闭的白板"}).value="";
      for(const file of boards)pick.createEl("option",{text:file.path}).value=file.path;
      const preview=form.createEl("button",{text:"预览追加"});
      preview.disabled=true;
      pick.onchange=()=>{
        picked=pick.value;preview.disabled=!picked;
        root.querySelector(".co-basket-confirm")?.remove();
      };
      preview.onclick=()=>{if(valid())void submit("append");};
    }
    actions.createEl("button",{text:basket?"继续选择":"取消"}).onclick=()=>this.close();
    if(basket&&rows.length)actions.createEl("button",{text:"清空",cls:"co-basket-clear"}).onclick=()=>{
      if(valid())this.confirm("确定清空摘录篮中的 "+rows.length+" 步？已保存的笔记不会改变。","确认清空",()=>change(()=>basket.clear()));
    };
  }
}

export async function previewReferences(app:App,path:string,links:string[],load:()=>Promise<ReferenceCatalog>,notes:(string|undefined)[]=[]){
  try{
    if(!links.length)throw Error("请选中源码节点引用，或在函数阅读窗口点「选择步骤」。");
    const catalog=await load();
    const nodes=links.map(link=>{
      const node=catalog.lookup(link,path);
      if(!node)throw Error("请先修复失效或有歧义的引用 · "+link);
      return node;
    });
    new ExcerptModal(app,new Excerpt(nodes,notes),load,()=>{},{path}).open();
  }catch(e){new Notice(e instanceof Error?e.message:String(e));}
}
