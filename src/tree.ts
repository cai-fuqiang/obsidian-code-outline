import {pendingTrait} from "./trait-record";
import {analysisNode,verifyOwnership,type OwnershipCheck} from "./ownership";
import {declaration} from "./declarations";
import { blockIdLines, nodeText, scanNote, parseScanned, FORMAT_MARKER, blockedAt, Marker, Entry, width } from "./formats";
import { rowsFor } from "./outline";
import { rankOwners, rangeKey, contains, label, RangeDraft, sameFile, sections } from "./ranges";
import type { FormValue, ParentOption } from "./modal";

export type Placement = {at:"auto"|"first"|"last"|"before"|"after";ref?:string};
export type Move = {type:"up"|"down"|"first"|"last"|"indent"|"outdent"|"before"|"after"|"inside";target?:string;cross?:boolean};
type Change = { from: number; to: number; insert: string };
type Line = { from: number; to: number; text: string };
type Node = {
  block: string;
  entry: Entry;
  parent?: Node;
  depth: number;
  firstChild?: Node;
  end: number;
  index: number;
  count: number;
};

function heading(title:string) {
  if (!title.trim() || /[\r\n]/.test(title)) throw Error("请输入单行大纲标题。");
  return "## "+title.trim();
}

function outlineHeader(value:FormValue) {
  return FORMAT_MARKER+"\n"+heading(value.outlineTitle?.trim() || value.title)+"\n";
}

export function retab(text: string, old: string, next: string): string {
  if (old === next) return text;
  return text.split("\n").map(line => {
    if (!line) return "";
    if (!line.startsWith(old)) throw Error("缩进不一致，请先在源码模式整理这段列表。");
    return next + line.slice(old.length);
  }).join("\n");
}

/** The editor and mutation code share exactly the same contiguous-list boundaries. */
export class OutlineTree {
  readonly nodes: Node[] = [];
  readonly byId = new Map<string, Node>();

  readonly markers: Marker[];
  private unsafe = new Set<string>();

  constructor(readonly text: string,readonly manual:ReadonlySet<string>=new Set()) {
    const note=scanNote(text);
    this.markers=note.markers;
    for (const row of rowsFor(parseScanned(note))) {
      if (row.entry.unsafeMetadata) this.unsafe.add(row.block);
      const parent = row.parent ? this.byId.get(row.parent) : undefined;
      const n: Node = {block:row.block,entry:row.entry, parent, depth:row.depth, index:this.nodes.length, end:row.entry.to, count:0};
      this.nodes.push(n);
      this.byId.set(row.entry.id,n);
      if (parent) parent.firstChild ??= n;
    }
    for (let i = this.nodes.length - 1; i >= 0; i--) {
      const n = this.nodes[i];
      if (n.parent) {
        n.parent.end = Math.max(n.parent.end,n.end);
        n.parent.count += n.count + 1;
      }
    }
  }

  blocked(pos:number) {
    return blockedAt(this.markers,pos);
  }

  private duplicateBlocks?:Map<string,string>;
  private duplicates(){
    if(this.duplicateBlocks)return this.duplicateBlocks;
    const result=new Map<string,string>();
    for(const [id,lines] of blockIdLines(this.text)){
      const node=this.byId.get(id);
      if(node&&lines.length>1){
        const issue="#^"+id+" · 第 "+lines.join("、")+" 行";
        const old=result.get(node.block);
        result.set(node.block,old?old+"，"+issue:issue);
      }
    }
    return this.duplicateBlocks=result;
  }

  private writable(n:Node,path="") {
    const duplicate=this.duplicates().get(n.block);
    if(duplicate)throw Error("重复块 ID · "+path+duplicate+"，请先在源码模式核对。");
    if (this.byId.get(n.entry.id)!==n || this.unsafe.has(n.block))
      throw Error("节点元数据无法安全写回，请在 Markdown 源码模式检查格式。");
  }

