import { parseRef, snippet, type Ref } from "./source";
import { fileRange, sameFile } from "./ranges";
import { localFunctions, scanSource, supportsStructure } from "./structure";

export type Range={start:number;end:number};
export type Candidate=Range&{reason:string};
export type Mapping={kind:"exact"|"ambiguous"|"changed"|"deleted"|"missing";line?:number;candidates:number[]};
const MAX_CANDIDATES=30;
export function versionTarget(original:Ref,input:string){
  input=input.trim();
  const explicit=parseRef(input);
  const ref=explicit||(/^[a-fA-F0-9]{40}$/.test(input)?parseRef(original.url.replace("/blob/"+original.sha+"/","/blob/"+input+"/")):null);
  if(!ref||ref.repo.toLowerCase()!==original.repo.toLowerCase()||ref.sha===original.sha)
    throw Error("请输入同一仓库、不同提交的完整 40 位 SHA 或 GitHub 永久链接。");
  return {ref,explicit:!!explicit};
}
function exactRanges(needle:string[],lines:string[],within:Range):Range[]{
  if(!needle.length||!needle.some(s=>s.trim()))return [];
  // KMP avoids quadratic scans of repetitive source or large ranges.
  const prefix=new Uint32Array(needle.length);
  for(let i=1,j=0;i<needle.length;i++){
    while(j&&needle[i]!==needle[j])j=prefix[j-1];
    if(needle[i]===needle[j])j++;
    prefix[i]=j;
  }
  const found:Range[]=[];
  for(let n=within.start,j=0;n<=within.end;n++){
    while(j&&lines[n-1]!==needle[j])j=prefix[j-1];
    if(lines[n-1]===needle[j])j++;
    if(j===needle.length){
      found.push({start:n-j+1,end:n});j=prefix[j-1];
      if(found.length>=MAX_CANDIDATES)break;
    }
  }
  return found;
}
export function versionCandidates(oldRef:Ref,newRef:Ref,oldLines:string[],newLines:string[],title:string):Candidate[]{
  const found=new Map<string,Candidate>();
  const add=(r:Range,reason:string)=>{const key=r.start+":"+r.end;if(!found.has(key))found.set(key,{...r,reason});};
  for(const r of exactRanges(snippet(oldLines,oldRef),newLines,{start:1,end:newLines.length}))add(r,"原选区文本完全相同");
  let name=/^\s*([A-Za-z_]\w*)\s*\(.*\)\s*$/.exec(title)?.[1];
  if(supportsStructure(oldRef.path)){
    const scan=scanSource(oldLines,oldRef.path),fn=scan.functionAt(oldRef.start);
    if(fn&&fn.start===oldRef.start&&fn.close.line===oldRef.end){
      const header=scan.clean.slice(fn.start-1,fn.open.line-1).concat(scan.clean[fn.open.line-1].slice(0,fn.open.column)).join(" ");
      const inferred=/\.rs$/i.test(oldRef.path)?/\bfn\s+([a-zA-Z_]\w*)/.exec(header)?.[1]:/\b([a-zA-Z_]\w*)\s*\(/.exec(header)?.[1];
      if(inferred)name=inferred;
    }
  }
  if(name&&supportsStructure(newRef.path)&&supportsStructure(oldRef.path)){
    const old=localFunctions(oldLines,name,oldRef.path);
    // Only suggest same-name complete functions when the original anchor was itself a full function.
    if(old.some(r=>r.start===oldRef.start&&r.end===oldRef.end))
      for(const r of localFunctions(newLines,name,newRef.path))add(r,"同名函数（需核对实现和所属类型）");
  }
  return [...found.values()].slice(0,MAX_CANDIDATES);
}
export function parseRange(input:string,max:number):Range|undefined{
  const m=/^L?([1-9]\d*)(?:\s*[-–:]\s*L?([1-9]\d*))?$/.exec(input.trim());
  if(!m)return;
  const start=Number(m[1]),end=Number(m[2]||m[1]);
  if(Number.isSafeInteger(start)&&Number.isSafeInteger(end)&&start<=end&&end<=max)return {start,end};
}
export function rangeText(r:Range){return r.start===r.end?String(r.start):r.start+"-"+r.end;}
/** Exact contiguous subranges only. Repeated text is never resolved by distance. */
export function mapRange(old:Range,oldLines:string[],newLines:string[],inside:Range):Range[]{
  return exactRanges(oldLines.slice(old.start-1,old.end),newLines,inside);
}
/** A unique unchanged nonblank line, or unique exact context in both versions. */
export function mapLine(line:number,oldLines:string[],newLines:string[],oldRange:Range,newRange:Range):Mapping{
  const value=oldLines[line-1];
  if(value===undefined)return {kind:"missing",candidates:[]};
  const oldMatches=exactRanges([value],oldLines,oldRange);
  const candidates=exactRanges([value],newLines,newRange).map(r=>r.start);
  if(value.trim()&&oldMatches.length===1&&candidates.length===1)return {kind:"exact",line:candidates[0],candidates};
  // Context cannot disambiguate a line if it is repeated in the original as well.
  for(const radius of [1,2,3]){
    const start=Math.max(oldRange.start,line-radius),end=Math.min(oldRange.end,line+radius);
    if(start===end)continue;
    const context=oldLines.slice(start-1,end);
    const from=exactRanges(context,oldLines,oldRange),to=exactRanges(context,newLines,newRange);
    if(from.length===1&&to.length===1)return {kind:"exact",line:to[0].start+line-start,candidates:to.map(r=>r.start+line-start)};
  }
  if(candidates.length)return {kind:"ambiguous",candidates};
  // Infer a changed/deleted line only between two unique unchanged neighboring
  // anchors; this is evidence for review, never permission to migrate it.
  if(line>oldRange.start&&line<oldRange.end){
    const unique=(n:number)=>{
      const pattern=[oldLines[n-1]];
      const a=exactRanges(pattern,oldLines,oldRange),b=exactRanges(pattern,newLines,newRange);
      return a.length===1&&b.length===1?b[0].start:undefined;
    };
    const before=unique(line-1),after=unique(line+1);
    if(before!==undefined&&after!==undefined&&after>before){
      if(after===before+1)return {kind:"deleted",candidates:[]};
      return {kind:"changed",candidates:Array.from({length:Math.min(after-before-1,MAX_CANDIDATES)},(_,i)=>before+i+1)};
    }
  }
  return {kind:"missing",candidates:[]};
}
export type DiffRow={kind:"same"|"add"|"remove";old?:number;next?:number;text:string};
export function versionDiff(oldRef:Ref,newRef:Ref,oldLines:string[],newLines:string[]):{rows:DiffRow[];coarse:boolean}{
  const a=snippet(oldLines,oldRef),b=snippet(newLines,newRef);
  if(!a.length||!b.length)throw Error("选区超出源码范围。");
  const rows:DiffRow[]=[];
  const pushA=(i:number)=>rows.push({kind:"remove",old:oldRef.start+i,text:a[i]});
  const pushB=(j:number)=>rows.push({kind:"add",next:newRef.start+j,text:b[j]});
  // Bound memory and time; very large intervals retain all lines but use a coarse diff.
  if((a.length+1)*(b.length+1)>1_500_000){
    a.forEach((_,i)=>pushA(i));b.forEach((_,j)=>pushB(j));return {rows,coarse:true};
  }
  const cols=b.length+1,dp=new Uint32Array((a.length+1)*cols);
  for(let i=a.length-1;i>=0;i--)for(let j=b.length-1;j>=0;j--)
    dp[i*cols+j]=a[i]===b[j]?1+dp[(i+1)*cols+j+1]:Math.max(dp[(i+1)*cols+j],dp[i*cols+j+1]);
  let i=0,j=0;
  while(i<a.length||j<b.length){
    if(i<a.length&&j<b.length&&a[i]===b[j]){rows.push({kind:"same",old:oldRef.start+i,next:newRef.start+j,text:a[i]});i++;j++;}
    else if(i<a.length&&(j===b.length||dp[(i+1)*cols+j]>=dp[i*cols+j+1]))pushA(i++);
    else pushB(j++);
  }
  return {rows,coarse:false};
}
export function migratedRef(target:Ref,r:Range){return fileRange(target,r.start,r.end);}
export function inVersion(root:Ref,ref:Ref){return sameFile(root,ref);}
