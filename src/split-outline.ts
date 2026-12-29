import type {App} from "obsidian";
import {CodeOutlineModal} from "./modal-base";
import {label} from "./ranges";
import type {OutlineTree} from "./tree";

export type SplitContext={tree:OutlineTree;save:(id:string,title:string)=>boolean};

function splitForm(root:HTMLElement,{tree,save}:SplitContext,close:()=>void,fixedId?:string) {
  const form=root.createEl("form",{cls:"co-split-outline"});
  const headings=new Map(tree.markers.map(m=>[m.first,m.heading?.title]));
  const choices=tree.parents().map(item=>{
    const node=tree.byId.get(item.id)!;
    const first=tree.byId.get(node.block)!.entry;
    const group=headings.get(first.from)||first.title;
    const source=item.ref.path+" "+label(item.ref)+" · "+item.ref.sha.slice(0,8);
    return {node,group,source,path:item.path,issue:tree.splitOutlineIssue(node)};
  });
  const search=fixedId?undefined:form.createEl("label",{text:"搜索当前笔记"}).createEl("input",{type:"search",cls:"co-split-search"});
  const select=fixedId?undefined:form.createEl("label",{text:"选择根节点"}).createEl("select",{cls:"co-split-select"});
  const location=form.createDiv({cls:"co-parent-path"});
  const title=form.createEl("label",{text:"大纲标题"}).createEl("input",{type:"text",cls:"co-outline-input"});
  const summary=form.createDiv({cls:"co-parent-help",attr:{"aria-live":"polite"}});
  const actions=form.createDiv({cls:"co-form-actions"});
  actions.createEl("button",{type:"button",text:"取消"}).onclick=close;
  const apply=actions.createEl("button",{type:"submit",text:"拆分为独立大纲",cls:"mod-cta"});
  const selected=()=>choices.find(c=>c.node.entry.id===(fixedId||select?.value));
  const update=()=>{
    const choice=selected();
    apply.disabled=title.disabled=!choice||!!choice.issue;
    title.placeholder=choice?.node.entry.title||"默认使用节点标题";
    location.textContent=choice?choice.path+" · "+choice.source:"";
    if(!choice){summary.textContent="";return;}
    const {node,group,issue}=choice;
    const children=node.count?"及其下的 "+node.count+" 个节点":"";
    summary.textContent=issue||"将「"+node.entry.title+"」"+children+"移出「"+group+"」，在该大纲下方新建独立大纲。原有批注和块引用会保留。";
  };
  if(search&&select){
    search.placeholder="节点标题、大纲标题、源码路径或块 ID";
    search.onkeydown=event=>{if(event.key==="Enter")event.preventDefault();};
    const filter=()=>{
      const query=search.value.trim().toLowerCase();
      const matches=choices.filter(c=>[c.node.entry.title,c.group,c.source,c.node.entry.id].join(" ").toLowerCase().includes(query));
      select.empty();
      select.createEl("option",{text:matches.length?"请选择现有节点":"没有匹配的节点"}).value="";
      for(const {node,group,issue} of matches){
        const text=node.entry.title+" · "+label(node.entry.ref)+" · "+group+" · ^"+node.entry.id;
        const option=select.createEl("option",{text:issue?text+"（"+issue+"）":text});
        option.value=node.entry.id;
        option.disabled=!!issue;
      }
      const only=matches.length===1?matches[0]:undefined;
      select.value=only&&!only.issue?only.node.entry.id:"";
      update();
      if(only?.issue)summary.textContent=only.issue;
    };
    search.oninput=filter;
    select.onchange=update;
    filter();
  }else update();
  form.onsubmit=event=>{
    event.preventDefault();
    const choice=selected();
    if(choice&&!choice.issue&&save(choice.node.entry.id,title.value.trim()))close();
  };
  return {form,focus:()=> (search||title).focus()};
}

export function outlineSourcePicker(root:HTMLElement,create:HTMLFormElement,context:SplitContext,close:()=>void) {
  const modes=root.createDiv({cls:"co-outline-modes"});
  create.before(modes);
  const fresh=modes.createEl("button",{type:"button",text:"新增源码"});
  const existing=modes.createEl("button",{type:"button",text:"选择现有节点",cls:"co-use-existing"});
  let panel:ReturnType<typeof splitForm>|undefined;
  const switchMode=(move:boolean)=>{
    fresh.setAttribute("aria-pressed",String(!move));
    existing.setAttribute("aria-pressed",String(move));
    create.hidden=move;
    const focus=root.querySelector<HTMLButtonElement>(".co-editor-focus");
    if(focus)focus.hidden=move;
    if(move)panel??=splitForm(root,context,close);
    if(panel)panel.form.hidden=!move;
    if(move)panel?.focus();
  };
  fresh.onclick=()=>switchMode(false);
  existing.onclick=()=>switchMode(true);
  switchMode(false);
}

export class SplitOutlineModal extends CodeOutlineModal {
  constructor(app:App,private context:SplitContext,private id:string){super(app,"title");}
  onOpen(){
    this.contentEl.addClass("co-modal");
    this.contentEl.createEl("h2",{text:"拆分为独立大纲"});
    splitForm(this.contentEl,this.context,()=>this.close(),this.id).focus();
  }
  onClose(){this.contentEl.empty();}
}