  formatReport() {
    const roots=new Set(this.nodes.filter(n=>n.entry.id===n.block).map(n=>n.entry.from));
    const explicit=this.markers.filter(m=>m.supported && m.first!==undefined && roots.has(m.first)).length;
    const total=new Set(this.nodes.map(n=>n.block)).size;
    const lines=["Format 1 大纲 "+total+" 个，其中未标记 "+Math.max(0,total-explicit)+" 个。"];
    for (const m of this.markers) {
      if(!m.supported) lines.push("第 "+m.line+" 行 · "+(m.version?"不支持格式 "+m.version:"格式标记异常")+"，插件已禁止写入。");
      else if(m.first===undefined || !roots.has(m.first)) lines.push("第 "+m.line+" 行 · 格式标记后没有可识别的大纲。");
    }
    for(const issue of this.duplicates().values())lines.push("重复块 ID · "+issue+"，已停止该大纲的结构化编辑。");
    if (this.unsafe.size) lines.push(this.unsafe.size+" 个大纲存在无法安全写回的元数据。");
    return lines.join("\n");
  }

  // An edit in a neighboring block must not change the text or boundaries
  // of any protected list (including a version that uses unfamiliar syntax).
  verifyProtected(next:OutlineTree,check:OwnershipCheck={}) {
    const frozen=(tree:OutlineTree)=>tree.markers.filter(m=>!m.supported).map(m=>tree.text.slice(m.from,m.to));
    const before=frozen(this), after=frozen(next);
    if(!check.intermediate)verifyOwnership(this,next,check);
    if(before.length!==after.length || before.some((text,i)=>text!==after[i]))
      throw Error("操作会影响未知格式的大纲，已取消。");
  }

  verifyClassMembers(next:OutlineTree,id:string,value?:FormValue){
    const added=new Map<string,string>();
    if(!value?.classMembers?.length)return added;
    const root=next.byId.get(id)?.entry;
    if(!root||root.kind!==value.kind||!["class","trait","impl"].includes(root.kind??"")||rangeKey(root.ref)!==rangeKey(value.ref)||root.unsafeMetadata||!/\.rs$/i.test(root.ref.path))
      throw Error("请重新核对 Rust class 的源码范围。");
    const check=(childId:string,parentId:string,ref:Entry["ref"])=>{
      const child=next.byId.get(childId);
      if(this.byId.has(childId)||added.has(childId)||child?.parent?.entry.id!==parentId||
         child.entry.unsafeMetadata||child.entry.ref.url!==ref.url||!contains(child.parent.entry.ref,ref))
        throw Error("成员的源码范围或归属有误，已取消拆分。");
      added.set(childId,parentId);
      return child.entry;
    };
    for(const member of value.classMembers){
      const entry=check(member.id,id,member.ref);
      if(entry.kind!==member.kind||entry.rustMethod!==member.method?.qualified||entry.title!==member.title||declaration(entry)?.name!==member.declaration?.name)
        throw Error("成员无法安全写入，请核对拆分预览。");
      for(const field of member.fields||[]){
        const child=check(field.id,member.id,field.ref);
        if(declaration(child)?.field!==field.field||child.fieldType!==(field.fieldType||undefined))
          throw Error("字段无法安全写入，请核对拆分预览。");
      }
    }
    return added;
  }

  rankParents(candidates:Node[]){
    return rankOwners(candidates.map(n=>n.entry),e=>{
      const ids:string[]=[];
      for(let p=this.byId.get(e.id)?.parent;p;p=p.parent)ids.push(p.entry.id);
      return ids;
    });
  }

  parents(exclude?: Node, block = exclude?.block): ParentOption[] {
    const names: string[] = [];
    const result: ParentOption[] = [];
    for (const n of this.nodes) {
      if (block && block !== n.block) continue;
      if (exclude && n.index >= exclude.index && n.index <= exclude.index + exclude.count) continue;
      names.length = n.depth;
      names.push(n.entry.title);
      const {id,title,ref} = n.entry;
      result.push({id,title,ref,parentId:n.parent?.entry.id || "",depth:n.depth,path:names.join(" › ")});
    }
    return result;
  }

  private root(n: Node): Node {
    while (n.parent) n = n.parent;
    return n;
  }

  private childIndent(parent: Node): string {
    const indent = parent.entry.indent;
    if (parent.firstChild) return parent.firstChild.entry.indent;
    const unit = parent.parent && indent.startsWith(parent.parent.entry.indent)
      ? indent.slice(parent.parent.entry.indent.length) : indent.includes("\t") ? "\t" : "  ";
    return indent + unit;
  }

  // Protect ordinary Markdown (e.g. a task list, nested fence, or continuation)
  // that follows a node but was deliberately not included by the parser.
  private checkBoundary(n: Node) {
    const next = this.text.slice(n.end).match(/^\n(?:[ \t]*\n)*([ \t]*)\S/);
    if (next && width(next[1]) > width(n.entry.indent))
      throw Error("这个节点后有混排的缩进内容。请先在源码模式确认范围，以免误移或误删。");
  }

