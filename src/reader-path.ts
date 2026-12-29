import type {Arrival} from "./excerpt";
import {identity} from "./knowledge-search";
import type {Entry} from "./outline";
import type {Route} from "./reading-entries";
import type {IndexedNode} from "./vault-index";

type PathFrame={file:string;entry:Entry;branch:Entry[];via?:Arrival;route?:Route};
type PathStep=IndexedNode&{index:number};

function steps(frame:PathFrame,index:number,entries=frame.branch):PathStep[]{
  return entries.map(entry=>({path:frame.file,entry,index}));
}

// History includes searches, references and route shortcuts. Only an actual
// call connects two frames as parent and child in the same reading branch.
function connected(frames:PathFrame[],index:number){
  const via=frames[index]?.via;
  return !!via&&index>0&&via.call.path===frames[index-1].file&&
    identity(via.definition)===identity({path:frames[index].file,entry:frames[index].entry});
}

export function breadcrumbs(frames:PathFrame[],here:number){
  const result:PathStep[]=[];
  for(let i=0;i<frames.length;i++){
    if(i>here&&!connected(frames,i))break;
    const frame=frames[i];
    const rootOnly=i<here&&!connected(frames,i+1);
    result.push(...steps(frame,i,rootOnly?[frame.entry]:frame.branch));
  }
  return result;
}

// Keep the verified route intact. Its continuation contains only outline
// nodes and calls the reader has followed, never inferred graph edges.
export function continuation(frames:PathFrame[],here:number,route:Route,current:IndexedNode){
  const endpoint=identity(route.edges.at(-1)?.to??route.root);
  const active=identity(current);
  const onRoute=active===identity(route.root)||route.edges.some(e=>identity(e.to)===active||identity(e.site)===active);
  let first=here,last=here;
  while(connected(frames,first))first--;
  while(connected(frames,last+1))last++;
  // A shortcut to an upstream node opens a separate history frame. In
  // that case reuse the latest continuation of this same selected route.
  for(let i=last;i>=0;i--){
    const frame=frames[i];
    if(i<first){
      if(!onRoute)break;
      if(frame.route!==route)continue;
    }
    const join=frame.branch.findIndex(entry=>identity({path:frame.file,entry})===endpoint);
    if(join<0)continue;
    const result=steps(frame,i,frame.branch.slice(join+1));
    for(let j=i+1;connected(frames,j);j++)result.push(...steps(frames[j],j));
    if(result.length)return result;
  }
  return [];
}
