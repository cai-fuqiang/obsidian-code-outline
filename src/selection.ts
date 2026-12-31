import {ask} from "./reading-ui-parts";
import {analysisNode,fragmentKind} from "./ownership";
import {rustSuggestion} from "./rust-class";
import {shortRustTitle,shortRustTitles} from "./rust-titles";
import {definitionName,symbolName,type SymbolRelation} from "./symbols";
import {hasDispatch} from "./relations";
import {proseEditor} from "./field-access";
import {hasDeclaration} from "./declarations";
import { statusLabel, styleStatus } from "./analysis-state";
import { annotationTree } from "./annotation-tree";
import {noteRenderer} from "./note-renderer";
import {withDefinition} from "./annotation-definitions";
import { inlineNote } from "./inline-note";
import { Kind, kinds, kindSelector, kindStyle } from "./kinds";
import { callName, flowAt, supportsStructure } from "./structure";
import { Menu, Notice, setIcon } from "obsidian";
import { appendRange, segmentedRange, contains, includesLine, label, parentChoices, relation, RangeActions, RangeMode, sections, fileRange, sameFile } from "./ranges";
import type { Ref } from "./source";

function button(el:HTMLElement, text:string, run:()=>void, cls=""): HTMLButtonElement {
  const b = el.createEl("button",{cls,text,type:"button"});
  b.onclick = event => { event.stopPropagation(); run(); };
  return b;
}

