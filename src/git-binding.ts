import type {LocalGit,Mapping} from "./local-git";

// This is a vault preference. Keep it out of the note and archive destination.
export function gitBinding(host:HTMLElement,local:LocalGit,current:()=>string|undefined,
  canRefresh:()=>boolean,refresh:()=>void){
  const panel=host.createDiv("co-git-binding");
  const row=panel.createDiv("co-binding-row");
  row.createSpan({text:"本地目录"});
  const path=row.createSpan({cls:"co-binding-path",attr:{role:"status"}});
  const edit=row.createEl("button",{type:"button",cls:"co-binding-edit"});
  const editor=panel.createDiv("co-binding-editor");
  let shown:string|undefined,revision=0;

  const update=async(repo?:string,force=false)=>{
    if(!force&&shown===repo)return;
    shown=repo;
    const token=++revision;
    const active=()=>token===revision&&current()===repo&&panel.isConnected;
    editor.hidden=true;
    editor.empty();
    edit.setAttribute("aria-expanded","false");
    edit.hidden=!repo;
    edit.disabled=true;
    edit.textContent="配置";
    path.title="";
    path.textContent=repo?"正在检查绑定…":"粘贴源码永久链接后可配置";
    if(!repo)return;
    try{
      const map=await local.resolve(repo);
      if(!active())return;
      path.textContent=map?.root??"未绑定 · "+repo;
      path.title=repo+(map?" · "+map.root+" · "+(map.fallback?"允许 GitHub 回退":"仅本地"):"");
      edit.disabled=false;
      edit.textContent=map?"更改":"配置";
      edit.onclick=()=>toggle(repo,map,active);
    }catch(e){
      if(active())path.textContent=e instanceof Error?e.message:"读取本地目录失败";
    }
  };
  function toggle(repo:string,map:Mapping|undefined,active:()=>boolean){
    const internal=repo.startsWith("local:");
    if(!active())return;
    if(!editor.hidden){close();return;}
    editor.empty();
    editor.hidden=false;
    edit.setAttribute("aria-expanded","true");
    const label=editor.createEl("label",{text:repo+" · Git 工作树根目录"});
    const dir=label.createEl("input",{type:"text",cls:"co-binding-dir",attr:{placeholder:"输入本机绝对路径",spellcheck:"false"}});
    dir.value=map?.root??"";
    const option=editor.createEl("label",{cls:"co-binding-fallback"});
    option.hidden=internal;
    const fallback=option.createEl("input",{type:"checkbox"});
    fallback.checked=!internal&&!!map?.fallback;
    option.createSpan({text:"允许回退到 GitHub（仅公开仓库，可能发送路径和提交号）"});
    const error=editor.createDiv({cls:"co-binding-error",attr:{role:"alert"}});
    const actions=editor.createDiv("co-binding-actions");
    const save=actions.createEl("button",{type:"button",cls:"co-binding-save",text:"验证并绑定"});
    const cancel=actions.createEl("button",{type:"button",text:"取消"});
    cancel.onclick=close;
    dir.onkeydown=e=>{
      if(e.isComposing)return;
      if(e.key==="Enter"){e.preventDefault();save.click();}
      if(e.key==="Escape"){e.preventDefault();e.stopPropagation();close();}
    };
    save.onclick=async()=>{
      if(!active()||save.disabled||!canRefresh())return;
      error.textContent="";
      save.disabled=dir.disabled=fallback.disabled=true;
      save.textContent="正在验证…";
      try{
        const ok=await local.bind(repo,dir.value,fallback.checked,()=>active()&&save.isConnected&&canRefresh());
        if(ok&&active()){
          const updated=update(repo,true);
          refresh();
          await updated;
          if(current()===repo)edit.focus();
        }
      }catch(e){
        error.textContent=e instanceof Error?e.message:String(e);
      }finally{
        save.disabled=dir.disabled=fallback.disabled=false;
        save.textContent="验证并绑定";
      }
    };
    dir.focus();
    dir.select();
  }
  function close(){
    editor.hidden=true;
    editor.empty();
    edit.setAttribute("aria-expanded","false");
    edit.focus();
  }
  void update(current(),true);
  return update;
}