  private siblings(block:string,parent?:Node,exclude?:Node) {
    return this.nodes.filter(n=>n.block===block && n.parent===parent && n!==exclude);
  }

  private comparable(parent:Node,value:Pick<FormValue,"ref"|"kind">) {
    return value.kind!=="function" && sameFile(parent.entry.ref,value.ref);
  }

  // All positions are gaps between complete sibling subtrees. A gap after
  // the final line is represented by end + 1, even at EOF.
  private gap(block:string,parent:Node|undefined,value:FormValue,exclude?:Node) {
    const siblings=this.siblings(block,parent,exclude);
    const choice=value.placement;
    if (choice?.at==="before" || choice?.at==="after") {
      const ref=siblings.find(s=>s.entry.id===choice.ref);
      if(!ref) throw Error("参考节点已变化，请重新选择同级节点。");
      return choice.at==="before" ? ref.entry.from : ref.end+1;
    }
    if (!siblings.length) {
      if (parent) return parent.entry.to+1;
      return exclude!.entry.from;
    }
    if(choice?.at==="first") return siblings[0].entry.from;
    if(parent && this.comparable(parent,value) &&
       (choice?.at==="auto" || (!choice && !this.manual.has(parent.entry.id)))) {
      const next=siblings.find(s=>this.comparable(parent,s.entry) && s.entry.ref.start>value.ref.start);
      if(next) return next.entry.from;
    }
    return siblings[siblings.length-1].end+1;
  }

  private checkGap(block:string,gap:number) {
    const before=this.nodes.find(n=>n.end+1===gap && n.block===block);
    if(before)this.checkBoundary(before);
  }

  private insertAt(gap:number,text:string):Change {
    if(gap>this.text.length) return {from:gap-1,to:gap-1,insert:"\n"+text};
    return {from:gap,to:gap,insert:text+"\n"};
  }

  private relocate(n:Node,parent:Node|undefined,gap:number,content:string):Change[] {
    this.checkBoundary(n);
    if(parent) this.checkBoundary(parent);
    this.checkGap(n.block,gap);
    const start=n.entry.from,end=n.end;
    const indent=parent ? this.childIndent(parent) : this.root(n).entry.indent;
    const moved=retab(content,n.entry.indent,indent);
    if(gap===start || gap===end+1) return [{from:start,to:end,insert:moved}];
    if(gap<start) return [{from:gap,to:end,insert:moved+"\n"+this.text.slice(gap,start-1)}];
    if(gap>end+1) return [{from:start,to:gap-1,insert:this.text.slice(end+1,gap-1)+"\n"+moved}];
    throw Error("不能把节点移入自己的子树。");
  }

  move(n:Node,action:Move) {
    this.writable(n);
    const siblings=this.siblings(n.block,n.parent);
    const i=siblings.indexOf(n);
    let parent=n.parent, position:Placement;
    switch (action.type) {
      case "up": case "down": {
        const ref=siblings[i+(action.type==="up"?-1:1)];
        if (!ref) return;
        position={at:action.type==="up"?"before":"after",ref:ref.entry.id};
        break;
      }
      case "first": case "last": position={at:action.type}; break;
      case "indent":
        if(!i) return;
        parent=siblings[i-1];position={at:"last"};break;
      case "outdent":
        if(!parent) return;
        position={at:"after",ref:parent.entry.id};parent=parent.parent;break;
      default: {
        const target=this.byId.get(action.target || "");
        if(!target || target.block!==n.block) throw Error("只能在同一大纲内移动节点。");
        if(target.index>=n.index && target.index<=n.index+n.count)
          throw Error("不能移到自身或后代节点。");
        parent=action.type==="inside"?target:target.parent;
        if(!action.cross && parent!==n.parent) throw Error("跨层级拖动时请按住 Shift。");
        position=action.type==="inside"?{at:"last"}:{at:action.type,ref:target.entry.id};
      }
    }
    const parentId=parent?.entry.id||"";
    const gap=this.gap(n.block,parent,{...n.entry,parentId,placement:position},n);
    if(parent===n.parent && (gap===n.entry.from || gap===n.end+1)) return;
    return {parentId,changes:this.relocate(n,parent,gap,this.text.slice(n.entry.from,n.end))};
  }

