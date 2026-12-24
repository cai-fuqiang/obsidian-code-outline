import type { LinkedEntry } from "./ranges";

// Only the rail is indented. Keep the actual depth for cards and accessibility.
const maxLevels=4;

export function annotationTree(code:HTMLElement,children:LinkedEntry[],headers:Map<string,HTMLButtonElement>){
  const levels=children.reduce((max,e)=>Math.max(max,Math.min(e.ancestors.length,maxLevels)),1);
  if(levels===1)return;
  code.classList.add("co-branching");
  code.style.setProperty("--co-levels",String(levels));

  const entries=new Map(children.map(e=>[e.id,e]));
  const chips=new Map<string,HTMLElement>();
  const direct=new Map<string,HTMLElement[]>();
  const links:{parent:HTMLElement;child:HTMLElement;line:HTMLElement}[]=[];
  for(const entry of children){
    const chip=headers.get(entry.id)!.parentElement!;
    const depth=entry.ancestors.length;
    chips.set(entry.id,chip);
    chip.dataset.depth=String(depth);
    const rail=chip.createSpan({cls:"co-branch",attr:{"aria-hidden":"true"}});
    rail.style.setProperty("--co-level",String(Math.min(maxLevels,depth)));
    const parentId=entry.ancestors[depth-1];
    // An intermediate definition can live in another file. Never invent an edge.
    const parent=headers.get(parentId)?.parentElement;
    if(!parent)continue;
    const siblings=direct.get(parentId) || [];
    siblings.push(chip);
    direct.set(parentId,siblings);
    const line=rail.createSpan({cls:"co-branch-link"});
    line.dataset.parent=parentId;
    if(depth>maxLevels)line.classList.add("co-branch-deep");
    links.push({parent,child:chip,line});
  }

  // Measure all centers before writing. Relative distances survive scrolling,
  // wrapped notes, and parents that appear after their children in source order.
  function layout(){
    if(code.classList.contains("co-hide-annotations"))return;
    const centers=new Map<HTMLElement,number>();
    for(const chip of chips.values()){
      if(chip.hidden)continue;
      const rect=chip.getBoundingClientRect();
      centers.set(chip,rect.top+rect.height/2);
    }
    for(const {parent,child,line} of links){
      const from=centers.get(parent),to=centers.get(child);
      line.hidden=from===undefined || to===undefined;
      if(from===undefined || to===undefined)continue;
      line.classList.toggle("co-branch-reverse",from>to);
      line.style.height=Math.abs(to-from)+"px";
    }
  }
  const Observer=code.ownerDocument.defaultView?.ResizeObserver;
  const observer=Observer && new Observer(layout);
  if(observer){
    observer.observe(code);
    for(const chip of chips.values())observer.observe(chip);
    for(const el of code.querySelectorAll(".co-annotations,.co-selection,.co-line-note"))observer.observe(el);
  }

  const marked:HTMLElement[]=[];
  function highlight(id?:string){
    for(const chip of marked)chip.classList.remove("co-branch-ancestor","co-branch-child");
    marked.length=0;
    const entry=id && entries.get(id);
    if(!entry)return;
    for(const ancestor of entry.ancestors){
      const chip=chips.get(ancestor);
      if(chip){chip.classList.add("co-branch-ancestor");marked.push(chip);}
    }
    for(const chip of direct.get(entry.id) || []){
      chip.classList.add("co-branch-child");marked.push(chip);
    }
  }
  return {layout,highlight,dispose:()=>observer?.disconnect()};
}

export type AnnotationTree=ReturnType<typeof annotationTree>;
