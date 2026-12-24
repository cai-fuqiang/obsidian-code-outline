"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/main.ts
var main_exports = {};
__export(main_exports, {
  default: () => CodeOutlinePlugin
});
module.exports = __toCommonJS(main_exports);

// src/order.ts
var import_state = require("@codemirror/state");
var import_obsidian2 = require("obsidian");

// src/local-state.ts
var LOCAL_VERSION = 1;
var prefix = "code-outline:v" + LOCAL_VERSION + ":";
function readState(storage, key) {
  return storage?.getItem(prefix + key) ?? storage?.getItem("code-outline:" + key);
}
function writeState(storage, key, data) {
  storage?.setItem(prefix + key, data);
}

// src/reading-state.ts
var import_obsidian = require("obsidian");
var ids = (value) => Array.isArray(value) ? value.filter((s) => typeof s === "string") : [];
var pixel = (v) => Number.isFinite(v) ? v : 0;
function noteScope(app, path) {
  if (!app || !path) return "";
  const adapter = app.vault?.adapter;
  const vault = adapter && "getBasePath" in adapter && typeof adapter.getBasePath === "function" ? adapter.getBasePath() : app.vault?.getName?.();
  return JSON.stringify([vault, path]);
}
function readingState(app, view) {
  const path = view.state.field(import_obsidian.editorInfoField, false)?.file?.path;
  const key = "reader:" + noteScope(app, path) + ":";
  const storage = () => path ? view.dom.ownerDocument.defaultView?.localStorage : void 0;
  return {
    last() {
      try {
        return readState(storage(), key + "last");
      } catch {
        return null;
      }
    },
    load(entry, entries) {
      try {
        const s = JSON.parse(readState(storage(), key + entry.id) || "null");
        if (s?.id !== entry.id || s.url !== entry.ref.url) return;
        const p = s.position;
        const urls = s.refs && new Map(entries().map((e) => [e.id, e.ref.url]));
        const matching = (id) => !urls || urls.has(id) && urls.get(id) === s.refs?.[id];
        return {
          ...s,
          width: pixel(s.width) || 26,
          collapsed: ids(s.collapsed).filter(matching),
          details: ids(s.details).filter(matching),
          top: pixel(s.top),
          left: pixel(s.left),
          line: pixel(s.line),
          offset: pixel(s.offset),
          position: p && {
            top: pixel(p.top),
            left: pixel(p.left),
            folded: ids(p.folded).filter(matching),
            before: Math.max(0, Math.floor(pixel(p.before))),
            after: Math.max(0, Math.floor(pixel(p.after))),
            contextOpen: p.contextOpen === true
          }
        };
      } catch {
        return;
      }
    },
    save(s, entries) {
      try {
        const hidden = /* @__PURE__ */ new Set([...s.collapsed, ...s.details, ...s.position?.folded || []]);
        const refs = Object.fromEntries(entries.filter((e) => hidden.has(e.id)).map((e) => [e.id, e.ref.url]));
        writeState(storage(), key + s.id, JSON.stringify({ ...s, refs }));
        writeState(storage(), key + "last", s.id);
      } catch {
      }
    }
  };
}
function bookmark(code, active) {
  const top = code.getBoundingClientRect().top;
  const rows = code.querySelectorAll(".co-preview-row:not([hidden])");
  let lo = 0, hi = rows.length;
  while (lo < hi) {
    const mid = lo + hi >>> 1;
    if (rows[mid].getBoundingClientRect().bottom <= top) lo = mid + 1;
    else hi = mid;
  }
  const row = rows[lo];
  return {
    active,
    line: Number(row?.dataset.line) || 0,
    offset: row ? row.getBoundingClientRect().top - top : 0,
    top: code.scrollTop,
    left: code.scrollLeft
  };
}
function restorePosition(code, mark) {
  code.scrollTop = mark.top;
  code.scrollLeft = mark.left;
  const row = code.querySelector('.co-preview-row[data-line="' + mark.line + '"]');
  if (row && !row.hidden && row.offsetHeight)
    code.scrollTop += row.getBoundingClientRect().top - code.getBoundingClientRect().top - mark.offset;
}

// src/order.ts
var orderChanged = import_state.StateEffect.define();
var OrderControls = class {
  constructor(app, run) {
    this.app = app;
    this.run = run;
    this.cache = /* @__PURE__ */ new Map();
  }
  scope(view) {
    return noteScope(this.app, view.state.field(import_obsidian2.editorInfoField, false)?.file?.path);
  }
  settings(scope) {
    let prefs = this.cache.get(scope);
    if (!prefs) {
      prefs = { numbered: false, manual: /* @__PURE__ */ new Set() };
      if (scope) try {
        const raw = JSON.parse(readState(window.localStorage, "order:" + scope) || "{}");
        prefs.numbered = raw.numbered === true;
        if (Array.isArray(raw.manual)) {
          for (const id of raw.manual)
            if (typeof id === "string") prefs.manual.add(id);
        }
      } catch {
      }
      this.cache.set(scope, prefs);
    }
    return prefs;
  }
  save(view) {
    const scope = this.scope(view), prefs = this.settings(scope);
    if (scope) try {
      writeState(window.localStorage, "order:" + scope, JSON.stringify({ numbered: prefs.numbered, manual: [...prefs.manual] }));
    } catch {
    }
  }
  manual(view, id, enabled = true) {
    if (!id) return;
    const prefs = this.settings(this.scope(view));
    if (enabled) prefs.manual.add(id);
    else prefs.manual.delete(id);
    this.save(view);
  }
  toggleNumbers(view) {
    const prefs = this.settings(this.scope(view));
    prefs.numbered = !prefs.numbered;
    this.save(view);
    view.dispatch({ effects: orderChanged.of(null) });
  }
  clear() {
    if (this.drag?.target) delete this.drag.target.dataset.coDrop;
    this.drag = void 0;
  }
  bind(view, row, line, slot, numbered, root) {
    const { entry, ordinal } = row;
    const fixed = entry.id === root;
    const handle = slot.createEl("button", { type: "button", cls: "co-grip" });
    handle.dataset.orderId = entry.id;
    handle.title = fixed ? "子节点排序" : "拖动排序 · Shift 跨层级 · 右键更多操作";
    handle.setAttribute("aria-label", "调整顺序 " + entry.title);
    (0, import_obsidian2.setIcon)(handle, fixed ? "list-ordered" : "grip-vertical");
    let number;
    const showNumber = (on) => {
      if (!on) {
        number?.remove();
        number = void 0;
        return;
      }
      if (number) return;
      number = slot.createSpan({ cls: "co-ordinal", text: ordinal.split(".").at(-1) });
      handle.after(number);
      number.title = ordinal;
      number.setAttribute("aria-label", "编号 " + ordinal);
    };
    showNumber(numbered);
    const run = (request) => this.run(view, entry, request, root);
    const menu = (event) => {
      event.preventDefault();
      event.stopPropagation();
      const popup = new import_obsidian2.Menu();
      const item = (label2, action) => popup.addItem((i) => i.setTitle(label2).onClick(action));
      if (!fixed) {
        for (const [type, label2] of [
          ["up", "上移"],
          ["down", "下移"],
          ["first", "移到最前"],
          ["last", "移到最后"],
          ["chooseBefore", "移到指定节点之前…"],
          ["chooseAfter", "移到指定节点之后…"],
          ["edit", "修改父节点…"]
        ])
          item(label2, () => run({ type }));
        popup.addSeparator();
      }
      if (row.hasChildren) item("按源码行号整理子节点", () => run({ type: "sort" }));
      const manual = this.settings(this.scope(view)).manual.has(entry.id);
      item(manual ? "新子节点改为按源码行号插入" : "新子节点改为手动排序", () => {
        this.manual(view, entry.id, !manual);
        new import_obsidian2.Notice(manual ? "新子节点将按源码行号插入。" : "新子节点将追加到末尾。");
      });
      popup.showAtMouseEvent(event);
    };
    handle.onclick = menu;
    line.addEventListener("contextmenu", (event) => {
      if (!event.target.closest("a,input,textarea,select,.co-reader-detail,.co-note,.co-reader-note")) menu(event);
    });
    if (!fixed) {
      handle.draggable = true;
      handle.ondragstart = (e) => {
        if (!e.dataTransfer) return;
        e.stopPropagation();
        this.clear();
        this.drag = { view, root, row, doc: view.state.doc };
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("application/x-code-outline-node", entry.id);
      };
      handle.ondragend = () => this.clear();
      line.addEventListener("keydown", (e) => {
        if (e.isComposing || e.ctrlKey || e.metaKey || !e.target.matches(".co-grip,.co-title,.co-reader-name")) return;
        if (e.key === "Escape" && e.target === handle) {
          e.preventDefault();
          e.stopPropagation();
          line.querySelector(".co-title,.co-reader-name")?.focus();
          return;
        }
        let type;
        if (e.altKey && e.key === "ArrowUp") type = e.shiftKey ? "first" : "up";
        if (e.altKey && e.key === "ArrowDown") type = e.shiftKey ? "last" : "down";
        if (e.key === "Tab" && !e.altKey && e.target === handle) type = e.shiftKey ? "outdent" : "indent";
        if (!type) return;
        e.preventDefault();
        e.stopPropagation();
        if (type === "outdent" && root && row.parent === root) return;
        run({ type });
      });
    }
    const drop = (e) => {
      const d = this.drag;
      if (!d || d.view !== view || d.root !== root) return;
      e.preventDefault();
      e.stopPropagation();
      if (d.target) delete d.target.dataset.coDrop;
      const rect = line.getBoundingClientRect();
      const y = (e.clientY - rect.top) / Math.max(1, rect.height);
      const type = e.shiftKey && y >= 0.25 && y <= 0.75 ? "inside" : y < 0.5 ? "before" : "after";
      const allowed = d.doc === view.state.doc && d.row.block === row.block && d.row.entry.id !== entry.id && !row.ordinal.startsWith(d.row.ordinal + ".") && (!fixed || type === "inside") && (e.shiftKey || d.row.parent === row.parent);
      if (e.dataTransfer) e.dataTransfer.dropEffect = allowed ? "move" : "none";
      if (e.type === "drop") {
        this.clear();
        if (allowed) this.run(view, d.row.entry, { type, target: entry.id, cross: e.shiftKey }, root);
      } else if (allowed) {
        line.dataset.coDrop = type;
        d.target = line;
      }
    };
    line.ondragover = drop;
    line.ondrop = drop;
    line.ondragleave = (e) => {
      if (!(e.relatedTarget instanceof Node) || !line.contains(e.relatedTarget)) delete line.dataset.coDrop;
    };
    return showNumber;
  }
};

// src/definitions.ts
var import_obsidian7 = require("obsidian");

// src/style.ts
var colors = {
  default: "默认",
  purple: "紫色",
  blue: "蓝色",
  green: "绿色",
  orange: "橙色",
  red: "红色"
};
var icons = {
  "square-function": "函数符号",
  layers: "层叠",
  "arrow-up-right": "调用箭头",
  none: "无图标",
  star: "重点",
  "git-branch": "分支",
  "circle-help": "疑问",
  "triangle-alert": "注意",
  lightbulb: "想法",
  bookmark: "书签",
  "check-circle": "已确认"
};
var plain = { color: "default", icon: "none" };
function styleMarker({ color, icon } = plain, force = false) {
  return !force && color === "default" && icon === "none" ? "" : " <!-- co-style " + color + " " + icon + " -->";
}
function parseStyle(body) {
  const match = /(?:^| )<!-- co-style ([a-z]+) ([a-z-]+) -->$/.exec(body);
  if (!match || !Object.hasOwn(colors, match[1]) || !Object.hasOwn(icons, match[2]))
    return { style: plain, note: body };
  return { style: { color: match[1], icon: match[2] }, note: body.slice(0, match.index) };
}

