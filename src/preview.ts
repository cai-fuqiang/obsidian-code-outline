import {lineSymbols} from "./relations";
import {lineAccesses} from "./field-access";
import { annotationHover, initialMode, initialRanges, modeSwitch, rangeSwitch, type AnnotationRenderer, type AnnotationMode } from "./annotation-display";
import { bookmark, restorePosition } from "./reading-state";
import { navigation, Navigation } from "./navigation";
import { declaration } from "./declarations";
import { scanC, scanSource, supportsStructure } from "./structure";
import type { Entry } from "./outline";
import { annotationColumn, embedChildren, selectionPanel } from "./selection";
import { appendRange, contains, rankOwners, includesLine, fileRange, label, rangeKey, type RangeActions, type RangeDraft } from "./ranges";
import * as obsidian from "obsidian";
import { Ref, SourceStore, snippet, suggestTitle, parseRef } from "./source";

type PrismLike = {
  languages: Record<string, unknown>;
  tokenize: (text: string, grammar: unknown) => unknown[];
};

function language(path: string): string {
  const ext = path.split(".").pop()?.toLowerCase() || "";
  const names: Record<string, string> = { h: "c", cc: "cpp", cxx: "cpp", hpp: "cpp", rs: "rust", js: "javascript", ts: "typescript", py: "python", sh: "bash", yml: "yaml", md: "markdown" };
  return names[ext] || ext;
}

function appendTokens(parent: HTMLElement, tokens: unknown[]): void {
  for (const token of tokens) {
    if (typeof token === "string") {
      parent.append(token);
    } else if (token && typeof token === "object") {
      const t = token as { type?: string; alias?: string | string[]; content?: unknown };
      const span = parent.createSpan();
      span.className = ["token", t.type || "", ...(Array.isArray(t.alias) ? t.alias : t.alias ? [t.alias] : [])].join(" ");
      appendTokens(span, Array.isArray(t.content) ? t.content : [t.content]);
    }
  }
}

export type PreviewPosition = { top:number; left:number; before:number; after:number; contextOpen:boolean; folded?:string[] };
// Keep interrupted inputs per editor, never in the vault or local storage.
const drafts=new WeakMap<object,Map<string,string>>();
export function expandedPosition(position:PreviewPosition,old:Ref,next:Ref):PreviewPosition {
  return {...position,
    before:Math.max(0,position.before-(old.start-next.start)),
    after:Math.max(0,position.after-(next.end-old.end))};
}

type LineEditor = {
  readOnly?:boolean;
  fieldEntry?:Entry;
  openField?:(raw:string)=>void;
  editor?:object;
  annotationRenderer?:AnnotationRenderer;
  notes: ReadonlyMap<number,string>;
  position?: PreviewPosition;
  viewport?:(code:HTMLElement,position:()=>PreviewPosition)=>void;
  ranges?: Omit<RangeActions,"apply"> & {apply:(draft:RangeDraft,more:boolean,scroll:PreviewPosition)=>boolean};
  ready?: (nav:Navigation,code:HTMLElement,position:()=>PreviewPosition,lines:string[])=>void;
  onJump?: (line:number)=>void;
  draftRange?: (next:Ref)=>void;
  pending?:{line:number;draft:string};
  onPending?:(item?:{line:number;draft:string})=>void;
  pickingPart?:()=>boolean;
  multiple?:boolean;
  origin?:Ref;
  selectRange?: (next: Ref,whole?:boolean) => boolean;
  save: (line:number, text:string, position:PreviewPosition, owner?:Entry) => boolean;
};

