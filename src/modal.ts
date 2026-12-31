import {scoped} from "./rust-hierarchy";
import {rustPanel} from "./rust-picker";
import type {IndexedNode,VaultIndex} from "./vault-index";
import {ask} from "./reading-ui-parts";
import {DraftWorkbench,type DraftCache} from "./draft-workbench";
import type {DraftSeed,DraftResult} from "./node-draft";
import {definitionName} from "./symbols";
import type {EditorView} from "@codemirror/view";
import type {WorkspaceLeaf} from "obsidian";
import {filePath} from "./definitions";
import {definitionReview} from "./definition-picker";
import {detailEditor} from "./detail-editor";
import {openEditorWindow} from "./editor-window";
import {outlineSourcePicker,type SplitContext} from "./split-outline";
import {CodeOutlineModal} from "./modal-base";
import {classEditor} from "./class-editor";
import {classPersistence} from "./class-draft";
import {gitBinding} from "./git-binding";
import {legacyRustName} from "./rust-titles";
import {rustSuggestion,type ClassDraft} from "./rust-class";
import {structureEditor} from "./structure-editor";
import {archivePanel} from "./archive-panel";
import {declaration,type Declaration} from "./declarations";
import type {Entry} from "./formats";
import {parseRange} from "./declaration-picker";
import type {ArchiveContext} from "./archive-service";
import { analysisStatuses, fillStatusSelect, styleStatus, type AnalysisStatus } from "./analysis-state";
import type { Placement } from "./tree";
import { Kind, kindSelector, kindStyle, Semantics } from "./kinds";
import { contains, label, rangeKey } from "./ranges";
import { canAttach, encodeAnnotation, LineNotes, sameNotes } from "./annotations";
import type {Style} from "./style";
import {nodeTextFields,styleControls} from "./node-controls";
import { Notice, App, setIcon } from "obsidian";
import { parseRef, Ref, SourceStore } from "./source";
import { renderPreview } from "./preview";

export type FieldDraft = {id:string; field:string; fieldType:string; note:string; ref:Ref};
export type FormValue = Semantics & { rustDetail?:string;rustProof?:import("./rust-hierarchy").RustProof[];newTraits?:string[]; rustInfo?:import("./rust-class").RustInfo; method?:ClassDraft["method"]; classMembers?:ClassDraft[]; existingFields?:string[]; fields?:FieldDraft[]; fieldType?:string; fieldGroup?:string; declaration?:Declaration; selection?:Ref; status?:AnalysisStatus; placement?:Placement; outlineTitle?:string; style?: Style; ref: Ref; title: string; note: string; detail: string; lineNotes: LineNotes; parentId: string };
export type ParentOption = { parentId:string; id: string; title: string; depth: number; path: string; ref: Ref };

export class OutlineModal extends CodeOutlineModal {
  private disposePreview?: () => void;
  private timer?: number;
  private routing?:ReturnType<typeof archivePanel>;
  private alive = false;
  private manualTitle = false;
  private previewKey = "";
  private origin?:EditorView;
  private path="";
  private detached?:WorkspaceLeaf;
  private details?:ReturnType<typeof detailEditor>;
  private convert?: (done:()=>void)=>void;
  private drafts:DraftCache={};
  private rustContext?:{index:VaultIndex;prior:IndexedNode};
  private reviewClass?:(value:FormValue)=>{seed:DraftSeed;write:(result:DraftResult)=>Promise<void>};
  openFor(view?:EditorView,convert?:(done:()=>void)=>void,reviewClass?:OutlineModal["reviewClass"],rustContext?:OutlineModal["rustContext"]){
    this.rustContext=rustContext;
    this.reviewClass=reviewClass;
    this.convert=convert;
    this.origin=view;
    this.path=view?filePath(view):"";
    this.open();
  }

  private sameNote(){
    if(!this.origin || filePath(this.origin)===this.path)return true;
    new Notice("原笔记已切换，请回到原笔记后再保存。");
    return false;
  }

  private finish(){
    if(this.detached)this.detached.detach();
    else this.close();
  }
  constructor(app: App, private store: SourceStore, private initial: Partial<FormValue> & {originHint?:string},
    private editing: boolean, private parents: ParentOption[],
    private saveValue: (value: FormValue, again: boolean) => boolean,
    private remove?: () => void, private newBlock = false, private descendants: Entry[] = [], private defining?:{ref:Ref;title:string},
    private findDuplicates?:(ref:Ref)=>Promise<{path:string;title:string}[]>,private archive?:ArchiveContext, private split?:SplitContext) {
    super(app);
  }