// src/kinds.ts
var kinds = {
  function: { label: "函数定义", color: "purple", icon: "square-function" },
  block: { label: "逻辑块", color: "blue", icon: "layers" },
  flow: { label: "控制流", color: "orange", icon: "git-branch" },
  call: { label: "函数调用", color: "green", icon: "arrow-up-right" }
};
function kindStyle(kind) {
  if (!kind) return { ...plain };
  const { color, icon } = kinds[kind];
  return { color, icon };
}
function kindSelector(parent, kind, cls) {
  const select = parent.createEl("select", { cls, attr: { "aria-label": "节点类型" } });
  select.createEl("option", { text: "普通节点" }).value = "";
  for (const [id, item] of Object.entries(kinds)) select.createEl("option", { text: item.label }).value = id;
  select.value = kind || "";
  return select;
}
function targetParts(link) {
  const match = /^([^#|\[\]\r\n]*)#\^(co-[a-zA-Z0-9-]+)$/.exec(link);
  if (match) return { file: match[1], id: match[2] };
}
function typeMarker({ kind, target }) {
  if (!kind) return "";
  if (target && (kind !== "call" || !targetParts(target))) throw Error("函数定义引用无效");
  return " <!-- co-type " + kind + " -->" + (target ? " [[" + target + "|函数定义]]" : "");
}

// src/folds.ts
var flags = ["group", "tree", "source", "detail", "lastSource", "inline"];
function read(key, entries) {
  try {
    const saved = JSON.parse(readState(window.localStorage, key) || "[]");
    if (!Array.isArray(saved)) return [];
    const urls = new Map(entries.map((e) => [e.id, e.ref.url]));
    return saved.filter((row) => Array.isArray(row) && typeof row[1] === "string" && urls.get(row[0]) === row[1]);
  } catch {
    return [];
  }
}
function write(key, rows) {
  try {
    writeState(window.localStorage, key, JSON.stringify(rows));
  } catch {
  }
}
function loadFolds(scope, entries, ui) {
  if (!scope || !entries.length) return;
  for (const [id, , ...prefs] of read("outline:" + scope, entries)) {
    for (const flag of flags) if (prefs.includes(flag)) ui[flag].add(id);
  }
}
function saveFolds(scope, entries, ui) {
  if (!scope) return;
  const rows = [];
  for (const { id, ref } of entries) {
    const prefs = flags.filter((flag) => ui[flag].has(id));
    if (prefs.length) rows.push([id, ref.url, ...prefs]);
  }
  write("outline:" + scope, rows);
}
function sectionFolds(scope, parent, children) {
  const key = "sections:" + JSON.stringify([scope, parent.id, parent.ref.url]);
  return {
    load: () => scope && children.length ? read(key, children).map(([id]) => id) : [],
    save: (ids2) => {
      if (!scope) return;
      const folded = new Set(ids2);
      write(key, children.filter((e) => folded.has(e.id)).map((e) => [e.id, e.ref.url]));
    }
  };
}

// src/ranges.ts
function fileRange(ref, start, end) {
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 1 || end < start) throw Error("源码行号无效。");
  const url = ref.url.split("#")[0] + "#L" + start + (start === end ? "" : "-L" + end);
  return { ...ref, start, end, url };
}
function sameFile(a, b) {
  return a.url.split("#")[0] === b.url.split("#")[0];
}
function contains(outer, inner) {
  return sameFile(outer, inner) && outer.start <= inner.start && outer.end >= inner.end;
}
function relation(source, selected) {
  if (contains(source, selected)) return "inside";
  return selected.end < source.start || selected.start > source.end || !sameFile(source, selected) ? "outside" : "overlap";
}
function expanded(source, selected) {
  if (!sameFile(source, selected)) throw Error("只能扩展同一提交、同一文件中的选区。");
  const start = Math.min(source.start, selected.start), end = Math.max(source.end, selected.end);
  return fileRange(source, start, end);
}
function label(ref) {
  return "L" + ref.start + (ref.start === ref.end ? "" : "–" + ref.end);
}
function sections(original, selection) {
  if (!contains(original, selection) || original.url === selection.url)
    throw Error("请选择原区间的一部分再拆分。");
  const result = [selection];
  if (selection.start > original.start) result.unshift(fileRange(original, original.start, selection.start - 1));
  if (selection.end < original.end) result.push(fileRange(original, selection.end + 1, original.end));
  return result;
}
function descendants(rows, at) {
  const root = rows[at];
  const path = [root.entry];
  const found = [];
  for (let i = at + 1; i < rows.length; i++) {
    const row = rows[i];
    if (row.block !== root.block || row.depth <= root.depth) break;
    path.length = row.depth - root.depth;
    if (contains(root.entry.ref, row.entry.ref)) {
      found.push({ ...row.entry, ancestors: path.map((e) => e.id), path: [...path, row.entry].map((e) => e.title).join(" › ") });
    }
    path.push(row.entry);
  }
  return found;
}
function parentChoices(root, children, selection) {
  const matches = children.filter((e) => e.ref.url !== selection.url && contains(e.ref, selection));
  const sorted = matches.sort((a, b) => a.ref.end - a.ref.start - (b.ref.end - b.ref.start));
  const first = sorted[0];
  const id = !first ? root.id : sorted.slice(1).every((e) => e.ref.url !== first.ref.url && contains(e.ref, first.ref)) ? first.id : "";
  return { matches: sorted, id };
}

// src/source.ts
var import_obsidian3 = require("obsidian");
function parseRef(url) {
  const match = /^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/blob\/([a-fA-F0-9]{40})\/([^?#]+)#L([1-9]\d*)(?:-L([1-9]\d*))?$/.exec(url);
  if (!match) return null;
  const [, owner, name, hash, encoded, first, last] = match;
  if ([owner, name].some((s) => s === "." || s === "..")) return null;
  let parts2;
  try {
    parts2 = encoded.split("/").map((s) => decodeURIComponent(s));
  } catch {
    return null;
  }
  if (parts2.some((s) => !s || s === "." || s === ".." || /[\/\\\x00-\x1f\x7f]/.test(s))) return null;
  const start = Number(first), end = Number(last || first);
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || end < start) return null;
  const repo = owner + "/" + name, sha = hash.toLowerCase(), path = parts2.join("/");
  if (parts2.some((s) => /[\ud800-\udfff]/u.test(s))) return null;
  const canonical = "https://github.com/" + repo + "/blob/" + sha + "/" + parts2.map((s) => encodeURIComponent(s).replaceAll("(", "%28").replaceAll(")", "%29")).join("/") + "#L" + start + (end === start ? "" : "-L" + end);
  return { repo, sha, path, start, end, url: canonical };
}
function snippet(lines, ref) {
  if (!Number.isSafeInteger(ref.start) || !Number.isSafeInteger(ref.end) || ref.start < 1 || ref.end < ref.start || ref.end > lines.length) return [];
  return lines.slice(ref.start - 1, ref.end);
}
function suggestTitle(lines, ref) {
  const selected = snippet(lines, ref);
  for (const raw of selected) {
    const s = raw.trim();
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
var MAX_ENTRIES = 32;
var MAX_CHARS = 24 * 1024 * 1024;
var rawUrl = (ref) => "https://raw.githubusercontent.com/" + ref.repo + "/" + ref.sha + "/" + ref.path.split("/").map(encodeURIComponent).join("/");
function splitSource(text) {
  if (!text) return [];
  return text.replace(/\r?\n$/, "").split(/\r?\n/);
}
var SOURCE_DB_VERSION = 1;
var SourceStore = class {
  constructor(loader = async (url) => {
    const response = await (0, import_obsidian3.requestUrl)({ url, throw: false });
    if (response.status < 200 || response.status >= 300) throw new Error("源码下载失败（HTTP " + response.status + "）");
    return response.text;
  }) {
    this.loader = loader;
    this.memory = /* @__PURE__ */ new Map();
    this.pending = /* @__PURE__ */ new Map();
    this.db = null;
    this.generation = 0;
  }
  open() {
    if (!this.db) this.db = new Promise((resolve) => {
      try {
        if (typeof indexedDB === "undefined") {
          resolve(null);
          return;
        }
        const req = indexedDB.open("code-outline-sources", SOURCE_DB_VERSION);
        req.onupgradeneeded = () => {
          if (!req.result.objectStoreNames.contains("files")) req.result.createObjectStore("files", { keyPath: "key" });
        };
        req.onsuccess = () => {
          req.result.onversionchange = () => {
            req.result.close();
            this.db = null;
          };
          resolve(req.result);
        };
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    return this.db;
  }
  async read(key) {
    const db = await this.open();
    if (!db) return void 0;
    return new Promise((resolve) => {
      try {
        const req = db.transaction("files", "readonly").objectStore("files").get(key);
        req.onsuccess = () => resolve(req.result?.content);
        req.onerror = () => resolve(void 0);
      } catch {
        resolve(void 0);
      }
    });
  }
  async save(key, content) {
    const db = await this.open();
    if (!db || content.length > MAX_CHARS) return;
    await new Promise((resolve) => {
      try {
        const tx = db.transaction("files", "readwrite"), store = tx.objectStore("files");
        store.put({ key, content, used: Date.now() });
        const req = store.getAll();
        req.onsuccess = () => {
          const entries = req.result.sort((a, b) => b.used - a.used);
          let chars = 0;
          entries.forEach((entry, i) => {
            chars += entry.content.length;
            if (i >= MAX_ENTRIES || chars > MAX_CHARS) store.delete(entry.key);
          });
        };
        tx.oncomplete = tx.onerror = tx.onabort = () => resolve();
      } catch {
        resolve();
      }
    });
  }
  async get(ref) {
    const key = ref.repo.toLowerCase() + "/" + ref.sha + "/" + ref.path;
    const cached = this.memory.get(key);
    if (cached !== void 0) return splitSource(cached);
    let job = this.pending.get(key);
    if (!job) {
      const generation = this.generation;
      job = (async () => {
        let content = await this.read(key);
        if (content === void 0) {
          content = await this.loader(rawUrl(ref));
          if (generation === this.generation) await this.save(key, content);
        }
        if (generation === this.generation && content.length <= MAX_CHARS) {
          this.memory.delete(key);
          this.memory.set(key, content);
          let total = Array.from(this.memory.values()).reduce((n, v) => n + v.length, 0);
          while (this.memory.size > MAX_ENTRIES || total > MAX_CHARS) {
            const oldest = this.memory.keys().next().value;
            total -= this.memory.get(oldest).length;
            this.memory.delete(oldest);
          }
        }
        return splitSource(content);
      })();
      this.pending.set(key, job);
      const current = job;
      void job.then(() => {
        if (this.pending.get(key) === current) this.pending.delete(key);
      }, () => {
        if (this.pending.get(key) === current) this.pending.delete(key);
      });
    }
    return job;
  }
  close() {
    this.generation++;
    this.memory.clear();
    this.pending.clear();
    void this.db?.then((db) => db?.close());
    this.db = null;
  }
  async clear() {
    this.generation++;
    this.memory.clear();
    this.pending.clear();
    const db = await this.open();
    if (!db) return;
    await new Promise((resolve, reject) => {
      try {
        const tx = db.transaction("files", "readwrite");
        tx.objectStore("files").clear();
        tx.oncomplete = () => resolve();
        tx.onerror = tx.onabort = () => reject(new Error("缓存清除失败"));
      } catch (error) {
        reject(error);
      }
    });
  }
};

// src/annotations.ts
function canAttach(ref, line, url) {
  return ref.url.split("#")[0] === url.split("#")[0] && line >= ref.start && line <= ref.end;
}
function readAnnotation(body, ref) {
  const match = /^\[L(\d+)\]\((https:\/\/[^\s)]+)\)\s+💬\s+(.+)$/u.exec(body);
  if (!match) return null;
  const anchor = parseRef(match[2]);
  if (!anchor || anchor.start !== Number(match[1]) || anchor.start !== anchor.end || !canAttach(ref, anchor.start, anchor.url)) return null;
  return [anchor.start, match[3]];
}
function encodeAnnotation(ref, line, text) {
  if (!Number.isSafeInteger(line) || !canAttach(ref, line, ref.url) || !text.trim() || /[\r\n]/.test(text) || /\^[\w-]+\s*$/.test(text)) throw Error("行批注应为单行，末尾不能包含块 ID。");
  return "[L" + line + "](" + ref.url.split("#")[0] + "#L" + line + ") 💬 " + text.trim();
}
function sameNotes(a, b) {
  if (a.size !== b.size) return false;
  for (const [line, text] of a) if (b.get(line) !== text) return false;
  return true;
}

// src/outline.ts
var import_state2 = require("@codemirror/state");
var import_view = require("@codemirror/view");
var import_obsidian6 = require("obsidian");

// src/navigation.ts
var import_obsidian4 = require("obsidian");

// src/structure.ts
function scanC(lines) {
  const clean = [], pairs = [];
  const stack = [];
  const closing = { ")": "(", "]": "[", "}": "{" };
  let comment = false, quote = "", continuation = false, epoch = 0;
  for (const raw of lines) {
    const line = clean.length + 1;
    let text = "";
    for (let i = 0; i < raw.length; i++) {
      const c = raw[i], next = raw[i + 1];
      if (comment) {
        if (c === "*" && next === "/") {
          comment = false;
          text += "  ";
          i++;
        } else text += " ";
      } else if (quote) {
        text += " ";
        if (c === "\\" && next) {
          text += " ";
          i++;
        } else if (c === quote) quote = "";
      } else if (c === "/" && next === "/") {
        break;
      } else if (c === "/" && next === "*") {
        comment = true;
        text += "  ";
        i++;
      } else if (c === "'" || c === '"') {
        quote = c;
        text += " ";
      } else text += c;
    }
    if (quote && !raw.endsWith("\\")) {
      quote = "";
      epoch++;
    }
    if (continuation || /^\s*#/.test(text) || raw.endsWith("\\")) {
      continuation = raw.endsWith("\\");
      epoch++;
      clean.push("");
      continue;
    }
    clean.push(text);
    for (let column = 0; column < text.length; column++) {
      const c = text[column];
      if ("([{".includes(c)) {
        stack.push({ token: c, at: { line, column }, epoch });
        continue;
      }
      if (!closing[c]) continue;
      const top = stack.pop();
      if (!top || top.token !== closing[c]) {
        epoch++;
        stack.length = 0;
        continue;
      }
      const open = top.at;
      let start = open.line, functionBody = false;
      if (top.token === "{") {
        let prefix3 = clean[start - 1].slice(0, open.column);
        while (start > 1 && open.line - start < 24 && !/[;{}]/.test(prefix3) && clean[start - 2].trim() && !/[;{}]/.test(clean[start - 2])) {
          start--;
          prefix3 = clean[start - 1] + " " + prefix3;
        }
        const tail = prefix3.slice(Math.max(prefix3.lastIndexOf(";"), prefix3.lastIndexOf("{"), prefix3.lastIndexOf("}")) + 1).trim();
        functionBody = !stack.length && /^[\w\s*]+\b[a-zA-Z_]\w*\s*\([^;{}]*\)\s*$/.test(tail) && !/^(?:(?:for|while|switch|if|else|do)\b|[A-Z0-9_]+\s*\()/.test(tail);
      }
      pairs.push({ open, close: { line, column }, start, functionBody, uncertain: top.epoch !== epoch });
    }
  }
  return {
    pairs,
    clean,
    functionAt: (line) => pairs.find((p) => p.functionBody && !p.uncertain && p.start <= line && p.close.line >= line),
    blockAt: (first, last, expand = false) => pairs.find((p) => !p.uncertain && lines[p.open.line - 1][p.open.column] === "{" && p.start <= first && p.close.line >= last && (!expand || first !== p.start || last !== p.close.line)),
    pairAt: (line, col) => pairs.find((p) => !p.uncertain && [p.open, p.close].some((pt) => pt.line === line && pt.column === col))
  };
}
function flowAt(lines, line) {
  const { clean, pairs } = scanC(lines);
  const text = clean[line - 1] || "";
  const start = /^\s*(?:}\s*)?(else\s+if|if|else|switch|while|for|case|default)\b/.exec(text);
  if (!start) return;
  const keyword = start[1];
  const directive = (n2) => /^\s*#/.test(lines[n2 - 1]) || /\\$/.test(lines[n2 - 1]);
  const finish = (end, title2) => {
    for (let n2 = line; n2 <= end; n2++) if (directive(n2)) return;
    return { end, title: title2.trim().replace(/\s+/g, " ").slice(0, 150) };
  };
  if (keyword === "case" || keyword === "default") {
    const outer = pairs.find((p) => !p.uncertain && p.open.line < line && p.close.line > line && clean[p.open.line - 1][p.open.column] === "{");
    if (!outer || !text.includes(":")) return;
    let last = line;
    for (let n2 = line + 1; n2 < outer.close.line; n2++) {
      if (directive(n2)) return;
      const s = clean[n2 - 1].trim();
      if (/^(?:case\b|default\s*:)/.test(s)) break;
      if (/[{}]/.test(s)) return;
      if (s) last = n2;
    }
    if (!/^(?:break|return|goto|continue)\b.*;\s*$/.test(clean[last - 1].trim())) return;
    return finish(last, text.split(":")[0]);
  }
  let n = line, col = start[0].length;
  if (keyword !== "else") {
    const open = text.indexOf("(", col);
    if (open < 0 || text.slice(col, open).trim()) return;
    const condition = pairs.find((p) => !p.uncertain && p.open.line === line && p.open.column === open);
    if (!condition) return;
    n = condition.close.line;
    col = condition.close.column + 1;
  }
  const title = lines.slice(line - 1, n - 1).concat(lines[n - 1].slice(0, col)).join(" ").replace(/^\s*}\s*/, "");
  while (n <= lines.length && !clean[n - 1].slice(col).trim()) {
    if (directive(n)) return;
    n++;
    col = 0;
  }
  if (n > lines.length || directive(n)) return;
  const body = clean[n - 1].slice(col);
  if (body.trimStart().startsWith("{")) {
    const block = pairs.find((p) => !p.uncertain && p.open.line === n && p.open.column === col + body.indexOf("{"));
    if (!block) return;
    const tail = clean[block.close.line - 1].slice(block.close.column + 1).trim();
    if (tail && !/^else\b/.test(tail)) return;
    return finish(block.close.line, title);
  }
  if (/^\s*(?:if|else|for|while|do|switch)\b/.test(body)) return;
  for (let i = n; i <= Math.min(lines.length, n + 12); i++) {
    const s = i === n ? body : clean[i - 1];
    if (directive(i) || /[{}]/.test(s)) return;
    if (s.includes(";")) return /^[^;]*;\s*$/.test(s) ? finish(i, title) : void 0;
  }
}
function callName(lines, first, last) {
  const text = scanC(lines).clean.slice(first - 1, last).join(" ");
  const match = Array.from(text.matchAll(/\b([a-zA-Z_]\w*)\s*\(/g)).find((m) => !/^(?:if|for|while|switch|return|sizeof|typeof|likely|unlikely)$/.test(m[1]));
  return match?.[1];
}
function localFunctions(lines, name) {
  if (!/^[a-zA-Z_]\w*$/.test(name)) return [];
  const { clean, pairs } = scanC(lines);
  return pairs.filter((p) => {
    if (!p.functionBody || p.uncertain) return false;
    const header = clean.slice(p.start - 1, p.open.line - 1).concat(clean[p.open.line - 1].slice(0, p.open.column)).join(" ");
    return /\b([a-zA-Z_]\w*)\s*\(/.exec(header)?.[1] === name;
  }).map((p) => ({ start: p.start, end: p.close.line }));
}

// src/navigation.ts
function navigation({ rows, ref, lines, code, actions, folded, refresh, select, selected, onJump }) {
  const doc = code.ownerDocument;
  let focus = ref.start, hits = [], current = -1, revealed = false;
  let syntax;
  const scan = () => syntax ?? (syntax = scanC(lines));
  const isC = /\.(?:c|h)$/i.test(ref.path);
  const tools = doc.createElement("div");
  tools.className = "co-search";
  tools.hidden = true;
  code.before(tools);
  const icon = (parent, name, title, act) => {
    const button2 = parent.createEl("button", { type: "button", cls: "co-preview-icon", attr: { title, "aria-label": title } });
    (0, import_obsidian4.setIcon)(button2, name);
    button2.onclick = act;
    return button2;
  };
  const input = tools.createEl("input", { type: "search", cls: "co-find", attr: { placeholder: "查找或 :行号", "aria-label": "函数内搜索" } });
  const count = tools.createSpan({ cls: "co-hit-count", attr: { "aria-live": "polite" } });
  const clear = () => {
    for (const mark of code.querySelectorAll("mark.co-match")) {
      const host = mark.parentNode;
      mark.replaceWith(doc.createTextNode(mark.textContent || ""));
      host?.normalize();
    }
    for (const r of code.querySelectorAll(".co-current,.co-target")) r.classList.remove("co-current", "co-target");
  };
  function paint(found) {
    clear();
    const grouped = /* @__PURE__ */ new Map();
    found.forEach((hit, i) => {
      const list = grouped.get(hit.line) || [];
      list.push({ hit, i });
      grouped.set(hit.line, list);
    });
    for (const [line, group] of grouped) {
      const cell = rows.get(line)?.querySelector(".co-preview-text");
      if (!cell) continue;
      const walker = doc.createTreeWalker(cell, 4);
      const texts = [];
      while (walker.nextNode()) texts.push(walker.currentNode);
      let offset = 0;
      for (const node of texts) {
        const text = node.data;
        const fragment = doc.createDocumentFragment();
        let last = 0;
        for (const { hit, i } of group) {
          const a = Math.max(0, hit.col - offset), b = Math.min(text.length, hit.col + hit.size - offset);
          if (b <= a) continue;
          fragment.append(text.slice(last, a));
          const mark = doc.createElement("mark");
          mark.className = "co-match";
          mark.dataset.match = String(i);
          mark.textContent = text.slice(a, b);
          fragment.append(mark);
          last = b;
        }
        if (last) {
          fragment.append(text.slice(last));
          node.replaceWith(fragment);
        }
        offset += text.length;
      }
    }
  }
  function restore() {
    if (revealed) {
      revealed = false;
      refresh?.();
    }
  }
  function highlight(line, end) {
    code.querySelectorAll(".co-target").forEach((el) => el.classList.remove("co-target"));
    for (let n = line; n <= Math.min(end, ref.end); n++) rows.get(n)?.classList.add("co-target");
  }
  function jump(line, end = line, record = true) {
    const row = rows.get(line);
    if (!row) {
      new import_obsidian4.Notice("行号超出当前函数范围");
      return;
    }
    if (record) onJump?.(line);
    focus = line;
    if (row.hidden || row.classList.contains("co-folded-code")) {
      revealed = true;
      refresh?.(true);
    }
    highlight(line, end);
    code.scrollTop += row.getBoundingClientRect().top - code.getBoundingClientRect().top - code.clientHeight / 3;
  }
  function close() {
    searched = false;
    restore();
    clear();
    tools.hidden = true;
    hits = [];
    current = -1;
    input.value = "";
    count.textContent = "";
  }
  function move(step, record = true) {
    if (!hits.length) return;
    current = (current + step + hits.length) % hits.length;
    jump(hits[current].line, void 0, record);
    code.querySelectorAll(".co-current").forEach((el) => el.classList.remove("co-current"));
    code.querySelectorAll('[data-match="' + current + '"]').forEach((el) => el.classList.add("co-current"));
    const mark = code.querySelector(".co-current");
    if (mark) {
      const box = mark.getBoundingClientRect(), viewport = code.getBoundingClientRect();
      if (box.left < viewport.left + 90 || box.right > viewport.right) code.scrollLeft += box.left - viewport.left - 100;
    }
    count.textContent = current + 1 + " / " + hits.length;
  }
  let searched = false;
  function find(word = false, at) {
    hits = [];
    current = -1;
    const query = input.value;
    const line = /^:(\d+)$/.exec(query);
    if (line) {
      if (rows.has(+line[1])) hits.push({ line: +line[1], col: 0, size: 0 });
    } else if (query) {
      for (const n of rows.keys()) {
        const text = word && isC ? scan().clean[n - 1] : lines[n - 1];
        for (let col = text.indexOf(query); col !== -1; col = text.indexOf(query, col + query.length)) {
          if (word && (/\w/.test(text[col - 1] || "") || /\w/.test(text[col + query.length] || ""))) continue;
          hits.push({ line: n, col, size: query.length });
        }
      }
    }
    restore();
    paint(hits);
    count.textContent = query ? "0 / " + hits.length : "";
    if (hits.length) {
      if (at) current = hits.findIndex((h) => h.line === at.line && h.col === at.col) - 1;
      move(1, !searched);
      searched = true;
    }
  }
  const open = () => {
    tools.hidden = false;
    input.focus({ preventScroll: true });
    input.select();
  };
  icon(actions, "search", "函数内搜索", () => tools.hidden ? open() : close());
  const prev = icon(tools, "chevron-up", "上一个", () => move(-1));
  icon(tools, "chevron-down", "下一个", () => move(1));
  icon(tools, "x", "关闭搜索", close);
  tools.insertBefore(count, prev);
  input.oninput = () => find();
  tools.onkeydown = (e) => {
    e.stopPropagation();
    if (e.isComposing) return;
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    }
    if (e.key === "Enter" && e.target === input) {
      e.preventDefault();
      move(e.shiftKey ? -1 : 1);
    }
  };
  code.tabIndex = 0;
  code.onkeydown = (e) => {
    if (e.target !== code) return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "f") {
      e.preventDefault();
      e.stopPropagation();
      open();
    }
    if (e.key === "Escape") {
      e.stopPropagation();
      close();
    }
  };
  function point(e) {
    const cell = e.target.closest(".co-preview-text");
    if (!cell) return;
    const line = Number(cell.parentElement.dataset.line);
    if (!rows.has(line)) return;
    const range = doc.caretRangeFromPoint?.(e.clientX, e.clientY);
    const prefix3 = doc.createRange();
    prefix3.selectNodeContents(cell);
    if (range && cell.contains(range.startContainer)) prefix3.setEnd(range.startContainer, range.startOffset);
    else prefix3.collapse(true);
    return { line, col: prefix3.toString().length };
  }
  code.onclick = (e) => {
    const at = point(e);
    if (!at) return;
    focus = at.line;
    if (!isC) return;
    const pair = scan().pairAt(focus, at.col) || scan().pairAt(focus, at.col - 1);
    if (pair) {
      close();
      paint([pair.open, pair.close].map((p) => ({ line: p.line, col: p.column, size: 1 })));
      count.textContent = "L" + pair.open.line + " ↔ L" + pair.close.line;
      tools.hidden = false;
    }
  };
  code.ondblclick = (e) => {
    const at = point(e);
    if (!at) return;
    const word = Array.from(lines[at.line - 1].matchAll(/[A-Za-z_]\w*/g)).find((m) => m.index <= at.col && m.index + m[0].length >= at.col);
    if (!word) return;
    input.value = word[0];
    tools.hidden = false;
    find(true, { line: at.line, col: word.index, size: word[0].length });
  };
  if (isC) icon(actions, "braces", "选择代码块，再点扩大", () => {
    const range = selected(), first = range?.start ?? focus, last = range?.end ?? focus;
    const block = scan().blockAt(first, last, !!range);
    if (!block || block.start < ref.start || block.close.line > ref.end) {
      new import_obsidian4.Notice("没有可确认的更大代码块，请手动选行。");
      return;
    }
    select(block.start, block.close.line);
  });
  return { jump, highlight, line: () => focus, restore: close, folds: () => [...folded] };
}

// src/selection.ts
var import_obsidian5 = require("obsidian");
function button(el, text, run, cls = "") {
  const b = el.createEl("button", { cls, text, type: "button" });
  b.onclick = (event) => {
    event.stopPropagation();
    run();
  };
  return b;
}
function selectionPanel(root, code, lines, tools, beginNote, rows) {
  const panel = root.createDiv({ cls: "co-selection" });
  panel.tabIndex = -1;
  const source = tools.entry;
  let selection;
  let anchor = 0;
  let editing = false;
  let adjustment;
  let initialTop = 0;
  function showPanel() {
    const bottom = panel.getBoundingClientRect().bottom - code.getBoundingClientRect().bottom;
    if (bottom > 0) code.scrollTop += bottom + 6;
    const top = code.getBoundingClientRect().top - panel.getBoundingClientRect().top;
    if (top > 0) code.scrollTop -= top;
  }
  let prevStart = 0, prevEnd = 0;
  const paint = (a, b) => {
    const start = Math.min(a, b), end = Math.max(a, b);
    const update = (n, active) => {
      const row = rows.get(n);
      row?.classList.toggle("co-picked", active);
      row?.querySelector(".co-preview-number")?.setAttribute("aria-pressed", String(active));
    };
    for (let n = prevStart; n <= prevEnd; n++) if (n < start || n > end) update(n, false);
    for (let n = start; n <= end; n++) if (n < prevStart || n > prevEnd) update(n, true);
    prevStart = start;
    prevEnd = end;
  };
  function reset() {
    if (selection) code.scrollTop = initialTop;
    selection = void 0;
    adjustment = void 0;
    editing = false;
    panel.replaceChildren();
    paint(0, 0);
  }
  function annotate() {
    if (!selection || relation(source.ref, selection) !== "inside") return;
    const line = selection.start;
    reset();
    beginNote(line);
  }
  function typed(kind) {
    if (!selection || editing) return;
    const area = relation(source.ref, selection);
    if (area === "overlap") {
      new import_obsidian5.Notice("请先选择归属，再选择节点类型。");
      return;
    }
    const mode = area === "inside" ? "child" : "sibling";
    if (kind === "flow" && selection.start === selection.end && /\.(?:c|h)$/i.test(selection.path)) {
      const { start } = selection;
      const flow = flowAt(lines, start);
      if (flow && rows.has(flow.end) && relation(source.ref, fileRange(source.ref, start, flow.end)) === area) {
        select(start, flow.end);
        startQuick(mode, kind, flow.title, flow.end !== start);
        return;
      }
      new import_obsidian5.Notice("分支边界不确定，已保留原选区。可取消后手动选行。");
    }
    startQuick(mode, kind);
  }
  function startQuick(mode, initial = "block", suggested = "", proposed = false) {
    const ref = selection;
    if (!ref) return;
    const inside = relation(source.ref, ref) === "inside";
    if (!inside && (mode === "child" || mode === "split")) return;
    if (mode === "choose") {
      if (tools.apply({ mode, ref, kind: initial, title: label(ref), note: "" }, true)) reset();
      return;
    }
    const split = mode === "split";
    if (split && ref.url === source.ref.url) {
      new import_obsidian5.Notice("请选择原区间的一部分再拆分。");
      return;
    }
    editing = true;
    panel.replaceChildren();
    if (split) {
      const plan = panel.createDiv({ cls: "co-split-plan" });
      for (const part of sections(source.ref, ref)) {
        plan.createSpan({ text: label(part), cls: part.url === ref.url ? "co-retained" : "" });
      }
      plan.createSpan({ text: "选中段保留原块 ID、详情和样式。行批注和区间内子树按行归段，其他关联留在选中段。" });
    }
    if (mode === "expand") {
      const next = expanded(source.ref, ref);
      panel.createSpan({ cls: "co-expand-plan", text: "扩展「" + source.title + "」 " + label(source.ref) + " → " + label(next) });
    }
    const caption = split ? "拆分" : mode === "sibling" ? "同级节点" : "子节点";
    panel.createSpan({ cls: "co-range-label", text: caption + " · " + label(ref) });
    let parent;
    if (mode === "child") {
      const { matches, id } = parentChoices(source, tools.children, ref);
      parent = panel.createEl("select", { cls: "co-quick-parent", attr: { "aria-label": "父节点" } });
      if (!id) parent.createEl("option", { text: "多个分支重叠，请选择父节点" }).value = "";
      for (const item of [source, ...matches]) {
        const path = matches.find((e) => e === item)?.path || item.title;
        parent.createEl("option", { text: path + " · " + label(item.ref) }).value = item.id;
      }
      parent.value = id;
    }
    const type = split ? void 0 : kindSelector(panel, initial, "co-quick-kind");
    const title = panel.createEl("input", { type: "text", cls: "co-quick-title", attr: { "aria-label": "节点标题" } });
    title.placeholder = "标题（默认 " + label(ref) + "）";
    if (split) title.value = source.title;
    if (type) {
      let previous = "";
      const suggest = () => {
        if (title.value && title.value !== previous) return;
        const name = type.value === "call" && callName(lines, ref.start, ref.end);
        previous = name ? name + "()" : type.value === "flow" ? suggested || lines[ref.start - 1].trim().replace(/\s*\{\s*$/, "").slice(0, 150) : "";
        title.value = previous;
      };
      type.onchange = suggest;
      suggest();
    }
    button(panel, "取首行", () => {
      title.value = lines[ref.start - 1].trim().slice(0, 120);
      note.focus({ preventScroll: true });
    });
    const note = panel.createEl("input", { type: "text", cls: "co-quick-note", attr: { "aria-label": "简注" } });
    note.placeholder = "简注 · Enter 保存";
    if (split) note.value = source.note;
    if (adjustment) {
      title.value = adjustment.title;
      note.value = adjustment.note;
      adjustment = void 0;
    }
    if (proposed) button(panel, "调整选区", () => {
      adjustment = { title: title.value, note: note.value };
      editing = false;
      select(ref.start, ref.start);
    }, "co-adjust-flow").title = "回到起始行，点击新的结束行";
    const save = (more) => {
      if (parent && !parent.value) {
        new import_obsidian5.Notice("请选择父节点");
        parent.focus();
        return;
      }
      const ok = tools.apply({ mode, kind: type?.value || void 0, ref, parentId: parent?.value, title: title.value.trim() || label(ref), note: note.value.trim() }, more);
      if (ok) reset();
    };
    if (!split && mode !== "expand") button(panel, "更多", () => save(true), "co-quick-more");
    button(panel, "取消", reset);
    button(panel, split ? "确认拆分" : mode === "expand" ? "确认扩展并添加" : "保存", () => save(false), "co-quick-save");
    title.focus({ preventScroll: true });
    title.select();
    showPanel();
  }
  function select(a, b) {
    if (editing) {
      new import_obsidian5.Notice("请先保存或取消正在编辑的节点。");
      return;
    }
    if (!rows.has(a) || !rows.has(b)) return;
    anchor = a;
    if (!selection) initialTop = code.scrollTop;
    const ref = selection = fileRange(source.ref, Math.min(a, b), Math.max(a, b));
    const kind = relation(source.ref, ref);
    paint(a, b);
    panel.replaceChildren();
    panel.createSpan({ cls: "co-range-label", text: label(ref) });
    for (const existing of tools.children.filter((child) => child.ref.url === ref.url)) button(panel, "已有子节点 · " + existing.title, () => tools.locate(existing), "co-existing");
    if (kind === "inside") {
      button(panel, "＋ 逻辑块", () => typed("block"), "co-extract").title = "B / Enter · 新建子节点";
      button(panel, "控制流", () => typed("flow"), "co-flow").title = "F · 识别分支范围";
      button(panel, "函数调用", () => typed("call"), "co-call").title = "C · 记录调用点，定义可稍后关联";
    } else {
      panel.createSpan({ cls: "co-context-hint", text: kind === "outside" ? "范围外 · Enter 添加同级" : "选区跨越边界，请选择归属" });
    }
    button(panel, "＋ 同级节点", () => startQuick("sibling"), "co-peer").title = "Shift + Enter";
    if (kind !== "inside") button(panel, "扩展父节点并添加子节点", () => startQuick("expand"), "co-expand-child");
    button(panel, "指定父节点", () => startQuick("choose"), "co-choose-parent").title = "在当前大纲中选择，不改变原范围";
    if (kind === "inside") {
      const split = button(panel, "拆分", () => startQuick("split"), "co-split");
      split.disabled = ref.url === source.ref.url;
      split.title = "S · 将原区间分成连续的同级节点";
      button(panel, ref.start === ref.end ? "批注" : "首行批注", annotate, "co-annotate").title = "N · 在 L" + ref.start + " 批注";
    }
    button(panel, "复制链接", async () => {
      try {
        await navigator.clipboard.writeText(ref.url);
        new import_obsidian5.Notice("已复制 " + label(ref) + " 的永久链接");
      } catch {
        new import_obsidian5.Notice("无法访问剪贴板");
      }
    }, "co-copy-link");
    button(panel, "取消", reset).title = "Esc";
    const end = rows.get(ref.end);
    if (end) {
      const note = end.nextElementSibling;
      (note?.classList.contains("co-line-note") ? note : end).after(panel);
    }
    panel.focus({ preventScroll: true });
    showPanel();
  }
  panel.onkeydown = (e) => {
    e.stopPropagation();
    if (e.isComposing || e.keyCode === 229 || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "Escape") {
      e.preventDefault();
      reset();
      return;
    }
    if (e.target instanceof Element && e.target.closest("button")) return;
    if (e.key === "Enter") {
      e.preventDefault();
      if (editing) panel.querySelector(".co-quick-save")?.click();
      else if (selection) {
        const kind = relation(source.ref, selection);
        if (e.shiftKey || kind === "outside") startQuick("sibling");
        else if (kind === "inside") startQuick("child");
        else new import_obsidian5.Notice("选区跨越边界，请先选择添加方式。");
      }
    } else if (!editing && /^[bfc]$/i.test(e.key)) {
      e.preventDefault();
      typed(e.key.toLowerCase() === "b" ? "block" : e.key.toLowerCase() === "f" ? "flow" : "call");
    } else if (!editing && e.key.toLowerCase() === "s") {
      e.preventDefault();
      startQuick("split");
    } else if (!editing && e.key.toLowerCase() === "n") {
      e.preventDefault();
      annotate();
    }
  };
  return {
    paint,
    reset,
    select,
    selected: () => selection,
    draft: () => {
      if (adjustment) return [adjustment.title, adjustment.note].filter(Boolean).join("\n");
      const title = panel.querySelector(".co-quick-title")?.value;
      const note = panel.querySelector(".co-quick-note")?.value;
      if (!editing || !selection || !title && !note) return;
      const parent = panel.querySelector(".co-quick-parent")?.selectedOptions[0]?.textContent;
      return [panel.querySelector(".co-range-label")?.textContent, parent, title, note].filter(Boolean).join("\n");
    },
    click: (n, shift) => select(selection && (shift || selection.start === selection.end) ? anchor : n, n),
    busy: () => editing,
    active: () => !!selection,
    scrollTop: () => selection ? initialTop : code.scrollTop,
    restore: () => paint(selection?.start || 0, selection?.end || 0)
  };
}
function embedChildren(code, actions, tools, folded, busy, rows) {
  if (!tools.children.length) return;
  const linked = new Map(tools.children.map((c) => [c.id, c]));
  const headers = /* @__PURE__ */ new Map();
  const starts = /* @__PURE__ */ new Set();
  const marked = /* @__PURE__ */ new Set();
  const closedByTree = (id) => !!tools.tree?.closed.has(id);
  const fold = (change, expand = []) => {
    if (busy()) {
      new import_obsidian5.Notice("请先完成正在编辑的内容。");
      return;
    }
    change();
    refresh();
    tools.onFold?.([...folded]);
    if (expand.length) tools.tree?.expand(expand);
  };
  const toggleRange = (id) => fold(() => {
    if (!folded.delete(id) && !closedByTree(id)) folded.add(id);
  }, closedByTree(id) ? [id] : []);
  const layout = button(actions, tools.inlineOnly ? "同时显示大纲" : "仅嵌入", () => {
    if (busy()) {
      new import_obsidian5.Notice("请先完成正在编辑的内容。");
      return;
    }
    tools.toggleLayout();
  }, "co-layout");
  layout.hidden = !!tools.reader;
  layout.title = "在源码中展示匹配的子节点，收起源码后恢复原大纲";
  layout.setAttribute("aria-pressed", String(tools.inlineOnly));
  const all = button(actions, "折叠已分析", () => {
    const masked = tools.children.filter((c) => closedByTree(c.id)).map((c) => c.id);
    fold(() => {
      if (folded.size || masked.length) folded.clear();
      else tools.children.forEach((child) => folded.add(child.id));
    }, masked);
  }, "co-compact");
  function refresh(reveal = false) {
    const isClosed = (id) => !reveal && (folded.has(id) || closedByTree(id));
    starts.clear();
    const covered = /* @__PURE__ */ new Set();
    for (const child of tools.children) {
      const closed = isClosed(child.id);
      const toggle2 = headers.get(child.id);
      const nested = child.ancestors.some((id) => {
        const outer = isClosed(id) && linked.get(id);
        return outer && outer.ref.start <= child.ref.start && outer.ref.end >= child.ref.end;
      });
      toggle2.parentElement.hidden = nested;
      if (!nested) starts.add(child.ref.start);
      toggle2.setAttribute("aria-expanded", String(!closed));
      toggle2.textContent = (closed ? "▸ " : "▾ ") + child.title + (closed ? " · " + label(child.ref) : "");
      if (closed) for (let n = child.ref.start; n <= child.ref.end; n++) covered.add(n);
    }
    for (const [line, row] of rows) {
      const hide = covered.has(line) && !starts.has(line);
      if (covered.has(line) || row.classList.contains("co-folded-code")) row.classList.toggle("co-folded-code", covered.has(line));
      if (row.hidden !== hide) row.hidden = hide;
    }
    for (const note of code.querySelectorAll(".co-line-note")) note.hidden = covered.has(Number(note.dataset.line));
    all.textContent = folded.size || tools.children.some((c) => closedByTree(c.id)) ? "展开已分析" : "折叠已分析";
  }
  const byLength = [...tools.children].sort((a, b) => a.ref.end - a.ref.start - (b.ref.end - b.ref.start));
  for (const child of byLength) {
    const { ref, style, title, note } = child;
    starts.add(ref.start);
    const hint = title + " · " + label(ref) + (note ? " · " + note : "");
    for (let n = ref.start; n <= ref.end; n++) {
      if (marked.has(n)) continue;
      marked.add(n);
      const gutter = rows.get(n)?.querySelector(".co-line-gutter");
      if (!gutter) continue;
      const mark = button(gutter, "", () => {
        const hits = byLength.filter((e) => e.ref.start <= n && n <= e.ref.end);
        if (hits.length === 1) return tools.locate(child);
        code.querySelector(".co-overlap")?.remove();
        const pick = rows.get(n).createEl("select", { cls: "co-overlap", attr: { "aria-label": "定位到重叠节点" } });
        pick.createEl("option", { text: "选择节点" }).value = "";
        for (const e of hits) pick.createEl("option", { text: e.path + " · " + label(e.ref) }).value = e.id;
        pick.onchange = () => {
          const target = hits.find((e) => e.id === pick.value);
          pick.remove();
          if (target) tools.locate(target);
        };
        pick.onblur = () => pick.remove();
        pick.focus();
      }, "co-track");
      mark.dataset.color = style.color;
      mark.title = hint;
      mark.tabIndex = -1;
      mark.setAttribute("aria-label", "定位 " + title);
      mark.ondblclick = () => tools.edit(child);
    }
    const chip = rows.get(ref.start).createSpan({ cls: "co-embedded" });
    chip.dataset.color = style.color;
    if (child.kind) chip.dataset.kind = child.kind;
    chip.title = (child.kind ? kinds[child.kind].label + " · " : "") + child.path + " · " + hint;
    chip.dataset.node = child.id;
    chip.style.setProperty("--co-level", String(child.ancestors.length));
    if (style.icon !== "none") (0, import_obsidian5.setIcon)(chip.createSpan(), style.icon);
    const toggle2 = button(chip, "", () => toggleRange(child.id), "co-embedded-title");
    headers.set(child.id, toggle2);
    if (note) chip.createSpan({ text: note, cls: "co-embedded-note" });
    if (child.kind === "call" && tools.follow) {
      const follow = button(chip, child.target ? "进入定义" : "关联定义", () => tools.follow?.(child), "co-call-target");
      follow.title = child.target || "保留调用点，单独关联定义";
      follow.ondblclick = (e) => e.stopPropagation();
    }
    const locate = button(chip, "", () => tools.locate(child));
    (0, import_obsidian5.setIcon)(locate, "list-tree");
    locate.setAttribute("aria-label", "定位子节点 " + title);
    locate.title = "定位子节点";
    const edit = button(chip, "", () => tools.edit(child));
    (0, import_obsidian5.setIcon)(edit, "pencil");
    edit.setAttribute("aria-label", "编辑子节点 " + title);
    edit.title = "编辑子节点";
    chip.ondblclick = () => tools.edit(child);
  }
  refresh();
  tools.controls?.(refresh, toggleRange);
  return refresh;
}

// src/preview.ts
var obsidian = __toESM(require("obsidian"));
function language(path) {
  const ext = path.split(".").pop()?.toLowerCase() || "";
  const names = { h: "c", cc: "cpp", cxx: "cpp", hpp: "cpp", rs: "rust", js: "javascript", ts: "typescript", py: "python", sh: "bash", yml: "yaml", md: "markdown" };
  return names[ext] || ext;
}
function appendTokens(parent, tokens) {
  for (const token of tokens) {
    if (typeof token === "string") {
      parent.appendChild(document.createTextNode(token));
    } else if (token && typeof token === "object") {
      const t = token;
      const span = document.createElement("span");
      span.className = ["token", t.type || "", ...Array.isArray(t.alias) ? t.alias : t.alias ? [t.alias] : []].join(" ");
      appendTokens(span, Array.isArray(t.content) ? t.content : [t.content]);
      parent.appendChild(span);
    }
  }
}
var drafts = /* @__PURE__ */ new WeakMap();
function expandedPosition(position, old, next) {
  return {
    ...position,
    before: Math.max(0, position.before - (old.start - next.start)),
    after: Math.max(0, position.after - (next.end - old.end))
  };
}
function renderPreview(host, ref, store, onTitle, onEdit, annotations) {
  const root = document.createElement("div");
  root.className = "co-preview";
  host.appendChild(root);
  let alive = true;
  let lines = [];
  let before = annotations?.position?.before || 0, after = annotations?.position?.after || 0;
  const choose = annotations?.selectRange;
  const ranges = annotations?.ranges;
  const folded = new Set(annotations?.position?.folded?.filter((id) => ranges?.children.some((c) => c.id === id)));
  let submitting = false;
  const editor = annotations?.editor;
  const draftKey = ranges?.entry.id + "@" + ref.url;
  const submit = (fn) => {
    submitting = true;
    try {
      return fn();
    } finally {
      submitting = false;
    }
  };
  function showDraft() {
    const pending = editor && drafts.get(editor);
    const text = pending?.get(draftKey);
    if (!text) return;
    const banner = root.createDiv({ cls: "co-draft" });
    banner.createSpan({ text: "上次编辑中断，请核对笔记后复制需要的内容。" });
    const field = banner.createEl("textarea");
    field.readOnly = true;
    field.value = text;
    field.setAttribute("aria-label", "未保存的草稿");
    button2(banner, "复制草稿", async () => {
      try {
        await navigator.clipboard.writeText(text);
        new obsidian.Notice("已复制草稿");
      } catch {
        field.select();
      }
    });
    button2(banner, "丢弃", () => {
      pending?.delete(draftKey);
      banner.remove();
    });
  }
  let picker;
  let anchor = ref.start;
  if (choose) {
    before = 5;
    after = 24;
  }
  let prism = null;
  let revision = 0;
  let contextOpen = annotations?.position?.contextOpen || false;
  const notes = new Map(annotations?.notes);
  const linkedNotes = /* @__PURE__ */ new Map();
  for (const child of ranges?.children || []) for (const line of child.lineNotes.keys()) {
    const sources = linkedNotes.get(line) || [];
    sources.push(child);
    linkedNotes.set(line, sources);
  }
  const noteAt = (line, owner) => (owner?.lineNotes || notes).get(line);
  let editing = null;
  const button2 = (parent, label2, action) => {
    const el = document.createElement("button");
    el.type = "button";
    el.className = "co-preview-button";
    el.textContent = label2;
    el.addEventListener("click", (e) => {
      e.stopPropagation();
      action();
    });
    el.addEventListener("keydown", (e) => e.stopPropagation());
    parent.appendChild(el);
    return el;
  };
  function beginNote(line, owner) {
    if (!alive || !annotations) return;
    if (picker?.busy()) {
      new obsidian.Notice("请先保存或取消正在编辑的节点。");
      return;
    }
    picker?.reset();
    if (editing && editing.draft !== (noteAt(editing.line, editing.owner) || "")) {
      new obsidian.Notice("请先保存或取消正在编辑的行批注。");
      root.querySelector(".co-line-input")?.focus();
      return;
    }
    editing = { line, owner, draft: noteAt(line, owner) || "", confirm: false };
    render();
    const input = root.querySelector(".co-line-input");
    input?.focus({ preventScroll: true });
    input?.select();
    const code = root.querySelector(".co-preview-code");
    if (input && code) {
      const diff = input.getBoundingClientRect().bottom - code.getBoundingClientRect().bottom;
      if (diff > 0) code.scrollTop += diff + 12;
    }
  }
  function finishNote(text) {
    if (!alive || !editing || !annotations) return;
    const line = editing.line;
    let saved = false;
    const code = root.querySelector(".co-preview-code");
    const position = { top: code?.scrollTop || 0, left: code?.scrollLeft || 0, before, after, contextOpen, folded: [...folded] };
    try {
      saved = submit(() => annotations.save(line, text, position, editing?.owner));
    } catch {
    }
    if (!alive) return;
    if (!saved) {
      if (editing) editing.error = "保存失败，请重试";
      render();
      return;
    }
    if (!editing.owner) {
      if (text) notes.set(line, text);
      else notes.delete(line);
    }
    editing = null;
    render();
  }
  function renderNote(parent, line, owner) {
    const note = noteAt(line, owner);
    const active = editing?.line === line && editing.owner === owner;
    if (!note && !active) return;
    const panel = document.createElement("div");
    panel.className = "co-line-note";
    panel.dataset.line = String(line);
    panel.addEventListener("click", (e) => e.stopPropagation());
    panel.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Escape" && !e.isComposing && e.keyCode !== 229 && editing?.line === line) {
        e.preventDefault();
        editing = null;
        render();
      }
    });
    parent.appendChild(panel);
    panel.dataset.owner = owner?.id || ranges?.entry.id || "";
    if ((owner || linkedNotes.has(line)) && ranges)
      panel.createSpan({ cls: "co-note-origin", text: (owner || ranges.entry).title });
    if (!active || !editing) {
      const view = document.createElement("button");
      view.type = "button";
      view.className = "co-line-note-text";
      view.textContent = note || "";
      view.title = "编辑行批注";
      view.setAttribute("aria-label", "编辑第 " + line + " 行批注");
      view.addEventListener("click", () => beginNote(line, owner));
      panel.appendChild(view);
      return;
    }
    const state = editing;
    const controls = document.createElement("div");
    controls.className = "co-line-controls";
    panel.appendChild(controls);
    const control2 = (label2, action) => {
      const el = button2(controls, label2, action);
      el.className = "co-line-control";
      return el;
    };
    const cancel = () => {
      editing = null;
      render();
    };
    if (state.confirm) {
      const prompt = document.createElement("span");
      prompt.textContent = "删除此批注？";
      controls.appendChild(prompt);
      control2("确认删除", () => finishNote(""));
      control2("取消", () => {
        state.confirm = false;
        state.error = void 0;
        render();
      });
    } else {
      const input = document.createElement("input");
      input.type = "text";
      input.className = "co-line-input";
      input.placeholder = "输入行批注";
      input.setAttribute("aria-label", "第 " + line + " 行批注");
      if (ranges && !note) {
        const target = controls.createEl("select", { cls: "co-note-owner", attr: { "aria-label": "批注归属" } });
        for (const candidate of [ranges.entry, ...ranges.children]) {
          if (candidate.ref.start > line || candidate.ref.end < line || candidate.lineNotes.has(line)) continue;
          target.createEl("option", { text: candidate.title + " · L" + candidate.ref.start }).value = candidate.id;
        }
        target.value = owner?.id || ranges.entry.id;
        target.onchange = () => {
          state.owner = ranges.children.find((e) => e.id === target.value);
          render();
          root.querySelector(".co-line-input")?.focus({ preventScroll: true });
        };
      }
      input.value = state.draft.replace(/[\r\n]+/g, " ");
      input.addEventListener("input", () => {
        state.draft = input.value;
      });
      input.addEventListener("keydown", (e) => {
        e.stopPropagation();
        if (e.isComposing || e.keyCode === 229) return;
        if (e.key === "Enter") {
          e.preventDefault();
          if (input.value.trim()) finishNote(input.value.trim());
        }
        if (e.key === "Escape") {
          e.preventDefault();
          cancel();
        }
      });
      controls.appendChild(input);
      const save = control2("保存批注", () => {
        if (input.value.trim()) finishNote(input.value.trim());
      });
      save.disabled = !input.value.trim();
      input.addEventListener("input", () => {
        save.disabled = !input.value.trim();
      });
      if (note) control2("删除", () => {
        state.confirm = true;
        render();
      });
      control2("取消", cancel);
    }
    if (state.error) {
      const error = document.createElement("span");
      error.className = "co-line-error";
      error.textContent = state.error;
      panel.appendChild(error);
    }
  }
  function select(start, end, whole = false) {
    if (!choose) return;
    if (editing) {
      new obsidian.Notice("请先保存或取消行批注。");
      return;
    }
    const lo = Math.min(start, end), hi = Math.max(start, end);
    const next = parseRef(ref.url.split("#")[0] + "#L" + lo + (hi === lo ? "" : "-L" + hi));
    if (!next || !choose(next, whole)) return;
    before = Math.max(0, before + lo - ref.start);
    after = Math.max(0, after + ref.end - hi);
    ref = next;
    anchor = start;
    onTitle?.(suggestTitle(lines, ref));
    render();
  }
  function render() {
    if (!alive) return;
    if (picker?.busy()) {
      new obsidian.Notice("请先保存或取消正在编辑的节点。");
      return;
    }
    const previous = root.querySelector(".co-preview-code");
    const scrollTop = previous?.scrollTop ?? annotations?.position?.top ?? 0;
    const scrollLeft = previous?.scrollLeft ?? annotations?.position?.left ?? 0;
    root.replaceChildren();
    const bar = document.createElement("div");
    bar.className = "co-preview-toolbar";
    root.appendChild(bar);
    const name = document.createElement("a");
    name.className = "co-file";
    name.href = ref.url;
    name.textContent = ref.path;
    name.title = "打开 GitHub · " + ref.repo;
    name.target = "_blank";
    name.rel = "noopener noreferrer";
    bar.appendChild(name);
    const sha = document.createElement("span");
    sha.className = "co-sha";
    sha.textContent = ref.sha.slice(0, 8);
    sha.title = ref.sha;
    bar.appendChild(sha);
    const actions = document.createElement("div");
    actions.className = "co-preview-actions";
    bar.appendChild(actions);
    const status = document.createElement("span");
    status.className = "co-preview-status";
    status.setAttribute("aria-live", "polite");
    const iconButton = (icon, label2, action) => {
      const el = button2(actions, label2, action);
      el.className = "co-preview-icon";
      el.textContent = "";
      el.title = label2;
      el.setAttribute("aria-label", label2);
      obsidian.setIcon(el, icon);
      return el;
    };
    if (onEdit) iconButton("pencil", "编辑注释", onEdit);
    iconButton("copy", "复制原始源码", () => {
      const text = snippet(lines, ref).join("\n");
      if (!navigator.clipboard) {
        status.textContent = "无法访问剪贴板";
        return;
      }
      void navigator.clipboard.writeText(text).then(() => {
        status.textContent = "已复制";
      }, () => {
        status.textContent = "复制失败";
      });
    });
    const more = iconButton("ellipsis", "上下文选项", () => {
      contextOpen = !contextOpen;
      context.hidden = !contextOpen;
      more.setAttribute("aria-expanded", String(contextOpen));
    });
    more.setAttribute("aria-expanded", String(contextOpen));
    const context = document.createElement("div");
    context.className = "co-context";
    context.hidden = !contextOpen;
    root.appendChild(context);
    button2(context, "上方 +", () => {
      before = Math.min(ref.start - 1, before + 10);
      render();
    }).disabled = before >= ref.start - 1;
    button2(context, "上方 −", () => {
      before = Math.max(0, before - 10);
      render();
    }).disabled = before === 0;
    button2(context, "下方 +", () => {
      after = Math.min(lines.length - ref.end, after + 10);
      render();
    }).disabled = after >= lines.length - ref.end;
    button2(context, "下方 −", () => {
      after = Math.max(0, after - 10);
      render();
    }).disabled = after === 0;
    button2(context, "跳转行", () => {
      root.querySelector(".co-preview-selected")?.scrollIntoView({ block: "nearest" });
    });
    if (choose) {
      const picker2 = root.createDiv({ cls: "co-picker" });
      const range = picker2.createSpan({ cls: "co-selected-range" });
      range.setAttribute("aria-live", "polite");
      range.textContent = "L" + ref.start + (ref.start === ref.end ? "" : "–" + ref.end);
      picker2.createSpan({ text: "点击结束行 · 拖动行号或 Shift 扩选" });
      if (/\.(?:h|c)$/i.test(ref.path)) {
        button2(picker2, "选择当前函数", () => {
          const fn = scanC(lines).functionAt(ref.start);
          if (!fn) {
            new obsidian.Notice("无法可靠识别当前函数，请用行号手动选择。");
            return;
          }
          select(fn.start, fn.close.line, true);
        }).classList.add("co-select-function");
      }
      button2(picker2, "上方 +30", () => {
        before += 30;
        render();
      }).disabled = ref.start - before <= 1;
      button2(picker2, "下方 +30", () => {
        after += 30;
        render();
      }).disabled = ref.end + after >= lines.length;
    }
    showDraft();
    root.appendChild(status);
    const code = document.createElement("div");
    code.className = "co-preview-code language-" + language(ref.path).replace(/[^a-z0-9-]/g, "");
    root.appendChild(code);
    const tools = ranges && {
      ...ranges,
      apply: (draft, more2) => submit(() => ranges.apply(draft, more2, {
        top: picker?.scrollTop() ?? code.scrollTop,
        left: code.scrollLeft,
        before,
        after,
        contextOpen,
        folded: [...folded]
      }))
    };
    const rows = /* @__PURE__ */ new Map();
    const visible = before || after ? /* @__PURE__ */ new Map() : rows;
    picker = tools ? selectionPanel(root, code, lines, tools, beginNote, visible) : void 0;
    if (picker) {
      const tip = document.createElement("span");
      tip.className = "co-pick-tip";
      tip.textContent = "拖选行号创建节点";
      bar.insertBefore(tip, actions);
    }
    const grammar = prism?.languages[language(ref.path)];
    const first = Math.max(1, ref.start - before), last = Math.min(lines.length, ref.end + after);
    let indent = Infinity;
    for (let n = first; n <= last; n++) {
      const line = lines[n - 1];
      if (/\S/.test(line)) indent = Math.min(indent, (line.match(/^\t*/) || [""])[0].length);
    }
    code.style.setProperty("--co-indent", String(Number.isFinite(indent) ? indent : 0));
    const fragments = [];
    if (prism && grammar) {
      try {
        const tokenRoot = document.createElement("span");
        appendTokens(tokenRoot, prism.tokenize(lines.slice(first - 1, last).join("\n"), grammar));
        let cell = document.createElement("code");
        fragments.push(cell);
        const visit = (node, classes) => {
          if (node.nodeType === 3) {
            (node.nodeValue || "").split("\n").forEach((part, i) => {
              if (i) {
                cell = document.createElement("code");
                fragments.push(cell);
              }
              if (!part) return;
              if (!classes.length) {
                cell.append(part);
                return;
              }
              const span = document.createElement("span");
              span.className = classes.join(" ");
              span.textContent = part;
              cell.append(span);
            });
          } else {
            const cls = node.className;
            node.childNodes.forEach((child) => visit(child, cls ? classes.concat(cls) : classes));
          }
        };
        visit(tokenRoot, []);
      } catch {
        fragments.length = 0;
      }
    }
    let drag;
    let dragged = false;
    if (choose || picker) {
      const paint = (a, b) => {
        if (picker) {
          picker.paint(a, b);
          return;
        }
        code.querySelectorAll(".co-preview-row").forEach((row) => {
          const n = Number(row.dataset.line);
          row.classList.toggle("co-preview-selected", n >= Math.min(a, b) && n <= Math.max(a, b));
        });
      };
      code.onpointermove = (event) => {
        if (!drag) return;
        const row = code.ownerDocument.elementFromPoint(event.clientX, event.clientY)?.closest(".co-preview-row");
        if (row && code.contains(row) && Number(row.dataset.line) !== drag.end) {
          drag.end = Number(row.dataset.line);
          paint(drag.start, drag.end);
        }
      };
      code.onpointercancel = () => {
        drag = void 0;
        if (picker) picker.restore();
        else paint(ref.start, ref.end);
      };
      code.onpointerup = () => {
        const span = drag;
        drag = void 0;
        if (span && span.start !== span.end) {
          if (picker) {
            dragged = true;
            picker.select(span.start, span.end);
          } else {
            paint(ref.start, ref.end);
            select(span.start, span.end);
          }
        }
      };
    }
    for (let n = first; n <= last; n++) {
      const row = document.createElement("div");
      row.className = "co-preview-row" + (n >= ref.start && n <= ref.end ? " co-preview-selected" : "");
      row.dataset.line = String(n);
      const selected = n >= ref.start && n <= ref.end;
      if (selected) rows.set(n, row);
      if (visible !== rows) visible.set(n, row);
      if (annotations) {
        const gutter = document.createElement("span");
        gutter.className = "co-line-gutter";
        if (selected) {
          const line = n;
          const available = notes.has(n) && ranges?.children.find((e) => e.ref.start <= n && n <= e.ref.end && !e.lineNotes.has(n));
          const add = button2(gutter, "添加行批注", () => beginNote(line, available || void 0));
          add.className = "co-line-add";
          add.textContent = "";
          add.title = notes.has(n) && !available ? "编辑行批注" : "添加行批注";
          add.setAttribute("aria-label", add.title + "，第 " + n + " 行");
          obsidian.setIcon(add, notes.has(n) ? "message-square" : "message-square-plus");
        }
        row.appendChild(gutter);
      }
      const number = document.createElement("a");
      number.className = "co-preview-number";
      number.textContent = String(n);
      number.href = ref.url.split("#")[0] + "#L" + n;
      number.target = "_blank";
      number.rel = "noopener noreferrer";
      if (choose || picker) {
        const pick = (shift) => {
          if (editing) {
            new obsidian.Notice("请先保存或取消行批注。");
            return;
          }
          if (picker) picker.click(n, shift);
          else select(shift || ref.start === ref.end ? anchor : n, n);
        };
        number.draggable = false;
        number.title = (picker && !selected ? "上下文 · " : "") + "选择第 " + n + " 行" + (picker ? " · Shift 扩选 · Ctrl/⌘ 打开 GitHub" : "");
        number.setAttribute("role", "button");
        number.setAttribute("aria-pressed", String(!picker && selected));
        number.onpointerdown = (e) => {
          dragged = false;
          if (e.button !== 0 || e.metaKey || e.ctrlKey || editing || picker?.busy()) return;
          e.preventDefault();
          drag = { start: n, end: n };
          number.setPointerCapture?.(e.pointerId);
        };
        number.onclick = (e) => {
          if (picker && (e.ctrlKey || e.metaKey)) return;
          e.preventDefault();
          if (dragged) {
            dragged = false;
            return;
          }
          e.stopPropagation();
          if (root.contains(number)) pick(e.shiftKey);
        };
        number.onkeydown = (e) => {
          if (e.key === " " || e.key === "Enter") {
            e.preventDefault();
            e.stopPropagation();
            pick(e.shiftKey);
            if (picker) return;
            root.querySelector('[data-line="' + n + '"] .co-preview-number')?.focus();
          }
        };
      }
      const text = fragments[n - first] || document.createElement("code");
      text.className = "co-preview-text";
      if (text.textContent !== lines[n - 1]) text.textContent = lines[n - 1];
      row.append(number, text);
      code.appendChild(row);
      if (selected && annotations) {
        renderNote(code, n);
        const sources = linkedNotes.get(n) || [];
        for (const owner of sources) renderNote(code, n, owner);
        if (editing?.line === n && editing.owner && !sources.includes(editing.owner)) renderNote(code, n, editing.owner);
      }
    }
    let ready;
    if (tools && picker) {
      const active = picker;
      const refresh = embedChildren(code, actions, tools, folded, () => !!editing || active.active(), rows);
      const nav = navigation({
        code,
        rows,
        actions,
        lines,
        ref,
        folded,
        refresh,
        selected: active.selected,
        onJump: annotations?.onJump,
        select: (a, b) => {
          if (!editing) active.select(a, b);
        }
      });
      ready = () => annotations?.ready?.(nav, code, () => ({ top: active.scrollTop(), left: code.scrollLeft, before, after, contextOpen, folded: nav.folds() }));
    }
    const prevFirst = Number(previous?.querySelector(".co-preview-row")?.dataset.line);
    const height = code.querySelector(".co-preview-row")?.offsetHeight || 0;
    code.scrollTop = scrollTop + (prevFirst > first ? (prevFirst - first) * height : 0);
    code.scrollLeft = scrollLeft;
    ready?.();
  }
  async function load() {
    const current = ++revision;
    root.replaceChildren();
    const message = document.createElement("div");
    message.className = "co-preview-message";
    message.textContent = "正在加载源码…";
    root.appendChild(message);
    try {
      const loadPrism2 = obsidian.loadPrism;
      const highlighting = (async () => {
        try {
          prism = await loadPrism2?.() || null;
        } catch {
          prism = null;
        }
        return prism;
      })();
      const result = await store.get(ref);
      if (!alive || revision !== current) return;
      if (!snippet(result, ref).length) throw new Error("链接行号超出文件范围");
      lines = result;
      onTitle?.(suggestTitle(lines, ref));
      await Promise.resolve();
      if (!alive || revision !== current) return;
      const plain2 = !prism;
      render();
      if (plain2 && await highlighting && alive && revision === current && !editing && !picker?.active() && !root.querySelector(".co-search:not([hidden])")) render();
    } catch (error) {
      if (!alive || revision !== current) return;
      root.replaceChildren();
      message.textContent = error instanceof Error ? error.message : "源码加载失败";
      root.appendChild(message);
      button2(root, "重试", () => {
        void load();
      });
      const link = document.createElement("a");
      link.className = "co-preview-link";
      link.href = ref.url;
      link.textContent = "在 GitHub 查看";
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      root.appendChild(link);
    }
  }
  void load();
  return () => {
    if (alive && !submitting && editor && ranges) {
      const text = editing && editing.draft && editing.draft !== noteAt(editing.line, editing.owner) ? (editing.owner || ranges.entry).title + " · L" + editing.line + "\n" + editing.draft : picker?.draft();
      if (text) {
        const pending = drafts.get(editor) || /* @__PURE__ */ new Map();
        pending.set(draftKey, [pending.get(draftKey), text].filter(Boolean).join("\n\n"));
        drafts.set(editor, pending);
        new obsidian.Notice("编辑中断，草稿暂留在本窗口的源码预览中。");
      }
    }
    alive = false;
    revision++;
    root.remove();
  };
}

// src/formats/detect.ts
function literalLines(text) {
  const skip = /* @__PURE__ */ new Set();
  let fence;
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
      const indent = line.slice(0, line.indexOf("<"));
      const end = indent + "<!-- /co-detail -->";
      for (let j = i + 1; j < lines.length; j++) {
        if (lines[j].trimEnd() === end) {
          for (let k = i; k <= j; k++) skip.add(k);
          break;
        }
        if (lines[j].trim() && !lines[j].startsWith(indent)) break;
      }
      continue;
    }
    const marker = /^\s*(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      skip.add(i);
      if (marker && marker[1].startsWith(fence) && !marker[2].trim()) fence = void 0;
    } else if (marker) {
      fence = marker[1];
      skip.add(i);
    }
  }
  return skip;
}
var FORMAT_VERSION = 1;
var FORMAT_MARKER = "<!-- code-outline format=" + FORMAT_VERSION + " -->";
var prefix2 = /^\s*<!--\s*code-outline\b/i;
var valid = /^\s*<!--\s*code-outline\s+format\s*=\s*([1-9]\d*)\s*-->\s*$/;
var bullet = /^\s*[-*+]\s+/;
function scanNote(text) {
  let pos = 0;
  const lines = text.split("\n").map((raw) => {
    const text2 = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
    const line = { text: text2, from: pos, to: pos + text2.length };
    pos += raw.length + 1;
    return line;
  });
  const skip = literalLines(text);
  const markers = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (skip.has(i) || !prefix2.test(line.text)) continue;
    const version = valid.exec(line.text)?.[1];
    const marker = { line: i + 1, from: line.from, headerEnd: line.to, to: line.to, version, supported: version === String(FORMAT_VERSION) };
    const previous = markers.at(-1);
    if (previous && previous.first === void 0 && !text.slice(previous.to, line.from).trim()) {
      marker.supported = previous.supported = false;
      marker.version = previous.version = void 0;
    }
    markers.push(marker);
    let j = i + 1;
    while (j < lines.length && !lines[j].text.trim()) j++;
    const title = /^##[ \t]+(.+?)\s*$/.exec(lines[j]?.text || "")?.[1]?.trim();
    if (title) {
      marker.heading = { from: lines[j].from, to: lines[j].to, title };
      marker.to = lines[j++].to;
      while (j < lines.length && !lines[j].text.trim()) j++;
    }
    if (j === lines.length || !bullet.test(lines[j].text)) continue;
    marker.first = lines[j].from;
    if (marker.supported) continue;
    for (let k = j; k < lines.length; k++) {
      const raw = lines[k].text;
      if (!raw.trim()) continue;
      if (!skip.has(k) && prefix2.test(raw)) break;
      if (k > j && !/^\s/.test(raw) && (!bullet.test(raw) || !lines[k - 1].text.trim())) break;
      marker.to = lines[k].to;
    }
    while (i + 1 < lines.length && lines[i + 1].from <= marker.to) skip.add(++i);
  }
  return { lines, skip, markers };
}
function blockedAt(markers, pos) {
  return markers.find((m) => pos >= m.from && (pos <= m.to || m.first !== void 0 && pos < m.first));
}

