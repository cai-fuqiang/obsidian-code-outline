import {CodeOutlineModal} from "./modal-base";
import { App, Notice } from "obsidian";
import type { Entry } from "./formats";
import { SourceStore, type Ref, snippet } from "./source";
import { contains, label } from "./ranges";
import { inVersion, mapLine, mapRange, migratedRef, parseRange, rangeText, versionCandidates, versionDiff, versionTarget, type Range } from "./version";

export type MigrationChoice={entry:Entry;ref:Ref;notes:Map<number,string>;changed:boolean};
type Row={entry:Entry;depth:number};
type NodeInput={row:Row;range:HTMLInputElement;notes:Map<number,HTMLInputElement>};
/** Compare first, explicitly review each unresolved child and annotation, then create a copy. */
export class VersionModal extends CodeOutlineModal {
  private live=false;
  private generation=0;
  constructor(app:App,private store:SourceStore,private nodes:Row[],private save:(choices:MigrationChoice[])=>boolean,private batch?:(input:string)=>void,private initial=""){super(app,"version");}
  onOpen(){
    this.live=true;
    const root=this.contentEl,original=this.nodes[0].entry;
    root.addClass("co-modal","co-version-modal");
    root.createEl("h2",{text:"源码版本对比与迁移"});
    root.createDiv({cls:"co-parent-help",text:original.title+" · "+original.ref.path+" "+label(original.ref)+" · "+original.ref.sha});
    root.createDiv({cls:"co-parent-help",text:"新建独立大纲；原节点、原链接、已有引用不会修改。其它文件或提交的子节点保留原链接，请确认。"});
    const target=root.createEl("input",{type:"text",cls:"co-version-target",attr:{placeholder:"新的完整 commit SHA 或源码永久链接","aria-label":"目标版本"}});
    target.value=this.initial;
    if(this.batch)root.createEl("button",{type:"button",cls:"co-file-open",text:"按文件检查复用与批量迁移"}).onclick=()=>{
      this.close();this.batch?.(target.value);
    };
    const load=root.createEl("button",{type:"button",cls:"mod-cta co-version-load",text:"查找目标源码"});
    root.createEl("button",{type:"button",cls:"co-version-cancel",text:"取消"}).onclick=()=>this.close();
    const status=root.createDiv({cls:"co-parent-help",attr:{"aria-live":"polite"}});
    const result=root.createDiv({cls:"co-version-result"});
    const reset=()=>{this.generation++;result.empty();status.textContent="";load.disabled=false;};
    target.oninput=reset;
    load.onclick=async()=>{
      const token=++this.generation;result.empty();load.disabled=true;status.textContent="正在读取两个版本…";
      try{
        const {ref,explicit}=versionTarget(original.ref,target.value);
        const [oldLines,newLines]=await Promise.all([this.store.get(original.ref),this.store.get(ref,false)]);
        if(!this.live||token!==this.generation)return;
        if(!snippet(oldLines,original.ref).length||!newLines.length)throw Error("原选区无效或目标文件为空。");
        if(explicit&&!snippet(newLines,ref).length)throw Error("目标永久链接超出文件行数。");
        status.textContent="目标："+ref.path+" · "+ref.sha+" · "+newLines.length+" 行";
        const candidates=versionCandidates(original.ref,ref,oldLines,newLines,original.title);
        const picker=result.createEl("select",{cls:"co-version-candidates",attr:{"aria-label":"目标候选区间"}});
        picker.createEl("option",{text:candidates.length?"选择候选或手动输入区间":"未找到可靠候选，请手动输入区间"}).value="";
        for(const candidate of candidates)picker.createEl("option",{text:"L"+rangeText(candidate)+" · "+candidate.reason}).value=rangeText(candidate);
        const range=result.createEl("input",{type:"text",cls:"co-version-range",attr:{placeholder:"目标行号，例如 120-145","aria-label":"目标区间"}});
        range.value=explicit?rangeText(ref):candidates.length===1?rangeText(candidates[0]):"";
        picker.value=range.value;
        const locator=result.createDiv({cls:"co-version-locator"});
        const search=locator.createEl("input",{type:"search",attr:{placeholder:"在目标文件中查找源码文本（辅助定位）","aria-label":"目标源码搜索"}});
        const hits=locator.createDiv({cls:"co-version-hits"});
        search.oninput=()=>{
          hits.empty();const needle=search.value.trim();if(!needle)return;
          let count=0;
          for(let i=0;i<newLines.length;i++){
            if(!newLines[i].includes(needle))continue;
            if(count++>=40)continue;
            const item=hits.createEl("button",{type:"button",text:"L"+(i+1)+" · "+newLines[i].trim().slice(0,160)});
            item.onclick=()=>{range.value=String(i+1);body.empty();};
          }
          if(count>40)hits.createDiv({text:"共 "+count+" 处，显示前 40 处，请缩小搜索。"});
          else if(!count)hits.createDiv({text:"没有匹配"});
        };
        const preview=result.createEl("button",{type:"button",cls:"co-version-preview",text:"生成差异与迁移预览"});
        const body=result.createDiv({cls:"co-version-body"});
        picker.onchange=()=>{range.value=picker.value;body.empty();};
        range.oninput=()=>body.empty();
        preview.onclick=()=>{
          body.empty();
          const r=parseRange(range.value,newLines.length);
          if(!r){body.createDiv({text:"请输入目标文件的有效行号范围。"});return;}
          this.renderPlan(body,ref,r,oldLines,newLines);
        };
        if(range.value)preview.click();
      }catch(e){if(this.live&&token===this.generation)status.textContent=e instanceof Error?e.message:String(e);}
      finally{if(this.live&&token===this.generation)load.disabled=false;}
    };
    if(this.initial)load.click();
  }
  private renderPlan(body:HTMLElement,target:Ref,rootRange:Range,oldLines:string[],newLines:string[]){
    const original=this.nodes[0].entry,targetRoot=migratedRef(target,rootRange);
    const diff=versionDiff(original.ref,targetRoot,oldLines,newLines);
    const plus=diff.rows.filter(row=>row.kind==="add").length,minus=diff.rows.filter(row=>row.kind==="remove").length;
    body.createEl("h3",{text:"源码差异"});
    body.createDiv({cls:"co-parent-help",text:"+"+plus+" / −"+minus+" 行"+(diff.coarse?"（区间较大，显示整段替换，不计算精细差异）":"")});
    const code=body.createDiv({cls:"co-version-diff"});
    const show=(start:number,end:number)=>{
      for(const row of diff.rows.slice(start,end)){
        const el=code.createDiv({cls:"co-version-diff-row co-diff-"+row.kind});
        el.createSpan({text:row.old?String(row.old):""});el.createSpan({text:row.next?String(row.next):""});
        el.createSpan({text:row.kind==="add"?"+":row.kind==="remove"?"−":" "});
        el.createEl("code",{text:row.text||" "});
      }
    };
    show(0,500);
    if(diff.rows.length>500){
      const more=body.createEl("button",{text:"继续显示差异（每次 500 行）"});let shown=500;
      more.onclick=()=>{show(shown,shown+500);shown+=500;if(shown>=diff.rows.length)more.remove();};
    }
    body.createEl("h3",{text:"节点与行批注迁移"});
    body.createDiv({cls:"co-parent-help",text:"空白表示待确认。仅相同文本或唯一上下文自动建议；输入新行号须核对。批注填「-」表示仅保留在原分析，不复制。"});
    const inputs:NodeInput[]=[];
    const list=body.createDiv({cls:"co-version-nodes"});
    const ready=body.createDiv({cls:"co-parent-help"});
    for(const [i,row] of this.nodes.entries()){
      const e=row.entry,box=list.createDiv({cls:"co-version-node"});
      box.createDiv({text:" ".repeat(row.depth*2)+e.title+" · "+label(e.ref)});
      if(!inVersion(original.ref,e.ref)){
        box.createDiv({cls:"co-parent-help",text:"其他文件或提交：原样保留源码链接与批注"});
        continue;
      }
      const field=box.createEl("input",{type:"text",cls:"co-migrate-range",attr:{"aria-label":"目标区间 · "+e.title,placeholder:"目标区间（例如 120-145）"}});
      const matches=i===0?[rootRange]:contains(original.ref,e.ref)?mapRange(e.ref,oldLines,newLines,rootRange):[];
      field.value=matches.length===1?rangeText(matches[0]):"";
      field.disabled=i===0;
      const describe=box.createDiv({cls:"co-parent-help",text:i===0?"用户指定的根区间":matches.length===1?"唯一相同文本区间":matches.length?"多处相同文本，请选择："+matches.map(rangeText).join("、"):"原区间未找到或不在根区间内，请手动确认"});
      const notes=new Map<number,HTMLInputElement>();
      const noteRows=box.createDiv();
      const fill=()=>{
        noteRows.empty();notes.clear();
        const next=parseRange(field.value,newLines.length);
        for(const [line,text] of e.lineNotes){
          const info=noteRows.createDiv({cls:"co-version-annotation"});
          info.createDiv({text:"L"+line+" · "+text});
          info.createEl("code",{cls:"co-version-old-line",text:oldLines[line-1]||"(空行)"});
          const map=next?mapLine(line,oldLines,newLines,e.ref,next):{kind:"missing",candidates:[]};
          const f=info.createEl("input",{type:"text",cls:"co-migrate-line",attr:{"aria-label":e.title+" L"+line+" 新行号",placeholder:"目标行号或 -"}});
          f.value=map.kind==="exact"&&"line" in map?String(map.line):"";
          info.createDiv({cls:"co-parent-help",text:map.kind==="exact"?"唯一相同文本/上下文":map.kind==="ambiguous"?"有歧义："+map.candidates.join("、"):map.kind==="changed"?"相邻锚点匹配，疑似修改，候选行："+map.candidates.join("、"):map.kind==="deleted"?"相邻锚点匹配，原行在目标区间已删除，请确认":"原行未找到（可能修改/删除），请核对"});
          const current=info.createEl("code",{cls:"co-version-new-line"});
          const update=()=>{const r=parseRange(f.value,newLines.length);current.textContent=r&&r.start===r.end?"新 L"+r.start+" · "+(newLines[r.start-1]||"(空行)"):"";};
          f.oninput=()=>{update();check();};update();notes.set(line,f);
        }
      };
      inputs.push({row,range:field,notes});
      field.oninput=()=>{describe.textContent="手动区间，请核对对应代码";fill();check();};
      fill();
    }
    const confirm=body.createEl("button",{type:"button",cls:"mod-cta co-version-confirm",text:"确认新建迁移大纲"});
    const choose=():MigrationChoice[]=>{
      const choices:MigrationChoice[]=[];
      for(const row of this.nodes){
        const e=row.entry,field=inputs.find(input=>input.row===row);
        if(!field){choices.push({entry:e,ref:e.ref,notes:new Map(e.lineNotes),changed:false});continue;}
        const r=parseRange(field.range.value,newLines.length);
        if(!r)throw Error(e.title+"：请确认目标区间。");
        if(contains(original.ref,e.ref)&&(r.start<rootRange.start||r.end>rootRange.end))throw Error(e.title+"：目标区间应包含在新的根区间内。");
        const notes=new Map<number,string>();
        for(const [line,input] of field.notes){
          if(input.value.trim()==="-")continue;
          const n=parseRange(input.value,newLines.length);
          if(!n||n.start!==n.end||n.start<r.start||n.start>r.end)throw Error(e.title+" L"+line+"：请填写选区内目标行号，或明确填 -。");
          if(notes.has(n.start))throw Error(e.title+"：多条批注不能迁移到同一行。");
          notes.set(n.start,e.lineNotes.get(line)!);
        }
        choices.push({entry:e,ref:migratedRef(target,r),notes,changed:true});
      }
      // Preserve source containment for parent/child that were physically nested.
      const parents:MigrationChoice[]=[];
      for(let i=0;i<choices.length;i++){
        const depth=this.nodes[i].depth,parent=parents[depth-1],child=choices[i];
        if(parent&&parent.changed&&child.changed&&contains(parent.entry.ref,child.entry.ref)&&!contains(parent.ref,child.ref))
          throw Error(child.entry.title+"：新范围不在原逻辑父节点的新范围内。");
        parents[depth]=child;parents.length=depth+1;
      }
      return choices;
    };
    function check(){try{
      const choices=choose();const skipped=choices.reduce((n,c)=>n+c.entry.lineNotes.size-c.notes.size,0);
      ready.textContent=choices.length+" 个节点可复制"+(skipped?" · "+skipped+" 条批注仅保留在原分析":"")+"；迁移节点标记待分析。原分析不变。";confirm.disabled=false;
    }catch(e){ready.textContent=e instanceof Error?e.message:String(e);confirm.disabled=true;}}
    confirm.onclick=()=>{try{if(this.save(choose()))this.close();}catch(e){new Notice(e instanceof Error?e.message:String(e));}};
    check();
  }
  onClose(){this.live=false;this.generation++;this.contentEl.empty();}
}
