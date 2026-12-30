import { readState, writeState } from "./local-state";
import type { Entry } from "./outline";

const flags = ["group", "tree", "source", "detail", "lastSource", "inline", "filtered"] as const;
type Folds = Record<typeof flags[number], Set<string>>;
type Saved = [string, string, ...string[]];

// Persist only explicit preferences. A hidden descendant keeps its own choices.
function read(key:string, entries:Entry[]):Saved[] {
  try {
    const saved:unknown = JSON.parse(readState(window.localStorage,key) || "[]");
    if (!Array.isArray(saved)) return [];
    const urls = new Map(entries.map(e => [e.id, e.ref.url]));
    return saved.filter((row:unknown):row is Saved => Array.isArray(row) && typeof row[0] === "string" &&
      typeof row[1] === "string" && urls.get(row[0]) === row[1] && row.every(value=>typeof value==="string"));
  } catch { return []; }
}
function write(key:string, rows:Saved[]) {
  try {
    writeState(window.localStorage,key,JSON.stringify(rows));
  } catch { /* Keep in-memory controls usable when storage is unavailable. */ }
}

export function loadFolds(scope:string, entries:Entry[], ui:Folds) {
  if (!scope || !entries.length) return;
  for (const [id,,...prefs] of read("outline:"+scope, entries)) {
    for (const flag of flags) if (prefs.includes(flag)) ui[flag].add(id);
  }
}
export function saveFolds(scope:string, entries:Entry[], ui:Folds) {
  if (!scope) return;
  const rows:Saved[] = [];
  for (const {id,ref} of entries) {
    const prefs = flags.filter(flag => ui[flag].has(id));
    if (prefs.length) rows.push([id,ref.url,...prefs]);
  }
  write("outline:"+scope, rows);
}

// Inline ranges belong to a particular parent preview, independently of stand-alone panels.
export function sectionFolds(scope:string, parent:Entry, children:Entry[]) {
  const key = "sections:"+JSON.stringify([scope,parent.id,parent.ref.url]);
  return {
    load:() => scope && children.length ? read(key,children).map(([id]) => id) : [],
    save:(ids:string[]) => {
      if (!scope) return;
      const folded = new Set(ids);
      write(key,children.filter(e => folded.has(e.id)).map(e => [e.id,e.ref.url]));
    },
  };
}