// src/formats/model.ts
var width = (s) => {
  let n = 0;
  for (const ch of s) n += ch === "	" ? 4 - n % 4 : 1;
  return n;
};

// src/formats/v1/header.ts
var heading = /^(?<start>(?<indent>\s*)[-*+]\s+\[)(?<title>(?:\\.|[^\]\\\n])+)\]\((?<url>https:\/\/[^\s)]+)\)(?<body>(?:[ \t].*?)?)(?<end>[ \t]+\^(?<id>co-[A-Za-z0-9-]+)\s*)$/;
var metadata = /[ \t]+<!--\s*co-([\w.-]+)\b((?:(?!-->).)*)-->(?:[ \t]+\[\[([^\[\]|]+)\|函数定义\]\])?/g;
function parts(body) {
  const tokens = Array.from(body.matchAll(metadata));
  let start = body.length, first = tokens.length;
  while (first > 0) {
    const t = tokens[first - 1];
    if (t.index + t[0].length !== start) break;
    start = t.index;
    first--;
  }
  return { rawNote: body.slice(0, start), tokens: tokens.slice(first) };
}
function parseMetadata(body) {
  const { rawNote, tokens } = parts(body);
  let kind, target, style;
  const unknownMetadata = [];
  let unsafeMetadata = /<!--\s*co-/.test(rawNote);
  for (const [raw, key, payload, link] of tokens) {
    const value = payload.trim();
    if (key === "type") {
      if (kind || !Object.hasOwn(kinds, value) || link && (value !== "call" || !targetParts(link))) unsafeMetadata = true;
      else {
        kind = value;
        target = link;
      }
    } else if (key === "style") {
      const parsed = parseStyle(raw.trim());
      if (style || parsed.note || link) unsafeMetadata = true;
      else style = parsed.style;
    } else {
      if (link) unsafeMetadata = true;
      unknownMetadata.push(raw.trimStart());
    }
  }
  return { kind, target, style: style || kindStyle(kind), note: rawNote.trim(), unknownMetadata, unsafeMetadata };
}
function writeHeader(value, id, indent, original, current) {
  if (current?.unsafeMetadata || /<!--\s*co-/.test(value.note))
    throw Error("节点元数据无法安全写回，请在 Markdown 源码模式检查格式。");
  const title = value.title.replace(/[\\[\]]/g, "\\$&");
  const style = value.style || kindStyle(value.kind);
  const custom = styleMarker(style) !== styleMarker(kindStyle(value.kind)) ? styleMarker(style, true) : "";
  const type = typeMarker(value);
  const note = value.note ? " " + value.note : "";
  if (!current || !original)
    return indent + "- [" + title + "](" + value.ref.url + ")" + note + custom + type + " ^" + id;
  const old = heading.exec(original)?.groups;
  if (!old || old.id !== id) throw Error("节点格式已变化，无法安全写回。");
  const { rawNote, tokens } = parts(old.body);
  const keepType = value.kind === current.kind && value.target === current.target;
  const keepStyle = value.kind === current.kind && styleMarker(style) === styleMarker(current.style);
  let body = value.note === current.note ? rawNote : value.note ? (rawNote.match(/^\s+/)?.[0] || " ") + value.note : "";
  if (!keepStyle && !tokens.some((t) => t[1] === "style")) body += custom;
  for (const [raw, key] of tokens) {
    if (key === "type" && !keepType) body += type;
    else if (key === "style" && !keepStyle) body += custom;
    else body += raw;
  }
  if (!keepType && !tokens.some((t) => t[1] === "type")) body += type;
  const url = current.ref.url === value.ref.url ? old.url : value.ref.url;
  return old.start + (value.title === current.title ? old.title : title) + "](" + url + ")" + body + old.end;
}

