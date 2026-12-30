import {hasControlCharacter} from "./text-validation";
import {gitSource,type LocalGit} from "./local-git";
import { requestUrl } from "obsidian";

export type Ref = { repo: string; sha: string; path: string; start: number; end: number; url: string };

export function parseRef(url: string): Ref | null {
  const match = /^(?:https:\/\/github\.com\/|co-git:\/\/)([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/blob\/([a-fA-F0-9]{40})\/([^?#]+)#L([1-9]\d*)(?:-L([1-9]\d*))?$/.exec(url);
  if (!match) return null;
  const [, owner, name, hash, encoded, first, last] = match;
  if ([owner, name].some(s => s === "." || s === "..")) return null;
  let parts: string[];
  try { parts = encoded.split("/").map(s => decodeURIComponent(s)); } catch { return null; }
  if (parts.some(s => !s || s === "." || s === ".." || hasControlCharacter(s)||/[/\\\x7f]/.test(s))) return null;
  const start = Number(first), end = Number(last || first);
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || end < start) return null;
  const internal=url.startsWith("co-git://");
  const repo = (internal?"local:":"")+owner + "/" + name, sha = hash.toLowerCase(), path = parts.join("/");
  if (parts.some(s => /[\ud800-\udfff]/u.test(s))) return null;
  const canonical = (internal?'co-git://':'https://github.com/') + owner + '/' + name + '/blob/' + sha + '/' + parts.map(s => encodeURIComponent(s).replaceAll('(', '%28').replaceAll(')', '%29')).join('/') + '#L' + start + (end === start ? '' : '-L' + end);
  return { repo, sha, path, start, end, url: canonical };
}

export function snippet(lines: string[], ref: Ref): string[] {
  if (!Number.isSafeInteger(ref.start) || !Number.isSafeInteger(ref.end) || ref.start < 1 || ref.end < ref.start || ref.end > lines.length) return [];
  return lines.slice(ref.start - 1, ref.end);
}

export function suggestTitle(lines: string[], ref: Ref): string {
  const selected = snippet(lines, ref);
  for (const raw of selected) {
    const s = raw.trim();
    const structure = /^(?:typedef\s+|pub\s+)?(?:struct|class|enum|union|interface)\s+([A-Za-z_]\w*)\s*(?:[<{:]|$)/.exec(s);
    if (structure) return structure[1];
    const branch = /^(if|else\s+if|switch|match|while|for)\s*(\([^\n]*\)|.+?)(?:\s*\{|$)/.exec(s);
    if (branch) return (branch[1] + " " + branch[2]).trim();
    const rust = /\bfn\s+([A-Za-z_]\w*)\s*(?:<[^>]*>)?\s*\(/.exec(s);
    if (rust) return rust[1] + "()";
    const c = /\b([A-Za-z_]\w*)\s*\([^;{}]*\)\s*(?:\{|$)/.exec(s);
    if (c && !["return", "sizeof"].includes(c[1])) return c[1] + "()";
    const call = /\b([a-zA-Z_]\w*)\s*\(/.exec(s);
    if (call && !s.startsWith("return ") && !s.startsWith("/*") && !s.startsWith("*") && !s.startsWith("//")) return call[1] + "()";
    const ret = /^return\b.*?;?$/.exec(s);
    if (ret) return ret[0];
    const arm = /^(case\s+[^:]+|default)\s*:|^(.+?)\s*=>/.exec(s);
    if (arm) return arm[1] || arm[2];
  }
  return ref.path.split("/").pop() + ":" + ref.start;
}

type Entry = { key: string; content: string; used: number };
const MAX_ENTRIES = 32;
const MAX_CHARS = 24 * 1024 * 1024;
const encodedPath = (ref: Ref) => ref.path.split("/").map(encodeURIComponent).join("/");
const rawUrl = (ref: Ref) => "https://raw.githubusercontent.com/" + ref.repo + "/" + ref.sha + "/" + encodedPath(ref);

async function downloadSource(ref: Ref): Promise<string> {
  const raw = await requestUrl({ url: rawUrl(ref), throw: false }).catch(() => null);
  if (raw?.status === 200) return raw.text;

  const reason = (status?: number) => status ? "HTTP " + status : "网络连接失败";
  const failure = "源码下载失败（GitHub Raw " + reason(raw?.status);
  // Do not spend API quota retrying invalid links, access errors or rate limits.
  if (raw && raw.status !== 408 && raw.status < 500) throw new Error(failure + "）");

  const api = await requestUrl({
    url: "https://api.github.com/repos/" + ref.repo + "/contents/" + encodedPath(ref) + "?ref=" + ref.sha,
    headers: { Accept: "application/vnd.github.raw+json" },
    throw: false
  }).catch(() => null);
  if (api?.status === 200) return api.text;
  throw new Error(failure + "，GitHub API " + reason(api?.status) + "）");
}

// A final newline terminates the last source line; it does not add another addressable line.
function splitSource(text: string): string[] {
  if (!text) return [];
  return text.replace(/\r?\n$/, "").split(/\r?\n/);
}

const SOURCE_DB_VERSION = 1;

export class SourceStore {
  local?:LocalGit;
  openEditor?:(ref:Ref)=>void;
  private memory = new Map<string, string>();
  private pending = new Map<string, Promise<string[]>>();
  private db: Promise<IDBDatabase | null> | null = null;
  private generation = 0;
  constructor(private loader?: (url: string) => Promise<string>) {}

  private open(): Promise<IDBDatabase | null> {
    if (!this.db) this.db = new Promise(resolve => {
      try {
        if (typeof indexedDB === "undefined") { resolve(null); return; }
        const req = indexedDB.open("code-outline-sources", SOURCE_DB_VERSION);
        req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains("files")) req.result.createObjectStore("files", { keyPath: "key" }); };
        req.onsuccess = () => { req.result.onversionchange = () => { req.result.close(); this.db = null; }; resolve(req.result); };
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
      } catch { resolve(null); }
    });
    return this.db;
  }

  private async read(key: string): Promise<string | undefined> {
    const db = await this.open();
    if (!db) return undefined;
    return new Promise(resolve => {
      try {
        const req = db.transaction("files", "readonly").objectStore("files").get(key);
        req.onsuccess = () => resolve((req.result as Entry | undefined)?.content);
        req.onerror = () => resolve(undefined);
      } catch { resolve(undefined); }
    });
  }

  private async save(key: string, content: string): Promise<void> {
    const db = await this.open();
    if (!db || content.length > MAX_CHARS) return;
    await new Promise<void>(resolve => {
      try {
        const tx = db.transaction("files", "readwrite"), store = tx.objectStore("files");
        store.put({ key, content, used: Date.now() });
        const req = store.getAll();
        req.onsuccess = () => {
          const entries = (req.result as Entry[]).sort((a, b) => b.used - a.used);
          let chars = 0;
          entries.forEach((entry, i) => {
            chars += entry.content.length;
            if (i >= MAX_ENTRIES || chars > MAX_CHARS) store.delete(entry.key);
          });
        };
        tx.oncomplete = tx.onerror = tx.onabort = () => resolve();
      } catch { resolve(); }
    });
  }

  // Navigation can inspect already-read files, without invoking Git or HTTP.
  private localCache=new Map<string,{lines:string[];size:number}>();
  private cacheKey(ref:Ref){return ref.repo.toLowerCase()+"/"+ref.sha+"/"+ref.path;}
  // One key scan bounds IndexedDB reads by cache size even in a large vault.
  async cachedKeys(){
    const db=await this.open();
    const keys=new Set([...this.localCache.keys(),...this.memory.keys()]);
    if(db)await new Promise<void>(resolve=>{
      try{
        const req=db.transaction("files","readonly").objectStore("files").getAllKeys();
        req.onsuccess=()=>{for(const k of req.result)keys.add(String(k));resolve();};
        req.onerror=()=>resolve();
      }catch{resolve();}
    });
    return (ref:Ref)=>keys.has(this.cacheKey(ref));
  }
  async cached(ref:Ref){
    const key=this.cacheKey(ref);
    const local=this.localCache.get(key);
    if(local)return local.lines;
    if(ref.repo.startsWith("local:"))return;
    const text=this.memory.get(key)??await this.read(key);
    return text===undefined?undefined:splitSource(text);
  }

  async get(ref: Ref, checkRange=true): Promise<string[]> {
    const internal=ref.repo.startsWith("local:")||ref.url.startsWith("co-git://");
    const map=this.local?.mapping(ref.repo);
    if(internal&&!map)throw Error("内部仓库未绑定，请配置本机 Git 仓库。");
    if(map){
      let lines:string[]|undefined;
      try{lines=splitSource((await gitSource(ref,map)).data);}
      catch(e){if(internal||!map.fallback)throw e;}
      if(lines){
        if(checkRange&&!snippet(lines,ref).length)throw Error("链接行号超出本地提交中的文件范围。");
        const key=this.cacheKey(ref);
        this.localCache.delete(key);
        this.localCache.set(key,{lines,size:lines.reduce((sum,row)=>sum+row.length+1,0)});
        let size=0,count=0;
        for(const [id,file] of [...this.localCache].reverse()){
          size+=file.size;
          if(size>MAX_CHARS||++count>MAX_ENTRIES)this.localCache.delete(id);
        }
        return lines;
      }
    }
    return this.remote(ref);
  }

  private async remote(ref:Ref):Promise<string[]> {
    const key=this.cacheKey(ref);
    const cached = this.memory.get(key);
    if (cached !== undefined) return splitSource(cached);
    let job = this.pending.get(key);
    if (!job) {
      const generation = this.generation;
      job = (async () => {
        let content = await this.read(key);
        if (content === undefined) {
          content = await (this.loader ? this.loader(rawUrl(ref)) : downloadSource(ref));
          if (generation === this.generation) await this.save(key, content);
        }
        if (generation === this.generation && content.length <= MAX_CHARS) {
          this.memory.delete(key);
          this.memory.set(key, content);
          let total = Array.from(this.memory.values()).reduce((n, v) => n + v.length, 0);
          while (this.memory.size > MAX_ENTRIES || total > MAX_CHARS) {
            const oldest = this.memory.keys().next().value as string;
            total -= this.memory.get(oldest)!.length;
            this.memory.delete(oldest);
          }
        }
        return splitSource(content);
      })();
      this.pending.set(key, job);
      const current = job;
      void job.then(() => { if (this.pending.get(key) === current) this.pending.delete(key); }, () => { if (this.pending.get(key) === current) this.pending.delete(key); });
    }
    return job;
  }

  close(): void {
    this.generation++;
    this.localCache.clear();this.memory.clear();
    this.pending.clear();
    void this.db?.then(db => db?.close());
    this.db = null;
  }

  async clear(): Promise<void> {
    this.generation++;
    this.localCache.clear();this.memory.clear();
    this.pending.clear();
    const db = await this.open();
    if (!db) return;
    await new Promise<void>((resolve, reject) => {
      try {
        const tx = db.transaction("files", "readwrite");
        tx.objectStore("files").clear();
        tx.oncomplete = () => resolve();
        tx.onerror = tx.onabort = () => reject(new Error("缓存清除失败"));
      } catch (error) { reject(error instanceof Error?error:Error(String(error))); }
    });
  }
}
