import type {App,MarkdownView} from "obsidian";
import type {EditorView} from "@codemirror/view";
import {isolateHistory} from "@codemirror/commands";
import {filePath} from "./definitions";
import {noteScope} from "./reading-state";
import {readState,writeState} from "./local-state";
import {flowText,parseReferences,referenceLink,stepLine} from "./reference-format";
import {inProse,verifyOutlines} from "./reference-boundary";
import type {IndexedNode,VaultIndex} from "./vault-index";

type Step={node:IndexedNode;depth:number};
export class FlowOutput {
  folder="";
  title="流程总结";
  intro="";
  private get key(){return "flows:"+noteScope(this.app,"folder");}
  constructor(private app:App,repo?:string){
    try{this.folder=readState(window.localStorage,this.key)||"";}catch{}
    this.folder||=repo?"Flows/"+repo.split("/").at(-1):"Flows";
  }
  path(){
    const base=this.folder.trim().replace(/\/+$/,"")+"/"+this.title.trim();
    if(!this.title.trim()||this.title.includes("/")||base.split("/").some(s=>!s||s.startsWith(".")||s.trim()!==s||/[\\:*?"<>|#^[\]\x00-\x1f]/.test(s)))
      throw Error("请填写有效的目录和单行流程名。");
    let name=base+".md";
    for(let i=2;this.app.vault.getAbstractFileByPath?.(name);i++)name=base+" "+i+".md";
    return name;
  }
  content(steps:Step[]){
    const body=steps.length?flowText(steps,this.intro):this.intro;
    const text="# "+this.title.trim()+"\n\n"+body+"\n\n";
    if(parseReferences(text).length!==Number(!!steps.length))throw Error("请核对标题和引言。");
    return text;
  }
  async folders(){
    let path="";
    for(const name of this.folder.trim().replace(/\/+$/,"").split("/")){
      path=path?path+"/"+name:name;
      const f=this.app.vault.getAbstractFileByPath?.(path);
      if(f&&!("children" in f))throw Error("目录冲突 · "+path);
      if(!f)await this.app.vault.createFolder(path);
    }
  }
  remember(){try{writeState(window.localStorage,this.key,this.folder.trim());}catch{}}
}

export function appendSteps(text:string,id:string,steps:(Step&{target:string})[],title:string,intro:string){
  const blocks=parseReferences(text),block=blocks.find(b=>b.id===id);
  if(!steps.length||id&&(!block||block.conflict))throw Error("流程失效、ID 冲突或未选择步骤。");
  const eol=text.includes("\r\n")?"\r\n":"\n";
  let from=text.length,insert="";
  if(block){
    const last=block.links.at(-1)!;
    from=last.context?.to??last.lineTo!;
    insert=steps.map(({node,target,depth})=>eol+"  ".repeat(depth)+stepLine(referenceLink(node,target))).join("");
  }else{
    if(!inProse(text+"\n\n",text.length+2)||/[\r\n]/.test(title))throw Error("笔记末尾不是普通正文。");
    insert=("\n\n## "+title+"\n\n"+flowText(steps,intro)+"\n").replaceAll("\n",eol);
  }
  const next=text.slice(0,from)+insert+text.slice(from);
  const parsed=parseReferences(next);
  const written=id?parsed.find(b=>b.id===id):parsed.at(-1);
  if(!written||written.conflict||parsed.length!==blocks.length+Number(!block)||
     written.links.length!==(block?.links.length??0)+steps.length||
     written.links.slice(-steps.length).some((l,i)=>l.link!==steps[i].target||l.depth!==steps[i].depth))
    throw Error("无法验证步骤，请核对流程和缩进。");
  verifyOutlines(text,next,from);
  return {from,insert,next};
}

export async function appendToNote(app:App,index:VaultIndex,path:string,before:string,id:string,steps:Step[],output:FlowOutput,live:()=>boolean){
  const file=app.vault.getFileByPath(path);
  if(!file||file.path!==path)throw Error("笔记已移动，请重新选择。");
  const links=steps.map(s=>{
    const target=index.target(s.node,path);
    if(!target)throw Error("目标不明确 · "+s.node.path);
    return {...s,target};
  });
  const {from,insert,next}=appendSteps(before,id,links,output.title,output.intro);
  const editors=()=>app.workspace.getLeavesOfType("markdown").map(l=>l.view as MarkdownView)
    .filter(v=>v.file?.path===path&&v.getMode()==="source");
  const views=editors();
  if(views.length){
    const cm=(views[0].editor as {cm?:EditorView}).cm;
    if(!live()||views.length!==1||!cm?.dom.isConnected||cm.state.readOnly||filePath(cm)!==path||cm.state.doc.toString()!==before)
      throw Error("目标窗口有变化或不唯一，请重新预览。");
    cm.dispatch({changes:{from,insert},annotations:isolateHistory.of("full")});
  }else await app.vault.process(file,raw=>{
    if(!live()||file.path!==path||raw!==before||editors().length)throw Error("笔记已变化，请重新预览。");
    return next;
  });
  index.invalidate(path);
}