  onOpen(): void {
    this.alive = true;
    this.modalEl.addClass("co-dialog-editor");
    const root=this.contentEl.createDiv("co-modal co-node-editor");
    const header=root.createDiv("co-editor-header");
    const caption=this.defining ? "归档并关联函数定义" : this.archive?.only ? "按源码归档" : this.editing ? "编辑源码注释" : this.newBlock ? "新建源码大纲" : "添加源码";
    header.createEl("h2",{text:caption});
    const popout=header.createEl("button",{type:"button",cls:"co-editor-popout",attr:{title:"在独立窗口继续编辑，返回原页查看代码"}});
    setIcon(popout,"external-link");
    popout.createSpan({text:"独立窗口"});
    const focus=header.createEl("button",{type:"button",cls:"co-editor-focus",text:"专注写作",attr:{"aria-pressed":"false"}});
    const form=root.createEl("form",{cls:"co-node-form"});
    const body=form.createDiv("co-editor-body");
    const source=body.createDiv("co-editor-source");
    const fields=body.createDiv("co-editor-fields");
    const field = (label: string,host=fields) => {
      const row = host.createDiv({ cls: "co-form-field" });
      return row.createEl("label", { text: label });
    };
    const url = field("源码永久链接 · 从一行开始",source).createEl("input", { type: "text" });
    url.placeholder = "https://github.com/…/blob/提交 SHA/文件#L1666";
    url.value = this.initial.ref?.url || "";
    const hint=this.initial.originHint?source.createDiv({cls:"co-parent-help",text:this.initial.originHint}):undefined;
    const repo=()=>parseRef(url.value.trim())?.repo;
    const binding=this.store.local&&gitBinding(source,this.store.local,repo,()=>{
      if(!this.alive||form.inert)return false;
      if(!preview.querySelector<HTMLInputElement>(".co-line-input")?.value.trim())return true;
      new Notice("请先保存或取消行批注，再更改本地目录。");
      return false;
    },()=>{
      this.previewKey="";
      updatePreview();
    });
    const preview = source.createDiv({ cls: "co-form-preview" });
    const {title,note,details}=nodeTextFields(fields,this.app,this.initial,()=>this.routing?.destination()||this.path,this.newBlock);
    this.manualTitle=!!title.value;
    this.details=details;
    const detail=details.input;
    const writing=(active:boolean)=>{
      root.classList.toggle("co-writing",active);
      focus.textContent=active?"返回表单":"专注写作";
      focus.setAttribute("aria-pressed",String(active));
      if(active)details.focus();
    };
    focus.onclick=()=>writing(!root.classList.contains("co-writing"));
    popout.onclick=async()=>{
      if(popout.disabled||form.inert)return;
      popout.disabled=true;
      const code=preview.querySelector<HTMLElement>(".co-preview-code");
      const top=code?.scrollTop,left=code?.scrollLeft;
      const leaf=await openEditorWindow(this.app,root,title.value||caption,()=>this.dispose());
      if(!leaf){popout.disabled=false;return;}
      // Move the live form, including unfinished line annotations, before releasing the modal.
      this.detached=leaf;
      popout.remove();
      this.close();
      details.refresh();
      if(code){code.scrollTop=top||0;code.scrollLeft=left||0;}
      if(url.value||root.classList.contains("co-writing"))details.focus();else url.focus();
    };
    const outlineTitle=this.newBlock ? field("大纲标题").createEl("input",{type:"text",cls:"co-outline-input"}) : undefined;
    if (outlineTitle) outlineTitle.placeholder="留空使用首个节点的标题";
    let kind=this.initial.kind;
    const style = {...(this.initial.style || kindStyle(kind))};
    const typeRow=fields.createDiv({cls:"co-type-row"});
    typeRow.createSpan({text:"节点类型"});
    const type=kindSelector(typeRow,kind,"co-type");
    type.disabled=!!this.defining||!!this.initial.declaration;
    const bound=this.editing?this.initial.declaration:undefined;
    let bounds:HTMLInputElement|undefined;
    if(bound){
      url.readOnly=true;
      typeRow.textContent=bound.field?"字段 · "+bound.name+"."+bound.field:"数据结构 · "+bound.name;
      if(this.convert)typeRow.createEl("button",{type:"button",text:"转换为 Rust class…",cls:"co-convert-class"}).onclick=()=>submit(false,true);
      const row=source.createDiv("co-declaration-bounds");
      preview.before(row);
      row.createSpan({text:"声明行号"});
      bounds=row.createEl("input",{type:"text",cls:"co-declaration-range",attr:{"aria-label":"声明行号"}});
      bounds.value=label(bound.ref);
      row.createEl("button",{type:"button",text:"预览范围"}).onclick=()=>applyBounds();
      bounds.onkeydown=e=>{if(e.key==="Enter"&&!e.isComposing){e.preventDefault();applyBounds();}};
      row.createSpan({cls:"co-parent-help",text:"输入起止行或拖选行号，保存后生效。"});
    }
    const structure=structureEditor(fields,this.initial);
    let segmented=this.initial.ref?.ranges?this.initial.ref:undefined;
    const selection=()=>segmented&&segmented.url===url.value.trim()?segmented:parseRef(url.value.trim());
    const currentKey=()=>{const ref=selection();return ref?rangeKey(ref):"";};
    const rustHost=fields.createDiv("co-rust-picker");
    const hierarchy=rustPanel(this.app,rustHost,this.rustContext?.index??this.archive?.service.index,this.rustContext?.prior);
    const rust=classEditor(fields,this.store,this.editing&&(kind==="class"||scoped(kind))&&this.initial.ref?{title:title.value,ref:this.initial.ref}:undefined,this.descendants,()=>refreshTitle(),(from,next)=>{
      if(currentKey()!==from||this.previewKey!==from)return false;
      if(!sourceLines||next.end>sourceLines.length){
        new Notice(sourceLines?"行号超出文件范围。":"请等待源码加载。");return false;
      }
      if(!compatible(next)){
        new Notice("新范围不包含行批注 "+[...notes.keys()].filter(n=>!canAttach(next,n,noteSource)).map(n=>"L"+n).join("、")+"，请先处理。");return false;
      }
      const lost=this.descendants.filter(e=>this.initial.ref&&contains(this.initial.ref,e.ref)&&!contains(next,e.ref));
      if(lost.length){
        new Notice("新范围不包含已有成员 "+lost.map(e=>e.title+" "+label(e.ref)).join("、")+"，请先调整成员。");return false;
      }
      if(preview.querySelector<HTMLInputElement>(".co-line-input")?.value.trim()){
        new Notice("请先保存或取消行批注。");return false;
      }
      segmented=next.ranges?next:undefined;
      url.value=next.url;
      updatePreview();
      return true;
    });
    let sourceLines:string[]|undefined;
    const updateClass=()=>{
      const ref=selection();
      for(const option of type.options){
        option.disabled=scoped(option.value)?!!ref&&(!!ref.ranges||!/\.rs$/i.test(ref.path)):option.value==="class"?!!ref&&!/\.rs$/i.test(ref.path):
          !!ref?.ranges&&option.value!==""&&option.value!=="block";
      }
      url.readOnly=!!bound||!!ref?.ranges;
      type.disabled=!!this.defining||!!this.initial.declaration||!!ref?.ranges&&this.initial.kind==="class";
      const lines=ref&&rangeKey(ref)===this.previewKey?sourceLines:undefined;
      rust.update(kind==="class"||scoped(kind),ref,lines,scoped(kind)?kind:undefined);
      hierarchy.update(kind,ref,lines);
    };
    let archiveDeclaration:Declaration|undefined;
    const updateStructure=()=>structure.update(archiveDeclaration?!archiveDeclaration.field:kind==="struct"||!!this.initial.declaration,archiveDeclaration);
    const linked=typeRow.createSpan({cls:"co-link-status"});
    const duplicates=this.findDuplicates && !this.editing?fields.createDiv({cls:"co-parent-help co-duplicate-hint"}):undefined;
    let duplicateToken=0;
    const checkDuplicates=()=>{
      if(!duplicates||!this.findDuplicates)return;
      const token=++duplicateToken,ref=parseRef(url.value.trim());
      duplicates.textContent="";duplicates.hidden=true;
      if(kind!=="function"||!ref)return;
      void this.findDuplicates(ref).then(items=>{
        if(!this.alive||token!==duplicateToken||kind!=="function"||ref.url!==parseRef(url.value.trim())?.url)return;
        if(!items.length)return;
        duplicates.hidden=false;
        duplicates.textContent=`已有 ${items.length} 份相同源码区间的分析：${items.slice(0,3).map(n=>n.path+" · "+n.title).join("、")}。请核对目标，复用已有分析。`;
      },()=>{});
    };
    const updateKind=(next?:Kind)=>{
      const old=kindStyle(kind),fresh=kindStyle(next);
      if(style.color===old.color)style.color=fresh.color;
      if(style.icon===old.icon)style.icon=fresh.icon;
      kind=next;type.value=kind||"";
      updateClass();
      updateStructure();
      for(const button of controls.querySelectorAll<HTMLElement>("button[data-choice]"))
        button.setAttribute("aria-pressed",String(button.dataset.choice===style[button.dataset.group as keyof Style]));
      linked.textContent=this.initial.target ? (kind==="call"?"已关联 "+this.initial.target:"保存后将解除关联，定义节点保留") :
        kind==="call"?"保存调用点后可关联定义":"";
      checkDuplicates();
    };
    type.onchange=()=>{
      updateKind(type.value as Kind || undefined);
      refreshTitle();
    };
    const controls=styleControls(fields,style);
    updateKind(kind);
    let search: HTMLInputElement | undefined;
    if (this.parents.length > 12) {
      search = field("搜索父节点").createEl("input", { type: "search" });
      search.placeholder = "按标题或路径搜索";
      search.addEventListener("keydown", event => {
        if (event.key === "Enter" && !event.isComposing) event.preventDefault();
      });
    }
    const parentSelect = field("父节点").createEl("select", {cls:"co-parent-select"});
    let selectedId = this.parents.some(p => p.id === this.initial.parentId) ? this.initial.parentId! : "";
    const path = fields.createDiv({ cls: "co-parent-path" });
    const updatePath = () => {
      const parent = this.parents.find(p => p.id === parentSelect.value);
      path.textContent = parent ? parent.path + " · " + parent.ref.path + " · " + parent.id : "顶层（无父节点）";
    };
    const fillParents = () => {
      const query = search?.value.trim().toLowerCase() || "";
      parentSelect.replaceChildren();
      const rootOption = parentSelect.createEl("option", { text: "顶层（无父节点）" });
      rootOption.value = "";
      for (const parent of this.parents) {
        if (query && parent.id !== selectedId &&
            ![parent.title, parent.path, parent.ref.path, parent.id].some(s => s.toLowerCase().includes(query))) continue;
        const range = parent.ref.start === parent.ref.end ? "L" + parent.ref.start :
          "L" + parent.ref.start + "–L" + parent.ref.end;
        const indent = "　".repeat(Math.min(Math.max(parent.depth, 0), 20));
        const option = parentSelect.createEl("option", { text: indent + parent.title + " · " + range });
        option.value = parent.id;
      }
      parentSelect.value = selectedId;
      updatePath();
    };
    parentSelect.addEventListener("change", () => {
      selectedId = parentSelect.value;
      updatePath();
    });
    search?.addEventListener("input", fillParents);
    fillParents();
    let placement:()=>Placement|undefined=()=>undefined;
    if (!this.newBlock && this.parents.length) {
      const position=field("插入位置").createEl("select",{cls:"co-insert-at"});
      const reference=field("参考节点").createEl("select",{cls:"co-insert-ref"});
      const choices=[
        ["",this.editing?"保持位置，换父节点时遵循排序策略":"遵循父节点的排序策略"],
        ["auto","按源码行号"],["first","最前面"],["last","最后面"],
        ["before","指定节点之前"],["after","指定节点之后"],
      ];
      for(const [value,text] of choices) position.createEl("option",{text}).value=value;
      const updatePlacement=()=>{
        const siblings=this.parents.filter(n=>n.parentId===parentSelect.value);
        for(const opt of Array.from(position.options)) {
          opt.disabled=opt.value==="auto" ? !parentSelect.value
            : (opt.value==="before" || opt.value==="after") && !siblings.length;
        }
        if (position.selectedOptions[0]?.disabled) position.value="";
        const relative=["before","after"].includes(position.value);
        reference.closest<HTMLElement>(".co-form-field")!.hidden=!relative;
        const old=reference.value;
        reference.replaceChildren();
        if(relative) {
          for(const n of siblings)
            reference.createEl("option",{text:n.title+" · "+n.ref.path+" "+label(n.ref)}).value=n.id;
          if(siblings.some(n=>n.id===old)) reference.value=old;
        }
      };
      position.value=this.initial.placement?.at || "";
      position.onchange=updatePlacement;
      parentSelect.addEventListener("change",updatePlacement);
      updatePlacement();
      placement=()=>position.value?{at:position.value as Placement["at"],ref:reference.value}:undefined;
    }
    fields.append(typeRow,structure.panel,rustHost,rust.panel,controls);
    const analysis=field("分析状态").createEl("select",{cls:"co-status-select"});
    fillStatusSelect(analysis,this.initial.status);
    if (this.editing) fields.createDiv({ cls: "co-parent-help", text: "更改父节点时，当前节点及其子树会一起移动。" });
    const feedback = fields.createDiv({cls:"co-parent-help"});
    const diff=fields.createDiv({cls:"co-parent-help"});
    const confirmRange=fields.createEl("label",{cls:"co-range-confirm"});
    const confirmBox=confirmRange.createEl("input",{type:"checkbox"});
    confirmRange.createSpan({text:"确认调整范围。下列子节点将保留原链接和层级。"});
    const affected=fields.createDiv({cls:"co-parent-help"});
    const recursion=this.defining&&definitionReview(fields,this.defining);
    const review = (next:Ref|null) => {
      recursion?.(next??undefined);
      const previous=this.initial.ref;
      const outside=previous && next ? this.descendants.filter(e=>contains(previous,e.ref) && !contains(next,e.ref)) : [];
      const excluded=outside.filter(e=>!bound||!declaration(e)?.field);
      const inherited=outside.filter(e=>bound&&declaration(e)?.field&&e.ref.url===previous?.url);
      diff.textContent=previous && next && rangeKey(previous)!==rangeKey(next) ? "范围变化  "+label(previous)+" → "+label(next) : "";
      const key=next?rangeKey(next):"";
      if (confirmRange.dataset.url!==key) confirmBox.checked=false;
      confirmRange.dataset.url=key;
      confirmRange.hidden=!excluded.length;
      affected.textContent=excluded.map(e=>e.title+" "+label(e.ref)).join("、")+
        (inherited.length?"  沿用结构体范围的字段将同步调整："+inherited.map(e=>e.title).join("、"):"")+
        (bound&&next&&previous?.url!==next.url?" 调整后请核对绑定旧范围的源码关系。":"");
    };
    review(this.initial.ref || null);
    const notes = new Map(this.initial.lineNotes);
    let noteSource = this.initial.ref?.url || "";
    const compatible = (ref: Ref) => [...notes.keys()].every(line=>canAttach(ref,line,noteSource));
    let declarationTitle:string|undefined,sourceTitle="",selectedLines:string[]=[];
    const refreshTitle=()=>{
      if(this.manualTitle&&(this.editing||kind!=="function"||title.value!==this.initial.title))return;
      const ref=selection();
      const suggested=ref&&sourceLines&&rustSuggestion(sourceLines,ref,kind);
      if(this.manualTitle){
        if(ref&&suggested&&legacyRustName(title.value,suggested,ref.path))title.value=suggested;
        return;
      }
      const name=suggested||kind&&definitionName(kind,selectedLines);
      title.value=declarationTitle||rust.title()||name||sourceTitle;
    };
    if(this.archive) {
      const local=[...form.querySelectorAll<HTMLElement>(".co-parent-path,.co-duplicate-hint")];
      for(const input of [outlineTitle,search,parentSelect,...form.querySelectorAll(".co-insert-at,.co-insert-ref")]) {
        const row=input?.closest<HTMLElement>(".co-form-field");
        if(row)local.push(row);
      }
      this.routing=archivePanel(form,this.archive,selection,local,!!this.archive.source,()=>this.finish(),(name,selected)=>{
        archiveDeclaration=selected;
        updateStructure();
        declarationTitle=name;
        refreshTitle();
      },{app:this.app,store:this.store,cache:this.drafts});
    }
    const applyBounds=()=>{
      if(!bound||!bounds)return true;
      try{
        const next=parseRange(bound.ref,bounds.value);
        if(bound.field&&!contains(bound.root,next))throw Error("字段须保留在结构体范围 "+label(bound.root)+" 内。");
        if(!compatible(next)){
          const lost=[...notes.keys()].filter(n=>!canAttach(next,n,noteSource));
          throw Error("新范围不包含行批注 "+lost.map(n=>"L"+n).join("、")+"，请先处理。");
        }
        if(next.url!==url.value){
          if(preview.querySelector<HTMLInputElement>(".co-line-input")?.value.trim())throw Error("请先保存或取消行批注。");
          if(sourceLines&&next.end>sourceLines.length)throw Error("行号超出文件范围。");
          url.value=next.url;
          updatePreview();
        }
        return true;
      }catch(e){new Notice(e instanceof Error?e.message:String(e));bounds.focus();return false;}
    };
    const updatePreview = () => {
      if (!this.alive) return;
      const ref = selection();
      if(hint)hint.hidden=ref?.url!==this.initial.ref?.url;
      void binding?.(ref?.repo);
      checkDuplicates();
      review(ref);
      if ((ref?rangeKey(ref):"") === this.previewKey) return;
      sourceTitle="";selectedLines=[];sourceLines=undefined;
      updateClass();
      void this.routing?.update();
      this.disposePreview?.();
      this.disposePreview = undefined;
      this.previewKey = ref?rangeKey(ref):"";
      preview.empty();
      if (!this.manualTitle) title.value = "";
      if (!ref) return;
      if (!compatible(ref)) {
        preview.createDiv({cls:"co-parent-help",text:"已有行批注绑定到原文件和行号。请恢复原链接，或先删除超出新区间的批注。"});
        return;
      }
      let current = rangeKey(ref);
      this.disposePreview = renderPreview(preview, ref, this.store, (suggestion,selected,lines) => {
        if (this.alive && this.previewKey === current && currentKey() === current) {
          sourceLines=lines;
          updateClass();
          sourceTitle=suggestion;
          selectedLines=selected;
          refreshTitle();
        }
      }, undefined, {
        notes,
        multiple:!bound&&!this.defining,
        pickingPart:()=>kind==="class"&&!!rust.pending(),
        selectRange: (next,whole) => {
          if(bound?.field&&!contains(bound.root,next)){new Notice("字段须保留在结构体范围 "+label(bound.root)+" 内。");return false;}
          if (currentKey() !== current) return false;
          if(kind==="class"&&rust.pending()){
            if(next.ranges){new Notice("请先应用或取消正在编辑的范围。");return false;}
            const input=rust.pending()!;
            input.value=label(next);input.focus();return false;
          }
          if(next.ranges&&kind&&kind!=="class"&&kind!=="block"){
            new Notice("请先选择 Rust class 或逻辑块，再追加选区。");return false;
          }
          if(segmented&&!next.ranges&&kind==="class"){
            new Notice("请使用追加选区，或在范围列表中修改、删除原有段。");return false;
          }
          if (!compatible(next)) {
            new Notice("选区将排除行批注 " + [...notes.keys()].filter(n=>!canAttach(next,n,noteSource)).map(n=>"L"+n).join("、") + "，未更改范围。");
            return false;
          }
          if(bounds)bounds.value=label(next);
          if(whole && !kind&&!bound)updateKind("function");
          review(next);
          segmented=next.ranges?next:undefined;
          url.value=next.url;
          current=this.previewKey=rangeKey(next);
          if(segmented&&!kind){
            updateKind(!this.editing&&this.archive&&/\.rs$/i.test(next.path)?"class":"block");
            captionSave();
          }
          void this.routing?.update();
          checkDuplicates();
          return true;
        },
        save:(line, text) => {
          const target=selection();
          if (!target||rangeKey(target)!==current) return false;
          if (text) {
            try { encodeAnnotation(target,line,text); } catch (e) { new Notice(String(e)); return false; }
            noteSource = target.url;
            notes.set(line,text);
          } else notes.delete(line);
          feedback.textContent = "批注已暂存。点击下方“保存”后写入笔记。";
          return true;
        }
      });
    };
    url.addEventListener("input", () => {
      void binding?.(repo());
      if (!this.manualTitle) title.value = "";
      if (this.timer) window.clearTimeout(this.timer);
      this.timer = window.setTimeout(updatePreview, 300);
    });
    url.addEventListener("paste", () => window.setTimeout(() => {
      if (this.alive && parseRef(url.value.trim())) note.focus();
    }, 0));
    title.addEventListener("input", () => { this.manualTitle = true; });
    const actions = form.createDiv({ cls: "co-form-actions" });
    if (this.remove) {
      const remove = actions.createEl("button", {text:"删除节点…",type:"button",cls:"co-danger-link"});
      remove.onclick = () => { if(this.sameNote()){this.finish(); this.remove?.();} };
    }
    const cancel = actions.createEl("button", { text: "取消", type: "button" });
    cancel.onclick = () => this.finish();
    if (!this.editing && !this.defining) {
      const next = actions.createEl("button", { text: "保存并继续", type: "button" });
      next.onclick = () => submit(true);
    }
    const save=actions.createEl("button", { text: "保存", type: "submit", cls: "mod-cta" });
    const splitMembers=rust.panel.querySelector<HTMLInputElement>(".co-class-split")!;
    const captionSave=()=>save.textContent=(kind==="class"||scoped(kind))&&splitMembers.checked?"审核节点":"保存";
    splitMembers.addEventListener("change",captionSave);
    type.addEventListener("change",captionSave);
    captionSave();
    let preparing=false;
    const submit = async (again: boolean,convert=false) => {
      if(preparing)return;
      if(!applyBounds())return;
      if(root.classList.contains("co-writing"))writing(false);
      if(!this.routing?.active()&&!this.sameNote())return;
      const ref = selection();
      if (!ref) { new Notice("请输入包含完整提交 SHA 和行号的源码链接"); url.focus(); return; }
      const draft = preview.querySelector<HTMLInputElement>(".co-line-input");
      if (draft?.value.trim()) {
        new Notice("请先保存或取消行批注，再保存节点。");
        draft.focus();
        return;
      }
      if (!compatible(ref)) {new Notice("新链接不包含原行批注，未保存修改。"); return;}
      if (this.previewKey !== rangeKey(ref)&&!this.routing?.ready(rangeKey(ref))) updatePreview();
      review(ref);
      if(recursion&&!recursion(ref,"","",true))return;
      if (!confirmRange.hidden && !confirmBox.checked) { new Notice("请确认范围外的子节点。");confirmBox.focus();return; }
      let structureValue:Partial<FormValue>;
      try{structureValue={...structure.read(ref,title.value.trim()),classMembers:rust.read(ref)};}
      catch(e){new Notice(e instanceof Error?e.message:String(e));return;}
      if(!title.value.trim()&&structureValue.declaration)title.value=structureValue.declaration.name;
      if (!this.routing?.active() && !title.value.trim()) { new Notice("请填写标题"); title.focus(); return; }
      if (/<!-- co-(?:style|type|status) /.test(note.value) || /^\s*<!-- \/?co-detail -->\s*$/m.test(detail.value)) {
        new Notice("注释中包含插件保留的格式标记。"); return;
      }
      const value: FormValue = { ...structureValue, ref, style, kind, status:(analysis.value || undefined) as AnalysisStatus|undefined, placement:placement(), outlineTitle:outlineTitle?.value.trim(),target:kind==="call"?this.initial.target:undefined, title: title.value.trim(), note: note.value.trim(),
        detail: detail.value.replace(/\r\n?/g,"\n"),
        lineNotes:notes, parentId: parentSelect.value };
      if(convert&&this.convert){
        const old=this.initial;
        if(value.ref.url!==old.ref?.url||value.title!==old.title||value.note!==old.note||value.detail!==old.detail||
           value.fields?.length||value.status!==old.status||value.parentId!==old.parentId||value.placement||
           style.color!==old.style?.color||style.icon!==old.style?.icon||!sameNotes(notes,old.lineNotes!)){
          new Notice("请先保存当前修改，再转换为 Rust class。");return;
        }
        this.convert(()=>this.finish());return;
      }
      if(Object.keys(this.drafts).length&&!value.classMembers?.length){
        ask(actions,"本次不拆分，已暂存的修改仍可在草稿箱中查看。","继续",()=>{
          for(const key of Object.keys(this.drafts))delete this.drafts[key];
          submit(again,convert);
        });
        return;
      }
      if(scoped(value.kind)){
        if(this.editing&&this.initial.ref?.url!==ref.url){new Notice("请保留完整的原始源码范围。");return;}
        preparing=true;form.inert=true;
        try{await hierarchy.prepare(value,this.routing?.destination()??this.path);}
        catch(e){new Notice(e instanceof Error?e.message:String(e));return;}
        finally{preparing=false;form.inert=false;}
        if(!this.alive||!this.sameNote())return;
      }
      if(this.routing?.active()){void this.routing.save(value,again);return;}
      if(value.classMembers?.length&&this.reviewClass){
        try{
          const review=this.reviewClass(value);
          const session=classPersistence(this.app,this.drafts,review.seed,value,{edit:review.seed.root!});
          new DraftWorkbench(this.app,this.store,{seeds:[review.seed],cache:this.drafts,
            persist:session.persist,exit:()=>this.finish(),
            write:async([result])=>{
              session.check();
              if(!this.alive||!this.sameNote())throw Error("原编辑窗口已变化。");
              const fresh=await this.store.get(value.ref,false);
              if(!sourceLines||fresh.length!==sourceLines.length||fresh.some((l,i)=>l!==sourceLines![i]))
                throw Error("源码已变化，请重新选择。");
              await review.write(result);
            },done:()=>{session.clear();this.drafts={};this.finish();}}).open();
        }catch(error){new Notice(String(error));}
        return;
      }
      if (this.saveValue(value, again)) this.finish();
    };
    form.addEventListener("submit", event => { event.preventDefault(); if(!event.submitter||event.submitter===save)submit(false); });
    updatePreview();
    if (this.split) outlineSourcePicker(root,form,this.split,()=>this.finish());
    if (url.value) note.focus(); else url.focus();

  }

