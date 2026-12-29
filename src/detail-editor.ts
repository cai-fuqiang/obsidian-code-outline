import {App} from "obsidian";
import {noteRenderer} from "./note-renderer";

type Mode = "edit" | "preview" | "split";

export function detailEditor(parent:HTMLElement, app:App, initial:string, path:()=>string) {
  const section=parent.createDiv("co-detail-editor");
  const bar=section.createDiv("co-detail-bar");
  bar.createSpan({text:"详细注释 · Markdown"});
  const modes=bar.createDiv({cls:"co-detail-modes",attr:{role:"group","aria-label":"详细注释视图"}});
  const body=section.createDiv("co-detail-body");
  const input=body.createEl("textarea",{attr:{"aria-label":"详细注释 · Markdown"}});
  input.value=initial;
  input.placeholder="可使用列表、引用、代码块和 Obsidian 标注";
  const preview=body.createDiv({cls:"co-detail-preview",attr:{role:"region","aria-label":"详细注释预览",tabindex:"0"}});
  let renderer:ReturnType<typeof noteRenderer>|undefined;
  let timer:number|undefined;
  const clear=()=>{
    window.clearTimeout(timer);
    renderer?.unload();
    renderer=undefined;
    preview.empty();
  };
  const refresh=()=>{
    const top=preview.scrollTop;
    const atEnd=top>0 && top+preview.clientHeight>=preview.scrollHeight-2;
    clear();
    if(preview.hidden)return;
    if(!input.value.trim()){
      preview.createDiv({cls:"co-parent-help",text:"写下详细注释后，可在这里预览。"});
      return;
    }
    // Each render owns its target. Slow embeds from an old draft cannot update the new one.
    renderer=noteRenderer(app,path(),true);
    const target=preview.createDiv();
    void renderer.renderMarkdown(target,input.value)?.then(()=>{
      if(target.parentElement===preview)preview.scrollTop=atEnd?preview.scrollHeight:top;
    });
  };
  const select=(mode:Mode)=>{
    for(const button of modes.querySelectorAll("button"))
      button.setAttribute("aria-pressed",String(button.dataset.mode===mode));
    body.dataset.mode=mode;
    input.hidden=mode==="preview";
    preview.hidden=mode==="edit";
    refresh();
  };
  for(const [mode,text] of [["edit","编辑"],["preview","预览"],["split","对照"]] as const){
    const button=modes.createEl("button",{type:"button",text});
    button.dataset.mode=mode;
    if(mode==="split")button.title="边写边预览";
    button.onclick=()=>{
      select(mode);
      (input.hidden?preview:input).focus({preventScroll:true});
    };
  }
  input.oninput=()=>{
    if(preview.hidden)return;
    window.clearTimeout(timer);
    timer=window.setTimeout(refresh,200);
  };
  select("edit");
  return {input,refresh,dispose:clear,focus:()=> (input.hidden?preview:input).focus()};
}
