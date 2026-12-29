/** Explicit knowledge state; unlike folding it belongs to the Markdown note. */
export const analysisStatuses={
  draft:{label:"待整理",icon:"inbox",hint:"临时笔记，稍后整理",pending:true},
  supplement:{label:"待补充",icon:"file-plus",hint:"还缺示例或细节",pending:true},
  verify:{label:"待验证",icon:"flask-conical",hint:"已有猜测，需要验证",pending:true},
  review:{label:"待复审",icon:"git-compare",hint:"重新核对已有结论",pending:true},
  todo:{label:"待分析",icon:"circle",hint:"留待之后阅读",pending:true},
  doing:{label:"分析中",icon:"clock",hint:"正在梳理代码逻辑",pending:true},
  question:{label:"有疑问",icon:"circle-help",hint:"还有问题没想明白",pending:true},
  done:{label:"已理解",icon:"check-circle",hint:"已弄清代码逻辑",pending:false},
  organized:{label:"已整理",icon:"folder-check",hint:"笔记已整理完毕",pending:false},
} as const;
export type AnalysisStatus=keyof typeof analysisStatuses;
export type WorkFilter=AnalysisStatus|"all"|"pending"|"unset"|"unlinked"|"broken";
export function isAnalysisStatus(value:string):value is AnalysisStatus {return Object.hasOwn(analysisStatuses,value);}
export function statusMarker(status?:AnalysisStatus) {
  if(status===undefined)return "";
  if(!isAnalysisStatus(status))throw Error("分析状态无效。");
  return " <!-- co-status "+status+" -->";
}
export function statusLabel(status?:AnalysisStatus){return status?analysisStatuses[status].label:"未标记";}
type WorkNode={implementations?:number;status?:AnalysisStatus;kind?:string;target?:string};
export function matchesWork(node:WorkNode,filter:WorkFilter,error?:string) {
  if(filter==="broken")return !!error;
  if(filter==="all")return true;
  const unlinked=node.kind==="call"&&!node.target&&!node.implementations;
  if(filter==="unlinked")return unlinked;
  if(filter==="unset")return !node.status;
  if(filter==="pending")return !!error||unlinked||!!node.status&&analysisStatuses[node.status].pending;
  return node.status===filter;
}
export function fillStatusSelect(select:HTMLSelectElement,status?:AnalysisStatus){
  select.createEl("option",{text:"未标记"}).value="";
  for(const [id,item] of Object.entries(analysisStatuses))select.createEl("option",{text:item.label,attr:{title:item.hint}}).value=id;
  select.value=status||"";
}
export function styleStatus(el:HTMLElement,status:AnalysisStatus){
  el.classList.add("co-analysis-status");el.dataset.status=status;el.textContent=statusLabel(status);
}