export function renderPreview(host: HTMLElement, ref: Ref, store: SourceStore, onTitle?: (title: string, selected:string[], lines:string[]) => void, onEdit?: () => void, annotations?: LineEditor): () => void {
  const root = host.createDiv("co-preview");
  let alive = true;
  let lines: string[] = [];
  let source="",sourceWarning="";
  let before = annotations?.position?.before || 0, after = annotations?.position?.after || 0;
  const suggest=()=>onTitle?.(suggestTitle(lines,ref),snippet(lines,ref),lines);
  const choose = annotations?.selectRange??(annotations?.draftRange?()=>false:undefined);
  const ranges = annotations?.ranges;
  const symbols=ranges?.symbol?lineSymbols(ranges.entry,ranges.children):undefined;
  const accessLines=ranges?lineAccesses(ranges.entry,ranges.children):annotations?.fieldEntry&&lineAccesses(annotations.fieldEntry,[]);
  const folded = new Set(annotations?.position?.folded?.filter(id => ranges?.children.some(c=>c.id === id)));
  let submitting=false;
  const editor=annotations?.editor;
  const draftKey=ranges?.entry.id+"@"+rangeKey(ref);
  const submit=(fn:()=>boolean)=>{
    submitting=true;
    try {return fn();} finally {submitting=false;}
  };
  function showDraft() {
    const pending=editor && drafts.get(editor);
    const text=pending?.get(draftKey);
    if(!text) return;
    const banner=root.createDiv({cls:"co-draft"});
    banner.createSpan({text:"上次编辑中断，请核对笔记后复制需要的内容。"});
    const field=banner.createEl("textarea");
    field.readOnly=true;field.value=text;field.setAttribute("aria-label","未保存的草稿");
    button(banner,"复制草稿",()=>void navigator.clipboard.writeText(text)
      .then(()=>new obsidian.Notice("已复制草稿"),()=>field.select()));
    button(banner,"丢弃",()=>{pending?.delete(draftKey);banner.remove();});
  }
  let picker: ReturnType<typeof selectionPanel> | undefined;
  let showGaps=false,adding=false;
  let prior:Ref|undefined;
  let anchor = ref.start;
  if (choose&&!ref.ranges) { before = 5; after = 24; }
  let prism: PrismLike | null = null;
  let revision = 0;
  let contextOpen = annotations?.position?.contextOpen || false;
  let hideAnnotations=false;
  let showRanges=initialRanges(root);
  let mode:AnnotationMode=initialMode(root);
  let disposeHover:(()=>void)|undefined;
  const notes = new Map(annotations?.notes);
  const linkedNotes = new Map<number,Entry[]>();
  for (const child of ranges?.children || []) for (const line of child.lineNotes.keys()) {
    const sources = linkedNotes.get(line) || [];
    sources.push(child);
    linkedNotes.set(line,sources);
  }
  const noteAt = (line:number,owner?:Entry) => (owner?.lineNotes || notes).get(line);
  let editing: { line: number; owner?:Entry; chooseOwner?:boolean; draft: string; confirm: boolean; error?: string } | null = annotations?.pending?{...annotations.pending,confirm:false}:null;

  const button = (parent: HTMLElement, label: string, action: () => void) => {
    const el = createEl("button");
    el.type = "button";
    el.className = "co-preview-button";
    el.textContent = label;
    el.addEventListener("click", e => { e.stopPropagation(); action(); });
    el.addEventListener("keydown", e => e.stopPropagation());
    parent.appendChild(el);
    return el;
  };

  function addNote(line:number) {
    if(!ranges)return beginNote(line);
    const candidates=ranges.children.filter(e=>includesLine(e.ref,line)&&!e.lineNotes.has(line));
    const {matches,id}=rankOwners(candidates,e=>e.ancestors);
    // If all annotations already exist, the gutter edits the current node.
    // Clicking an existing note always edits its original owner.
    beginNote(line,id?matches[0]:undefined,!!matches.length&&!id);
  }

  function beginNote(line: number,owner?:Entry,chooseOwner=false): void {
    if (!alive || !annotations || annotations.readOnly) return;
    if (picker?.busy()) {new obsidian.Notice("请先保存或取消正在编辑的节点。");return;}
    picker?.reset();
    if (editing && editing.draft !== (noteAt(editing.line,editing.owner) || "")) {
      new obsidian.Notice("请先保存或取消正在编辑的行批注。");
      root.querySelector<HTMLInputElement>(".co-line-input")?.focus();
      return;
    }
    editing = { line, owner, chooseOwner, draft: chooseOwner?"":noteAt(line,owner) || "", confirm: false };
    render();
    const input = root.querySelector<HTMLInputElement>(".co-line-input");
    input?.focus({ preventScroll: true });
    input?.select();
    const code = root.querySelector<HTMLElement>(".co-preview-code");
    if (input && code) {
      const diff = input.getBoundingClientRect().bottom - code.getBoundingClientRect().bottom;
      if (diff > 0) code.scrollTop += diff + 12;
    }
  }

  function finishNote(text: string): void {
    if (!alive || !editing || !annotations) return;
    if(editing.chooseOwner){new obsidian.Notice("多个节点包含此行，请选择批注归属。");return;}
    const line = editing.line;
    let saved = false;
    const code = root.querySelector<HTMLElement>(".co-preview-code");
    const position = {top:code?.scrollTop || 0, left:code?.scrollLeft || 0, before, after, contextOpen, folded:[...folded]};
    try { saved = submit(()=>annotations.save(line, text, position, editing?.owner)); } catch { /* Keep the draft on failure. */ }
    if (!alive) return;
    if (!saved) {
      if (editing) editing.error = "保存失败，请重试";
      render();
      return;
    }
    if (!editing.owner) { if (text) notes.set(line, text); else notes.delete(line); }
    editing = null; annotations?.onPending?.();
    render();
  }

  function renderNote(parent: HTMLElement, row:HTMLElement, line: number, owner?:Entry): void {
    const active = editing?.line === line && editing.owner === owner;
    const note = active&&editing?.chooseOwner?undefined:noteAt(line,owner);
    if (!note && !active) return;
    const panel = createDiv();
    panel.className = "co-line-note";
    panel.dataset.line = String(line);
    panel.addEventListener("click", e => e.stopPropagation());
    panel.addEventListener("keydown", e => {
      e.stopPropagation();
      if (e.key === "Escape" && !e.isComposing && editing?.line === line) {
        e.preventDefault();
        editing = null; annotations?.onPending?.();
        render();
      }
    });
    const inline=ranges && !active;
    if(inline)panel.dataset.color=(owner||ranges.entry).style.color;
    (inline?annotationColumn(row):parent).appendChild(panel);
    panel.dataset.owner = owner?.id || ranges?.entry.id || "";
    const count=Number(notes.has(line))+(linkedNotes.get(line)?.length || 0);
    if (ranges && (count>1 || active && owner))
      panel.createSpan({cls:"co-note-origin",text:active?(owner || ranges.entry).title:label((owner || ranges.entry).ref)});
    if (!active || !editing) {
      const view = createEl("button");
      view.type = "button";
      view.className = "co-line-note-text";
      view.textContent = note || "";
      if(store.openEditor){
        const open=button(panel,"",()=>store.openEditor!(fileRange(ref,line,line)));
        obsidian.setIcon(open,"arrow-up-right");open.title="在编辑器中打开 L"+line;
        open.setAttribute("aria-label",open.title);open.className="co-note-editor";
      }
      if(annotations?.readOnly){view.disabled=true;panel.appendChild(view);return;}
      if(!inline)view.title="编辑行批注";
      view.setAttribute("aria-description","编辑第 "+line+" 行批注");
      view.addEventListener("click", () => beginNote(line,owner));
      panel.appendChild(view);
      return;
    }
    const state = editing;
    const controls = createDiv();
    controls.className = "co-line-controls";
    panel.appendChild(controls);
    const control = (label: string, action: () => void) => {
      const el = button(controls, label, action);
      el.className = "co-line-control";
      return el;
    };
    const cancel = () => { editing = null; annotations?.onPending?.(); render(); };
    if (state.confirm) {
      const prompt = createSpan();
      prompt.textContent = "删除此批注？";
      controls.appendChild(prompt);
      control("确认删除", () => finishNote(""));
      control("取消", () => { state.confirm = false; state.error = undefined; render(); });
    } else {
      const input = createEl("input");
      input.type = "text";
      input.className = "co-line-input";
      input.placeholder = "输入行批注";
      input.setAttribute("aria-label", "第 " + line + " 行批注");
      if (ranges && (!note||state.chooseOwner)) {
        const target = controls.createEl("select",{cls:"co-note-owner",attr:{"aria-label":"批注归属"}});
        if(state.chooseOwner)target.createEl("option",{text:"请选择批注归属"}).value="";
        for (const candidate of [ranges.entry,...ranges.children]) {
          if (!includesLine(candidate.ref,line) || candidate.lineNotes.has(line)) continue;
          target.createEl("option",{text:candidate.title+" · L"+candidate.ref.start}).value=candidate.id;
        }
        target.value=state.chooseOwner?"":owner?.id || ranges.entry.id;
        target.onchange=()=>{
          state.chooseOwner=!target.value;
          state.owner = ranges.children.find(e=>e.id===target.value);
          render();
          root.querySelector<HTMLInputElement>(".co-line-input")?.focus({preventScroll:true});
        };
      }
      input.value = state.draft.replace(/[\r\n]+/g, " ");
      input.addEventListener("input", () => { state.draft = input.value; annotations?.onPending?.({line,draft:input.value}); });
      input.addEventListener("keydown", e => {
        e.stopPropagation();
        if (e.isComposing || e.key === "Process") return;
        if (e.key === "Enter") { e.preventDefault(); if (input.value.trim()) finishNote(input.value.trim()); }
        if (e.key === "Escape") { e.preventDefault(); cancel(); }
      });
      controls.appendChild(input);
      const save = control("保存批注", () => { if (input.value.trim()) finishNote(input.value.trim()); });
      save.disabled = !input.value.trim();
      input.addEventListener("input", () => { save.disabled = !input.value.trim(); });
      if (note) control("删除", () => { state.confirm = true; render(); });
      control("取消", cancel);
    }
    if (state.error) {
      const error = createSpan();
      error.className = "co-line-error";
      error.textContent = state.error;
      panel.appendChild(error);
    }
  }

  function select(start: number, end: number, whole=false,append=false,extend=false): void {
    if (!choose) return;
    if (editing) {
      new obsidian.Notice("请先保存或取消行批注。");
      return;
    }
    const lo = Math.min(start,end), hi = Math.max(start,end);
    const next = parseRef(ref.url.split("#")[0] + "#L" + lo + (hi === lo ? "" : "-L" + hi));
    if(next&&ref.ranges&&!showGaps&&!contains(ref,next)&&lo>=ref.start&&hi<=ref.end){
      new obsidian.Notice("选区跨过了未选中的源码，请在一段内选取。");return;
    }
    if(next&&annotations?.draftRange){
      anchor=start;
      annotations.draftRange(next);
      root.querySelectorAll<HTMLElement>(".co-preview-row").forEach(row=>{
        const n=Number(row.dataset.line);
        row.classList.toggle("co-picked",n>=lo&&n<=hi);
      });
      return;
    }
    if (!next) return;
    const base=annotations?.pickingPart?.()?undefined:extend?prior:append||adding?ref:undefined;
    const combined=base?appendRange(base,next):next;
    anchor=start;
    if(!choose(combined,whole)) return;
    prior=base;adding=false;
    // Keep the current viewport stable while changing either boundary.
    before = Math.max(0,before + combined.start - ref.start);
    after = Math.max(0,after + ref.end - combined.end);
    if(combined.ranges)showGaps=true;
    ref = combined;
    suggest();
    render();
  }

  function render(): void {
    if (!alive) return;
    if (picker?.busy()) {new obsidian.Notice("请先保存或取消正在编辑的节点。");return;}
    const savedSelection=picker?.snapshot();
    const previous = root.querySelector<HTMLElement>(".co-preview-code");
    const scrollTop = previous?.scrollTop ?? annotations?.position?.top ?? 0;
    const scrollLeft = previous?.scrollLeft ?? annotations?.position?.left ?? 0;
    disposeHover?.();disposeHover=undefined;
    root.replaceChildren();
    const bar = createDiv();
    bar.className = "co-preview-toolbar";
    root.appendChild(bar);
    const name = createEl("a");
    name.className = "co-file";
    name.textContent = ref.path;
    const internal=ref.repo.startsWith("local:");
    // Obsidian intercepts custom protocol anchors before the local click
    // handler. Keep internal navigation entirely within the editor bridge.
    if(internal){
      name.title="在编辑器中打开";
      name.tabIndex=0;
      name.setAttribute("role","button");
      name.onclick=e=>{e.preventDefault();e.stopPropagation();store.openEditor?.(ref);};
      name.onkeydown=e=>{
        if(e.key==="Enter"||e.key===" "){e.preventDefault();e.stopPropagation();name.click();}
      };
    }else{
      name.href=ref.url;
      name.title="打开 GitHub · "+ref.repo;
      name.target="_blank";
      name.rel="noopener noreferrer";
    }
    bar.appendChild(name);
    const sha = createSpan();
    sha.className = "co-sha";
    sha.textContent = ref.sha.slice(0, 8);
    sha.title = ref.sha;
    bar.appendChild(sha);
    if(source){
      const origin=bar.createSpan({cls:"co-source-origin",text:sourceWarning?"GitHub 回退":source});
      origin.title=sourceWarning||ref.repo+" · "+ref.sha;
    }
    const actions = createDiv();
    actions.className = "co-preview-actions";
    bar.appendChild(actions);
    const status = createSpan();
    status.className = "co-preview-status";
    status.setAttribute("aria-live", "polite");
    const iconButton = (icon: string, label: string, action: () => void) => {
      const el = button(actions, label, action);
      el.className = "co-preview-icon";
      el.textContent = "";
      el.title = label;
      el.setAttribute("aria-label", label);
      obsidian.setIcon(el, icon);
      return el;
    };
    if(ranges?.symbol&&(ranges.entry.kind==="macro"||ranges.entry.kind==="global")){
      button(actions,"查看引用",()=>ranges.symbol!(ranges.entry)).classList.add("co-symbol-references");
    }
    if (onEdit) iconButton("pencil", "编辑注释", onEdit);
    iconButton("copy", "复制原始源码", () => {
      const text = snippet(lines, ref).join("\n");
      if (!navigator.clipboard) { status.textContent = "无法访问剪贴板"; return; }
      void navigator.clipboard.writeText(text).then(() => { status.textContent = "已复制"; }, () => { status.textContent = "复制失败"; });
    });
    const more = iconButton("ellipsis", "上下文选项", () => {
      contextOpen = !contextOpen;
      context.hidden = !contextOpen;
      more.setAttribute("aria-expanded", String(contextOpen));
    });
    more.setAttribute("aria-expanded", String(contextOpen));
    const context = createDiv();
    context.className = "co-context";
    context.hidden = !contextOpen;
    root.appendChild(context);
    button(context, "上方 +", () => { before = Math.min(ref.start - 1, before + 10); render(); }).disabled = before >= ref.start - 1;
    button(context, "上方 −", () => { before = Math.max(0, before - 10); render(); }).disabled = before === 0;
    button(context, "下方 +", () => { after = Math.min(lines.length - ref.end, after + 10); render(); }).disabled = after >= lines.length - ref.end;
    button(context, "下方 −", () => { after = Math.max(0, after - 10); render(); }).disabled = after === 0;
    button(context, "跳转行", () => {
      root.querySelector(".co-preview-selected")?.scrollIntoView({ block: "nearest" });
    });
    if(store.openEditor)button(context,"在编辑器中打开",()=>store.openEditor!(ref));
    if (choose) {
      const picker = root.createDiv({cls:"co-picker"});
      const range = picker.createSpan({cls:"co-selected-range"});
      range.setAttribute("aria-live","polite");
      range.textContent = ref.ranges&&ref.ranges.length>3?ref.ranges.length+" 段":label(ref);
      if(ref.ranges)range.title=label(ref);
      picker.createSpan({text:ref.ranges&&!annotations?.draftRange?"Ctrl/⌘ 拖选追加范围":annotations?.draftRange?"拖动行号或 Shift 扩选":"点击结束行 · 拖动行号或 Shift 扩选"});
      if(annotations?.multiple){
        const add=button(picker,adding?"请拖选下一段":"追加选区",()=>{
          if(annotations.pickingPart?.()){new obsidian.Notice("请先应用或取消正在编辑的范围。");return;}
          adding=!adding;render();
        });
        add.classList.add("co-append-range");
        add.setAttribute("aria-pressed",String(adding));
        add.title="保留已选范围。也可按住 Ctrl/⌘ 拖选更多行。";
      }
      if(ref.ranges&&annotations?.selectRange){
        button(picker,showGaps?"隐藏段间源码":"展开段间源码",()=>{
          showGaps=!showGaps;render();
        }).classList.add("co-class-gaps");
      }else if (supportsStructure(ref.path)) {
        button(picker,"选择当前函数",()=>{
          const fn=scanSource(lines,ref.path).functionAt(ref.start);
          if (!fn) {new obsidian.Notice("无法可靠识别当前函数，请用行号手动选择。");return;}
          select(fn.start,fn.close.line,true);
        }).classList.add("co-select-function");
      }
      button(picker, "上方 +30", () => { before += 30; render(); }).disabled = ref.start - before <= 1;
      button(picker, "下方 +30", () => { after += 30; render(); }).disabled = ref.end + after >= lines.length;
    }
    showDraft();
    root.appendChild(status);
    const code = createDiv();
    code.className = "co-preview-code language-" + language(ref.path).replace(/[^a-z0-9-]/g, "");
    root.appendChild(code);
    const tools:RangeActions | undefined = ranges && {
      ...ranges, apply:(draft,more)=>submit(()=>ranges.apply(draft,more,{
        top:picker?.scrollTop() ?? code.scrollTop,left:code.scrollLeft,before,after,contextOpen,folded:[...folded],
      })),
    };
    const rows=new Map<number,HTMLElement>();
    if(tools && (tools.children.length || notes.size || symbols?.size || accessLines?.size)) {
      const modes=modeSwitch(actions,code,mode,next=>{mode=next;});
      const toggle=iconButton("message-square","隐藏注释",()=>{
        const mark=bookmark(code,"");
        hideAnnotations=!hideAnnotations;
        update();
        restorePosition(code,mark);
      });
      toggle.classList.add("co-toggle-annotations");
      const update=()=>{
        modes.hidden=hideAnnotations;
        code.classList.toggle("co-hide-annotations",hideAnnotations);
        toggle.title=hideAnnotations?"显示注释":"隐藏注释";
        toggle.setAttribute("aria-label",toggle.title);
        toggle.setAttribute("aria-pressed",String(hideAnnotations));
        obsidian.setIcon(toggle,hideAnnotations?"message-square-off":"message-square");
      };
      update();
    }
    // Navigation, embedding and line notes keep their original source boundaries.
    const visible=(before || after) ? new Map<number,HTMLElement>() : rows;
    picker = tools ? selectionPanel(root,code,lines,tools,addNote,visible) : undefined;
    if (picker) {
      const tip = createSpan();
      tip.className = "co-pick-tip";
      tip.textContent = "拖选行号创建节点 · Ctrl/⌘ 拖选追加";
      bar.insertBefore(tip,actions);
    }
    const grammar = prism?.languages[language(ref.path)];
    const first = Math.max(1, ref.start - before), last = Math.min(lines.length, ref.end + after);
    let indent = Infinity;
    const fieldLines=tools?.addField&&!annotations?.readOnly&&declaration(tools.entry)?.field===""
      ?scanC(snippet(lines,ref)).clean:undefined;
    const recorded=new Set<number>();
    if(fieldLines)for(const child of tools!.children){
      if(!declaration(child)?.field||child.ref.url===ref.url)continue;
      for(let n=child.ref.start;n<=child.ref.end;n++)recorded.add(n);
    }
    const numbers:number[]=[];
    const starts=new Map<number,string>();
    const append=(a:number,b:number)=>{for(let n=a;n<=b;n++)numbers.push(n);};
    append(first,ref.start-1);
    let cursor=ref.start;
    for(const part of ref.ranges??[ref]){
      if(showGaps)append(cursor,part.start-1);
      cursor=part.end+1;
      if(ref.ranges)starts.set(part.start,label(part));
      append(part.start,part.end);
    }
    append(ref.end+1,last);
    for (const n of numbers) {
      const line = lines[n - 1];
      if (/\S/.test(line)) indent = Math.min(indent, (line.match(/^\t*/) || [""])[0].length);
    }
    code.style.setProperty("--co-indent", String(Number.isFinite(indent) ? indent : 0));
    // Tokenize the selected window once, preserving tokens across newlines.
    const fragments: HTMLElement[] = [];
    if (prism && grammar) {
      try {
        const tokenRoot = createSpan();
        appendTokens(tokenRoot, prism.tokenize(numbers.map(n=>lines[n-1]).join("\n"), grammar));
        let cell = createEl("code");
        fragments.push(cell);
        const visit = (node: Node, classes: string[]) => {
          if (node.nodeType === 3) {
            (node.nodeValue || "").split("\n").forEach((part,i) => {
              if (i) {cell = createEl("code"); fragments.push(cell);}
              if (!part) return;
              if (!classes.length) {cell.append(part); return;}
              const span = createSpan();
              span.className = classes.join(" ");
              span.textContent = part;
              cell.append(span);
            });
          } else {
            const cls = (node as HTMLElement).className;
            node.childNodes.forEach(child => visit(child, cls ? classes.concat(cls) : classes));
          }
        };
        visit(tokenRoot, []);
      } catch { fragments.length = 0; }
    }
    let drag: {start:number; end:number; append:boolean} | undefined;
    let dragged = false;
    if (choose || picker) {
      const paint = (a:number,b:number) => {
        if (picker) { picker.paint(a,b,drag?.append); return; }
        code.querySelectorAll<HTMLElement>(".co-preview-row").forEach(row => {
          const n = Number(row.dataset.line);
          row.classList.toggle("co-preview-selected", !!(drag?.append||adding)&&includesLine(ref,n) || n >= Math.min(a,b) && n <= Math.max(a,b));
        });
      };
      code.onpointermove = event => {
        if (!drag) return;
        const row = code.ownerDocument.elementFromPoint(event.clientX,event.clientY)?.closest<HTMLElement>(".co-preview-row");
        if (row && code.contains(row) && Number(row.dataset.line) !== drag.end) {
          drag.end = Number(row.dataset.line);
          paint(drag.start,drag.end);
        }
      };
      const restore=()=>code.querySelectorAll<HTMLElement>(".co-preview-row").forEach(row=>
        row.classList.toggle("co-preview-selected",rows.has(Number(row.dataset.line))));
      code.onpointercancel = () => { drag = undefined; if (picker) picker.restore(); else restore(); };
      code.onpointerup = event => {
        const span = drag;
        drag = undefined;
        if(!span&&picker&&(tools?.access||tools?.symbol)&&!editing&&!picker.busy()){
          const sel=code.ownerDocument.getSelection();
          const node=sel?.anchorNode;
          const cell=node?.parentElement?.closest<HTMLElement>(".co-preview-text");
          const word=sel?.toString().trim();
          // A retained source selection must not rebuild the toolbar between pointerup and click.
          if(cell&&cell.contains(event.target as Node)&&sel?.focusNode&&cell.contains(sel.focusNode)&&
            code.contains(cell)&&word&&(/(?:->|\.)\s*\w/.test(word)||tools.symbol&&/^[A-Za-z_]\w*$/.test(word))){
            const line=Number(cell.closest<HTMLElement>(".co-preview-row")?.dataset.line);
            picker.select(line,line,word);
          }
        }
        if (span && span.start !== span.end) {
          if (picker) {
            dragged = true;
            picker.select(span.start,span.end,undefined,span.append);
          } else {
            dragged=true;restore();
            select(span.start,span.end,false,span.append);
          }
        }
      };
    }
    for (const [index,n] of numbers.entries()) {
      if(starts.has(n))code.createDiv({cls:"co-preview-part",text:starts.get(n)});
      const row = createDiv();
      const selected = showGaps?includesLine(ref,n):n>=ref.start&&n<=ref.end;
      row.className = "co-preview-row" + (selected ? " co-preview-selected" : "");
      row.dataset.line = String(n);
      if(annotations?.origin&&includesLine(annotations.origin,n))row.addClass("co-original-line");
      if (selected) rows.set(n,row);
      if (visible!==rows) visible.set(n,row);
      if (annotations) {
        const gutter = createSpan();
        gutter.className = "co-line-gutter";
        if (selected && !annotations.readOnly) {
          const line = n;
          const available=notes.has(n) && ranges?.children.find(e=>includesLine(e.ref,n) && !e.lineNotes.has(n));
          const add = button(gutter, "添加行批注", () => addNote(line));
          add.className = "co-line-add";
          add.textContent = "";
          add.title = notes.has(n) && !available ? "编辑行批注" : "添加行批注";
          add.setAttribute("aria-label", add.title + "，第 " + n + " 行");
          obsidian.setIcon(add, notes.has(n) ? "message-square" : "message-square-plus");
        }
        row.appendChild(gutter);
      }
      const number = createEl("a");
      number.className = "co-preview-number";
      number.textContent = String(n);
      if(internal){
        number.tabIndex=0;
        number.setAttribute("role","button");
        number.addEventListener("click",e=>{
          e.preventDefault();
          e.stopPropagation();
          if(!dragged&&((!choose&&!picker)||e.metaKey||e.ctrlKey)){
            e.stopImmediatePropagation();
            store.openEditor?.(fileRange(ref,n,n));
          }
        });
        number.onkeydown=e=>{
          if(e.key==="Enter"||e.key===" "){e.preventDefault();e.stopPropagation();number.click();}
        };
      }else{
        number.href=ref.url.split("#")[0]+"#L"+n;
        number.target="_blank";
        number.rel="noopener noreferrer";
      }
      if (choose || picker) {
        const pick = (shift:boolean) => {
          if (editing) {new obsidian.Notice("请先保存或取消行批注。");return;}
          if (picker) picker.click(n,shift);
          else {
            const extend=!adding&&(shift||!annotations?.draftRange&&!annotations?.pickingPart?.()&&ref.start===ref.end);
            select(extend?anchor:n,n,false,false,extend);
          }
        };
        number.draggable = false;
        number.title = (picker && !selected ? "上下文 · " : "") + "选择第 " + n + " 行" + (picker ? " · Shift 扩选 · Ctrl/⌘ 打开"+(ref.repo.startsWith("local:")?"编辑器":" GitHub") : "");
        number.setAttribute("role","button");
        number.setAttribute("aria-pressed",String(!picker && selected));
        number.onpointerdown = e => {
          dragged = false;
          const append=e.metaKey||e.ctrlKey;
          if (e.button !== 0 || append&&!picker&&!annotations?.multiple || editing || picker?.busy()) return;
          e.preventDefault();
          drag = {start:n,end:n,append};
          number.setPointerCapture?.(e.pointerId);
        };
        number.onclick = e => {
          if (dragged) {dragged = false;e.preventDefault();return;}
          if (picker && (e.ctrlKey || e.metaKey)) return;
          e.preventDefault();
          e.stopPropagation();
          // A completed drag replaced this row before the click event.
          if (root.contains(number)) pick(e.shiftKey);
        };
        number.onkeydown = e => {
          if (e.key === " " || e.key === "Enter") {
            e.preventDefault();
            e.stopPropagation();
            pick(e.shiftKey);
            if (picker) return;
            root.querySelector<HTMLElement>('[data-line="' + n + '"] .co-preview-number')?.focus();
          }
        };
      }
      const text = fragments[index] || createEl("code");
      text.className = "co-preview-text";
      if (text.textContent !== lines[n-1]) text.textContent = lines[n-1];
      row.appendChild(number);
      const memberLine=fieldLines?.[n-ref.start]?.trim();
      const hasNote=notes.has(n);
      // Keep controls outside <code> so selection, search and source offsets stay exact.
      let cell:HTMLElement|undefined;
      if(fieldLines&&selected&&!editing&&(hasNote||memberLine&&/\w/.test(memberLine)&&
        !/[{}]/.test(memberLine)&&(!recorded.has(n)||/[,;].*\w/.test(memberLine)))){
        cell=row.createSpan({cls:"co-field-source"});
        cell.appendChild(text);
        const add=button(cell,hasNote?"转为字段":"＋ 字段",()=>{
          if(!alive||editing||picker?.busy()){new obsidian.Notice("请先完成当前编辑。");return;}
          tools!.addField!(n);
        });
        add.className="co-field-add";
        add.classList.toggle("has-note",hasNote);
        add.title=hasNote?"将第 "+n+" 行批注转为字段简注":"将第 "+n+" 行声明记录为字段";
        add.setAttribute("aria-label",add.title);
      }
      if(selected&&(accessLines?.has(n)||symbols?.has(n))){
        if(!cell){
          cell=row.createSpan();
          cell.appendChild(text);
        }
        cell.addClass("co-access-source");
        const tags=cell.createSpan({cls:"co-line-fields"});
        for(const {entry,access:a} of accessLines?.get(n)??[]){
          const hint=["L"+n+" · "+a.operation+" "+a.qualified,a.object&&"对象 "+a.object,a.note,entry.title].filter(Boolean).join("\n");
          const tag=tags.createEl("button",{type:"button",cls:"co-line-field",attr:{title:hint,"aria-label":hint}});
          tag.dataset.operation=a.operation;
          tag.createSpan({text:a.operation});
          tag.createSpan({text:a.qualified});
          tag.disabled=!tools?.access&&!annotations?.openField;
          tag.onclick=event=>{
            event.stopPropagation();
            if(!alive||editing||picker?.busy()){new obsidian.Notice("请先完成当前编辑。");return;}
            if(annotations?.openField)return annotations.openField(a.raw);
            tools?.access?.(entry,{line:n,text:lines[n-1],record:a.raw});
          };
        }
        for(const {entry,record,title} of symbols?.get(n)??[]){
          const hint="进入定义 · "+title+"\n"+record.condition;
          const tag=tags.createEl("button",{type:"button",cls:"co-line-field co-line-symbol",attr:{title:hint,"aria-label":hint}});
          tag.dataset.color=record.kind.startsWith("宏")?"pink":"cyan";
          tag.createSpan({text:record.kind==="宏定义"?"宏引用":record.kind});
          tag.createSpan({text:title});
          tag.onclick=event=>{
            event.stopPropagation();
            if(editing||picker?.busy()){new obsidian.Notice("请先完成当前编辑。");return;}
            if(alive)tools?.symbol?.(entry,record.raw);
          };
        }
      }else if(!cell)row.appendChild(text);
      code.appendChild(row);
      if (selected && annotations) {
        renderNote(code,row,n);
        const sources=linkedNotes.get(n) || [];
        for (const owner of sources) renderNote(code,row,n,owner);
        if (editing?.line===n && editing.owner && !sources.includes(editing.owner)) renderNote(code,row,n,editing.owner);
      }
    }
    let ready:(()=>void)|undefined;
    if (tools && picker) {
      const active=picker;
      if(savedSelection)active.resume(savedSelection);
      const embedded=embedChildren(code,actions,tools,folded,()=>!!editing || active.active(),rows,annotations?.annotationRenderer?.());
      if(embedded)rangeSwitch(actions,code,tools.children,rows,embedded.marked,showRanges,next=>{showRanges=next;});
      if(embedded || notes.size){
        const hover=annotationHover(root,code,tools,rows,embedded?.tree,annotations?.annotationRenderer);
        disposeHover=()=>{embedded?.dispose();hover();};
      }
      const nav=navigation({code,rows,actions,lines,ref,folded,refresh:embedded?.refresh,selected:active.selected,onJump:annotations?.onJump,
        select:(a,b)=>{if (!editing) active.select(a,b);}});
      ready=()=>annotations?.ready?.(nav,code,()=>({top:active.scrollTop(),left:code.scrollLeft,before,after,contextOpen,folded:nav.folds()}),lines);
    }
    const prevFirst = Number(previous?.querySelector<HTMLElement>(".co-preview-row")?.dataset.line);
    const height = code.querySelector<HTMLElement>(".co-preview-row")?.offsetHeight || 0;
    code.scrollTop = scrollTop + (prevFirst > first ? (prevFirst-first)*height : 0);
    code.scrollLeft = scrollLeft;
    annotations?.viewport?.(code,()=>({top:code.scrollTop,left:code.scrollLeft,before,after,contextOpen}));
    ready?.();
  }

  async function load(): Promise<void> {
    const current = ++revision;
    root.replaceChildren();
    const message = createDiv();
    message.className = "co-preview-message";
    message.textContent = "正在加载源码…";
    root.appendChild(message);
    try {
      const loadPrism = (obsidian as unknown as {loadPrism?:()=>Promise<PrismLike>}).loadPrism;
      const highlighting=(async()=>{
        try {prism=await loadPrism?.() || null;} catch {prism=null;}
        return prism;
      })();
      const result = await store.get(ref,true,info=>{
        if(alive&&revision===current){source=info.source;sourceWarning=info.warning;}
      });
      if (!alive || revision !== current) return;
      if (!snippet(result, ref).length) throw new Error("链接行号超出文件范围");
      lines = result;
      suggest();
      // Cached Prism should not cause a second full DOM build.
      await Promise.resolve();
      if (!alive || revision !== current) return;
      const plain=!prism;
      render();
      if(annotations?.pending&&editing)root.querySelector(".co-line-input")?.scrollIntoView?.({block:"nearest"});
      if (plain && await highlighting && alive && revision===current && !editing &&
          !picker?.active() && !root.querySelector(".co-search:not([hidden])")) render();
    } catch (error) {
      if (!alive || revision !== current) return;
      root.replaceChildren();
      message.textContent = error instanceof Error ? error.message : "源码加载失败";
      root.appendChild(message);
      button(root, "重试", () => { void load(); });
      if(store.openEditor)button(root,"在编辑器中打开",()=>store.openEditor!(ref));
      if(ref.repo.startsWith("local:"))return;
      const link = createEl("a");
      link.className = "co-preview-link";
      link.href = ref.url;
      link.textContent = "在 GitHub 查看";
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      root.appendChild(link);
    }
  }
  void load();
  return () => {
    if (alive && !submitting && editor && ranges) {
      const text=editing && editing.draft && editing.draft!==noteAt(editing.line,editing.owner)
        ? (editing.owner || ranges.entry).title+" · L"+editing.line+"\n"+editing.draft : picker?.draft();
      if(text) {
        const pending=drafts.get(editor)||new Map<string,string>();
        pending.set(draftKey,[pending.get(draftKey),text].filter(Boolean).join("\n\n"));
        drafts.set(editor,pending);
        new obsidian.Notice("编辑中断，草稿暂留在本窗口的源码预览中。");
      }
    }
    disposeHover?.();
    alive=false;revision++;root.remove();
  };
}