// Keep focus and keyboard bindings local to this preview, including in pop-out windows.
export function selectionPanel(root:HTMLElement, code:HTMLElement, lines:string[], tools:RangeActions,
  beginNote:(line:number)=>void, rows:Map<number,HTMLElement>) {
  const panel = root.createDiv({cls:"co-selection"});
  panel.tabIndex = -1;
  const source = tools.entry;
  let selection: Ref | undefined;
  let anchor = 0;
  let editing = false;
  let adjustment:{title:string;note:string}|undefined;
  let initialTop = 0;
  function showPanel() {
    const bottom = panel.getBoundingClientRect().bottom - code.getBoundingClientRect().bottom;
    if (bottom > 0) code.scrollTop += bottom + 6;
    const top = code.getBoundingClientRect().top - panel.getBoundingClientRect().top;
    if (top > 0) code.scrollTop -= top;
  }
  let adding=false;
  let prior:Ref|undefined;
  let painted:Ref|undefined;
  function highlight(next?:Ref){
    const update=(ref:Ref|undefined,active:boolean,skip?:Ref)=>{
      if(!ref)return;
      for(const part of ref.ranges??[ref])for(let n=part.start;n<=part.end;n++){
        if(skip&&includesLine(skip,n))continue;
        const row=rows.get(n);
        row?.classList.toggle("co-picked",active);
        row?.querySelector(".co-preview-number")?.setAttribute("aria-pressed",String(active));
      }
    };
    update(painted,false,next);
    update(next,true,painted);
    painted=next;
  }
  const dragRange=(a:number,b:number,append:boolean)=>{
    const part=fileRange(source.ref,Math.min(a,b),Math.max(a,b));
    return append&&selection?appendRange(selection,part):part;
  };
  const paint=(a:number,b:number,append=false)=>highlight(dragRange(a,b,append||adding));
  function reset() {
    if (selection) code.scrollTop = initialTop;
    selection = undefined;
    adjustment=undefined;
    editing = false;
    panel.replaceChildren();
    adding=false;prior=undefined;highlight();
  }
  function annotate() {
    if (!selection || relation(source.ref,selection)!=="inside") return;
    const line = selection.start;
    reset();
    beginNote(line);
  }
  function typed(kind:Kind) {
    if(!selection || editing)return;
    if(selection.ranges&&kind==="class"){
      if(tools.apply({mode:"choose",ref:selection,kind,title:label(selection),note:""},true))reset();
      return;
    }
    if(selection.ranges&&kind!=="block")return;
    const area=relation(source.ref,selection);
    if(area==="overlap") {new Notice("请先选择归属，再选择节点类型。");return;}
    const mode=area==="inside"?"child":"sibling";
    if(kind==="class"&&mode==="child"){
      const parentId=parentChoices(source,tools.children,selection).id;
      if(parentId){
        if(tools.apply({mode,ref:selection,kind,parentId,title:label(selection),note:""},true))reset();
        return;
      }
    }
    if(kind==="flow" && selection.start===selection.end && supportsStructure(selection.path)) {
      const {start}=selection;
      const flow=flowAt(lines,start,selection.path);
      if(flow && rows.has(flow.end) && relation(source.ref,fileRange(source.ref,start,flow.end))===area) {
        select(start,flow.end);
        startQuick(mode,kind,flow.title,flow.end!==start);
        return;
      }
      new Notice("分支边界不确定，已保留原选区。可取消后手动选行。");
    }
    startQuick(mode,kind);
  }
  function startQuick(mode:RangeMode,initial:Kind="block",suggested="",proposed=false) {
    const ref = selection;
    if (!ref) return;
    const inside=relation(source.ref,ref)==="inside";
    if (!inside && (mode==="child" || mode==="split")) return;
    if(mode==="split"&&(ref.ranges||source.ref.ranges)){new Notice("拆分只适用于连续范围。");return;}
    if (mode==="choose") {
      if (tools.apply({mode,ref,kind:ref.ranges?(/\.rs$/i.test(ref.path)?"class":"block"):undefined,title:label(ref),note:""},true)) reset();
      return;
    }
    if(mode==="child"&&fragmentKind(initial)){
      const same=tools.children.filter(c=>contains(c.ref,ref)&&contains(ref,c.ref));
      if(same.length||contains(ref,source.ref)){
        if(same.length>1){new Notice("多个节点使用此范围，请先定位已有节点。");return;}
        tools.edit(same[0]??source);
        return;
      }
    }
    const split = mode === "split";
    if (split && ref.url === source.ref.url) {
      new Notice("请选择原区间的一部分再拆分。"); return;
    }
    editing = true;
    panel.replaceChildren();
    if (split) {
      const plan = panel.createDiv({cls:"co-split-plan"});
      for (const part of sections(source.ref,ref)) {
        plan.createSpan({text:label(part),cls:part.url === ref.url ? "co-retained" : ""});
      }
      plan.createSpan({text:"选中段保留原块 ID、详情和样式。行批注和区间内子树按行归段，其他关联留在选中段。"});
    }
    const caption = split ? "拆分" : mode === "sibling" ? "预览归档" : "子节点";
    panel.createSpan({cls:"co-range-label",text:caption + " · " + label(ref)});
    let parent: HTMLSelectElement | undefined;
    if (mode === "child") {
      const {matches,id} = parentChoices(source,tools.children,ref);
      parent = panel.createEl("select",{cls:"co-quick-parent",attr:{"aria-label":"父节点"}});
      if (!id) parent.createEl("option",{text:"多个分支重叠，请选择父节点"}).value = "";
      for (const item of [source,...matches]) {
        const path = matches.find(e=>e===item)?.path || item.title;
        parent.createEl("option",{text:path + " · " + label(item.ref)}).value=item.id;
      }
      parent.value = id;
    }
    const type=split ? undefined : kindSelector(panel,initial,"co-quick-kind");
    if(type&&ref.ranges)for(const option of [...type.options]){
      if(!["","block","class"].includes(option.value))option.remove();
    }
    if(type&&!/\.rs$/i.test(ref.path))type.querySelectorAll('option[value="class"],option[value="trait"],option[value="impl"]').forEach(el=>el.remove());
    const title = panel.createEl("input",{type:"text",cls:"co-quick-title",attr:{"aria-label":"节点标题"}});
    title.placeholder = "标题（默认 " + label(ref) + "）";
    const updateTitle=()=>{
      title.title=title.value;
      title.classList.toggle("co-qualified",title.value.includes("::"));
    };
    title.oninput=updateTitle;
    if (split) title.value = source.title;
    if (type) {
      let previous="";
      const suggest=()=>{
        if(title.value && title.value!==previous)return;
        const rust=type.value&&rustSuggestion(lines,ref,type.value as Kind);
        if(rust){title.value=previous=rust;return;}
        if(type.value==="macro"||type.value==="global"){
          previous=definitionName(type.value,lines.slice(ref.start-1,ref.end))||"";
          title.value=previous;
          return;
        }
        if(type.value==="struct"){
          previous=/\b(?:struct|class|enum|union|interface)\s+([A-Za-z_]\w*)/.exec(lines[ref.start-1])?.[1]||"";
          title.value=previous;
          return;
        }
        const name=(type.value==="call"||type.value==="function") && callName(lines,ref.start,ref.end,ref.path);
        previous=name ? name+"()" : type.value==="flow" ?
          suggested || lines[ref.start-1].trim().replace(/\s*\{\s*$/,"").slice(0,150) : "";
        title.value=previous;
      };
      type.onchange=()=>{suggest();updateTitle();};suggest();
    }
    button(panel,"取首行",() => {
      title.value = lines[ref.start-1].trim().slice(0,120);
      updateTitle();
      note.focus({preventScroll:true});
    });
    const note = panel.createEl("input",{type:"text",cls:"co-quick-note",attr:{"aria-label":"简注"}});
    note.placeholder = "简注 · Enter 保存";
    if (split) note.value = source.note;
    if(adjustment) {
      title.value=adjustment.title;note.value=adjustment.note;adjustment=undefined;
    }
    if(proposed)button(panel,"调整选区",()=>{
      adjustment={title:title.value,note:note.value};
      editing=false;select(ref.start,ref.start);
    },"co-adjust-flow").title="回到起始行，点击新的结束行";
    const save = (more:boolean) => {
      if (parent && !parent.value) { new Notice("请选择父节点"); parent.focus(); return; }
      const kind=type?.value as Kind || undefined;
      const draft={lines,mode,kind,ref,parentId:parent?.value,title:title.value.trim() || label(ref),note:note.value.trim()};
      const apply=(wrap?:string[])=>{if(tools.apply({...draft,wrap},more))reset();};
      if(parent&&fragmentKind(kind)){
        panel.oninput=()=>panel.querySelector(".co-round-ask")?.remove();
        const covered=tools.children.filter(c=>c.ancestors.at(-1)===parent.value&&contains(ref,c.ref));
        if(covered.length){
          if(covered.some(c=>!analysisNode(c))){new Notice("选区包含定义或字段，请保留其原有归属。");return;}
          ask(panel,"将以下节点及其子树移入新节点："+covered.map(c=>c.title+" "+label(c.ref)).join("、"),
            "确认包裹",()=>apply(covered.map(c=>c.id)));
          showPanel();
          return;
        }
      }
      apply();
    };
    if (!split) button(panel,"更多",()=>save(true),"co-quick-more");
    button(panel,"取消",reset);
    button(panel,split ? "确认拆分" : "保存",()=>save(false),"co-quick-save");
    updateTitle();
    title.focus({preventScroll:true});
    title.select();
    showPanel();
  }
  // Expand in the scroll container so a menu on the last line cannot be clipped.
  function group(title:string,cls:string){
    const toggle=button(panel,title+" ▾",()=>{
      const opening=choices.hidden;
      for(const other of panel.querySelectorAll<HTMLButtonElement>(".co-group-button[aria-expanded=true]")){
        other.setAttribute("aria-expanded","false");
        (other.nextElementSibling as HTMLElement).hidden=true;
      }
      choices.hidden=!opening;
      toggle.setAttribute("aria-expanded",String(opening));
      showPanel();
    },"co-group-button "+cls);
    toggle.setAttribute("aria-expanded","false");
    const choices=panel.createDiv({cls:"co-tool-choices",attr:{role:"group","aria-label":title}});
    choices.hidden=true;
    return choices;
  }
  function select(a:number,b:number,expression?:string,append=false,extend=false) {
    if (editing) {new Notice("请先保存或取消正在编辑的节点。");return;}
    if (!rows.has(a) || !rows.has(b)) return;
    if(source.ref.ranges&&source.ref.ranges.some((r,i,parts)=>i&&parts[i-1].end+1<r.start&&
      Math.min(a,b)<r.start&&Math.max(a,b)>=r.start)){
      highlight(selection);new Notice("请在同一段内拖选，再追加其他段。");return;
    }
    anchor = a;
    if (!selection) initialTop = code.scrollTop;
    const part=fileRange(source.ref,Math.min(a,b),Math.max(a,b));
    if(!extend)prior=append||adding?selection:undefined;
    adding=false;
    display(prior?appendRange(prior,part):part,part.end,expression);
  }
  function display(ref:Ref,endLine:number,expression?:string){
    selection=ref;
    const kind=relation(source.ref,ref);
    highlight(ref);
    panel.replaceChildren();
    panel.createSpan({cls:"co-range-label",text:label(ref)});
    const add=button(panel,"追加选区",()=>{
      adding=!adding;
      add.textContent=adding?"请拖选下一段":"追加选区";
      add.setAttribute("aria-pressed",String(adding));
    },"co-append-range");
    add.title="保留当前选区，再拖选行号。也可按住 Ctrl/⌘ 拖选。";
    if(prior)button(panel,"撤回上一段",()=>{
      const previous=prior!;
      const remaining=previous.ranges?.slice(0,-1);
      prior=remaining?.length?segmentedRange(previous,remaining):undefined;
      anchor=previous.ranges?.at(-1)?.start??previous.start;
      adding=false;
      display(previous,previous.end);
    },"co-undo-range");
    if(ref.ranges&&/\.rs$/i.test(ref.path))button(panel,"Rust class · 自动拆分",()=>typed("class"),"co-class");
    for (const existing of tools.children.filter(child=>contains(child.ref,ref)&&contains(ref,child.ref))) button(panel,"已有子节点 · " + existing.title,()=>tools.locate(existing),"co-existing");
    if (kind==="inside") {
      if(!ref.ranges&&(tools.symbol||(tools.access&&!hasDeclaration(source)))){
        const matches=tools.children.filter(c=>!hasDeclaration(c)&&contains(c.ref,ref))
          .sort((a,b)=>(a.ref.end-a.ref.start)-(b.ref.end-b.ref.start));
        const target=matches[0]||source;
        let owner:HTMLSelectElement|undefined;
        if(matches.slice(1).some(e=>!contains(e.ref,target.ref)||e.ref.url===target.ref.url)){
          owner=panel.createEl("select",{attr:{"aria-label":"字段或符号访问归属"}});
          owner.createEl("option",{text:"请选择访问归属"}).value="";
          for(const e of [...matches,source])owner.createEl("option",{text:e.title+" · "+label(e.ref)}).value=e.id;
        }
        const selectedOwner=()=>{
          const entry=owner?[...matches,source].find(e=>e.id===owner.value):target;
          if(!entry)new Notice("选区对应多个节点，请先选择访问归属。");
          return entry;
        };
        if(tools.access&&!hasDeclaration(source)){
          const link=button(panel,"关联字段",()=>{
            const entry=selectedOwner();
            if(entry)tools.access!(entry,{line:ref.start,text:expression||lines.slice(ref.start-1,ref.end).join("\n")});
          },"co-link-field");
          link.title="L · "+(owner?"选择访问归属后关联":"记录到 "+target.title+" · L"+ref.start);
        }
        if(tools.symbol){
          const choices=group("关联符号","co-link-symbol");
          const name=symbolName(expression,lines[ref.start-1]);
          const link=(kind:SymbolRelation)=>{
            const entry=selectedOwner();
            if(entry)tools.symbol!(entry,{line:ref.start,name,kind});
          };
          button(choices,"宏引用",()=>link("宏引用"),"co-link-macro");
          button(choices,"变量访问",()=>link("变量读取"),"co-link-global");
          choices.createSpan({text:(owner?"请选择归属":target.title)+" · L"+ref.start+(name?" · "+name:"")});
        }
      }
      button(panel,"＋ 逻辑块",()=>typed("block"),"co-extract").title = "B / Enter · 新建子节点";
      if(!ref.ranges)button(panel,"控制流",()=>typed("flow"),"co-flow").title="F · 识别分支范围";
      if(!ref.ranges)button(panel,"函数调用",()=>typed("call"),"co-call").title="C · 记录调用点，定义可稍后关联";
      const definitions=ref.ranges?undefined:group("定义","co-define");
      for(const id of ["function","class","trait","impl","struct","macro","global"] as const){
        if(!definitions||["class","trait","impl"].includes(id)&&!/\.rs$/i.test(ref.path))continue;
        button(definitions,kinds[id].label,()=>typed(id),"co-"+id).dataset.color=kinds[id].color;
      }
    } else {
      panel.createSpan({cls:"co-context-hint",text:kind==="outside" ? "范围外 · Enter 预览归档" : "选区跨越边界，请归档或重新选行"});
    }
    if(!ref.ranges&&/\.rs$/i.test(ref.path)&&(source.kind==="class"||source.kind==="struct"))
      button(panel,"关联 Rust 成员",()=>{
        if(tools.apply({ref,rustMember:true,title:label(ref),note:"",mode:"choose"},true))reset();
      },"co-rust-select");
    if(kind==="inside")button(panel,ref.start === ref.end ? "批注" : "首行批注",annotate,"co-annotate").title = "N · 在 L" + ref.start + " 批注";
    const more=kind==="inside"?group("更多","co-selection-more"):panel;
    button(more,"按源码归档",()=>startQuick("choose"),"co-choose-parent").title="按文件和定义确定归属";
    if (kind==="inside") {
      const split = button(more,"拆分",()=>startQuick("split"),"co-split");
      split.disabled = !!ref.ranges||!!source.ref.ranges||ref.url === source.ref.url;
      split.title = "S · 将原区间分成连续的同级节点";
    }
    button(more,ref.ranges?"复制连续范围链接":"复制链接",()=>void navigator.clipboard.writeText(ref.url)
      .then(()=>new Notice("已复制 " + label(ref) + " 的永久链接"),()=>new Notice("无法访问剪贴板")),"co-copy-link");
    button(panel,"取消",reset).title = "Esc";
    const end = rows.get(endLine);
    if (end) {
      const note = end.nextElementSibling;
      (note?.classList.contains("co-line-note") ? note : end).after(panel);
    }
    panel.focus({preventScroll:true});
    showPanel();
  }
  code.oncontextmenu=e=>{
    if(!selection||editing||!(e.target instanceof code.ownerDocument.defaultView!.Element)||!e.target.closest(".co-picked .co-preview-text"))return;
    const link=panel.querySelector<HTMLButtonElement>(".co-link-field");
    if(!link)return;
    e.preventDefault();e.stopPropagation();
    const menu=new Menu();
    menu.addItem(i=>i.setTitle("关联字段…").onClick(()=>link.click()));
    const text=code.ownerDocument.getSelection()?.toString();
    if(text)menu.addItem(i=>i.setTitle("复制选中文本").onClick(()=>void navigator.clipboard.writeText(text).catch(()=>new Notice("无法访问剪贴板"))));
    menu.addItem(i=>i.setTitle("复制永久链接").onClick(()=>panel.querySelector<HTMLButtonElement>(".co-copy-link")?.click()));
    menu.showAtMouseEvent(e);
  };
  panel.onkeydown = e => {
    e.stopPropagation();
    if (e.isComposing || e.key === "Process" || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "Escape") {
      e.preventDefault();
      const open=panel.querySelector<HTMLButtonElement>(".co-group-button[aria-expanded=true]");
      if(open){open.click();open.focus();}else reset();
      return;
    }
    if (e.target instanceof code.ownerDocument.defaultView!.Element && e.target.closest("button,select")) return;
    if(!editing&&e.key.toLowerCase()==="l"){
      e.preventDefault();panel.querySelector<HTMLButtonElement>(".co-link-field")?.click();return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      if (editing) panel.querySelector<HTMLButtonElement>(".co-quick-save")?.click();
      else if (selection) {
        const kind=relation(source.ref,selection);
        if (e.shiftKey || kind==="outside") startQuick("sibling");
        else if (kind==="inside") startQuick("child");
        else new Notice("选区跨越边界，请先选择添加方式。");
      }
    } else if (!editing && /^[bfc]$/i.test(e.key)) {
      e.preventDefault();
      typed(e.key.toLowerCase()==="b"?"block":e.key.toLowerCase()==="f"?"flow":"call");
    } else if (!editing && e.key.toLowerCase() === "s") { e.preventDefault(); startQuick("split"); }
    else if (!editing && e.key.toLowerCase() === "n") { e.preventDefault(); annotate(); }
  };
  return {
    paint, reset, select, selected:()=>selection,
    snapshot:()=>selection?{ref:selection,prior,anchor,adding,initialTop}:undefined,
    resume:(state:{ref:Ref;prior?:Ref;anchor:number;adding:boolean;initialTop:number})=>{
      if(!rows.has(state.ref.start)||!rows.has(state.ref.end))return;
      prior=state.prior;anchor=state.anchor;initialTop=state.initialTop;
      display(state.ref,state.ref.end);
      if(state.adding)panel.querySelector<HTMLButtonElement>(".co-append-range")?.click();
    },
    draft:()=>{
      if(adjustment)return [adjustment.title,adjustment.note].filter(Boolean).join("\n");
      const title=panel.querySelector<HTMLInputElement>(".co-quick-title")?.value;
      const note=panel.querySelector<HTMLInputElement>(".co-quick-note")?.value;
      if (!editing || !selection || (!title && !note)) return;
      const parent=panel.querySelector<HTMLSelectElement>(".co-quick-parent")?.selectedOptions[0]?.textContent;
      return [panel.querySelector(".co-range-label")?.textContent,parent,title,note].filter(Boolean).join("\n");
    },
    click:(n:number,shift:boolean) => {
      const extend=!!selection&&!adding&&(shift||selection.start===selection.end);
      select(extend?anchor:n,n,undefined,false,extend);
    },
    busy:()=>editing,
    active:()=>!!selection,
    scrollTop:()=>selection ? initialTop : code.scrollTop,
    restore:()=>highlight(selection),
  };
}

// Use a single, line-aligned annotation column, even when ranges overlap.
export function annotationColumn(row:HTMLElement) {
  row.addClass("co-annotated");
  return row.querySelector<HTMLElement>(".co-annotations") || row.createDiv({cls:"co-annotations"});
}

// Keep every overlapping range individually accessible.
export function embedChildren(code:HTMLElement, actions:HTMLElement, tools:RangeActions,
  folded:Set<string>, busy:()=>boolean,rows:Map<number,HTMLElement>,render?:ReturnType<typeof noteRenderer>) {
  if (!tools.children.length) return;
  const linked=new Map(tools.children.map(c=>[c.id,c]));
  const labels=shortRustTitles(tools.children.map(entry=>{
    const parent=entry.ancestors.at(-1)??"";
    return {entry,parent,owner:parent===tools.entry.id?tools.entry:linked.get(parent)};
  }));
  const inlineStops:(()=>void)[]=[];
  const headers = new Map<string,HTMLButtonElement>();
  const starts = new Set<number>();
  const marked = new Map<number,string>();
  const closedByTree = (id:string) => !!tools.tree?.closed.has(id);
  const fold = (change:()=>void, expand:string[]=[]) => {
    if (busy()) {new Notice("请先完成正在编辑的内容。");return;}
    change();
    refresh();
    tools.onFold?.([...folded]);
    if (expand.length) tools.tree?.expand(expand);
  };
  const toggleRange = (id:string) => fold(()=>{
    if (!folded.delete(id) && !closedByTree(id)) folded.add(id);
  },closedByTree(id)?[id]:[]);
  const layout = button(actions,tools.inlineOnly ? "同时显示大纲" : "仅嵌入",()=>{
    if (busy()) {new Notice("请先完成正在编辑的内容。");return;}
    tools.toggleLayout();
  },"co-layout");
  layout.hidden=!!tools.reader;
  layout.title = "在源码中展示匹配的子节点，收起源码后恢复原大纲";
  layout.setAttribute("aria-pressed",String(tools.inlineOnly));
  const all = button(actions,"折叠已分析",()=>{
    const masked = tools.children.filter(c=>closedByTree(c.id)).map(c=>c.id);
    fold(()=>{
      if (folded.size || masked.length) folded.clear();
      else tools.children.forEach(child=>folded.add(child.id));
    },masked);
  },"co-compact");
  function refresh(reveal=false) {
    const isClosed = (id:string) => !reveal && (folded.has(id) || closedByTree(id));
    starts.clear();
    const covered = new Set<number>();
    for (const child of tools.children) {
      const closed = isClosed(child.id);
      const toggle = headers.get(child.id)!;
      const nested = child.ancestors.some(id=>{
        const outer=isClosed(id) && linked.get(id);
        return outer && contains(outer.ref,child.ref);
      });
      toggle.parentElement!.hidden = nested;
      toggle.parentElement!.classList.toggle("co-expanded",!closed);
      if (!nested) starts.add(child.ref.start);
      toggle.setAttribute("aria-expanded",String(!closed));
      const caption=toggle.querySelector<HTMLElement>(".co-embedded-label")!;
      caption.hidden=!closed && !!child.note;
      toggle.setAttribute("aria-description",(closed?"展开 ":"折叠 ")+label(child.ref)+(tree?"，第 "+child.ancestors.length+" 层":""));
      if (closed) for(const part of child.ref.ranges??[child.ref])for(let n=part.start;n<=part.end;n++)covered.add(n);
    }
    for (const [line,row] of rows) {
      const hide=covered.has(line) && !starts.has(line);
      if(covered.has(line) || row.classList.contains("co-folded-code")) row.classList.toggle("co-folded-code",covered.has(line));
      if(row.hidden!==hide) row.hidden=hide;
    }
    for (const note of code.querySelectorAll<HTMLElement>(".co-line-note")) note.hidden = covered.has(Number(note.dataset.line));
    all.textContent = folded.size || tools.children.some(c=>closedByTree(c.id)) ? "展开已分析" : "折叠已分析";
    tree?.layout();
  }
  const byLength = [...tools.children].sort((a,b) => (a.ref.end-a.ref.start)-(b.ref.end-b.ref.start));
  for (const child of byLength) {
    const {ref,style} = child;
    for(const part of ref.ranges??[ref])for(let n=part.start;n<=part.end;n++) {
      // Overlapping intervals share the narrow gutter. Keep every header
      // interactive, but prefer the more specific range for the line marker.
      if (marked.has(n)) continue;
      marked.set(n,style.color);
      const gutter = rows.get(n)?.querySelector<HTMLElement>(".co-line-gutter");
      if (!gutter) continue;
      const mark = button(gutter,"",()=>{
        const hits = byLength.filter(e=>includesLine(e.ref,n));
        if (hits.length===1) return tools.locate(child);
        code.querySelector(".co-overlap")?.remove();
        const pick = rows.get(n)!.createEl("select",{cls:"co-overlap",attr:{"aria-label":"定位到重叠节点"}});
        pick.createEl("option",{text:"选择节点"}).value="";
        for (const e of hits) pick.createEl("option",{text:e.path+" · "+label(e.ref)}).value=e.id;
        pick.onchange = () => {
          const target = hits.find(e=>e.id===pick.value);
          pick.remove();
          if (target) tools.locate(target);
        };
        pick.onblur = ()=>pick.remove();
        pick.focus();
      },"co-track");
      mark.dataset.color = style.color;
      mark.dataset.owner=child.id;
      mark.tabIndex = -1;
      mark.setAttribute("aria-label","定位 "+label(ref));
      mark.ondblclick = () => tools.edit(child);
    }
  }
  // On a shared line, preserve Markdown order so parents precede their children.
  for(const child of tools.children){
    const {ref,style,note}=child;
    const row=rows.get(ref.start)!;
    const chip = annotationColumn(row).createSpan({cls:"co-embedded"});
    chip.dataset.color = style.color;
    if(child.kind)chip.dataset.kind=child.kind;
    chip.dataset.node = child.id;
    if (style.icon !== "none"){
      chip.addClass("co-has-icon");
      const icon=chip.createSpan({cls:"co-embedded-icon"});
      if(style.icon===kindStyle(child.kind).icon)icon.classList.add("co-kind-icon");
      else {chip.addClass("co-custom-icon");code.addClass("co-custom-icons");}
      setIcon(icon,style.icon);
    }
    const toggle = button(chip,"",()=>toggleRange(child.id),"co-embedded-title");
    if(labels.has(child))toggle.title=child.title;
    headers.set(child.id,toggle);
    const summary=toggle.createSpan({cls:"co-embedded-summary"});
    const caption=summary.createSpan({cls:"co-embedded-label",text:label(ref)});
    const prose=child.detail&&proseEditor(child.detail).prose.trim();
    if(note || prose){
      const brief=summary.createSpan({cls:"co-embedded-note"});
      if(!note)brief.addClass("co-detail-excerpt");
      inlineNote(brief,note || prose.split("\n",1)[0],render?.openLink);
      // Links must be independently focusable, outside the fold button.
      if(brief.querySelector("a")){
        chip.addClass("co-linked-brief");
        chip.append(brief);
        toggle.setAttribute("aria-label",label(ref)+" "+brief.textContent);
        brief.onclick=e=>{
          e.stopPropagation();
          if(!(e.target as Element).closest("a"))toggleRange(child.id);
        };
        brief.ondblclick=e=>{
          if((e.target as Element).closest("a"))e.stopPropagation();
        };
      }
    }else{
      caption.textContent=labels.get(child) || child.title.trim() || label(ref);
    }
    if(note || caption.textContent!==label(ref))summary.dataset.range=label(ref);
    if(tools.status){
      const badge=button(chip,"",()=>tools.status?.(child),"co-embedded-status");
      badge.title=child.status?"修改分析状态 · "+statusLabel(child.status):"设置分析状态";
      badge.setAttribute("aria-label",badge.title+" "+label(ref));
      badge.ondblclick=e=>e.stopPropagation();
      if(child.status)styleStatus(badge,child.status);
      else setIcon(badge,"list-checks");
    }else if(child.status)styleStatus(chip.createSpan({cls:"co-embedded-status"}),child.status);
    if(prose){
      const indicator=chip.createSpan({cls:"co-embedded-info"});
      setIcon(indicator,"text");
    }
    let follow:HTMLButtonElement|undefined;
    if(child.kind==="call" && tools.follow) {
      follow=button(chip,child.target?"进入定义":hasDispatch(child.detail)?"源码关系":"关联定义",()=>tools.follow?.(child),"co-call-target");
      follow.setAttribute("aria-description",child.target || "保留调用点，单独关联定义");
      follow.ondblclick=e=>e.stopPropagation();
    }
    const actions=chip.createSpan({cls:"co-embedded-actions"});
    const locate = button(actions,"",()=>tools.locate(child));
    setIcon(locate,"list-tree");
    locate.setAttribute("aria-label","定位子节点 " + label(ref));
    const edit = button(actions,"",()=>tools.edit(child));
    setIcon(edit,"pencil");
    edit.setAttribute("aria-label","编辑子节点 " + label(ref));
    chip.ondblclick = () => tools.edit(child);
    const stop=tools.mountDefinition?.(child,chip);
    if(stop)inlineStops.push(stop);

    withDefinition(child,tools,(definition,sourcePath)=>{
      const range=label(definition.ref);
      const title=definition.title.trim()===range?"":definition.title.trim();
      const site=child.title.trim();
      const hasBrief=!!(note||prose);
      const distinct=site && site!==label(ref) && site!==title;
      chip.addClass("co-linked-call");
      const tag=toggle.createSpan({cls:"co-call-tag",text:"调用"});
      toggle.insertBefore(tag,summary);
      if(!hasBrief && title){
        // Simple mode retains the definition caption. Detailed mode can show both names.
        caption.textContent=distinct?shortRustTitle(definition)||title:labels.get(child)||title;
        summary.dataset.range=label(ref);
        if(distinct){
          caption.addClass("co-alt-caption");
          summary.createSpan({cls:"co-site-title",text:site});
        }
      }
      const row=chip.createSpan({cls:"co-definition-row"});
      row.dataset.color=definition.style.color;
      row.ondblclick=event=>event.stopPropagation();
      const info=row.createSpan({cls:"co-definition-info"});
      info.createSpan({cls:"co-definition-tag",text:"定义"});
      if(!sameFile(ref,definition.ref))
        info.createSpan({cls:"co-definition-file",text:definition.ref.path.split("/").pop()});
      info.createSpan({cls:"co-definition-range",text:range});
      const brief=definition.note || proseEditor(definition.detail).prose.trim().split("\n",1)[0];
      const body=info.createSpan({cls:"co-definition-body"});
      if(title && (hasBrief || distinct))body.createSpan({cls:"co-definition-title",text:title});
      if(brief){
        const openLink=sourcePath?noteRenderer(render?.app,sourcePath).openLink:render?.openLink;
        inlineNote(body.createSpan({cls:"co-embedded-note"}),brief,openLink);
        if(body.querySelector("a"))body.addClass("co-linked-brief");
      }
      if(definition.status)styleStatus(info.createSpan({cls:"co-embedded-status"}),definition.status);
      if(follow){
        follow.setAttribute("aria-description",[title,definition.ref.path,range].filter(Boolean).join(" · "));
        row.addClass("co-with-target");
        row.append(follow);
      }
    });
  }
  const tree=annotationTree(code,tools.children,headers);
  refresh();
  tools.controls?.(refresh,toggleRange,()=>fold(()=>folded.clear(),tools.children.filter(c=>closedByTree(c.id)).map(c=>c.id)));
  return {refresh,tree,marked,dispose:()=>inlineStops.forEach(stop=>stop())};
}
