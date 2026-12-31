import {Notice} from "obsidian";
import {label} from "./ranges";
import type {Edit,Mode} from "./reading-types";
import {parseRef} from "./source";
import {action,ask,choices} from "./reading-ui-parts";
import {kinds,location,type ReadingRows,type Row} from "./reading-ui-rows";

type Actions={
  update:(patch:Edit,recheck?:boolean)=>void;
  merge:(rows:Row[])=>void;
  split:()=>void;
  resolve:()=>void;
  review:()=>void;
};

export function context(box:HTMLElement,model:ReadingRows,current:Row){
  box.empty();
  const head=model.head(current),{result}=head;
  const rows=head.ids.map(id=>model.byId.get(id)!);
  const span=model.span(rows);
  box.createEl("h3",{text:span?span.repo+" · "+span.sha.slice(0,10):"待定位"});
  box.createDiv({text:span?span.path+" "+label(span):location(current),cls:"co-round-meta",attr:{title:span?.url||current.item.file}});
  if(result?.source){
    const code=box.createEl("pre",{cls:"co-round-source"});
    for(const line of result.source.split("\n"))code.createDiv({text:line,cls:line.startsWith("›")?"co-round-focus":""});
  }else box.createDiv({text:head.error||result?.reason||current.item.reason||"正在核对源码…",cls:"co-round-meta"});
  const nearby=[...new Set(rows.flatMap(r=>r.peers))].sort((a,b)=>a.item.seq-b.item.seq);
  box.createEl("h3",{text:"原始批注 · "+nearby.length});
  for(const row of nearby){
    const {item,ref}=row;
    const part=box.createDiv("co-round-original");
    if(item===current.item)part.addClass("co-round-focus");
    const status=model.state(row);
    const title=["#"+item.seq,ref&&label(ref),kinds[item.kind],status!=="未处理"&&status,
      head.ids.length>1&&head.ids.includes(item.id)&&"已合并"].filter(Boolean);
    part.createDiv({text:title.join(" · "),cls:"co-round-meta"});
    part.createDiv({text:item.text,cls:"co-round-text"});
    if(!item.url||ref?.start!==item.start||ref.end!==item.end)
      part.createDiv({text:"原位置 · "+item.file+" L"+item.start+"–"+item.end,cls:"co-round-meta"});
  }
  if(result?.targets.length){
    box.createEl("h3",{text:"已有笔记"});
    const candidates=result.targets.filter(t=>t.existing);
    for(const candidate of candidates){
      const part=box.createDiv("co-round-original");
      if(candidate.id===result.target)part.addClass("co-round-focus");
      part.createDiv({text:candidate.title+" · ^"+candidate.id,cls:"co-round-meta"});
      part.createDiv({text:candidate.existing,cls:"co-round-text"});
    }
    if(!candidates.length)box.createDiv({text:"当前范围没有已保存的说明。",cls:"co-round-meta"});
  }
}