  onClose(): void {
    if(!this.detached)this.dispose();
  }

  private dispose(){
    this.details?.dispose();
    this.routing?.dispose();
    this.alive = false;
    if (this.timer) window.clearTimeout(this.timer);
    this.disposePreview?.();
    this.contentEl.empty();
  }
}

export class DeleteModal extends CodeOutlineModal {
  constructor(app: App, private title: string, private descendants: number,
    private confirmed: (subtree: boolean) => boolean, private ownNotes=0, private totalNotes=0,
    private preview?:()=>Promise<(subtree:boolean)=>string[]>,private revision?:()=>number) { super(app,"delete"); }

  onOpen(): void {
    const root = this.contentEl;
    root.addClass("co-modal");
    root.addClass("co-delete-modal");
    root.createEl("h2", {text:"删除节点"});
    root.createEl("p", {text:"将删除「" + this.title + "」及其注释。"});
    const warning = root.createDiv({cls:"co-delete-notes"});
    const impact = (n:number) => { warning.textContent = n ? "将一并删除 " + n + " 条行批注，其他预览中也将不再显示。" : ""; };
    impact(this.ownNotes);
    const hint = root.createEl("p",{cls:"co-parent-help"});
    const report=root.createDiv("co-delete-report");
    let subtree = false;
    const actions = root.createDiv({cls:"co-form-actions"});
    const cancel = actions.createEl("button",{type:"button", text:"取消"});
    cancel.onclick = () => this.close();
    const confirm = actions.createEl("button",{type:"button",cls:"mod-warning co-confirm-delete",text:"删除节点"});
    let show:((all:boolean)=>string[])|undefined,revision=this.revision?.();
    const draw=()=>{if(show)report.textContent=show(subtree).join("\n");};
    const load=()=>{
      if(!this.preview)return;
      revision=this.revision?.();confirm.disabled=true;
      report.textContent="正在检查引用…";
      void this.preview().then(result=>{show=result;draw();},()=>{
        show=()=>["检查不完整，无法读取引用。请确认后再删除。"];draw();
      }).finally(()=>{confirm.disabled=false;});
    };
    load();
    if (this.descendants) {
      hint.textContent = "保留全部 " + this.descendants + " 个后代节点，直接子节点提升一级。";
      const choice = createEl("label");
      choice.className = "co-delete-choice";
      const box = choice.createEl("input",{type:"checkbox"});
      choice.createSpan({text:"同时删除全部 " + this.descendants + " 个后代节点"});
      root.insertBefore(choice,actions);
      box.onchange = () => {
        subtree = box.checked;draw();
        impact(subtree ? this.totalNotes : this.ownNotes);
        confirm.textContent = subtree ? "删除 " + (this.descendants+1) + " 个节点" : "删除节点";
        hint.textContent = subtree ? "整棵子树及其注释将被删除。" :
          "保留全部 " + this.descendants + " 个后代节点，直接子节点提升一级。";
      };
    } else hint.textContent = "这个节点没有子节点。";
    confirm.onclick = () => {
      if(this.preview&&revision!==this.revision?.()){
        new Notice("笔记有变化，请重新核对引用。");load();return;
      }
      if (this.confirmed(subtree)) this.close();
    };
    cancel.focus();
  }