// src/formats/v1/parser.ts
function parseV1({ lines, skip }) {
  const entries = [];
  const ids2 = /* @__PURE__ */ new Set();
  for (let i = 0; i < lines.length; i++) {
    if (skip.has(i)) continue;
    const line = lines[i];
    if (!line.text.includes("^co-")) continue;
    const m = heading.exec(line.text);
    if (!m || ids2.has(m.groups.id)) continue;
    const { id, title, url, body, indent } = m.groups;
    const ref = parseRef(url);
    if (!ref) continue;
    ids2.add(id);
    const entry = {
      id,
      title: title.replace(/\\([\[\]\\])/g, "$1"),
      ...parseMetadata(body),
      detail: "",
      ref,
      lineNotes: /* @__PURE__ */ new Map(),
      indent,
      from: line.from,
      to: line.to
    };
    const details = [];
    let detailIndent;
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
        for (let n = j + 1; n < k; n++) details.push(lines[n].text.slice(begin[1].length));
        entry.to = lines[k].to;
        j = k + 1;
      } else entry.unsafeMetadata = true;
    }
    for (; j < lines.length; j++) {
      const child = /^(\s*)[-*+]\s+(.+?)\s*$/.exec(lines[j].text);
      if (!child || skip.has(j) || width(child[1]) <= width(entry.indent) || detailIndent !== void 0 && detailIndent !== child[1] || /^\[[ xX-]\]\s/.test(child[2]) || /\^[\w-]+\s*$/.test(child[2])) break;
      detailIndent = child[1];
      const annotation = readAnnotation(child[2], ref);
      if (begin && !annotation) break;
      if (annotation) {
        if (entry.lineNotes.has(annotation[0])) entry.unsafeMetadata = true;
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

// src/formats/v1/serializer.ts
function nodeText(value, id, indent, original, current) {
  const [oldHeader, ...oldDetails] = original?.split("\n") || [];
  const header = writeHeader(value, id, indent, oldHeader, current);
  const notes = value.lineNotes;
  if (current && current.detail === value.detail && sameNotes(notes, current.lineNotes))
    return [header, ...oldDetails].join("\n");
  const childIndent = oldDetails[0]?.match(/^\s*/)?.[0] ?? indent + (indent.includes("	") ? "	" : "  ");
  const prefix3 = childIndent + "- ";
  const remaining = new Map(notes);
  const keepDetails = value.detail === current?.detail;
  const details = [];
  const annotations = [];
  let insideDetail = false;
  for (const raw of oldDetails) {
    if (raw.trim() === "<!-- co-detail -->") insideDetail = true;
    const annotation = !insideDetail && current && readAnnotation(raw.replace(/^\s*[-*+]\s+/, "").trimEnd(), current.ref);
    if (annotation) {
      const [line, old] = annotation;
      const next = remaining.get(line);
      if (next !== void 0) {
        const unchanged = next === old && current.ref.url.split("#")[0] === value.ref.url.split("#")[0];
        const updated = unchanged ? raw : prefix3 + encodeAnnotation(value.ref, line, next);
        (keepDetails ? details : annotations).push(updated);
        remaining.delete(line);
      }
    } else if (keepDetails) details.push(raw);
    if (raw.trim() === "<!-- /co-detail -->") insideDetail = false;
  }
  if (!keepDetails && value.detail) {
    for (const line of ["<!-- co-detail -->", ...value.detail.split("\n"), "<!-- /co-detail -->"])
      details.push(line ? childIndent + line : "");
  }
  for (const [line, text] of [...remaining].sort(([a], [b]) => a - b))
    annotations.push(prefix3 + encodeAnnotation(value.ref, line, text));
  return [header, ...details, ...annotations].join("\n");
}

// src/formats/index.ts
function parseScanned(note) {
  return parseV1(note);
}
function parseEntries(text) {
  return parseScanned(scanNote(text));
}

// src/outline.ts
var toggle = import_state2.StateEffect.define();
var revealParents = import_state2.StateEffect.define();
var allRows = import_state2.StateEffect.define();
var blockAction = import_state2.StateEffect.define();
function rowsFor(entries, folded = /* @__PURE__ */ new Set()) {
  const rows = [];
  const stack = [];
  const counters = [];
  for (const entry of entries) {
    const prev = rows[rows.length - 1];
    const first = !prev || entry.from > prev.entry.to + 1;
    if (first) counters.length = stack.length = 0;
    while (stack.length && width(stack[stack.length - 1].entry.indent) >= width(entry.indent)) stack.pop();
    const parent = stack[stack.length - 1];
    if (parent) parent.hasChildren = true;
    counters.length = stack.length + 1;
    counters[stack.length] = (counters[stack.length] || 0) + 1;
    const row = {
      ordinal: counters.join("."),
      block: first ? entry.id : prev.block,
      first,
      entry,
      depth: stack.length,
      parent: parent?.entry.id,
      hasChildren: false,
      hidden: !!parent && (parent.hidden || folded.has(parent.entry.id))
    };
    rows.push(row);
    stack.push(row);
  }
  return rows;
}
function outlineExtension(store, edit, add, remove, annotate, app, extract, read2, definition, rename, orders) {
  const positions = /* @__PURE__ */ new WeakMap();
  const cleanup = /* @__PURE__ */ new WeakMap();
  const refreshRow = /* @__PURE__ */ new WeakMap();
  class OutlineWidget extends import_view.WidgetType {
    constructor(scope, row, sourceOpen, treeClosed, detailOpen, markdown, toolbarState, groupTitle, groupClosed, anyDetail, children, inlineOnly, collapsed, numbered) {
      super();
      this.scope = scope;
      this.row = row;
      this.sourceOpen = sourceOpen;
      this.treeClosed = treeClosed;
      this.detailOpen = detailOpen;
      this.markdown = markdown;
      this.toolbarState = toolbarState;
      this.groupTitle = groupTitle;
      this.groupClosed = groupClosed;
      this.anyDetail = anyDetail;
      this.children = children;
      this.inlineOnly = inlineOnly;
      this.collapsed = collapsed;
      this.numbered = numbered;
    }
    eq(other) {
      return other instanceof OutlineWidget && this.numbered === other.numbered && this.detailOpen === other.detailOpen && this.anyDetail === other.anyDetail && this.sameContent(other);
    }
    updateDOM(dom, _view, previous) {
      const refresh = refreshRow.get(dom);
      if (!refresh || !(previous instanceof OutlineWidget) || !this.sameContent(previous)) return false;
      refresh(this.detailOpen, this.anyDetail, this.numbered);
      return true;
    }
    sameContent(other) {
      return this.row.ordinal === other.row.ordinal && this.row.parent === other.row.parent && this.row.block === other.row.block && this.groupTitle === other.groupTitle && this.groupClosed === other.groupClosed && this.scope === other.scope && this.inlineOnly === other.inlineOnly && this.children.length === other.children.length && this.children.every((entry, i) => {
        const prior = other.children[i];
        return this.collapsed.has(entry.id) === other.collapsed.has(entry.id) && entry.kind === prior.kind && entry.target === prior.target && entry.id === prior.id && entry.from === prior.from && entry.ref.url === prior.ref.url && entry.path === prior.path && entry.note === prior.note && sameNotes(entry.lineNotes, prior.lineNotes) && entry.style.color === prior.style.color && entry.style.icon === prior.style.icon;
      }) && this.markdown === other.markdown && this.toolbarState === other.toolbarState && this.row.entry.kind === other.row.entry.kind && this.row.entry.target === other.row.entry.target && this.row.entry.style.icon === other.row.entry.style.icon && this.row.entry.style.color === other.row.entry.style.color && this.row.first === other.row.first && this.row.entry.id === other.row.entry.id && this.row.entry.from === other.row.entry.from && this.row.entry.to === other.row.entry.to && this.row.entry.title === other.row.entry.title && this.row.entry.note === other.row.entry.note && sameNotes(this.row.entry.lineNotes, other.row.entry.lineNotes) && this.row.entry.detail === other.row.entry.detail && this.row.entry.ref.url === other.row.entry.ref.url && this.row.depth === other.row.depth && this.row.hasChildren === other.row.hasChildren && this.sourceOpen === other.sourceOpen && this.treeClosed === other.treeClosed;
    }
    toDOM(view) {
      const { entry, depth, hasChildren } = this.row;
      const host = document.createElement("div");
      host.className = "co-entry";
      host.style.setProperty("--co-depth", String(depth));
      host.dataset.coId = entry.id;
      const body = host.createDiv({ cls: "co-body" });
      const row = body.createDiv({ cls: this.sourceOpen ? "co-row co-open" : "co-row" });
      const left = row.createDiv({ cls: depth ? "co-left co-child" : "co-left" });
      const button2 = (parent, cls, text, title2, action) => {
        const b = parent.createEl("button", { cls, text, attr: { type: "button", title: title2, "aria-label": title2 } });
        b.addEventListener("mousedown", (e) => e.preventDefault());
        b.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          action();
        });
        return b;
      };
      const change = (kind) => view.dispatch({ effects: toggle.of({ kind, id: entry.id }) });
      let detailTool, numberTool;
      if (this.row.first) {
        const toolbar = host.createDiv({ cls: "co-toolbar" });
        host.prepend(toolbar);
        const heading3 = toolbar.createDiv({ cls: "co-outline-heading" });
        const fold = button2(heading3, "co-group-toggle", "", this.groupClosed ? "展开大纲" : "收起大纲", () => change("group"));
        (0, import_obsidian6.setIcon)(fold, this.groupClosed ? "chevron-right" : "chevron-down");
        fold.setAttribute("aria-expanded", String(!this.groupClosed));
        const name = heading3.createSpan({ cls: "co-outline-title", text: this.groupTitle });
        name.title = this.groupTitle;
        if (rename) {
          const editName = () => rename(entry, view, this.groupTitle);
          name.ondblclick = editName;
          (0, import_obsidian6.setIcon)(button2(heading3, "co-rename-outline", "", "重命名大纲", editName), "pencil");
        }
        if (this.groupClosed) {
          body.remove();
          return host;
        }
        const [hasSource, folded, canRestore] = this.toolbarState.split(",");
        const raw = this.markdown !== null;
        const tool = (label2, icon, action, cls = "") => {
          const b = button2(toolbar, "co-tool " + cls, "", label2, action);
          (0, import_obsidian6.setIcon)(b.createSpan(), icon);
          b.createSpan({ cls: "co-tool-label", text: label2 });
          return b;
        };
        const select = (action) => () => view.dispatch({ effects: blockAction.of({ block: this.row.block, action }) });
        tool("大纲", "list", select("outline"), "co-tab").setAttribute("aria-pressed", String(!raw));
        tool("Markdown", "file-code-2", select("raw"), "co-tab").setAttribute("aria-pressed", String(raw));
        toolbar.createSpan({ cls: "co-spacer" });
        if (!raw) {
          if (orders) numberTool = tool("显示编号", "list-ordered", () => orders.toggleNumbers(view), "co-icon");
          detailTool = tool(
            "显示详情",
            "message-square-text",
            () => select(detailTool?.getAttribute("aria-pressed") === "true" ? "hideDetails" : "details")(),
            "co-icon"
          );
          tool(
            hasSource ? "收起源码" : canRestore ? "恢复源码" : "预览首项",
            "code-xml",
            select(hasSource ? "hideSource" : "restoreSource")
          );
          toolbar.createSpan({ cls: "co-separator" });
          tool(folded ? "展开层级" : "折叠层级", "layers", select(folded ? "expand" : "fold"));
        }
        tool("新建独立大纲", "list-plus", () => add(view, entry, true, true), "co-new-outline");
        tool("添加源码", "plus", () => add(view, entry, true), "co-new");
      }
      if (this.markdown !== null) {
        body.replaceChildren();
        body.createEl("pre", { cls: "co-markdown", text: this.markdown });
        return host;
      }
      for (let i = 0; i < Math.min(depth, 8); i++) {
        const guide = body.createSpan({ cls: "co-guide" });
        guide.style.setProperty("--co-i", String(i));
        guide.setAttribute("aria-hidden", "true");
      }
      const showNumber = orders?.bind(view, this.row, row, left, this.numbered);
      if (hasChildren) {
        const arrow = button2(left, "co-arrow", this.treeClosed ? "›" : "⌄", this.treeClosed ? "展开子树" : "折叠子树", () => change("tree"));
        (0, import_obsidian6.setIcon)(arrow, this.treeClosed ? "chevron-right" : "chevron-down");
        arrow.setAttribute("aria-expanded", String(!this.treeClosed));
      } else left.createSpan({ cls: "co-dot" });
      if (entry.kind) {
        left.dataset.kind = entry.kind;
        left.title = kinds[entry.kind].label;
      }
      left.dataset.color = entry.style.color;
      if (entry.style.icon !== "none") (0, import_obsidian6.setIcon)(left.createSpan({ cls: "co-node-icon" }), entry.style.icon);
      const title = button2(left, "co-title", entry.title, "切换源码预览", () => change("source"));
      title.setAttribute("aria-expanded", String(this.sourceOpen));
      title.title = entry.ref.repo + " · " + entry.ref.path + " · " + entry.ref.sha.slice(0, 8);
      const { markdown, unload } = noteRenderer(app, view);
      const editOnDoubleClick = (el) => el.addEventListener("dblclick", (e) => {
        if (e.target.closest("a,button,input")) return;
        e.preventDefault();
        e.stopPropagation();
        edit(entry, view);
      });
      const note = row.createDiv({ cls: "co-note", attr: { tabindex: "0", title: "双击编辑注释" } });
      if (entry.note) markdown(note, entry.note);
      else note.textContent = "添加注释";
      editOnDoubleClick(note);
      note.onkeydown = (e) => {
        if (e.target === note && e.key === "Enter") {
          e.preventDefault();
          edit(entry, view);
        }
      };
      const actions = row.createDiv({ cls: "co-actions" });
      const detailButton = entry.detail ? button2(actions, "co-action co-detail-toggle", "", "显示详情", () => change("detail")) : void 0;
      if (detailButton) (0, import_obsidian6.setIcon)(detailButton, "message-square-text");
      const extras = actions.createDiv({ cls: "co-extras" });
      const sourceButton = button2(
        actions,
        "co-source-toggle",
        "",
        this.sourceOpen ? "收起本节点源码" : "展开本节点源码",
        () => change("source")
      );
      (0, import_obsidian6.setIcon)(sourceButton, "code-xml");
      sourceButton.setAttribute("aria-expanded", String(this.sourceOpen));
      const link = actions.createEl("a", {
        cls: "co-ref",
        text: entry.ref.start === entry.ref.end ? `L${entry.ref.start}` : `L${entry.ref.start}–${entry.ref.end}`,
        attr: { href: entry.ref.url, target: "_blank", rel: "noopener noreferrer", title: "在 GitHub 打开" }
      });
      (0, import_obsidian6.setIcon)(link.createSpan(), "arrow-up-right");
      link.addEventListener("click", (e) => e.stopPropagation());
      if (entry.kind === "call" && definition) {
        const action = entry.target ? "进入定义" : "关联定义";
        const go = button2(left, "co-call-target", action, action, () => definition(entry, view, entry, false));
        go.title = entry.target ? "进入定义 · " + entry.target : "关联已有节点或粘贴函数定义";
        if (entry.target) (0, import_obsidian6.setIcon)(button2(extras, "co-action co-relink", "", "更改定义关联", () => definition(entry, view, entry, true)), "link");
      }
      (0, import_obsidian6.setIcon)(button2(extras, "co-action", "+", "添加子节点", () => add(view, entry)), "plus");
      (0, import_obsidian6.setIcon)(button2(extras, "co-action", "", "编辑节点", () => edit(entry, view)), "pencil");
      if (read2) (0, import_obsidian6.setIcon)(button2(extras, "co-action co-read", "", "进入函数阅读", () => read2(entry, view)), "book-open");
      if (remove) (0, import_obsidian6.setIcon)(button2(extras, "co-action co-delete", "", "删除节点", () => remove(entry, view)), "trash-2");
      let dispose;
      if (this.sourceOpen) {
        const saved = positions.get(view) || /* @__PURE__ */ new Map();
        positions.set(view, saved);
        const sections2 = sectionFolds(this.scope, entry, this.children);
        const key = this.scope + "@" + entry.id + "@" + entry.ref.url;
        const position = saved.get(key)?.() ?? {
          top: 0,
          left: 0,
          before: 0,
          after: 0,
          contextOpen: false,
          folded: sections2.load()
        };
        const preserve = (scroll, commit, next = entry.ref) => {
          const target = this.scope + "@" + entry.id + "@" + next.url;
          const last = saved.get(target);
          const position2 = expandedPosition(scroll, entry.ref, next);
          saved.set(target, () => position2);
          const result = commit();
          if (!result) {
            if (last) saved.set(target, last);
            else saved.delete(target);
          }
          return result;
        };
        let current;
        dispose = renderPreview(body, entry.ref, store, void 0, () => edit(entry, view), {
          editor: view,
          notes: entry.lineNotes,
          position,
          ready: (_nav, _code, read3) => {
            current = read3;
            saved.set(key, read3);
          },
          save: (line, text, scroll, owner) => preserve(scroll, () => annotate?.(owner || entry, view, line, text) ?? false),
          ranges: extract ? {
            entry,
            children: this.children,
            onFold: sections2.save,
            inlineOnly: this.inlineOnly,
            toggleLayout: () => change("inline"),
            tree: { closed: this.collapsed, expand: (ids2) => view.dispatch({ effects: revealParents.of([entry.id, ...ids2]) }) },
            edit: (child) => edit(child, view),
            follow: definition ? (child) => definition(entry, view, child, false) : void 0,
            locate: (child) => {
              view.dispatch({ effects: [
                revealParents.of([child.id, ...this.children.find((e) => e.id === child.id)?.ancestors || [entry.id]]),
                import_view.EditorView.scrollIntoView(child.from, { y: "center" })
              ] });
              view.requestMeasure({
                read: () => view.dom.querySelector('[data-co-id="' + child.id + '"]'),
                write: (target) => target?.querySelector(".co-title")?.focus({ preventScroll: true })
              });
            },
            apply: (draft, more, scroll) => extract(entry, view, draft, more, (commit) => preserve(
              scroll,
              commit,
              draft.mode === "expand" ? expanded(entry.ref, draft.ref) : entry.ref
            ))
          } : void 0
        });
        const stop = dispose;
        dispose = () => {
          if (current && saved.get(key) === current) {
            const pos = current();
            saved.set(key, () => pos);
          }
          stop();
        };
      }
      let detail, unloadDetail;
      const refresh = (open, any, numbered) => {
        showNumber?.(numbered);
        if (numberTool) {
          const label2 = numbered ? "隐藏编号" : "显示编号";
          numberTool.title = label2;
          numberTool.setAttribute("aria-label", label2);
          numberTool.setAttribute("aria-pressed", String(numbered));
          numberTool.querySelector(".co-tool-label").textContent = label2;
        }
        if (detailTool) {
          const label2 = any ? "隐藏详情" : "显示详情";
          detailTool.title = label2;
          detailTool.setAttribute("aria-label", label2);
          detailTool.setAttribute("aria-pressed", String(any));
          detailTool.querySelector(".co-tool-label").textContent = label2;
        }
        if (!detailButton) return;
        detailButton.title = open ? "隐藏详情" : "显示详情";
        detailButton.setAttribute("aria-label", detailButton.title);
        detailButton.setAttribute("aria-expanded", String(open));
        if (open && !detail) {
          detail = body.createDiv({ cls: "co-detail" });
          const renderer = noteRenderer(app, view);
          unloadDetail = renderer.unload;
          renderer.markdown(detail, entry.detail);
          editOnDoubleClick(detail);
        } else if (!open && detail) {
          unloadDetail?.();
          unloadDetail = void 0;
          detail.remove();
          detail = void 0;
        }
      };
      refresh(this.detailOpen, this.anyDetail, this.numbered);
      refreshRow.set(host, refresh);
      cleanup.set(host, () => {
        dispose?.();
        unloadDetail?.();
        unload();
      });
      return host;
    }
    destroy(dom) {
      cleanup.get(dom)?.();
      cleanup.delete(dom);
      refreshRow.delete(dom);
    }
    ignoreEvent() {
      return true;
    }
  }
  class CalloutOutline extends import_view.WidgetType {
    constructor(items) {
      super();
      this.items = items;
    }
    eq(other) {
      return other instanceof CalloutOutline && this.items.length === other.items.length && this.items.every((item, i) => item.eq(other.items[i]));
    }
    toDOM(view) {
      const root = document.createElement("div");
      root.className = "co-callout-outline";
      for (const item of this.items) root.appendChild(item.toDOM(view));
      return root;
    }
    updateDOM(root, view, previous) {
      if (!(previous instanceof CalloutOutline) || root.children.length !== previous.items.length) return false;
      const old = new Map(previous.items.map((item, i) => [item.row.entry.id, { item, dom: root.children[i] }]));
      let next = root.firstElementChild;
      for (const item of this.items) {
        const prior = old.get(item.row.entry.id);
        if (prior && (item.eq(prior.item) || item.updateDOM(prior.dom, view, prior.item))) {
          old.delete(item.row.entry.id);
          if (prior.dom !== next) root.insertBefore(prior.dom, next);
          next = prior.dom.nextElementSibling;
        } else {
          root.insertBefore(item.toDOM(view), next);
        }
      }
      for (const { item, dom } of old.values()) {
        item.destroy(dom);
        dom.remove();
      }
      return true;
    }
    destroy(root) {
      this.items.forEach((item, i) => item.destroy(root.children[i]));
    }
  }
  class FormatWarning extends import_view.WidgetType {
    constructor(version) {
      super();
      this.version = version;
    }
    eq(other) {
      return other.version === this.version;
    }
    toDOM() {
      const span = document.createElement("span");
      span.className = "co-format-warning";
      span.textContent = "Code Outline · " + (this.version ? "不支持格式 " + this.version : "格式标记异常") + "，插件只读";
      return span;
    }
  }
  const parsed = /* @__PURE__ */ new WeakMap();
  function snapshot(state) {
    let result = parsed.get(state.doc);
    if (!result) {
      const text = state.doc.toString();
      const note = text.includes("^co-") || /code-outline/i.test(text) ? scanNote(text) : void 0;
      result = note ? { entries: parseScanned(note), markers: note.markers } : { entries: [], markers: [] };
      parsed.set(state.doc, result);
    }
    return result;
  }
  const entriesFor = (state) => snapshot(state).entries;
  function decorate(state, ui) {
    const numbered = orders?.settings(ui.scope).numbered ?? false;
    if (!state.field(import_obsidian6.editorLivePreviewField, false)) return import_view.Decoration.none;
    const { entries, markers } = snapshot(state);
    const rows = rowsFor(entries, ui.tree);
    const ranges = [];
    const starts = /* @__PURE__ */ new Map();
    for (const m of markers) {
      if (!m.supported) {
        ranges.push(import_view.Decoration.widget({ widget: new FormatWarning(m.version), side: 1 }).range(m.headerEnd));
      } else if (m.first !== void 0) starts.set(m.first, m);
    }
    const closed = (row) => row.hasChildren && ui.tree.has(row.entry.id);
    const showSource = (row) => !ui.group.has(row.block) && !row.hidden && !closed(row) && ui.source.has(row.entry.id);
    const collapsed = new Set(rows.filter(closed).map((r) => r.entry.id));
    const linked = /* @__PURE__ */ new Map();
    const embedded = /* @__PURE__ */ new Set();
    if (extract && ui.source.size) {
      rows.forEach((row, index) => {
        const { entry } = row;
        if (embedded.has(entry.id) || !showSource(row)) return;
        const matches = descendants(rows, index);
        linked.set(entry.id, matches);
        if (ui.inline.has(entry.id)) for (const item of matches) embedded.add(item.id);
      });
    }
    for (let start = 0; start < rows.length; ) {
      const block = rows[start].block;
      const raw = ui.raw.has(block);
      let detail = false, source = false, folded = false, restore = false, callout = false;
      let end = start;
      do {
        const row = rows[end++];
        const { id, detail: content } = row.entry;
        detail || (detail = ui.detail.has(id));
        source || (source = ui.source.has(id));
        folded || (folded = closed(row));
        restore || (restore = ui.lastSource.has(id));
        callout || (callout = /^\s*>[ \t>]*\[!/m.test(content));
      } while (rows[end]?.block === block);
      const groupClosed = ui.group.has(block);
      const root = rows[start].entry;
      const marker = starts.get(root.from);
      const title = marker?.heading?.title || root.title;
      const toolbar = [source ? "open" : "", folded ? "folded" : "", restore ? "restore" : ""].join(",");
      const items = [];
      for (let i = start; i < end; i++) {
        const row = rows[i], entry = row.entry;
        if (groupClosed) i = end - 1;
        else if (!raw) while (i + 1 < end && (rows[i + 1].hidden || embedded.has(rows[i + 1].entry.id))) i++;
        const from = row.first && marker ? marker.from : entry.from;
        const widget = new OutlineWidget(
          ui.scope,
          row,
          showSource(row),
          closed(row),
          ui.detail.has(entry.id),
          raw ? state.doc.sliceString(from, entry.to) : null,
          row.first ? toolbar : "",
          row.first ? title : "",
          groupClosed,
          row.first && detail,
          linked.get(entry.id) || [],
          ui.inline.has(entry.id),
          collapsed,
          numbered
        );
        if (callout) items.push(widget);
        else ranges.push(import_view.Decoration.replace({ block: true, widget }).range(from, rows[i].entry.to));
      }
      if (callout) {
        ranges.push(import_view.Decoration.replace({ block: true, widget: new CalloutOutline(items) }).range(marker?.from ?? root.from, rows[end - 1].entry.to));
      }
      start = end;
    }
    return import_view.Decoration.set(ranges, true);
  }
  const scopeFor = (state) => noteScope(app, state.field(import_obsidian6.editorInfoField, false)?.file?.path);
  function initial(state, scope) {
    const ui = {
      scope,
      group: /* @__PURE__ */ new Set(),
      inline: /* @__PURE__ */ new Set(),
      raw: /* @__PURE__ */ new Set(),
      lastSource: /* @__PURE__ */ new Set(),
      source: /* @__PURE__ */ new Set(),
      tree: /* @__PURE__ */ new Set(),
      detail: /* @__PURE__ */ new Set()
    };
    loadFolds(scope, entriesFor(state), ui);
    return ui;
  }
  const field = import_state2.StateField.define({
    create(state) {
      const ui = initial(state, scopeFor(state));
      return { ...ui, decorations: decorate(state, ui) };
    },
    update(value, tr) {
      const scope = scopeFor(tr.state);
      const loading = value.scope !== scope || tr.docChanged && !tr.startState.doc.length;
      let changed = loading || tr.docChanged || tr.effects.some((e) => e.is(orderChanged)) || tr.startState.field(import_obsidian6.editorLivePreviewField, false) !== tr.state.field(import_obsidian6.editorLivePreviewField, false);
      if (!changed && !tr.effects.some((e) => e.is(toggle) || e.is(allRows) || e.is(blockAction) || e.is(revealParents))) return value;
      const ui = loading ? initial(tr.state, scope) : { scope, group: new Set(value.group), inline: new Set(value.inline), raw: new Set(value.raw), lastSource: new Set(value.lastSource), source: new Set(value.source), tree: new Set(value.tree), detail: new Set(value.detail) };
      if (tr.docChanged && ui.tree.size) {
        for (const row of rowsFor(entriesFor(tr.state))) if (!row.hasChildren) ui.tree.delete(row.entry.id);
      }
      for (const effect of tr.effects) {
        if (effect.is(revealParents)) {
          for (const id2 of effect.value.slice(1)) {
            ui.tree.delete(id2);
            ui.inline.delete(id2);
          }
          const block = rowsFor(entriesFor(tr.state)).find((r) => effect.value[0] === r.entry.id)?.block;
          if (block) {
            ui.group.delete(block);
            ui.raw.delete(block);
          }
          changed = true;
        }
        if (effect.is(allRows) || effect.is(blockAction)) {
          changed = true;
          const block = effect.is(blockAction) ? effect.value.block : void 0;
          const action = effect.is(blockAction) ? effect.value.action : effect.value;
          const rows = rowsFor(entriesFor(tr.state)).filter((r) => !block || r.block === block);
          const remember = rows.some((r) => ui.source.has(r.entry.id));
          const parents = new Map(rows.map((r) => [r.entry.id, r.parent]));
          const restore = rows.some((r) => ui.lastSource.has(r.entry.id));
          for (const row of rows) {
            const id2 = row.entry.id;
            switch (action) {
              case "raw":
                ui.raw.add(row.block);
                break;
              case "outline":
                ui.raw.delete(row.block);
                break;
              case "restoreSource":
                if (restore ? ui.lastSource.has(id2) : row.first) {
                  ui.source.add(id2);
                  for (let p = id2; p; p = parents.get(p)) ui.tree.delete(p);
                }
                break;
              case "hideSource":
                if (remember) {
                  if (ui.source.has(id2)) ui.lastSource.add(id2);
                  else ui.lastSource.delete(id2);
                }
                ui.source.delete(id2);
                break;
              case "expand":
                ui.tree.delete(id2);
                ui.inline.delete(id2);
                break;
              case "fold":
                if (!row.depth && row.hasChildren) ui.tree.add(id2);
                else ui.tree.delete(id2);
                break;
              case "details":
                if (row.entry.detail) ui.detail.add(id2);
                break;
              case "hideDetails":
                ui.detail.delete(id2);
                break;
            }
          }
        }
        if (!effect.is(toggle)) continue;
        const { kind, id } = effect.value;
        if (kind === "source" && ui.tree.delete(id)) ui.source.add(id);
        else if (!ui[kind].delete(id)) ui[kind].add(id);
        changed = true;
      }
      if (!changed) return value;
      return { ...ui, decorations: decorate(tr.state, ui) };
    },
    provide: (f) => import_view.EditorView.decorations.from(f, (value) => value.decorations)
  });
  const persist = import_view.EditorView.updateListener.of((update) => {
    if (!update.transactions.some((tr) => tr.effects.some((e) => e.is(toggle) || e.is(allRows) || e.is(blockAction) || e.is(revealParents)))) return;
    const ui = update.state.field(field);
    saveFolds(ui.scope, entriesFor(update.state), ui);
  });
  return [field, persist, import_view.EditorView.atomicRanges.of((view) => view.state.field(field).decorations)];
}
function noteRenderer(app, view) {
  const sourcePath = view.state.field(import_obsidian6.editorInfoField, false)?.file?.path || "";
  let component;
  const markdown = (el, text) => {
    if (!app || !text) {
      el.textContent = text;
      return;
    }
    if (!component) {
      component = new import_obsidian6.Component();
      component.load();
    }
    el.addClass("markdown-rendered");
    void import_obsidian6.MarkdownRenderer.render(app, text, el, sourcePath, component).catch(() => {
      el.textContent = text;
    });
    el.addEventListener("click", (e) => {
      const link = e.target.closest("a.internal-link");
      const href = link?.dataset.href || link?.getAttribute("href");
      if (!href || e.defaultPrevented) return;
      e.preventDefault();
      e.stopPropagation();
      void app.workspace.openLinkText(href, sourcePath, e.metaKey || e.ctrlKey);
    });
  };
  return { markdown, unload: () => component?.unload() };
}

// src/definitions.ts
function filePath(view) {
  return view.state.field(import_obsidian7.editorInfoField, false)?.file?.path || "";
}
function canDefine(entry) {
  return !entry.kind || entry.kind === "function";
}
async function resolveTarget(app, source, target) {
  const link = targetParts(target);
  if (!link) throw Error("函数定义引用无效，请重新关联。");
  const path = filePath(source);
  let view = source;
  if (link.file) {
    const file = app.metadataCache.getFirstLinkpathDest(link.file, path);
    if (!file || file.extension !== "md") throw Error("没有找到关联笔记，请重新关联。");
    if (file.path !== path) {
      const find = (editor) => editor?.cm;
      const existing = app.workspace.getLeavesOfType("markdown").map((l) => l.view).find((v) => v.file?.path === file.path && v.getMode() === "source" && find(v.editor)?.dom.isConnected);
      let cm = find(existing?.editor);
      if (!cm) {
        const leaf = app.workspace.getLeaf("tab");
        await leaf.openFile(file, { active: false, state: { mode: "source" } });
        cm = find(leaf.view.editor);
      }
      if (!cm || !cm.dom.isConnected || filePath(cm) !== file.path)
        throw Error("请在编辑视图打开关联笔记后重试。");
      view = cm;
    }
  }
  const entry = parseEntries(view.state.doc.toString()).find((e) => e.id === link.id);
  if (!entry) throw Error("定义节点已删除或块 ID 已改变，请重新关联。");
  if (!canDefine(entry)) throw Error("请选择函数定义或未标注类型的旧版节点。");
  return { view, entry };
}
var DefinitionModal = class extends import_obsidian7.Modal {
  constructor(app, store, call, entries, apply) {
    super(app);
    this.store = store;
    this.call = call;
    this.entries = entries;
    this.apply = apply;
    this.live = false;
  }
  onOpen() {
    this.live = true;
    const root = this.contentEl;
    root.addClass("co-modal", "co-definition-modal");
    const call = this.call;
    root.createEl("h2", { text: "关联函数定义 · " + call.title });
    root.createDiv({ cls: "co-parent-help", text: "调用位置保留在 " + call.ref.path + " " + label(call.ref) });
    if (call.target) root.createDiv({ cls: "co-parent-path", text: "当前定义 [[" + call.target + "]] · 改绑或解除不会删除原定义" });
    const labelInput = root.createEl("label", { text: "复用已有节点" });
    const select = labelInput.createEl("select", { cls: "co-existing-definition" });
    select.createEl("option", { text: "选择本篇笔记中的函数或旧版节点" }).value = "";
    for (const entry of this.entries) {
      if (!canDefine(entry) || entry.id === call.id) continue;
      select.createEl("option", { text: entry.title + " · " + entry.ref.path + " " + label(entry.ref) + " · " + entry.id }).value = entry.id;
    }
    const input = root.createEl("label", { text: "GitHub 永久链接或 Obsidian 块引用" }).createEl("input", { type: "text", cls: "co-definition-input" });
    input.placeholder = "https://github.com/…#L123 或 [[VFS#^co-001]]";
    const info = root.createDiv({ cls: "co-parent-help" });
    const update = () => {
      const ref = parseRef(input.value.trim());
      info.textContent = ref ? "将预览 " + ref.path + " " + label(ref) + "，确认后新增函数定义节点。" : "复用已有节点时，所有调用点共用同一份分析。";
    };
    input.oninput = () => {
      select.value = "";
      update();
    };
    select.onchange = () => {
      input.value = select.value ? "[[#^" + select.value + "]]" : "";
      update();
    };
    update();
    const actions = root.createDiv({ cls: "co-form-actions" });
    const button2 = (text, cls, run) => {
      const b = actions.createEl("button", { type: "button", cls, text });
      b.onclick = run;
      return b;
    };
    const submit = (action) => {
      if (this.apply(action)) this.close();
    };
    if (call.target) button2("解除关联", "co-unlink", () => submit({ type: "clear" }));
    if (/\.(c|h)$/i.test(call.ref.path)) {
      const lookup = button2("查找同文件定义", "co-local-definition", async () => {
        lookup.disabled = true;
        const previous = input.value;
        try {
          const name = /^\s*([a-zA-Z_]\w*)\s*(?:\(.*\))?\s*$/.exec(call.title)?.[1];
          const lines = await this.store.get(call.ref);
          if (!this.live || input.value !== previous) return;
          const found = name ? localFunctions(lines, name) : [];
          if (found.length !== 1) {
            info.textContent = "未找到唯一、明确的同文件定义。请粘贴永久链接或选择已有节点。";
            return;
          }
          select.value = "";
          input.value = fileRange(call.ref, found[0].start, found[0].end).url;
          update();
        } catch {
          info.textContent = "无法获取源文件，请手动粘贴链接。";
        } finally {
          lookup.disabled = false;
        }
      });
    }
    button2("稍后分析", "co-later", () => this.close());
    const confirm = button2("继续", "mod-cta", () => {
      const raw = input.value.trim();
      const ref = parseRef(raw);
      if (ref) {
        submit({ type: "new", ref });
        return;
      }
      const target = /^\[\[([^\]|]+)(?:\|[^\]]*)?\]\]$/.exec(raw)?.[1];
      const parts2 = target && targetParts(target);
      if (!target || !parts2) {
        new import_obsidian7.Notice("请粘贴完整永久链接或带块 ID 的双链。");
        return;
      }
      if (!parts2.file && !this.entries.some((e) => canDefine(e) && e.id === parts2.id)) {
        new import_obsidian7.Notice("请选择已存在的定义节点。");
        return;
      }
      submit({ type: "existing", target });
    });
    input.onkeydown = (e) => {
      if (e.key === "Enter" && !e.isComposing) {
        e.preventDefault();
        confirm.click();
      }
    };
    input.focus();
  }
  onClose() {
    this.live = false;
    this.contentEl.empty();
  }
};

