// Ignore frontmatter and fenced examples in both the parser and paste handler.
export function literalLines(text: string): Set<number> {
  const skip = new Set<number>();
  let fence: string | undefined;
  let yaml = false;
  const lines = text.split("\n");
  for (const [i, line] of lines.entries()) {
    if (skip.has(i)) continue;
    if (i === 0 && line.trim() === "---") yaml = true;
    if (yaml) {
      skip.add(i);
      if (i > 0 && /^(---|\.\.\.)\s*$/.test(line)) yaml = false;
      continue;
    }
    if (!fence && /^\s+<!-- co-detail -->\s*$/.test(line)) {
      const indent = line.slice(0,line.indexOf("<"));
      const end = indent + "<!-- /co-detail -->";
      // A damaged marker must not hide the rest of the document.
      for (let j=i+1; j<lines.length; j++) {
        if (lines[j].trimEnd() === end) {
          for (let k=i; k<=j; k++) skip.add(k);
          break;
        }
        if (lines[j].trim() && !lines[j].startsWith(indent)) break;
      }
      continue;
    }
    const marker = /^\s*(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      skip.add(i);
      if (marker && marker[1].startsWith(fence) && !marker[2].trim()) fence = undefined;
    } else if (marker) {
      fence = marker[1];
      skip.add(i);
    }
  }
  return skip;
}

export const FORMAT_VERSION = 1;
export const FORMAT_MARKER = "<!-- code-outline format="+FORMAT_VERSION+" -->";
export type Marker = {
  heading?:{from:number;to:number;title:string};
  line:number; from:number; headerEnd:number; to:number; first?:number; version?:string; supported:boolean;
};
export type ScannedNote = {
  lines:{text:string;from:number;to:number}[];
  skip:Set<number>;
  markers:Marker[];
};
const prefix = /^\s*<!--\s*code-outline\b/i;
const valid = /^\s*<!--\s*code-outline\s+format\s*=\s*([1-9]\d*)\s*-->\s*$/;
const bullet = /^\s*[-*+]\s+/;

// Markers belong to the following list, never the whole file. Do not try a V1
// parse inside future lists, even when an individual line looks familiar.
export function scanNote(text:string):ScannedNote {
  let pos=0;
  const lines=text.split("\n").map(raw=>{
    const text=raw.endsWith("\r") ? raw.slice(0,-1) : raw;
    const line={text,from:pos,to:pos+text.length};
    pos+=raw.length+1;
    return line;
  });
  const skip=literalLines(text);
  const markers:Marker[]=[];
  for (let i=0;i<lines.length;i++) {
    const line=lines[i];
    if (skip.has(i) || !prefix.test(line.text)) continue;
    const version=valid.exec(line.text)?.[1];
    const marker:Marker={line:i+1,from:line.from,headerEnd:line.to,to:line.to,version,supported:version===String(FORMAT_VERSION)};
    const previous=markers.at(-1);
    if(previous && previous.first===undefined && !text.slice(previous.to,line.from).trim()) {
      // Stacked markers are ambiguous. Never let a later V1 tag unprotect a list.
      marker.supported=previous.supported=false;
      marker.version=previous.version=undefined;
    }
    markers.push(marker);
    let j=i+1;
    while (j<lines.length && !lines[j].text.trim()) j++;
    const title=/^##[ \t]+(.+?)\s*$/.exec(lines[j]?.text || "")?.[1]?.trim();
    if (title) {
      marker.heading={from:lines[j].from,to:lines[j].to,title};
      marker.to=lines[j++].to;
      while (j<lines.length && !lines[j].text.trim()) j++;
    }
    if (j===lines.length || !bullet.test(lines[j].text)) continue;
    marker.first=lines[j].from;
    if (marker.supported) continue;
    // Include continuation paragraphs and nested lists, but stop at a new
    // top-level list after a blank line, ordinary prose, or another marker.
    for (let k=j;k<lines.length;k++) {
      const raw=lines[k].text;
      if (!raw.trim()) continue;
      if (!skip.has(k) && prefix.test(raw)) break;
      if (k>j && !/^\s/.test(raw) && (!bullet.test(raw) || !lines[k-1].text.trim())) break;
      marker.to=lines[k].to;
    }
    while(i+1<lines.length && lines[i+1].from<=marker.to) skip.add(++i);
  }
  return {lines,skip,markers};
}

export function blockedAt(markers:Marker[],pos:number) {
  return markers.find(m=>pos>=m.from && (pos<=m.to || (m.first!==undefined && pos<m.first)));
}

// Count before parsing V1, which intentionally keeps only the first node.
// Reserve IDs in future formats too. Fenced examples and YAML aren't blocks.
export function blockIdLines(text:string){
  const result=new Map<string,number[]>();
  if(!text.includes("^co-"))return result;
  const lines=text.split("\n"),skip=literalLines(text);
  for(const [i,line] of lines.entries()){
    if(skip.has(i))continue;
    const id=/(?:^|[ \t])\^(co-[a-zA-Z0-9-]+)[ \t]*\r?$/.exec(line)?.[1];
    if(!id)continue;
    const rows=result.get(id)??[];
    rows.push(i+1);result.set(id,rows);
  }
  return result;
}
export function duplicateMessage(path:string,id:string,rows?:number[]){
  return "块 ID 重复 · "+path+"#^"+id+(rows?" · 第 "+rows.join("、")+" 行":"");
}
export function checkBlockId(text:string,path:string,id:string){
  const rows=blockIdLines(text).get(id);
  if(rows&&rows.length>1)throw Error(duplicateMessage(path,id,rows));
}