  sortChildren(parent:Node):Change[] {
    this.writable(parent);
    const slots=this.siblings(parent.block,parent).filter(n=>this.comparable(parent,n.entry));
    const ordered=[...slots].sort((a,b)=>a.entry.ref.start-b.entry.ref.start);
    const changes:Change[]=[];
    slots.forEach((slot,i)=>{
      const src=ordered[i];
      if(src===slot)return;
      this.checkBoundary(slot);
      changes.push({from:slot.entry.from,to:slot.end,
        insert:retab(this.text.slice(src.entry.from,src.end),src.entry.indent,slot.entry.indent)});
    });
    return changes;
  }

  private removeRange(n: Node): Change {
    const last = this.nodes[n.index+n.count+1]?.block!==n.block;
    const marker = last && n.block===n.entry.id && this.markers.find(m=>m.supported && m.first===n.entry.from);
    const start = marker ? marker.from : n.entry.from, end = n.end;
    if (this.text[end] === "\n") return {from:start, to:end+1, insert:""};
    return {from:Math.max(0,start-1),to:end,insert:""};
  }

  private target(id: string): Node | undefined {
    if (!id) return undefined;
    const node = this.byId.get(id);
    if (!node) throw Error("找不到选中的父节点，请重新选择。");
    return node;
  }

  renameOutline(n:Node,title:string):Change[] {
    this.writable(n);
    if (n.block!==n.entry.id) throw Error("大纲首项已变化，请重新选择。");
    const marker=this.markers.find(m=>m.first===n.entry.from);
    const line=heading(title);
    if (marker?.heading) {
      const {from,to}=marker.heading;
      return [{from,to,insert:line}];
    }
    const from=n.entry.from;
    return [{from,to:from,insert:(marker?"":FORMAT_MARKER+"\n")+line+"\n"}];
  }

  splitOutlineIssue(n:Node) {
    if (declaration(n.entry)?.field) return "字段须保留在所属结构体下，请选择整个结构体。";
    if (n.block===n.entry.id && this.nodes[n.index+n.count+1]?.block!==n.block)
      return "这个节点已经是独立大纲的唯一根节点。";
  }

  splitOutline(id:string,title:string):Change[] {
    const {root,text,remove}=this.exportSubtree(id);
    const issue=this.splitOutlineIssue(root);
    if (issue) throw Error(issue);
    const last=this.siblings(root.block).at(-1)!;
    this.checkBoundary(last);
    const moved=retab(text,root.entry.indent,"");
    const right=this.text[last.end+1] && this.text[last.end+1]!=="\n" ? "\n" : "";
    const outline=FORMAT_MARKER+"\n"+heading(title.trim() || root.entry.title)+"\n"+moved+right;
    // A trailing subtree already occupies the destination, including at EOF.
    if (root.end===last.end)
      return [{from:root.entry.from,to:last.end,insert:"\n"+outline}];
    return [remove,{from:last.end,to:last.end,insert:"\n\n"+outline}];
  }

  // Wrap whole sibling subtrees in their existing order in one undo step.
  // Never reconstruct their Markdown, annotations, IDs or extension metadata.
  wrap(value:FormValue,id:string,confirmed:string[]):Change[] {
    const parent=this.target(value.parentId);
    if(!parent||value.placement)throw Error("包裹已有节点时请保留原位置。");
    this.writable(parent);
    const siblings=this.siblings(parent.block,parent);
    const children=siblings.filter(n=>contains(value.ref,n.entry.ref));
    const first=children[0];
    if(!first||children.length!==confirmed.length||children.some((n,i)=>n.entry.id!==confirmed[i]))
      throw Error("包含的子节点已变化，请重新选取。");
    const indent=first.entry.indent;
    const nested=indent+(indent.slice(parent.entry.indent.length)||"  ");
    const parts=[nodeText(value,id,indent)];
    for(const [i,n] of children.entries()){
      if(!analysisNode(n.entry)||contains(n.entry.ref,value.ref))
        throw Error("请保留原定义、字段和同范围节点的归属。");
      if(i&&this.text.slice(children[i-1].end,n.entry.from)!=="\n")
        throw Error("要包裹的子节点不连续，请先整理顺序。");
      this.checkBoundary(n);
      parts.push(retab(this.text.slice(n.entry.from,n.end),n.entry.indent,nested));
    }
    return [{from:first.entry.from,to:children.at(-1)!.end,insert:parts.join("\n")}];
  }