// src/reader.ts
var import_obsidian8 = require("obsidian");
var import_commands = require("@codemirror/commands");
function control(host, icon, title, run) {
  const b = host.createEl("button", { type: "button", cls: "co-reader-control", attr: { title, "aria-label": title } });
  (0, import_obsidian8.setIcon)(b, icon);
  b.onclick = run;
  return b;
}
var FunctionReader = class extends import_obsidian8.Modal {
  constructor(app, view, store, root, actions) {
    super(app);
    this.view = view;
    this.store = store;
    this.root = root;
    this.actions = actions;
    this.live = false;
    this.trail = [];
    this.navigationId = 0;
    this.pendingJump = false;
    this.past = [];
    this.future = [];
    this.updateButtons = () => {
    };
    this.returnTop = 0;
    this.returnLeft = 0;
    this.collapsed = /* @__PURE__ */ new Set();
    this.sourceHidden = false;
    this.path = [];
    this.byId = /* @__PURE__ */ new Map();
    this.width = 26;
    this.queued = false;
    this.snapshot = "";
    this.renderTree = () => {
    };
    this.unloadNotes = () => {
    };
    this.details = /* @__PURE__ */ new Set();
    this.parents = /* @__PURE__ */ new Map();
    this.origin = view;
    this.file = filePath(view);
    this.hostApp = app;
    this.storage = readingState(app, view);
    const saved = this.storage.load(root, () => parseEntries(view.state.doc.toString()));
    this.active = saved?.active || root.id;
    this.panel = saved?.panel;
    this.state = saved?.position;
    this.width = saved?.width || 26;
    this.collapsed = new Set(saved?.collapsed);
    this.details = new Set(saved?.details);
    this.sourceHidden = saved?.sourceHidden === true;
    this.resume = saved;
  }
  onOpen() {
    this.live = true;
    this.returnTop = this.view.scrollDOM.scrollTop;
    this.returnLeft = this.view.scrollDOM.scrollLeft;
    const host = this.contentEl;
    host.addClass("co-reader", "co-entry");
    const bar = host.createDiv({ cls: "co-reader-bar" });
    this.crumbs = bar.createDiv({ cls: "co-crumbs" });
    const toggle2 = control(bar, "panel-left", "切换大纲", () => {
      const visible = this.list.ownerDocument.defaultView?.getComputedStyle(this.list).display !== "none";
      this.shell.classList.toggle("co-hide-tree", visible);
      this.shell.classList.toggle("co-show-tree", !visible);
    });
    bar.prepend(toggle2);
    bar.createSpan({ cls: "co-spacer" });
    const back = control(bar, "arrow-left", "后退", () => this.past.length ? this.travel(this.past, this.future) : this.returnTo(this.trail.length - 1));
    const forward = control(bar, "arrow-right", "前进", () => this.travel(this.future, this.past));
    this.updateButtons = () => {
      back.disabled = !this.past.length && !this.trail.length;
      forward.disabled = !this.future.length;
    };
    this.updateButtons();
    this.numbers = control(bar, "list-ordered", "显示编号", () => {
      this.actions.orders.toggleNumbers(this.view);
      this.renderTree();
    });
    control(bar, "undo-2", "撤销笔记修改", () => (0, import_commands.undo)(this.view));
    control(bar, "redo-2", "重做笔记修改", () => (0, import_commands.redo)(this.view));
    control(bar, "x", "退出阅读", () => this.close());
    const shell = this.shell = host.createDiv({ cls: "co-reader-shell" });
    this.list = shell.createDiv({ cls: "co-reader-list" });
    const divider = shell.createDiv({ cls: "co-divider" });
    divider.setAttribute("role", "separator");
    divider.setAttribute("aria-label", "调整大纲宽度");
    divider.setAttribute("aria-orientation", "vertical");
    divider.tabIndex = 0;
    const resize = (pct) => {
      this.width = Math.max(16, Math.min(52, pct));
      shell.style.setProperty("--co-sidebar", this.width + "%");
      divider.setAttribute("aria-valuenow", String(Math.round(this.width)));
    };
    resize(this.width);
    divider.onpointerdown = (e) => divider.setPointerCapture(e.pointerId);
    divider.onpointermove = (e) => {
      if (!divider.hasPointerCapture(e.pointerId)) return;
      const box = shell.getBoundingClientRect();
      if (box.width) resize((e.clientX - box.left) * 100 / box.width);
    };
    divider.onkeydown = (e) => {
      if (!e.altKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        e.preventDefault();
        resize(this.width + (e.key === "ArrowRight" ? 2 : -2));
      }
    };
    this.source = shell.createDiv({ cls: "co-reader-source" });
    host.onkeydown = (e) => {
      if (e.isComposing || e.target.closest("input,textarea,select,[contenteditable=true]")) return;
      if (e.altKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        e.preventDefault();
        e.stopPropagation();
        (e.key === "ArrowLeft" ? back : forward).click();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
        e.preventDefault();
        e.stopPropagation();
        const search = this.source.querySelector(".co-find");
        if (search?.parentElement?.hidden) this.source.querySelector('[title="函数内搜索"]')?.click();
        else search?.focus();
      }
    };
    this.refresh();
  }
  frame() {
    return {
      view: this.view,
      file: this.file,
      entry: this.root,
      active: this.active,
      panel: this.panel,
      mark: this.code ? bookmark(this.code, this.active) : this.resume,
      position: this.position?.() || this.state,
      collapsed: this.collapsed,
      sourceHidden: this.sourceHidden,
      details: this.details,
      past: this.past,
      future: this.future,
      listTop: this.list.scrollTop
    };
  }
  persist() {
    const mark = this.code ? bookmark(this.code, this.active) : this.resume;
    this.storage.save({
      line: mark?.line || 0,
      offset: mark?.offset || 0,
      top: mark?.top || 0,
      left: mark?.left || 0,
      active: this.active,
      panel: this.panel,
      id: this.root.id,
      url: this.root.ref.url,
      width: this.width,
      collapsed: [...this.collapsed],
      details: [...this.details],
      sourceHidden: this.sourceHidden,
      position: this.position?.() || this.state
    }, this.path);
  }
  switchRoot({ view, entry }, prior) {
    this.persist();
    this.dispose?.();
    this.dispose = void 0;
    this.position = void 0;
    this.code = void 0;
    this.nav = void 0;
    this.view = view;
    this.file = filePath(view);
    this.root = entry;
    this.storage = readingState(this.hostApp, view);
    const saved = this.storage.load(entry, () => parseEntries(view.state.doc.toString()));
    if (prior?.entry.ref.url !== entry.ref.url) prior = void 0;
    this.panel = prior ? prior.panel : saved?.panel;
    this.pendingJump = false;
    this.state = prior ? prior.position : saved?.position;
    this.resume = prior ? prior.mark : saved;
    this.active = prior?.active || saved?.active || entry.id;
    this.collapsed = prior?.collapsed || new Set(saved?.collapsed);
    this.sourceHidden = prior?.sourceHidden ?? saved?.sourceHidden === true;
    this.details = prior?.details || new Set(saved?.details);
    this.past = prior?.past || [];
    this.future = prior?.future || [];
    this.updateButtons();
    this.refresh();
    this.list.scrollTop = prior?.listTop || 0;
  }
  returnTo(index) {
    ++this.navigationId;
    const prior = this.trail[index];
    if (!prior) return;
    const { view, file } = prior;
    const entry = view.dom.isConnected && filePath(view) === file && parseEntries(view.state.doc.toString()).find((n) => n.id === prior.entry.id);
    if (!entry) {
      new import_obsidian8.Notice("原笔记已关闭或阅读节点已删除。");
      return;
    }
    this.trail.length = index;
    this.switchRoot({ view, entry }, prior);
  }
  async follow(call) {
    if (!this.live || !this.byId.has(call.id)) return;
    if (call.kind === "call" && !call.target) {
      this.actions.link(call);
      return;
    }
    const token = ++this.navigationId;
    const snapshot = this.snapshot;
    try {
      const dest = call.kind === "call" ? await resolveTarget(this.hostApp, this.view, call.target) : { view: this.view, entry: call };
      if (!this.live || token !== this.navigationId || this.view.state.doc.toString() !== snapshot) return;
      if (dest.view === this.view && dest.entry.id === this.root.id) {
        this.locate(this.root);
        return;
      }
      const index = this.trail.findIndex((frame) => frame.view === dest.view && frame.entry.id === dest.entry.id);
      if (index >= 0) {
        this.returnTo(index);
        return;
      }
      this.trail.push(this.frame());
      this.switchRoot(dest);
    } catch (error) {
      if (this.live && token === this.navigationId) new import_obsidian8.Notice(error instanceof Error ? error.message : "无法进入函数定义，请检查关联。");
    }
  }
  includesNode(id) {
    return this.byId.has(id);
  }
  revealOrder(id, parentId) {
    this.collapsed.delete(parentId);
    this.active = id;
  }
  changed() {
    if (!this.live || this.queued) return;
    this.queued = true;
    queueMicrotask(() => {
      this.queued = false;
      if (this.live) this.refresh();
    });
  }
  stop() {
    const mark = this.code ? bookmark(this.code, this.active) : this.resume;
    return {
      line: 0,
      offset: 0,
      top: 0,
      left: 0,
      ...mark,
      active: this.active,
      panel: this.panel,
      position: this.position?.() || this.state
    };
  }
  record() {
    this.past.push(this.stop());
    if (this.past.length > 100) this.past.shift();
    this.future = [];
    this.updateButtons();
  }
  travel(from, to) {
    while (from.length) {
      const target = from.pop();
      const entry = this.byId.get(target.active);
      if (!entry) continue;
      to.push(this.stop());
      this.nav?.restore();
      this.locate(entry, target);
      break;
    }
    this.updateButtons();
  }
  panelFor(entry) {
    if (contains(this.root.ref, entry.ref)) return this.root;
    let candidate = entry;
    for (let n = entry; n; n = this.byId.get(this.parents.get(n.id) || "")) {
      if (!contains(n.ref, entry.ref)) continue;
      candidate = n;
      if (n.kind === "function") break;
    }
    return candidate;
  }
  jump(nav, entry, owner) {
    const { start, end } = entry.ref;
    nav.jump(start, entry.id === owner.id && entry.kind === "function" ? start : end, false);
  }
  locate(entry, target) {
    if (!this.byId.has(entry.id)) return;
    ++this.navigationId;
    if (!target) this.record();
    const owner = this.panelFor(entry);
    const next = owner.id === this.root.id ? void 0 : { id: owner.id, url: owner.ref.url };
    const switchPane = next?.id !== this.panel?.id;
    const returning = target && target.panel?.id === next?.id && target.panel?.url === next?.url ? target : void 0;
    const old = this.active;
    this.active = entry.id;
    this.sourceHidden = false;
    this.collapsed.delete(owner.id);
    for (let p = this.parents.get(entry.id); p; p = this.parents.get(p)) this.collapsed.delete(p);
    if (switchPane || !this.nav) {
      if (switchPane) {
        this.panel = next;
        this.position = void 0;
        this.state = returning?.position || [...this.past].reverse().find((p) => p.panel?.id === next?.id && p.panel?.url === next?.url)?.position;
      }
      this.resume = returning;
      this.pendingJump = !returning || entry.id !== owner.id;
      if (switchPane || !this.source.querySelector(".co-preview")) this.refresh();
      else this.renderTree();
      return;
    }
    if (!this.list.querySelector('[data-node="' + entry.id + '"]')) this.renderTree();
    else {
      this.list.querySelector('[data-node="' + old + '"]')?.classList.remove("is-active");
      this.list.querySelector('[data-node="' + entry.id + '"]')?.classList.add("is-active");
    }
    this.list.querySelector(".co-reader-item.is-active")?.scrollIntoView?.({ block: "nearest" });
    this.jump(this.nav, entry, owner);
    if (returning && this.code) restorePosition(this.code, returning);
  }
  refresh() {
    if (!this.view.dom.isConnected || filePath(this.view) !== this.file) {
      this.close();
      return;
    }
    this.snapshot = this.view.state.doc.toString();
    const rows = rowsFor(parseEntries(this.snapshot));
    const at = rows.findIndex((r) => r.entry.id === this.root.id);
    if (at < 0) {
      new import_obsidian8.Notice("阅读节点已移除，已返回笔记。");
      this.close();
      return;
    }
    const outline = rows[at].entry;
    const scope = rows.slice(at, at + 1);
    for (let i = at + 1; i < rows.length && rows[i].block === rows[at].block && rows[i].depth > rows[at].depth; i++) scope.push(rows[i]);
    const oldEntries = this.byId;
    this.path = scope.map((row) => row.entry);
    this.byId = new Map(this.path.map((e) => [e.id, e]));
    this.parents = new Map(scope.map((r) => [r.entry.id, r.parent]));
    const same = outline.ref.url === this.root.ref.url;
    const selected = this.panel && this.byId.get(this.panel.id);
    const invalid = this.panel && selected?.ref.url !== this.panel.url;
    const previous = this.position?.() || this.state;
    const priorPanel = this.panel && oldEntries.get(this.panel.id);
    if (same && invalid && selected && priorPanel && priorPanel.ref.url === this.panel?.url && contains(selected.ref, priorPanel.ref)) {
      this.panel = { id: selected.id, url: selected.ref.url };
      this.state = previous && expandedPosition(previous, priorPanel.ref, selected.ref);
    } else if (!same || invalid) {
      const grows = !this.panel && contains(outline.ref, this.root.ref);
      this.state = grows && previous ? expandedPosition(previous, this.root.ref, outline.ref) : void 0;
      this.past = [];
      this.future = [];
      this.updateButtons();
      if (!same) {
        this.collapsed.clear();
        this.details.clear();
      }
      this.panel = void 0;
      this.pendingJump = false;
      this.resume = void 0;
      this.active = outline.id;
      this.sourceHidden = false;
    } else this.state = previous;
    this.root = outline;
    const root = this.panel && selected || outline;
    if (!this.byId.has(this.active)) this.active = root.id;
    this.dispose?.();
    this.dispose = void 0;
    this.nav = void 0;
    this.position = void 0;
    this.code = void 0;
    const children = descendants(scope, scope.findIndex((r) => r.entry.id === root.id));
    const childrenById = new Set(children.map((e) => e.id));
    this.crumbs.replaceChildren();
    this.trail.forEach((frame, i) => {
      const crumb = this.crumbs.createEl("button", { type: "button", cls: "co-crumb", text: frame.entry.title });
      crumb.title = frame.file + " · " + label(frame.entry.ref);
      crumb.onclick = () => this.returnTo(i);
      this.crumbs.createSpan({ text: "›" });
    });
    if (this.panel) {
      const crumb = this.crumbs.createEl("button", { type: "button", cls: "co-crumb", text: outline.title });
      crumb.title = "返回 " + outline.title + " · " + label(outline.ref);
      crumb.onclick = () => {
        const prior = [...this.past].reverse().find((p) => !p.panel && this.byId.has(p.active));
        if (!prior) {
          this.locate(outline);
          return;
        }
        this.record();
        this.locate(this.byId.get(prior.active), prior);
      };
      this.crumbs.createSpan({ text: "›" });
    }
    this.title = this.crumbs.createEl("strong");
    this.title.textContent = root.title + " · " + root.ref.path + " " + label(root.ref);
    const branches = new Set(scope.filter((r) => r.hasChildren).map((r) => r.entry.id));
    for (const id of this.collapsed) if (!branches.has(id)) this.collapsed.delete(id);
    const ancestry = [];
    for (let id = root.id; id; id = this.parents.get(id)) ancestry.push(id);
    const rootClosed = () => this.sourceHidden || ancestry.some((id) => this.collapsed.has(id));
    const initiallyClosed = rootClosed();
    let refreshRanges, toggleRange;
    const updateFolds = () => {
      if (rootClosed() !== initiallyClosed) {
        if (this.code) this.resume = bookmark(this.code, this.active);
        this.refresh();
      } else {
        refreshRanges?.();
        this.renderTree();
      }
      this.persist();
    };
    const revealRoot = () => {
      for (const id of ancestry) this.collapsed.delete(id);
      this.sourceHidden = false;
      updateFolds();
    };
    const show = (entry) => this.locate(entry);
    this.renderTree = () => {
      const orders = this.actions.orders;
      const numbered = orders.settings(orders.scope(this.view)).numbered;
      this.numbers.title = numbered ? "隐藏编号" : "显示编号";
      this.numbers.setAttribute("aria-label", this.numbers.title);
      this.numbers.setAttribute("aria-pressed", String(numbered));
      this.unloadNotes();
      const { markdown, unload } = noteRenderer(this.hostApp, this.view);
      this.unloadNotes = unload;
      const top = this.list.scrollTop;
      this.list.replaceChildren();
      const hiddenRanges = new Set(this.nav?.folds() || this.state?.folded);
      let skip = Infinity;
      for (const row of scope) {
        if (row.depth > skip) continue;
        const entry = row.entry;
        const folded = this.collapsed.has(entry.id);
        skip = folded ? row.depth : Infinity;
        const line = this.list.createDiv({ cls: "co-reader-item" });
        if (entry.kind) line.dataset.kind = entry.kind;
        line.dataset.node = entry.id;
        line.dataset.color = entry.style.color;
        line.style.setProperty("--level", String(row.depth - rows[at].depth));
        line.classList.toggle("is-active", this.active === entry.id);
        orders.bind(this.view, row, line, line, numbered, outline.id);
        if (row.hasChildren) {
          const arrow = control(line, folded ? "chevron-right" : "chevron-down", folded ? "展开分支" : "收起分支", () => {
            if (!this.collapsed.delete(entry.id)) this.collapsed.add(entry.id);
            updateFolds();
          });
          arrow.setAttribute("aria-expanded", String(!folded));
        } else line.createSpan({ cls: "co-reader-dot" });
        const body = line.createDiv({ cls: "co-reader-caption" });
        const name = body.createEl("button", { type: "button", cls: "co-reader-name" });
        const title = name.createSpan();
        if (entry.style.icon !== "none") (0, import_obsidian8.setIcon)(title.createSpan(), entry.style.icon);
        title.createSpan({ text: entry.title });
        const render = (cls, text) => {
          const el = body.createDiv({ cls });
          markdown(el, text);
          el.ondblclick = (e) => {
            if (!e.target.closest("a,button,input")) this.actions.edit(entry);
          };
        };
        if (entry.note) render("co-reader-note", entry.note);
        name.title = entry.ref.path + " " + label(entry.ref);
        const parent = row.parent && this.byId.get(row.parent);
        if (parent && !contains(parent.ref, entry.ref)) {
          name.createSpan({ cls: "co-reader-outside", text: "↗ " + name.title });
        }
        if (entry.kind) name.title = kinds[entry.kind].label + " · " + name.title;
        name.onclick = () => {
          if (entry.kind === "call") void this.follow(entry);
          else show(entry);
        };
        if (entry.kind === "call") {
          const go = body.createEl("button", { type: "button", cls: "co-call-target", text: entry.target ? "进入定义" : "关联定义" });
          go.onclick = () => void this.follow(entry);
        }
        const isRoot = entry.id === root.id;
        if (isRoot || childrenById.has(entry.id) && !rootClosed()) {
          const hidden = isRoot ? rootClosed() : folded || hiddenRanges.has(entry.id);
          const source = control(line, "code-xml", hidden ? "展开本节点源码" : "收起本节点源码", () => {
            if (!isRoot) {
              toggleRange?.(entry.id);
              return;
            }
            if (hidden) revealRoot();
            else {
              this.sourceHidden = true;
              updateFolds();
            }
          });
          source.addClass("co-source-toggle");
          source.setAttribute("aria-expanded", String(!hidden));
          source.disabled = !isRoot && !toggleRange;
        }
        const actions = line.createDiv({ cls: "co-reader-item-tools" });
        if (entry.kind === "call") {
          control(actions, "crosshair", "定位调用点 " + entry.title, () => show(entry));
          if (entry.target) control(actions, "link", "更改定义关联 " + entry.title, () => this.actions.link(entry));
        }
        if (entry.detail) {
          const expanded2 = this.details.has(entry.id);
          const toggle2 = control(line, "message-square-text", (expanded2 ? "隐藏详情 " : "显示详情 ") + entry.title, () => {
            if (!this.details.delete(entry.id)) this.details.add(entry.id);
            this.renderTree();
            this.persist();
          });
          toggle2.addClass("co-detail-toggle");
          line.insertBefore(toggle2, actions);
          toggle2.setAttribute("aria-expanded", String(expanded2));
          if (expanded2) render("co-reader-detail", entry.detail);
        }
        control(actions, "pencil", "编辑 " + entry.title, () => this.actions.edit(entry));
        control(actions, "trash-2", "删除 " + entry.title, () => this.actions.remove(entry));
      }
      this.list.scrollTop = top;
    };
    this.renderTree();
    this.source.replaceChildren();
    if (rootClosed()) {
      const reopen = this.source.createEl("button", { type: "button", cls: "co-reader-reopen", text: "展开源码 · " + root.title });
      reopen.onclick = revealRoot;
      return;
    }
    const fresh = () => {
      if (this.view.state.doc.toString() === this.snapshot && !this.view.state.readOnly) return true;
      new import_obsidian8.Notice("笔记已变化，请重新确认后保存。");
      return false;
    };
    this.dispose = renderPreview(this.source, root.ref, this.store, void 0, () => this.actions.edit(root), {
      editor: this.view,
      position: this.state,
      notes: root.lineNotes,
      save: (line, text, position, owner) => {
        this.state = position;
        return fresh() && this.actions.annotate(owner || root, line, text);
      },
      ranges: {
        entry: root,
        children,
        inlineOnly: false,
        toggleLayout: () => {
        },
        reader: true,
        tree: { closed: this.collapsed, expand: (ids2) => {
          for (const id of ids2) this.collapsed.delete(id);
          updateFolds();
        } },
        controls: (refresh, toggle2) => {
          refreshRanges = refresh;
          toggleRange = toggle2;
        },
        onFold: () => {
          this.renderTree();
          this.persist();
        },
        locate: show,
        edit: this.actions.edit,
        follow: (e) => void this.follow(e),
        apply: (draft, more, position) => {
          this.state = position;
          return fresh() && this.actions.apply(root, draft, more);
        }
      },
      onJump: () => this.record(),
      ready: (nav, code, position) => {
        this.nav = nav;
        this.code = code;
        this.position = position;
        this.renderTree();
        const active = this.byId.get(this.active);
        if (active && contains(root.ref, active.ref)) {
          if (this.pendingJump) this.jump(nav, active, root);
          else if (active.id !== root.id) nav.highlight(active.ref.start, active.ref.end);
        }
        if (this.pendingJump || this.resume) {
          this.pendingJump = false;
          if (this.resume) restorePosition(code, this.resume);
          this.list.querySelector(".is-active")?.scrollIntoView?.({ block: "nearest" });
          this.resume = void 0;
        }
      }
    });
  }
  onClose() {
    this.live = false;
    this.persist();
    this.dispose?.();
    this.unloadNotes();
    this.actions.closed();
    this.contentEl.empty();
    if (this.origin.dom.isConnected) {
      this.origin.focus();
      this.origin.scrollDOM.scrollTop = this.returnTop;
      this.origin.scrollDOM.scrollLeft = this.returnLeft;
    }
  }
};

