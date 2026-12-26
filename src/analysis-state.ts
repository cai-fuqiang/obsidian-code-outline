/** Explicit knowledge state; unlike folding it belongs to the Markdown note. */
export const analysisStatuses={
  todo:{label:"待分析",icon:"circle"},
  review:{label:"待复审",icon:"git-compare"},
  doing:{label:"分析中",icon:"clock"},
  question:{label:"有疑问",icon:"circle-help"},
  done:{label:"已理解",icon:"check-circle"},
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
  if(filter==="pending")return !!error||unlinked||!!node.status&&node.status!=="done";
  return node.status===filter;
}
export function fillStatusSelect(select:HTMLSelectElement,status?:AnalysisStatus){
  select.createEl("option",{text:"未标记"}).value="";
  for(const [id,item] of Object.entries(analysisStatuses))select.createEl("option",{text:item.label}).value=id;
  select.value=status||"";
}
export function styleStatus(el:HTMLElement,status:AnalysisStatus){
  el.classList.add("co-analysis-status");el.dataset.status=status;el.textContent=statusLabel(status);
}
