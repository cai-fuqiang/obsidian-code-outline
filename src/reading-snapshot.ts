import type {Entry} from "./formats";
import {accessDetail} from "./field-access";
import {fields} from "./reading-node";
import {rangeKey} from "./ranges";
import type {Snapshot} from "./reading-v2";

// A prose edit is independent of relation lines, styling and custom metadata.
// Only structural identity must match before merging the four editable fields.
export function structure(e:Entry,parentId?:string){
  return JSON.stringify([rangeKey(e.ref),parentId||"",e.kind||"",e.rustMethod,e.rustInfo,e.target]);
}
export function snapshotEntry(path:string,e:Entry,parentId?:string,editable=true):Snapshot{
  const {start,end,url,sha,ranges}=e.ref;
  const content=fields(e),detail=accessDetail(e.detail);
  return {path,id:e.id,url,sha,start,end,ranges:ranges?[...ranges]:[{start,end}],
    ...content,detail,...(detail!==content.detail?{prose:content.detail}:{}),kind:e.kind||"",parentId,structure:structure(e,parentId),lines:Object.fromEntries(e.lineNotes),
    editable:editable&&!e.unsafeMetadata};
}