// src/main.ts
var import_obsidian10 = require("obsidian");
var import_view2 = require("@codemirror/view");
var import_state3 = require("@codemirror/state");
var import_commands2 = require("@codemirror/commands");

// src/tree.ts
function heading2(title) {
  if (!title.trim() || /[\r\n]/.test(title)) throw Error("请输入单行大纲标题。");
  return "## " + title.trim();
}
function outlineHeader(value) {
  return FORMAT_MARKER + "\n" + heading2(value.outlineTitle?.trim() || value.title) + "\n";
}
function retab(text, old, next) {
  if (old === next) return text;
  return text.split("\n").map((line) => {
    if (!line) return "";
    if (!line.startsWith(old)) throw Error("缩进不一致，请先在源码模式整理这段列表。");
    return next + line.slice(old.length);
  }).join("\n");
}
var OutlineTree = class {
  constructor(text, manual = /* @__PURE__ */ new Set()) {
    this.text = text;
    this.manual = manual;
    this.nodes = [];
    this.byId = /* @__PURE__ */ new Map();
    this.unsafe = /* @__PURE__ */ new Set();
    const note = scanNote(text);
    this.markers = note.markers;
    for (const row of rowsFor(parseScanned(note))) {
      if (row.entry.unsafeMetadata) this.unsafe.add(row.block);
      const parent = row.parent ? this.byId.get(row.parent) : void 0;
      const n = { block: row.block, entry: row.entry, parent, depth: row.depth, index: this.nodes.length, end: row.entry.to, count: 0 };
      this.nodes.push(n);
      this.byId.set(row.entry.id, n);
      if (parent) parent.firstChild ?? (parent.firstChild = n);
    }
    for (let i = this.nodes.length - 1; i >= 0; i--) {
      const n = this.nodes[i];
      if (n.parent) {
        n.parent.end = Math.max(n.parent.end, n.end);
        n.parent.count += n.count + 1;
      }
    }
  }
  blocked(pos) {
    return blockedAt(this.markers, pos);
  }
  writable(n) {
    if (this.byId.get(n.entry.id) !== n || this.unsafe.has(n.block))
      throw Error("节点元数据无法安全写回，请在 Markdown 源码模式检查格式。");
  }
  formatReport() {
    const roots = new Set(this.nodes.filter((n) => n.entry.id === n.block).map((n) => n.entry.from));
    const explicit = this.markers.filter((m) => m.supported && m.first !== void 0 && roots.has(m.first)).length;
    const total = new Set(this.nodes.map((n) => n.block)).size;
    const lines = ["Format 1 大纲 " + total + " 个，其中未标记 " + Math.max(0, total - explicit) + " 个。"];
    for (const m of this.markers) {
      if (!m.supported) lines.push("第 " + m.line + " 行 · " + (m.version ? "不支持格式 " + m.version : "格式标记异常") + "，插件已禁止写入。");
      else if (m.first === void 0 || !roots.has(m.first)) lines.push("第 " + m.line + " 行 · 格式标记后没有可识别的大纲。");
    }
    if (this.unsafe.size) lines.push(this.unsafe.size + " 个大纲存在无法安全写回的元数据。");
    return lines.join("\n");
  }
  // An edit in a neighboring block must not change the text or boundaries
  // of any protected list (including a version that uses unfamiliar syntax).
  verifyProtected(next) {
    const frozen = (tree) => tree.markers.filter((m) => !m.supported).map((m) => tree.text.slice(m.from, m.to));
    const before = frozen(this), after = frozen(next);
    if (before.length !== after.length || before.some((text, i) => text !== after[i]))
      throw Error("操作会影响未知格式的大纲，已取消。");
  }
  parents(exclude, block = exclude?.block) {
    const names = [];
    const result = [];
    for (const n of this.nodes) {
      if (block && block !== n.block) continue;
      if (exclude && n.index >= exclude.index && n.index <= exclude.index + exclude.count) continue;
      names.length = n.depth;
      names.push(n.entry.title);
      const { id, title, ref } = n.entry;
      result.push({ id, title, ref, parentId: n.parent?.entry.id || "", depth: n.depth, path: names.join(" › ") });
    }
    return result;
  }
  root(n) {
    while (n.parent) n = n.parent;
    return n;
  }
  childIndent(parent) {
    const indent = parent.entry.indent;
    if (parent.firstChild) return parent.firstChild.entry.indent;
    const unit = parent.parent && indent.startsWith(parent.parent.entry.indent) ? indent.slice(parent.parent.entry.indent.length) : indent.includes("	") ? "	" : "  ";
    return indent + unit;
  }
  // Protect ordinary Markdown (e.g. a task list, nested fence, or continuation)
  // that follows a node but was deliberately not included by the parser.
  checkBoundary(n) {
    const next = this.text.slice(n.end).match(/^\n(?:[ \t]*\n)*([ \t]*)\S/);
    if (next && width(next[1]) > width(n.entry.indent))
      throw Error("这个节点后有混排的缩进内容。请先在源码模式确认范围，以免误移或误删。");
  }
  siblings(block, parent, exclude) {
    return this.nodes.filter((n) => n.block === block && n.parent === parent && n !== exclude);
  }
  comparable(parent, value) {
    return value.kind !== "function" && sameFile(parent.entry.ref, value.ref);
  }
  // All positions are gaps between complete sibling subtrees. A gap after
  // the final line is represented by end + 1, even at EOF.
  gap(block, parent, value, exclude) {
    const siblings = this.siblings(block, parent, exclude);
    const choice = value.placement;
    if (choice?.at === "before" || choice?.at === "after") {
      const ref = siblings.find((s) => s.entry.id === choice.ref);
      if (!ref) throw Error("参考节点已变化，请重新选择同级节点。");
      return choice.at === "before" ? ref.entry.from : ref.end + 1;
    }
    if (!siblings.length) {
      if (parent) return parent.entry.to + 1;
      return exclude.entry.from;
    }
    if (choice?.at === "first") return siblings[0].entry.from;
    if (parent && this.comparable(parent, value) && (choice?.at === "auto" || !choice && !this.manual.has(parent.entry.id))) {
      const next = siblings.find((s) => this.comparable(parent, s.entry) && s.entry.ref.start > value.ref.start);
      if (next) return next.entry.from;
    }
    return siblings[siblings.length - 1].end + 1;
  }
  checkGap(block, gap) {
    const before = this.nodes.find((n) => n.end + 1 === gap && n.block === block);
    if (before) this.checkBoundary(before);
  }
  insertAt(gap, text) {
    if (gap > this.text.length) return { from: gap - 1, to: gap - 1, insert: "\n" + text };
    return { from: gap, to: gap, insert: text + "\n" };
  }
  relocate(n, parent, gap, content) {
    this.checkBoundary(n);
    if (parent) this.checkBoundary(parent);
    this.checkGap(n.block, gap);
    const start = n.entry.from, end = n.end;
    const indent = parent ? this.childIndent(parent) : this.root(n).entry.indent;
    const moved = retab(content, n.entry.indent, indent);
    if (gap === start || gap === end + 1) return [{ from: start, to: end, insert: moved }];
    if (gap < start) return [{ from: gap, to: end, insert: moved + "\n" + this.text.slice(gap, start - 1) }];
    if (gap > end + 1) return [{ from: start, to: gap - 1, insert: this.text.slice(end + 1, gap - 1) + "\n" + moved }];
    throw Error("不能把节点移入自己的子树。");
  }
  move(n, action) {
    this.writable(n);
    const siblings = this.siblings(n.block, n.parent);
    const i = siblings.indexOf(n);
    let parent = n.parent, position;
    switch (action.type) {
      case "up":
      case "down": {
        const ref = siblings[i + (action.type === "up" ? -1 : 1)];
        if (!ref) return;
        position = { at: action.type === "up" ? "before" : "after", ref: ref.entry.id };
        break;
      }
      case "first":
      case "last":
        position = { at: action.type };
        break;
      case "indent":
        if (!i) return;
        parent = siblings[i - 1];
        position = { at: "last" };
        break;
      case "outdent":
        if (!parent) return;
        position = { at: "after", ref: parent.entry.id };
        parent = parent.parent;
        break;
      default: {
        const target = this.byId.get(action.target || "");
        if (!target || target.block !== n.block) throw Error("只能在同一大纲内移动节点。");
        if (target.index >= n.index && target.index <= n.index + n.count)
          throw Error("不能移到自身或后代节点。");
        parent = action.type === "inside" ? target : target.parent;
        if (!action.cross && parent !== n.parent) throw Error("跨层级拖动时请按住 Shift。");
        position = action.type === "inside" ? { at: "last" } : { at: action.type, ref: target.entry.id };
      }
    }
    const parentId = parent?.entry.id || "";
    const gap = this.gap(n.block, parent, { ...n.entry, parentId, placement: position }, n);
    if (parent === n.parent && (gap === n.entry.from || gap === n.end + 1)) return;
    return { parentId, changes: this.relocate(n, parent, gap, this.text.slice(n.entry.from, n.end)) };
  }
  sortChildren(parent) {
    this.writable(parent);
    const slots = this.siblings(parent.block, parent).filter((n) => this.comparable(parent, n.entry));
    const ordered = [...slots].sort((a, b) => a.entry.ref.start - b.entry.ref.start);
    const changes = [];
    slots.forEach((slot, i) => {
      const src = ordered[i];
      if (src === slot) return;
      this.checkBoundary(slot);
      changes.push({
        from: slot.entry.from,
        to: slot.end,
        insert: retab(this.text.slice(src.entry.from, src.end), src.entry.indent, slot.entry.indent)
      });
    });
    return changes;
  }
  removeRange(n) {
    const last = this.nodes[n.index + n.count + 1]?.block !== n.block;
    const marker = last && n.block === n.entry.id && this.markers.find((m) => m.supported && m.first === n.entry.from);
    const start = marker ? marker.from : n.entry.from, end = n.end;
    if (this.text[end] === "\n") return { from: start, to: end + 1, insert: "" };
    return { from: Math.max(0, start - 1), to: end, insert: "" };
  }
  target(id) {
    if (!id) return void 0;
    const node = this.byId.get(id);
    if (!node) throw Error("找不到选中的父节点，请重新选择。");
    return node;
  }
  renameOutline(n, title) {
    this.writable(n);
    if (n.block !== n.entry.id) throw Error("大纲首项已变化，请重新选择。");
    const marker = this.markers.find((m) => m.first === n.entry.from);
    const line = heading2(title);
    if (marker?.heading) {
      const { from: from2, to } = marker.heading;
      return [{ from: from2, to, insert: line }];
    }
    const from = n.entry.from;
    return [{ from, to: from, insert: (marker ? "" : FORMAT_MARKER + "\n") + line + "\n" }];
  }
  add(value, id, line, anchor, separate = false) {
    if (anchor) this.writable(anchor);
    else if (this.blocked(line.from)) throw Error("当前位置受大纲格式标记保护，请在大纲外添加源码。");
    if (separate) {
      const last = anchor && this.nodes.filter((n) => n.block === anchor.block).at(-1);
      const blank2 = !last && !line.text.trim();
      const from = last?.end ?? (blank2 ? line.from : line.to);
      const to = last?.end ?? line.to;
      const before = this.text.slice(0, from), after = this.text.slice(to);
      const left = !before || before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
      const right = after.startsWith("\n\n") ? "" : after.startsWith("\n") ? "\n" : "\n\n";
      return [{ from, to, insert: left + outlineHeader(value) + nodeText(value, id, "") + right }];
    }
    const parent = this.target(value.parentId);
    if (parent) this.writable(parent);
    const adjacent = this.nodes.find((n) => !line.text.trim() && n.entry.to + 1 === line.from || n.entry.from === line.to + 1);
    const context = anchor || adjacent;
    if (parent && context && parent.block !== context.block) throw Error("请选择同一大纲内的父节点。");
    if (parent || anchor || adjacent && value.placement) {
      const root = parent || this.root(context);
      this.writable(root);
      const linkedSibling = parent && anchor?.parent === parent && !this.manual.has(parent.entry.id) && !this.comparable(parent, value);
      const gap = anchor && !value.placement && (!parent || linkedSibling) ? (linkedSibling ? anchor : root).end + 1 : this.gap(root.block, parent, value);
      this.checkGap(root.block, gap);
      const indent = parent ? this.childIndent(parent) : root.entry.indent;
      return [this.insertAt(gap, nodeText(value, id, indent))];
    }
    const blank = !line.text.trim();
    if (adjacent) this.writable(adjacent);
    const prefix3 = adjacent ? "" : outlineHeader(value);
    return [{ from: blank ? line.from : line.to, to: line.to, insert: (blank ? "" : "\n") + prefix3 + nodeText(value, id, "") }];
  }
  split(n, draft, allocate) {
    this.writable(n);
    this.checkBoundary(n);
    const e = n.entry;
    const parts2 = sections(e.ref, draft.ref).map((ref) => ({
      ref,
      id: ref.url === draft.ref.url ? e.id : allocate(),
      children: []
    }));
    const selected = parts2.find((p) => p.id === e.id);
    const parents = /* @__PURE__ */ new Map();
    for (const part of parts2) parents.set(part.id, n.parent?.entry.id || "");
    for (let i = n.index + 1; i <= n.index + n.count; ) {
      const child = this.nodes[i];
      const { ref, id, title } = child.entry;
      const part = contains(e.ref, ref) ? parts2.find((p) => contains(p.ref, ref)) : selected;
      if (!part) throw Error("切点穿过子节点「" + title + "」" + label(ref) + "，请调整选区。");
      parents.set(id, part.id);
      part.children.push(this.text.slice(child.entry.from, child.end));
      i += child.count + 1;
    }
    const original = this.text.slice(e.from, e.to);
    const texts = parts2.map((part) => {
      const { id, ref } = part;
      const lineNotes = new Map([...e.lineNotes].filter(([line]) => ref.start <= line && line <= ref.end));
      const value = part === selected ? { ...e, ref, title: draft.title, note: draft.note, lineNotes, parentId: parents.get(id) } : { ref, title: label(ref), note: "", detail: "", lineNotes, parentId: parents.get(id) };
      const header = part === selected ? nodeText(value, id, e.indent, original, e) : nodeText(value, id, e.indent);
      return [header, ...part.children].join("\n");
    });
    return { changes: [{ from: e.from, to: n.end, insert: texts.join("\n") }], parents };
  }
  edit(n, value) {
    this.writable(n);
    const parent = this.target(value.parentId), e = n.entry;
    if (parent && parent.block !== n.block) throw Error("请选择同一大纲内的父节点。");
    if (parent && parent.index >= n.index && parent.index <= n.index + n.count)
      throw Error("不能将节点移到自身或其子节点下。");
    const updated = nodeText(value, e.id, e.indent, this.text.slice(e.from, e.to), e);
    if (parent === n.parent && !value.placement) return [{ from: e.from, to: e.to, insert: updated }];
    const gap = !parent && !value.placement ? this.root(n).end + 1 : this.gap(n.block, parent, value, n);
    return this.relocate(n, parent, gap, updated + this.text.slice(e.to, n.end));
  }
  remove(n, subtree) {
    this.writable(n);
    this.checkBoundary(n);
    if (subtree || !n.firstChild) return [this.removeRange(n)];
    const promoted = this.text.slice(n.firstChild.entry.from, n.end);
    return [{ from: n.entry.from, to: n.end, insert: retab(promoted, n.firstChild.entry.indent, n.entry.indent) }];
  }
};