export function editor(box:HTMLElement,model:ReadingRows,row:Row,actions:Actions){
  box.empty();
  const {data}=model,{item,ids,peers}=row,head=model.head(row),{result}=head;
  const state=model.state(row),edit=model.edit(row);
  box.createEl("h3",{text:"整理 · "+ids.map(id=>"#"+model.byId.get(id)!.item.seq).join("、")});
  if(item.unavailable){box.createDiv({text:item.unavailable});return;}
  if(data.round.status!=="finished"){
    box.createDiv({text:"本轮只读。请先在 Neovim 结束阅读，或关闭写入会话后回到轮次列表确认结束。"});
    return;
  }
  const receipt=data.receipts[item.id];
  if(receipt){
    box.createDiv({text:"已写入 · "+new Date(receipt.writtenAt).toLocaleString()});
    box.createDiv({text:receipt.path+"#^"+receipt.blockId});
    if(edit.text)box.createDiv({text:edit.text,cls:"co-round-text"});
    return;
  }
  if(state==="写入中断"){
    box.createDiv({text:"上次写入中断。请检查来源笔记，确认哪些内容已写入。",cls:"co-round-warning"});
    action(box,"人工核对",()=>ask(box,"将取消这一篇的待核对回执和勾选。已写入的批注请忽略，避免重复。","已核对原文",actions.resolve));
    return;
  }
  if(state!=="未处理"){
    box.createDiv({text:state});
    if(state!=="已撤回")action(box,"恢复待整理",()=>actions.update({state:undefined}));
    return;
  }
  const bar=box.createDiv("co-round-bar");
  action(bar,"暂留",()=>actions.update({state:"later"}));
  action(bar,"忽略",()=>actions.update({state:"ignored"}));
  const same=peers.filter(r=>r.ids.length===1&&model.state(r)==="未处理");
  if(ids.length>1){
    action(bar,"拆开合并",actions.split);
    box.createDiv({text:"已合并为一份整理稿。可先点「审核节点」微调，预览差异后确认写入。",cls:"co-round-meta"});
  }else if(same.length>1){
    const button=action(bar,"合并同一位置",()=>actions.merge(same));
    const reason=model.mergeReason(same);
    button.disabled=!!reason;
    button.title=reason||"合并此位置的未处理批注";
  }
  const warning=model.warning(row);
  if(warning)box.createDiv({text:warning,cls:"co-round-warning"});
  if(model.check(row))action(box,"已核对旧稿与笔记",actions.review);
  if(!item.url&&ids.length===1){
    const link=box.createEl("label",{text:"人工核对位置"}).createEl("input",{type:"text",value:edit.url??"",
      attr:{"aria-label":"源码永久链接",placeholder:"粘贴含完整提交和行号的永久链接"}});
    action(box,"核对源码",()=>{
      const ref=parseRef(link.value.trim());
      if(!ref){new Notice("请输入含完整提交和行号的源码永久链接。");return;}
      actions.update({url:ref.url,target:undefined,path:undefined,mode:undefined},true);
    });
  }
  if(!head.ref)return;
  if((edit.target||edit.path||edit.mode)&&!result?.target)
    action(box,"重新匹配归属",()=>actions.update({target:undefined,path:undefined,mode:undefined},true));
  if(result?.paths.length){
    const paths: [string,string][]=result.paths.map(path=>[path,path]);
    const ambiguous=paths.length>1||!!edit.path&&edit.path!==result.path;
    if(ambiguous)paths.unshift(["","选择归档笔记"]);
    const path=choices(box.createEl("label",{text:"目标笔记"}),"目标笔记",paths,edit.path??(ambiguous?"":result.path),
      path=>actions.update({path:path||undefined,target:undefined,mode:undefined},true));
    path.disabled=!ambiguous&&(!edit.path||edit.path===result.path);
  }
  if(result?.targets.length){
    const targets:[string,string][]=result.targets.map(t=>[t.id,t.title+(t.id.startsWith("@")?"":" · ^"+t.id)]);
    if(!targets.some(([id])=>result.target===id))targets.unshift(["","请选择节点"]);
    choices(box.createEl("label",{text:"归属节点"}),"归属节点",targets,result.target,
      target=>actions.update({target:target||undefined,mode:undefined},true));
    const modes:[Mode,string][]=[["line","合并为行批注"],["detail","追加到详情"],["note","补入简注"],["block","新建代码块"]];
    choices(box.createEl("label",{text:"写入方式"}),"写入方式",modes,edit.mode??result.mode,
      mode=>actions.update({mode:mode as Mode}));
    if((edit.mode??result.mode)==="line")box.createDiv({text:"已有行批注会保留在前，用「 · 」分隔。",cls:"co-round-meta"});
  }
  const input=box.createEl("label",{text:"整理稿"}).createEl("textarea",{attr:{rows:"5","aria-label":"整理稿"}});
  input.value=edit.text??ids.map(id=>model.byId.get(id)!.item.text).join("；");
  input.oninput=()=>actions.update({text:input.value});
  if(!result&&!head.error)input.disabled=true;
  box.createDiv({text:"修改只保存在本机，原稿不变。",cls:"co-round-meta"});
}