  add(value: FormValue, id: string, line: Line, anchor?: Node, separate = false): Change[] {
    if (anchor) this.writable(anchor);
    else if(this.blocked(line.from)) throw Error("当前位置受大纲格式标记保护，请在大纲外添加源码。");
    if (separate) {
      const last = anchor && this.nodes.filter(n => n.block === anchor.block).at(-1);
      const blank = !last && !line.text.trim();
      const from = last?.end ?? (blank ? line.from : line.to);
      const to = last?.end ?? line.to;
      const before = this.text.slice(0,from), after = this.text.slice(to);
      const left = !before || before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
      const right = after.startsWith("\n\n") ? "" : after.startsWith("\n") ? "\n" : "\n\n";
      return [{from,to,insert:left + outlineHeader(value) + nodeText(value,id,"") + right}];
    }
    const parent = this.target(value.parentId);
    if (parent) this.writable(parent);
    const adjacent = this.nodes.find(n=>(!line.text.trim() && n.entry.to+1===line.from) || n.entry.from===line.to+1);
    const context=anchor || adjacent;
    if (parent && context && parent.block!==context.block) throw Error("请选择同一大纲内的父节点。");
    if (parent || anchor || (adjacent && value.placement)) {
      const root=parent || this.root(context!);
      this.writable(root);
      const linkedSibling=parent && anchor?.parent===parent && !this.manual.has(parent.entry.id) && !this.comparable(parent,value);
      const gap=anchor && !value.placement && (!parent || linkedSibling)
        ? (linkedSibling?anchor:root).end+1 : this.gap(root.block,parent,value);
      this.checkGap(root.block,gap);
      const indent=parent?this.childIndent(parent):root.entry.indent;
      return [this.insertAt(gap,nodeText(value,id,indent))];
    }
    const blank = !line.text.trim();
    if (adjacent) this.writable(adjacent);
    const prefix = adjacent ? "" : outlineHeader(value);
    return [{from:blank ? line.from : line.to, to:line.to, insert:(blank ? "" : "\n") + prefix + nodeText(value,id,"")}];
  }

  split(n: Node, draft: RangeDraft, allocate: () => string) {
    this.writable(n);
    this.checkBoundary(n);
    const e = n.entry;
    if(e.kind&&["function","class","trait","impl","global","macro","struct"].includes(e.kind))throw Error("完整定义不能拆分，请在其内部新建逻辑块。");
    const parts = sections(e.ref,draft.ref).map(ref => ({
      ref, id:ref.url === draft.ref.url ? e.id : allocate(), children:[] as string[],
    }));
    const selected = parts.find(p => p.id === e.id)!;
    const parents = new Map<string,string>();
    for (const part of parts) parents.set(part.id,n.parent?.entry.id || "");
    for (let i = n.index + 1; i <= n.index + n.count;) {
      const child = this.nodes[i];
      const {ref,id,title} = child.entry;
      // A call target may point to a different file or function. Keep these
      // logical relationships with the original ID, never infer them by line alone.
      const part = contains(e.ref,ref) ? parts.find(p => contains(p.ref,ref)) : selected;
      if (!part) throw Error("切点穿过子节点「" + title + "」" + label(ref) + "，请调整选区。");
      parents.set(id,part.id);
      part.children.push(this.text.slice(child.entry.from,child.end));
      i += child.count + 1;
    }
    const original = this.text.slice(e.from,e.to);
    const texts = parts.map(part => {
      const {id,ref} = part;
      const lineNotes = new Map([...e.lineNotes].filter(([line]) => ref.start <= line && line <= ref.end));
      const value: FormValue = part === selected
        ? {...e,ref,title:draft.title,note:draft.note,lineNotes,parentId:parents.get(id)!}
        : {ref,title:label(ref),note:"",detail:"",lineNotes,parentId:parents.get(id)!};
      const header = part === selected ? nodeText(value,id,e.indent,original,e) : nodeText(value,id,e.indent);
      return [header,...part.children].join("\n");
    });
    return {changes:[{from:e.from,to:n.end,insert:texts.join("\n")}],parents};
  }

