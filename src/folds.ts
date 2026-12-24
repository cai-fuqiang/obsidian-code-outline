import type { Entry } from "./outline";

const flags = ["tree", "source", "lastSource", "inline"] as const;
type Folds = Record<typeof flags[number], Set<string>>;
type Saved = [string, string, ...string[]];

// Persist only explicit preferences. A hidden descendant keeps its own choices.
function read(key:string, entries:Entry[]):Saved[] {
  try {
    const saved:unknown = JSON.parse(window.localStorage.getItem(key) || "[]");
    if (!Array.isArray(saved)) return [];
    const urls = new Map(entries.map(e => [e.id, e.ref.url]));
    return saved.filter(row => Array.isArray(row) && typeof row[1] === "string" && urls.get(row[0]) === row[1]);
  } catch { return []; }
}
function write(key:string, rows:Saved[]) {
  try {
    if (!rows.length && window.localStorage.removeItem) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(rows));
  } catch { /* Keep in-memory controls usable when storage is unavailable. */ }
}

export function loadFolds(scope:string, entries:Entry[], ui:Folds) {
  if (!scope || !entries.length) return;
  for (const [id,,...prefs] of read("code-outline:outline:"+scope, entries)) {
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
  write("code-outline:outline:"+scope, rows);
}

// Inline ranges belong to a particular parent preview, independently of stand-alone panels.
export function sectionFolds(scope:string, parent:Entry, children:Entry[]) {
  const key = "code-outline:sections:"+JSON.stringify([scope,parent.id,parent.ref.url]);
  return {
    load:() => scope && children.length ? read(key,children).map(([id]) => id) : [],
    save:(ids:string[]) => {
      if (!scope) return;
      const folded = new Set(ids);
      write(key,children.filter(e => folded.has(e.id)).map(e => [e.id,e.ref.url]));
    },
  };
}