// src/modal.ts
var import_obsidian9 = require("obsidian");
var OutlineModal = class extends import_obsidian9.Modal {
  constructor(app, store, initial, editing, parents, saveValue, remove, newBlock = false, descendants2 = [], defining = false) {
    super(app);
    this.store = store;
    this.initial = initial;
    this.editing = editing;
    this.parents = parents;
    this.saveValue = saveValue;
    this.remove = remove;
    this.newBlock = newBlock;
    this.descendants = descendants2;
    this.defining = defining;
    this.alive = false;
    this.manualTitle = false;
    this.previewUrl = "";
  }
  onOpen() {
    this.alive = true;
    const root = this.contentEl;
    root.empty();
    root.addClass("co-modal");
    root.createEl("h2", { text: this.defining ? "新建并关联函数定义" : this.editing ? "编辑源码注释" : this.newBlock ? "新建源码大纲" : "添加源码" });
    const form = root.createEl("form");
    const field = (label2) => {
      const row = form.createDiv({ cls: "co-form-field" });
      return row.createEl("label", { text: label2 });
    };
    const url = field("GitHub 永久链接 · 从一行开始").createEl("input", { type: "text" });
    url.placeholder = "https://github.com/…/blob/提交 SHA/文件#L1666";
    url.value = this.initial.ref?.url || "";
    const preview = form.createDiv({ cls: "co-form-preview" });
    const title = field(this.newBlock ? "节点标题" : "标题").createEl("input", { type: "text" });
    title.value = this.initial.title || "";
    this.manualTitle = !!title.value;
    title.placeholder = "根据源码自动建议";
    const note = field("简注").createEl("input", { type: "text" });
    note.value = this.initial.note || "";
    note.placeholder = "支持 **重点**、行内代码和 [[双向链接]]";
    const outlineTitle = this.newBlock ? field("大纲标题").createEl("input", { type: "text", cls: "co-outline-input" }) : void 0;
    if (outlineTitle) outlineTitle.placeholder = "留空使用首个节点的标题";
    let kind = this.initial.kind;
    const style = { ...this.initial.style || kindStyle(kind) };
    const typeRow = form.createDiv({ cls: "co-type-row" });
    typeRow.createSpan({ text: "节点类型" });
    const type = kindSelector(typeRow, kind, "co-type");
    type.disabled = this.defining;
    const linked = typeRow.createSpan({ cls: "co-link-status" });
    const updateKind = (next) => {
      const old = kindStyle(kind), fresh = kindStyle(next);
      if (style.color === old.color) style.color = fresh.color;
      if (style.icon === old.icon) style.icon = fresh.icon;
      kind = next;
      type.value = kind || "";
      for (const button2 of controls.querySelectorAll("button[data-choice]"))
        button2.setAttribute("aria-pressed", String(button2.dataset.choice === style[button2.dataset.group]));
      linked.textContent = this.initial.target ? kind === "call" ? "已关联 " + this.initial.target : "保存后将解除关联，定义节点保留" : kind === "call" ? "保存调用点后可关联定义" : "";
    };
    type.onchange = () => updateKind(type.value || void 0);
    const controls = form.createDiv({ cls: "co-style-controls" });
    for (const kind2 of ["color", "icon"]) {
      const group = controls.createDiv({ cls: "co-choice" });
      group.createSpan({ text: kind2 === "color" ? "颜色" : "图标" });
      for (const [key, label2] of Object.entries(kind2 === "color" ? colors : icons)) {
        const option = group.createEl("button", { type: "button", attr: { title: label2, "aria-label": label2 } });
        option.dataset.choice = key;
        option.dataset.group = kind2;
        option.setAttribute("aria-pressed", String(style[kind2] === key));
        if (kind2 === "color") option.createSpan({ cls: "co-swatch" }).dataset.color = key;
        else (0, import_obsidian9.setIcon)(option, key === "none" ? "minus" : key);
        option.onclick = () => {
          Object.assign(style, { [kind2]: key });
          group.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b === option)));
        };
      }
    }
    updateKind(kind);
    let search;
    if (this.parents.length > 12) {
      search = field("搜索父节点").createEl("input", { type: "search" });
      search.placeholder = "按标题或路径搜索";
      search.addEventListener("keydown", (event) => {
        if (event.key === "Enter" && !event.isComposing) event.preventDefault();
      });
    }
    const parentSelect = field("父节点").createEl("select", { cls: "co-parent-select" });
    let selectedId = this.parents.some((p) => p.id === this.initial.parentId) ? this.initial.parentId : "";
    const path = form.createDiv({ cls: "co-parent-path" });
    const updatePath = () => {
      const parent = this.parents.find((p) => p.id === parentSelect.value);
      path.textContent = parent ? parent.path + " · " + parent.ref.path + " · " + parent.id : "顶层（无父节点）";
    };
    const fillParents = () => {
      const query = search?.value.trim().toLowerCase() || "";
      parentSelect.replaceChildren();
      const rootOption = parentSelect.createEl("option", { text: "顶层（无父节点）" });
      rootOption.value = "";
      for (const parent of this.parents) {
        if (query && parent.id !== selectedId && ![parent.title, parent.path, parent.ref.path, parent.id].some((s) => s.toLowerCase().includes(query))) continue;
        const range = parent.ref.start === parent.ref.end ? "L" + parent.ref.start : "L" + parent.ref.start + "–L" + parent.ref.end;
        const indent = "　".repeat(Math.min(Math.max(parent.depth, 0), 20));
        const option = parentSelect.createEl("option", { text: indent + parent.title + " · " + range });
        option.value = parent.id;
      }
      parentSelect.value = selectedId;
      updatePath();
    };
    parentSelect.addEventListener("change", () => {
      selectedId = parentSelect.value;
      updatePath();
    });
    search?.addEventListener("input", fillParents);
    fillParents();
    let placement = () => void 0;
    if (!this.newBlock && this.parents.length) {
      const position = field("插入位置").createEl("select", { cls: "co-insert-at" });
      const reference = field("参考节点").createEl("select", { cls: "co-insert-ref" });
      const choices = [
        ["", this.editing ? "保持位置，换父节点时遵循排序策略" : "遵循父节点的排序策略"],
        ["auto", "按源码行号"],
        ["first", "最前面"],
        ["last", "最后面"],
        ["before", "指定节点之前"],
        ["after", "指定节点之后"]
      ];
      for (const [value, text] of choices) position.createEl("option", { text }).value = value;
      const updatePlacement = () => {
        const siblings = this.parents.filter((n) => n.parentId === parentSelect.value);
        for (const opt of Array.from(position.options)) {
          opt.disabled = opt.value === "auto" ? !parentSelect.value : (opt.value === "before" || opt.value === "after") && !siblings.length;
        }
        if (position.selectedOptions[0]?.disabled) position.value = "";
        const relative = ["before", "after"].includes(position.value);
        reference.closest(".co-form-field").hidden = !relative;
        const old = reference.value;
        reference.replaceChildren();
        if (relative) {
          for (const n of siblings)
            reference.createEl("option", { text: n.title + " · " + n.ref.path + " " + label(n.ref) }).value = n.id;
          if (siblings.some((n) => n.id === old)) reference.value = old;
        }
      };
      position.value = this.initial.placement?.at || "";
      position.onchange = updatePlacement;
      parentSelect.addEventListener("change", updatePlacement);
      updatePlacement();
      placement = () => position.value ? { at: position.value, ref: reference.value } : void 0;
    }
    form.append(typeRow, controls);
    if (this.editing) form.createDiv({ cls: "co-parent-help", text: "更改父节点时，当前节点及其子树会一起移动。" });
    const detail = field("详细注释 · Markdown").createEl("textarea");
    detail.value = this.initial.detail || "";
    detail.rows = 3;
    detail.placeholder = "可使用列表、引用、代码块和 Obsidian 标注";
    const feedback = form.createDiv({ cls: "co-parent-help" });
    const diff = form.createDiv({ cls: "co-parent-help" });
    const confirmRange = form.createEl("label", { cls: "co-range-confirm" });
    const confirmBox = confirmRange.createEl("input", { type: "checkbox" });
    confirmRange.createSpan({ text: "确认调整范围。下列子节点将保留原链接和层级。" });
    const affected = form.createDiv({ cls: "co-parent-help" });
    const review = (next) => {
      const previous = this.initial.ref;
      const excluded = previous && next ? this.descendants.filter((e) => contains(previous, e.ref) && !contains(next, e.ref)) : [];
      diff.textContent = previous && next && previous.url !== next.url ? "范围变化  " + label(previous) + " → " + label(next) : "";
      if (confirmRange.dataset.url !== next?.url) confirmBox.checked = false;
      confirmRange.dataset.url = next?.url || "";
      confirmRange.hidden = !excluded.length;
      affected.textContent = excluded.map((e) => e.title + " " + label(e.ref)).join("、");
    };
    review(this.initial.ref || null);
    const notes = new Map(this.initial.lineNotes);
    let noteSource = this.initial.ref?.url || "";
    const compatible = (ref) => [...notes.keys()].every((line) => canAttach(ref, line, noteSource));
    const updatePreview = () => {
      if (!this.alive) return;
      const ref = parseRef(url.value.trim());
      review(ref);
      if ((ref?.url || "") === this.previewUrl) return;
      this.disposePreview?.();
      this.disposePreview = void 0;
      this.previewUrl = ref?.url || "";
      preview.empty();
      if (!this.manualTitle) title.value = "";
      if (!ref) return;
      if (!compatible(ref)) {
        preview.createDiv({ cls: "co-parent-help", text: "已有行批注绑定到原文件和行号。请恢复原链接，或先删除超出新区间的批注。" });
        return;
      }
      let current = ref.url;
      this.disposePreview = renderPreview(preview, ref, this.store, (suggestion) => {
        if (this.alive && this.previewUrl === current && parseRef(url.value.trim())?.url === current && !this.manualTitle) title.value = suggestion;
      }, void 0, {
        notes,
        selectRange: (next, whole) => {
          if (parseRef(url.value.trim())?.url !== current) return false;
          if (!compatible(next)) {
            new import_obsidian9.Notice("选区将排除行批注 " + [...notes.keys()].filter((n) => !canAttach(next, n, noteSource)).map((n) => "L" + n).join("、") + "，未更改范围。");
            return false;
          }
          if (whole && !kind) updateKind("function");
          review(next);
          current = this.previewUrl = url.value = next.url;
          return true;
        },
        save: (line, text) => {
          if (parseRef(url.value.trim())?.url !== current) return false;
          if (text) {
            try {
              encodeAnnotation(parseRef(current), line, text);
            } catch (e) {
              new import_obsidian9.Notice(String(e));
              return false;
            }
            noteSource = current;
            notes.set(line, text);
          } else notes.delete(line);
          feedback.textContent = "批注已暂存。点击下方“保存”后写入笔记。";
          return true;
        }
      });
    };
    url.addEventListener("input", () => {
      if (!this.manualTitle) title.value = "";
      if (this.timer) clearTimeout(this.timer);
      this.timer = setTimeout(updatePreview, 300);
    });
    url.addEventListener("paste", () => setTimeout(() => {
      if (this.alive && parseRef(url.value.trim())) note.focus();
    }, 0));
    title.addEventListener("input", () => {
      this.manualTitle = true;
    });
    const actions = form.createDiv({ cls: "co-form-actions" });
    if (this.remove) {
      const remove = actions.createEl("button", { text: "删除节点…", type: "button", cls: "co-danger-link" });
      remove.onclick = () => {
        this.close();
        this.remove?.();
      };
    }
    const cancel = actions.createEl("button", { text: "取消", type: "button" });
    cancel.onclick = () => this.close();
    if (!this.editing && !this.defining) {
      const next = actions.createEl("button", { text: "保存并继续", type: "button" });
      next.onclick = () => submit(true);
    }
    actions.createEl("button", { text: "保存", type: "submit", cls: "mod-cta" });
    const submit = (again) => {
      const ref = parseRef(url.value.trim());
      if (!ref) {
        new import_obsidian9.Notice("请输入包含完整提交 SHA 和行号的 GitHub 链接");
        url.focus();
        return;
      }
      const draft = preview.querySelector(".co-line-input");
      if (draft?.value.trim()) {
        new import_obsidian9.Notice("请先保存或取消行批注，再保存节点。");
        draft.focus();
        return;
      }
      if (!compatible(ref)) {
        new import_obsidian9.Notice("新链接不包含原行批注，未保存修改。");
        return;
      }
      if (this.previewUrl !== ref.url) updatePreview();
      review(ref);
      if (!confirmRange.hidden && !confirmBox.checked) {
        new import_obsidian9.Notice("请确认范围外的子节点。");
        return;
      }
      if (!title.value.trim()) {
        new import_obsidian9.Notice("请填写标题");
        title.focus();
        return;
      }
      if (/<!-- co-(?:style|type) /.test(note.value) || /^\s*<!-- \/?co-detail -->\s*$/m.test(detail.value)) {
        new import_obsidian9.Notice("注释中包含插件保留的格式标记。");
        return;
      }
      const value = {
        ref,
        style,
        kind,
        placement: placement(),
        outlineTitle: outlineTitle?.value.trim(),
        target: kind === "call" ? this.initial.target : void 0,
        title: title.value.trim(),
        note: note.value.trim(),
        detail: detail.value.replace(/\r\n?/g, "\n"),
        lineNotes: notes,
        parentId: parentSelect.value
      };
      if (this.saveValue(value, again)) this.close();
    };
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      submit(false);
    });
    updatePreview();
    if (url.value) note.focus();
    else url.focus();
  }
  onClose() {
    this.alive = false;
    if (this.timer) clearTimeout(this.timer);
    this.disposePreview?.();
    this.contentEl.empty();
  }
};
var DeleteModal = class extends import_obsidian9.Modal {
  constructor(app, title, descendants2, confirmed, ownNotes = 0, totalNotes = 0) {
    super(app);
    this.title = title;
    this.descendants = descendants2;
    this.confirmed = confirmed;
    this.ownNotes = ownNotes;
    this.totalNotes = totalNotes;
  }
  onOpen() {
    const root = this.contentEl;
    root.addClass("co-modal");
    root.addClass("co-delete-modal");
    root.createEl("h2", { text: "删除节点" });
    root.createEl("p", { text: "将删除「" + this.title + "」及其注释。" });
    const warning = root.createDiv({ cls: "co-delete-notes" });
    const impact = (n) => {
      warning.textContent = n ? "将一并删除 " + n + " 条行批注，其他预览中也将不再显示。" : "";
    };
    impact(this.ownNotes);
    const hint = root.createEl("p", { cls: "co-parent-help" });
    let subtree = false;
    const actions = root.createDiv({ cls: "co-form-actions" });
    const cancel = actions.createEl("button", { type: "button", text: "取消" });
    cancel.onclick = () => this.close();
    const confirm = actions.createEl("button", { type: "button", cls: "mod-warning co-confirm-delete", text: "删除节点" });
    if (this.descendants) {
      hint.textContent = "保留全部 " + this.descendants + " 个后代节点，直接子节点提升一级。";
      const choice = document.createElement("label");
      choice.className = "co-delete-choice";
      const box = choice.createEl("input", { type: "checkbox" });
      choice.createSpan({ text: "同时删除全部 " + this.descendants + " 个后代节点" });
      root.insertBefore(choice, actions);
      box.onchange = () => {
        subtree = box.checked;
        impact(subtree ? this.totalNotes : this.ownNotes);
        confirm.textContent = subtree ? "删除 " + (this.descendants + 1) + " 个节点" : "删除节点";
        hint.textContent = subtree ? "整棵子树及其注释将被删除。" : "保留全部 " + this.descendants + " 个后代节点，直接子节点提升一级。";
      };
    } else hint.textContent = "这个节点没有子节点。";
    confirm.onclick = () => {
      if (this.confirmed(subtree)) this.close();
    };
    cancel.focus();
  }
  onClose() {
    this.contentEl.empty();
  }
};
var OutlineTitleModal = class extends import_obsidian9.Modal {
  constructor(app, initialTitle, saveTitle) {
    super(app);
    this.initialTitle = initialTitle;
    this.saveTitle = saveTitle;
  }
  onOpen() {
    const root = this.contentEl;
    root.addClass("co-modal", "co-title-modal");
    root.createEl("h2", { text: "重命名大纲" });
    const form = root.createEl("form");
    const input = form.createEl("input", { type: "text", cls: "co-outline-input", attr: { "aria-label": "大纲标题" } });
    input.value = this.initialTitle;
    const actions = form.createDiv({ cls: "co-form-actions" });
    actions.createEl("button", { type: "button", text: "取消" }).onclick = () => this.close();
    actions.createEl("button", { type: "submit", text: "保存", cls: "mod-cta" });
    form.onsubmit = (event) => {
      event.preventDefault();
      if (this.saveTitle(input.value.trim())) this.close();
    };
    input.focus();
    input.select();
  }
  onClose() {
    this.contentEl.empty();
  }
};