  edit(n: Node, value: FormValue): Change[] {
    const changes=this.editNode(n,value);
    if(value.kind==="trait"||value.kind==="impl")for(const name of value.newTraits??[]){
      changes.push({from:this.text.length,to:this.text.length,insert:"\n\n"+pendingTrait(name,n.entry.id,value.ref.url,value.kind)});
    }
    return changes;
  }
  private editNode(n: Node, value: FormValue): Change[] {
    this.writable(n);
    const parent = this.target(value.parentId), e = n.entry;
    if (parent && parent.block !== n.block) throw Error("请选择同一大纲内的父节点。");
    if (parent && parent.index >= n.index && parent.index <= n.index + n.count)
      throw Error("不能将节点移到自身或其子节点下。");
    const updated = nodeText(value,e.id,e.indent,this.text.slice(e.from,e.to),e,this.childIndent(n));
    const changes:Change[]=[{from:e.from,to:e.to,insert:updated}];
    if(value.ref.url!==e.ref.url&&declaration(e)?.field===""){
      for(const child of this.nodes.slice(n.index+1,n.index+n.count+1)){
        if(child.parent!==n)continue;
        const field=child.entry,d=declaration(field);
        if(!d?.field||contains(value.ref,field.ref))continue;
        if(field.ref.url!==e.ref.url)
          throw Error("新范围不包含字段「"+field.title+"」"+label(field.ref)+"，请先核对字段行号。");
        // Fields without their own line numbers inherit the structure range.
        const ref=value.ref;
        const draft={...field,ref,parentId:e.id,declaration:{name:d.name,field:d.field,root:ref,ref}};
        changes.push({from:field.from,to:field.to,insert:nodeText(draft,field.id,field.indent,this.text.slice(field.from,field.to),field)});
      }
    }
    if (parent===n.parent && !value.placement) return changes;
    if(changes.length>1)throw Error("请先保存声明范围，再移动节点。");
    const gap=!parent && !value.placement ? this.root(n).end+1 : this.gap(n.block,parent,value,n);
    return this.relocate(n,parent,gap,updated+this.text.slice(e.to,n.end));
  }

  /** The transfer planner works on the exact Markdown, not serialized nodes. */
  exportSubtree(id:string,path="") {
    const n=this.target(id);
    if(!n)throw Error("请选择源码节点。");
    this.writable(n,path);
    this.checkBoundary(n);
    if(this.text.includes("\r"))throw Error("源笔记包含 CRLF，请先转换为 LF 再转移子树。");
    const nodes=this.nodes.slice(n.index,n.index+n.count+1);
    for(const child of nodes)this.writable(child);
    return {root:n,nodes,text:this.text.slice(n.entry.from,n.end),remove:this.removeRange(n)};
  }

  insertSubtree(content:string,indent:string,title:string,anchorId?:string,asChild=false):{change:Change;parentId:string} {
    if(this.text.includes("\r"))throw Error("目标笔记包含 CRLF，请先转换为 LF 再转移子树。");
    const anchor=this.target(anchorId||"");
    if(anchor) {
      this.writable(anchor);
      if(asChild) {
        this.checkBoundary(anchor);
        const gap=anchor.end+1;
        this.checkGap(anchor.block,gap);
        return {change:this.insertAt(gap,retab(content,indent,this.childIndent(anchor))),parentId:anchor.entry.id};
      }
      const root=this.root(anchor);
      const sibling=this.siblings(root.block,undefined).at(-1)!;
      this.writable(sibling);this.checkBoundary(sibling);
      const gap=sibling.end+1;
      this.checkGap(root.block,gap);
      return {change:this.insertAt(gap,retab(content,indent,root.entry.indent)),parentId:""};
    }
    const moved=retab(content,indent,"");
    const prefix=!this.text||this.text.endsWith("\n\n")?"":this.text.endsWith("\n")?"\n":"\n\n";
    return {change:{from:this.text.length,to:this.text.length,insert:prefix+FORMAT_MARKER+"\n"+heading(title)+"\n"+moved+"\n"},parentId:""};
  }

  remove(n: Node, subtree: boolean): Change[] {
    this.writable(n);
    this.checkBoundary(n);
    if (subtree || !n.firstChild) return [this.removeRange(n)];
    const promoted = this.text.slice(n.firstChild.entry.from,n.end);
    return [{from:n.entry.from,to:n.end,insert:retab(promoted,n.firstChild.entry.indent,n.entry.indent)}];
  }
}

