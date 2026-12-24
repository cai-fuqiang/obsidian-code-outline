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
var import_obsidian4 = require("obsidian");
var import_view2 = require("@codemirror/view");
var import_state2 = require("@codemirror/state");
var import_commands = require("@codemirror/commands");

// src/outline.ts
var import_state = require("@codemirror/state");
var import_view = require("@codemirror/view");
var import_obsidian2 = require("obsidian");

// src/source.ts
var import_obsidian = require("obsidian");
function parseRef(url) {
  const match = /^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/blob\/([a-fA-F0-9]{40})\/([^?#]+)#L([1-9]\d*)(?:-L([1-9]\d*))?$/.exec(url);
  if (!match) return null;
  const [, owner, name, hash, encoded, first, last] = match;
  if ([owner, name].some((s) => s === "." || s === "..")) return null;
  let parts;
  try {
    parts = encoded.split("/").map((s) => decodeURIComponent(s));
  } catch {
    return null;
  }
  if (parts.some((s) => !s || s === "." || s === ".." || /[\/\\\x00-\x1f\x7f]/.test(s))) return null;
  const start = Number(first), end = Number(last || first);
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || end < start) return null;
  const repo = owner + "/" + name, sha = hash.toLowerCase(), path = parts.join("/");
  if (parts.some((s) => /[\ud800-\udfff]/u.test(s))) return null;
  const canonical = "https://github.com/" + repo + "/blob/" + sha + "/" + parts.map((s) => encodeURIComponent(s).replaceAll("(", "%28").replaceAll(")", "%29")).join("/") + "#L" + start + (end === start ? "" : "-L" + end);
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
var SourceStore = class {
  constructor(loader = async (url) => {
    const response = await (0, import_obsidian.requestUrl)({ url, throw: false });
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
        const req = indexedDB.open("code-outline-sources", 1);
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
function renderPreview(host, ref, store, onTitle, onEdit) {
  const root = document.createElement("div");
  root.className = "co-preview";
  host.appendChild(root);
  let alive = true;
  let lines = [];
  let before = 0, after = 0;
  let prism = null;
  let revision = 0;
  let contextOpen = false;
  const button = (parent, label, action) => {
    const el = document.createElement("button");
    el.type = "button";
    el.className = "co-preview-button";
    el.textContent = label;
    el.addEventListener("click", action);
    parent.appendChild(el);
    return el;
  };
  function render() {
    if (!alive) return;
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
    const iconButton = (icon, label, action) => {
      const el = button(actions, label, action);
      el.className = "co-preview-icon";
      el.textContent = "";
      el.title = label;
      el.setAttribute("aria-label", label);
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
    button(context, "上方 +", () => {
      before = Math.min(ref.start - 1, before + 10);
      render();
    }).disabled = before >= ref.start - 1;
    button(context, "上方 −", () => {
      before = Math.max(0, before - 10);
      render();
    }).disabled = before === 0;
    button(context, "下方 +", () => {
      after = Math.min(lines.length - ref.end, after + 10);
      render();
    }).disabled = after >= lines.length - ref.end;
    button(context, "下方 −", () => {
      after = Math.max(0, after - 10);
      render();
    }).disabled = after === 0;
    button(context, "跳转行", () => {
      root.querySelector(".co-preview-selected")?.scrollIntoView({ block: "nearest" });
    });
    root.appendChild(status);
    const code = document.createElement("div");
    code.className = "co-preview-code language-" + language(ref.path).replace(/[^a-z0-9-]/g, "");
    root.appendChild(code);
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
    for (let n = first; n <= last; n++) {
      const row = document.createElement("div");
      row.className = "co-preview-row" + (n >= ref.start && n <= ref.end ? " co-preview-selected" : "");
      const number = document.createElement("a");
      number.className = "co-preview-number";
      number.textContent = String(n);
      number.href = ref.url.split("#")[0] + "#L" + n;
      number.target = "_blank";
      number.rel = "noopener noreferrer";
      const text = fragments[n - first] || document.createElement("code");
      text.className = "co-preview-text";
      if (text.textContent !== lines[n - 1]) text.textContent = lines[n - 1];
      row.append(number, text);
      code.appendChild(row);
    }
  }
  async function load() {
    const current = ++revision;
    root.replaceChildren();
    const message = document.createElement("div");
    message.className = "co-preview-message";
    message.textContent = "正在加载源码…";
    root.appendChild(message);
    try {
      const result = await store.get(ref);
      if (!alive || revision !== current) return;
      if (!snippet(result, ref).length) throw new Error("链接行号超出文件范围");
      lines = result;
      onTitle?.(suggestTitle(lines, ref));
      render();
      const loadPrism2 = obsidian.loadPrism;
      if (loadPrism2) {
        try {
          prism = await loadPrism2();
          if (alive && revision === current) render();
        } catch {
        }
      }
    } catch (error) {
      if (!alive || revision !== current) return;
      root.replaceChildren();
      message.textContent = error instanceof Error ? error.message : "源码加载失败";
      root.appendChild(message);
      button(root, "重试", () => {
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
    alive = false;
    revision++;
    root.remove();
  };
}

// src/outline.ts
var width = (s) => {
  let n = 0;
  for (const ch of s) n += ch === "	" ? 4 - n % 4 : 1;
  return n;
};
function literalLines(text) {
  const skip = /* @__PURE__ */ new Set();
  let fence;
  let yaml = false;
  for (const [i, line] of text.split("\n").entries()) {
    if (i === 0 && line.trim() === "---") yaml = true;
    if (yaml) {
      skip.add(i);
      if (i > 0 && /^(---|\.\.\.)\s*$/.test(line)) yaml = false;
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
function parseEntries(text) {
  const lines = [];
  let pos = 0;
  for (const raw of text.split("\n")) {
    const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
    lines.push({ text: line, from: pos, to: pos + line.length });
    pos += raw.length + 1;
  }
  const entries = [];
  const ids = /* @__PURE__ */ new Set();
  const skip = literalLines(text);
  for (let i = 0; i < lines.length; i++) {
    if (skip.has(i)) continue;
    const line = lines[i];
    const m = /^(\s*)[-*+]\s+\[((?:\\.|[^\]\\\n])+)\]\((https:\/\/[^\s)]+)\)(?:\s+(.*?))?\s+\^(co-[A-Za-z0-9-]+)\s*$/.exec(line.text);
    if (!m || ids.has(m[5])) continue;
    const ref = parseRef(m[3]);
    if (!ref) continue;
    ids.add(m[5]);
    const entry = {
      id: m[5],
      title: m[2].replace(/\\([\[\]\\])/g, "$1"),
      note: (m[4] || "").trim(),
      detail: "",
      ref,
      indent: m[1],
      from: line.from,
      to: line.to
    };
    const details = [];
    let detailIndent;
    let j = i + 1;
    for (; j < lines.length; j++) {
      const child = /^(\s*)[-*+]\s+(.+?)\s*$/.exec(lines[j].text);
      if (!child || skip.has(j) || width(child[1]) <= width(entry.indent) || detailIndent !== void 0 && detailIndent !== child[1] || /^\[[ xX-]\]\s/.test(child[2]) || /\^[\w-]+\s*$/.test(child[2])) break;
      detailIndent = child[1];
      details.push(child[2]);
      entry.to = lines[j].to;
    }
    entry.detail = details.join("\n");
    entries.push(entry);
    i = j - 1;
  }
  return entries;
}
var toggle = import_state.StateEffect.define();
var allRows = import_state.StateEffect.define();
function rowsFor(entries, folded) {
  const rows = [];
  const stack = [];
  for (const entry of entries) {
    const prev = rows[rows.length - 1];
    if (prev && entry.from > prev.entry.to + 1) stack.length = 0;
    while (stack.length && width(stack[stack.length - 1].entry.indent) >= width(entry.indent)) stack.pop();
    const parent = stack[stack.length - 1];
    if (parent) parent.hasChildren = true;
    const row = {
      first: rows.length === 0,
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
function outlineExtension(store, edit, add) {
  const cleanup = /* @__PURE__ */ new WeakMap();
  class OutlineWidget extends import_view.WidgetType {
    constructor(row, sourceOpen, treeClosed, detailOpen, markdown, toolbarState) {
      super();
      this.row = row;
      this.sourceOpen = sourceOpen;
      this.treeClosed = treeClosed;
      this.detailOpen = detailOpen;
      this.markdown = markdown;
      this.toolbarState = toolbarState;
    }
    eq(other) {
      return this.markdown === other.markdown && this.toolbarState === other.toolbarState && this.row.first === other.row.first && this.row.entry.id === other.row.entry.id && this.row.entry.from === other.row.entry.from && this.row.entry.to === other.row.entry.to && this.row.entry.title === other.row.entry.title && this.row.entry.note === other.row.entry.note && this.row.entry.detail === other.row.entry.detail && this.row.entry.ref.url === other.row.entry.ref.url && this.row.depth === other.row.depth && this.row.hasChildren === other.row.hasChildren && this.sourceOpen === other.sourceOpen && this.treeClosed === other.treeClosed && this.detailOpen === other.detailOpen;
    }
    toDOM(view) {
      const { entry, depth, hasChildren } = this.row;
      const host = document.createElement("div");
      host.className = "co-entry";
      host.style.setProperty("--co-depth", String(depth));
      host.dataset.coId = entry.id;
      const body = host.createDiv({ cls: "co-body" });
      const row = body.createDiv({ cls: this.sourceOpen ? "co-row co-open" : "co-row" });
      const left = row.createDiv({ cls: "co-left" });
      const button = (parent, cls, text, title2, action) => {
        const b = parent.createEl("button", { cls, text, attr: { type: "button", title: title2, "aria-label": title2 } });
        b.addEventListener("mousedown", (e) => e.preventDefault());
        b.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          action();
        });
        return b;
      };
      if (this.row.first) {
        const toolbar = host.createDiv({ cls: "co-toolbar" });
        host.prepend(toolbar);
        const [details, hasSource, folded, canRestore] = this.toolbarState.split(",");
        const raw = this.markdown !== null;
        const tool = (label, icon, action, cls = "") => {
          const b = button(toolbar, "co-tool " + cls, "", label, action);
          (0, import_obsidian2.setIcon)(b.createSpan(), icon);
          b.createSpan({ cls: "co-tool-label", text: label });
          return b;
        };
        const select = (action) => () => view.dispatch({ effects: allRows.of(action) });
        tool("大纲", "list", select("outline"), "co-tab").setAttribute("aria-pressed", String(!raw));
        tool("Markdown", "file-code-2", select("raw"), "co-tab").setAttribute("aria-pressed", String(raw));
        toolbar.createSpan({ cls: "co-spacer" });
        if (!raw) {
          tool(
            details ? "隐藏详情" : "显示详情",
            "message-square-text",
            select(details ? "hideDetails" : "details"),
            "co-icon"
          ).setAttribute("aria-pressed", String(!!details));
          tool(
            hasSource ? "收起源码" : canRestore ? "恢复源码" : "预览首项",
            "code-xml",
            select(hasSource ? "hideSource" : "restoreSource")
          );
          toolbar.createSpan({ cls: "co-separator" });
          tool(folded ? "展开层级" : "折叠层级", "layers", select(folded ? "expand" : "fold"));
        }
        tool("添加源码", "plus", () => add(view, entry), "co-new");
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
      const change = (kind) => view.dispatch({ effects: toggle.of({ kind, id: entry.id }) });
      if (hasChildren) {
        const arrow = button(left, "co-arrow", this.treeClosed ? "›" : "⌄", this.treeClosed ? "展开子树" : "折叠子树", () => change("tree"));
        (0, import_obsidian2.setIcon)(arrow, this.treeClosed ? "chevron-right" : "chevron-down");
        arrow.setAttribute("aria-expanded", String(!this.treeClosed));
      } else left.createSpan({ cls: "co-dot" });
      const title = button(left, "co-title", entry.title, "切换源码预览", () => change("source"));
      title.setAttribute("aria-expanded", String(this.sourceOpen));
      title.title = entry.ref.repo + " · " + entry.ref.path + " · " + entry.ref.sha.slice(0, 8);
      const note = button(row, "co-note", entry.note || "添加注释", "双击编辑注释", () => {
      });
      note.addEventListener("dblclick", (e) => {
        e.preventDefault();
        e.stopPropagation();
        edit(entry, view);
      });
      note.addEventListener("click", (e) => {
        if (e.detail === 0) edit(entry, view);
      });
      const actions = row.createDiv({ cls: "co-actions" });
      const extras = actions.createDiv({ cls: "co-extras" });
      const link = actions.createEl("a", {
        cls: "co-ref",
        text: entry.ref.start === entry.ref.end ? `L${entry.ref.start}` : `L${entry.ref.start}–${entry.ref.end}`,
        attr: { href: entry.ref.url, target: "_blank", rel: "noopener noreferrer", title: "在 GitHub 打开" }
      });
      (0, import_obsidian2.setIcon)(link.createSpan(), "arrow-up-right");
      link.addEventListener("click", (e) => e.stopPropagation());
      if (entry.detail) {
        const detail = button(extras, "co-action", "≡", this.detailOpen ? "隐藏详情" : "显示详情", () => change("detail"));
        (0, import_obsidian2.setIcon)(detail, "message-square-text");
        detail.setAttribute("aria-expanded", String(this.detailOpen));
      }
      (0, import_obsidian2.setIcon)(button(extras, "co-action", "+", "添加源码", () => add(view, entry)), "plus");
      if (this.sourceOpen) {
        cleanup.set(host, renderPreview(body, entry.ref, store, void 0, () => edit(entry, view)));
      }
      if (this.detailOpen && entry.detail) {
        const detail = body.createDiv({ cls: "co-detail", text: entry.detail });
        detail.addEventListener("dblclick", () => edit(entry, view));
      }
      return host;
    }
    destroy(dom) {
      cleanup.get(dom)?.();
      cleanup.delete(dom);
    }
    ignoreEvent() {
      return true;
    }
  }
  const parsed = /* @__PURE__ */ new WeakMap();
  function entriesFor(state) {
    let entries = parsed.get(state.doc);
    if (!entries) {
      const text = state.doc.toString();
      entries = text.includes("^co-") ? parseEntries(text) : [];
      parsed.set(state.doc, entries);
    }
    return entries;
  }
  function decorate(state, ui) {
    if (!state.field(import_obsidian2.editorLivePreviewField, false)) return import_view.Decoration.none;
    const rows = rowsFor(entriesFor(state), ui.raw ? /* @__PURE__ */ new Set() : ui.tree);
    const toolbarState = [
      ui.detail.size ? "details" : "",
      ui.source.size ? "open" : "",
      ui.tree.size ? "folded" : "",
      ui.lastSource.size ? "restore" : ""
    ].join(",");
    const ranges = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i], entry = row.entry;
      while (rows[i + 1]?.hidden) i++;
      const widget = new OutlineWidget(
        row,
        ui.source.has(entry.id),
        ui.tree.has(entry.id),
        ui.detail.has(entry.id),
        ui.raw ? state.doc.sliceString(entry.from, entry.to) : null,
        row.first ? toolbarState : ""
      );
      ranges.push(import_view.Decoration.replace({ block: true, widget }).range(entry.from, rows[i].entry.to));
    }
    return import_view.Decoration.set(ranges, true);
  }
  const field = import_state.StateField.define({
    create(state) {
      const ui = { raw: false, lastSource: /* @__PURE__ */ new Set(), source: /* @__PURE__ */ new Set(), tree: /* @__PURE__ */ new Set(), detail: /* @__PURE__ */ new Set() };
      return { ...ui, decorations: decorate(state, ui) };
    },
    update(value, tr) {
      let changed = tr.docChanged || tr.startState.field(import_obsidian2.editorLivePreviewField, false) !== tr.state.field(import_obsidian2.editorLivePreviewField, false);
      if (!changed && !tr.effects.some((e) => e.is(toggle) || e.is(allRows))) return value;
      const ui = { raw: value.raw, lastSource: new Set(value.lastSource), source: new Set(value.source), tree: new Set(value.tree), detail: new Set(value.detail) };
      for (const effect of tr.effects) {
        if (effect.is(allRows)) {
          changed = true;
          switch (effect.value) {
            case "raw":
              ui.raw = true;
              break;
            case "outline":
              ui.raw = false;
              break;
            case "restoreSource": {
              const entries = entriesFor(tr.state);
              ui.source = new Set(entries.filter((e) => ui.lastSource.has(e.id)).map((e) => e.id));
              if (!ui.source.size && entries.length) ui.source.add(entries[0].id);
              break;
            }
            case "hideSource":
              if (ui.source.size) ui.lastSource = new Set(ui.source);
              ui.source.clear();
              break;
            case "expand":
              ui.tree.clear();
              break;
            case "fold":
              ui.tree = new Set(rowsFor(entriesFor(tr.state), /* @__PURE__ */ new Set()).filter((r) => r.depth === 0 && r.hasChildren).map((r) => r.entry.id));
              break;
            case "details":
              ui.detail = new Set(entriesFor(tr.state).filter((e) => e.detail).map((e) => e.id));
              break;
            case "hideDetails":
              ui.detail.clear();
              break;
          }
        }
        if (!effect.is(toggle)) continue;
        const set = ui[effect.value.kind];
        if (set.has(effect.value.id)) set.delete(effect.value.id);
        else set.add(effect.value.id);
        changed = true;
      }
      if (!changed) return value;
      return { ...ui, decorations: decorate(tr.state, ui) };
    },
    provide: (f) => import_view.EditorView.decorations.from(f, (value) => value.decorations)
  });
  return [field, import_view.EditorView.atomicRanges.of((view) => view.state.field(field).decorations)];
}

// src/modal.ts
var import_obsidian3 = require("obsidian");
var OutlineModal = class extends import_obsidian3.Modal {
  constructor(app, store, initial, editing, hasParent, saveValue) {
    super(app);
    this.store = store;
    this.initial = initial;
    this.editing = editing;
    this.hasParent = hasParent;
    this.saveValue = saveValue;
    this.alive = false;
    this.manualTitle = false;
    this.previewUrl = "";
  }
  onOpen() {
    this.alive = true;
    const root = this.contentEl;
    root.empty();
    root.addClass("co-modal");
    root.createEl("h2", { text: this.editing ? "编辑源码注释" : "添加源码" });
    const form = root.createEl("form");
    const field = (label) => {
      const row = form.createDiv({ cls: "co-form-field" });
      return row.createEl("label", { text: label });
    };
    const url = field("GitHub 固定行链接").createEl("input", { type: "text" });
    url.placeholder = "https://github.com/…/blob/提交 SHA/文件#L1-L5";
    url.value = this.initial.ref?.url || "";
    const preview = form.createDiv({ cls: "co-form-preview" });
    const title = field("标题").createEl("input", { type: "text" });
    title.value = this.initial.title || "";
    this.manualTitle = !!title.value;
    title.placeholder = "根据源码自动建议";
    const note = field("简注").createEl("input", { type: "text" });
    note.value = this.initial.note || "";
    note.placeholder = "一句话说明";
    const detail = field("详细注释").createEl("textarea");
    detail.value = this.initial.detail || "";
    detail.rows = 3;
    detail.placeholder = "每行保存为一条子列表注释";
    let relation;
    if (this.hasParent && !this.editing) {
      relation = field("位置").createEl("select");
      relation.createEl("option", { text: "同级，位于其后", value: "sibling" });
      relation.createEl("option", { text: "作为子节点", value: "child" });
      relation.value = this.initial.relation || "sibling";
    }
    const updatePreview = () => {
      if (!this.alive) return;
      const ref = parseRef(url.value.trim());
      if ((ref?.url || "") === this.previewUrl) return;
      this.disposePreview?.();
      this.disposePreview = void 0;
      this.previewUrl = ref?.url || "";
      preview.empty();
      if (!this.manualTitle) title.value = "";
      if (!ref) return;
      const current = ref.url;
      this.disposePreview = renderPreview(preview, ref, this.store, (suggestion) => {
        if (this.alive && this.previewUrl === current && parseRef(url.value.trim())?.url === current && !this.manualTitle) title.value = suggestion;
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
    const cancel = actions.createEl("button", { text: "取消", type: "button" });
    cancel.onclick = () => this.close();
    if (!this.editing) {
      const next = actions.createEl("button", { text: "保存并继续", type: "button" });
      next.onclick = () => submit(true);
    }
    actions.createEl("button", { text: "保存", type: "submit", cls: "mod-cta" });
    const submit = (again) => {
      const ref = parseRef(url.value.trim());
      if (!ref) {
        new import_obsidian3.Notice("请输入包含完整提交 SHA 和行号的 GitHub 链接");
        url.focus();
        return;
      }
      if (this.previewUrl !== ref.url) updatePreview();
      if (!title.value.trim()) {
        new import_obsidian3.Notice("请填写标题");
        title.focus();
        return;
      }
      if (/\^co-[\w-]+\s*$/.test(note.value) || /\^[\w-]+\s*$/m.test(detail.value) || /^\s*\[[ xX-]\]\s/m.test(detail.value)) {
        new import_obsidian3.Notice("请将任务和独立块 ID 放在节点注释之外");
        return;
      }
      const value = {
        ref,
        title: title.value.trim(),
        note: note.value.trim(),
        detail: detail.value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).join("\n"),
        relation: relation?.value === "child" ? "child" : "sibling"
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

// src/main.ts
var width2 = (s) => {
  let n = 0;
  for (const c of s) n += c === "	" ? 4 - n % 4 : 1;
  return n;
};
function format(value, id, indent, bullet = "-") {
  const escaped = value.title.replace(/[\\\[\]]/g, "\\$&");
  const line = indent + bullet + " [" + escaped + "](" + value.ref.url + ")" + (value.note ? " " + value.note : "") + " ^" + id;
  const unit = indent.includes("	") ? "	" : "  ";
  return line + (value.detail ? "\n" + value.detail.split("\n").map((s) => indent + unit + "- " + s).join("\n") : "");
}
function freshId(entries) {
  const used = new Set(entries.map((e) => e.id));
  let id;
  do {
    const bytes = new Uint8Array(6);
    if (typeof crypto !== "undefined" && crypto.getRandomValues) crypto.getRandomValues(bytes);
    else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    id = "co-" + Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  } while (used.has(id));
  return id;
}
var CodeOutlinePlugin = class extends import_obsidian4.Plugin {
  constructor() {
    super(...arguments);
    this.store = new SourceStore();
  }
  onload() {
    this.registerEditorExtension([
      outlineExtension(this.store, (entry, view) => this.edit(view, entry), (view, after) => this.add(view, after)),
      import_view2.EditorView.domEventHandlers({
        paste: (event, view) => {
          if (!view.state.field(import_obsidian4.editorLivePreviewField, false)) return false;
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
      const md = this.app.workspace.getActiveViewOfType(import_obsidian4.MarkdownView);
      const view = md && md.editor.cm;
      if (!view) {
        new import_obsidian4.Notice("请先打开 Markdown 笔记");
        return;
      }
      if (md?.getMode() !== "source" || view.state.readOnly) {
        new import_obsidian4.Notice("请先切换到编辑视图");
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
    this.addRibbonIcon("list-tree", "添加源码", open);
    this.addCommand({ id: "add-source", name: "添加源码", callback: open });
    this.addCommand({ id: "clear-source-cache", name: "清除源码缓存", callback: () => {
      void this.store.clear().then(() => new import_obsidian4.Notice("源码缓存已清除"), () => new import_obsidian4.Notice("本地缓存清除失败，请重试"));
    } });
  }
  onunload() {
    this.store.close();
  }
  unchanged(view, snapshot) {
    if (view.dom.isConnected && !view.state.readOnly && view.state.doc.toString() === snapshot) return true;
    new import_obsidian4.Notice("笔记已变化，请重新打开后再保存");
    return false;
  }
  edit(view, entry) {
    const snapshot = view.state.doc.toString();
    const current = parseEntries(snapshot).find((e) => e.id === entry.id && e.from === entry.from);
    if (!current) {
      new import_obsidian4.Notice("节点已变化，请重新打开");
      return;
    }
    new OutlineModal(this.app, this.store, {
      ref: current.ref,
      title: current.title,
      note: current.note,
      detail: current.detail
    }, true, false, (value) => {
      if (!this.unchanged(view, snapshot)) return false;
      const bullet = /^\s*([-*+])\s+/.exec(snapshot.slice(current.from))?.[1] || "-";
      const original = snapshot.slice(current.from, current.to);
      const oldBreak = original.indexOf("\n");
      const formatted = format(value, current.id, current.indent, bullet);
      const newBreak = formatted.indexOf("\n");
      const sameHeader = value.ref.url === current.ref.url && value.title === current.title && value.note === current.note;
      const header = sameHeader ? original.slice(0, oldBreak < 0 ? void 0 : oldBreak) : formatted.slice(0, newBreak < 0 ? void 0 : newBreak);
      const details = value.detail === current.detail ? oldBreak < 0 ? "" : original.slice(oldBreak) : newBreak < 0 ? "" : formatted.slice(newBreak);
      const insert = header + details;
      view.dispatch({
        changes: { from: current.from, to: current.to, insert },
        annotations: [import_state2.Transaction.userEvent.of("input.outline"), import_commands.isolateHistory.of("full")]
      });
      return true;
    }).open();
  }
  add(view, after, pastedUrl) {
    const snapshot = view.state.doc.toString();
    const entries = parseEntries(snapshot);
    const line = view.state.doc.lineAt(view.state.selection.main.head);
    if (!after && literalLines(snapshot).has(line.number - 1)) {
      new import_obsidian4.Notice("请在代码块或属性之外插入源码");
      return;
    }
    const target = after ? entries.find((e) => e.id === after.id && e.from === after.from) : !pastedUrl ? entries.find((e) => e.from <= line.from && e.to >= line.from) : void 0;
    if (after && !target) {
      new import_obsidian4.Notice("节点已变化，请重新添加");
      return;
    }
    const ref = pastedUrl ? parseRef(pastedUrl) : null;
    new OutlineModal(this.app, this.store, ref ? { ref } : {}, false, !!target, (value, again) => {
      if (!this.unchanged(view, snapshot)) return false;
      const id = freshId(entries);
      let from, to, insert;
      if (target) {
        let last = target;
        if (value.relation === "sibling") {
          for (const next of entries.slice(entries.indexOf(target) + 1)) {
            if (snapshot.slice(last.to, next.from) !== "\n" || width2(next.indent) <= width2(target.indent)) break;
            last = next;
          }
        }
        const indent = target.indent + (value.relation === "child" ? target.indent.includes("	") ? "	" : "  " : "");
        from = to = last.to;
        insert = "\n" + format(value, id, indent);
      } else if (!line.text.trim()) {
        from = line.from;
        to = line.to;
        insert = format(value, id, line.text);
      } else {
        from = to = line.to;
        const indent = /^(\s*)[-*+]\s+/.exec(line.text)?.[1] || "";
        insert = "\n" + format(value, id, indent);
      }
      view.dispatch({
        changes: { from, to, insert },
        annotations: [import_state2.Transaction.userEvent.of("input.outline"), import_commands.isolateHistory.of("full")]
      });
      if (again) {
        const next = parseEntries(view.state.doc.toString()).find((e) => e.id === id);
        setTimeout(() => {
          if (view.dom.isConnected) this.add(view, next);
        }, 0);
      }
      return true;
    }).open();
  }
};
