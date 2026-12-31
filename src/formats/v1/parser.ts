import { readAnnotation } from "../../annotations";
import { parseRef } from "../../source";
import type { ScannedNote } from "../detect";
import { Entry, width } from "../model";
import { heading, parseMetadata } from "./header";

/** Parse only complete, identified list items. Offsets refer to the original text. */
export function parseV1({lines,skip}:ScannedNote): Entry[] {
  const entries: Entry[] = [];
  const ids = new Set<string>();
  for (let i = 0; i < lines.length; i++) {
    if (skip.has(i)) continue;
    const line = lines[i];
    if (!line.text.includes("^co-")) continue;
    const m = heading.exec(line.text);
    if (!m || ids.has(m.groups!.id)) continue;
    const {id,title,url,body,indent}=m.groups!;
    const ref = parseRef(url);
    if (!ref) continue;
    ids.add(id);
    const entry: Entry = {
      id, title: title.replace(/\\([[\]\\])/g, "$1"), ...parseMetadata(body,ref),
      detail:"", ref, lineNotes:new Map(), indent, from:line.from, to:line.to,
    };
    if(entry.rustMethod&&(entry.kind!=="function"||!/\.rs$/i.test(ref.path)))entry.unsafeMetadata=true;
    const details: string[] = [];
    let detailIndent: string | undefined;
    let j = i + 1;
    const begin = /^(\s+)<!-- co-detail -->\s*$/.exec(lines[j]?.text || "");
    if (begin && width(begin[1]) > width(entry.indent)) {
      const end = begin[1] + "<!-- /co-detail -->";
      let k = j + 1;
      for (; k < lines.length && lines[k].text.trimEnd() !== end; k++) {
        if (lines[k].text && !lines[k].text.startsWith(begin[1])) break;
      }
      if (lines[k]?.text.trimEnd() === end) {
        detailIndent = begin[1];
        for (let n=j+1; n<k; n++) details.push(lines[n].text.slice(begin[1].length));
        entry.to = lines[k].to;
        j = k + 1;
      } else entry.unsafeMetadata=true;
    }
    for (; j < lines.length; j++) {
      const child = /^(\s*)[-*+]\s+(.+?)\s*$/.exec(lines[j].text);
      if (!child || skip.has(j) || width(child[1]) <= width(entry.indent) ||
          (detailIndent !== undefined && detailIndent !== child[1]) ||
          /^\[[ xX-]\]\s/.test(child[2]) || /\^[\w-]+\s*$/.test(child[2])) break;
      detailIndent = child[1];
      const annotation = readAnnotation(child[2],ref);
      if (!annotation&&ref.ranges&&readAnnotation(child[2],{...ref,ranges:undefined}))entry.unsafeMetadata=true;
      if (begin && !annotation) break;
      if (annotation) {
        if (entry.lineNotes.has(annotation[0])) entry.unsafeMetadata=true;
        else entry.lineNotes.set(...annotation);
      } else details.push(child[2]);
      entry.to = lines[j].to;
    }
    entry.detail = details.join("\n");
    entries.push(entry);
    i = j - 1;
  }
  return entries;
}