  onClose(): void { this.contentEl.empty(); }
}

export class OutlineTitleModal extends CodeOutlineModal {
  constructor(app:App,private initialTitle:string,private saveTitle:(title:string)=>boolean) {
    super(app,"title");
  }
  onOpen() {
    const root=this.contentEl;
    root.addClass("co-modal","co-title-modal");
    root.createEl("h2",{text:"重命名大纲"});
    const form=root.createEl("form");
    const input=form.createEl("input",{type:"text",cls:"co-outline-input",attr:{"aria-label":"大纲标题"}});
    input.value=this.initialTitle;
    const actions=form.createDiv({cls:"co-form-actions"});
    actions.createEl("button",{type:"button",text:"取消"}).onclick=()=>this.close();
    actions.createEl("button",{type:"submit",text:"保存",cls:"mod-cta"});
    form.onsubmit=event=>{
      event.preventDefault();
      if(this.saveTitle(input.value.trim())) this.close();
    };
    input.focus();
    input.select();
  }
  onClose() { this.contentEl.empty(); }
}


export class StatusModal extends CodeOutlineModal {
  constructor(app:App,private title:string,private current:AnalysisStatus|undefined,private apply:(next?:AnalysisStatus)=>boolean){super(app,"status");}
  onOpen(){
    const root=this.contentEl;root.addClass("co-modal","co-status-modal");
    root.createEl("h2",{text:"分析状态 · "+this.title});
    const list=root.createDiv({cls:"co-status-choices"});
    const choice=(status?:AnalysisStatus)=>{
      const button=list.createEl("button",{type:"button",cls:"co-status-choice"});
      const badge=button.createSpan();
      if(status)styleStatus(badge,status);
      else badge.textContent="未标记";
      button.createEl("small",{text:status?analysisStatuses[status].hint:"清除当前状态"});
      button.dataset.value=status||"";
      button.setAttribute("aria-pressed",String(this.current===status));
      button.onclick=()=>{if(this.apply(status))this.close();};
    };
    for(const status of Object.keys(analysisStatuses) as AnalysisStatus[])choice(status);
    choice();
  }
  onClose(){this.contentEl.empty();}
}
