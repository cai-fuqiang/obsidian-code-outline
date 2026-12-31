import {includesLine} from "./ranges";
import { Ref, parseRef } from "./source";

export type LineNotes = ReadonlyMap<number,string>;

export function canAttach(ref: Ref, line: number, url: string): boolean {
  return ref.url.split("#")[0] === url.split("#")[0] && includesLine(ref,line);
}

// This is a plain Markdown link. The prefix distinguishes it from prose links
// and the full URL lets the annotation stand on its own outside the plugin.
export function readAnnotation(body: string, ref: Ref): [number, string] | null {
  const match = /^\[L(\d+)\]\(((?:https|co-git):\/\/[^\s)]+)\)\s+💬\s+(.+)$/u.exec(body);
  if (!match) return null;
  const anchor = parseRef(match[2]);
  if (!anchor || anchor.start !== Number(match[1]) || anchor.start !== anchor.end ||
      !canAttach(ref,anchor.start,anchor.url)) return null;
  return [anchor.start,match[3]];
}

export function encodeAnnotation(ref: Ref, line: number, text: string): string {
  if (!Number.isSafeInteger(line) || !canAttach(ref,line,ref.url) || !text.trim() ||
      /[\r\n]/.test(text) || /\^[\w-]+\s*$/.test(text)) throw Error("行批注应为单行，末尾不能包含块 ID。");
  return "[L" + line + "](" + ref.url.split("#")[0] + "#L" + line + ") 💬 " + text.trim();
}

export function sameNotes(a: LineNotes, b: LineNotes): boolean {
  if (a.size !== b.size) return false;
  for (const [line,text] of a) if (b.get(line) !== text) return false;
  return true;
}
