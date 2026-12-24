import { Ref } from "./source";
import type { Entry } from "./outline";

export type RangeMode = "child" | "sibling" | "split";
export type RangeDraft = { mode: RangeMode; ref: Ref; title: string; note: string };
export type RangeActions = {
  entry: Entry;
  children: Entry[];
  inlineOnly: boolean;
  toggleLayout: () => void;
  edit: (entry: Entry) => void;
  locate: (entry: Entry) => void;
  apply: (draft: RangeDraft, more: boolean) => boolean;
};

export function subrange(ref: Ref, start: number, end: number): Ref {
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) ||
      start < ref.start || end > ref.end || end < start) throw Error("选区超出了当前源码范围。");
  const url = ref.url.split("#")[0] + "#L" + start + (start === end ? "" : "-L" + end);
  return {...ref,start,end,url};
}

export function contains(outer: Ref, inner: Ref): boolean {
  return outer.url.split("#")[0] === inner.url.split("#")[0] &&
    outer.start <= inner.start && outer.end >= inner.end;
}

export function label(ref: Ref): string {
  return "L" + ref.start + (ref.start === ref.end ? "" : "–" + ref.end);
}

export function sections(original: Ref, selection: Ref): Ref[] {
  if (!contains(original,selection) || original.url === selection.url)
    throw Error("请选择原区间的一部分再拆分。");
  const result = [selection];
  if (selection.start > original.start) result.unshift(subrange(original,original.start,selection.start-1));
  if (selection.end < original.end) result.push(subrange(original,selection.end+1,original.end));
  return result;
}