// src/main.ts
function freshId(used) {
  let id;
  do {
    const bytes = new Uint8Array(6);
    if (typeof crypto !== "undefined" && crypto.getRandomValues) crypto.getRandomValues(bytes);
    else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    id = "co-" + Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  } while (used.has(id));
  return id;
}
var CodeOutlinePlugin = class extends import_obsidian10.Plugin {
  constructor() {
    super(...arguments);
    this.store = new SourceStore();
  }
  onload() {
    this.orders = new OrderControls(this.app, (view, entry, request, root) => this.order(view, entry, request, root));
    this.registerEditorExtension([
      outlineExtension(
        this.store,
        (entry, view) => this.edit(view, entry),
        (view, after, top, separate) => this.add(view, after, void 0, top ? "" : void 0, separate),
        (entry, view) => this.remove(view, entry),
        (entry, view, line, text) => this.annotate(view, entry, line, text),
        this.app,
        (entry, view, draft, more, preserve) => this.fromSelection(view, entry, draft, more, preserve),
        (entry, view) => this.read(view, entry),
        (owner, view, entry, link) => {
          if (link || !entry.target) this.linkDefinition(view, entry);
          else void this.read(view, owner).follow(entry);
        },
        (entry, view, title) => this.renameOutline(entry, view, title),
        this.orders
      ),
      import_view2.EditorView.updateListener.of((update) => {
        if (update.docChanged && this.reader?.view === update.view) this.reader.changed();
      }),
      import_view2.EditorView.domEventHandlers({
        paste: (event, view) => {
          if (!view.state.field(import_obsidian10.editorLivePreviewField, false)) return false;
          const selection = view.state.selection;
          if (selection.ranges.length !== 1 || !selection.main.empty) return false;
          const line = view.state.doc.lineAt(selection.main.head);
          if (line.text.trim() || view.state.readOnly) return false;
          const raw = event.clipboardData?.getData("text/plain") || "";
          const ref = parseRef(raw.trim());
          if (!ref || literalLines(view.state.doc.toString()).has(line.number - 1)) return false;
          event.preventDefault();
          this.add(view, void 0, ref.url);
          return true;
        }
      })
    ]);
    const active = () => {
      const md = this.app.workspace.getActiveViewOfType(import_obsidian10.MarkdownView);
      const view = md && md.editor.cm;
      if (!view) {
        new import_obsidian10.Notice("请先打开 Markdown 笔记");
        return;
      }
      if (md?.getMode() !== "source" || view.state.readOnly) {
        new import_obsidian10.Notice("请先切换到编辑视图");
        return;
      }
      return view;
    };
    const open = () => {
      const view = active();
      if (view) this.add(view);
    };
    for (const [id, name, action] of [
      ["collapse-source", "收起全部源码", "hideSource"],
      ["collapse-tree", "折叠到顶层", "fold"],
      ["expand-tree", "展开全部层级", "expand"],
      ["show-details", "显示全部详细注释", "details"],
      ["hide-details", "收起全部详细注释", "hideDetails"]
    ]) {
      this.addCommand({ id, name, callback: () => active()?.dispatch({ effects: allRows.of(action) }) });
    }
    this.addCommand({ id: "new-outline", name: "新建独立大纲", callback: () => {
      const view = active();
      if (view) this.add(view, void 0, void 0, "", true);
    } });
    this.addCommand({ id: "check-format", name: "检查笔记格式版本", callback: () => {
      const view = active();
      if (view) new import_obsidian10.Notice(this.tree(view).formatReport(), 1e4);
    } });
    const openReader = (resume) => {
      const view = active();
      if (!view) return;
      const tree = this.tree(view);
      const pos = view.state.selection.main.head;
      const last = resume && readingState(this.app, view).last();
      const previous = last && tree.byId.get(last);
      if (last && !previous) new import_obsidian10.Notice("上次阅读的节点已移除，回到光标附近。");
      const node = previous || tree.nodes.find((n) => n.entry.from <= pos && n.entry.to >= pos) || tree.nodes.find((n) => n.entry.from >= pos) || tree.nodes.at(-1);
      if (node) this.read(view, node.entry);
      else new import_obsidian10.Notice("请先添加源码节点。");
    };
    this.addCommand({ id: "function-reader", name: "进入函数阅读", callback: () => openReader(false) });
    this.addCommand({ id: "resume-reader", name: "继续上次函数阅读", callback: () => openReader(true) });
    this.addRibbonIcon("list-tree", "添加源码", open);
    this.addCommand({ id: "add-source", name: "添加源码", callback: open });
    this.addCommand({ id: "clear-source-cache", name: "清除源码缓存", callback: () => {
      void this.store.clear().then(() => new import_obsidian10.Notice("源码缓存已清除"), () => new import_obsidian10.Notice("本地缓存清除失败，请重试"));
    } });
  }
  linkDefinition(view, entry) {
    const tree = this.tree(view);
    const n = tree.byId.get(entry.id);
    if (!n || n.entry.kind !== "call" || n.entry.ref.url !== entry.ref.url || n.entry.target !== entry.target) {
      new import_obsidian10.Notice("调用点已变化，请重新选择。");
      return;
    }
    const call = n.entry, parentId = n.parent?.entry.id || "";
    const link = (target) => tree.edit(n, { ...call, target, parentId });
    new DefinitionModal(this.app, this.store, call, tree.nodes.map((n2) => n2.entry), (action) => {
      if (!this.unchanged(view, tree.text)) return false;
      if (action.type !== "new") {
        return this.commit(view, tree, () => link(action.type === "existing" ? action.target : void 0), call.id, parentId, void 0, true);
      }
      const line = view.state.doc.lineAt(call.from);
      const initial = { ref: action.ref, parentId: call.id, title: call.title, kind: "function", note: "", detail: "", lineNotes: /* @__PURE__ */ new Map() };
      new OutlineModal(this.app, this.store, initial, false, tree.parents(void 0, n.block), (value) => {
        if (value.kind !== "function") {
          new import_obsidian10.Notice("请保持节点类型为函数定义。");
          return false;
        }
        const id = freshId(tree.byId);
        return this.placed(view, value, this.commit(view, tree, () => [...link("#^" + id), ...tree.add(value, id, line, n)], id, value.parentId, void 0, true));
      }, void 0, false, [], true).open();
      return true;
    }).open();
  }
  read(view, entry) {
    this.reader?.close();
    const reader = new FunctionReader(this.app, view, this.store, entry, {
      orders: this.orders,
      link: (target) => this.linkDefinition(reader.view, target),
      edit: (target) => this.edit(reader.view, target),
      remove: (target) => this.remove(reader.view, target),
      annotate: (owner, line, text) => this.annotate(reader.view, owner, line, text),
      apply: (owner, draft, more) => this.fromSelection(reader.view, owner, draft, more, (commit) => commit()),
      closed: () => {
        if (this.reader === reader) this.reader = void 0;
      }
    });
    this.reader = reader;
    reader.open();
    return reader;
  }
  onunload() {
    this.reader?.close();
    this.store.close();
  }
  unchanged(view, snapshot) {
    if (view.dom.isConnected && !view.state.readOnly && view.state.doc.toString() === snapshot) return true;
    new import_obsidian10.Notice("笔记已变化，请重新打开后再保存");
    return false;
  }
  commit(view, tree, build, id, parentId, deleting, keepPosition = false, reassigned) {
    if (!this.unchanged(view, tree.text)) return false;
    try {
      const edits = view.state.changes(build());
      const next = new OutlineTree(edits.apply(view.state.doc).toString());
      tree.verifyProtected(next);
      const current = tree.byId.get(id);
      const expected = /* @__PURE__ */ new Map();
      for (const node of tree.nodes) {
        if (deleting && current && (node === current || deleting === "subtree" && node.index > current.index && node.index <= current.index + current.count)) continue;
        const retained = next.byId.get(node.entry.id)?.entry;
        if (retained && (retained.unknownMetadata.length !== node.entry.unknownMetadata.length || retained.unknownMetadata.some((raw, i) => raw !== node.entry.unknownMetadata[i]))) {
          throw Error("操作会改变未知元数据，已取消。");
        }
        const parent = deleting === "only" && node.parent === current ? current?.parent : node.parent;
        expected.set(node.entry.id, parent?.entry.id || "");
      }
      if (!deleting) expected.set(id, parentId);
      reassigned?.forEach((parent, child) => expected.set(child, parent));
      if (expected.size !== next.nodes.length || next.nodes.some((n) => expected.get(n.entry.id) !== (n.parent?.entry.id || "")))
        throw Error("操作会改变其他节点的归属，请检查列表缩进或重复的块 ID。");
      const focus = next.byId.get(id);
      const ancestors = [];
      for (let parent = focus?.parent; parent; parent = parent.parent) ancestors.push(parent.entry.id);
      view.dispatch({
        changes: edits,
        effects: focus && !keepPosition && this.reader?.view !== view ? [revealParents.of([id, ...ancestors]), import_view2.EditorView.scrollIntoView(focus.entry.from, { y: "nearest" })] : [],
        annotations: [import_state3.Transaction.userEvent.of(deleting ? "delete.outline" : "input.outline"), import_commands2.isolateHistory.of("full")]
      });
      return true;
    } catch (err) {
      new import_obsidian10.Notice(err instanceof Error ? err.message : "未能更新大纲");
      return false;
    }
  }
  fromSelection(view, entry, draft, more, preserve) {
    const tree = this.tree(view);
    const n = tree.byId.get(entry.id);
    if (!n || n.entry.from !== entry.from || n.entry.ref.url !== entry.ref.url || !sameFile(n.entry.ref, draft.ref) || !this.unchanged(view, tree.text)) {
      new import_obsidian10.Notice("源码节点已变化，请重新选择。");
      return false;
    }
    if (!draft.title.trim() || /[\r\n]/.test(draft.title + draft.note) || /<!-- co-(?:style|type) /.test(draft.note)) {
      new import_obsidian10.Notice("请填写单行标题和简注，避免使用保留的样式标记。");
      return false;
    }
    const used = new Map(tree.byId);
    const allocate = () => {
      const id = freshId(used);
      used.set(id, true);
      return id;
    };
    const sibling = n.parent?.entry.id || "";
    if (draft.mode === "split") {
      try {
        const plan = tree.split(n, draft, allocate);
        return this.commit(view, tree, () => plan.changes, entry.id, sibling, void 0, false, plan.parents);
      } catch (e) {
        new import_obsidian10.Notice(e instanceof Error ? e.message : "拆分失败");
        return false;
      }
    }
    const expand = draft.mode === "expand";
    if (expand && more || draft.mode === "choose" && !more) return false;
    const parentId = draft.mode === "sibling" ? sibling : draft.mode === "child" && draft.parentId || entry.id;
    if (draft.mode === "child") {
      const parent = tree.byId.get(parentId);
      if (!parent || parent.index < n.index || parent.index > n.index + n.count || !contains(parent.entry.ref, draft.ref)) {
        new import_obsidian10.Notice("父节点范围已改变，请重新选择。");
        return false;
      }
    }
    const initial = { kind: draft.kind, parentId, ref: draft.ref, title: draft.title, note: draft.note, detail: "", lineNotes: /* @__PURE__ */ new Map() };
    const save = (value, again) => {
      if (!this.unchanged(view, tree.text)) return false;
      const id = allocate();
      const line = view.state.doc.lineAt(entry.from);
      const saved = preserve(() => this.commit(view, tree, () => {
        const add = tree.add(value, id, line, n);
        if (!expand) return add;
        const ref = expanded(n.entry.ref, value.ref);
        const change = tree.edit(n, { ...n.entry, ref, parentId: sibling });
        return [...change, ...add];
      }, id, value.parentId, void 0, true));
      this.placed(view, value, saved);
      if (saved && this.reader?.view === view && !this.reader.includesNode(value.parentId))
        new import_obsidian10.Notice("节点已保存到当前阅读子树之外，退出阅读可在大纲中查看。");
      if (saved && again) {
        const next = this.tree(view).byId.get(id);
        setTimeout(() => {
          if (next && view.dom.isConnected) this.add(view, next.entry, void 0, value.parentId);
        }, 0);
      }
      return saved;
    };
    if (!more) return save(initial, false);
    new OutlineModal(this.app, this.store, initial, false, tree.parents(void 0, n.block), save).open();
    return true;
  }
  annotate(view, entry, line, text) {
    const tree = this.tree(view);
    const n = tree.byId.get(entry.id);
    if (!n || n.entry.ref.url !== entry.ref.url || n.entry.lineNotes.get(line) !== entry.lineNotes.get(line)) {
      new import_obsidian10.Notice("批注已变化，请重新展开源码。");
      return false;
    }
    const lineNotes = new Map(n.entry.lineNotes);
    if (text) lineNotes.set(line, text);
    else lineNotes.delete(line);
    const parentId = n.parent?.entry.id || "";
    const value = { ...n.entry, parentId, lineNotes };
    return this.commit(view, tree, () => tree.edit(n, value), entry.id, parentId, void 0, true);
  }
  tree(view) {
    return new OutlineTree(view.state.doc.toString(), this.orders.settings(this.orders.scope(view)).manual);
  }
  placed(view, value, saved) {
    if (saved && value.placement) this.orders.manual(view, value.parentId, value.placement.at !== "auto");
    return saved;
  }
  order(view, entry, request, root) {
    const tree = this.tree(view), n = tree.byId.get(entry.id);
    if (!n || n.entry.from !== entry.from || n.entry.ref.url !== entry.ref.url) {
      new import_obsidian10.Notice("节点已变化，请重新选择。");
      return;
    }
    try {
      switch (request.type) {
        case "edit":
          return this.edit(view, entry);
        case "chooseBefore":
          return this.edit(view, entry, { at: "before" });
        case "chooseAfter":
          return this.edit(view, entry, { at: "after" });
        case "sort": {
          const changes = tree.sortChildren(n);
          if (!changes.length || this.commit(view, tree, () => changes, entry.id, n.parent?.entry.id || "", void 0, true)) {
            this.orders.manual(view, entry.id, false);
            new import_obsidian10.Notice("子节点已按源码行号整理，后续按行号插入。");
          }
          return;
        }
      }
      const plan = tree.move(n, request);
      if (!plan) return;
      const reader = root ? this.reader : void 0;
      if (root) {
        const base = tree.byId.get(root), parent = tree.byId.get(plan.parentId);
        if (!base || !parent || parent.index < base.index || parent.index > base.index + base.count || !reader || reader.view !== view) return;
      }
      if (!this.commit(view, tree, () => plan.changes, entry.id, plan.parentId)) return;
      this.orders.manual(view, plan.parentId);
      reader?.revealOrder(entry.id, plan.parentId);
      const host = reader?.contentEl || view.dom;
      setTimeout(() => host.querySelector('.co-grip[data-order-id="' + entry.id + '"]')?.focus({ preventScroll: true }), 0);
    } catch (err) {
      new import_obsidian10.Notice(err instanceof Error ? err.message : "调整顺序失败");
    }
  }
  edit(view, entry, placement) {
    const tree = this.tree(view);
    const n = tree.byId.get(entry.id);
    if (!n || n.entry.from !== entry.from) {
      new import_obsidian10.Notice("节点已变化，请重新打开");
      return;
    }
    const { ref, title, note, detail, id, lineNotes, style, kind, target } = n.entry;
    new OutlineModal(
      this.app,
      this.store,
      { ref, title, note, detail, lineNotes, style, kind, target, placement, parentId: n.parent?.entry.id || "" },
      true,
      tree.parents(n),
      (value) => this.placed(view, value, this.commit(view, tree, () => tree.edit(n, value), id, value.parentId)),
      () => {
        if (this.unchanged(view, tree.text)) this.remove(view, entry);
      },
      false,
      tree.nodes.slice(n.index + 1, n.index + n.count + 1).map((child) => child.entry)
    ).open();
  }
  remove(view, entry) {
    const tree = this.tree(view);
    const n = tree.byId.get(entry.id);
    if (!n || n.entry.from !== entry.from) {
      new import_obsidian10.Notice("节点已变化，请重新打开");
      return;
    }
    new DeleteModal(
      this.app,
      n.entry.title,
      n.count,
      (subtree) => this.commit(view, tree, () => tree.remove(n, subtree), entry.id, "", subtree ? "subtree" : "only"),
      n.entry.lineNotes.size,
      tree.nodes.slice(n.index, n.index + n.count + 1).reduce((sum, node) => sum + node.entry.lineNotes.size, 0)
    ).open();
  }
  renameOutline(entry, view, title) {
    const tree = this.tree(view);
    const n = tree.byId.get(entry.id);
    if (!n || n.entry.from !== entry.from || n.block !== entry.id) {
      new import_obsidian10.Notice("大纲已变化，请重新选择。");
      return;
    }
    new OutlineTitleModal(
      this.app,
      title,
      (next) => this.commit(view, tree, () => tree.renameOutline(n, next), entry.id, "", void 0, true)
    ).open();
  }
  add(view, after, pastedUrl, preferredParent, separate = false) {
    const tree = this.tree(view);
    const line = view.state.doc.lineAt(view.state.selection.main.head);
    if (!after && literalLines(tree.text).has(line.number - 1)) {
      new import_obsidian10.Notice("请在代码块或属性之外插入源码");
      return;
    }
    if (!after && tree.blocked(line.from)) {
      new import_obsidian10.Notice("此处是格式标记或不支持的格式，已禁止插件写入。请在大纲外添加源码。");
      return;
    }
    const target = after ? tree.byId.get(after.id) : !pastedUrl ? tree.nodes.find((n) => n.entry.from <= line.from && n.entry.to >= line.from) : void 0;
    if (after && target?.entry.from !== after.from) {
      new import_obsidian10.Notice("节点已变化，请重新添加");
      return;
    }
    const ref = pastedUrl ? parseRef(pastedUrl) : null;
    const parentId = preferredParent ?? target?.entry.id ?? "";
    const previous = !line.text.trim() ? tree.nodes.find((n) => n.end + 1 === line.from) : void 0;
    const nextBlock = tree.nodes.find((n) => n.entry.from === line.to + 1);
    if (!target && previous && nextBlock && previous.block !== nextBlock.block) separate = true;
    const block = target?.block ?? previous?.block ?? nextBlock?.block;
    new OutlineModal(this.app, this.store, { ref: ref || void 0, parentId }, false, separate || !block ? [] : tree.parents(void 0, block), (value, again) => {
      const id = freshId(tree.byId);
      if (!this.placed(view, value, this.commit(view, tree, () => tree.add(value, id, line, target, separate), id, value.parentId))) return false;
      if (again) {
        const next = this.tree(view).byId.get(id);
        setTimeout(() => {
          if (next && view.dom.isConnected) this.add(view, next.entry, void 0, value.parentId);
        }, 0);
      }
      return true;
    }, void 0, separate || !block).open();
  }
};
