"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __typeError = (msg) => {
  throw TypeError(msg);
};
var __defNormalProp = (obj, key3, value) => key3 in obj ? __defProp(obj, key3, { enumerable: true, configurable: true, writable: true, value }) : obj[key3] = value;
var __export = (target, all) => {
  for (var name2 in all)
    __defProp(target, name2, { get: all[name2], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key3 of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key3) && key3 !== except)
        __defProp(to, key3, { get: () => from[key3], enumerable: !(desc = __getOwnPropDesc(from, key3)) || desc.enumerable });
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
var __publicField = (obj, key3, value) => __defNormalProp(obj, typeof key3 !== "symbol" ? key3 + "" : key3, value);
var __accessCheck = (obj, member2, msg) => member2.has(obj) || __typeError("Cannot " + msg);
var __privateGet = (obj, member2, getter) => (__accessCheck(obj, member2, "read from private field"), getter ? getter.call(obj) : member2.get(obj));
var __privateAdd = (obj, member2, value) => member2.has(obj) ? __typeError("Cannot add the same private member more than once") : member2 instanceof WeakSet ? member2.add(obj) : member2.set(obj, value);
var __privateSet = (obj, member2, value, setter) => (__accessCheck(obj, member2, "write to private field"), setter ? setter.call(obj, value) : member2.set(obj, value), value);
var __privateMethod = (obj, member2, method) => (__accessCheck(obj, member2, "access private method"), method);
var __privateWrapper = (obj, member2, setter, getter) => ({
  set _(value) {
    __privateSet(obj, member2, value, setter);
  },
  get _() {
    return __privateGet(obj, member2, getter);
  }
});

// src/main.ts
var main_exports = {};
__export(main_exports, {
  default: () => CodeOutlinePlugin
});
module.exports = __toCommonJS(main_exports);

// src/symbols.ts
var symbolRelations = {
  宏引用: "macro",
  变量读取: "global",
  变量写入: "global",
  变量读写: "global",
  变量初始化: "global"
};
function symbolTarget(kind) {
  return Object.hasOwn(symbolRelations, kind) ? symbolRelations[kind] : void 0;
}
function definitionName(kind, lines) {
  const first = lines[0]?.trim() || "";
  if (kind === "macro") return /^(?:#\s*define\s+|macro_rules!\s*)([A-Za-z_]\w*)\b/.exec(first)?.[1];
  if (kind !== "global") return;
  const rust = /^(?:pub(?:\([^)]*\))?\s+)?(?:static\s+(?:mut\s+)?|const\s+)([A-Za-z_]\w*)\s*:/.exec(first);
  if (rust) return rust[1];
  const text = lines.slice(0, 12).map((s) => s.replace(/\/\/.*/, "")).join(" ").replace(/\/\*.*?\*\//g, " ").trim();
  if (/^(?:typedef|return|if|else|for|while|switch|extern)\b/.test(text)) return;
  const head = text.split(/[=;{]/, 1)[0].trim();
  if (!head || /[,()]/.test(head) || /;\s*\S/.test(text.split("=")[0])) return;
  if (/^[^=;{}]*=[^;{}]*,\s*[A-Za-z_]\w*\s*(?:[=;]|$)/.test(text)) return;
  const match = /^([A-Za-z_][\w:\s*]*[\s*])([A-Za-z_]\w*)\s*(?:\[[^\]]*\]\s*)*$/.exec(head);
  if (!match || /^(?:struct|enum|union|class|static|const|volatile)$/.test(match[1].trim())) return;
  return match[2];
}
function symbolName(expression, line) {
  if (expression && /^[A-Za-z_]\w*$/.test(expression)) return expression;
  const plain3 = line.replace(/\/\/.*|\/\*.*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, " ");
  const names = Array.from(new Set(plain3.match(/\b[A-Za-z_]\w*/g))).filter((n) => !/^(?:return|if|else|while|for|sizeof|case|switch|static|const|int|void|NULL|true|false)$/.test(n));
  return names.length === 1 ? names[0] : "";
}

// src/ranges.ts
function fileRange(ref, start2, end2) {
  if (!Number.isSafeInteger(start2) || !Number.isSafeInteger(end2) || start2 < 1 || end2 < start2) throw Error("源码行号无效。");
  const url = ref.url.split("#")[0] + "#L" + start2 + (start2 === end2 ? "" : "-L" + end2);
  return { ...ref, start: start2, end: end2, url };
}
function editorRange(entry) {
  const { ref } = entry;
  if (entry.kind === "call") return fileRange(ref, ref.start, ref.start);
  const selection = entry.unknownMetadata.find((t) => t.startsWith("<!-- co-selected "))?.match(/^<!-- co-selected (\d+) (\d+) -->$/);
  if (selection) {
    const start2 = Number(selection[1]), end2 = Number(selection[2]);
    if (start2 >= ref.start && end2 <= ref.end && start2 <= end2) return fileRange(ref, start2, end2);
  }
  return ref;
}
function sameFile(a3, b) {
  return a3.url.split("#")[0] === b.url.split("#")[0];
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
  const start2 = Math.min(source.start, selected.start), end2 = Math.max(source.end, selected.end);
  return fileRange(source, start2, end2);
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
function descendants(rows, at2, localDefinition) {
  const root = rows[at2];
  const path = [root.entry];
  const found = [];
  for (let i = at2 + 1; i < rows.length; i++) {
    const row = rows[i];
    if (row.block !== root.block || row.depth <= root.depth) break;
    path.length = row.depth - root.depth;
    if (contains(root.entry.ref, row.entry.ref)) {
      const chain = [...path, row.entry];
      const rangePath = chain.slice(1).map(({ ref }) => sameFile(root.entry.ref, ref) ? label(ref) : ref.path + " " + label(ref)).join(" › ");
      const definition2 = row.entry.target ? localDefinition?.(row.entry.target) : void 0;
      found.push({ ...row.entry, definition: definition2, ancestors: path.map((e) => e.id), path: chain.map((e) => e.title).join(" › "), rangePath });
    }
    path.push(row.entry);
  }
  return found;
}
function parentChoices(root, children, selection) {
  const matches = children.filter((e) => e.ref.url !== selection.url && contains(e.ref, selection));
  const sorted = matches.sort((a3, b) => a3.ref.end - a3.ref.start - (b.ref.end - b.ref.start));
  const first = sorted[0];
  const id = !first ? root.id : sorted.slice(1).every((e) => e.ref.url !== first.ref.url && contains(e.ref, first.ref)) ? first.id : "";
  return { matches: sorted, id };
}

// src/text-validation.ts
function hasControlCharacter(text) {
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) < 32) return true;
  return false;
}

// src/modal-base.ts
var import_obsidian = require("obsidian");
var CodeOutlineModal = class extends import_obsidian.Modal {
  constructor(app, variant = "default") {
    super(app);
    this.modalEl.addClass("co-dialog", "co-dialog-" + variant);
  }
};

// src/local-git.ts
var import_obsidian3 = require("obsidian");

// src/local-state.ts
var LOCAL_VERSION = 1;
var prefix = "code-outline:v" + LOCAL_VERSION + ":";
function readState(storage, key3) {
  return storage?.getItem(prefix + key3) ?? storage?.getItem("code-outline:" + key3);
}
function writeState(storage, key3, data) {
  storage?.setItem(prefix + key3, data);
}

// src/reading-state.ts
var import_obsidian2 = require("obsidian");
var ids = (value) => Array.isArray(value) ? value.filter((s) => typeof s === "string") : [];
var pixel = (v) => Number.isFinite(v) ? v : 0;
function noteScope(app, path) {
  if (!app || !path) return "";
  const adapter = app.vault?.adapter;
  const vault = adapter?.getBasePath?.() ?? app.vault?.getName?.();
  return JSON.stringify([vault, path]);
}
var lastKey = (app) => "reader-vault:" + noteScope(app, "last");
function lastReading(app) {
  try {
    const saved = JSON.parse(readState(window.localStorage, lastKey(app)) || "null");
    if (typeof saved?.path === "string" && saved.path.endsWith(".md") && typeof saved.id === "string" && /^co-[a-zA-Z0-9-]+$/.test(saved.id) && typeof saved.url === "string") return { path: saved.path, id: saved.id, url: saved.url };
  } catch {
  }
}
function readingState(app, view) {
  const path = view.state.field(import_obsidian2.editorInfoField, false)?.file?.path;
  const key3 = "reader:" + noteScope(app, path) + ":";
  const storage = () => path ? view.dom.ownerDocument.defaultView?.localStorage : void 0;
  return {
    last() {
      try {
        return readState(storage(), key3 + "last");
      } catch {
        return null;
      }
    },
    load(entry, entries) {
      try {
        const s = JSON.parse(readState(storage(), key3 + entry.id) || "null");
        if (s?.id !== entry.id || s.url !== entry.ref.url) return;
        const p = s.position;
        const urls = s.refs && new Map(entries().map((e) => [e.id, e.ref.url]));
        const matching = (id) => !urls || urls.has(id) && urls.get(id) === s.refs?.[id];
        return {
          ...s,
          grouped: s.grouped === true,
          closedGroups: ids(s.closedGroups),
          listTop: pixel(s.listTop ?? 0),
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
        writeState(storage(), key3 + s.id, JSON.stringify({ ...s, refs }));
        writeState(storage(), key3 + "last", s.id);
        if (path) writeState(storage(), lastKey(app), JSON.stringify({ path, id: s.id, url: s.url }));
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

// src/local-git.ts
function git(root, args, reason) {
  const env = { ...process.env, LC_ALL: "C", GIT_NO_LAZY_FETCH: "1", GIT_NO_REPLACE_OBJECTS: "1", GIT_ALLOW_PROTOCOL: "" };
  for (const name2 of ["GIT_DIR", "GIT_COMMON_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_OBJECT_DIRECTORY", "GIT_ALTERNATE_OBJECT_DIRECTORIES"]) delete env[name2];
  return new Promise((resolve2, reject) => {
    require("child_process").execFile("git", ["-C", root, ...args], { env, encoding: "buffer", timeout: 12e3, maxBuffer: 32 * 1024 * 1024, windowsHide: true }, (error, data) => {
      if (error) return reject(Error(reason + "（请检查 Git 安装、权限和本地对象）"));
      try {
        resolve2(new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(data));
      } catch {
        reject(Error("Git 输出不是有效的 UTF-8 文本。"));
      }
    });
  });
}
async function verifyRepo(repo, root) {
  if (!/^(?:local:)?(?!\.{1,2}\/)[\w.-]+\/(?!\.{1,2}$)[\w.-]+$/.test(repo)) throw Error("仓库名应为 owner/repo 或 local:团队代号/仓库代号。");
  if (!require("path").isAbsolute(root)) throw Error("请填写 Git 工作树根目录的绝对路径。");
  const fs = require("fs").promises;
  const top = (await git(root, ["rev-parse", "--show-toplevel"], "仓库映射失效")).trimEnd();
  const real = await fs.realpath(root);
  if (await fs.realpath(top) !== real) throw Error("映射目录必须是仓库根目录。");
  if (repo.startsWith("local:")) {
    const id = await git(root, ["config", "--local", "--get", "codeoutline.id"], "请先设置仓库本机 codeoutline.id");
    if ("local:" + id.trim().toLowerCase() !== repo.toLowerCase()) throw Error("内部仓库标识与 codeoutline.id 不符。");
  } else {
    const remotes = await git(root, ["remote", "-v"], "无法检查 GitHub 远端");
    const match = remotes.split("\n").some((line) => {
      const url = line.match(/^\S+\s+(\S+) \(fetch\)(?: \[.*\])?$/)?.[1];
      const name2 = url?.match(/^(?:(?:https?|git):\/\/github\.com\/|git@github\.com:|ssh:\/\/git@(?:github\.com|ssh\.github\.com:443)\/)([\w.-]+\/[\w.-]+?)\/?$/i)?.[1];
      return name2?.replace(/\.git$/i, "").toLowerCase() === repo.toLowerCase();
    });
    if (!match) throw Error("GitHub 远端与 " + repo + " 不匹配。");
  }
  return real;
}
async function gitSource(ref, map) {
  const root = await verifyRepo(ref.repo, map.root);
  if (!/^[a-f0-9]{40}$/.test(ref.sha) || ref.path.split("/").some((p) => !p || p === "." || p === ".." || hasControlCharacter(p) || /[\\]/.test(p))) throw Error("提交或源码路径无效。");
  if ((await git(root, ["cat-file", "-t", ref.sha], "本地缺少提交 " + ref.sha)).trim() !== "commit") throw Error("指定对象不是提交。");
  const data = await git(root, ["cat-file", "blob", ref.sha + ":" + ref.path], "该提交缺少文件或对象过大：" + ref.path);
  if (data.includes("\0")) throw Error("不支持二进制源码。");
  return { root, data };
}
var LocalGit = class {
  constructor(app) {
    this.key = "git:" + noteScope(app, "repos");
  }
  config() {
    let storage;
    try {
      storage = window.localStorage;
    } catch {
      return { session: "", repos: {} };
    }
    const config = JSON.parse(readState(storage, this.key) || '{"session":"","repos":{}}');
    if (typeof config?.session !== "string" || !config.repos || typeof config.repos !== "object" || Array.isArray(config.repos) || Object.values(config.repos).some((map) => typeof map?.root !== "string" || typeof map.fallback !== "boolean"))
      throw Error("本机 Git 映射格式无效。");
    return config;
  }
  save(config) {
    writeState(window.localStorage, this.key, JSON.stringify(config));
  }
  mapping(repo) {
    return this.config().repos[repo.toLowerCase()];
  }
  async location(ref) {
    const map = this.mapping(ref.repo);
    if (!map) throw Error("尚未配置本机仓库映射。");
    const { root, data } = await gitSource(ref, map);
    const lines = data.replace(/\r?\n$/, "").split(/\r?\n/);
    if (!data || ref.end > lines.length) throw Error("行号超出提交中的文件范围。");
    const path = require("path").join(root, ref.path);
    let current = false;
    try {
      const fs = require("fs").promises;
      current = await fs.realpath(path) === path && (await git(root, ["rev-parse", "HEAD"], "无法读取 HEAD")).trim() === ref.sha && new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(await fs.readFile(path)) === data;
    } catch {
    }
    return { path, current, lines, start: ref.start, end: ref.end, sha: ref.sha, root, eol: data.endsWith("\n") };
  }
};
var GitSettings = class extends CodeOutlineModal {
  constructor(app, local) {
    super(app);
    this.local = local;
  }
  onClose() {
    this.contentEl.empty();
  }
  onOpen() {
    const el = this.contentEl, config = this.local.config();
    el.empty();
    el.addClass("co-modal");
    el.createEl("h2", { text: "本机 Git 仓库与编辑器" });
    const input = (label2, hint) => el.createEl("label", { cls: "co-form-field", text: label2 }).createEl("input", { type: "text", attr: { placeholder: hint } });
    const session = input("Vim / Neovim 会话", "默认 default");
    session.value = config.session;
    const action = (host, text, run) => {
      const b = host.createEl("button", { type: "button", text });
      b.onclick = () => void run().catch((e) => new import_obsidian3.Notice(String(e)));
    };
    action(el, "保存会话", async () => {
      if (!/^[\w-]{0,48}$/.test(session.value)) throw Error("会话名限 48 位英文、数字、下划线和连字符。");
      config.session = session.value;
      this.local.save(config);
      new import_obsidian3.Notice("已保存本机编辑器会话。");
    });
    const repo = input("仓库", "torvalds/linux 或 local:team/project");
    const dir = input("工作树根目录", "绝对路径");
    const fallback = el.createEl("label", { text: "仅公开仓库允许回退到 GitHub（可能上传路径和提交号）" }).createEl("input", { type: "checkbox" });
    action(el, "验证并绑定", async () => {
      const name2 = repo.value.trim().toLowerCase(), allow = fallback.checked && !name2.startsWith("local:");
      const root = await verifyRepo(name2, dir.value.trim());
      config.repos[name2] = { root, fallback: allow };
      this.local.save(config);
      this.onOpen();
    });
    for (const [name2, map] of Object.entries(config.repos)) {
      const row = el.createDiv("co-git-row");
      row.createDiv({ text: name2 + " · " + (map.fallback ? "允许 GitHub 回退" : "仅本地") + " · " + map.root });
      action(row, "检查映射", async () => {
        await verifyRepo(name2, map.root);
        new import_obsidian3.Notice(name2 + " 映射有效");
      });
      action(row, "编辑", async () => {
        repo.value = name2;
        dir.value = map.root;
        fallback.checked = map.fallback;
      });
      action(row, "解除绑定", async () => {
        delete config.repos[name2];
        this.local.save(config);
        this.onOpen();
      });
    }
  }
};

// src/source.ts
var import_obsidian4 = require("obsidian");
function parseRef(url) {
  const match = /^(?:https:\/\/github\.com\/|co-git:\/\/)([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/blob\/([a-fA-F0-9]{40})\/([^?#]+)#L([1-9]\d*)(?:-L([1-9]\d*))?$/.exec(url);
  if (!match) return null;
  const [, owner, name2, hash, encoded, first, last] = match;
  if ([owner, name2].some((s) => s === "." || s === "..")) return null;
  let parts2;
  try {
    parts2 = encoded.split("/").map((s) => decodeURIComponent(s));
  } catch {
    return null;
  }
  if (parts2.some((s) => !s || s === "." || s === ".." || hasControlCharacter(s) || /[/\\\x7f]/.test(s))) return null;
  const start2 = Number(first), end2 = Number(last || first);
  if (!Number.isSafeInteger(start2) || !Number.isSafeInteger(end2) || end2 < start2) return null;
  const internal = url.startsWith("co-git://");
  const repo = (internal ? "local:" : "") + owner + "/" + name2, sha = hash.toLowerCase(), path = parts2.join("/");
  if (parts2.some((s) => /[\ud800-\udfff]/u.test(s))) return null;
  const canonical = (internal ? "co-git://" : "https://github.com/") + owner + "/" + name2 + "/blob/" + sha + "/" + parts2.map((s) => encodeURIComponent(s).replaceAll("(", "%28").replaceAll(")", "%29")).join("/") + "#L" + start2 + (end2 === start2 ? "" : "-L" + end2);
  return { repo, sha, path, start: start2, end: end2, url: canonical };
}
function snippet(lines, ref) {
  if (!Number.isSafeInteger(ref.start) || !Number.isSafeInteger(ref.end) || ref.start < 1 || ref.end < ref.start || ref.end > lines.length) return [];
  return lines.slice(ref.start - 1, ref.end);
}
function suggestTitle(lines, ref) {
  const selected = snippet(lines, ref);
  for (const raw of selected) {
    const s = raw.trim();
    const structure = /^(?:typedef\s+|pub\s+)?(?:struct|class|enum|union|interface)\s+([A-Za-z_]\w*)\s*(?:[<{:]|$)/.exec(s);
    if (structure) return structure[1];
    const branch2 = /^(if|else\s+if|switch|match|while|for)\s*(\([^\n]*\)|.+?)(?:\s*\{|$)/.exec(s);
    if (branch2) return (branch2[1] + " " + branch2[2]).trim();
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
var encodedPath = (ref) => ref.path.split("/").map(encodeURIComponent).join("/");
var rawUrl = (ref) => "https://raw.githubusercontent.com/" + ref.repo + "/" + ref.sha + "/" + encodedPath(ref);
async function downloadSource(ref) {
  const raw = await (0, import_obsidian4.requestUrl)({ url: rawUrl(ref), throw: false }).catch(() => null);
  if (raw?.status === 200) return raw.text;
  const reason = (status) => status ? "HTTP " + status : "网络连接失败";
  const failure = "源码下载失败（GitHub Raw " + reason(raw?.status);
  if (raw && raw.status !== 408 && raw.status < 500) throw new Error(failure + "）");
  const api = await (0, import_obsidian4.requestUrl)({
    url: "https://api.github.com/repos/" + ref.repo + "/contents/" + encodedPath(ref) + "?ref=" + ref.sha,
    headers: { Accept: "application/vnd.github.raw+json" },
    throw: false
  }).catch(() => null);
  if (api?.status === 200) return api.text;
  throw new Error(failure + "，GitHub API " + reason(api?.status) + "）");
}
function splitSource(text) {
  if (!text) return [];
  return text.replace(/\r?\n$/, "").split(/\r?\n/);
}
var SOURCE_DB_VERSION = 1;
var SourceStore = class {
  constructor(loader) {
    this.loader = loader;
    this.memory = /* @__PURE__ */ new Map();
    this.pending = /* @__PURE__ */ new Map();
    this.db = null;
    this.generation = 0;
  }
  open() {
    if (!this.db) this.db = new Promise((resolve2) => {
      try {
        if (typeof indexedDB === "undefined") {
          resolve2(null);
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
          resolve2(req.result);
        };
        req.onerror = () => resolve2(null);
        req.onblocked = () => resolve2(null);
      } catch {
        resolve2(null);
      }
    });
    return this.db;
  }
  async read(key3) {
    const db = await this.open();
    if (!db) return void 0;
    return new Promise((resolve2) => {
      try {
        const req = db.transaction("files", "readonly").objectStore("files").get(key3);
        req.onsuccess = () => resolve2(req.result?.content);
        req.onerror = () => resolve2(void 0);
      } catch {
        resolve2(void 0);
      }
    });
  }
  async save(key3, content) {
    const db = await this.open();
    if (!db || content.length > MAX_CHARS) return;
    await new Promise((resolve2) => {
      try {
        const tx = db.transaction("files", "readwrite"), store = tx.objectStore("files");
        store.put({ key: key3, content, used: Date.now() });
        const req = store.getAll();
        req.onsuccess = () => {
          const entries = req.result.sort((a3, b) => b.used - a3.used);
          let chars = 0;
          entries.forEach((entry, i) => {
            chars += entry.content.length;
            if (i >= MAX_ENTRIES || chars > MAX_CHARS) store.delete(entry.key);
          });
        };
        tx.oncomplete = tx.onerror = tx.onabort = () => resolve2();
      } catch {
        resolve2();
      }
    });
  }
  async get(ref, checkRange = true) {
    const internal = ref.repo.startsWith("local:") || ref.url.startsWith("co-git://");
    const map = this.local?.mapping(ref.repo);
    if (internal && !map) throw Error("内部仓库未绑定，请配置本机 Git 仓库。");
    if (map) {
      let lines;
      try {
        lines = splitSource((await gitSource(ref, map)).data);
      } catch (e) {
        if (internal || !map.fallback) throw e;
      }
      if (lines) {
        if (checkRange && !snippet(lines, ref).length) throw Error("链接行号超出本地提交中的文件范围。");
        return lines;
      }
    }
    return this.remote(ref);
  }
  async remote(ref) {
    const key3 = ref.repo.toLowerCase() + "/" + ref.sha + "/" + ref.path;
    const cached = this.memory.get(key3);
    if (cached !== void 0) return splitSource(cached);
    let job = this.pending.get(key3);
    if (!job) {
      const generation = this.generation;
      job = (async () => {
        let content = await this.read(key3);
        if (content === void 0) {
          content = await (this.loader ? this.loader(rawUrl(ref)) : downloadSource(ref));
          if (generation === this.generation) await this.save(key3, content);
        }
        if (generation === this.generation && content.length <= MAX_CHARS) {
          this.memory.delete(key3);
          this.memory.set(key3, content);
          let total = Array.from(this.memory.values()).reduce((n, v) => n + v.length, 0);
          while (this.memory.size > MAX_ENTRIES || total > MAX_CHARS) {
            const oldest = this.memory.keys().next().value;
            total -= this.memory.get(oldest).length;
            this.memory.delete(oldest);
          }
        }
        return splitSource(content);
      })();
      this.pending.set(key3, job);
      const current = job;
      void job.then(() => {
        if (this.pending.get(key3) === current) this.pending.delete(key3);
      }, () => {
        if (this.pending.get(key3) === current) this.pending.delete(key3);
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
    await new Promise((resolve2, reject) => {
      try {
        const tx = db.transaction("files", "readwrite");
        tx.objectStore("files").clear();
        tx.oncomplete = () => resolve2();
        tx.onerror = tx.onabort = () => reject(new Error("缓存清除失败"));
      } catch (error) {
        reject(error instanceof Error ? error : Error(String(error)));
      }
    });
  }
};

// src/style.ts
var colors = {
  default: "默认",
  purple: "紫色",
  blue: "蓝色",
  green: "绿色",
  orange: "橙色",
  red: "红色",
  pink: "玫红",
  cyan: "青色"
};
var icons = {
  hash: "宏符号",
  variable: "变量符号",
  boxes: "数据结构图标",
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
  struct: { label: "数据结构", color: "blue", icon: "boxes" },
  macro: { label: "宏定义", color: "pink", icon: "hash" },
  global: { label: "全局变量", color: "cyan", icon: "variable" },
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
  const match = /^([^#|[\]\r\n]*)#\^(co-[a-zA-Z0-9-]+)$/.exec(link);
  if (match) return { file: match[1], id: match[2] };
}
function typeMarker({ kind, target }) {
  if (!kind) return "";
  if (target && (kind !== "call" || !targetParts(target))) throw Error("函数定义引用无效");
  return " <!-- co-type " + kind + " -->" + (target ? " [[" + target + "|函数定义]]" : "");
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
      const end2 = indent + "<!-- /co-detail -->";
      for (let j2 = i + 1; j2 < lines.length; j2++) {
        if (lines[j2].trimEnd() === end2) {
          for (let k = i; k <= j2; k++) skip.add(k);
          break;
        }
        if (lines[j2].trim() && !lines[j2].startsWith(indent)) break;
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
    let j2 = i + 1;
    while (j2 < lines.length && !lines[j2].text.trim()) j2++;
    const title = /^##[ \t]+(.+?)\s*$/.exec(lines[j2]?.text || "")?.[1]?.trim();
    if (title) {
      marker.heading = { from: lines[j2].from, to: lines[j2].to, title };
      marker.to = lines[j2++].to;
      while (j2 < lines.length && !lines[j2].text.trim()) j2++;
    }
    if (j2 === lines.length || !bullet.test(lines[j2].text)) continue;
    marker.first = lines[j2].from;
    if (marker.supported) continue;
    for (let k = j2; k < lines.length; k++) {
      const raw = lines[k].text;
      if (!raw.trim()) continue;
      if (!skip.has(k) && prefix2.test(raw)) break;
      if (k > j2 && !/^\s/.test(raw) && (!bullet.test(raw) || !lines[k - 1].text.trim())) break;
      marker.to = lines[k].to;
    }
    while (i + 1 < lines.length && lines[i + 1].from <= marker.to) skip.add(++i);
  }
  return { lines, skip, markers };
}
function blockedAt(markers, pos) {
  return markers.find((m) => pos >= m.from && (pos <= m.to || m.first !== void 0 && pos < m.first));
}
function blockIdLines(text) {
  const result = /* @__PURE__ */ new Map();
  if (!text.includes("^co-")) return result;
  const lines = text.split("\n"), skip = literalLines(text);
  for (const [i, line] of lines.entries()) {
    if (skip.has(i)) continue;
    const id = /(?:^|[ \t])\^(co-[a-zA-Z0-9-]+)[ \t]*\r?$/.exec(line)?.[1];
    if (!id) continue;
    const rows = result.get(id) ?? [];
    rows.push(i + 1);
    result.set(id, rows);
  }
  return result;
}
function duplicateMessage(path, id, rows) {
  return "块 ID 重复 · " + path + "#^" + id + (rows ? " · 第 " + rows.join("、") + " 行" : "");
}
function checkBlockId(text, path, id) {
  const rows = blockIdLines(text).get(id);
  if (rows && rows.length > 1) throw Error(duplicateMessage(path, id, rows));
}

// src/annotations.ts
function canAttach(ref, line, url) {
  return ref.url.split("#")[0] === url.split("#")[0] && line >= ref.start && line <= ref.end;
}
function readAnnotation(body, ref) {
  const match = /^\[L(\d+)\]\(((?:https|co-git):\/\/[^\s)]+)\)\s+💬\s+(.+)$/u.exec(body);
  if (!match) return null;
  const anchor = parseRef(match[2]);
  if (!anchor || anchor.start !== Number(match[1]) || anchor.start !== anchor.end || !canAttach(ref, anchor.start, anchor.url)) return null;
  return [anchor.start, match[3]];
}
function encodeAnnotation(ref, line, text) {
  if (!Number.isSafeInteger(line) || !canAttach(ref, line, ref.url) || !text.trim() || /[\r\n]/.test(text) || /\^[\w-]+\s*$/.test(text)) throw Error("行批注应为单行，末尾不能包含块 ID。");
  return "[L" + line + "](" + ref.url.split("#")[0] + "#L" + line + ") 💬 " + text.trim();
}
function sameNotes(a3, b) {
  if (a3.size !== b.size) return false;
  for (const [line, text] of a3) if (b.get(line) !== text) return false;
  return true;
}

// src/formats/model.ts
var width = (s) => {
  let n = 0;
  for (const ch of s) n += ch === "	" ? 4 - n % 4 : 1;
  return n;
};

// src/analysis-state.ts
var analysisStatuses = {
  draft: { label: "待整理", icon: "inbox", hint: "临时笔记，稍后整理", pending: true },
  supplement: { label: "待补充", icon: "file-plus", hint: "还缺示例或细节", pending: true },
  verify: { label: "待验证", icon: "flask-conical", hint: "已有猜测，需要验证", pending: true },
  review: { label: "待复审", icon: "git-compare", hint: "重新核对已有结论", pending: true },
  todo: { label: "待分析", icon: "circle", hint: "留待之后阅读", pending: true },
  doing: { label: "分析中", icon: "clock", hint: "正在梳理代码逻辑", pending: true },
  question: { label: "有疑问", icon: "circle-help", hint: "还有问题没想明白", pending: true },
  done: { label: "已理解", icon: "check-circle", hint: "已弄清代码逻辑", pending: false },
  organized: { label: "已整理", icon: "folder-check", hint: "笔记已整理完毕", pending: false }
};
function isAnalysisStatus(value) {
  return Object.hasOwn(analysisStatuses, value);
}
function statusMarker(status) {
  if (status === void 0) return "";
  if (!isAnalysisStatus(status)) throw Error("分析状态无效。");
  return " <!-- co-status " + status + " -->";
}
function statusLabel(status) {
  return status ? analysisStatuses[status].label : "未标记";
}
function matchesWork(node, filter, error) {
  if (filter === "broken") return !!error;
  if (filter === "all") return true;
  const unlinked = node.kind === "call" && !node.target && !node.implementations;
  if (filter === "unlinked") return unlinked;
  if (filter === "unset") return !node.status;
  if (filter === "pending") return !!error || unlinked || !!node.status && analysisStatuses[node.status].pending;
  return node.status === filter;
}
function fillStatusSelect(select, status) {
  select.createEl("option", { text: "未标记" }).value = "";
  for (const [id, item] of Object.entries(analysisStatuses)) select.createEl("option", { text: item.label, attr: { title: item.hint } }).value = id;
  select.value = status || "";
}
function styleStatus(el, status) {
  el.classList.add("co-analysis-status");
  el.dataset.status = status;
  el.textContent = statusLabel(status);
}

// src/rust-structure.ts
var closes = { ")": "(", "]": "[", "}": "{" };
function scanRust(lines) {
  const clean = [], pairs = [];
  const stack = [];
  let comment = 0, quote = "", rawEnd = "", epoch = 0;
  for (const raw of lines) {
    let text = "";
    const line = clean.length + 1;
    for (let i = 0; i < raw.length; i++) {
      const c = raw[i], next = raw[i + 1];
      if (rawEnd) {
        if (raw.startsWith(rawEnd, i)) {
          text += " ".repeat(rawEnd.length);
          i += rawEnd.length - 1;
          rawEnd = "";
        } else text += " ";
      } else if (comment) {
        if (c === "/" && next === "*") {
          comment++;
          text += "  ";
          i++;
        } else if (c === "*" && next === "/") {
          comment--;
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
        text += " ".repeat(raw.length - i);
        break;
      } else if (c === "/" && next === "*") {
        comment++;
        text += "  ";
        i++;
      } else {
        const rawStart = /^(?:br|cr|r)(#*)"/.exec(raw.slice(i));
        if (rawStart && (i === 0 || !/\w/.test(raw[i - 1]))) {
          rawEnd = '"' + rawStart[1];
          text += " ".repeat(rawStart[0].length);
          i += rawStart[0].length - 1;
        } else if (c === '"') {
          quote = c;
          text += " ";
        } else if (c === "'") {
          const literal = /^'(?:\\(?:u\{[0-9a-fA-F]+\}|x[0-9a-fA-F]{2}|.)|[^'\\])'/u.exec(raw.slice(i));
          if (literal) {
            text += " ".repeat(literal[0].length);
            i += literal[0].length - 1;
          } else text += c;
        } else text += c;
      }
    }
    clean.push(text);
    for (let column = 0; column < text.length; column++) {
      const c = text[column];
      if ("([{".includes(c)) {
        stack.push({ token: c, at: { line, column }, epoch, opaque: !!stack.at(-1)?.opaque || /(?:\b\w+!|macro_rules!\s+\w+)\s*$/.test(text.slice(0, column)) });
        continue;
      }
      if (!closes[c]) continue;
      const top = stack.pop();
      if (!top || top.token !== closes[c]) {
        stack.length = 0;
        epoch++;
        continue;
      }
      const open = top.at;
      let start2 = open.line, name2, flow2;
      let uncertain2 = top.epoch !== epoch || top.opaque;
      if (top.token === "{") {
        let first = open.line, head = clean[first - 1].slice(0, open.column);
        while (first > 1 && open.line - first < 40 && !/[;{}]/.test(head) && clean[first - 2].trim() && !/[;{}]/.test(clean[first - 2])) {
          first--;
          head = clean[first - 1] + "\n" + head;
        }
        const boundary = Math.max(head.lastIndexOf(";"), head.lastIndexOf("{"), head.lastIndexOf("}"));
        const lead = head.slice(boundary + 1);
        const prefix3 = lead.trim();
        const fn2 = /(?:^|\n)\s*(?:(?:pub(?:\([^)]*\))?|async|unsafe|const|extern)\s+)*fn\s+([A-Za-z_]\w*)\s*(?:<[^{};]*?>\s*)?\(/.exec(lead);
        const closedParams = fn2 && prefix3.includes(")") && !/=>|!\s*\(|=\s*$/.test(prefix3);
        if (fn2 && closedParams) {
          name2 = fn2[1];
          start2 = first + head.slice(0, boundary + 1 + fn2.index).split("\n").length - 1 + (fn2[0].startsWith("\n") ? 1 : 0);
        } else {
          const branch2 = /^(?:\s*}\s*)?(else\s+if|if|else|match|while|for|loop)\b/.exec(prefix3);
          const arm = /^([^{};]+?)\s*=>\s*$/.exec(prefix3);
          if (branch2 || arm) {
            flow2 = (arm ? arm[1] + " =>" : prefix3).trim().replace(/\s+/g, " ").slice(0, 150);
            start2 = first + head.slice(0, boundary + 1).split("\n").length - 1;
          } else if (/^(?:pub\s+)?(?:impl|trait)\b/.test(prefix3)) {
            start2 = first + head.slice(0, boundary + 1).split("\n").length - 1;
          }
        }
        if (stack.some((p) => p.token !== "{") || /\b\w+!\s*$/.test(prefix3)) uncertain2 = true;
      }
      pairs.push({ open, close: { line, column }, start: start2, functionBody: !!name2, uncertain: uncertain2, name: name2, flow: flow2 });
    }
  }
  return {
    clean,
    pairs,
    functionAt: (line) => pairs.find((p) => p.functionBody && !p.uncertain && p.start <= line && p.close.line >= line),
    blockAt: (first, last, expand = false) => pairs.find((p) => !p.uncertain && clean[p.open.line - 1][p.open.column] === "{" && p.start <= first && p.close.line >= last && (!expand || p.start !== first || p.close.line !== last)),
    pairAt: (line, col) => pairs.find((p) => !p.uncertain && [p.open, p.close].some((pt2) => pt2.line === line && pt2.column === col))
  };
}
function rustFlowAt(lines, line) {
  const scan = scanRust(lines);
  const matches = scan.pairs.filter((p2) => !p2.uncertain && p2.flow && p2.start === line && scan.clean[p2.open.line - 1][p2.open.column] === "{");
  if (matches.length !== 1) return;
  const p = matches[0];
  if (!/^[,;]?\s*$/.test(scan.clean[p.close.line - 1].slice(p.close.column + 1).trim())) return;
  return { end: p.close.line, title: p.flow };
}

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
      let start2 = open.line, functionBody = false;
      if (top.token === "{") {
        let prefix3 = clean[start2 - 1].slice(0, open.column);
        while (start2 > 1 && open.line - start2 < 24 && !/[;{}]/.test(prefix3) && clean[start2 - 2].trim() && !/[;{}]/.test(clean[start2 - 2])) {
          start2--;
          prefix3 = clean[start2 - 1] + " " + prefix3;
        }
        const tail = prefix3.slice(Math.max(prefix3.lastIndexOf(";"), prefix3.lastIndexOf("{"), prefix3.lastIndexOf("}")) + 1).trim();
        functionBody = !stack.length && /^[\w\s*]+\b[a-zA-Z_]\w*\s*\([^;{}]*\)\s*$/.test(tail) && !/^(?:(?:for|while|switch|if|else|do)\b|[A-Z0-9_]+\s*\()/.test(tail);
      }
      pairs.push({ open, close: { line, column }, start: start2, functionBody, uncertain: top.epoch !== epoch });
    }
  }
  return {
    pairs,
    clean,
    functionAt: (line) => pairs.find((p) => p.functionBody && !p.uncertain && p.start <= line && p.close.line >= line),
    blockAt: (first, last, expand = false) => pairs.find((p) => !p.uncertain && lines[p.open.line - 1][p.open.column] === "{" && p.start <= first && p.close.line >= last && (!expand || first !== p.start || last !== p.close.line)),
    pairAt: (line, col) => pairs.find((p) => !p.uncertain && [p.open, p.close].some((pt2) => pt2.line === line && pt2.column === col))
  };
}
function flowAt(lines, line, path = "") {
  if (/\.rs$/i.test(path)) return rustFlowAt(lines, line);
  const { clean, pairs } = scanC(lines);
  const text = clean[line - 1] || "";
  const start2 = /^\s*(?:}\s*)?(else\s+if|if|else|switch|while|for|case|default)\b/.exec(text);
  if (!start2) return;
  const keyword = start2[1];
  const directive = (n2) => /^\s*#/.test(lines[n2 - 1]) || /\\$/.test(lines[n2 - 1]);
  const finish = (end2, title2) => {
    for (let n2 = line; n2 <= end2; n2++) if (directive(n2)) return;
    return { end: end2, title: title2.trim().replace(/\s+/g, " ").slice(0, 150) };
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
  let n = line, col = start2[0].length;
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
function callName(lines, first, last, path = "") {
  const text = scanSource(lines, path).clean.slice(first - 1, last).join(" ");
  const match = Array.from(text.matchAll(/\b([a-zA-Z_]\w*)\s*\(/g)).find((m) => !/^(?:if|for|while|switch|return|sizeof|typeof|likely|unlikely)$/.test(m[1]));
  return match?.[1];
}
function localFunctions(lines, name2, path = "") {
  if (/\.rs$/i.test(path)) return scanRust(lines).pairs.filter((p) => p.functionBody && !p.uncertain && p.name === name2).map((p) => ({ start: p.start, end: p.close.line }));
  if (!/^[a-zA-Z_]\w*$/.test(name2)) return [];
  const { clean, pairs } = scanC(lines);
  return pairs.filter((p) => {
    if (!p.functionBody || p.uncertain) return false;
    const header = clean.slice(p.start - 1, p.open.line - 1).concat(clean[p.open.line - 1].slice(0, p.open.column)).join(" ");
    return /\b([a-zA-Z_]\w*)\s*\(/.exec(header)?.[1] === name2;
  }).map((p) => ({ start: p.start, end: p.close.line }));
}
function supportsStructure(path) {
  return /\.(?:c|h|rs)$/i.test(path);
}
function scanSource(lines, path) {
  return /\.rs$/i.test(path) ? scanRust(lines) : scanC(lines);
}

// src/declarations.ts
var tag = /^[A-Za-z_]\w*$/;
var member = /^[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*$/;
function validateDeclaration(d, selection, limit) {
  if (!tag.test(d.name) || d.field !== void 0 && !member.test(d.field))
    throw Error("请填写结构体名和有效的字段路径，例如 d_u.d_alias。");
  if (!contains(d.root, d.ref) || !contains(d.ref, selection) || !d.field && d.ref.url !== d.root.url || limit !== void 0 && d.root.end > limit)
    throw Error("请检查范围。结构体须覆盖声明，声明须覆盖原选区。");
}
function declarationMarker(d, selection) {
  validateDeclaration(d, selection);
  const identity3 = d.field ? "field " + d.name + "." + d.field : "decl struct " + d.name;
  return " <!-- co-" + identity3 + " " + d.ref.start + " " + d.ref.end + " -->" + (selection.url === d.ref.url ? "" : " <!-- co-selected " + selection.start + " " + selection.end + " -->");
}
function declaration(e) {
  const tokens = e.unknownMetadata.filter((t) => /^<!--\s*co-(decl|field)\b/.test(t));
  if (tokens.length !== 1) return;
  const m = /^<!-- co-(decl struct|field) ([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*) (\d+) (\d+) -->$/.exec(tokens[0]);
  if (!m || Number(m[3]) !== e.ref.start || Number(m[4]) !== e.ref.end) return;
  const [name2, ...path] = m[2].split(".");
  if (m[1] === "field" !== !!path.length) return;
  return { name: name2, field: path.join("."), qualified: m[2] };
}
function hasDeclaration(e) {
  return e.unknownMetadata.some((t) => /^<!--\s*co-(decl|field)\b/.test(t));
}
function members(statement) {
  if (/[(){}:=#\\]/.test(statement)) return [];
  const parts2 = statement.trim().split(",");
  const names = [];
  for (const [i, part] of parts2.entries()) {
    const m = /\b([a-zA-Z_]\w*)\s*(?:\[[\w\s]*\]\s*)*$/.exec(part);
    if (!m) return [];
    const prefix3 = part.slice(0, m.index).trim();
    if (i === 0) {
      const type = prefix3.replace(/(?:\s*\*\s*(?:const|volatile|restrict|__\w+)?\s*)+$/, "").trim();
      if (!/^(?:(?:const|volatile|restrict|__\w+)\s+)*(?:(?:struct|union|enum)\s+[a-zA-Z_]\w*|(?:(?:signed|unsigned|long|short)\s+)*[a-zA-Z_]\w*)$/.test(type) || /^(?:struct|union|enum|const|volatile)$/.test(type)) return [];
    } else if (!/^(?:\*\s*(?:const|volatile|restrict|__\w+)?\s*)*$/.test(prefix3)) return [];
    names.push(m[1]);
  }
  return names;
}
function scanDeclarations(lines, ref, scan = scanC(lines)) {
  const empty2 = { declarations: [] };
  const { clean, pairs } = scan;
  const enclosing2 = pairs.filter((p) => p.start <= ref.start && p.close.line >= ref.end && clean[p.open.line - 1][p.open.column] === "{");
  const pair = enclosing2.at(-1);
  if (pair && enclosing2.some((p) => p.open.line === pair.open.line && p.open.column < pair.open.column)) return empty2;
  if (!pair || pair.functionBody) return empty2;
  const { open, close } = pair;
  const prefix3 = clean.slice(pair.start - 1, open.line - 1).concat(clean[open.line - 1].slice(0, open.column)).join("\n");
  const header = /(?:^|[;}])\s*((?:typedef\s+)?struct\s+([a-zA-Z_]\w*)\s*)$/.exec(prefix3);
  if (!header) return empty2;
  const name2 = header[2], first = open.line - header[1].split("\n").length + 1;
  const root = fileRange(ref, first, close.line), structure = { name: name2, root };
  if (!contains(root, ref)) return empty2;
  const declarations = [];
  if (ref.start === first && ref.end === close.line || ref.end <= open.line)
    declarations.push({ name: name2, root, ref: root });
  if (ref.start < open.line || ref.end > close.line) return { structure, declarations };
  const anonymous = /* @__PURE__ */ new Map();
  for (const p of enclosing2) {
    if (p === pair || p.uncertain || p.open.line >= p.close.line) continue;
    if (/^\s*union\s*\{\s*$/.test(clean[p.open.line - 1]) && /^\s*};\s*$/.test(clean[p.close.line - 1]))
      anonymous.set(p.open.line, p.close.line);
  }
  let unionEnd = 0;
  let depth = 0, conditional = 0, start2 = 0, statement = "", uncertain2 = false;
  for (let line = open.line; line <= close.line; line++) {
    if (line === unionEnd) {
      unionEnd = 0;
      continue;
    }
    if (!start2 && !depth && !conditional && !unionEnd && anonymous.has(line)) {
      unionEnd = anonymous.get(line);
      continue;
    }
    const raw = lines[line - 1];
    const directive = /^\s*#\s*(\w*)/.exec(raw);
    if (directive) {
      if (/^(if|ifdef|ifndef)$/.test(directive[1])) conditional++;
      if (directive[1] === "endif") conditional = Math.max(0, conditional - 1);
      if (start2) uncertain2 = true;
      continue;
    }
    const code = clean[line - 1].slice(line === open.line ? open.column + 1 : 0, line === close.line ? close.column : void 0);
    for (const c of code) {
      if (!start2 && /\s/.test(c)) continue;
      start2 || (start2 = line);
      if (conditional) uncertain2 = true;
      if (c === "{") depth++;
      if (c === "}") depth--;
      if (c !== ";" || depth !== 0) {
        statement += c;
        continue;
      }
      if (!uncertain2 && start2 <= ref.start && line >= ref.end) {
        for (const field of members(statement)) declarations.push({ name: name2, root, field, ref: fileRange(ref, start2, line) });
      }
      start2 = 0;
      statement = "";
      uncertain2 = false;
    }
    if (start2) statement += " ";
    if (line >= ref.end && (!start2 || start2 > ref.start)) break;
  }
  return { structure, declarations };
}

// src/formats/v1/header.ts
var heading = /^(?<start>(?<indent>\s*)[-*+]\s+\[)(?<title>(?:\\.|[^\]\\\n])+)\]\((?<url>(?:https|co-git):\/\/[^\s)]+)\)(?<body>(?:[ \t].*?)?)(?<end>[ \t]+\^(?<id>co-[A-Za-z0-9-]+)\s*)$/;
var metadata = /[ \t]+<!--\s*co-([\w.-]+)\b((?:(?!-->).)*)-->(?:[ \t]+\[\[([^[\]|]+)\|函数定义\]\])?/g;
function parts(body) {
  const tokens = Array.from(body.matchAll(metadata));
  let start2 = body.length, first = tokens.length;
  while (first > 0) {
    const t = tokens[first - 1];
    if (t.index + t[0].length !== start2) break;
    start2 = t.index;
    first--;
  }
  return { rawNote: body.slice(0, start2), tokens: tokens.slice(first) };
}
function parseMetadata(body) {
  const { rawNote, tokens } = parts(body);
  let fieldGroup, fieldType;
  let kind, target, style, status;
  const unknownMetadata = [];
  let unsafeMetadata = /<!--\s*co-/.test(rawNote);
  for (const [raw, key3, payload, link] of tokens) {
    const value = payload.trim();
    if (key3 === "type") {
      if (kind || !Object.hasOwn(kinds, value) || link && (value !== "call" || !targetParts(link))) unsafeMetadata = true;
      else {
        kind = value;
        target = link;
      }
    } else if (key3 === "fieldset" || key3 === "datatype") {
      try {
        const name2 = decodeURIComponent(value);
        if ((key3 === "fieldset" ? fieldGroup : fieldType) || link || !name2.trim() || /[\r\n]/.test(name2) || name2.includes("\0")) unsafeMetadata = true;
        else if (key3 === "fieldset") fieldGroup = name2;
        else fieldType = name2;
      } catch {
        unsafeMetadata = true;
      }
    } else if (key3 === "status") {
      if (status || link || !isAnalysisStatus(value)) unsafeMetadata = true;
      else status = value;
    } else if (key3 === "style") {
      const parsed = parseStyle(raw.trim());
      if (style || parsed.note || link) unsafeMetadata = true;
      else style = parsed.style;
    } else {
      if (link) unsafeMetadata = true;
      unknownMetadata.push(raw.trimStart());
    }
  }
  return { kind, target, status, fieldGroup, fieldType, style: style || kindStyle(kind), note: rawNote.trim(), unknownMetadata, unsafeMetadata };
}
function writeHeader(value, id, indent, original, current) {
  if (current?.unsafeMetadata || /<!--\s*co-/.test(value.note))
    throw Error("节点元数据无法安全写回，请在 Markdown 源码模式检查格式。");
  const title = value.title.replace(/[\\[\]]/g, "\\$&");
  const style = value.style || kindStyle(value.kind);
  const custom = styleMarker(style) !== styleMarker(kindStyle(value.kind)) ? styleMarker(style, true) : "";
  const type = typeMarker(value);
  const status = statusMarker(value.status);
  const note2 = value.note ? " " + value.note : "";
  const fieldType = value.fieldType?.trim();
  const changeType = fieldType !== void 0 && fieldType !== (current?.fieldType || "");
  if (changeType && (!(current ? declaration(current)?.field : value.declaration?.field) || /[\r\n\0]/.test(fieldType)))
    throw Error("字段类型无效。");
  const datatype = changeType && fieldType ? " <!-- co-datatype " + encodeURIComponent(fieldType).replaceAll("-", "%2D") + " -->" : "";
  if (!current || !original) {
    const decl = value.declaration ? declarationMarker(value.declaration, value.selection || value.ref) : "";
    return indent + "- [" + title + "](" + value.ref.url + ")" + note2 + custom + type + status + decl + datatype + " ^" + id;
  }
  if (hasDeclaration(current) && (current.ref.url !== value.ref.url || current.kind !== value.kind))
    throw Error("结构体与字段的声明范围和类型固定。请另行归档新声明，或添加普通子节点。");
  const old = heading.exec(original)?.groups;
  if (!old || old.id !== id) throw Error("节点格式已变化，无法安全写回。");
  const { rawNote, tokens } = parts(old.body);
  const group = value.fieldGroup?.trim();
  const changeGroup = group !== void 0 && group !== (current.fieldGroup || "");
  if (changeGroup && (!declaration(current)?.field || /[\r\n]/.test(group) || group.includes("\0"))) throw Error("字段分组无效。");
  const marker = changeGroup && group ? " <!-- co-fieldset " + encodeURIComponent(group).replaceAll("-", "%2D") + " -->" : "";
  const keepType = value.kind === current.kind && value.target === current.target;
  const keepStatus = value.status === current.status;
  const keepStyle = value.kind === current.kind && styleMarker(style) === styleMarker(current.style);
  let body = value.note === current.note ? rawNote : value.note ? (rawNote.match(/^\s+/)?.[0] || " ") + value.note : "";
  if (!keepStyle && !tokens.some((t) => t[1] === "style")) body += custom;
  for (const [raw, key3] of tokens) {
    if (key3 === "type" && !keepType) body += type;
    else if (key3 === "style" && !keepStyle) body += custom;
    else if (key3 === "datatype" && changeType) body += datatype;
    else if (key3 === "fieldset" && changeGroup) body += marker;
    else if (key3 === "status" && !keepStatus) body += status;
    else body += raw;
  }
  if (changeType && !current.fieldType) body += datatype;
  if (changeGroup && !current.fieldGroup) body += marker;
  if (!keepType && !tokens.some((t) => t[1] === "type")) body += type;
  if (!keepStatus && !tokens.some((t) => t[1] === "status")) body += status;
  if (value.kind === "struct" && value.declaration && !hasDeclaration(current))
    body += declarationMarker(value.declaration, value.ref);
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
      title: title.replace(/\\([[\]\\])/g, "$1"),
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
    let j2 = i + 1;
    const begin = /^(\s+)<!-- co-detail -->\s*$/.exec(lines[j2]?.text || "");
    if (begin && width(begin[1]) > width(entry.indent)) {
      const end2 = begin[1] + "<!-- /co-detail -->";
      let k = j2 + 1;
      for (; k < lines.length && lines[k].text.trimEnd() !== end2; k++) {
        if (lines[k].text && !lines[k].text.startsWith(begin[1])) break;
      }
      if (lines[k]?.text.trimEnd() === end2) {
        detailIndent = begin[1];
        for (let n = j2 + 1; n < k; n++) details.push(lines[n].text.slice(begin[1].length));
        entry.to = lines[k].to;
        j2 = k + 1;
      } else entry.unsafeMetadata = true;
    }
    for (; j2 < lines.length; j2++) {
      const child = /^(\s*)[-*+]\s+(.+?)\s*$/.exec(lines[j2].text);
      if (!child || skip.has(j2) || width(child[1]) <= width(entry.indent) || detailIndent !== void 0 && detailIndent !== child[1] || /^\[[ xX-]\]\s/.test(child[2]) || /\^[\w-]+\s*$/.test(child[2])) break;
      detailIndent = child[1];
      const annotation = readAnnotation(child[2], ref);
      if (begin && !annotation) break;
      if (annotation) {
        if (entry.lineNotes.has(annotation[0])) entry.unsafeMetadata = true;
        else entry.lineNotes.set(...annotation);
      } else details.push(child[2]);
      entry.to = lines[j2].to;
    }
    entry.detail = details.join("\n");
    entries.push(entry);
    i = j2 - 1;
  }
  return entries;
}

// src/formats/v1/serializer.ts
function nodeText(value, id, indent, original, current, fieldIndent) {
  const text = singleNode(value, id, indent, original, current);
  if (!value.fields?.length) return text;
  const owner = current && declaration(current) || value.declaration;
  if (!owner || owner.field) throw Error("请选择数据结构作为字段的父节点。");
  const nested = fieldIndent ?? indent + (indent.includes("	") ? "	" : "  ");
  const children = value.fields.map(({ id: childId, field, fieldType, note: note2, ref }) => singleNode({
    title: field,
    kind: "block",
    fieldType,
    note: note2,
    ref,
    detail: "",
    lineNotes: /* @__PURE__ */ new Map(),
    parentId: id,
    declaration: { name: owner.name, root: value.ref, field, ref }
  }, childId, nested));
  return [text, ...children].join("\n");
}
function singleNode(value, id, indent, original, current) {
  const [oldHeader, ...oldDetails] = original?.split("\n") || [];
  const header = writeHeader(value, id, indent, oldHeader, current);
  const notes2 = value.lineNotes;
  if (current && current.detail === value.detail && sameNotes(notes2, current.lineNotes))
    return [header, ...oldDetails].join("\n");
  const childIndent = oldDetails[0]?.match(/^\s*/)?.[0] ?? indent + (indent.includes("	") ? "	" : "  ");
  const prefix3 = childIndent + "- ";
  const remaining = new Map(notes2);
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
  for (const [line, text] of [...remaining].sort(([a3], [b]) => a3 - b))
    annotations.push(prefix3 + encodeAnnotation(value.ref, line, text));
  return [header, ...details, ...annotations].join("\n");
}

// src/formats/index.ts
function parseScanned(note2) {
  return parseV1(note2);
}
function parseEntries(text) {
  return parseScanned(scanNote(text));
}

// src/note-renderer.ts
var import_obsidian5 = require("obsidian");
function noteRenderer(app, view, newTab = false) {
  const sourcePath = typeof view === "string" ? view : view.state.field(import_obsidian5.editorInfoField, false)?.file?.path || "";
  const openLink = (href, e) => {
    e.preventDefault();
    e.stopPropagation();
    void app?.workspace.openLinkText(href, sourcePath, newTab || e.metaKey || e.ctrlKey);
  };
  let component;
  const markdown = (el, text) => {
    if (!app || !text) {
      el.textContent = text;
      return;
    }
    if (!component) {
      component = new import_obsidian5.Component();
      component.load();
    }
    el.addClass("markdown-rendered");
    const rendered = import_obsidian5.MarkdownRenderer.render(app, text, el, sourcePath, component).catch(() => {
      el.textContent = text;
    });
    el.addEventListener("click", (e) => {
      const link = e.target.closest("a.internal-link");
      const href = link?.dataset.href || link?.getAttribute("href");
      if (!href || e.defaultPrevented) return;
      openLink(href, e);
    });
    return rendered;
  };
  return { app, sourcePath, markdown, openLink: app ? openLink : void 0, unload: () => component?.unload() };
}

// src/field-access.ts
var operations = ["读取", "写入", "初始化", "校验", "释放", "其他"];
var key = (path, id) => JSON.stringify([path, id]);
var sameRevision = (a3, b) => a3.repo.toLowerCase() === b.repo.toLowerCase() && a3.sha === b.sha;
var origin = (ref) => encodeURIComponent(ref.url.split("#")[0]).replaceAll("-", "%2D");
function expressions(text) {
  const matches = Array.from(text.matchAll(/\b([A-Za-z_]\w*(?:\s*(?:->|\.)\s*[A-Za-z_]\w*)*)\s*(?:->|\.)\s*([A-Za-z_]\w*)/g));
  return matches.map((m) => ({ object: m[1], field: m[2] }));
}
function accesses(detail) {
  if (!detail.includes("<!-- co-access ")) return [];
  const scan = detail.replace(/^<!-- co-access [^\n]*? -->/gm, (m) => "[[co-access]]".padEnd(m.length));
  const links = new Map(wikiLinks(scan).map((l) => [l.from, l.link]));
  const found = [];
  let offset = 0;
  for (const [row, raw] of detail.split("\n").entries()) {
    const start2 = offset;
    offset += raw.length + 1;
    if (links.get(start2) !== "co-access") continue;
    const m = /^<!-- co-access (\S+) ([\w.]+) --> L(\d+) (读取|写入|初始化|校验|释放|其他) (?:\x60([^\x60]*)\x60 )?(\[\[[^[\]]+\]\]|.*?)(?: · (.*))?$/.exec(raw);
    if (!m) continue;
    const link = links.get(start2 + raw.length - m[6].length - (m[7] === void 0 ? 0 : m[7].length + 3)) || "";
    found.push({
      row,
      raw,
      origin: m[1],
      qualified: m[2],
      line: Number(m[3]),
      operation: m[4],
      object: m[5] || "",
      link,
      note: m[7] || ""
    });
  }
  return found;
}
function lineAccesses(root, children) {
  const lines = /* @__PURE__ */ new Map();
  const file = origin(root.ref);
  for (const entry of [root, ...children]) {
    if (entry.unsafeMetadata || !contains(root.ref, entry.ref)) continue;
    for (const access of accesses(entry.detail)) {
      if (access.origin !== file || access.line < entry.ref.start || access.line > entry.ref.end) continue;
      const records = lines.get(access.line) ?? [];
      records.push({ entry, access });
      lines.set(access.line, records);
    }
  }
  return lines;
}
function accessDetail(detail) {
  if (!detail.includes("<!-- co-")) return detail;
  const lines = detail.split("\n");
  for (const a3 of [...accesses(detail), ...relations(detail)]) lines[a3.row] = a3.raw.slice(a3.raw.indexOf("--> ") + 4);
  return lines.join("\n");
}
function proseEditor(detail) {
  const records = [...accesses(detail), ...relations(detail)].sort((a3, b) => a3.row - b.row);
  const rows = new Set(records.map((r) => r.row));
  const prose = detail.split("\n").filter((_2, i) => !rows.has(i)).join("\n");
  return { prose, merge: (value) => {
    if (value === prose) return detail;
    const next = [...value ? [value] : [], ...records.map((r) => r.raw)].join("\n");
    if (records.length && accesses(next).length + relations(next).length !== records.length)
      throw Error("请检查详情中的代码围栏或注释，确保已有源码关联仍可解析。");
    return next;
  } };
}
var fieldKey = (n) => JSON.stringify([n.path, n.entry.id, n.entry.ref.url]);
function fieldChoices(nodes, source, query, resolve2, recent = []) {
  const text = query.trim(), ref = parseRef(text);
  const part = targetParts(text.replace(/^\[\[|\]\]$/g, "").split("|")[0]);
  const path = part && (part.file ? resolve2(part.file, source.path) : source.path);
  const results = nodes.filter((n) => {
    const d = declaration(n.entry);
    if (n.shared || !d?.field || n.entry.unsafeMetadata || !sameRevision(n.entry.ref, source.entry.ref)) return false;
    if (part) return n.path === path && n.entry.id === part.id;
    if (ref) return contains(n.entry.ref, ref);
    const haystack = ["struct", d.qualified, n.entry.fieldType, n.entry.title, n.entry.ref.path, n.entry.note, n.path].join(" ").toLowerCase();
    return text.toLowerCase().split(/\s+/).every((term) => haystack.includes(term));
  });
  const rank2 = (n) => {
    const d = declaration(n.entry);
    if (text === d.qualified) return 0;
    if (text === d.field || text === d.field.split(".").at(-1)) return 1;
    return 2;
  };
  const order = new Map(recent.map((key3, i) => [key3, i]));
  const recency = (n) => order.get(fieldKey(n)) ?? recent.length;
  return results.sort((a3, b) => rank2(a3) - rank2(b) || recency(a3) - recency(b));
}
function accessIndex(nodes, resolve2) {
  const actual = nodes.filter((n) => !n.shared);
  const targets = new Map(actual.map((n) => [key(n.path, n.entry.id), n]));
  const incoming = /* @__PURE__ */ new Map(), outgoing = /* @__PURE__ */ new Map();
  const stack = [];
  let previous;
  for (const source of actual) {
    const { entry: e, path } = source;
    if (!previous || previous.path !== path || previous.entry.to + 1 < e.from) stack.length = 0;
    while (stack.length && width(stack.at(-1).entry.indent) >= width(e.indent)) stack.pop();
    stack.push(source);
    previous = source;
    for (const access of accesses(e.detail)) {
      const part = targetParts(access.link);
      const file = part && (part.file ? resolve2(part.file, path) : path);
      const target = file && part ? targets.get(key(file, part.id)) : void 0;
      const decl = target && declaration(target.entry);
      const error = access.origin !== origin(e.ref) ? "来源版本或文件已变化" : access.line < e.ref.start || access.line > e.ref.end ? "访问行已超出节点范围" : !target ? "找不到目标块" : !decl?.field || decl.qualified !== access.qualified || target.entry.unsafeMetadata ? "目标字段不匹配" : !sameRevision(e.ref, target.entry.ref) ? "仓库或提交不匹配" : void 0;
      const owner = [...stack].reverse().find((n) => n.entry.kind === "function" && contains(n.entry.ref, e.ref)) || source;
      const row = { source, owner, access, target, error };
      const id = key(path, e.id);
      if (!outgoing.has(id)) outgoing.set(id, []);
      outgoing.get(id).push(row);
      if (!error && target) {
        const to = key(target.path, target.entry.id);
        if (!incoming.has(to)) incoming.set(to, []);
        incoming.get(to).push(row);
      }
    }
  }
  return {
    from: (n) => outgoing.get(key(n.path, n.entry.id)) || [],
    to: (n) => incoming.get(key(n.path, n.entry.id)) || []
  };
}
function editAccess(source, rows, prior, next) {
  const e = source.entry;
  const lines = e.detail ? e.detail.split("\n") : [];
  if (prior && lines[prior.row] !== prior.raw) throw Error("记录已变化，请重新打开。");
  if (!next) {
    if (!prior) throw Error("请选择要解除的关联。");
    lines.splice(prior.row, 1);
    return lines.join("\n");
  }
  const { target, link, input } = next;
  const d = declaration(target.entry);
  if (!d?.field || target.entry.unsafeMetadata || target.shared || source.shared || !sameRevision(target.entry.ref, e.ref) || targetParts(link)?.id !== target.entry.id)
    throw Error("请选择同一仓库、同一提交的字段。");
  const { line, operation } = input, object = input.object.trim(), note2 = input.note.trim();
  if (!Number.isSafeInteger(line) || line < e.ref.start || line > e.ref.end) throw Error("访问行超出来源范围。");
  if (!operations.includes(operation) || /[\r\n\x60]/.test(object) || /[\r\n]|<!--\s*\/?co-/.test(note2))
    throw Error("请检查操作、单行对象表达式及说明。");
  const duplicate = rows.find((r) => !r.error && r.target?.path === target.path && r.target.entry.id === target.entry.id && r.access.line === line && r.access.object === object && r.access.operation === operation);
  if (duplicate && prior && duplicate.access.row !== prior.row) throw Error("已存在相同的访问记录。");
  if (duplicate && !prior && (!note2 || duplicate.access.note === note2)) return e.detail;
  const raw = "<!-- co-access " + origin(e.ref) + " " + d.qualified + " --> L" + line + " " + operation + " " + (object ? "`" + object + "` " : "") + "[[" + link + "|" + d.qualified + "]]" + (note2 ? " · " + note2 : "");
  const row = prior?.row ?? duplicate?.access.row ?? lines.length;
  lines[row] = raw;
  const result = lines.join("\n");
  if (!accesses(result).some((a3) => a3.row === row && a3.raw === raw && a3.link === link)) throw Error("详情中有未闭合的代码或注释，请先检查 Markdown。");
  return result;
}

// src/reference-catalog.ts
var nodeKey = (n) => n.path + "#^" + n.entry.id;
var ReferenceCatalog = class {
  constructor(app, nodes, failed = [], conflicts = []) {
    this.app = app;
    this.nodes = nodes;
    this.failed = failed;
    this.conflicts = conflicts;
    this.byId = /* @__PURE__ */ new Map();
    this.parent = /* @__PURE__ */ new Map();
    this.paths = /* @__PURE__ */ new Map();
    this.resolve = (file, from) => {
      const full = file.endsWith(".md") ? file : file + ".md";
      const path = this.paths.get(full);
      const host = this.app.metadataCache?.getFirstLinkpathDest(file, from)?.path;
      if (this.paths.has(full)) {
        if (host) return host === path ? path : void 0;
        return path === full ? path : void 0;
      }
      if (file.startsWith("./") || file.startsWith("../")) return host;
    };
    const paths = new Set(nodes.filter((n) => !n.shared).map((n) => n.path));
    for (const path of paths) {
      this.paths.set(path, path);
      const parts2 = path.split("/");
      for (let i = 1; i < parts2.length; i++) {
        const suffix = parts2.slice(i).join("/");
        if (!paths.has(suffix)) this.paths.set(suffix, this.paths.has(suffix) ? void 0 : path);
      }
    }
    let last;
    const stack = [];
    for (const n of nodes) {
      if (n.shared) continue;
      const key3 = nodeKey(n);
      this.byId.set(key3, n.duplicateId || this.byId.has(key3) ? void 0 : n);
      if (last?.path !== n.path || last.entry.to + 1 < n.entry.from) stack.length = 0;
      while (stack.length && width(stack.at(-1).entry.indent) >= width(n.entry.indent)) stack.pop();
      if (stack.length) this.parent.set(n, stack.at(-1));
      stack.push(n);
      last = n;
    }
  }
  lookup(link, from) {
    const part = targetParts(link);
    if (!part) return;
    const path = part.file ? this.resolve(part.file, from) : from;
    return path ? this.byId.get(path + "#^" + part.id) : void 0;
  }
  get warning() {
    const io = this.failed.filter((p) => !this.conflicts.includes(p));
    return [
      this.failed.length ? "索引不完整" : "",
      io.length ? "读取失败 · " + io.slice(0, 3).join("、") : "",
      this.conflicts.length ? "窗口内容不一致 · " + this.conflicts.slice(0, 3).join("、") : ""
    ].filter(Boolean).join(" · ");
  }
  missing(link, from) {
    const part = targetParts(link);
    if (!part) return "块引用格式无效，请重新选择";
    const file = part.file, full = file.endsWith(".md") ? file : file + ".md";
    if (file && this.paths.has(full) && !this.paths.get(full)) return "笔记路径匹配不唯一，请填写完整路径 · " + file;
    const path = file ? this.resolve(file, from) ?? this.app.metadataCache?.getFirstLinkpathDest(file, from)?.path ?? full : from;
    try {
      this.locate(path, part.id);
    } catch (e) {
      return e.message;
    }
    return "笔记路径无法唯一确认，请重新定位 · " + link;
  }
  locate(path, id) {
    if (this.conflicts.includes(path)) throw Error("窗口内容不一致，请先核对 · " + path);
    if (this.failed.includes(path)) throw Error("笔记读取失败，请重试 · " + path);
    const key3 = path + "#^" + id;
    if (!this.byId.has(key3)) {
      const similar = this.nodes.filter((n) => !n.shared && n.entry.id === id);
      const reason = similar.length > 1 ? "同 ID 匹配不唯一" : similar.length ? "同 ID 节点可能已移动到 " + similar[0].path : this.failed.length ? "索引不完整，无法确认是否移动" : "节点已删除、改 ID 或移动，无法判定";
      throw Error("原位置不存在 · " + key3 + " · " + reason + "，请重新定位");
    }
    const found = this.byId.get(key3);
    if (!found) throw Error(duplicateMessage(path, id, this.nodes.find((n) => nodeKey(n) === key3)?.duplicateLines));
    return found;
  }
  current(node) {
    const found = this.locate(node.path, node.entry.id);
    if (found.entry.ref.url !== node.entry.ref.url) {
      const ref = found.entry.ref, old = node.entry.ref;
      const why = ref.repo !== old.repo ? "仓库已改绑" : ref.sha !== old.sha ? "提交已变化 " + old.sha.slice(0, 8) + " → " + ref.sha.slice(0, 8) : "文件或范围已改绑";
      throw Error("节点更换源码 · " + why + " · " + nodeKey(node) + "，请重新选择。");
    }
    return found;
  }
  ancestors(node) {
    const chain = [];
    for (let n = this.parent.get(node); n; n = this.parent.get(n)) chain.push(n);
    return chain;
  }
  owner(node) {
    return this.ancestors(node).find((n) => n.entry.kind === "function");
  }
  definition(node) {
    const e = node.entry;
    if (e.kind !== "call" || !e.target) return;
    const dest = this.lookup(e.target, node.path);
    return dest && definitionNode(dest.entry) ? dest : void 0;
  }
  accesses(node) {
    if (!node.entry.detail) return [];
    this.fields ?? (this.fields = accessIndex(this.nodes, this.resolve));
    return this.fields.from(node).map((row) => !row.target || !this.byId.get(nodeKey(row.target)) ? { ...row, error: "字段声明 · " + this.missing(row.access.link, node.path) } : row).sort((a3, b) => a3.access.line - b.access.line);
  }
};

// src/vault-links.ts
function scanLinks(text, source, entries) {
  if (!text.includes("#^co-")) return [];
  let offset = 0, start2 = 0, line = 1, current = 0;
  const header = /^[ \t]*---[ \t]*\r?\n/.exec(text);
  let body = 0;
  if (header) {
    const end2 = /^(?:---|\.\.\.)[ \t]*\r?$/m.exec(text.slice(header[0].length));
    body = end2 ? header[0].length + end2.index + end2[0].length : text.length;
  }
  return wikiLinks(text).flatMap((l) => {
    const part = targetParts(l.link);
    if (!part || l.from < body) return [];
    while (offset < l.from) if (text[offset++] === "\n") {
      line++;
      start2 = offset;
    }
    while (current < entries.length && entries[current].to <= l.from) current++;
    const owner = entries[current]?.from <= l.from ? entries[current] : void 0;
    const prefix3 = text.slice(start2, l.from);
    const kind = prefix3.endsWith("!") ? "嵌入" : owner?.kind === "call" && owner.target === l.link && /<!--\s*co-type\s+call\s*-->\s*$/.test(prefix3) ? "调用点" : /^\s*<!-- co-access /.test(prefix3) ? "字段" : "链接";
    return [{ ...l, ...part, kind, source, line, owner: owner?.id }];
  });
}

// src/vault-index.ts
var import_obsidian6 = require("obsidian");
function indexedEntries(path, text) {
  const note2 = scanNote(text);
  const entries = parseScanned(note2);
  if (!entries.length) return [];
  const ids2 = blockIdLines(text);
  const titles = new Map(note2.markers.map((m) => [m.first, m.heading?.title]));
  let prior, version;
  return entries.map((entry) => {
    if (!prior || entry.from > prior.to + 1 || !entry.indent || prior.ref.sha !== entry.ref.sha) {
      const alias = titles.get(entry.from)?.split(" · ").slice(1).join(" · ");
      version = alias && alias !== entry.ref.sha.slice(0, 8) ? alias : void 0;
    }
    prior = entry;
    const node = { path, entry };
    if (version) node.version = version;
    const rows = ids2.get(entry.id);
    if (rows && rows.length > 1) {
      node.duplicateId = true;
      node.duplicateLines = rows;
    }
    return node;
  });
}
var norm = (s) => s.toLowerCase();
function definitionNode(entry) {
  return (!entry.kind || entry.kind === "function") && !hasDeclaration(entry);
}
function identicalRange(a3, b) {
  return norm(a3.repo) === norm(b.repo) && a3.sha === b.sha && a3.path === b.path && a3.start === b.start && a3.end === b.end;
}
function searchFields({ path, entry, version }) {
  const decl = declaration(entry);
  return [path, version, decl && "struct " + decl.qualified, entry.fieldGroup, entry.fieldType, entry.title, entry.note, entry.detail, entry.ref.repo, entry.ref.path, entry.ref.sha, entry.ref.url, entry.id, entry.kind || "", ...entry.lineNotes.values()];
}
function searchNodes(nodes, query, definitions3 = false) {
  const terms = norm(query.trim()).split(/\s+/).filter(Boolean);
  return nodes.filter((node) => {
    if (definitions3 && !definitionNode(node.entry)) return false;
    const corpus = norm(searchFields(node).join("\n"));
    return terms.every((term) => corpus.includes(term));
  });
}
function incomingNodes(nodes, path, id, resolve2) {
  return nodes.filter((node) => {
    const parts2 = node.entry.kind === "call" && node.entry.target && targetParts(node.entry.target);
    return !!parts2 && parts2.id === id && (parts2.file ? resolve2(parts2.file, node.path) : node.path) === path;
  });
}
var VaultIndex = class {
  constructor(app) {
    this.app = app;
    this.cache = /* @__PURE__ */ new Map();
    this.generation = 0;
    this.tail = Promise.resolve();
  }
  invalidate(path) {
    this.cache.delete(path);
    this.generation++;
  }
  clear() {
    this.cache.clear();
    this.generation++;
  }
  refresh(current) {
    const task = this.tail.then(() => this.read(current));
    this.tail = task.catch(() => {
    });
    return task;
  }
  async read(current) {
    const links = [];
    const result = { nodes: [], failed: [], links };
    const scan = (path, text, stamp = "") => {
      const entries = indexedEntries(path, text);
      return { stamp, entries, links: scanLinks(text, path, entries.map((n) => n.entry)) };
    };
    const append = (note2) => {
      for (const n of note2.entries) result.nodes.push(n.entry.kind === "call" ? { ...n } : n);
      for (const l of note2.links) links.push({ ...l, path: l.file ? this.app.metadataCache?.getFirstLinkpathDest(l.file, l.source)?.path : l.source });
    };
    const live = /* @__PURE__ */ new Map();
    const conflicts = /* @__PURE__ */ new Set();
    const capture = (cm) => {
      const path = cm?.state.field(import_obsidian6.editorInfoField, false)?.file?.path;
      if (!path || !cm?.dom.isConnected || conflicts.has(path)) return;
      const text = cm.state.doc.toString();
      if (live.has(path) && live.get(path) !== text) {
        conflicts.add(path);
        (result.conflicts ?? (result.conflicts = [])).push(path);
        live.delete(path);
        result.failed.push(path);
      } else live.set(path, text);
    };
    for (const leaf of this.app.workspace.getLeavesOfType?.("markdown") || []) {
      capture(leaf.view.editor?.cm);
    }
    capture(current);
    const files = this.app.vault?.getMarkdownFiles() || [];
    const present = new Set(files.map((f) => f.path));
    for (const path of this.cache.keys()) if (!present.has(path)) this.cache.delete(path);
    for (const file of files) {
      const path = file.path;
      if (conflicts.has(path)) continue;
      if (live.has(path)) {
        append(scan(path, live.get(path)));
        live.delete(path);
        continue;
      }
      const stamp = `${file.stat.mtime}:${file.stat.size}`;
      const cached = this.cache.get(path);
      if (cached?.stamp === stamp) {
        append(cached);
        continue;
      }
      const generation = this.generation;
      try {
        const entries = scan(path, await this.app.vault.cachedRead(file), stamp);
        if (generation === this.generation) {
          this.cache.set(path, entries);
        }
        append(entries);
      } catch {
        result.failed.push(path);
        this.cache.delete(path);
      }
    }
    for (const [path, text] of live) append(scan(path, text));
    const byKey = new Map(result.nodes.map((n) => [n.path + "#^" + n.entry.id, n]));
    const failed = new Set(result.failed);
    for (const l of links) {
      const target = l.path ? byKey.get(l.path + "#^" + l.id) : void 0;
      if (l.path && failed.has(l.path)) l.error = "读取失败";
      else if (!target) l.error = "目标缺失";
      else if (target.duplicateId) l.error = "块 ID 重复";
      else if (l.kind === "调用点" && !definitionNode(target.entry)) l.error = "目标不是函数定义";
      else l.node = target;
      if (l.kind === "调用点" && l.error && l.owner) {
        const call = byKey.get(l.source + "#^" + l.owner);
        if (call) call.linkError = l.error;
      }
    }
    if (result.nodes.some((n) => n.entry.kind === "call" && n.entry.detail.includes("<!-- co-relation "))) {
      const catalog = new ReferenceCatalog(this.app, result.nodes, result.failed, result.conflicts);
      for (const { source, record, error } of relationIndex(result.nodes, catalog)) {
        if (!error && record.kind === "条件实现") {
          source.entry = { ...source.entry, implementations: (source.entry.implementations ?? 0) + 1 };
        }
      }
    }
    return result;
  }
  incoming(snapshot, path, id) {
    return incomingNodes(snapshot.nodes, path, id, (link, from) => this.app.metadataCache?.getFirstLinkpathDest(link, from)?.path);
  }
  /** Use an unambiguous full native link path, verifying it with the host. */
  target(node, from) {
    if (node.duplicateId) return;
    if (node.path === from) return "#^" + node.entry.id;
    const file = this.app.vault?.getFileByPath(node.path);
    if (!file) return;
    const full = node.path.replace(/\.md$/i, "");
    for (const candidate of [full, node.path]) {
      if (!targetParts(candidate + "#^" + node.entry.id)) continue;
      if (this.app.metadataCache?.getFirstLinkpathDest(candidate, from)?.path === node.path) return candidate + "#^" + node.entry.id;
    }
  }
};
function sourceMatches(nodes, ref, mode, symbol) {
  const samePath = nodes.filter((n) => n.entry.ref.repo.toLowerCase() === ref.repo.toLowerCase() && n.entry.ref.path === ref.path);
  const matches = samePath.filter(({ entry: e }) => e.ref.sha === ref.sha && (mode === "file" || e.ref.start <= ref.start && e.ref.end >= ref.end && (mode !== "function" || e.kind === "function")));
  const structures = new Set(matches.filter(({ entry }) => declaration(entry)?.field === "").map((n) => n.entry.ref.url));
  const rank2 = (e) => {
    if (e.lineNotes.has(ref.start)) return 0;
    const decl = declaration(e);
    if (decl?.field && e.ref.start !== e.ref.end && structures.has(e.ref.url)) return 3;
    return e.kind === "function" || decl?.field === "" ? 2 : 1;
  };
  if (mode !== "file") matches.sort(({ entry: a3 }, { entry: b }) => rank2(a3) - rank2(b) || a3.ref.end - a3.ref.start - (b.ref.end - b.ref.start));
  const name2 = matches.find((n) => n.entry.kind === "function")?.entry.title || symbol;
  const historical = samePath.filter(({ entry: e }) => e.ref.sha !== ref.sha && e.kind === "function" && (mode === "file" || name2 === e.title));
  return { matches, historical };
}

// src/annotation-definitions.ts
function definitions(entries, text) {
  const ids2 = blockIdLines(text);
  const result = /* @__PURE__ */ new Map();
  for (const entry of entries) {
    if (ids2.get(entry.id)?.length === 1 && definitionNode(entry)) result.set(entry.id, entry);
  }
  return result;
}
function localDefinitions(rows, text) {
  let byId;
  return (target) => {
    const link = targetParts(target);
    if (!link || link.file) return;
    byId ?? (byId = definitions(rows.map((row) => row.entry), text()));
    return byId.get(link.id);
  };
}
function externalDefinitions(app, source) {
  const pending2 = /* @__PURE__ */ new Map();
  async function read2(app2, file) {
    const live = /* @__PURE__ */ new Set();
    for (const leaf of app2.workspace.getLeavesOfType("markdown")) {
      const view = leaf.view;
      if (view.file?.path !== file.path || view.getMode() !== "source") continue;
      const cm = view.editor.cm;
      if (cm?.dom.isConnected) live.add(cm.state.doc.toString());
    }
    if (live.size > 1) return /* @__PURE__ */ new Map();
    const text = live.values().next().value ?? await app2.vault.cachedRead(file);
    return definitions(parseEntries(text), text);
  }
  return async (target) => {
    const link = targetParts(target);
    if (!app || !link?.file) return;
    const file = app.metadataCache.getFirstLinkpathDest(link.file, source);
    if (file?.extension !== "md") return;
    let result = pending2.get(file.path);
    if (!result) {
      result = read2(app, file);
      pending2.set(file.path, result);
    }
    const entry = (await result).get(link.id);
    if (entry) return { entry, sourcePath: file.path };
  };
}
function withDefinition(child, tools, show) {
  if (child.kind !== "call" || !child.target) return;
  if (child.definition) return show(child.definition);
  void tools.externalDefinition?.(child.target).then((result) => {
    if (result) show(result.entry, result.sourcePath);
  }, () => {
  });
}
function sameDefinition(a3, b) {
  return a3 === b || !!a3 && !!b && a3.id === b.id && a3.ref.url === b.ref.url && a3.title === b.title && a3.style.color === b.style.color && a3.status === b.status && a3.note === b.note && a3.detail === b.detail && sameNotes(a3.lineNotes, b.lineNotes);
}

// src/field-groups.ts
var import_obsidian7 = require("obsidian");
function fieldLayout(scope) {
  const sections2 = [];
  for (const row of scope.slice(1)) {
    if (row.depth === scope[0].depth + 1) sections2.push([]);
    sections2.at(-1).push(row);
  }
  const fields = sections2.filter(([r]) => declaration(r.entry)?.field).sort(([a3], [b]) => a3.entry.ref.start - b.entry.ref.start);
  const other = sections2.filter(([r]) => !declaration(r.entry)?.field).flat();
  const groups = /* @__PURE__ */ new Map();
  for (const section of fields) {
    const key3 = section[0].entry.fieldGroup || "";
    if (!groups.has(key3)) groups.set(key3, []);
    groups.get(key3).push(section);
  }
  const ordered = [...groups].sort(([a3], [b]) => Number(!a3) - Number(!b));
  return { fields: fields.map(([r]) => r.entry), groups: ordered, other, flat: [scope[0], ...fields.flat(), ...other] };
}
function fieldDescription(entry, lines) {
  const raw = lines.slice(entry.ref.start - 1, entry.ref.end).join("\n").trim();
  const text = raw.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\/\/[^\n]*/g, " ").replace(/\s+/g, " ").trim();
  const match = /^([a-zA-Z_][\w\s*]*?[\s*])([a-zA-Z_]\w*)\s*((?:\[[\w ]*\]\s*)*);$/.exec(text);
  const rust = entry.ref.path.endsWith(".rs") && /^(?:pub(?:\([^)]*\))?\s+)?([A-Za-z_]\w*)\s*:\s*([A-Za-z_]\w*)\s*,?$/.exec(text);
  if (rust && rust[1] === declaration(entry)?.field) return { raw, type: rust[2] };
  const type = match && match[2] === declaration(entry)?.field ? match[1].trim() + match[3].trim() : void 0;
  return { raw, type };
}
function renderFieldType(host, entry, jump, description, associate) {
  const type = entry.fieldType || description?.type;
  const caption = type || description?.raw;
  const builtin = type && /^(?:(?:const|volatile|unsigned|signed|short|long)\s+)*(?:void|bool|char|short|int|long|float|double|_Bool)(?:\s*[*]|\s*\[\w*\])*$/.test(type);
  const cls = host.classList.contains("co-left") && caption ? "co-outline-field-type" : "";
  if (!jump || builtin) {
    if (caption) host.createEl("code", { text: caption, cls }).title = description?.raw || caption;
    return;
  }
  const label2 = "跳转到类型定义 · " + (type || declaration(entry)?.qualified);
  const button5 = host.createEl("button", {
    type: "button",
    cls: "co-type-jump " + cls,
    attr: { "aria-label": label2, title: label2 + (description?.raw ? "\n" + description.raw : "") }
  });
  if (caption) button5.createEl("code", { text: caption });
  (0, import_obsidian7.setIcon)(button5.createSpan(), "arrow-up-right");
  button5.onclick = (event) => {
    event.stopPropagation();
    jump(entry, description?.type);
  };
  if (associate) {
    const linked = relations(entry.detail).some((r) => r.kind === "内嵌" || r.kind === "指针");
    const action = linked ? "类型关系" : "关联类型";
    const link = host.createEl("button", {
      type: "button",
      cls: "co-link-type",
      text: action,
      attr: { title: action + " · " + declaration(entry)?.qualified }
    });
    link.onclick = (event) => {
      event.stopPropagation();
      associate(entry, description?.type);
    };
  }
}
var FieldGroupModal = class extends CodeOutlineModal {
  constructor(app, all, affected, rename, save) {
    super(app);
    this.all = all;
    this.affected = affected;
    this.rename = rename;
    this.save = save;
  }
  onOpen() {
    const root = this.contentEl;
    root.addClass("co-modal", "co-field-group-modal");
    const previous = this.affected[0].fieldGroup || "";
    root.createEl("h2", { text: this.rename ? "重命名分组 · " + previous : "设置字段分组" });
    root.createDiv({ cls: "co-parent-help", text: "仅修改当前结构体中的 " + this.affected.length + " 个字段" });
    const list = root.createEl("ul");
    for (const e of this.affected) list.createEl("li", { text: declaration(e).qualified + " · " + label(e.ref) });
    const form = root.createEl("form");
    const input = form.createEl("label", { text: this.rename ? "新分组名称" : "分组名称 · 留空移出分组" }).createEl("input", { type: "text" });
    input.value = previous;
    const names = new Set(this.all.map((e) => e.fieldGroup).filter(Boolean));
    if (!this.rename) {
      const choices = form.createDiv({ cls: "co-group-options" });
      for (const name2 of [...names, ""]) if (name2 !== void 0 && name2 !== previous) {
        choices.createEl("button", { type: "button", text: name2 || "移出分组" }).onclick = () => {
          input.value = name2;
          input.focus();
        };
      }
    }
    const actions = form.createDiv({ cls: "co-form-actions" });
    actions.createEl("button", { type: "button", text: "取消" }).onclick = () => this.close();
    actions.createEl("button", { type: "submit", text: this.rename ? "确认重命名" : "保存分组", cls: "mod-cta" });
    form.onsubmit = (e) => {
      e.preventDefault();
      const next = input.value.trim();
      if (this.rename && (!next || names.has(next) && next !== previous)) {
        new import_obsidian7.Notice("请使用非空且未占用的分组名。");
        return;
      }
      if (next === previous || this.save(next)) this.close();
    };
    input.select();
  }
  onClose() {
    this.contentEl.empty();
  }
};

// src/reuse.ts
var encode = (s) => encodeURIComponent(s).replaceAll("-", "%2D");
function reuseMarker(source, target, alias) {
  return "<!-- co-reuse " + encode(source.url) + " " + target.sha + " " + target.start + (alias ? " " + encode(alias) : "") + " -->";
}
var isReuse = (token) => /^<!--\s*co-reuse\s/.test(token);
function bindings(e) {
  if (e.kind !== "function" || e.unsafeMetadata) return [];
  const result = [];
  for (const token of e.unknownMetadata) {
    const m = /^<!-- co-reuse (\S+) ([0-9a-f]{40}) ([1-9]\d*)(?: (\S+))? -->$/.exec(token);
    if (!m || m[1] !== encode(e.ref.url) || m[2] === e.ref.sha) continue;
    try {
      const target = parseRef(e.ref.url.replace("/blob/" + e.ref.sha + "/", "/blob/" + m[2] + "/"));
      const start2 = Number(m[3]);
      if (target) result.push({ ref: fileRange(target, start2, start2 + (e.ref.end - e.ref.start)), version: m[4] ? decodeURIComponent(m[4]) : void 0 });
    } catch {
    }
  }
  return result.filter((b) => result.filter((t) => t.ref.sha === b.ref.sha).length === 1);
}
function offsetEntry(e, source, target) {
  const delta = target.start - source.start;
  const lineNotes = /* @__PURE__ */ new Map();
  for (const [line, note2] of e.lineNotes) lineNotes.set(line + delta, note2);
  return { ...e, implementations: void 0, ref: fileRange(target, e.ref.start + delta, e.ref.end + delta), lineNotes };
}
function withReuse(snapshot) {
  const nodes = [];
  let root, prior, targets = [];
  for (const n of snapshot.nodes) {
    const e = n.entry;
    if (!prior || prior.path !== n.path || prior.entry.to + 1 !== e.from || !root || width(e.indent) <= width(root.entry.indent)) {
      root = n;
      targets = bindings(e);
    }
    prior = n;
    nodes.push(n);
    if (!root || !targets.length || e.unsafeMetadata || !contains(root.entry.ref, e.ref)) continue;
    for (const target of targets) {
      nodes.push({
        ...n,
        entry: offsetEntry(e, root.entry.ref, target.ref),
        version: target.version,
        shared: { origin: e.ref, root: root.entry.id }
      });
    }
  }
  return { ...snapshot, nodes };
}

// src/archive.ts
var archiveHeading = (ref) => "# " + ref.path;
function archivePath(ref, folder) {
  const path = folder + "/" + ref.path + ".md";
  if (path.split("/").some((s) => !s || s.startsWith(".") || s.trim() !== s || s.endsWith(".") || hasControlCharacter(s) || /[\\:*?"<>|#^[\]\x7f]/.test(s))) throw Error("归档路径包含空目录、隐藏目录或不支持的字符。");
  return path;
}
function blockLink(path, e) {
  if (!path || /[#|[\]\r\n]/.test(path)) throw Error("笔记路径无法表示为块引用。");
  const title = e.title.replace(/[[\]|\r\n]/g, " ").trim() || label(e.ref);
  return "[[" + path.replace(/\.md$/, "") + "#^" + e.id + "|" + title + "]]";
}
function groupId(e) {
  return e.unknownMetadata.map((s) => /^<!-- co-group ([\w-]+) -->$/.exec(s)?.[1]).find(Boolean);
}
var pending = (e) => e.unknownMetadata.includes("<!-- co-inbox pending -->");
var managed = (e) => !!groupId(e) || pending(e) || hasDeclaration(e) || e.unknownMetadata.includes("<!-- co-archive symbol -->");
function enclosing(lines, ref, parsed) {
  if (!supportsStructure(ref.path)) return;
  const scan = parsed || scanSource(lines, ref.path);
  const fn2 = scan.functionAt(ref.start);
  if (!fn2 || fn2.close.line < ref.end) return;
  function nameOf(p) {
    if (!p) return;
    if ("name" in p && typeof p.name === "string") return p.name;
    const header = scan.clean.slice(p.start - 1, p.open.line - 1).concat(scan.clean[p.open.line - 1].slice(0, p.open.column)).join(" ");
    return /\b([a-zA-Z_]\w*)\s*\(/.exec(header)?.[1];
  }
  const name2 = nameOf(fn2);
  if (!name2) return;
  return {
    ref: fileRange(ref, fn2.start, fn2.close.line),
    title: name2 + "()",
    unique: scan.pairs.filter((p) => p.functionBody && nameOf(p) === name2).length === 1
  };
}
function inspectArchive(text, ref, lines, manual, ownerId) {
  if (lines && ref.end > lines.length) throw Error("选区超出文件行数。");
  for (const lines2 of blockIdLines(text).values()) {
    if (lines2.length > 1) throw Error("归档笔记包含重复块 ID，请先修复。");
  }
  const tree = new OutlineTree(text, manual);
  if (tree.markers.some((m) => !m.supported) || tree.nodes.some((n) => n.entry.unsafeMetadata) || tree.nodes.length !== tree.byId.size)
    throw Error("目标含受保护格式、重复 ID 或异常元数据。");
  const roots = tree.nodes.filter((n) => !n.parent).map((n) => n.entry);
  const content = text.trimEnd();
  if (!ownerId && content && content !== archiveHeading(ref) && !roots.some((e) => e.ref.repo.toLowerCase() === ref.repo.toLowerCase() && e.ref.path === ref.path))
    throw Error("目标已被其他源码或笔记占用，请更换归档目录。");
  const scan = lines && /\.(c|h)$/i.test(ref.path) ? scanC(lines) : void 0;
  const fn2 = lines && enclosing(lines, ref, scan);
  const result = lines && scan && !fn2 ? scanDeclarations(lines, ref, scan) : { declarations: [] };
  const stored = [];
  if (!fn2 && !result.declarations.length && /\.(c|h)$/i.test(ref.path)) {
    for (const { entry, parent } of tree.nodes) {
      const d = declaration(entry);
      if (!d || !contains(entry.ref, ref)) continue;
      if (ownerId && (d.field ? parent?.entry.id : entry.id) !== ownerId) continue;
      const root = d.field && parent ? parent.entry.ref : entry.ref;
      if (d.field && (!parent || declaration(parent.entry)?.qualified !== d.name)) continue;
      if (d.field && root.start !== root.end && identicalRange(entry.ref, root)) continue;
      if (!d.field && !identicalRange(entry.ref, ref) && ref.start !== root.start) continue;
      stored.push({ name: d.name, root, field: d.field || void 0, ref: entry.ref });
    }
  }
  const exact = tree.nodes.filter((n) => identicalRange(n.entry.ref, ref) && !hasDeclaration(n.entry)).map((n) => n.entry);
  const parents = tree.nodes.filter((n) => {
    if (!contains(n.entry.ref, ref) || identicalRange(n.entry.ref, ref)) return false;
    const root = tree.byId.get(n.block).entry;
    return root.kind === "function" && contains(root.ref, ref) && (!fn2 || identicalRange(root.ref, fn2.ref));
  }).map((n) => n.entry).sort((a3, b) => a3.ref.end - a3.ref.start - (b.ref.end - b.ref.start));
  const candidates = roots.filter((e) => e.kind === "function" && e.ref.repo === ref.repo && e.ref.path === ref.path && e.ref.sha !== ref.sha && !!groupId(e));
  const groups = Array.from(new Map(candidates.map((e) => [groupId(e), e])).values());
  const matching = groups.filter((e) => e.title === fn2?.title && !roots.some((r) => r.ref.sha === ref.sha && groupId(r) === groupId(e)));
  const group = fn2?.unique && matching.length === 1 ? groupId(matching[0]) : void 0;
  const ambiguous = parents.slice(1).some((p) => !contains(p.ref, parents[0].ref) || identicalRange(p.ref, parents[0].ref));
  const inbox = roots.find((e) => sameFile(e.ref, ref) && pending(e));
  const title = lines ? suggestTitle(lines, ref) : label(ref);
  const kind = fn2 && fn2.ref.start === ref.start ? "block" : /^(if|else|match|for|while|switch|case)\b/.test(title) ? "flow" : /^[a-zA-Z_]\w*\(\)$/.test(title) ? "call" : "block";
  return { tree, ref, ownerId, fn: fn2, parents, ambiguous, exact, groups, group, inbox, title, kind, ...result, stored, lines };
}
function matchDeclaration(a3, d) {
  validateDeclaration(d, a3.ref, a3.lines?.length);
  const roots = a3.tree.nodes.filter((n) => (a3.ownerId ? n.entry.id === a3.ownerId : !n.parent) && identicalRange(n.entry.ref, d.root) && declaration(n.entry)?.qualified === d.name);
  if (roots.length > 1) throw Error("存在多个相同的结构体定义，请先整理重复记录。");
  const root = roots[0];
  if (!d.field || !root) return { root, existing: d.field ? void 0 : root?.entry };
  const fields = a3.tree.nodes.filter((n) => n.parent === root && declaration(n.entry)?.qualified === d.name + "." + d.field);
  if (fields.length > 1 || fields.some((n) => !identicalRange(n.entry.ref, d.ref)))
    throw Error("同名字段已存在且范围不唯一，请核对字段路径和声明范围。");
  return { root, existing: fields[0]?.entry };
}
function archiveEdit(a3, value, choice2) {
  const { tree, fn: fn2, parents, exact, inbox, declarations } = a3;
  if (a3.ref.url !== value.ref.url) throw Error("选区已变化，请重新预览。");
  if (choice2.inbox && value.declaration) throw Error("请切换归档对象，待归类节点不能保存数据结构。");
  const d = choice2.inbox ? void 0 : choice2.manual ?? value.declaration ?? (choice2.member !== void 0 ? declarations.find((c) => (c.field || "") === choice2.member) : declarations.length === 1 ? declarations[0] : void 0);
  if (!choice2.inbox && declarations.length && !d) throw Error("请先选择要记录的成员。");
  const match = d && matchDeclaration(a3, d);
  const ref = d?.ref || a3.ref;
  const existing = match ? match.existing : exact.find((e) => e.id === choice2.duplicate);
  const ids2 = new Set(Array.from(tree.text.matchAll(/\^(co-[\w-]+)\s*$/gm), (m) => m[1]));
  const fresh = () => {
    const id2 = allocateId(ids2);
    ids2.add(id2);
    return id2;
  };
  let id = existing?.id || fresh(), changes = [], added = 0;
  const parent = parents.find((p) => p.id === choice2.parent);
  let expected = d ? "" : parent?.id || "";
  if (value.fields?.length) {
    if (!d || d.field) throw Error("请先选择数据结构。");
    const names = new Set(match?.root ? tree.nodes.filter((n) => n.parent === match.root).map((n) => declaration(n.entry)?.field) : []);
    for (const field of value.fields) {
      if (names.has(field.field)) throw Error("字段名重复：" + field.field);
      names.add(field.field);
    }
  }
  if (existing) {
    if (value.note || value.detail || value.lineNotes.size || value.status || value.fields?.length) {
      const n = tree.byId.get(id);
      const lineNotes = new Map(existing.lineNotes);
      for (const [line, note2] of value.lineNotes) {
        if (lineNotes.has(line) && lineNotes.get(line) !== note2) throw Error("该行已有批注，请先打开原节点编辑。");
        lineNotes.set(line, note2);
      }
      const detail = [existing.detail, value.note, value.detail].filter(Boolean).join("\n\n");
      changes = tree.edit(n, { ...existing, detail, lineNotes, fields: value.fields, status: value.status ?? existing.status, parentId: n.parent?.entry.id || "" });
    }
  } else if (d) {
    const title = "struct " + d.name;
    const selected = {
      ...value,
      kind: d.field ? "block" : "struct",
      target: void 0,
      ref,
      selection: a3.ref,
      declaration: d,
      style: !d.field && !value.kind && value.style?.icon === "none" && value.style.color === "default" ? kindStyle("struct") : value.style,
      title: value.title || d.field || title,
      parentId: "",
      placement: void 0
    };
    const version = choice2.alias?.trim() || ref.sha.slice(0, 8);
    added = 1;
    if (match?.root && d.field) {
      const root = match.root;
      expected = root.entry.id;
      const index = declarations.indexOf(d);
      const following = index < 0 ? [] : declarations.slice(index + 1).map((c) => c.field);
      const before = tree.nodes.find((n) => n.parent === root && n.entry.ref.start === ref.start && following.includes(declaration(n.entry)?.field));
      const placement = before ? { at: "before", ref: before.entry.id } : { at: "auto" };
      changes = tree.add({ ...selected, parentId: expected, placement }, id, { from: root.entry.from, to: root.entry.to, text: "" }, root);
    } else {
      const rootId = d.field ? fresh() : id;
      const root = d.field ? {
        ref: d.root,
        title,
        kind: "struct",
        note: "",
        detail: "",
        lineNotes: /* @__PURE__ */ new Map(),
        parentId: "",
        declaration: { root: d.root, name: d.name, ref: d.root }
      } : selected;
      let content = nodeText(root, rootId, "");
      if (d.field) {
        expected = rootId;
        added++;
        content += "\n" + nodeText(selected, id, "  ");
      }
      const { change } = tree.insertSubtree(content, "", title + " · " + version);
      if (!tree.text) change.insert = archiveHeading(ref) + "\n\n" + change.insert;
      changes = [change];
    }
  } else if (!choice2.inbox && !fn2 && !parents.length && (value.kind === "macro" || value.kind === "global")) {
    if (exact.length && choice2.duplicate !== "new") throw Error("请选择复用的记录或另存节点。");
    const title = value.title || a3.title;
    const content = nodeText({ ...value, title }, id, "").replace(" ^" + id, " <!-- co-archive symbol --> ^" + id);
    const { change } = tree.insertSubtree(content, "", title + " · " + (choice2.alias?.trim() || ref.sha.slice(0, 8)));
    if (!tree.text) change.insert = archiveHeading(ref) + "\n\n" + change.insert;
    changes = [change];
    added = 1;
  } else {
    if (exact.length && choice2.duplicate !== "new") throw Error("请选择复用的记录或另存节点。");
    const whole = !choice2.inbox && (value.kind === "function" || !!fn2 && identicalRange(fn2.ref, ref));
    if (value.kind === "function" && fn2 && !identicalRange(fn2.ref, ref))
      throw Error("选区只覆盖函数的一部分。请点击「选择当前函数」，或改用调用点、逻辑块类型。");
    const child = { ...value, title: value.title || a3.title, placement: void 0, parentId: expected, kind: choice2.inbox ? "block" : value.kind || a3.kind };
    if (!value.kind) child.style = kindStyle(child.kind);
    added = 1;
    if (!whole && parent) {
      const n = tree.byId.get(parent.id);
      changes = tree.add(child, id, { from: n.entry.from, to: n.entry.to, text: "" }, n);
    } else if (!whole && parents.length) throw Error("请选择归属的父节点。");
    else if (!whole && !fn2 && inbox) {
      changes = [tree.insertSubtree(nodeText(child, id, "").replace(" ^" + id, " <!-- co-inbox pending --> ^" + id), "", "", inbox.id).change];
    } else {
      expected = "";
      const rootId = whole || !fn2 ? id : fresh();
      const isFunction = whole || !!fn2;
      const title = whole ? value.title || fn2?.title || a3.title : fn2?.title || "待归类";
      const group = choice2.group || fresh();
      if (choice2.group && (!a3.groups.some((e) => groupId(e) === group) || tree.nodes.some((n) => n.entry.ref.sha === ref.sha && groupId(n.entry) === group)))
        throw Error("该版本组无效或已有当前提交，请选择独立函数组。");
      const root = whole ? { ...value, title, kind: "function", style: value.kind === "function" ? value.style : kindStyle("function") } : fn2 ? { title, ref: fn2.ref, kind: "function", note: "", detail: "", lineNotes: /* @__PURE__ */ new Map(), parentId: "" } : child;
      const marker = isFunction ? "group " + group : "inbox pending";
      let content = nodeText(root, rootId, "").replace(" ^" + rootId, " <!-- co-" + marker + " --> ^" + rootId);
      if (rootId !== id) {
        expected = rootId;
        added++;
        content += "\n" + nodeText(child, id, "  ");
      }
      const version = choice2.alias?.trim() || ref.sha.slice(0, 8);
      const { change } = tree.insertSubtree(content, "", title + " · " + version);
      if (!tree.text) change.insert = archiveHeading(ref) + "\n\n" + change.insert;
      changes = [change];
    }
  }
  if (tree.text.includes("\r\n")) changes = changes.map((c) => ({ ...c, insert: c.insert.replace(/\r?\n/g, "\r\n") }));
  const text = applyText(tree.text, changes), next = new OutlineTree(text), result = next.byId.get(id);
  tree.verifyProtected(next);
  if (!result || result.entry.unsafeMetadata || !identicalRange(result.entry.ref, ref) || d && declaration(result.entry)?.qualified !== (d.field ? d.name + "." + d.field : d.name) || !existing && (result.parent?.entry.id || "") !== expected || value.fields?.some((f) => {
    const child = next.byId.get(f.id);
    return child?.parent?.entry.id !== id || child.entry.unsafeMetadata || declaration(child.entry)?.field !== f.field;
  }) || next.nodes.length !== tree.nodes.length + added + (value.fields?.length || 0) || tree.nodes.some((n) => {
    const retained = next.byId.get(n.entry.id);
    return !retained || retained.parent?.entry.id !== n.parent?.entry.id || retained.entry.ref.url !== n.entry.ref.url;
  })) throw Error("保存结果无法安全解析，请检查标题、注释和列表缩进。");
  return { text, changes, entry: result.entry };
}

// src/order.ts
var import_state = require("@codemirror/state");
var import_obsidian8 = require("obsidian");
var orderChanged = import_state.StateEffect.define();
var OrderControls = class {
  constructor(app, run) {
    this.app = app;
    this.run = run;
    this.cache = /* @__PURE__ */ new Map();
  }
  addField(view, entry, line) {
    this.run(view, entry, { type: "field", line });
  }
  scope(view) {
    return noteScope(this.app, view.state.field(import_obsidian8.editorInfoField, false)?.file?.path);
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
  bind(view, row, line, slot, numbered, root, projected = false) {
    const { entry, ordinal } = row;
    const fixed = projected || entry.id === root;
    const handle = slot.createEl("button", { type: "button", cls: "co-grip" });
    handle.dataset.orderId = entry.id;
    handle.title = projected ? "节点操作" : fixed ? "子节点排序" : "拖动排序 · Shift 跨层级 · 右键更多操作";
    handle.setAttribute("aria-label", (projected ? "节点操作 " : "调整顺序 ") + entry.title);
    (0, import_obsidian8.setIcon)(handle, projected ? "ellipsis" : fixed ? "list-ordered" : "grip-vertical");
    let number;
    const showNumber = (on2) => {
      if (!on2) {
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
      const popup = new import_obsidian8.Menu();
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
      item("复制…", () => {
        const copy = new import_obsidian8.Menu();
        copy.addItem((i) => i.setTitle("普通双链").onClick(() => run({ type: "copyLink" })));
        copy.addItem((i) => i.setTitle("可展开卡片").onClick(() => run({ type: "copyCard" })));
        copy.showAtMouseEvent(event);
      });
      item("谁引用了它", () => run({ type: "incoming" }));
      const decl = declaration(entry);
      if (!decl || decl.field) item(decl ? "已记录访问" : "关联字段", () => run({ type: "access" }));
      if (entry.kind === "function" && !row.parent) item("管理函数版本组…", () => run({ type: "group" }));
      if (entry.kind === "call") {
        item("进入或关联定义", () => run({ type: "associate" }));
        item("标为待分析", () => run({ type: "later" }));
      }
      for (const [line2, note2] of entry.lineNotes)
        item((declaration(entry)?.field === "" ? "提升行批注为字段" : "提升行批注为节点") + " · L" + line2 + " " + note2.slice(0, 20), () => run({ type: "promote", line: line2 }));
      popup.addSeparator();
      if (!projected && !decl?.field) item("拆分为独立大纲…", () => run({ type: "splitOutline" }));
      item("复制 / 移动子树到其他笔记…", () => run({ type: "transfer" }));
      if (projected) {
        popup.showAtMouseEvent(event);
        return;
      }
      if (row.hasChildren) item("按源码行号整理子节点", () => run({ type: "sort" }));
      const manual = this.settings(this.scope(view)).manual.has(entry.id);
      item(manual ? "新子节点改为按源码行号插入" : "新子节点改为手动排序", () => {
        this.manual(view, entry.id, !manual);
        new import_obsidian8.Notice(manual ? "新子节点将按源码行号插入。" : "新子节点将追加到末尾。");
      });
      popup.showAtMouseEvent(event);
    };
    handle.onclick = menu;
    line.addEventListener("contextmenu", (event) => {
      if (!event.target.closest("a,input,textarea,select,.co-reader-detail,.co-note,.co-reader-note")) menu(event);
    });
    if (projected) return showNumber;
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
      if (!(e.relatedTarget instanceof line.ownerDocument.defaultView.Node) || !line.contains(e.relatedTarget)) delete line.dataset.coDrop;
    };
    return showNumber;
  }
};

// src/folds.ts
var flags = ["group", "tree", "source", "detail", "lastSource", "inline"];
function read(key3, entries) {
  try {
    const saved = JSON.parse(readState(window.localStorage, key3) || "[]");
    if (!Array.isArray(saved)) return [];
    const urls = new Map(entries.map((e) => [e.id, e.ref.url]));
    return saved.filter((row) => Array.isArray(row) && typeof row[0] === "string" && typeof row[1] === "string" && urls.get(row[0]) === row[1] && row.every((value) => typeof value === "string"));
  } catch {
    return [];
  }
}
function write(key3, rows) {
  try {
    writeState(window.localStorage, key3, JSON.stringify(rows));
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
  const key3 = "sections:" + JSON.stringify([scope, parent.id, parent.ref.url]);
  return {
    load: () => scope && children.length ? read(key3, children).map(([id]) => id) : [],
    save: (ids2) => {
      if (!scope) return;
      const folded = new Set(ids2);
      write(key3, children.filter((e) => folded.has(e.id)).map((e) => [e.id, e.ref.url]));
    }
  };
}

// src/outline.ts
var import_state2 = require("@codemirror/state");
var import_view = require("@codemirror/view");

// src/flow.ts
var import_obsidian10 = require("obsidian");

// src/excerpt-basket.ts
var import_obsidian9 = require("obsidian");

// src/excerpt.ts
var pin = ({ path, entry: e }) => ({
  path,
  id: e.id,
  url: e.ref.url,
  kind: e.kind,
  target: e.target,
  qualified: declaration(e)?.qualified
});
var choice = (node, via) => ({
  node: pin(node),
  via: via && { call: pin(via.call), definition: pin(via.definition) },
  lastTitle: node.entry.title
});
var key2 = (p) => p.path + "#^" + p.id;
var choiceKey = ({ node, via }) => JSON.stringify([key2(node), via && key2(via.call)]);
function verify(p, current) {
  if (key2(current) !== key2(p) || current.url !== p.url) throw Error("节点已更换源码");
  if (current.kind !== p.kind || current.target !== p.target) throw Error("节点类型或调用关系已变化");
  if (current.qualified !== p.qualified) throw Error("字段或结构体已变化");
}
function resolve(catalog, p) {
  const node = catalog.locate(p.path, p.id);
  verify(p, pin(node));
  return node;
}
function verifyArrival(catalog, node, via) {
  const call = resolve(catalog, via.call), definition2 = resolve(catalog, via.definition);
  if (catalog.definition(call) !== definition2 || node !== definition2 && !catalog.ancestors(node).includes(definition2)) throw Error("调用关系已变化");
}
var uncertain = "按本文顺序 · 当前无可验证的调用关系";
function relation2(catalog, previous, node, index) {
  if (!node) return "引用失效";
  if (!index) return "本段入口";
  if (!previous) return "关联待确认";
  if (!sameRevision(previous.entry.ref, node.entry.ref)) return "跨版本 · 按本文顺序";
  const target = catalog.definition(previous);
  const ancestors = catalog.ancestors(node);
  if (target) {
    const line = "L" + previous.entry.ref.start;
    if (target === node) return "调用 · " + line;
    if (catalog.owner(node) === target) return "进入 " + target.entry.title + " · " + line + " · 已省略中间节点";
  }
  const distance = ancestors.indexOf(previous);
  if (distance >= 0) return distance === 0 ? "包含" : "包含 · 已省略中间层级";
  if (previous.entry.kind === "call") return uncertain;
  if (previous !== node && ancestors[0] && ancestors[0] === catalog.ancestors(previous)[0]) {
    return previous.entry.kind === "flow" && node.entry.kind === "flow" ? "同级控制流 · 按本文顺序" : "同级 · 按本文顺序";
  }
  return uncertain;
}
function stepContext(catalog, node) {
  const owner = catalog.owner(node);
  const parts2 = owner ? [owner.entry.title] : [];
  if (node.entry.kind === "call") {
    const target = catalog.definition(node);
    parts2.push("L" + node.entry.ref.start);
    parts2.push(target ? "已关联 " + target.entry.title + (sameRevision(node.entry.ref, target.entry.ref) ? "" : "（跨版本）") : node.entry.target ? "调用目标失效" : node.entry.implementations ? "条件实现 · " + node.entry.implementations : "未关联定义");
  }
  return parts2.join(" · ");
}
var Excerpt = class {
  constructor(nodes = []) {
    this.positions = /* @__PURE__ */ new Map();
    this.counts = /* @__PURE__ */ new Map();
    this.revision = 0;
    this.items = nodes.map((n) => choice(n));
    this.reindex();
  }
  reindex() {
    this.positions.clear();
    this.counts.clear();
    this.items.forEach((item, i) => {
      this.positions.set(choiceKey(item), i);
      const id = key2(item.node);
      this.counts.set(id, (this.counts.get(id) ?? 0) + 1);
    });
  }
  changed() {
    this.reindex();
    this.revision++;
  }
  get size() {
    return this.items.length;
  }
  status(node, via) {
    const next = choice(node, via);
    const count = this.counts.get(key2(next.node)) ?? 0;
    const i = this.positions.get(choiceKey(next));
    if (i === void 0) return { checked: false, count, stale: false };
    const old = this.items[i];
    try {
      verify(old.node, next.node);
      if (old.via && next.via) {
        verify(old.via.call, next.via.call);
        verify(old.via.definition, next.via.definition);
      }
      return { checked: true, count, stale: false };
    } catch {
      return { checked: false, count, stale: true, item: old };
    }
  }
  toggle(node, via) {
    const item = choice(node, via), i = this.positions.get(choiceKey(item));
    if (i === void 0) this.items.push(item);
    else if (this.status(node, via).stale) return false;
    else this.items.splice(i, 1);
    this.changed();
    return true;
  }
  move(i, by) {
    if (i < 0 || i >= this.size || i + by < 0 || i + by >= this.size) return;
    const [item] = this.items.splice(i, 1);
    this.items.splice(i + by, 0, item);
    this.changed();
  }
  remove(i) {
    if (this.items[i]) {
      this.items.splice(i, 1);
      this.changed();
    }
  }
  clear() {
    this.items = [];
    this.changed();
  }
  replacement(i, node, catalog) {
    const current = catalog.current(node);
    verify(pin(node), pin(current));
    const next = choice(current), old = this.items[i];
    if (old.via) {
      try {
        verifyArrival(catalog, current, old.via);
        next.via = old.via;
      } catch {
      }
    }
    const conflict = this.positions.get(choiceKey(next));
    if (conflict !== void 0 && conflict !== i) throw Error("已选为第 " + (conflict + 1) + " 步，请选择其他节点。");
    return next;
  }
  replace(i, next) {
    this.items[i] = next;
    this.changed();
  }
  review(catalog) {
    const stack = [];
    let previous;
    return this.items.map((item, i) => {
      let node;
      try {
        node = resolve(catalog, item.node);
        if (item.via) verifyArrival(catalog, node, item.via);
      } catch (e) {
        const error = e instanceof Error ? e.message : String(e);
        stack.length = 0;
        previous = void 0;
        return { item, node: void 0, depth: 0, error, label: error, context: "" };
      }
      const chain = catalog.ancestors(node);
      while (stack.length && (!chain.includes(stack.at(-1)) || !sameRevision(stack.at(-1).entry.ref, node.entry.ref))) stack.pop();
      const depth = stack.length;
      const label2 = relation2(catalog, previous, node, i);
      previous = node;
      stack.push(node);
      return { item, node, depth, error: "", label: label2, context: stepContext(catalog, node) };
    });
  }
};

// src/excerpt-basket.ts
function validPin(p) {
  return p && typeof p.path === "string" && !!p.path && typeof p.id === "string" && /^co-[a-zA-Z0-9-]+$/.test(p.id) && typeof p.url === "string" && parseRef(p.url)?.url === p.url && (p.kind === void 0 || typeof p.kind === "string" && Object.hasOwn(kinds, p.kind)) && (p.target === void 0 || typeof p.target === "string" && !!targetParts(p.target)) && (p.qualified === void 0 || typeof p.qualified === "string");
}
function validChoice(value) {
  const item = value;
  return item && validPin(item.node) && (item.lastTitle === void 0 || typeof item.lastTitle === "string") && (item.via === void 0 || item.via && validPin(item.via.call) && validPin(item.via.definition));
}
function parseDraft(raw) {
  try {
    const data = JSON.parse(raw);
    if (data.version === 1 && Array.isArray(data.items) && data.items.every(validChoice)) return data.items;
  } catch {
  }
}
var ExcerptBasket = class extends Excerpt {
  constructor(app, storage = () => window.localStorage) {
    super();
    this.storage = storage;
    this.listeners = /* @__PURE__ */ new Set();
    this.unread = false;
    this.locked = false;
    this.warning = "";
    this.key = "excerpt-basket:" + noteScope(app, "basket");
    let raw;
    try {
      const store = storage();
      if (!store) throw Error();
      raw = readState(store, this.key);
    } catch {
      this.unread = true;
      this.warning = "未能读取本机草稿，本次选择暂未保存，重启可能丢失。";
      return;
    }
    if (raw == null) return;
    this.loadDraft(parseDraft(raw));
  }
  loadDraft(items) {
    this.unread = false;
    this.conflict = void 0;
    if (items) {
      this.items = items;
      this.reindex();
      this.warning = "";
    } else {
      this.locked = true;
      this.warning = "摘录草稿损坏或版本不支持，已保留原数据。重置后可重新选择。";
    }
  }
  subscribe(update) {
    this.listeners.add(update);
    update();
    return () => {
      this.listeners.delete(update);
    };
  }
  notify() {
    for (const update of this.listeners) update();
  }
  // After a failed read, a working setItem alone is not enough to save safely.
  // A confirmation applies only to the exact draft shown to the user.
  canWrite(store, decision) {
    if (!this.unread) return true;
    const raw = readState(store, this.key);
    if (decision && this.conflict?.raw !== raw) {
      this.conflict = void 0;
      this.warning = "本机草稿已变化，本次修改未保存，请重试保存后再核对。";
      return false;
    }
    if (raw == null) return true;
    const items = parseDraft(raw);
    if (!this.revision || decision === "restore") {
      this.loadDraft(items);
      this.revision++;
      return false;
    }
    if (items?.length === 0 || decision === "overwrite") return true;
    this.conflict = { raw, items };
    const warning = (items ? "本机已有 " + items.length + " 步草稿。" : "本机草稿损坏或版本不支持。") + "已保留原数据，本次修改未保存，重启可能丢失。";
    if (this.warning !== warning) new import_obsidian9.Notice(warning);
    this.warning = warning;
    return false;
  }
  save(decision) {
    if (this.locked) return;
    try {
      const store = this.storage();
      if (!store) throw Error();
      if (this.canWrite(store, decision)) {
        writeState(store, this.key, JSON.stringify({ version: 1, items: this.items }));
        this.unread = false;
        this.conflict = void 0;
        this.warning = "";
      }
    } catch {
      this.conflict = void 0;
      const warning = this.size || !this.revision ? "摘录未保存到本机，重启可能丢失。" : "清空未保存，重启可能恢复旧草稿。";
      if (this.warning !== warning) new import_obsidian9.Notice(warning);
      this.warning = warning;
    }
    this.notify();
  }
  changed() {
    super.changed();
    this.save();
  }
  clear() {
    this.locked = false;
    super.clear();
  }
  toggle(node, via) {
    return !this.locked && super.toggle(node, via);
  }
  dispose() {
    this.listeners.clear();
  }
};
function bindBasket(button5, basket) {
  const badge = button5.createSpan({ cls: "co-basket-count", attr: { "aria-live": "polite" } });
  return basket.subscribe(() => {
    badge.textContent = String(basket.size);
    button5.title = "打开摘录篮 · " + basket.size + " 步" + (basket.warning ? " · " + basket.warning : "");
    button5.setAttribute("aria-label", button5.title);
  });
}
function basketCheck(parent, { basket, open }, node, via) {
  const box = parent.createEl("input", { type: "checkbox", cls: "co-excerpt-check" });
  const update = () => {
    const { checked, count, stale } = basket.status(node, via);
    box.checked = checked;
    parent.closest(".co-flow-step")?.classList.toggle("co-in-basket", checked);
    box.indeterminate = stale;
    const others = count - Number(checked);
    box.title = "摘录 " + node.entry.title + " · L" + node.entry.ref.start + (stale ? " · 来源已变化，打开摘录篮核对" : others ? " · 其他入口已选 " + others + " 次" : "");
    box.setAttribute("aria-label", box.title);
  };
  box.onchange = () => {
    if (!basket.toggle(node, via)) {
      update();
      open(basket.status(node, via).item);
    }
  };
  update();
  return update;
}

// src/flow.ts
function level({ rows, state }) {
  const index = /* @__PURE__ */ new Map();
  const children = /* @__PURE__ */ new Map();
  for (const row of rows) {
    index.set(row.entry.id, row);
    const parent = row.parent ?? "";
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent).push(row.entry);
  }
  let focus = state.focus ?? "";
  if (state.focus === void 0 || !children.has(focus)) {
    focus = "";
    while (true) {
      const list = children.get(focus);
      if (list.length !== 1 || !children.has(list[0].id)) break;
      focus = list[0].id;
    }
  }
  const path = [];
  for (let id = focus; id; id = index.get(id).parent ?? "") path.push(index.get(id).entry);
  const steps = children.get(focus);
  const sortable = steps.length > 1 && steps.every((e) => sameFile(e.ref, steps[0].ref));
  if (sortable && state.byLine) steps.sort((a3, b) => a3.ref.start - b.ref.start);
  return { path: path.reverse(), steps, children, sortable };
}
function renderFlow(body, view, actions) {
  const { path, steps, children, sortable } = level(view);
  const focus = path.at(-1);
  const go = (id) => actions.navigate({ ...view.state, focus: id });
  const control2 = (parent, cls, text, title, run) => {
    const button5 = parent.createEl("button", { cls, text, attr: { type: "button", title, "aria-label": title } });
    button5.onmousedown = (e) => e.preventDefault();
    button5.onclick = (e) => {
      e.stopPropagation();
      run();
    };
    return button5;
  };
  const code = (parent, entry) => {
    const cls = "co-flow-code";
    const read2 = actions.read;
    return read2 ? control2(parent, cls, entry.title, "进入函数阅读 · " + entry.title, () => read2(entry)) : parent.createSpan({ cls, text: entry.title });
  };
  const frame = body.createDiv({ cls: "co-flow-view" });
  const head = frame.createDiv({ cls: "co-flow-head" });
  const selecting = view.state.selecting && actions.excerpt;
  const checks = [];
  const checkbox = (parent, entry) => {
    if (selecting) checks.push(basketCheck(parent, selecting, { path: selecting.path, entry }));
  };
  const trail = head.createEl("nav", { cls: "co-flow-path", attr: { "aria-label": "流程路径" } });
  const crumb = (id, text, title) => {
    const back = control2(trail, "co-flow-crumb", text, "返回 " + title, () => go(id));
    back.dataset.crumb = id;
    (0, import_obsidian10.setIcon)(trail.createSpan({ attr: { "aria-hidden": "true" } }), "chevron-right");
  };
  if (focus && (selecting || children.get("").length > 1)) crumb("", "顶层", "顶层");
  for (const [i, e] of path.slice(0, -1).entries()) {
    const text = e.kind === "call" && e.title === path[i + 1].title ? "调用 " + label(e.ref) : e.title;
    crumb(e.id, text, e.title + " · " + label(e.ref));
  }
  if (focus && selecting) checkbox(trail, focus);
  if (focus) code(trail, focus).setAttribute("aria-current", "location");
  else trail.createSpan({ text: "顶层" });
  const meta = head.createDiv({ cls: "co-flow-meta" });
  meta.createSpan({ text: steps.length + " 项" });
  const byLine = sortable && !!view.state.byLine;
  if (sortable) {
    const order = control2(
      meta,
      "co-flow-order",
      byLine ? "源码行号" : "笔记顺序",
      byLine ? "恢复笔记顺序" : "临时按源码行号排列",
      () => actions.navigate({ ...view.state, focus: focus?.id ?? "", byLine: !byLine })
    );
    (0, import_obsidian10.setIcon)(order.createSpan(), "arrow-up-down");
  } else meta.createSpan({ text: "笔记顺序" });
  if (actions.excerpt) {
    const toggle2 = control2(
      meta,
      "co-flow-select",
      selecting ? "收起选择" : "选择步骤",
      selecting ? "收起并保留选择" : "将节点加入摘录篮",
      () => actions.navigate({ ...view.state, selecting: !selecting })
    );
    toggle2.setAttribute("aria-pressed", String(!!selecting));
  }
  if (focus?.note) actions.markdown(head.createDiv({ cls: "co-flow-intro" }), focus.note);
  const list = frame.createEl("ol", { cls: "co-flow-list", attr: { "aria-label": "本层节点" } });
  for (const [i, entry] of steps.entries()) {
    const row = list.createEl("li", { cls: "co-flow-step" });
    row.dataset.step = entry.id;
    const number = row.createSpan({ cls: "co-flow-number", text: selecting ? "" : String(i + 1) });
    if (selecting) {
      number.addClass("co-selecting");
      checkbox(number, entry);
    } else number.setAttribute("aria-hidden", "true");
    if (entry.kind) {
      row.dataset.kind = entry.kind;
      number.title = kinds[entry.kind].label;
    }
    const main = row.createDiv({ cls: entry.note ? "co-flow-main" : "co-flow-main co-flow-title-only" });
    if (entry.kind && entry.kind !== "block") {
      main.createSpan({ cls: "co-flow-kind", text: entry.kind === "call" ? "调用" : entry.kind === "function" ? "定义" : kinds[entry.kind].label });
    }
    if (entry.note) actions.markdown(main.createDiv({ cls: "co-flow-summary" }), entry.note);
    code(entry.note ? row : main, entry);
    const count = children.get(entry.id)?.length;
    if (count) {
      const next = control2(row, "co-flow-next", count + " 项", "查看子流程 · " + entry.title, () => go(entry.id));
      (0, import_obsidian10.setIcon)(next.createSpan(), "chevron-right");
    }
    const ref = row.createEl("a", { cls: "co-flow-ref", text: label(entry.ref), attr: {
      href: entry.ref.url,
      target: "_blank",
      rel: "noopener noreferrer",
      title: entry.ref.path + " · 在 GitHub 打开"
    } });
    if (entry.ref.repo.startsWith("local:")) {
      ref.title = "在编辑器中打开";
      ref.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        actions.openEditor?.(editorRange(entry));
      };
    } else ref.onclick = (e) => e.stopPropagation();
  }
  if (selecting) return selecting.basket.subscribe(() => checks.forEach((update) => update()));
}

// src/outline.ts
var import_obsidian14 = require("obsidian");

// src/annotation-window.ts
var import_obsidian11 = require("obsidian");
var ANNOTATION_VIEW = "code-outline-annotation";
var opening = /* @__PURE__ */ new WeakMap();
function annotationContent(panel, entry, render, line) {
  const section = (cls, text) => {
    const part = panel.createDiv({ cls });
    if (render) render.markdown(part, text);
    else part.textContent = text;
  };
  if (entry.note) section("co-annotation-brief", entry.note);
  if (entry.detail) section("co-annotation-detail", accessDetail(entry.detail));
  if (entry.lineNotes.size) {
    const list = panel.createDiv({ cls: "co-annotation-lines" });
    for (const [n, note2] of [...entry.lineNotes].sort(([a3], [b]) => a3 - b)) {
      const row = list.createDiv();
      if (n === line) row.classList.add("is-current");
      row.createSpan({ text: "L" + n });
      row.createSpan({ text: note2 });
    }
  }
  if (entry.target) return panel.createDiv({ cls: "co-annotation-link", text: "关联定义 · " + entry.target });
  if (!entry.note && !entry.detail && !entry.lineNotes.size && !entry.target)
    panel.createDiv({ cls: "co-annotation-link", text: entry.ref.path + " · " + entry.ref.sha.slice(0, 8) });
}
function annotationButton(host, app, path, entry, line, close) {
  const title = "在独立窗口打开注释";
  const button5 = host.createEl("button", { type: "button", cls: "co-annotation-popout", attr: { title, "aria-label": title + " · " + entry.title } });
  (0, import_obsidian11.setIcon)(button5, "external-link");
  button5.onclick = async (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (button5.disabled) return;
    button5.disabled = true;
    let leaf;
    try {
      leaf = app.workspace.openPopoutLeaf({ size: { width: 840, height: 760 } });
      opening.set(leaf, entry);
      await leaf.setViewState({ type: ANNOTATION_VIEW, active: true, state: { path, id: entry.id, line } });
      close?.();
    } catch (error) {
      leaf?.detach();
      new import_obsidian11.Notice("无法打开注释窗口：" + String(error));
    } finally {
      if (leaf) opening.delete(leaf);
      button5.disabled = false;
    }
  };
  return button5;
}
function annotationView(leaf) {
  return new class extends import_obsidian11.ItemView {
    constructor() {
      super(...arguments);
      this.caption = "注释";
    }
    getViewType() {
      return ANNOTATION_VIEW;
    }
    getDisplayText() {
      return this.caption;
    }
    getIcon() {
      return "message-square-text";
    }
    getState() {
      return this.location ? { ...this.location } : {};
    }
    async setState({ path, id, line }) {
      this.release?.();
      this.release = void 0;
      this.caption = "注释";
      this.contentEl.empty();
      const location3 = this.location = { path, id, line };
      let entry = opening.get(leaf);
      if (!entry) {
        const file = path && this.app.vault.getFileByPath(path);
        if (file) {
          const text = await this.app.vault.cachedRead(file).catch(() => "");
          if (this.location !== location3) return;
          const matches = parseEntries(text).filter((e) => e.id === id);
          if (matches.length === 1) entry = matches[0];
        }
      }
      if (!entry) {
        this.contentEl.createDiv({ text: "无法定位原注释，请从阅读器重新打开。" });
        return;
      }
      this.caption = entry.title + " · 注释";
      const panel = this.contentEl.createDiv({ cls: "co-annotation-window" });
      panel.createEl("h2", { text: entry.title });
      const info = panel.createDiv({ cls: "co-annotation-origin" });
      info.createSpan({ text: entry.ref.path + " · " + label(entry.ref) });
      if (entry.status) styleStatus(info.createSpan(), entry.status);
      const render = noteRenderer(this.app, path);
      this.release = render.unload;
      annotationContent(panel, entry, render, line);
    }
    async onClose() {
      this.location = void 0;
      this.release?.();
    }
  }(leaf);
}

// src/annotation-display.ts
function initialMode(host) {
  try {
    return readState(host.ownerDocument.defaultView?.localStorage, "annotation-mode") === "simple" ? "simple" : "detailed";
  } catch {
    return "detailed";
  }
}
function modeSwitch(actions, code, mode, onChange) {
  const group = actions.createDiv({ cls: "co-annotation-mode", attr: { role: "group", "aria-label": "注释显示模式" } });
  const buttons = /* @__PURE__ */ new Map();
  const update = (value) => {
    code.dataset.annotationMode = value;
    buttons.forEach((b, k) => b.setAttribute("aria-pressed", String(k === value)));
  };
  for (const [id, text] of [["simple", "简洁"], ["detailed", "详细"]]) {
    const b = group.createEl("button", { type: "button", text });
    buttons.set(id, b);
    b.onclick = (event) => {
      event.stopPropagation();
      if (code.dataset.annotationMode === id) return;
      const mark = bookmark(code, "");
      update(id);
      onChange(id);
      restorePosition(code, mark);
      try {
        writeState(code.ownerDocument.defaultView?.localStorage, "annotation-mode", id);
      } catch {
      }
    };
  }
  update(mode);
  return group;
}
function initialRanges(host) {
  try {
    return readState(host.ownerDocument.defaultView?.localStorage, "show-ranges") === "true";
  } catch {
    return false;
  }
}
function drawBrackets(children, rows) {
  const ends = [0, 0, 0];
  const ordered = [...children].sort((a3, b) => a3.ref.start - b.ref.start || b.ref.end - a3.ref.end);
  for (const { ref, style } of ordered) {
    const lane = ends.findIndex((end2) => end2 < ref.start);
    if (lane < 0) continue;
    ends[lane] = ref.end;
    for (let n = ref.start; n <= ref.end; n++) {
      const number = rows.get(n)?.querySelector(".co-preview-number");
      if (!number) continue;
      const rail = number.createSpan({ cls: "co-range-bracket", attr: { "aria-hidden": "true" } });
      rail.dataset.color = style.color;
      rail.style.setProperty("--co-lane", String(lane));
      if (n === ref.start) rail.addClass("co-range-start");
      if (n === ref.end) rail.addClass("co-range-end");
    }
  }
}
function rangeSwitch(actions, code, children, rows, marked, enabled, onChange) {
  const button5 = actions.createEl("button", { type: "button", cls: "co-toggle-ranges", text: "代码范围" });
  button5.title = "常显所有节点的代码范围";
  let drawn = false;
  const update = () => {
    button5.setAttribute("aria-pressed", String(enabled));
    code.classList.toggle("co-show-ranges", enabled);
    if (!enabled && !drawn) return;
    if (!drawn) {
      drawBrackets(children, rows);
      drawn = true;
    }
    for (const [line, color] of marked) {
      const row = rows.get(line);
      if (!row) continue;
      if (enabled) row.dataset.color = color;
      else delete row.dataset.color;
    }
  };
  button5.onclick = (event) => {
    event.stopPropagation();
    const mark = bookmark(code, "");
    enabled = !enabled;
    update();
    onChange(enabled);
    restorePosition(code, mark);
    try {
      writeState(code.ownerDocument.defaultView?.localStorage, "show-ranges", String(enabled));
    } catch {
    }
  };
  update();
}
function annotationHover(root, code, tools, rows, tree, renderer) {
  const doc = root.ownerDocument;
  const entries = new Map(tools.children.map((e) => [e.id, e]));
  const trigger = (node) => {
    const el = node;
    if (!el?.closest || el.closest(".co-embedded-actions,button.co-embedded-status,.co-call-target,.co-embedded-note a")) return null;
    return el.closest(".co-embedded,.co-line-note-text,.co-track");
  };
  let card, anchor;
  let timer;
  let release, observer;
  const highlighted = [];
  const previewFold = (target, entry) => {
    const toggle2 = target.querySelector(".co-embedded-title");
    if (!toggle2) return;
    const { start: start2, end: end2 } = entry.ref;
    const expanded2 = toggle2.getAttribute("aria-expanded") === "true";
    const last = expanded2 ? end2 : start2;
    for (let n = start2; n <= last; n++) {
      const row = rows.get(n);
      if (!row || row.hidden) continue;
      highlighted.push({ row, color: row.dataset.color });
      row.dataset.color = entry.style.color;
      row.classList.add("co-fold-preview");
    }
    highlighted[0]?.row.classList.add("co-fold-start");
    highlighted[highlighted.length - 1]?.row.classList.add("co-fold-end");
    target.classList.add("co-fold-anchor");
    tree?.highlight(entry.id);
    return expanded2 ? "点击折叠" : "点击展开";
  };
  const close = () => {
    window.clearTimeout(timer);
    for (const { row, color } of highlighted) {
      row.classList.remove("co-fold-preview", "co-fold-start", "co-fold-end");
      if (color === void 0) delete row.dataset.color;
      else row.dataset.color = color;
    }
    highlighted.length = 0;
    anchor?.classList.remove("co-fold-anchor");
    tree?.highlight();
    observer?.disconnect();
    observer = void 0;
    release?.();
    release = void 0;
    card?.remove();
    card = void 0;
    anchor = void 0;
    doc.removeEventListener("keydown", escape, true);
  };
  function escape(e) {
    if (e.key === "Escape" && !e.isComposing) {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  }
  const leave = () => {
    if (!card) return close();
    window.clearTimeout(timer);
    timer = window.setTimeout(close, 180);
  };
  const show = (target, entry, action) => {
    if (!target.isConnected || target.closest("[hidden]")) return close();
    const panel = card = root.createDiv({ cls: "co-annotation-card", attr: { role: "group", "aria-description": "注释详情" } });
    panel.dataset.color = entry.style.color;
    const render = renderer?.();
    release = render?.unload;
    const line = Number(target.closest("[data-line]")?.dataset.line) || void 0;
    const linked = entries.get(entry.id);
    const section = (item, content, current) => {
      const part = panel.createDiv({ cls: "co-annotation-section" });
      part.dataset.color = item.style.color;
      const meta = part.createDiv({ cls: "co-annotation-meta" });
      meta.createSpan({ text: item !== entry ? "函数定义" : item.kind ? kinds[item.kind].label : "普通节点" });
      meta.createSpan({ text: label(item.ref) });
      if (item === entry && action) meta.createSpan({ text: action });
      if (item.status) styleStatus(meta.createSpan(), item.status);
      if (item === entry && tree && linked) {
        meta.createSpan({ text: "第 " + linked.ancestors.length + " 层" });
        if (linked.ancestors.length > 1) part.createDiv({ cls: "co-annotation-path", text: linked.rangePath });
      }
      if (content?.app) {
        const open = annotationButton(meta, content.app, content.sourcePath, item, current, () => {
          if (card === panel) close();
        });
        open.createSpan({ text: "独立窗口" });
      }
      if ((item !== entry || item.target) && item.title.trim() && item.title !== label(item.ref))
        part.createDiv({ cls: "co-annotation-name", text: item.title });
      if (!sameFile(item.ref, entry.ref) && (item.note || item.detail || item.lineNotes.size))
        part.createDiv({ cls: "co-annotation-path", text: item.ref.path });
      return annotationContent(part, item, content, current);
    };
    const link = section(entry, render, line);
    if (linked) withDefinition(linked, tools, (definition2, sourcePath) => {
      if (card !== panel) return;
      link?.remove();
      const content = sourcePath ? noteRenderer(render?.app, sourcePath) : render;
      if (content !== render) release = () => {
        render?.unload();
        content?.unload();
      };
      section(definition2, content);
    });
    panel.onmouseenter = () => window.clearTimeout(timer);
    panel.onmouseleave = leave;
    panel.addEventListener("focusin", () => window.clearTimeout(timer));
    panel.addEventListener("focusout", leave);
    panel.tabIndex = 0;
    let topLayer = false;
    if (typeof panel.showPopover === "function") {
      panel.setAttribute("popover", "manual");
      try {
        panel.showPopover();
        topLayer = true;
      } catch {
        panel.removeAttribute("popover");
      }
    }
    const position = () => {
      if (!panel.isConnected) return;
      const rect = target.getBoundingClientRect();
      const box = root.getBoundingClientRect();
      const left = topLayer ? 0 : box.left, top = topLayer ? 0 : box.top;
      const width2 = topLayer ? doc.documentElement.clientWidth : box.width;
      const height = topLayer ? doc.documentElement.clientHeight : box.height;
      const below = height - rect.bottom + top, above = rect.top - top;
      const down = below >= Math.min(340, panel.scrollHeight + 12) || below >= above;
      panel.style.maxHeight = Math.max(72, Math.min(410, (down ? below : above) - 14)) + "px";
      panel.style.left = Math.max(6, Math.min(rect.left - left, width2 - panel.offsetWidth - 8)) + "px";
      panel.style.top = Math.max(4, down ? rect.bottom - top + 5 : rect.top - top - panel.offsetHeight - 5) + "px";
    };
    position();
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(position);
      observer.observe(panel);
    }
  };
  const enter = (event) => {
    const target = trigger(event.target);
    if (!target) return;
    if (anchor === target) {
      if (card) window.clearTimeout(timer);
      if (card || event.type !== "focusin") return;
    }
    close();
    const owner = target.closest(".co-embedded,.co-line-note,.co-track");
    const id = owner?.dataset.node || owner?.dataset.owner || "";
    const entry = id === tools.entry.id ? tools.entry : entries.get(id);
    if (!entry) return;
    anchor = target;
    const action = previewFold(target, entry);
    doc.addEventListener("keydown", escape, true);
    if (event.type === "focusin") show(target, entry, action);
    else timer = window.setTimeout(() => show(target, entry, action), 240);
  };
  const exit = (event) => {
    const target = trigger(event.target);
    const next = event.relatedTarget;
    if (target && target !== trigger(next)) leave();
  };
  code.addEventListener("mouseover", enter);
  code.addEventListener("mouseout", exit);
  code.addEventListener("focusin", enter);
  code.addEventListener("focusout", exit);
  code.addEventListener("scroll", close);
  root.addEventListener("click", closeOnAction, true);
  function closeOnAction(e) {
    if (!card?.contains(e.target)) close();
  }
  return () => {
    close();
    tree?.dispose();
    root.removeEventListener("click", closeOnAction, true);
    code.removeEventListener("mouseover", enter);
    code.removeEventListener("mouseout", exit);
    code.removeEventListener("focusin", enter);
    code.removeEventListener("focusout", exit);
    code.removeEventListener("scroll", close);
  };
}

// src/navigation.ts
var import_obsidian12 = require("obsidian");
function navigation({ rows, ref, lines, code, actions, folded, refresh, select, selected, onJump }) {
  const doc = code.ownerDocument;
  let focus = ref.start, hits = [], current = -1, revealed = false;
  let syntax;
  const scan = () => syntax ?? (syntax = scanSource(lines, ref.path));
  const isC = supportsStructure(ref.path);
  const tools = createDiv();
  tools.className = "co-search";
  tools.hidden = true;
  code.before(tools);
  const icon = (parent, name2, title, act) => {
    const button5 = parent.createEl("button", { type: "button", cls: "co-preview-icon", attr: { title, "aria-label": title } });
    (0, import_obsidian12.setIcon)(button5, name2);
    button5.onclick = act;
    return button5;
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
        const fragment = createFragment();
        let last = 0;
        for (const { hit, i } of group) {
          const a3 = Math.max(0, hit.col - offset), b = Math.min(text.length, hit.col + hit.size - offset);
          if (b <= a3) continue;
          fragment.append(text.slice(last, a3));
          const mark = createEl("mark");
          mark.className = "co-match";
          mark.dataset.match = String(i);
          mark.textContent = text.slice(a3, b);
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
  function highlight2(line, end2) {
    code.querySelectorAll(".co-target").forEach((el) => el.classList.remove("co-target"));
    for (let n = line; n <= Math.min(end2, ref.end); n++) rows.get(n)?.classList.add("co-target");
  }
  function jump(line, end2 = line, record = true) {
    const row = rows.get(line);
    if (!row) {
      new import_obsidian12.Notice("行号超出当前函数范围");
      return;
    }
    if (record) onJump?.(line);
    focus = line;
    if (row.hidden || row.classList.contains("co-folded-code")) {
      revealed = true;
      refresh?.(true);
    }
    highlight2(line, end2);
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
  function find(word = false, at2) {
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
      if (at2) current = hits.findIndex((h) => h.line === at2.line && h.col === at2.col) - 1;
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
    const line = Number(cell.closest(".co-preview-row")?.dataset.line);
    if (!rows.has(line)) return;
    const caret = doc.caretPositionFromPoint?.(e.clientX, e.clientY);
    const prefix3 = doc.createRange();
    prefix3.selectNodeContents(cell);
    if (caret && cell.contains(caret.offsetNode)) prefix3.setEnd(caret.offsetNode, caret.offset);
    else prefix3.collapse(true);
    return { line, col: prefix3.toString().length };
  }
  code.onclick = (e) => {
    const at2 = point(e);
    if (!at2) return;
    focus = at2.line;
    if (!isC) return;
    const pair = scan().pairAt(focus, at2.col) || scan().pairAt(focus, at2.col - 1);
    if (pair) {
      close();
      paint([pair.open, pair.close].map((p) => ({ line: p.line, col: p.column, size: 1 })));
      count.textContent = "L" + pair.open.line + " ↔ L" + pair.close.line;
      tools.hidden = false;
    }
  };
  code.ondblclick = (e) => {
    const at2 = point(e);
    if (!at2) return;
    const word = Array.from(lines[at2.line - 1].matchAll(/[A-Za-z_]\w*/g)).find((m) => m.index <= at2.col && m.index + m[0].length >= at2.col);
    if (!word) return;
    input.value = word[0];
    tools.hidden = false;
    find(true, { line: at2.line, col: word.index, size: word[0].length });
  };
  if (isC) icon(actions, "braces", "选择代码块，再点扩大", () => {
    const range = selected(), first = range?.start ?? focus, last = range?.end ?? focus;
    const block = scan().blockAt(first, last, !!range);
    if (!block || block.start < ref.start || block.close.line > ref.end) {
      new import_obsidian12.Notice("没有可确认的更大代码块，请手动选行。");
      return;
    }
    select(block.start, block.close.line);
  });
  function restoreFocus(line) {
    const row = rows.get(line);
    if (!row || line === focus) return;
    focus = line;
    if (!row.classList.contains("co-target")) highlight2(line, line);
  }
  return { jump, highlight: highlight2, line: () => focus, restoreFocus, restore: close, folds: () => [...folded] };
}

// src/annotation-tree.ts
var maxLevels = 4;
function annotationTree(code, children, headers) {
  const levels = children.reduce((max, e) => Math.max(max, Math.min(e.ancestors.length, maxLevels)), 1);
  if (levels === 1) return;
  code.classList.add("co-branching");
  code.style.setProperty("--co-levels", String(levels));
  const entries = new Map(children.map((e) => [e.id, e]));
  const chips = /* @__PURE__ */ new Map();
  const direct = /* @__PURE__ */ new Map();
  const links = [];
  for (const entry of children) {
    const chip = headers.get(entry.id).parentElement;
    const depth = entry.ancestors.length;
    chips.set(entry.id, chip);
    chip.dataset.depth = String(depth);
    const rail = chip.createSpan({ cls: "co-branch", attr: { "aria-hidden": "true" } });
    rail.style.setProperty("--co-level", String(Math.min(maxLevels, depth)));
    const parentId = entry.ancestors[depth - 1];
    const parent = headers.get(parentId)?.parentElement;
    if (!parent) continue;
    const siblings = direct.get(parentId) || [];
    siblings.push(chip);
    direct.set(parentId, siblings);
    const line = rail.createSpan({ cls: "co-branch-link" });
    line.dataset.parent = parentId;
    if (depth > maxLevels) line.classList.add("co-branch-deep");
    links.push({ parent, child: chip, line });
  }
  function layout() {
    if (code.classList.contains("co-hide-annotations")) return;
    const centers = /* @__PURE__ */ new Map();
    for (const chip of chips.values()) {
      if (chip.hidden) continue;
      const rect = chip.getBoundingClientRect();
      centers.set(chip, rect.top + rect.height / 2);
    }
    for (const { parent, child, line } of links) {
      const from = centers.get(parent), to = centers.get(child);
      line.hidden = from === void 0 || to === void 0;
      if (from === void 0 || to === void 0) continue;
      line.classList.toggle("co-branch-reverse", from > to);
      line.style.height = Math.abs(to - from) + "px";
    }
  }
  const Observer = code.ownerDocument.defaultView?.ResizeObserver;
  const observer = Observer && new Observer(layout);
  if (observer) {
    observer.observe(code);
    for (const chip of chips.values()) observer.observe(chip);
    for (const el of code.querySelectorAll(".co-annotations,.co-selection,.co-line-note")) observer.observe(el);
  }
  const marked = [];
  function highlight2(id) {
    for (const chip of marked) chip.classList.remove("co-branch-ancestor", "co-branch-child");
    marked.length = 0;
    const entry = id && entries.get(id);
    if (!entry) return;
    for (const ancestor of entry.ancestors) {
      const chip = chips.get(ancestor);
      if (chip) {
        chip.classList.add("co-branch-ancestor");
        marked.push(chip);
      }
    }
    for (const chip of direct.get(entry.id) || []) {
      chip.classList.add("co-branch-child");
      marked.push(chip);
    }
  }
  return { layout, highlight: highlight2, dispose: () => observer?.disconnect() };
}

// node_modules/marked/lib/marked.esm.js
function fe() {
  return { async: false, breaks: false, extensions: null, gfm: true, hooks: null, pedantic: false, renderer: null, silent: false, tokenizer: null, walkTokens: null };
}
var j = fe();
function Ue(a3) {
  j = a3;
}
var ge = { exec: () => null };
function le(a3) {
  let e = [];
  return (n) => {
    let t = Math.max(0, Math.min(3, n - 1)), s = e[t];
    return s || (s = a3(t), e[t] = s), s;
  };
}
var Ot = /(^|[^\[])\^/g;
function g(a3, e = "") {
  let n = typeof a3 == "string" ? a3 : a3.source, t = { replace: (s, r) => {
    let i = typeof r == "string" ? r : r.source;
    return i = i.replace(Ot, "$1"), n = n.replace(s, i), t;
  }, getRegex: () => new RegExp(n, e) };
  return t;
}
var Ke = ((a3 = "") => {
  try {
    return !!new RegExp("(?<=1)(?<!1)" + a3);
  } catch {
    return false;
  }
})();
var Tt = /(?!-[ \t])(?:\|[ \t]*)?:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*(?:\|[ \t]*)?/;
var wt = g(/^ *([^\n ].*)\n {0,3}(delimiter)/).replace("delimiter", Tt).getRegex();
var Qe = /\[[\t\fxX\p{Z}]\]/u;
var Pt = { codeRemoveIndent: /^(?: {0,3}\t| {1,4})/gm, listInterruptsParagraph: /^ {0,3}(?:[*+-]|0{0,8}1[.)])[ \t]+[^ \t\n]/, indentCodeCompensation: /^( {1,3})(?:`{3}|~{3})/, beginningSpace: /^[ \t]{1,3}/, endingHash: /#$/, startingSpaceChar: /^ /, endingSpaceChar: / $/, endingSpaceTabChar: /[ \t]$/, nonSpaceChar: /[^ ]/, newLineCharGlobal: /\n/g, tabCharGlobal: /\t/g, leadingSpaceTab: /^[ \t]+/, leadingSpaceTabGlobal: /^[ \t]+/gm, multipleSpaceGlobal: /\s+/g, multipleSpaceTabGlobal: /[ \t\r\n]+/g, blankLine: /^[ \t]*$/, doubleBlankLine: /\n[ \t]*\n[ \t]*$/, textIndentedContinuation: /^(?:\n(?: {4}| {0,3}\t)[ \t]*[^ \t\n][^\n]*)+/, blockquoteStart: /^ {0,3}>/, blockquoteSetextReplace: /\n {0,3}((?:=+|-+)[ \t]*)(?=\n|$)/g, blockquoteSetextReplace2: /^ {0,3}>[ \t]?/gm, blockquoteMarkerWhitespace: /^( {0,3}>)(\t[ \t]*)/gm, blockquoteFenceOpen: /^ {0,3}(`{3,}(?=[^`]*$)|~{3,})/, blockquoteFenceClose: /^ {0,3}(`{3,}|~{3,})[ \t]*$/, blockquoteListItemStart: /^ {0,3}(?:[*+-]|\d{1,9}[.)])(?:[ \t]|$)/, nestedBlockMarker: /^ {0,3}(?:(?:[*+-]|\d{1,9}[.)])(?: |$)|> ?)/, listSetextUnderline: /^ {0,3}(?:=+|-+)[ \t]*$/, setextContinuationIndent: /\n[ \t]+/g, listReplaceNesting: /^ {1,4}(?=( {4})*[^ ])/g, listIsTask: g(/^marker[ \t]+\S/, "u").replace("marker", Qe).getRegex(), listReplaceTask: g(/^marker[ \t]+/, "u").replace("marker", Qe).getRegex(), listTaskCheckbox: Qe, anyLine: /\n.*\n/, hrefBrackets: /^<(.*)>$/, tableHeader: g(/^header(?:\n|$)/).replace("header", wt).getRegex(), tableDelimiter: /[:|]/, tableDelimiterRow: g(/^(?=[- \t]*[:|])[ \t]*delimiter$/).replace("delimiter", Tt).getRegex(), tableContent: /[^ \t\r\n]/, tableRowBlankLine: /\n[ \t]*$/, tableAlignChars: /^\||\|[ \t]*$/g, tableAlignRight: /^[ \t]*-+:[ \t]*$/, tableAlignCenter: /^[ \t]*:-+:[ \t]*$/, tableAlignLeft: /^[ \t]*:-+[ \t]*$/, startATag: /^<a /i, endATag: /^<\/a>/i, startPreScriptTag: /^<(pre|code|kbd|script)(\s|>)/i, endPreScriptTag: /^<\/(pre|code|kbd|script)(\s|>)/i, startAngleBracket: /^</, endAngleBracket: />$/, pedanticHrefTitle: /^([^'"]*[^\s])\s+(['"])(.*)\2/, unicodeAlphaNumeric: /[\p{L}\p{N}\p{M}\p{Cf}]/u, numericCharacterReference: /&#(?:(\d{1,7})|[Xx]([A-Fa-f0-9]{1,6}));/, numericCharacterReferenceOrAmpersand: /&#(?:(\d{1,7})|[Xx]([A-Fa-f0-9]{1,6}));|&(?!(#\d{1,7}|#[Xx][a-fA-F0-9]{1,6}|\w+);)/g, escapeTest: /[&<>"']/, escapeReplace: /[&<>"']/g, escapeTestNoEncode: /[<>"']|&(?!(#\d{1,7}|#[Xx][a-fA-F0-9]{1,6}|\w+);)/, escapeReplaceNoEncode: /[<>"']|&(?!(#\d{1,7}|#[Xx][a-fA-F0-9]{1,6}|\w+);)/g, caret: Ot, percentDecode: /%25/g, findPipe: /\|/g, splitPipe: / \|/, slashPipe: /\\\|/g, carriageReturn: /\r\n|\r/g, spaceLine: /^ +$/gm, notSpaceStart: /^\S*/, endingNewline: /\n$/, listItemRegex: (a3) => new RegExp(`^( {0,3}${a3})((?:[	 ][^\\n]*)?(?:\\n|$))`), nextBulletRegex: le((a3) => new RegExp(`^ {0,${a3}}(?:[*+-]|\\d{1,9}[.)])((?:[ 	][^\\n]*)?(?:\\n|$))`)), hrRegex: le((a3) => new RegExp(`^ {0,${a3}}((?:-[ 	]*){3,}|(?:_[ 	]*){3,}|(?:\\*[ 	]*){3,})(?:\\n+|$)`)), fencesBeginRegex: le((a3) => new RegExp(`^ {0,${a3}}(?:\`{3,}(?=[^\`\\n]*(?:\\n|$))|~~~)`)), headingBeginRegex: le((a3) => new RegExp(`^ {0,${a3}}#{1,6}(?:[ \\t\\n]|$)`)), pedanticHeadingBeginRegex: le((a3) => new RegExp(`^ {0,${a3}}#`)), htmlBeginRegex: le((a3) => new RegExp(`^ {0,${a3}}(?:</?(?:${Ve})(?:[ \\t]+|\\n|$|/?>)|<(?:(?:script|pre|style|textarea)(?:[\\s>]|$)|!--)|<\\?|<![A-Za-z]|<!\\[CDATA\\[)`, "i")), blockquoteBeginRegex: le((a3) => new RegExp(`^ {0,${a3}}>`)), nestedContainerMarkers: /^(?: {0,3}(?:(?:[*+-]|\d{1,9}[.)])[ \t]+|>[ \t]?))+/, listTextInterrupt: /^(?:[><]|#{1,6}(?:[ \t]|$)|```|~~~|(?:[*+-]|\d{1,9}[.)])(?:[ \t]|$)|(?:=+|-+)[ \t]*$|(?:[-*_][ \t]*){3,}$)|\|/ };
var on = /^(?:[ \t]*(?:\n|$))+/;
var an = /^((?: {4}| {0,3}\t)[^\n]+(?:\n(?:[ \t]*(?:\n|$))*)?)+/;
var ln = /^ {0,3}(`{3,}(?=[^`\n]*(?:\n|$))|~{3,})([^\n]*)(?:\n|$)(?:|([\s\S]*?)(?:\n|$))(?: {0,3}(?:(?=`)\1`*|(?=~)\1~*)[ \t]*(?=\n|$)|$)/;
var Le = /^ {0,3}((?:-[\t ]*){3,}|(?:_[ \t]*){3,}|(?:\*[ \t]*){3,})(?:\n+|$)/;
var un = /^ {0,3}(#{1,6})(?=[ \t\n]|$)(.*)(?:\n+|$)/;
var ue = / {0,3}#{1,6}(?:[ \t\n]|$)/;
var yt = / {0,3}(?:[*+-]|\d{1,9}[.)])/;
var Ve = "address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|meta|nav|noframes|ol|optgroup|option|p|param|search|section|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul";
var Je = g(" {0,3}(?:</?(?:tag)(?:[ \\t]+|\\n|/?>)|<(?:(?:script|pre|style|textarea)(?:[\\s>]|$)|!--)|<\\?|<![A-Za-z]|<!\\[CDATA\\[)").replace("tag", Ve).getRegex();
var St = /^(?!bull |blockCode|fences|blockquote|heading|html)((?:.|\n(?![ \t]*\n|listInterrupt|fences|blockquote|heading|hr|html))+?)\n {0,3}(=+|-+)[ \t]*(?:\n+|$)/;
var Re = (a3, e, n = Pt.listInterruptsParagraph) => g(a3).replace("listInterrupt", n).replace(/bull/g, yt).replace(/blockCode/g, /(?: {4}| {0,3}\t)/).replace(/fences/g, / {0,3}(?:`{3,}(?=[^`\n]*(?:\n|$))|~{3,})/).replace(/blockquote/g, / {0,3}>/).replace(/heading/g, e).replace(/hr/g, / {0,3}(?:(?:-[\t ]*){3,}|(?:_[ \t]*){3,}|(?:\*[ \t]*){3,})(?:\n+|$)/).replace(/html/g, Je).getRegex();
var xt = Re(St, ue);
var cn = /^(?:bull |blockCode)/;
var pn = /^(?:[ \t]*(?:\n|$)|listInterrupt|fences|blockquote|heading|hr|html)/;
var hn = /\n(?:[ \t]*\n|listInterrupt|fences|blockquote|heading|hr|html)/;
var O = { ...Pt, lheadingStartBlocker: Re(cn, ue), lheadingLineInterrupt: Re(pn, ue), lheadingContInterrupt: Re(hn, ue) };
var Ct = /^([^\n]+(?:\n(?!hr|heading|lheading|blockquote|fences|list|html|table|[ \t]+\n)[^\n]+)*)/;
var dn = /^[^\n]+/;
var Ye = /(?!\s*\])(?:\\[\s\S]|[^\[\]\\\n]|\n(?![ \t]*\n))+/;
var fn = g(/^ {0,3}\[(label)\]: *(?:\n[ \t]*)?([^<\s][^\s]*|<(?:\\.|[^\n<>\\])*>)(?:(?: +(?:\n[ \t]*)?| *\n[ \t]*)(title))? *(?:\n+|$)/).replace("label", Ye).replace("title", /(?:"(?:\\[^\n]|\\(?=\n)|[^"\\\n]|\n(?![ \t]*\n))*"|'(?:\\[^\n]|\\(?=\n)|[^'\\\n]|\n(?![ \t]*\n))*'|\((?:\\[^\n]|\\(?=\n)|[^()\\\n]|\n(?![ \t]*\n))*\))/).getRegex();
var gn = g(/^(bull)([ \t][^\n]*?)?(?:\n|$)/).replace(/bull/g, yt).getRegex();
var et = /<!--(?:-?>|[\s\S]*?(?:-->|$))/;
var kn = g("^ {0,3}(?:<(script|pre|style|textarea)(?:[\\s>]|$)[\\s\\S]*?(?:</(?:script|pre|style|textarea)>[^\\n]*\\n*|$)|comment[^\\n]*(\\n+|$)|<(?=\\?)[\\s\\S]*?(?:\\?>[^\\n]*\\n*|$)|<![A-Z][\\s\\S]*?(?:>[^\\n]*\\n*|$)|<!\\[CDATA\\[[\\s\\S]*?(?:\\]\\]>[^\\n]*\\n*|$)|</?(tag)(?:[ \\t]+|\\n|/?>|$)[\\s\\S]*?(?:(?:\\n[ 	]*)+\\n|$)|<(?!(?:script|pre|style|textarea)(?![a-z0-9-]))([a-z][a-z0-9-]*)(?:attribute)*?[ \\t]*/?>(?=[ \\t]*(?:\\n|$))[\\s\\S]*?(?:(?:\\n[ 	]*)+\\n|$)|</[a-z][a-z0-9-]*[ \\t]*>(?=[ \\t]*(?:\\n|$))[\\s\\S]*?(?:(?:\\n[ 	]*)+\\n|$))", "i").replace("comment", et).replace("tag", Ve).replace("attribute", /[ \t]+[a-zA-Z:_][\w.:-]*(?:[ \t]*=[ \t]*"[^"\n]*"|[ \t]*=[ \t]*'[^'\n]*'|[ \t]*=[ \t]*[^\s"'=<>`]+)?/).getRegex();
var Ee = (a3, e = ue, n = false) => g(Ct).replace("hr", Le).replace("heading", e).replace("|lheading", "").replace(n ? "table" : "|table", n ? O.tableHeader : "").replace("blockquote", " {0,3}>").replace("fences", " {0,3}(?:`{3,}(?=[^`\\n]*(?:\\n|$))|~~~)[^\\n]*(?:\\n|$)").replace("list", a3).replace("html", Je).getRegex();
var It = Ee(O.listInterruptsParagraph);
var _t = Ee(O.listInterruptsParagraph, ue, true);
function Lt(a3) {
  return a3 === _t ? It : a3;
}
var tt = / {0,3}(?:[*+-]|\d{1,9}[.)])(?:[ \t]|\n|$)/;
var mn = Ee(tt);
var bt = / {0,3}> ?(?:(?!blank)(paragraph)|[^\n]*)(?:\n|$)/;
var Et = (a3) => g(/^(first)(?:next)*/).replace("first", g(bt).replace("blank", /[ \t]*(?:\n|$)| {4}/).getRegex()).replace("next", g(bt).replace("blank", /[ \t]*(?:\n|$)/).getRegex()).replace(/paragraph/g, a3).getRegex();
var xn = Et(mn);
var nt = { blockquote: xn, code: an, def: fn, fences: ln, heading: un, hr: Le, html: kn, lheading: xt, lheadingAfterDef: g(xt).replace("(?: {4}| {0,3}\\t)|", "").getRegex(), list: gn, newline: on, paragraph: It, table: ge, text: dn };
var bn = g(/^header(?:\n((?:(?! *\n|hr|heading|blockquote|code|fences|list|html).*(?:\n|$))*)\n*|$)/).replace("header", wt).replace("hr", Le).replace("heading", ue).replace("blockquote", " {0,3}>").replace("code", "(?: {4}| {0,3}	)[^\\n]").replace("fences", " {0,3}(?:`{3,}(?=[^`\\n]*(?:\\n|$))|~~~)[^\\n]*(?:\\n|$)").replace("list", tt).replace("html", Je).getRegex();
var Rn = { ...nt, table: bn, paragraph: _t };
var At = / {0,3}#{1,6}(?:\s|$)/;
var On = Re(St, At, /bull /);
var Tn = { ...nt, blockquote: Et(Ee(tt, At)), html: g(`^ *(?:comment(?: *\\n|\\s*$)|<(tag)[\\s\\S]+?</\\1>(?: *\\n{2,}|\\s*$)|<tag(?:"[^"]*"|'[^']*'|\\s[^'"/>\\s]*)*?/?>(?: *\\n{2,}|\\s*$))`).replace("comment", et).replace(/tag/g, "(?!(?:a|em|strong|small|s|cite|q|dfn|abbr|data|time|code|var|samp|kbd|sub|sup|i|b|u|mark|ruby|rt|rp|bdi|bdo|span|br|wbr|ins|del|img)\\b)\\w+(?!:|[^\\w\\s@]*@)\\b").getRegex(), def: /^ *\[([^\]]+)\]: *<?([^\s>]+)>?(?: +(["(][^\n]+[")]))? *(?:\n+|$)/, heading: /^(#{1,6})(.*)(?:\n+|$)/, fences: ge, lheading: /^(.+?)\n {0,3}(=+|-+) *(?:\n+|$)/, paragraph: g(Ct).replace("hr", Le).replace("heading", ` *#{1,6} *[^
]`).replace("|table", "").replace("blockquote", " {0,3}>").replace("|fences", "").replace("|list", "").replace("|html", "").replace("lheading", On).getRegex() };
var wn = /^\\([!"#$%&'()*+,\-./:;<=>?@\[\]\\^_`{|}~])/;
var Pn = /^(`+)([^`]|[^`][\s\S]*?[^`])\1(?!`)/;
var $t = /^( {2,}|\\)\n(?!\s*$)[ \t]*/;
var yn = /^(`+|[^`])(?:(?= {2,}\n)|[\s\S]*?(?:(?=[\\<!\[`*_]|\b_|$)|[^ ](?= {2,}\n)))/;
var V = /[\p{P}\p{S}]/u;
var ke = /[\s\p{P}\p{S}]/u;
var me = /[^\s\p{P}\p{S}]/u;
var Sn = g(/^((?![*_])punctSpace)/, "u").replace(/punctSpace/g, ke).getRegex();
var Cn = /[\p{Pi}\p{Ps}"']/u;
var zt = /(?!~)[\p{P}\p{S}]/u;
var In = /(?!~)[\s\p{P}\p{S}]/u;
var _n = /(?:[^\s\p{P}\p{S}]|~)/u;
var Ln = g(/link|precode-code|html/, "g").replace("link", /\[(?:[^\[\]`]|(?<a>`+)[^`]+\k<a>(?!`))*?\]\((?:\\[\s\S]|[^\\\(\)]|\((?:\\[\s\S]|[^\\\(\)])*\))*\)/).replace("precode-", Ke ? "(?<!`)()" : "(^^|[^`])").replace("code", /(?<b>`+)[^`]+\k<b>(?!`)/).replace("html", /<(?! )(?:[^<>]*?>|(?=[^<>]*<))/).getRegex();
var Mt = /^(?:\*+(?:((?!\*)punct)|([^\s*]))?)|^_+(?:((?!_)punct)|([^\s_]))?/;
var En = g(Mt, "u").replace(/punct/g, V).getRegex();
var An = g(Mt, "u").replace(/punct/g, zt).getRegex();
var $n = /^(?:\*+(?:((?!\*)(?!openQuote)punct)|([^\s*]))?)|^_+(?:((?!_)(?!openQuote)punct)|([^\s_]))?/;
var zn = g($n, "u").replace(/openQuote/g, Cn).replace(/punct/g, V).getRegex();
var Bt = "^[^_*]*?__[^_*]*?\\*[^_*]*?(?=__)|[^*]+(?=[^*])|(?!\\*)punct(\\*+)(?=[\\s]|$)|notPunctSpace(\\*+)(?!\\*)(?=punctSpace|$)|(?!\\*)punctSpace(\\*+)(?=notPunctSpace)|[\\s](\\*+)(?!\\*)(?=punct)|(?!\\*)punct(\\*+)(?!\\*)(?=punct)|notPunctSpace(\\*+)(?=notPunctSpace)";
var Mn = g(Bt, "gu").replace(/notPunctSpace/g, me).replace(/punctSpace/g, ke).replace(/punct/g, V).getRegex();
var Bn = g(Bt, "gu").replace(/\(\?=\[\\s\]\|\$\)/g, "(?=~*(?:[\\s]|$))").replace(/\(\?=punctSpace\|\$\)/g, "(?=~*(?:punctSpace|$))").replace(/\(\?=notPunctSpace\)/g, `(?=~*${me.source})`).replace(/\(\?=punct\)/g, "(?=~*punct)").replace(/notPunctSpace/g, _n).replace(/punctSpace/g, In).replace(/punct/g, zt).getRegex();
var Dn = "^[^_*]*?__[^_*]*?\\*[^_*]*?(?=__)|[^*]+(?=[^*])|(?!\\*)punct(\\*+)(?=[\\s]|$)|notPunctSpace(\\*+)(?!\\*)(?=punctSpace|$)|(?!\\*)[\\s](\\*+)(?=notPunctSpace)|[\\s](\\*+)(?!\\*)(?=punct)|(?!\\*)punct(\\*+)(?!\\*)(?=punct)|(?:(?!\\*)punct|notPunctSpace)(\\*+)(?!\\*)(?=notPunctSpace)";
var qn = g(Dn, "gu").replace(/notPunctSpace/g, me).replace(/punctSpace/g, ke).replace(/punct/g, V).getRegex();
var Hn = g("^[^_*]*?\\*\\*[^_*]*?_[^_*]*?(?=\\*\\*)|[^_]+(?=[^_])|(?!_)punct(_+)(?=[\\s]|$)|notPunctSpace(_+)(?!_)(?=punctSpace|$)|(?!_)punctSpace(_+)(?=notPunctSpace)|[\\s](_+)(?!_)(?=punct)|(?!_)punct(_+)(?!_)(?=punct)", "gu").replace(/notPunctSpace/g, me).replace(/punctSpace/g, ke).replace(/punct/g, V).getRegex();
var jn = "^[^_*]*?\\*\\*[^_*]*?_[^_*]*?(?=\\*\\*)|[^_]+(?=[^_])|(?!_)punct(_+)(?=[\\s]|$)|notPunctSpace(_+)(?!_)(?=punctSpace|$)|(?!_)[\\s](_+)(?=notPunctSpace)|[\\s](_+)(?!_)(?=punct)|(?!_)punct(_+)(?!_)(?=punct)|(?:(?!_)punct|notPunctSpace)(_+)(?!_)(?=notPunctSpace)";
var Fn = g(jn, "gu").replace(/notPunctSpace/g, me).replace(/punctSpace/g, ke).replace(/punct/g, V).getRegex();
var Nn = g(/^~~?(?:((?!~)punct)|[^\s~])/, "u").replace(/punct/g, V).getRegex();
var vn = "^[^~]+(?=[^~])|(?!~)punct(~~?)(?=[\\s]|$)|notPunctSpace(~~?)(?!~)(?=punctSpace|$)|(?!~)punctSpace(~~?)(?=notPunctSpace)|[\\s](~~?)(?!~)(?=punct)|(?!~)punct(~~?)(?!~)(?=punct)|notPunctSpace(~~?)(?=notPunctSpace)";
var Zn = g(vn, "gu").replace(/notPunctSpace/g, me).replace(/punctSpace/g, ke).replace(/punct/g, V).getRegex();
var Gn = /\\([!"#$%&'()*+,\-./:;<=>?@\[\]\\^_`{|}~])/g;
var Wn = g(/(`+)(?:[^`]|[^`][\s\S]*?[^`])\1(?!`)|`+|\\(punct)/, "gu").replace(/punct/g, V).getRegex();
var Un = g(/^<(scheme:[^ \x00-\x1f<>]*|email)>/).replace("scheme", /[a-zA-Z][a-zA-Z0-9+.-]{1,31}/).replace("email", /[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+(@)[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+(?![-_])/).getRegex();
var Qn = g(et).replace("(?:-->|$)", "-->").getRegex();
var Kn = g("^comment|^</[a-zA-Z][a-zA-Z0-9-]*\\s*>|^<[a-zA-Z][a-zA-Z0-9-]*(?:attribute)*?\\s*/?>|^<\\?[\\s\\S]*?\\?>|^<![a-zA-Z]+\\s[\\s\\S]*?>|^<!\\[CDATA\\[[\\s\\S]*?\\]\\]>").replace("comment", Qn).replace("attribute", /\s+[a-zA-Z:_][\w.:-]*(?:\s*=\s*"[^"]*"|\s*=\s*'[^']*'|\s*=\s*[^\s"'=<>`]+)?/).getRegex();
var Dt = /\[(?:\\[\s\S]|[^\[\]\\])*\]/;
var _e = g(/(?:\[(?:brackets|\\[\s\S]|[^\[\]\\])*\]|\\[\s\S]|`+(?!`)[^`]*?`+(?!`)|``+(?=\])|[^\[\]\\`])*?/).replace("brackets", Dt).getRegex();
var Ae = /\\[^ \t\n\x00-\x1f]|\\(?=[ \t\n])|[^ \t\n\x00-\x1f\\()]/;
var Xn = g(/\((?:char)*\)/).replace("char", Ae).getRegex();
var Vn = g(/\((?:char|p1)*\)/).replace("char", Ae).replace("p1", Xn).getRegex();
var Jn = g(/\((?:char|p2)*\)/).replace("char", Ae).replace("p2", Vn).getRegex();
var Yn = g(/(?!<)(?:char|p3)+/).replace("char", Ae).replace("p3", Jn).getRegex();
var er = g(/^!?\[(label)\]\([ \t\n]*(href)(?:(?:[ \t]+(?:\n[ \t]*)?|\n[ \t]*)(title))?[ \t\n]*\)/).replace("label", _e).replace("href", g(/<(?:\\.|[^\n<>\\])*>|bareHref|(?=\))/).replace("bareHref", Yn).getRegex()).replace("title", /"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|\((?:\\[\s\S]|[^()\\])*\)/).getRegex();
var tr = g(/^!?\[(label)\]\[(ref)\]/).replace("label", _e).replace("ref", Ye).getRegex();
var nr = g(/^!?\[(ref)\](?:\[\])?/).replace("ref", Ye).getRegex();
var Rt = /(?!\s*\])(?:\\[\s\S]|[^\[\]\\]){1,999}/;
var rr = g(/(?:[^\[\]\\`]*(?:\[(?:brackets|\\[\s\S]|[^\[\]\\])*\]|\\[\s\S]|`+(?!`)[^`]*?`+(?!`)|``+(?=\]))){0,999}?[^\[\]\\`]*?/).replace("brackets", Dt).getRegex();
var sr = g("reflink|nolink(?!\\()", "g").replace("reflink", g(/^!?\[(label)\]\[(ref)\]/).replace("label", rr).replace("ref", Rt).getRegex()).replace("nolink", g(/^!?\[(ref)\](?:\[\])?/).replace("ref", Rt).getRegex()).getRegex();
var rt = /[hH][tT][tT][pP][sS]?|[fF][tT][pP]/;
var qt = /[a-zA-Z0-9-_]+(?:\.[a-zA-Z0-9-_]*[a-zA-Z0-9])+(?![\w-])/;
var Ht = g(/[A-Za-z0-9._+-]+@domain/).replace("domain", qt).getRegex();
var ir = g(/(?:mailto:email|xmpp:email(?:\/[A-Za-z0-9@.]+)?)/).replace(/email/g, Ht).getRegex();
var st = { anyPunctuation: Gn, anyPunctuationOutsideCode: Wn, autolink: Un, blockSkip: Ln, br: $t, code: Pn, del: ge, delLDelim: ge, delRDelim: ge, emStrongLDelim: En, emStrongRDelimAst: Mn, emStrongRDelimUnd: Hn, escape: wn, link: er, nolink: nr, punctuation: Sn, reflink: tr, reflinkSearch: sr, tag: Kn, text: yn, url: ge };
var or = { ...st, emStrongLDelim: zn, emStrongRDelimAst: qn, emStrongRDelimUnd: Fn, link: g(/^!?\[(label)\]\((.*?)\)/).replace("label", _e).getRegex(), reflink: g(/^!?\[(label)\]\s*\[([^\]]*)\]/).replace("label", _e).getRegex() };
function jt(a3) {
  return g(/^(?:emailHead[^a-zA-Z0-9](?=emailProtocol)|(`+|~+|[^`~])(?:(?=[`~])|(?= {2,}\n)|emailAhead[\s\S]*?(?:(?=[\\<!\[`*~_]|\b_|protocolStart(?:protocol):\/\/|wwwStart|$)|[^ ](?= {2,}\n)|[^a-zA-Z0-9](?=emailProtocol)emailTail)))/).replace("emailHead", a3 ? /[A-Za-z0-9.+-]+(?=@)|/ : "").replace("emailAhead", a3 ? /(?=[a-zA-Z0-9.!#$%&'*+\/=?_`{\|}~-]+@)|/ : "").replace("emailTail", a3 ? /|[^a-zA-Z0-9.!#$%&'*+\/=?_`{\|}~-](?=[a-zA-Z0-9.!#$%&'*+\/=?_`{\|}~-]+@)/ : "").replace("protocolStart", Ke ? "(?<![a-zA-Z])" : "").replace("protocol", rt).replace(/emailProtocol/g, /(?:mailto|xmpp):/).replace("wwwStart", Ke ? "(?<![^\\s*_~(])www\\." : "www\\.").getRegex();
}
function Ft(a3) {
  return g(a3).replace("\\b_", "\\b_| {2,}\\n").replace(/\{2,\}/g, "*").getRegex();
}
var Oe = { ...st, emStrongRDelimAst: Bn, emStrongLDelim: An, delLDelim: Nn, delRDelim: Zn, url: g(/^emailProtocol|^((?:protocol):\/\/|www\.)(?:[a-zA-Z0-9\-]+\.?)+[^\s<]*|^email/).replace("emailProtocol", ir).replace("protocol", rt).replace("email", g(Ht).replace("@", "(@)").getRegex()).getRegex(), del: /^(~~?)(?=[^\s~])((?:\\[\s\S]|[^\\])*?(?:\\[\s\S]|[^\s~\\]))\1(?=[^~]|$)/, text: jt(true) };
var Nt = { ...Oe, br: g($t).replace("{2,}", "*").getRegex(), text: Ft(Oe.text) };
var Xe = { bare: g(/(^|[^A-Za-z0-9._+-])[A-Za-z0-9._+-]+(?=@domain)/, "g").replace("domain", qt).getRegex(), urlStart: g(/^(?:(?:protocol):\/\/|www\.[a-zA-Z0-9-]|(?:mailto|xmpp):)/).replace("protocol", rt).getRegex(), text: jt(false) };
var ar = { ...Xe, text: Ft(Xe.text) };
function vt(a3) {
  if (a3.url === Oe.url) {
    if (a3.text === Oe.text) return Xe;
    if (a3.text === Nt.text) return ar;
  }
}
var Te = { normal: nt, gfm: Rn, pedantic: Tn };
var J = { normal: st, gfm: Oe, breaks: Nt, pedantic: or };
var lr = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
var Zt = (a3) => lr[a3];
function D(a3, e) {
  if (e) {
    if (O.escapeTest.test(a3)) return a3.replace(O.escapeReplace, Zt);
  } else if (O.escapeTestNoEncode.test(a3)) return a3.replace(O.escapeReplaceNoEncode, Zt);
  return a3;
}
function Wt(a3) {
  return O.numericCharacterReference.test(a3) ? a3.replace(O.numericCharacterReferenceOrAmpersand, (e, n, t) => {
    if (n === void 0 && t === void 0) return "&amp;";
    let s = n === void 0 ? Number.parseInt(t, 16) : Number.parseInt(n, 10);
    return s === 0 || s > 1114111 || s >= 55296 && s <= 57343 ? "�" : s === 38 ? "&amp;" : String.fromCodePoint(s);
  }) : a3;
}
function it(a3) {
  try {
    a3 = encodeURI(a3).replace(O.percentDecode, "%");
  } catch {
    return null;
  }
  return a3;
}
function $e(a3, e) {
  let t = a3.replace(O.findPipe, (s, r, i) => {
    let o = r;
    for (; i[o - 1] === "\\"; ) o--;
    return (r - o) % 2 ? "|" : " |";
  }).split(O.splitPipe);
  if (O.tableContent.test(t[0]) || t.shift(), t.length > 0 && !O.tableContent.test(t[t.length - 1]) && t.pop(), e) for (t.length > e && (t.length = e); t.length < e; ) t.push("");
  for (let s = 0; s < t.length; s++) {
    let r = t[s], i = r.search(O.tableContent);
    if (i === -1) {
      t[s] = "";
      continue;
    }
    let o = r.length;
    for (; !O.tableContent.test(r[o - 1]); ) o--;
    t[s] = r.slice(i, o).replace(O.slashPipe, "|");
  }
  return t;
}
function Q(a3, e) {
  let n = a3.length;
  for (; n > 0 && a3[n - 1] === e; ) n--;
  return a3.slice(0, n);
}
function ze(a3) {
  let e = a3.length;
  for (; e > 0; ) {
    let n = a3.charCodeAt(e - 1);
    if (n !== 32 && n !== 9 && n !== 10) break;
    e--;
  }
  return a3.slice(0, e);
}
function ot(a3) {
  let e = a3.split(`
`), n = e.length - 1;
  for (; n >= 0 && O.blankLine.test(e[n]); ) n--;
  return e.length - n <= 2 ? a3 : e.slice(0, n + 1).join(`
`);
}
function xe(a3, e = false) {
  let n = e ? O.multipleSpaceGlobal : O.multipleSpaceTabGlobal, t = a3.trim().replace(n, " ").toLowerCase();
  return t.includes("ı") ? t.split("ı").map((s) => s.toUpperCase().toLowerCase()).join("ı") : t.toUpperCase().toLowerCase();
}
function at(a3, e) {
  if (a3.indexOf(e[0]) === -1 && a3.indexOf(e[1]) === -1) return -1;
  let n = 0;
  for (let t = 0; t < a3.length; t++) if (a3[t] === "\\") t++;
  else if (a3[t] === e[0]) n++;
  else if (a3[t] === e[1] && (n--, n < 0)) return t;
  return n > 0 ? -2 : -1;
}
var ur = `?!.,:*_'"~`;
function cr(a3) {
  return a3 >= 48 && a3 <= 57 || a3 >= 65 && a3 <= 90 || a3 >= 97 && a3 <= 122;
}
function Ut(a3) {
  let e = a3.length, n;
  for (; e > 0; ) {
    let t = a3[e - 1];
    if (t === ")") {
      if (n === void 0) {
        n = 0;
        for (let s = 0; s < e; s++) a3[s] === "(" ? n-- : a3[s] === ")" && n++;
      }
      if (n <= 0) break;
      n--, e--;
    } else if (t === ";") {
      let s = e - 2;
      for (; s >= 0 && cr(a3.charCodeAt(s)); ) s--;
      e = s >= 0 && s < e - 2 && a3[s] === "&" ? s : e - 1;
    } else if (ur.includes(t)) e--;
    else break;
  }
  return e;
}
var te = /* @__PURE__ */ new WeakMap();
function lt(a3) {
  let e = { "*": -1, _: -1 }, n = -1, t = a3.length;
  for (let s = 0; s < t; s++) {
    let r = a3[s];
    if (r !== "*" && r !== "_" && r !== "~") continue;
    let i = s === 0 ? `
` : a3[s - 1], o = s + 1;
    for (; o < t && a3[o] === r; ) o++;
    i !== " " && i !== "	" && i !== `
` && i !== "\r" && i !== "\f" && (r === "~" ? n = s : e[r] = s), s = o - 1;
  }
  return { maskedSrc: a3, lastPossibleEmStrongCloserIndex: e, lastPossibleDelCloserIndex: n };
}
function Gt(a3) {
  let e = { "*": [], _: [] }, n = { "*": [], _: [] }, t = a3.length;
  for (let r = 0; r < t; r++) {
    let i = a3[r];
    if (i !== "*" && i !== "_") continue;
    let o = r === 0 ? `
` : a3[r - 1], u = r + 1;
    for (; u < t && a3[u] === i; ) u++;
    o !== " " && o !== "	" && o !== `
` && o !== "\r" && o !== "\f" && (e[i].push(r), n[i].push(u - r)), r = u - 1;
  }
  let s = { "*": [], _: [] };
  for (let r of ["*", "_"]) {
    let i = n[r], o = new Array(i.length), u = 0;
    for (let c = i.length - 1; c >= 0; c--) u += i[c], o[c] = u;
    s[r] = o;
  }
  return { closerRunStarts: e, closerCharSuffix: s };
}
function Qt(a3, e, n) {
  let t = e === void 0 ? {} : lt(e);
  n && (t.tag = n);
  let s = te.get(a3);
  s ? s.push(t) : te.set(a3, [t]);
}
function Kt(a3) {
  let e = te.get(a3);
  e && (e.pop(), e.length === 0 && te.delete(a3));
}
function Me(a3, e, n) {
  let t = te.get(a3)?.at(-1);
  return t?.maskedSrc === e ? t.lastPossibleEmStrongCloserIndex[n] : lt(e).lastPossibleEmStrongCloserIndex[n];
}
function Xt(a3, e, n, t) {
  let s = te.get(a3)?.at(-1), r;
  s && s.maskedSrc === e ? (s.closerRunIndex || (s.closerRunIndex = Gt(e)), r = s.closerRunIndex) : r = Gt(e);
  let i = r.closerRunStarts[n], o = 0, u = i.length;
  for (; o < u; ) {
    let c = o + u >>> 1;
    i[c] < t ? o = c + 1 : u = c;
  }
  return o < i.length ? r.closerCharSuffix[n][o] : 0;
}
function Be(a3, e) {
  let n = te.get(a3)?.at(-1);
  return n?.maskedSrc === e ? n.lastPossibleDelCloserIndex : lt(e).lastPossibleDelCloserIndex;
}
function ut(a3, e) {
  let n = te.get(a3)?.at(-1)?.tag;
  return n && n.currentSrc === e ? n : void 0;
}
function we(a3, e) {
  let n = a3.lastGt ?? (a3.lastGt = a3.src.lastIndexOf(">"));
  if (n <= e) return false;
  let t = a3.src, s = t.charCodeAt(e + 1);
  return s === 63 ? (a3.lastPiEnd ?? (a3.lastPiEnd = t.lastIndexOf("?>"))) >= e + 2 : s === 33 ? t.charCodeAt(e + 2) === 45 && t.charCodeAt(e + 3) === 45 ? (a3.lastCommentEnd ?? (a3.lastCommentEnd = t.lastIndexOf("-->"))) >= e + 2 : t.startsWith("<![CDATA[", e) ? (a3.lastCdataEnd ?? (a3.lastCdataEnd = t.lastIndexOf("]]>"))) >= e + 9 : n >= e + 3 : true;
}
function De(a3, e = 0) {
  let n = e, t = "";
  for (let s of a3) if (s === "	") {
    let r = 4 - n % 4;
    t += " ".repeat(r), n += r;
  } else t += s, n++;
  return t;
}
function ct(a3, e, n) {
  let t = n.blockquoteFenceClose.exec(a3)?.[1];
  return t && t[0] === e[0] && t.length >= e.length;
}
function Vt(a3, e) {
  let n = 0, t = 0;
  for (; a3[t] === " " || a3[t] === "	"; ) {
    let s = a3[t] === "	" ? 4 - n % 4 : 1;
    if (n + s > e) return n < e ? " ".repeat(n + s - e) + a3.slice(t + 1) : a3.slice(t);
    n += s, t++;
  }
  return a3.slice(t);
}
function Jt(a3) {
  let e = "", n = 0;
  for (let t = 0; t < a3.length; t++) {
    let s = a3[t], r = "", i = 0, o = 0, u = 0, c = 0, l = 0;
    for (; l < s.length && u < c + 4; l++) if (s[l] === " " || s[l] === "	") u += s[l] === " " ? 1 : 4 - u % 4;
    else if (s[l] === ">" && (!e || i < n)) r += " ".repeat(u - r.length) + ">", u++, i++, o = l + 1, c = u + +(s[o] === " " || s[o] === "	");
    else break;
    i !== n && (e = "");
    let h = i ? r + " ".repeat(u - r.length) + s.slice(l) : s, p = h.slice(c);
    if (e) {
      if (!ct(p, e, O)) {
        s[o] === "	" && r.length % 4 !== 3 && (r += " ".repeat(4 - r.length % 4), o++), a3[t] = r + s.slice(o);
        continue;
      }
      e = "";
    } else {
      if (O.blockquoteListItemStart.test(p)) break;
      e = O.blockquoteFenceOpen.exec(p)?.[1] ?? "", n = i;
    }
    a3[t] = h;
  }
}
var Ne = J.normal.tag;
var ht = J.normal.autolink;
function pr(a3, e) {
  let n = "";
  for (let t = 0; t < a3.length; t++) {
    if (a3[t] === "`") {
      let s = e.inline.code.exec(a3.slice(t));
      if (s) {
        n += s[0], t += s[0].length - 1;
        continue;
      }
    }
    if (a3[t] === "\\" && (a3[t + 1] === "[" || a3[t + 1] === "]")) {
      n += a3[t + 1], t++;
      continue;
    }
    n += a3[t];
  }
  return n;
}
function Yt(a3, e, n, t, s) {
  let r = e.href, i = e.title || null, o = pr(a3[1], s), u = a3[0].charAt(0) === "!", c = t.state.inLink, l = t.state.linkEmitted, h = t.state.inRawBlock;
  t.state.inLink = true, t.state.linkEmitted = false;
  let p = t.inlineTokens(a3[1]), f = t.state.linkEmitted;
  if (t.state.linkEmitted = l, t.state.inLink = c, !u) {
    if (f) {
      t.state.inRawBlock = h;
      return;
    }
    t.state.linkEmitted = true;
  }
  return { type: u ? "image" : "link", raw: n, href: r, title: i, text: o, tokens: p };
}
function hr(a3, e, n, t) {
  let s = n.other.indentCodeCompensation.exec(a3);
  if (s === null) return e;
  let r = s[1].length;
  return e.split(`
`).map((i) => {
    let o = n.other.beginningSpace.exec(i);
    if (o === null) return i;
    let [u] = o, c = u.indexOf("	");
    if (c !== -1 && c < r) {
      if (t) return " ".repeat(4 - r) + i.slice(c + 1);
      if (a3[r] === "~") return i;
    }
    return i.slice(Math.min(u.length, r));
  }).join(`
`);
}
function qe(a3, e, n) {
  return a3.includes("	") ? a3.replace(n.leadingSpaceTab, (t) => De(t, e)) : a3;
}
function He(a3) {
  let e = a3.indexOf(`
`);
  return e < 0 ? a3 : a3.slice(0, e);
}
function en(a3, e, n) {
  let t = e.listTextInterrupt.exec(a3);
  return !t || n && t[0] === "|";
}
function tn(a3, e, { other: n }) {
  if (a3 === "?") return a3;
  if (a3) return ct(e, a3, n) ? "" : a3;
  let t = 0;
  for (; t < 3 && e[t] === " "; ) t++;
  return e[t] === "<" || e[t] === ">" || n.blockquoteListItemStart.test(e) ? "?" : e[t] !== "`" && e[t] !== "~" ? "" : n.blockquoteFenceOpen.exec(e)?.[1] ?? "";
}
function dr(a3, e, n, t, s) {
  let r = n.split(`
`), i = 0, o = 0;
  for (let u of a3) {
    if (!e.startsWith(u.raw, i)) return;
    let c = o, l = u.raw.split(`
`);
    if (i += u.raw.length, o += l.length - 1, u.type !== "code" || u.codeBlockStyle === "indented") continue;
    let h = l.at(-1) ? l : l.slice(0, -1), p = s.blockquoteFenceOpen.exec(h[0])?.[1], f = s.blockquoteFenceClose.exec(h.at(-1))?.[1];
    if (!p) continue;
    let d = s.indentCodeCompensation.exec(u.raw)?.[1].length ?? 0, P = r.slice(c + 1, c + h.length - (f?.[0] === p[0] && f.length >= p.length ? 1 : 0));
    if (!P.some((L) => L.includes("	"))) continue;
    let x = P.map((L) => Vt(L, t + d)).join(`
`);
    u.text = !x || x.endsWith(`
`) ? x + `
` : x;
  }
}
function nn(a3, e, n) {
  let t = a3, s;
  for (; !e.test(t) && (s = n.other.nestedBlockMarker.exec(t)); ) t = t.slice(s[0].length);
  return t;
}
function rn(a3, e, n, t, s) {
  if (!e.includes("<")) return false;
  let r = t.inline.tag === Ne, i = t.inline.autolink === ht, o = r || i ? ut(s, a3) ?? { src: a3, currentSrc: a3 } : void 0, u = o ? o.src.length - a3.length : 0, c = o ? o.lastGt ?? (o.lastGt = o.src.lastIndexOf(">")) : 0;
  if (r && i && c <= u + n) return false;
  for (let l = 0; l < e.length; l++) {
    if (e[l] === "\\") {
      l++;
      continue;
    }
    if (e[l] === "`") {
      let d = t.inline.code.exec(e.slice(l));
      if (d) {
        l += d[0].length - 1;
        continue;
      }
    }
    if (e[l] !== "<") continue;
    let h = u + n + l;
    if (r && i && c <= h) return false;
    let p = a3.slice(n + l), f = (!r || we(o, h) ? t.inline.tag.exec(p) : null) || (!i || c > h ? t.inline.autolink.exec(p) : null);
    if (f) {
      if (f[0].length > e.length - l) return true;
      l += f[0].length - 1;
    }
  }
  return false;
}
function pt(a3) {
  if (!a3) return false;
  let e = a3.length - 1;
  for (; e >= 0 && a3[e].type === "space"; ) {
    if (a3[e].raw.includes(`
`)) return false;
    e--;
  }
  let n = a3[e];
  return !n || n.raw.endsWith(`
`) ? false : n.type === "paragraph" || n.type === "text" || n.type === "def" ? true : n.type === "list" ? pt(n.items.at(-1)?.tokens) : n.type === "blockquote" ? pt(n.tokens) : false;
}
function je(a3, e) {
  return e?.lineColumn?.(a3.length - a3.indexOf(`
`) - 1) === -1;
}
function Fe(a3, e) {
  if (!a3 || !e.other.tableDelimiter.test(a3[2])) return;
  let n = $e(a3[1]), t = $e(a3[2]);
  if (n.length === t.length) return [n, t];
}
var fr = /* @__PURE__ */ new Set(["code", "heading", "hr", "html", "table"]);
var w = class a {
  constructor(e) {
    __publicField(this, "options");
    __publicField(this, "rules");
    __publicField(this, "lexer");
    this.options = e || j;
  }
  space(e) {
    let n = this.rules.block.newline.exec(e);
    if (n && n[0].length > 0) return { type: "space", raw: n[0] };
  }
  code(e) {
    let n = this.lexer?.state.lastToken?.type;
    if (!this.options.pedantic && (n === "def" || this.options.gfm && (n === "paragraph" || n === "text"))) return;
    let t = this.rules.block.code.exec(e);
    if (t) {
      let s = this.options.pedantic ? t[0] : ot(t[0]), r = s.replace(this.rules.other.codeRemoveIndent, "");
      return { type: "code", raw: s, codeBlockStyle: "indented", text: r };
    }
  }
  fences(e) {
    let n = this.rules.block.fences.exec(e);
    if (n) {
      let t = n[0], s = hr(t, n[3] || "", this.rules, this.lexer.state.top && !this.lexer.state.inBlockquote);
      n[3] !== void 0 && (s === "" || s.endsWith(`
`)) && (s += `
`);
      let r = n[2];
      if (r) {
        let i = 0, o = r.length;
        for (; i < o && (r[i] === " " || r[i] === "	"); ) i++;
        for (; o > i && (r[o - 1] === " " || r[o - 1] === "	"); ) o--;
        r = r.slice(i, o).replace(this.rules.inline.anyPunctuation, "$1");
      }
      return { type: "code", raw: t, lang: r, text: s };
    }
  }
  heading(e) {
    let n = this.rules.block.heading.exec(e);
    if (n) {
      let t = n[2].trim();
      if (this.rules.other.endingHash.test(t)) {
        let s = Q(t, "#");
        (this.options.pedantic || !s || this.rules.other.endingSpaceTabChar.test(s)) && (t = s.trim());
      }
      return { type: "heading", raw: Q(n[0], `
`), depth: n[1].length, text: t, tokens: this.lexer.inline(t) };
    }
  }
  hr(e) {
    let n = this.rules.block.hr.exec(e);
    if (n) return { type: "hr", raw: Q(n[0], `
`) };
  }
  blockquote(e) {
    let n = this.rules.block.blockquote.exec(e);
    if (n) {
      let t = Q(n[0], `
`).split(`
`), s = t.length, r = [], i = [], { pedantic: o, gfm: u } = this.options, c = u && !o, { state: l } = this.lexer, { other: h } = this.rules, { top: p, lineColumn: f, inBlockquote: d, lastToken: P } = l, x = n[0].includes("	"), L = f && x ? /* @__PURE__ */ new Map() : void 0, $ = 0, k = 0, E = 0, m, z = "";
      l.inBlockquote = true, l.lineColumn = L && ((b) => L.get($ - 1 - b) ?? 0);
      try {
        for (; k < s; ) {
          let b = m ? s : k;
          for (; b < s && !h.blockquoteStart.test(t[b]) && !(b > k && c && h.tableDelimiterRow.test(t[b])); ) b++;
          for (; b < s && h.blockquoteStart.test(t[b]); ) b++;
          let R = t.slice(k, b);
          x && !m && p && !d && Jt(R);
          let S = E;
          for (let I = 0; I < R.length; I++) {
            let y = R[I];
            if (y[0] === ">" || h.blockquoteStart.test(y)) {
              let T = y.indexOf(">") + 1;
              y = y.slice(T);
              let F = y[0] === " " || y[0] === "	";
              if (x) {
                let A = (f?.(e.length - S) ?? 0) + T;
                y[0] === "	" && m?.type !== "blockquote" && (y = qe(y, A, h)), L?.set($, A + Number(F));
              }
              F && (y = y.slice(1));
            } else !m && I && h.listSetextUnderline.test(y) ? y = "    " + y.trimStart() : m?.type === "list" && c && h.tableDelimiterRow.test(y) && (y = y.trimStart());
            S += t[k + I].length + 1, $ += y.length + 1, R[I] = y;
          }
          let M = R.join(`
`);
          if (m) {
            let I = m.raw + z, y = I + `
` + M;
            l.lastToken = i.at(-1), l.top = p;
            let T = this[m.type](y);
            i.push(T);
            let F = T.raw.slice(I.length).split(`
`).length - 1;
            if (m.type === "blockquote") {
              y.slice(T.raw.length) === `
` && (F = R.length);
              let A = r.pop();
              r.push(A.slice(0, Math.max(0, A.length - z.length - m.text.length)) + T.text);
            }
            for (let A = 0; A < F; A++) {
              let pe = t[k++];
              E += pe.length + 1, m.type === "list" && r.push(h.blockquoteStart.test(pe) ? R[A] : pe);
            }
            if (m = void 0, k === s || !h.blockquoteStart.test(t[k])) break;
            continue;
          }
          if (k = b, E = S, r.push(M), l.top = true, l.lastToken = P, this.lexer.blockTokens(M, i, true), b === s) break;
          let C = i.length - 1;
          if (z = "", !o) for (; i[C]?.type === "space"; ) z = i[C--].raw + z;
          let G = i[C]?.type;
          if (fr.has(G) || G === "list" && !o && !pt(i[C].items.at(-1)?.tokens)) break;
          (G === "blockquote" || G === "list") && (m = i[C], i.length = C);
        }
      } finally {
        l.lineColumn = f, l.top = p, l.inBlockquote = d, l.lastToken = P;
      }
      return { type: "blockquote", raw: e.slice(0, E - 1), tokens: i, text: r.join(`
`) };
    }
  }
  list(e) {
    let { block: n, other: t } = this.rules, s = n.list.exec(e);
    if (s) {
      let { state: r, inlineQueue: i } = this.lexer, { pedantic: o, gfm: u } = this.options, c = u && !o;
      if (!o && r.lastToken?.type === "text" && !t.listInterruptsParagraph.test(e)) return;
      let l = e, h = s[1].trim(), p = h.length > 1, f = { type: "list", raw: "", ordered: p, start: p ? +h.slice(0, -1) : "", loose: false, items: [] }, d = t.listItemRegex(p ? "\\d{1,9}\\" + h.slice(-1) : o ? "[*+-]" : "\\" + h), { lineColumn: P, top: x } = r, L = [], $ = false, k = !this.options.pedantic && this.fences === a.prototype.fences && !this.options.extensions?.block?.length, E = [];
      for (; e && (s = d.exec(e)) && !n.hr.test(e); ) {
        let b = "", R, S = P?.(e.length) ?? 0, M = e;
        e = e.slice(s[0].length);
        let C = He(s[2]), G = s[1].length, I = o ? De(C, G) : qe(C, S + G, t), y = t.blankLine.test(I), T = y ? He(e) : "", F = y ? 1 : I.search(t.nonSpaceChar);
        F > 4 && (F = 1);
        let A = o ? 2 : G + F;
        if (o ? b = I.replace(t.leadingSpaceTab, "") : y || (I = I.slice(F), b = I), y && t.blankLine.test(T)) do
          e = e.slice(T.length + 1), T = He(e);
        while (e && t.blankLine.test(T));
        else if (e) {
          let he = t.nextBulletRegex(A), de = t.hrRegex(A), gt = t.fencesBeginRegex(A), kt = (o ? t.pedanticHeadingBeginRegex : t.headingBeginRegex)(A), mt = t.htmlBeginRegex(A), sn = t.blockquoteBeginRegex(A), re = false, B = o ? -2 : -1, be = 0, ye = 0, Se = "";
          for (; e; ) {
            let ve = He(e);
            if (T = o ? ve.replace(t.listReplaceNesting, "  ") : ve, he.test(T) || sn.test(T) || gt.test(T) || kt.test(T) || mt.test(T) || de.test(T)) break;
            let se = o ? T : qe(T, 0, t);
            if (se.search(t.nonSpaceChar) >= A || t.blankLine.test(T)) b += `
` + se.slice(A), re = false;
            else {
              if (y) break;
              let ee = c && t.tableDelimiterRow.test(T);
              if (!o && !re) {
                let N = false, W = "";
                for (let v of b.slice(ye).split(`
`)) {
                  if (Se = tn(Se, v, this.rules), B === -2) continue;
                  let oe = v.search(t.nonSpaceChar);
                  if (ye += v.length + 1, W && (oe < 0 || oe >= B)) {
                    W = tn(W, v.slice(B), this.rules);
                    continue;
                  }
                  if (W = "", ee && oe < 0 && B > 0 && !be) {
                    N = true;
                    continue;
                  }
                  if (N && oe >= B + 4) continue;
                  if (N = false, B >= 0 && oe >= 0) {
                    let U = v.slice(oe);
                    if (oe >= B + 4 || en(U, t, ee) || ee && t.blockquoteListItemStart.test(U) && !t.listInterruptsParagraph.test(U)) continue;
                  }
                  B = -1;
                  let X = ee ? De(v, S + A) : v, ae = X.includes("	") ? X : nn(X, de, this.rules), Ce = ae.search(t.nonSpaceChar);
                  if (Ce < 0) continue;
                  let Ie = ae.slice(Ce);
                  if (Ce < 4 && en(Ie, t, ee)) {
                    B = X.length - Ie.length;
                    let U = X.indexOf(">");
                    ee && U >= 0 && U < B && (B = U), be = ae === X ? B + 4 : 0;
                  } else if (ee && ae !== X && !t.blockquoteStart.test(X)) {
                    if (Ie[0] === "<") {
                      let U = ae + b.slice(ye - 1);
                      n.html.exec(U)?.[0] === U && (W = "?");
                    } else W = t.blockquoteFenceOpen.exec(ae)?.[1] ?? "";
                    B = X.length - ae.length, be = 0, N = true;
                  } else Ce < 4 && "`~<".includes(Ie[0]) && (B = -2);
                }
                if (W || Se && Se !== "?") break;
                N && (B = -1);
              }
              let ie = I;
              if (!o && !b.includes(`
`) && !I.includes("	") && (ie = nn(I, de, this.rules), t.blankLine.test(ie))) break;
              let Ze = !re && ie.replace(t.tabCharGlobal, "    ").search(t.nonSpaceChar) >= 4;
              if (!re) {
                if (Ze && B < 0 || gt.test(ie) || kt.test(ie) || mt.test(ie) || de.test(ie)) break;
                if (!o) {
                  let N = I.replace(t.nestedContainerMarkers, "");
                  if (n.fences.test(N) || n.heading.test(N) || n.hr.test(N)) break;
                }
              }
              let Ge = !o && t.listSetextUnderline.test(T) && (Ze || re || !T.includes("	") && n.lheading.test(`${I}
${T}`)) ? " ".repeat(Ze ? be : B >= 0 && !be ? 0 : 4) + T.trimStart() : T;
              ee && ((R ?? (R = /* @__PURE__ */ new Set())).add(b.length + 1), Ge = T.trimStart());
              let We = !o && !re && se.startsWith("    ") ? n.list.exec(I) : null;
              if (We?.[2]) {
                let N = We[1].length, W = qe(We[2], N, t), v = W.search(t.nonSpaceChar);
                v > 0 && v <= 4 && !t.nestedBlockMarker.test(W.slice(v)) && se.search(t.nonSpaceChar) >= N + v && t.listInterruptsParagraph.test(se.slice(N + v)) && (Ge = `    ${se}`);
              }
              b += `
` + Ge, ye = b.length + 1, re = true;
            }
            y = t.blankLine.test(T), e = e.slice(ve.length + 1), I = se.slice(A);
          }
        }
        let pe = M.slice(0, M.length - e.length);
        if (f.loose || (f.loose = $, $ = t.doubleBlankLine.test(pe)), R || c && b.includes("	") && b.split(`
`).some((he) => t.tableDelimiterRow.test(he.trimStart().replace(t.nestedContainerMarkers, "")))) {
          let he = f.items.length;
          L[he] = (de) => R?.has(f.items[he].text.length - de) ? -1 : S + A;
        }
        f.items.push({ type: "list_item", raw: pe, task: !!u && t.listIsTask.test(b), loose: false, text: b, tokens: [] }), k && E.push(A);
      }
      let m = f.items.at(-1);
      if (m) m.raw = ze(m.raw), m.text = ze(m.text);
      else return;
      f.raw = ze(l.slice(0, l.length - e.length));
      let z = [];
      for (let b = 0; b < f.items.length; b++) {
        let R = f.items[b];
        r.top = false, z.push(i.length), r.lineColumn = L[b];
        try {
          R.tokens = this.lexer.blockTokens(R.text, []);
        } finally {
          r.lineColumn = P, r.top = x;
        }
        if (k && R.raw.includes("	") && R.tokens.some((S) => S.type === "code") && dr(R.tokens, R.text, R.raw, E[b], t), !f.loose) {
          for (let S of R.tokens) if (S.type === "space" && t.anyLine.test(S.raw)) {
            f.loose = true;
            break;
          }
        }
      }
      for (let b = 0; b < f.items.length; b++) {
        let R = f.items[b], S = R.tokens[0];
        if (R.task && (S?.type === "text" || S?.type === "paragraph")) {
          R.text = R.text.replace(t.listReplaceTask, ""), S.raw = S.raw.replace(t.listReplaceTask, ""), S.text = S.text.replace(t.listReplaceTask, "");
          for (let C = z[b]; C < i.length; C++) if (i[C].tokens === S.tokens) {
            i[C].src = i[C].src.replace(t.listReplaceTask, "");
            break;
          }
          let M = t.listTaskCheckbox.exec(R.raw);
          if (M) {
            let C = { type: "checkbox", raw: M[0] + " ", checked: M[0][1] === "x" || M[0][1] === "X" };
            R.checked = C.checked, f.loose ? S.tokens ? (S.raw = C.raw + S.raw, S.text = C.raw + S.text, S.tokens.unshift(C)) : R.tokens.unshift({ type: "paragraph", raw: C.raw, text: C.raw, tokens: [C] }) : R.tokens.unshift(C);
          }
        } else R.task && (R.task = false);
        if (f.loose) {
          R.loose = true;
          for (let M of R.tokens) M.type === "text" && (M.type = "paragraph");
        }
      }
      return f;
    }
  }
  html(e) {
    let n = this.rules.block.html.exec(e);
    if (n) {
      let t = this.lexer.state.lastToken?.type;
      if (!this.options.pedantic && (t === "paragraph" || t === "text") && !this.rules.other.htmlBeginRegex(4).test(e)) return;
      let s = ot(n[0]);
      return { type: "html", block: true, raw: s, pre: n[1] === "pre" || n[1] === "script" || n[1] === "style", text: s };
    }
  }
  def(e) {
    let n = this.rules.block.def.exec(e);
    if (n) {
      if (!this.rules.other.startAngleBracket.test(n[2]) && at(n[2], "()") !== -1) return;
      let t = xe(n[1], this.options.pedantic), s = n[2] ? n[2].replace(this.rules.other.hrefBrackets, "$1").replace(this.rules.inline.anyPunctuation, "$1") : "", r = n[3] ? n[3].substring(1, n[3].length - 1).replace(this.rules.inline.anyPunctuation, "$1") : n[3];
      return { type: "def", tag: t, raw: Q(n[0], `
`), href: s, title: r };
    }
  }
  table(e) {
    let { block: n, other: t } = this.rules, s;
    if (this.options.gfm && !this.options.pedantic) {
      let h = e.includes(`
`) && t.tableHeader.exec(e);
      if (!h) return;
      if (s = Fe(h, this.rules), !s || je(e, this.lexer?.state)) {
        this.lexer && (this.lexer.state.rejectedTable = h[0]);
        return;
      }
    }
    let r = n.table.exec(e);
    if (!r || (s ?? (s = Fe(r, this.rules)), !s)) return;
    let [i, o] = s, u = r[3] && t.tableContent.test(r[3]) ? r[3].replace(t.tableRowBlankLine, "").split(`
`) : [], c = o.map((h) => t.tableAlignRight.test(h) ? "right" : t.tableAlignCenter.test(h) ? "center" : t.tableAlignLeft.test(h) ? "left" : null), l = (h, p) => h.map((f, d) => ({ text: f, tokens: this.lexer.inline(f), header: p, align: c[d] }));
    return { type: "table", raw: Q(r[0], `
`), header: l(i, true), align: c, rows: u.map((h) => l($e(h, i.length), false)) };
  }
  lheading(e) {
    let { block: n, other: t } = this.rules, r = (!this.options.pedantic && this.lexer?.state.lastToken?.type === "def" ? n.lheadingAfterDef : n.lheading).exec(e);
    if (r) {
      if (this.options.gfm && !this.options.pedantic && t.tableDelimiter.test(r[1])) for (let o = 0, u; (u = r[1].indexOf(`
`, o)) >= 0; o = u + 1) {
        let c = t.tableHeader.exec(r[1].slice(o));
        if (c && !je(e.slice(o), this.lexer?.state)) {
          if (Fe(c, this.rules)) {
            this.lexer && (this.lexer.state.lheadingTableStop = e.length - o);
            return;
          }
          break;
        }
      }
      let i = r[1].trim();
      return !this.options.pedantic && i.includes(`
`) && (i = i.replace(t.setextContinuationIndent, `
`)), { type: "heading", raw: Q(r[0], `
`), depth: r[2].charAt(0) === "=" ? 1 : 2, text: i, tokens: this.lexer.inline(i) };
    }
  }
  paragraph(e) {
    let { block: n, other: t } = this.rules, s = this.lexer.state.rejectedTable, i = (s && e.startsWith(s) ? Lt(n.paragraph) : n.paragraph).exec(e);
    if (i) {
      let o = i[1].endsWith(`
`) ? i[1].slice(0, -1) : i[1], u = o.indexOf(`
`) === -1 && o.charCodeAt(0) > 32 ? o : o.replace(t.leadingSpaceTabGlobal, "");
      return { type: "paragraph", raw: i[0], text: u, tokens: this.lexer.inline(u) };
    }
  }
  text(e) {
    let { block: n, other: t } = this.rules, s = n.text.exec(e);
    if (s) {
      let r = this.lexer?.state, i = this.options.gfm && !this.options.pedantic, o = t.textIndentedContinuation.exec(e.slice(s[0].length))?.[0] ?? "", u = s[0] + o;
      if (o && i) {
        let l = u.lastIndexOf(`
`), h = e.slice(l + 1);
        Fe(t.tableHeader.exec(h), this.rules) && !je(h, r) && (u = u.slice(0, l));
      }
      let c = u;
      return i && (o || je(e, r) || r?.inBlockquote && r.lastToken?.type === "text") ? c = u.replace(t.leadingSpaceTabGlobal, "") : o && (c = s[0] + o.replace(t.codeRemoveIndent, "")), { type: "text", raw: u, text: c, tokens: this.lexer.inline(c) };
    }
  }
  escape(e) {
    if (e.charCodeAt(0) !== 92) return;
    let n = this.rules.inline.escape.exec(e);
    if (n) return { type: "escape", raw: n[0], text: n[1] };
  }
  tag(e) {
    if (e.charCodeAt(0) !== 60) return;
    if (this.rules.inline.tag === Ne) {
      let t = ut(this, e);
      if (t && !we(t, t.src.length - e.length)) return;
    }
    let n = this.rules.inline.tag.exec(e);
    if (n) return !this.lexer.state.inLink && this.rules.other.startATag.test(n[0]) ? this.lexer.state.inLink = true : this.lexer.state.inLink && this.rules.other.endATag.test(n[0]) && (this.lexer.state.inLink = false), !this.lexer.state.inRawBlock && this.rules.other.startPreScriptTag.test(n[0]) ? this.lexer.state.inRawBlock = true : this.lexer.state.inRawBlock && this.rules.other.endPreScriptTag.test(n[0]) && (this.lexer.state.inRawBlock = false), { type: "html", raw: n[0], inLink: this.lexer.state.inLink, inRawBlock: this.lexer.state.inRawBlock, block: false, text: n[0] };
  }
  link(e) {
    if (this.lexer.state.linkParenPossible === false) return;
    let n = e.charCodeAt(0);
    if (n !== 91 && n !== 33) return;
    let t = this.rules.inline.link.exec(e);
    if (t) {
      let s = t[0].charAt(0) === "!" ? 2 : 1;
      if (!this.options.pedantic && rn(e, t[1], s, this.rules, this)) return;
      let r = t[2].trim();
      if (!this.options.pedantic && this.rules.other.startAngleBracket.test(r)) {
        if (!this.rules.other.endAngleBracket.test(r)) return;
        let c = Q(r.slice(0, -1), "\\");
        if ((r.length - c.length) % 2 === 0) return;
      } else {
        let c = at(t[2], "()");
        if (c === -2) return;
        if (c > -1) {
          let h = (t[0].charAt(0) === "!" ? 5 : 4) + t[1].length + c;
          t[2] = t[2].substring(0, c), t[0] = t[0].substring(0, h).trim(), t[3] = "";
        }
      }
      let i = Q(t[0].slice(0, -1), "\\");
      if ((t[0].length - i.length) % 2 === 0) return;
      let o = t[2], u = "";
      if (this.options.pedantic) {
        let c = this.rules.other.pedanticHrefTitle.exec(o);
        c && (o = c[1], u = c[3]);
      } else u = t[3] ? t[3].slice(1, -1) : "";
      return this.options.pedantic && (o = o.trim()), this.rules.other.startAngleBracket.test(o) && (this.options.pedantic && !this.rules.other.endAngleBracket.test(r) ? o = o.slice(1) : o = o.slice(1, -1)), Yt(t, { href: o && o.replace(this.rules.inline.anyPunctuation, "$1"), title: u && u.replace(this.rules.inline.anyPunctuation, "$1") }, t[0], this.lexer, this.rules);
    }
  }
  reflink(e, n) {
    let t = e.charCodeAt(0);
    if (t !== 91 && t !== 33) return;
    let s;
    if ((s = this.rules.inline.reflink.exec(e)) || (s = this.rules.inline.nolink.exec(e))) {
      let r = s[0].charAt(0) === "!" ? 2 : 1;
      if (!this.options.pedantic && rn(e, s[1], r, this.rules, this)) return;
      let i = n[xe(s[2] || s[1], this.options.pedantic)];
      if (!i) {
        let o = s[0].charAt(0);
        return { type: "text", raw: o, text: o };
      }
      return Yt(s, i, s[0], this.lexer, this.rules);
    }
  }
  emStrong(e, n, t = "") {
    let s = e[0];
    if (s !== "*" && s !== "_") return;
    let r = n.length - e.length, i = Me(this, n, s);
    if (i <= r) return;
    let o = this.rules.inline.emStrongLDelim.exec(e);
    if (!o || !o[1] && !o[2] && !o[3] && !o[4]) return;
    let u = t === s, c = r;
    for (; !this.options.pedantic && c > 0 && n[c - 1] === s; ) c--;
    let l = [...n.slice(Math.max(0, c - 2), c)].at(-1) ?? "", h = l === "*" || l === "_" || this.rules.inline.punctuation.test(l);
    c < r && (t = l);
    let p = c < r ? h : t === "*" || t === "_" || this.rules.inline.punctuation.test(t);
    if (o[4] && this.rules.other.unicodeAlphaNumeric.test(t)) return;
    let f = o[1] || o[3] || "";
    if (!f || !t || p) {
      let d = [...o[0]].length - 1, P, x, L = d, $ = 0, k = 0, E = 0, m = 0, z = s === "*" ? "_" : "*", b = r - c + d, R = !this.options.pedantic && !!l.trim() && (!!f || s === "*" && !h), S = s === "*" ? this.rules.inline.emStrongRDelimAst : this.rules.inline.emStrongRDelimUnd, M = r + d;
      if (i < M) return;
      n = n.slice(-1 * e.length + d);
      let C = i - M;
      for (S.lastIndex = 0; (o = S.exec(n)) !== null && !(o.index > C); ) {
        if (P = o[1] || o[2] || o[3] || o[4] || o[5] || o[6], !P) continue;
        x = [...P].length;
        let G = x > L - d, I = x <= k && !!((E + x) % 3 || !(E % 3 || x % 3));
        if (I) {
          for (; m < o.index && n[m] !== z; ) m++;
          I = m >= o.index;
        }
        if (o[3] || o[4]) {
          L += x;
          continue;
        } else if ((o[5] || o[6] || R && G) && b % 3 && !((b + x) % 3)) {
          if (u && (o[5] || o[6])) break;
          I ? ($ -= x, k -= x) : ($ += x, !this.options.pedantic && (o[5] || o[6]) && (k += x, E = x));
          continue;
        }
        if (I && L <= x) {
          if (x !== k || S.lastIndex > C) break;
          k = 0, $ -= x, C = n.indexOf(s, S.lastIndex);
          continue;
        }
        if (L -= x, G && (k = 0), L > 0) continue;
        x = Math.min(x, x + L + $);
        let y = [...o[0]][0].length, T = e.slice(0, d + o.index + y + x);
        if (Math.min(d, x) % 2) {
          let A = T.slice(1, -1);
          return { type: "em", raw: T, text: A, tokens: this.lexer.inlineTokens(A) };
        }
        let F = T.slice(2, -2);
        return { type: "strong", raw: T, text: F, tokens: this.lexer.inlineTokens(F) };
      }
    }
  }
  codespan(e) {
    if (e.charCodeAt(0) !== 96) return;
    let n = this.rules.inline.code.exec(e);
    if (n) {
      let t = n[2].replace(this.rules.other.newLineCharGlobal, " "), s = this.rules.other.nonSpaceChar.test(t), r = this.rules.other.startingSpaceChar.test(t) && this.rules.other.endingSpaceChar.test(t);
      return s && r && (t = t.substring(1, t.length - 1)), { type: "codespan", raw: n[0], text: t };
    }
  }
  br(e) {
    let n = e.charCodeAt(0);
    if (n !== 32 && n !== 92 && n !== 10) return;
    let t = this.rules.inline.br.exec(e);
    if (t) return { type: "br", raw: t[0] };
  }
  del(e, n, t = "") {
    if (e.charCodeAt(0) !== 126) return;
    let s = n.length - e.length, r = Be(this, n);
    if (r <= s) return;
    let i = this.rules.inline.delLDelim.exec(e);
    if (!i) return;
    if (!(i[1] || "") || !t || t === "*" || t === "_" || s > 0 && n[s - 1] === "_" || this.rules.inline.punctuation.test(t)) {
      let u = [...i[0]].length - 1, c, l, h = u, p = this.rules.inline.delRDelim, f = s + u;
      if (r < f) return;
      n = n.slice(-1 * e.length + u);
      let d = r - f;
      for (p.lastIndex = 0; (i = p.exec(n)) !== null && !(i.index > d); ) {
        if (c = i[1] || i[2] || i[3] || i[4] || i[5] || i[6], !c || (l = [...c].length, l !== u)) continue;
        if (i[3] || i[4]) {
          h += l;
          continue;
        }
        if (h -= l, h > 0) continue;
        l = Math.min(l, l + h);
        let P = [...i[0]][0].length, x = e.slice(0, u + i.index + P + l), L = x.slice(u, -u);
        return { type: "del", raw: x, text: L, tokens: this.lexer.inlineTokens(L) };
      }
    }
  }
  autolink(e) {
    if (e.charCodeAt(0) !== 60) return;
    let n = this.rules.inline.autolink.exec(e);
    if (n) {
      let t, s;
      return n[2] === "@" ? (t = n[1], s = "mailto:" + t) : (t = n[1], s = t), { type: "link", raw: n[0], text: t, href: s, autolink: true, tokens: [{ type: "text", raw: t, text: t }] };
    }
  }
  url(e) {
    let n;
    if (n = this.rules.inline.url.exec(e)) {
      let t, s;
      return n[2] === "@" ? (t = n[0], s = "mailto:" + t) : (t = n[0].slice(0, Ut(n[0])), n[1] === "www." ? s = "http://" + t : s = t), { type: "link", raw: t, text: t, href: s, autolink: true, tokens: [{ type: "text", raw: t, text: t }] };
    }
  }
  inlineText(e) {
    return dt(e, this.rules.inline.text, this.lexer.state.inRawBlock);
  }
};
function dt(a3, e, n) {
  let t = e.exec(a3);
  if (t) return { type: "text", raw: t[0], text: n ? t[0] : Wt(t[0]), escaped: n };
}
var _e2, _t2, _n2, _a_instances, r_fn, o_fn, l_fn, i_fn, a_fn, u_fn, c_fn, s_fn, _a;
var q = (_a = class {
  constructor(e) {
    __privateAdd(this, _a_instances);
    __publicField(this, "tokens");
    __publicField(this, "options");
    __publicField(this, "state");
    __publicField(this, "inlineQueue");
    __publicField(this, "tokenizer");
    __privateAdd(this, _e2);
    __privateAdd(this, _t2);
    __privateAdd(this, _n2, false);
    this.tokens = [], this.tokens.links = /* @__PURE__ */ Object.create(null), this.options = e || j, this.options.tokenizer = this.options.tokenizer || new w(), this.tokenizer = this.options.tokenizer, this.tokenizer.options = this.options, this.tokenizer.lexer = this, this.inlineQueue = [], this.state = { inLink: false, inRawBlock: false, linkEmitted: false, linkParenPossible: true, top: true, inBlockquote: false };
    let n = { other: O, block: Te.normal, inline: J.normal };
    this.options.pedantic ? (n.block = Te.pedantic, n.inline = J.pedantic) : this.options.gfm && (n.block = Te.gfm, this.options.breaks ? n.inline = J.breaks : n.inline = J.gfm), this.tokenizer.rules = n;
  }
  static get rules() {
    return { block: Te, inline: J };
  }
  static lex(e, n) {
    return new _a(n).lex(e);
  }
  static lexInline(e, n) {
    let t = new _a(n);
    return e.includes("\r") && (e = e.replace(O.carriageReturn, `
`)), t.inlineTokens(e);
  }
  lex(e) {
    e = e.replace(O.carriageReturn, `
`), this.blockTokens(e, this.tokens);
    for (let n = 0; n < this.inlineQueue.length; n++) {
      let t = this.inlineQueue[n];
      this.state.inRawBlock = false, this.inlineTokens(t.src, t.tokens);
    }
    return this.inlineQueue = [], this.tokens;
  }
  blockTokens(e, n = [], t = false) {
    this.tokenizer.lexer = this;
    let s = this.state.lastToken;
    this.options.pedantic && (e = e.replace(O.tabCharGlobal, "    ").replace(O.spaceLine, ""));
    let r = false, i = 0, o = 1 / 0, u, c = this.options.gfm && !this.options.pedantic && this.tokenizer.paragraph === w.prototype.paragraph;
    for (; e; ) {
      if (e.length < o) o = e.length;
      else {
        __privateMethod(this, _a_instances, s_fn).call(this, e.charCodeAt(0));
        break;
      }
      this.state.lastToken = n.at(-1);
      let l;
      if (this.options.extensions?.block?.some((p) => (l = p.call({ lexer: this }, e, n)) ? (e = e.substring(l.raw.length), n.push(l), r = false, true) : false)) continue;
      if (l = this.tokenizer.space(e)) {
        e = e.substring(l.raw.length);
        let p = n.at(-1);
        l.raw.length === 1 && p !== void 0 ? (p.raw += l.raw, p === __privateGet(this, _t2) && __privateSet(this, _n2, l.raw === `
`)) : (n.push(l), r = false);
        continue;
      }
      if (l = this.tokenizer.code(e)) {
        e = e.substring(l.raw.length);
        let p = n.at(-1);
        p?.type === "paragraph" || p?.type === "text" ? (__privateMethod(this, _a_instances, r_fn).call(this, p, l.raw), p.text += `
` + l.text, this.inlineQueue.at(-1).src = p.text, r && l.raw.includes(`
`) && O.lheadingContInterrupt.test(l.raw) && (r = false)) : (n.push(l), r = false);
        continue;
      }
      if (l = this.tokenizer.fences(e)) {
        e = e.substring(l.raw.length), n.push(l), r = false;
        continue;
      }
      if (l = this.tokenizer.heading(e)) {
        e = e.substring(l.raw.length), n.push(l), r = false;
        continue;
      }
      if (l = this.tokenizer.hr(e)) {
        e = e.substring(l.raw.length), n.push(l), r = false;
        continue;
      }
      if (l = this.tokenizer.blockquote(e)) {
        e = e.substring(l.raw.length), n.push(l), r = false;
        continue;
      }
      if (l = this.tokenizer.list(e)) {
        e = e.substring(l.raw.length), n.push(l), r = false;
        continue;
      }
      if (l = this.tokenizer.html(e)) {
        e = e.substring(l.raw.length), n.push(l), r = false;
        continue;
      }
      if (l = this.tokenizer.def(e)) {
        e = e.substring(l.raw.length);
        let p = n.at(-1);
        p?.type === "paragraph" || p?.type === "text" ? (__privateMethod(this, _a_instances, r_fn).call(this, p, l.raw), p.text += `
` + l.raw, this.inlineQueue.at(-1).src = p.text, r && l.raw.includes(`
`) && O.lheadingContInterrupt.test(l.raw) && (r = false)) : (this.tokens.links[l.tag] || (this.tokens.links[l.tag] = { href: l.href, title: l.title }), n.push(l), r = false);
        continue;
      }
      if (l = this.tokenizer.table(e)) {
        e = e.substring(l.raw.length), n.push(l), r = false;
        continue;
      }
      if (r && e.length < i && (r = false, i = 0), !r) {
        if (l = this.tokenizer.lheading(e)) {
          e = e.substring(l.raw.length), n.push(l), i = 0;
          continue;
        }
        this.state.lheadingTableStop ? (i = this.state.lheadingTableStop, this.state.lheadingTableStop = void 0) : i = 0;
      }
      let h = e;
      if (this.options.extensions?.startBlock) {
        let p = 1 / 0, f = e.slice(1), d;
        this.options.extensions.startBlock.forEach((P) => {
          d = P.call({ lexer: this }, f), typeof d == "number" && d >= 0 && (p = Math.min(p, d));
        }), p < 1 / 0 && p >= 0 && (h = e.substring(0, p + 1));
      }
      if (this.state.top && (l = this.tokenizer.paragraph(h))) {
        let p = n.at(-1);
        (t || p === u && c) && p?.type === "paragraph" ? (__privateMethod(this, _a_instances, r_fn).call(this, p, l.raw), p.text += `
` + l.text, this.inlineQueue.pop(), this.inlineQueue.at(-1).src = p.text, u = p) : (n.push(l), u = l), t = h.length !== e.length, e = e.substring(l.raw.length), r = false;
        continue;
      }
      if (l = this.tokenizer.text(e)) {
        e = e.substring(l.raw.length), e.indexOf(`
`, 1) !== -1 && (__privateGet(this, _e2) ?? __privateSet(this, _e2, !this.options.pedantic && this.tokenizer.lheading === w.prototype.lheading && this.tokenizer.space === w.prototype.space && this.tokenizer.code === w.prototype.code && this.tokenizer.hr === w.prototype.hr && this.tokenizer.list === w.prototype.list && this.tokenizer.html === w.prototype.html && this.tokenizer.def === w.prototype.def && this.tokenizer.table === w.prototype.table && this.tokenizer.text === w.prototype.text), __privateGet(this, _e2) && (r ? O.lheadingLineInterrupt.test(l.raw) && (r = false) : !O.lheadingStartBlocker.test(l.raw) && !O.lheadingLineInterrupt.test(l.raw) && (r = true)));
        let p = n.at(-1);
        p?.type === "text" ? (__privateMethod(this, _a_instances, r_fn).call(this, p, l.raw), p.text += `
` + l.text, this.inlineQueue.pop(), this.inlineQueue.at(-1).src = p.text) : n.push(l);
        continue;
      }
      if (e) {
        __privateMethod(this, _a_instances, s_fn).call(this, e.charCodeAt(0));
        break;
      }
    }
    return this.state.top = true, this.state.rejectedTable = void 0, this.state.lastToken = s, n;
  }
  inline(e, n = []) {
    return this.inlineQueue.push({ src: e, tokens: n }), n;
  }
  inlineTokens(e, n = []) {
    this.tokenizer.lexer = this;
    let t = this.state.linkParenPossible;
    this.state.linkParenPossible = e.includes(")");
    try {
      return __privateMethod(this, _a_instances, l_fn).call(this, e, n);
    } finally {
      this.state.linkParenPossible = t;
    }
  }
}, _e2 = new WeakMap(), _t2 = new WeakMap(), _n2 = new WeakMap(), _a_instances = new WeakSet(), r_fn = function(e, n) {
  let t = e === __privateGet(this, _t2) ? __privateGet(this, _n2) : e.raw.endsWith(`
`);
  e.raw += (t ? "" : `
`) + n, __privateSet(this, _t2, e), __privateSet(this, _n2, n.length > 0 ? n.endsWith(`
`) : true);
}, o_fn = function(e) {
  if (!e.includes("[")) return false;
  let n = this.tokenizer.rules.inline.link;
  for (let t of e.matchAll(this.tokenizer.rules.inline.blockSkip)) if (n.test(t[0]) && e.charAt(t.index - 1) !== "!") return true;
  for (let t of e.matchAll(this.tokenizer.rules.inline.reflinkSearch)) {
    let s = t[0], r = s.lastIndexOf("[");
    if (!(s.charAt(0) === "!" || !Object.hasOwn(this.tokens.links, xe(s.slice(r + 1, -1), this.options.pedantic))) && !(r > 1 && __privateMethod(this, _a_instances, o_fn).call(this, s.slice(1, r - 1)))) return true;
  }
  return false;
}, l_fn = function(e, n) {
  let t = e.includes("*") || e.includes("_") || e.includes("~"), s = e.indexOf("<"), r = s !== -1 && e.indexOf("<", s + 1) !== -1 ? { src: e, currentSrc: e } : void 0, i = this.tokenizer.emStrong === w.prototype.emStrong && this.tokenizer.del === w.prototype.del, o = t || this.options.hooks?.emStrongMask || !i ? __privateMethod(this, _a_instances, c_fn).call(this, e, r) : e;
  if (!t && !r) return __privateMethod(this, _a_instances, a_fn).call(this, e, o, n, false);
  let u = t && i && !this.options.extensions?.inline?.length && this.tokenizer.escape === w.prototype.escape && this.tokenizer.tag === w.prototype.tag && this.tokenizer.link === w.prototype.link && this.tokenizer.reflink === w.prototype.reflink && this.tokenizer.codespan === w.prototype.codespan && this.tokenizer.br === w.prototype.br && this.tokenizer.autolink === w.prototype.autolink && this.tokenizer.url === w.prototype.url && this.tokenizer.inlineText === w.prototype.inlineText, c = this.tokenizer;
  Qt(c, t ? o : void 0, r);
  try {
    return __privateMethod(this, _a_instances, a_fn).call(this, e, o, n, u, r);
  } finally {
    Kt(c);
  }
}, i_fn = function(e, n) {
  let t = e.at(-1);
  t?.type === "text" && !!t.escaped === this.state.inRawBlock ? (t.raw += n, t.text += n) : e.push({ type: "text", raw: n, text: n, escaped: this.state.inRawBlock });
}, a_fn = function(e, n, t, s, r) {
  let i = this.tokenizer.url === w.prototype.url && this.tokenizer.inlineText === w.prototype.inlineText && vt(this.tokenizer.rules.inline), o = e.length, u = i && e.includes("@") ? e.matchAll(i.bare) : void 0, c = u?.next().value, l = false, h = "", p = 1 / 0, f = -1;
  for (; e; ) {
    if (r && (r.currentSrc = e), e.length < p) p = e.length;
    else {
      __privateMethod(this, _a_instances, s_fn).call(this, e.charCodeAt(0));
      break;
    }
    l || (h = ""), l = false;
    let d;
    if (this.options.extensions?.inline?.some((k) => (d = k.call({ lexer: this }, e, t)) ? (e = e.substring(d.raw.length), t.push(d), true) : false)) continue;
    if (d = this.tokenizer.escape(e)) {
      e = e.substring(d.raw.length), t.push(d);
      continue;
    }
    if (d = this.tokenizer.tag(e)) {
      e = e.substring(d.raw.length), t.push(d);
      continue;
    }
    if (d = this.tokenizer.link(e)) {
      e = e.substring(d.raw.length), t.push(d);
      continue;
    }
    if (d = this.tokenizer.reflink(e, this.tokens.links)) {
      e = e.substring(d.raw.length);
      let k = t.at(-1);
      d.type === "text" && k?.type === "text" ? (k.raw += d.raw, k.text += d.text) : t.push(d);
      continue;
    }
    let P = s ? e[0] : "";
    if (P === "*" || P === "_") {
      let k = n.length - e.length;
      if (Me(this.tokenizer, n, P) <= k) {
        let m = 1;
        for (; m < e.length && e.charCodeAt(m) === P.charCodeAt(0); ) m++;
        __privateMethod(this, _a_instances, i_fn).call(this, t, e.substring(0, m)), e = e.substring(m), h = P, l = true;
        continue;
      } else if (k >= f) {
        let m = false;
        if (P === "_" && u && !this.state.inLink) {
          for (; c && c.index + c[0].length <= k; ) c = u.next().value;
          m = !!c && c.index + c[1].length <= k;
        }
        if (!m) {
          let z = 1;
          for (; z < e.length && e.charCodeAt(z) === P.charCodeAt(0); ) z++;
          if (f = k + z, z > 2) {
            let b = Xt(this.tokenizer, n, P, k + z), R = z - b;
            if (R > 0) {
              __privateMethod(this, _a_instances, i_fn).call(this, t, e.slice(0, R)), e = e.slice(R), P !== "_" && (h = P), l = true;
              continue;
            }
          }
        }
      }
    } else if (P === "~") {
      let k = n.length - e.length;
      if (Be(this.tokenizer, n) <= k) {
        let m = 1;
        for (; m < e.length && e.charCodeAt(m) === 126; ) m++;
        __privateMethod(this, _a_instances, i_fn).call(this, t, e.substring(0, m)), e = e.substring(m), h = P, l = true;
        continue;
      }
    }
    if (d = this.tokenizer.emStrong(e, n, h)) {
      e = e.substring(d.raw.length), t.push(d);
      continue;
    }
    if (d = this.tokenizer.codespan(e)) {
      e = e.substring(d.raw.length), t.push(d);
      continue;
    }
    if (d = this.tokenizer.br(e)) {
      e = e.substring(d.raw.length), t.push(d);
      continue;
    }
    if (d = this.tokenizer.del(e, n, h)) {
      e = e.substring(d.raw.length), t.push(d);
      continue;
    }
    if (d = this.tokenizer.autolink(e)) {
      e = e.substring(d.raw.length), t.push(d);
      continue;
    }
    let x = 1 / 0, L = 1 / 0;
    if (u && !this.state.inLink) {
      let k = o - e.length;
      for (; c && c.index + c[0].length <= k; ) c = u.next().value;
      c && (x = c.index + c[1].length - k, L = c.index + c[0].length - k);
    }
    if (!this.state.inLink && (!i || x <= 0 || i.urlStart.test(e)) && (d = this.tokenizer.url(e))) {
      e = e.substring(d.raw.length), t.push(d);
      continue;
    }
    let $ = e;
    if (this.options.extensions?.startInline) {
      let k = 1 / 0, E = e.slice(1), m;
      this.options.extensions.startInline.forEach((z) => {
        m = z.call({ lexer: this }, E), typeof m == "number" && m >= 0 && (k = Math.min(k, m));
      }), k < 1 / 0 && k >= 0 && ($ = e.substring(0, k + 1));
    }
    if (x > 0 && L < $.length && ($ = $.slice(0, x)), d = i ? dt($, i.text, this.state.inRawBlock) : this.tokenizer.inlineText($), d) {
      if (e = e.substring(d.raw.length), d.raw.slice(-1) !== "_") {
        let E = d.raw, m = E.charCodeAt(E.length - 1);
        h = m >= 56320 && m <= 57343 && E.length >= 2 && E.charCodeAt(E.length - 2) >= 55296 && E.charCodeAt(E.length - 2) <= 56319 ? E.slice(-2) : E.slice(-1);
      }
      l = true;
      let k = t.at(-1);
      k?.type === "text" ? (k.raw += d.raw, k.text += d.text) : t.push(d);
      continue;
    }
    if (e) {
      __privateMethod(this, _a_instances, s_fn).call(this, e.charCodeAt(0));
      break;
    }
  }
  return t;
}, u_fn = function(e, n, t) {
  let { blockSkip: s, tag: r, autolink: i } = this.tokenizer.rules.inline, o = r === Ne, u = i === ht, c = t && e !== n, l = "", h = 0, p;
  for (s.lastIndex = 0; p = s.exec(e); ) {
    let f = p.index + (p[2] ? p[2].length : 0), d = p.index + p[0].length;
    if (e.charAt(f) === "<") {
      let P = !o || !t || we(t, f), x = !u || !t || p[0] !== "<" || c && (t.lastGt ?? (t.lastGt = n.lastIndexOf(">"))) > f;
      if (!P && !x) {
        s.lastIndex = f + 1;
        continue;
      }
      let L = n.slice(f), $ = P && r.exec(L) || x && i.exec(L);
      if (!$) {
        s.lastIndex = f + 1;
        continue;
      }
      d = f + $[0].length, s.lastIndex = d;
    }
    l += e.slice(h, f) + "[" + "a".repeat(d - f - 2) + "]", h = d;
  }
  return l + e.slice(h);
}, c_fn = function(e, n) {
  let t = e;
  if (this.tokens.links && e.includes("[")) {
    let s = this.tokenizer.rules.inline.reflinkSearch, r = (i) => {
      let o = i.lastIndexOf("[");
      if (!Object.hasOwn(this.tokens.links, xe(i.slice(o + 1, -1), this.options.pedantic))) return i;
      if (o > 1 && i.charAt(0) !== "!") {
        let u = i.slice(1, o - 1);
        if (__privateMethod(this, _a_instances, o_fn).call(this, u)) return "[" + u.replace(s, r) + "][" + "a".repeat(i.length - o - 2) + "]";
      }
      return "[" + "a".repeat(i.length - 2) + "]";
    };
    t = t.replace(s, r);
  }
  return t = t.replace(this.tokenizer.rules.inline.anyPunctuationOutsideCode, (s, r, i) => i ? "+".repeat(s.length) : r ? r + s.slice(r.length, -r.length).replaceAll("`", "+") + r : s), t = __privateMethod(this, _a_instances, u_fn).call(this, t, e, n), t = this.options.hooks?.emStrongMask?.call({ lexer: this }, t) ?? t, t;
}, s_fn = function(e) {
  let n = "Infinite loop on byte: " + e;
  if (this.options.silent) console.error(n);
  else throw new Error(n);
}, _a);
function ft(a3, e = false) {
  let n;
  for (let t = 0; t < a3.length; t++) {
    let s = a3[t], r = s;
    if (s.type === "codespan" || s.type === "escape" || e && s.type === "text") {
      let i = D(s.text, true);
      i !== s.text && (r = { ...s, text: i });
    } else if (s.type === "link" && s.autolink) {
      let i = D(s.text, true), o = s.tokens, u = o && (o.length === 1 && o[0].type === "text" && o[0].text === s.text ? i !== s.text ? [{ ...o[0], text: i }] : o : ft(o, true));
      (i !== s.text || u !== o) && (r = u !== o ? { ...s, text: i, tokens: u } : { ...s, text: i });
    } else if ("tokens" in s && s.tokens) {
      let i = ft(s.tokens, e);
      i !== s.tokens && (r = { ...s, tokens: i });
    }
    r !== s ? (n || (n = a3.slice(0, t)), n.push(r)) : n && n.push(s);
  }
  return n || a3;
}
var K = class {
  constructor(e) {
    __publicField(this, "options");
    __publicField(this, "parser");
    this.options = e || j;
  }
  space(e) {
    return "";
  }
  code({ text: e, lang: n, escaped: t }) {
    let s = (n || "").trim().match(O.notSpaceStart)?.[0], r = e ? e.replace(O.endingNewline, "") + `
` : "";
    return s ? '<pre><code class="language-' + D(s) + '">' + (t ? r : D(r, true)) + `</code></pre>
` : "<pre><code>" + (t ? r : D(r, true)) + `</code></pre>
`;
  }
  blockquote({ tokens: e }) {
    return `<blockquote>
${this.parser.parse(e)}</blockquote>
`;
  }
  html({ text: e }) {
    return e;
  }
  def(e) {
    return "";
  }
  heading({ tokens: e, depth: n }) {
    return `<h${n}>${this.parser.parseInline(e)}</h${n}>
`;
  }
  hr(e) {
    return `<hr>
`;
  }
  list(e) {
    let n = e.ordered, t = e.start, s = "";
    for (let o = 0; o < e.items.length; o++) {
      let u = e.items[o];
      s += this.listitem(u);
    }
    let r = n ? "ol" : "ul", i = n && t !== 1 ? ' start="' + t + '"' : "";
    return "<" + r + i + `>
` + s + "</" + r + `>
`;
  }
  listitem(e) {
    return `<li>${this.parser.parse(e.tokens)}</li>
`;
  }
  checkbox({ checked: e }) {
    return "<input " + (e ? 'checked="" ' : "") + 'disabled="" type="checkbox"> ';
  }
  paragraph({ tokens: e }) {
    return `<p>${this.parser.parseInline(e)}</p>
`;
  }
  table(e) {
    let n = "", t = "";
    for (let r = 0; r < e.header.length; r++) t += this.tablecell(e.header[r]);
    n += this.tablerow({ text: t });
    let s = "";
    for (let r = 0; r < e.rows.length; r++) {
      let i = e.rows[r];
      t = "";
      for (let o = 0; o < i.length; o++) t += this.tablecell(i[o]);
      s += this.tablerow({ text: t });
    }
    return s && (s = `<tbody>${s}</tbody>`), `<table>
<thead>
` + n + `</thead>
` + s + `</table>
`;
  }
  tablerow({ text: e }) {
    return `<tr>
${e}</tr>
`;
  }
  tablecell(e) {
    let n = this.parser.parseInline(e.tokens), t = e.header ? "th" : "td";
    return (e.align ? `<${t} align="${e.align}">` : `<${t}>`) + n + `</${t}>
`;
  }
  strong({ tokens: e }) {
    return `<strong>${this.parser.parseInline(e)}</strong>`;
  }
  em({ tokens: e }) {
    return `<em>${this.parser.parseInline(e)}</em>`;
  }
  codespan({ text: e }) {
    return `<code>${D(e, true)}</code>`;
  }
  br(e) {
    return "<br>";
  }
  del({ tokens: e }) {
    return `<del>${this.parser.parseInline(e)}</del>`;
  }
  link({ href: e, title: n, text: t, tokens: s, autolink: r }) {
    let i = r ? D(t, true) : this.parser.parseInline(s), o = it(e);
    if (o === null) return i;
    e = D(o, r);
    let u = '<a href="' + e + '"';
    return n && (u += ' title="' + D(n) + '"'), u += ">" + i + "</a>", u;
  }
  image({ href: e, title: n, text: t, tokens: s }) {
    s && (t = this.parser.parseInline(ft(s), this.parser.textRenderer));
    let r = it(e);
    if (r === null) return D(t);
    e = r;
    let i = `<img src="${D(e)}" alt="${D(t)}"`;
    return n && (i += ` title="${D(n)}"`), i += ">", i;
  }
  text(e) {
    return "tokens" in e && e.tokens ? this.parser.parseInline(e.tokens) : "escaped" in e && e.escaped ? e.text : D(e.text);
  }
};
var Y = class {
  constructor() {
    __publicField(this, "parser");
  }
  strong({ text: e, tokens: n }) {
    return n ? this.parser.parseInline(n, this) : e;
  }
  em({ text: e, tokens: n }) {
    return n ? this.parser.parseInline(n, this) : e;
  }
  codespan({ text: e }) {
    return e;
  }
  del({ text: e, tokens: n }) {
    return n ? this.parser.parseInline(n, this) : e;
  }
  html({ text: e }) {
    return e;
  }
  text({ text: e }) {
    return e;
  }
  link({ text: e, tokens: n }) {
    return n ? this.parser.parseInline(n, this) : e;
  }
  image({ text: e, tokens: n }) {
    return n ? this.parser.parseInline(n, this) : e;
  }
  br() {
    return `
`;
  }
  checkbox({ raw: e }) {
    return e;
  }
};
var H = class a2 {
  constructor(e) {
    __publicField(this, "options");
    __publicField(this, "renderer");
    __publicField(this, "textRenderer");
    this.options = e || j, this.options.renderer = this.options.renderer || new K(), this.renderer = this.options.renderer, this.renderer.options = this.options, this.renderer.parser = this, this.textRenderer = new Y(), this.textRenderer.parser = this;
  }
  static parse(e, n) {
    return new a2(n).parse(e);
  }
  static parseInline(e, n) {
    return new a2(n).parseInline(e);
  }
  parse(e) {
    this.renderer.parser = this;
    let n = "";
    for (let t = 0; t < e.length; t++) {
      let s = e[t], r = this.options.extensions?.renderers;
      if (r && Object.hasOwn(r, s.type) && r[s.type]) {
        let o = s, u = r[o.type].call({ parser: this }, o);
        if (u !== false || !["space", "hr", "heading", "code", "table", "blockquote", "list", "checkbox", "html", "def", "paragraph", "text"].includes(o.type)) {
          n += u === false ? "" : u ?? "";
          continue;
        }
      }
      let i = s;
      switch (i.type) {
        case "space": {
          n += this.renderer.space(i);
          break;
        }
        case "hr": {
          n += this.renderer.hr(i);
          break;
        }
        case "heading": {
          n += this.renderer.heading(i);
          break;
        }
        case "code": {
          n += this.renderer.code(i);
          break;
        }
        case "table": {
          n += this.renderer.table(i);
          break;
        }
        case "blockquote": {
          n += this.renderer.blockquote(i);
          break;
        }
        case "list": {
          n += this.renderer.list(i);
          break;
        }
        case "checkbox": {
          n += this.renderer.checkbox(i);
          break;
        }
        case "html": {
          n += this.renderer.html(i);
          break;
        }
        case "def": {
          n += this.renderer.def(i);
          break;
        }
        case "paragraph": {
          n += this.renderer.paragraph(i);
          break;
        }
        case "text": {
          n += this.renderer.text(i);
          break;
        }
        default: {
          let o = 'Token with "' + i.type + '" type was not found.';
          if (this.options.silent) return console.error(o), "";
          throw new Error(o);
        }
      }
    }
    return n;
  }
  parseInline(e, n = this.renderer) {
    n.parser = this;
    let t = "";
    for (let s = 0; s < e.length; s++) {
      let r = e[s], i = this.options.extensions?.renderers;
      if (i && Object.hasOwn(i, r.type) && i[r.type]) {
        let u = i[r.type].call({ parser: this }, r);
        if (u !== false || !["escape", "html", "link", "image", "checkbox", "strong", "em", "codespan", "br", "del", "text"].includes(r.type)) {
          t += u === false ? "" : u ?? "";
          continue;
        }
      }
      let o = r;
      switch (o.type) {
        case "escape": {
          t += n.text(o);
          break;
        }
        case "html": {
          t += n.html(o);
          break;
        }
        case "link": {
          t += n.link(o);
          break;
        }
        case "image": {
          t += n.image(o);
          break;
        }
        case "checkbox": {
          t += n.checkbox(o);
          break;
        }
        case "strong": {
          t += n.strong(o);
          break;
        }
        case "em": {
          t += n.em(o);
          break;
        }
        case "codespan": {
          t += n.codespan(o);
          break;
        }
        case "br": {
          t += n.br(o);
          break;
        }
        case "del": {
          t += n.del(o);
          break;
        }
        case "text": {
          t += n.text(o);
          break;
        }
        default: {
          let u = 'Token with "' + o.type + '" type was not found.';
          if (this.options.silent) return console.error(u), "";
          throw new Error(u);
        }
      }
    }
    return t;
  }
};
var _a2;
var Z = (_a2 = class {
  constructor(e) {
    __publicField(this, "options");
    __publicField(this, "block");
    this.options = e || j;
  }
  preprocess(e) {
    return e;
  }
  postprocess(e) {
    return e;
  }
  processAllTokens(e) {
    return e;
  }
  emStrongMask(e) {
    return e;
  }
  provideLexer(e = this.block) {
    return e ? q.lex : q.lexInline;
  }
  provideParser(e = this.block) {
    return e ? H.parse : H.parseInline;
  }
}, __publicField(_a2, "passThroughHooks", /* @__PURE__ */ new Set(["preprocess", "postprocess", "processAllTokens", "emStrongMask"])), __publicField(_a2, "passThroughHooksRespectAsync", /* @__PURE__ */ new Set(["preprocess", "postprocess", "processAllTokens"])), _a2);
var gr = /* @__PURE__ */ new Set(["options", "parser"]);
var kr = /* @__PURE__ */ new Set(["options", "rules", "lexer"]);
var mr = /* @__PURE__ */ new Set(["options", "block"]);
function ne(a3, e) {
  if (Array.isArray(e)) for (let n = 0; n < e.length; n++) a3.push(e[n]);
  else a3.push(e);
}
var _e3, _Pe_instances, t_fn, n_fn, _a3;
var Pe = (_a3 = class {
  constructor(...e) {
    __privateAdd(this, _Pe_instances);
    __privateAdd(this, _e3, 0);
    __publicField(this, "defaults", fe());
    __publicField(this, "options", this.setOptions);
    __publicField(this, "parse", __privateMethod(this, _Pe_instances, t_fn).call(this, true));
    __publicField(this, "parseInline", __privateMethod(this, _Pe_instances, t_fn).call(this, false));
    __publicField(this, "Parser", H);
    __publicField(this, "Renderer", K);
    __publicField(this, "TextRenderer", Y);
    __publicField(this, "Lexer", q);
    __publicField(this, "Tokenizer", w);
    __publicField(this, "Hooks", Z);
    this.use(...e);
  }
  walkTokens(e, n) {
    return this.walkTokensWithExtensions(e, n, this.defaults.extensions);
  }
  walkTokensWithExtensions(e, n, t) {
    let s = [];
    for (let r of e) switch (ne(s, n.call(this, r)), r.type) {
      case "table": {
        let i = r;
        for (let o of i.header) ne(s, this.walkTokensWithExtensions(o.tokens, n, t));
        for (let o of i.rows) for (let u of o) ne(s, this.walkTokensWithExtensions(u.tokens, n, t));
        break;
      }
      case "list": {
        let i = r;
        ne(s, this.walkTokensWithExtensions(i.items, n, t));
        break;
      }
      default: {
        let i = r, o = t?.childTokens && Object.hasOwn(t.childTokens, i.type) ? t.childTokens[i.type] : void 0;
        o ? o.forEach((u) => {
          if (i[u]) {
            let c = i[u].flat(1 / 0);
            ne(s, this.walkTokensWithExtensions(c, n, t));
          }
        }) : i.tokens && ne(s, this.walkTokensWithExtensions(i.tokens, n, t));
      }
    }
    return s;
  }
  use(...e) {
    let n = this.defaults.extensions || { renderers: /* @__PURE__ */ Object.create(null), childTokens: /* @__PURE__ */ Object.create(null) };
    return e.forEach((t) => {
      let s = { ...t };
      if (s.async = this.defaults.async || s.async || false, t.extensions && (t.extensions.forEach((r) => {
        if (!r.name) throw new Error("extension name required");
        if ("renderer" in r && r.renderer) {
          let i = r.renderer, o = n.renderers[r.name];
          o ? n.renderers[r.name] = function(...u) {
            let c = i.apply(this, u);
            return c === false && (c = o.apply(this, u)), c;
          } : n.renderers[r.name] = i;
        }
        if ("tokenizer" in r && r.tokenizer) {
          if (!r.level || r.level !== "block" && r.level !== "inline") throw new Error("extension level must be 'block' or 'inline'");
          let i = n[r.level];
          i ? i.unshift(r.tokenizer) : n[r.level] = [r.tokenizer], r.start && (r.level === "block" ? n.startBlock ? n.startBlock.push(r.start) : n.startBlock = [r.start] : r.level === "inline" && (n.startInline ? n.startInline.push(r.start) : n.startInline = [r.start]));
        }
        "childTokens" in r && r.childTokens && (n.childTokens[r.name] = r.childTokens);
      }), s.extensions = n), t.renderer) {
        let r = this.defaults.renderer || new K(this.defaults);
        for (let i in t.renderer) {
          if (!(i in r) || i in Object.prototype) throw new Error(`renderer '${i}' does not exist`);
          if (gr.has(i)) continue;
          let o = i, u = t.renderer[o];
          if (u === void 0) continue;
          let c = r[o];
          r[o] = (...l) => {
            let h = u.apply(r, l);
            return h === false && (h = c.apply(r, l)), h === false ? "" : h ?? "";
          };
        }
        s.renderer = r;
      }
      if (t.tokenizer) {
        let r = this.defaults.tokenizer || new w(this.defaults);
        for (let i in t.tokenizer) {
          if (!(i in r) || i in Object.prototype) throw new Error(`tokenizer '${i}' does not exist`);
          if (kr.has(i)) continue;
          let o = i, u = t.tokenizer[o];
          if (u === void 0) continue;
          let c = r[o];
          r[o] = (...l) => {
            let h = u.apply(r, l);
            return h === false && (h = c.apply(r, l)), h;
          };
        }
        s.tokenizer = r;
      }
      if (t.hooks) {
        let r = this.defaults.hooks || new Z();
        for (let i in t.hooks) {
          if (!(i in r) || i in Object.prototype) throw new Error(`hook '${i}' does not exist`);
          if (mr.has(i)) continue;
          let o = i, u = t.hooks[o];
          if (u === void 0) continue;
          let c = r[o];
          if (Z.passThroughHooks.has(i)) {
            let l = Z.passThroughHooksRespectAsync.has(i);
            r[o] = function(h) {
              let p = (this && typeof this == "object" ? "options" in this && this.options ? this : "lexer" in this ? this.lexer?.options?.hooks : void 0 : void 0) ?? r;
              if (l && p.options.async) return (async () => {
                let d = await u.call(p, h);
                return c.call(p, d);
              })();
              let f = u.call(p, h);
              return c.call(p, f);
            };
          } else r[o] = function(...l) {
            let h = this && typeof this == "object" && this.options ? this : r;
            if (h.options.async) return (async () => {
              let f = await u.apply(h, l);
              return f === false && (f = await c.apply(h, l)), f;
            })();
            let p = u.apply(h, l);
            return p === false && (p = c.apply(h, l)), p;
          };
        }
        s.hooks = r;
      }
      if (t.walkTokens) {
        let r = this.defaults.walkTokens, i = t.walkTokens;
        s.walkTokens = function(o) {
          let u = [];
          return ne(u, i.call(this, o)), r && ne(u, r.call(this, o)), u;
        };
      }
      this.defaults = { ...this.defaults, ...s };
    }), this;
  }
  setOptions(e) {
    return this.defaults = { ...this.defaults, ...e }, this;
  }
  lexer(e, n) {
    return q.lex(e, n ?? this.defaults);
  }
  parser(e, n) {
    return H.parse(e, n ?? this.defaults);
  }
}, _e3 = new WeakMap(), _Pe_instances = new WeakSet(), t_fn = function(e) {
  return (t, s) => {
    let r = { ...s }, i = { ...this.defaults, ...r }, o = __privateMethod(this, _Pe_instances, n_fn).call(this, !!i.silent, !!i.async);
    if (this.defaults.async === true && r.async === false) return o(new Error("marked(): The async option was set to true by an extension. Remove async: false from the parse options object to return a Promise."));
    if (typeof t > "u" || t === null) return o(new Error("marked(): input parameter is undefined or null"));
    if (typeof t != "string") return o(new Error("marked(): input parameter is of type " + Object.prototype.toString.call(t) + ", string expected"));
    if (i.hooks && ((i.async || __privateGet(this, _e3) || i.hooks !== this.defaults.hooks) && Object.getPrototypeOf(i.hooks) === Z.prototype && (i.hooks = Object.assign(Object.create(Z.prototype), i.hooks)), i.hooks.options = i, i.hooks.block = e), i.async) return (async () => {
      let c = i.hooks ? await i.hooks.preprocess(t) : t, h = await (i.hooks ? await i.hooks.provideLexer(e) : e ? q.lex : q.lexInline)(c, i), p = i.hooks ? await i.hooks.processAllTokens(h) : h;
      i.walkTokens && await Promise.all(this.walkTokensWithExtensions(p, i.walkTokens, i.extensions));
      let d = await (i.hooks ? await i.hooks.provideParser(e) : e ? H.parse : H.parseInline)(p, i);
      return i.hooks ? await i.hooks.postprocess(d) : d;
    })().catch(o);
    let u = i.hooks;
    try {
      u && (__privateWrapper(this, _e3)._++, t = u.preprocess(t));
      let l = (i.hooks ? i.hooks.provideLexer(e) : e ? q.lex : q.lexInline)(t, i);
      i.hooks && (l = i.hooks.processAllTokens(l)), i.walkTokens && this.walkTokensWithExtensions(l, i.walkTokens, i.extensions);
      let p = (i.hooks ? i.hooks.provideParser(e) : e ? H.parse : H.parseInline)(l, i);
      return i.hooks && (p = i.hooks.postprocess(p)), p;
    } catch (c) {
      return o(c);
    } finally {
      u && __privateWrapper(this, _e3)._--;
    }
  };
}, n_fn = function(e, n) {
  return (t) => {
    let s = t instanceof Error ? t : new Error(String(t)), r = s.message + `
Please report this to https://github.com/markedjs/marked.`;
    if (e) {
      let i = "<p>An error occurred:</p><pre>" + D(r, true) + "</pre>";
      return n ? Promise.resolve(i) : i;
    }
    try {
      s.message = r;
    } catch {
    }
    if (n) return Promise.reject(s);
    throw s;
  };
}, _a3);
var ce = new Pe();
function _(a3, e) {
  return ce.parse(a3, e);
}
function xr(a3, e) {
  return ce.parseInline(a3, e);
}
_.options = _.setOptions = function(a3) {
  return ce.setOptions(a3), _.defaults = ce.defaults, Ue(_.defaults), _;
};
_.getDefaults = fe;
_.defaults = j;
function br(...a3) {
  return ce.use(...a3), _.defaults = ce.defaults, Ue(_.defaults), _;
}
_.use = br;
_.walkTokens = function(a3, e) {
  return ce.walkTokens(a3, e);
};
_.parseInline = xr;
_.Parser = H;
_.parser = H.parse;
_.Renderer = K;
_.TextRenderer = Y;
_.Lexer = q;
_.lexer = q.lex;
_.Tokenizer = w;
_.Hooks = Z;
_.parse = _;
var cs = _.options;
var ps = _.setOptions;
var hs = _.walkTokens;
var ds = _.parseInline;
var gs = H.parse;
var ks = q.lex;

// src/inline-note.ts
var notes = new Pe({ extensions: [{
  name: "annotation",
  level: "inline",
  start: (src) => src.search(/==|!?\[\[/),
  tokenizer(src) {
    const wiki = /^(!?)\[\[([^\[\]|]+)(?:\|([^\[\]]*))?\]\]/.exec(src);
    if (wiki) {
      const [raw, embed, href, alias] = wiki;
      if (embed) return { type: "text", raw, text: raw };
      return { type: "wiki", raw, href: href.trim(), text: alias || href };
    }
    const highlight2 = /^==(?![=\s])(.+?)(?<!\s)==(?!=)/.exec(src);
    if (highlight2) return { type: "mark", raw: highlight2[0], tokens: this.lexer.inlineTokens(highlight2[1]) };
  }
}] });
function inlineNote(el, text, openLink) {
  if (!/[`*_~\\\[]|==|https?:\/\/|www\./i.test(text)) {
    el.textContent = text;
    return;
  }
  function append(parent, tokens, inLink = false) {
    for (const token of tokens) {
      switch (token.type) {
        case "codespan":
          parent.createEl("code", { text: token.text });
          break;
        case "strong":
        case "em":
        case "del":
        case "mark":
          append(parent.createEl(token.type), token.tokens, inLink);
          break;
        case "wiki":
        case "link": {
          const href = token.href.trim();
          const external = token.type === "link" && /^https?:\/\//i.test(href);
          if (inLink || !href || !external && (!openLink || /^[a-z][\w+.-]*:/i.test(href))) {
            parent.append(token.raw);
            break;
          }
          const link = parent.createEl("a");
          if (external) {
            link.href = href;
            link.target = "_blank";
            link.rel = "noopener noreferrer";
          } else {
            link.addClass("internal-link");
            link.dataset.href = href;
            link.href = "#";
            link.onclick = (e) => openLink(href, e);
          }
          if (token.type === "wiki") link.textContent = token.text;
          else append(link, token.tokens, true);
          break;
        }
        case "escape":
        case "text":
          parent.append(token.text);
          break;
        default:
          parent.append(token.raw);
      }
    }
  }
  try {
    append(el, q.lexInline(text, notes.defaults));
  } catch {
    el.textContent = text;
  }
}

// src/selection.ts
var import_obsidian13 = require("obsidian");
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
  const paint = (a3, b) => {
    const start2 = Math.min(a3, b), end2 = Math.max(a3, b);
    const update = (n, active) => {
      const row = rows.get(n);
      row?.classList.toggle("co-picked", active);
      row?.querySelector(".co-preview-number")?.setAttribute("aria-pressed", String(active));
    };
    for (let n = prevStart; n <= prevEnd; n++) if (n < start2 || n > end2) update(n, false);
    for (let n = start2; n <= end2; n++) if (n < prevStart || n > prevEnd) update(n, true);
    prevStart = start2;
    prevEnd = end2;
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
      new import_obsidian13.Notice("请先选择归属，再选择节点类型。");
      return;
    }
    const mode = area === "inside" ? "child" : "sibling";
    if (kind === "flow" && selection.start === selection.end && supportsStructure(selection.path)) {
      const { start: start2 } = selection;
      const flow2 = flowAt(lines, start2, selection.path);
      if (flow2 && rows.has(flow2.end) && relation(source.ref, fileRange(source.ref, start2, flow2.end)) === area) {
        select(start2, flow2.end);
        startQuick(mode, kind, flow2.title, flow2.end !== start2);
        return;
      }
      new import_obsidian13.Notice("分支边界不确定，已保留原选区。可取消后手动选行。");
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
      new import_obsidian13.Notice("请选择原区间的一部分再拆分。");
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
        if (type.value === "macro" || type.value === "global") {
          previous = definitionName(type.value, lines.slice(ref.start - 1, ref.end)) || "";
          title.value = previous;
          return;
        }
        if (type.value === "struct") {
          previous = /\b(?:struct|class|enum|union|interface)\s+([A-Za-z_]\w*)/.exec(lines[ref.start - 1])?.[1] || "";
          title.value = previous;
          return;
        }
        const name2 = (type.value === "call" || type.value === "function") && callName(lines, ref.start, ref.end, ref.path);
        previous = name2 ? name2 + "()" : type.value === "flow" ? suggested || lines[ref.start - 1].trim().replace(/\s*\{\s*$/, "").slice(0, 150) : "";
        title.value = previous;
      };
      type.onchange = suggest;
      suggest();
    }
    button(panel, "取首行", () => {
      title.value = lines[ref.start - 1].trim().slice(0, 120);
      note2.focus({ preventScroll: true });
    });
    const note2 = panel.createEl("input", { type: "text", cls: "co-quick-note", attr: { "aria-label": "简注" } });
    note2.placeholder = "简注 · Enter 保存";
    if (split) note2.value = source.note;
    if (adjustment) {
      title.value = adjustment.title;
      note2.value = adjustment.note;
      adjustment = void 0;
    }
    if (proposed) button(panel, "调整选区", () => {
      adjustment = { title: title.value, note: note2.value };
      editing = false;
      select(ref.start, ref.start);
    }, "co-adjust-flow").title = "回到起始行，点击新的结束行";
    const save = (more) => {
      if (parent && !parent.value) {
        new import_obsidian13.Notice("请选择父节点");
        parent.focus();
        return;
      }
      const ok = tools.apply({ mode, kind: type?.value || void 0, ref, parentId: parent?.value, title: title.value.trim() || label(ref), note: note2.value.trim() }, more);
      if (ok) reset();
    };
    if (!split && mode !== "expand") button(panel, "更多", () => save(true), "co-quick-more");
    button(panel, "取消", reset);
    button(panel, split ? "确认拆分" : mode === "expand" ? "确认扩展并添加" : "保存", () => save(false), "co-quick-save");
    title.focus({ preventScroll: true });
    title.select();
    showPanel();
  }
  function group(title, cls) {
    const toggle2 = button(panel, title + " ▾", () => {
      const opening2 = choices.hidden;
      for (const other of panel.querySelectorAll(".co-group-button[aria-expanded=true]")) {
        other.setAttribute("aria-expanded", "false");
        other.nextElementSibling.hidden = true;
      }
      choices.hidden = !opening2;
      toggle2.setAttribute("aria-expanded", String(opening2));
      showPanel();
    }, "co-group-button " + cls);
    toggle2.setAttribute("aria-expanded", "false");
    const choices = panel.createDiv({ cls: "co-tool-choices", attr: { role: "group", "aria-label": title } });
    choices.hidden = true;
    return choices;
  }
  function select(a3, b, expression) {
    if (editing) {
      new import_obsidian13.Notice("请先保存或取消正在编辑的节点。");
      return;
    }
    if (!rows.has(a3) || !rows.has(b)) return;
    anchor = a3;
    if (!selection) initialTop = code.scrollTop;
    const ref = selection = fileRange(source.ref, Math.min(a3, b), Math.max(a3, b));
    const kind = relation(source.ref, ref);
    paint(a3, b);
    panel.replaceChildren();
    panel.createSpan({ cls: "co-range-label", text: label(ref) });
    for (const existing of tools.children.filter((child) => child.ref.url === ref.url)) button(panel, "已有子节点 · " + existing.title, () => tools.locate(existing), "co-existing");
    if (kind === "inside") {
      if (tools.symbol || tools.access && !hasDeclaration(source)) {
        const matches = tools.children.filter((c) => !hasDeclaration(c) && contains(c.ref, ref)).sort((a4, b2) => a4.ref.end - a4.ref.start - (b2.ref.end - b2.ref.start));
        const target = matches[0] || source;
        let owner;
        if (matches.slice(1).some((e) => !contains(e.ref, target.ref) || e.ref.url === target.ref.url)) {
          owner = panel.createEl("select", { attr: { "aria-label": "字段或符号访问归属" } });
          owner.createEl("option", { text: "请选择访问归属" }).value = "";
          for (const e of [...matches, source]) owner.createEl("option", { text: e.title + " · " + label(e.ref) }).value = e.id;
        }
        const selectedOwner = () => {
          const entry = owner ? [...matches, source].find((e) => e.id === owner.value) : target;
          if (!entry) new import_obsidian13.Notice("选区对应多个节点，请先选择访问归属。");
          return entry;
        };
        if (tools.access && !hasDeclaration(source)) {
          const link = button(panel, "关联字段", () => {
            const entry = selectedOwner();
            if (entry) tools.access(entry, { line: ref.start, text: expression || lines.slice(ref.start - 1, ref.end).join("\n") });
          }, "co-link-field");
          link.title = "L · " + (owner ? "选择访问归属后关联" : "记录到 " + target.title + " · L" + ref.start);
        }
        if (tools.symbol) {
          const choices = group("关联符号", "co-link-symbol");
          const name2 = symbolName(expression, lines[ref.start - 1]);
          const link = (kind2) => {
            const entry = selectedOwner();
            if (entry) tools.symbol(entry, { line: ref.start, name: name2, kind: kind2 });
          };
          button(choices, "宏引用", () => link("宏引用"), "co-link-macro");
          button(choices, "变量访问", () => link("变量读取"), "co-link-global");
          choices.createSpan({ text: (owner ? "请选择归属" : target.title) + " · L" + ref.start + (name2 ? " · " + name2 : "") });
        }
      }
      button(panel, "＋ 逻辑块", () => typed("block"), "co-extract").title = "B / Enter · 新建子节点";
      button(panel, "控制流", () => typed("flow"), "co-flow").title = "F · 识别分支范围";
      button(panel, "函数调用", () => typed("call"), "co-call").title = "C · 记录调用点，定义可稍后关联";
      const definitions3 = group("定义", "co-define");
      for (const id of ["function", "struct", "macro", "global"]) {
        button(definitions3, kinds[id].label, () => typed(id), "co-" + id).dataset.color = kinds[id].color;
      }
    } else {
      panel.createSpan({ cls: "co-context-hint", text: kind === "outside" ? "范围外 · Enter 添加同级" : "选区跨越边界，请选择归属" });
    }
    if (kind === "inside") button(panel, ref.start === ref.end ? "批注" : "首行批注", annotate, "co-annotate").title = "N · 在 L" + ref.start + " 批注";
    const more = kind === "inside" ? group("更多", "co-selection-more") : panel;
    button(more, "＋ 同级节点", () => startQuick("sibling"), "co-peer").title = "Shift + Enter";
    if (kind !== "inside") button(panel, "扩展父节点并添加子节点", () => startQuick("expand"), "co-expand-child");
    button(more, "指定父节点", () => startQuick("choose"), "co-choose-parent").title = "在当前大纲中选择，不改变原范围";
    if (kind === "inside") {
      const split = button(more, "拆分", () => startQuick("split"), "co-split");
      split.disabled = ref.url === source.ref.url;
      split.title = "S · 将原区间分成连续的同级节点";
    }
    button(more, "复制链接", () => void navigator.clipboard.writeText(ref.url).then(() => new import_obsidian13.Notice("已复制 " + label(ref) + " 的永久链接"), () => new import_obsidian13.Notice("无法访问剪贴板")), "co-copy-link");
    button(panel, "取消", reset).title = "Esc";
    const end2 = rows.get(ref.end);
    if (end2) {
      const note2 = end2.nextElementSibling;
      (note2?.classList.contains("co-line-note") ? note2 : end2).after(panel);
    }
    panel.focus({ preventScroll: true });
    showPanel();
  }
  code.oncontextmenu = (e) => {
    if (!selection || editing || !(e.target instanceof code.ownerDocument.defaultView.Element) || !e.target.closest(".co-picked .co-preview-text")) return;
    const link = panel.querySelector(".co-link-field");
    if (!link) return;
    e.preventDefault();
    e.stopPropagation();
    const menu = new import_obsidian13.Menu();
    menu.addItem((i) => i.setTitle("关联字段…").onClick(() => link.click()));
    const text = code.ownerDocument.getSelection()?.toString();
    if (text) menu.addItem((i) => i.setTitle("复制选中文本").onClick(() => void navigator.clipboard.writeText(text).catch(() => new import_obsidian13.Notice("无法访问剪贴板"))));
    menu.addItem((i) => i.setTitle("复制永久链接").onClick(() => panel.querySelector(".co-copy-link")?.click()));
    menu.showAtMouseEvent(e);
  };
  panel.onkeydown = (e) => {
    e.stopPropagation();
    if (e.isComposing || e.key === "Process" || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "Escape") {
      e.preventDefault();
      const open = panel.querySelector(".co-group-button[aria-expanded=true]");
      if (open) {
        open.click();
        open.focus();
      } else reset();
      return;
    }
    if (e.target instanceof code.ownerDocument.defaultView.Element && e.target.closest("button,select")) return;
    if (!editing && e.key.toLowerCase() === "l") {
      e.preventDefault();
      panel.querySelector(".co-link-field")?.click();
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      if (editing) panel.querySelector(".co-quick-save")?.click();
      else if (selection) {
        const kind = relation(source.ref, selection);
        if (e.shiftKey || kind === "outside") startQuick("sibling");
        else if (kind === "inside") startQuick("child");
        else new import_obsidian13.Notice("选区跨越边界，请先选择添加方式。");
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
      const note2 = panel.querySelector(".co-quick-note")?.value;
      if (!editing || !selection || !title && !note2) return;
      const parent = panel.querySelector(".co-quick-parent")?.selectedOptions[0]?.textContent;
      return [panel.querySelector(".co-range-label")?.textContent, parent, title, note2].filter(Boolean).join("\n");
    },
    click: (n, shift) => select(selection && (shift || selection.start === selection.end) ? anchor : n, n),
    busy: () => editing,
    active: () => !!selection,
    scrollTop: () => selection ? initialTop : code.scrollTop,
    restore: () => paint(selection?.start || 0, selection?.end || 0)
  };
}
function annotationColumn(row) {
  row.addClass("co-annotated");
  return row.querySelector(".co-annotations") || row.createDiv({ cls: "co-annotations" });
}
function embedChildren(code, actions, tools, folded, busy, rows, render) {
  if (!tools.children.length) return;
  const linked = new Map(tools.children.map((c) => [c.id, c]));
  const headers = /* @__PURE__ */ new Map();
  const starts = /* @__PURE__ */ new Set();
  const marked = /* @__PURE__ */ new Map();
  const closedByTree = (id) => !!tools.tree?.closed.has(id);
  const fold = (change, expand = []) => {
    if (busy()) {
      new import_obsidian13.Notice("请先完成正在编辑的内容。");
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
      new import_obsidian13.Notice("请先完成正在编辑的内容。");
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
      toggle2.parentElement.classList.toggle("co-expanded", !closed);
      if (!nested) starts.add(child.ref.start);
      toggle2.setAttribute("aria-expanded", String(!closed));
      const caption = toggle2.querySelector(".co-embedded-label");
      caption.hidden = !closed && !!child.note;
      toggle2.setAttribute("aria-description", (closed ? "展开 " : "折叠 ") + label(child.ref) + (tree ? "，第 " + child.ancestors.length + " 层" : ""));
      if (closed) for (let n = child.ref.start; n <= child.ref.end; n++) covered.add(n);
    }
    for (const [line, row] of rows) {
      const hide = covered.has(line) && !starts.has(line);
      if (covered.has(line) || row.classList.contains("co-folded-code")) row.classList.toggle("co-folded-code", covered.has(line));
      if (row.hidden !== hide) row.hidden = hide;
    }
    for (const note2 of code.querySelectorAll(".co-line-note")) note2.hidden = covered.has(Number(note2.dataset.line));
    all.textContent = folded.size || tools.children.some((c) => closedByTree(c.id)) ? "展开已分析" : "折叠已分析";
    tree?.layout();
  }
  const byLength = [...tools.children].sort((a3, b) => a3.ref.end - a3.ref.start - (b.ref.end - b.ref.start));
  for (const child of byLength) {
    const { ref, style } = child;
    for (let n = ref.start; n <= ref.end; n++) {
      if (marked.has(n)) continue;
      marked.set(n, style.color);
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
      mark.dataset.owner = child.id;
      mark.tabIndex = -1;
      mark.setAttribute("aria-label", "定位 " + label(ref));
      mark.ondblclick = () => tools.edit(child);
    }
  }
  for (const child of tools.children) {
    const { ref, style, note: note2 } = child;
    const row = rows.get(ref.start);
    const chip = annotationColumn(row).createSpan({ cls: "co-embedded" });
    chip.dataset.color = style.color;
    if (child.kind) chip.dataset.kind = child.kind;
    chip.dataset.node = child.id;
    if (style.icon !== "none") {
      chip.addClass("co-has-icon");
      const icon = chip.createSpan({ cls: "co-embedded-icon" });
      if (style.icon === kindStyle(child.kind).icon) icon.classList.add("co-kind-icon");
      else {
        chip.addClass("co-custom-icon");
        code.addClass("co-custom-icons");
      }
      (0, import_obsidian13.setIcon)(icon, style.icon);
    }
    const toggle2 = button(chip, "", () => toggleRange(child.id), "co-embedded-title");
    headers.set(child.id, toggle2);
    const summary = toggle2.createSpan({ cls: "co-embedded-summary" });
    const caption = summary.createSpan({ cls: "co-embedded-label", text: label(ref) });
    const prose = child.detail && proseEditor(child.detail).prose.trim();
    if (note2 || prose) {
      const brief = summary.createSpan({ cls: "co-embedded-note" });
      if (!note2) brief.addClass("co-detail-excerpt");
      inlineNote(brief, note2 || prose.split("\n", 1)[0], render?.openLink);
      if (brief.querySelector("a")) {
        chip.append(brief);
        toggle2.setAttribute("aria-label", label(ref) + " " + brief.textContent);
        brief.onclick = (e) => {
          e.stopPropagation();
          if (!e.target.closest("a")) toggleRange(child.id);
        };
        brief.ondblclick = (e) => {
          if (e.target.closest("a")) e.stopPropagation();
        };
      }
    } else {
      caption.textContent = child.title.trim() || label(ref);
    }
    if (note2 || caption.textContent !== label(ref)) summary.dataset.range = label(ref);
    if (tools.status) {
      const badge = button(chip, "", () => tools.status?.(child), "co-embedded-status");
      badge.title = child.status ? "修改分析状态 · " + statusLabel(child.status) : "设置分析状态";
      badge.setAttribute("aria-label", badge.title + " " + label(ref));
      badge.ondblclick = (e) => e.stopPropagation();
      if (child.status) styleStatus(badge, child.status);
      else (0, import_obsidian13.setIcon)(badge, "list-checks");
    } else if (child.status) styleStatus(chip.createSpan({ cls: "co-embedded-status" }), child.status);
    if (prose) {
      const indicator = chip.createSpan({ cls: "co-embedded-info" });
      (0, import_obsidian13.setIcon)(indicator, "text");
    }
    let follow;
    if (child.kind === "call" && tools.follow) {
      follow = button(chip, child.target ? "进入定义" : hasDispatch(child.detail) ? "源码关系" : "关联定义", () => tools.follow?.(child), "co-call-target");
      follow.setAttribute("aria-description", child.target || "保留调用点，单独关联定义");
      follow.ondblclick = (e) => e.stopPropagation();
    }
    const actions2 = chip.createSpan({ cls: "co-embedded-actions" });
    const locate = button(actions2, "", () => tools.locate(child));
    (0, import_obsidian13.setIcon)(locate, "list-tree");
    locate.setAttribute("aria-label", "定位子节点 " + label(ref));
    const edit = button(actions2, "", () => tools.edit(child));
    (0, import_obsidian13.setIcon)(edit, "pencil");
    edit.setAttribute("aria-label", "编辑子节点 " + label(ref));
    chip.ondblclick = () => tools.edit(child);
    withDefinition(child, tools, (definition2, sourcePath) => {
      const range = label(definition2.ref);
      const title = definition2.title.trim() === range ? "" : definition2.title.trim();
      const site = child.title.trim();
      const hasBrief = !!(note2 || prose);
      const distinct = site && site !== label(ref) && site !== title;
      chip.addClass("co-linked-call");
      const tag2 = toggle2.createSpan({ cls: "co-call-tag", text: "调用" });
      toggle2.insertBefore(tag2, summary);
      if (!hasBrief && title) {
        caption.textContent = title;
        summary.dataset.range = label(ref);
        if (distinct) summary.createSpan({ cls: "co-site-title", text: site });
      }
      const row2 = chip.createSpan({ cls: "co-definition-row" });
      row2.dataset.color = definition2.style.color;
      row2.ondblclick = (event) => event.stopPropagation();
      const info = row2.createSpan({ cls: "co-definition-info" });
      info.createSpan({ cls: "co-definition-tag", text: "定义" });
      if (!sameFile(ref, definition2.ref))
        info.createSpan({ cls: "co-definition-file", text: definition2.ref.path.split("/").pop() });
      info.createSpan({ cls: "co-definition-range", text: range });
      const brief = definition2.note || proseEditor(definition2.detail).prose.trim().split("\n", 1)[0];
      const body = info.createSpan({ cls: "co-definition-body" });
      if (title && (hasBrief || distinct)) body.createSpan({ cls: "co-definition-title", text: title });
      if (brief) {
        const openLink = sourcePath ? noteRenderer(render?.app, sourcePath).openLink : render?.openLink;
        inlineNote(body.createSpan({ cls: "co-embedded-note" }), brief, openLink);
      }
      if (definition2.status) styleStatus(info.createSpan({ cls: "co-embedded-status" }), definition2.status);
      if (follow) {
        follow.setAttribute("aria-description", [title, definition2.ref.path, range].filter(Boolean).join(" · "));
        row2.append(follow);
      }
    });
  }
  const tree = annotationTree(code, tools.children, headers);
  refresh();
  tools.controls?.(refresh, toggleRange, () => fold(() => folded.clear(), tools.children.filter((c) => closedByTree(c.id)).map((c) => c.id)));
  return { refresh, tree, marked };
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
      parent.append(token);
    } else if (token && typeof token === "object") {
      const t = token;
      const span = parent.createSpan();
      span.className = ["token", t.type || "", ...Array.isArray(t.alias) ? t.alias : t.alias ? [t.alias] : []].join(" ");
      appendTokens(span, Array.isArray(t.content) ? t.content : [t.content]);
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
  const root = host.createDiv("co-preview");
  let alive = true;
  let lines = [];
  let before = annotations?.position?.before || 0, after = annotations?.position?.after || 0;
  const suggest = () => onTitle?.(suggestTitle(lines, ref), snippet(lines, ref));
  const choose = annotations?.selectRange;
  const ranges = annotations?.ranges;
  const symbols = ranges?.symbol ? lineSymbols(ranges.entry, ranges.children) : void 0;
  const accessLines = ranges ? lineAccesses(ranges.entry, ranges.children) : annotations?.fieldEntry && lineAccesses(annotations.fieldEntry, []);
  const folded = new Set(annotations?.position?.folded?.filter((id) => ranges?.children.some((c) => c.id === id)));
  let submitting = false;
  const editor = annotations?.editor;
  const draftKey = ranges?.entry.id + "@" + ref.url;
  const submit = (fn2) => {
    submitting = true;
    try {
      return fn2();
    } finally {
      submitting = false;
    }
  };
  function showDraft() {
    const pending2 = editor && drafts.get(editor);
    const text = pending2?.get(draftKey);
    if (!text) return;
    const banner = root.createDiv({ cls: "co-draft" });
    banner.createSpan({ text: "上次编辑中断，请核对笔记后复制需要的内容。" });
    const field = banner.createEl("textarea");
    field.readOnly = true;
    field.value = text;
    field.setAttribute("aria-label", "未保存的草稿");
    button5(banner, "复制草稿", () => void navigator.clipboard.writeText(text).then(() => new obsidian.Notice("已复制草稿"), () => field.select()));
    button5(banner, "丢弃", () => {
      pending2?.delete(draftKey);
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
  let revision2 = 0;
  let contextOpen = annotations?.position?.contextOpen || false;
  let hideAnnotations = false;
  let showRanges = initialRanges(root);
  let mode = initialMode(root);
  let disposeHover;
  const notes2 = new Map(annotations?.notes);
  const linkedNotes = /* @__PURE__ */ new Map();
  for (const child of ranges?.children || []) for (const line of child.lineNotes.keys()) {
    const sources = linkedNotes.get(line) || [];
    sources.push(child);
    linkedNotes.set(line, sources);
  }
  const noteAt = (line, owner) => (owner?.lineNotes || notes2).get(line);
  let editing = null;
  const button5 = (parent, label2, action) => {
    const el = createEl("button");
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
    if (!alive || !annotations || annotations.readOnly) return;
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
      if (text) notes2.set(line, text);
      else notes2.delete(line);
    }
    editing = null;
    render();
  }
  function renderNote(parent, row, line, owner) {
    const note2 = noteAt(line, owner);
    const active = editing?.line === line && editing.owner === owner;
    if (!note2 && !active) return;
    const panel = createDiv();
    panel.className = "co-line-note";
    panel.dataset.line = String(line);
    panel.addEventListener("click", (e) => e.stopPropagation());
    panel.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Escape" && !e.isComposing && editing?.line === line) {
        e.preventDefault();
        editing = null;
        render();
      }
    });
    const inline2 = ranges && !active;
    if (inline2) panel.dataset.color = (owner || ranges.entry).style.color;
    (inline2 ? annotationColumn(row) : parent).appendChild(panel);
    panel.dataset.owner = owner?.id || ranges?.entry.id || "";
    const count = Number(notes2.has(line)) + (linkedNotes.get(line)?.length || 0);
    if (ranges && (count > 1 || active && owner))
      panel.createSpan({ cls: "co-note-origin", text: active ? (owner || ranges.entry).title : label((owner || ranges.entry).ref) });
    if (!active || !editing) {
      const view = createEl("button");
      view.type = "button";
      view.className = "co-line-note-text";
      view.textContent = note2 || "";
      if (store.openEditor) {
        const open = button5(panel, "", () => store.openEditor(fileRange(ref, line, line)));
        obsidian.setIcon(open, "arrow-up-right");
        open.title = "在编辑器中打开 L" + line;
        open.setAttribute("aria-label", open.title);
        open.className = "co-note-editor";
      }
      if (annotations?.readOnly) {
        view.disabled = true;
        panel.appendChild(view);
        return;
      }
      if (!inline2) view.title = "编辑行批注";
      view.setAttribute("aria-description", "编辑第 " + line + " 行批注");
      view.addEventListener("click", () => beginNote(line, owner));
      panel.appendChild(view);
      return;
    }
    const state = editing;
    const controls = createDiv();
    controls.className = "co-line-controls";
    panel.appendChild(controls);
    const control2 = (label2, action) => {
      const el = button5(controls, label2, action);
      el.className = "co-line-control";
      return el;
    };
    const cancel = () => {
      editing = null;
      render();
    };
    if (state.confirm) {
      const prompt = createSpan();
      prompt.textContent = "删除此批注？";
      controls.appendChild(prompt);
      control2("确认删除", () => finishNote(""));
      control2("取消", () => {
        state.confirm = false;
        state.error = void 0;
        render();
      });
    } else {
      const input = createEl("input");
      input.type = "text";
      input.className = "co-line-input";
      input.placeholder = "输入行批注";
      input.setAttribute("aria-label", "第 " + line + " 行批注");
      if (ranges && !note2) {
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
        if (e.isComposing || e.key === "Process") return;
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
      if (note2) control2("删除", () => {
        state.confirm = true;
        render();
      });
      control2("取消", cancel);
    }
    if (state.error) {
      const error = createSpan();
      error.className = "co-line-error";
      error.textContent = state.error;
      panel.appendChild(error);
    }
  }
  function select(start2, end2, whole = false) {
    if (!choose) return;
    if (editing) {
      new obsidian.Notice("请先保存或取消行批注。");
      return;
    }
    const lo = Math.min(start2, end2), hi = Math.max(start2, end2);
    const next = parseRef(ref.url.split("#")[0] + "#L" + lo + (hi === lo ? "" : "-L" + hi));
    if (!next || !choose(next, whole)) return;
    before = Math.max(0, before + lo - ref.start);
    after = Math.max(0, after + ref.end - hi);
    ref = next;
    anchor = start2;
    suggest();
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
    disposeHover?.();
    disposeHover = void 0;
    root.replaceChildren();
    const bar = createDiv();
    bar.className = "co-preview-toolbar";
    root.appendChild(bar);
    const name2 = createEl("a");
    name2.className = "co-file";
    name2.href = ref.url;
    name2.textContent = ref.path;
    name2.title = "打开 GitHub · " + ref.repo;
    if (ref.repo.startsWith("local:")) {
      name2.title = "在编辑器中打开";
      name2.onclick = (e) => {
        e.preventDefault();
        store.openEditor?.(ref);
      };
    }
    name2.target = "_blank";
    name2.rel = "noopener noreferrer";
    bar.appendChild(name2);
    const sha = createSpan();
    sha.className = "co-sha";
    sha.textContent = ref.sha.slice(0, 8);
    sha.title = ref.sha;
    bar.appendChild(sha);
    const actions = createDiv();
    actions.className = "co-preview-actions";
    bar.appendChild(actions);
    const status = createSpan();
    status.className = "co-preview-status";
    status.setAttribute("aria-live", "polite");
    const iconButton2 = (icon, label2, action) => {
      const el = button5(actions, label2, action);
      el.className = "co-preview-icon";
      el.textContent = "";
      el.title = label2;
      el.setAttribute("aria-label", label2);
      obsidian.setIcon(el, icon);
      return el;
    };
    if (ranges?.symbol && (ranges.entry.kind === "macro" || ranges.entry.kind === "global")) {
      button5(actions, "查看引用", () => ranges.symbol(ranges.entry)).classList.add("co-symbol-references");
    }
    if (onEdit) iconButton2("pencil", "编辑注释", onEdit);
    iconButton2("copy", "复制原始源码", () => {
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
    const more = iconButton2("ellipsis", "上下文选项", () => {
      contextOpen = !contextOpen;
      context.hidden = !contextOpen;
      more.setAttribute("aria-expanded", String(contextOpen));
    });
    more.setAttribute("aria-expanded", String(contextOpen));
    const context = createDiv();
    context.className = "co-context";
    context.hidden = !contextOpen;
    root.appendChild(context);
    button5(context, "上方 +", () => {
      before = Math.min(ref.start - 1, before + 10);
      render();
    }).disabled = before >= ref.start - 1;
    button5(context, "上方 −", () => {
      before = Math.max(0, before - 10);
      render();
    }).disabled = before === 0;
    button5(context, "下方 +", () => {
      after = Math.min(lines.length - ref.end, after + 10);
      render();
    }).disabled = after >= lines.length - ref.end;
    button5(context, "下方 −", () => {
      after = Math.max(0, after - 10);
      render();
    }).disabled = after === 0;
    button5(context, "跳转行", () => {
      root.querySelector(".co-preview-selected")?.scrollIntoView({ block: "nearest" });
    });
    if (store.openEditor) button5(context, "在编辑器中打开", () => store.openEditor(ref));
    if (choose) {
      const picker2 = root.createDiv({ cls: "co-picker" });
      const range = picker2.createSpan({ cls: "co-selected-range" });
      range.setAttribute("aria-live", "polite");
      range.textContent = "L" + ref.start + (ref.start === ref.end ? "" : "–" + ref.end);
      picker2.createSpan({ text: "点击结束行 · 拖动行号或 Shift 扩选" });
      if (supportsStructure(ref.path)) {
        button5(picker2, "选择当前函数", () => {
          const fn2 = scanSource(lines, ref.path).functionAt(ref.start);
          if (!fn2) {
            new obsidian.Notice("无法可靠识别当前函数，请用行号手动选择。");
            return;
          }
          select(fn2.start, fn2.close.line, true);
        }).classList.add("co-select-function");
      }
      button5(picker2, "上方 +30", () => {
        before += 30;
        render();
      }).disabled = ref.start - before <= 1;
      button5(picker2, "下方 +30", () => {
        after += 30;
        render();
      }).disabled = ref.end + after >= lines.length;
    }
    showDraft();
    root.appendChild(status);
    const code = createDiv();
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
    if (tools && (tools.children.length || notes2.size || symbols?.size || accessLines?.size)) {
      const modes = modeSwitch(actions, code, mode, (next) => {
        mode = next;
      });
      const toggle2 = iconButton2("message-square", "隐藏注释", () => {
        const mark = bookmark(code, "");
        hideAnnotations = !hideAnnotations;
        update();
        restorePosition(code, mark);
      });
      toggle2.classList.add("co-toggle-annotations");
      const update = () => {
        modes.hidden = hideAnnotations;
        code.classList.toggle("co-hide-annotations", hideAnnotations);
        toggle2.title = hideAnnotations ? "显示注释" : "隐藏注释";
        toggle2.setAttribute("aria-label", toggle2.title);
        toggle2.setAttribute("aria-pressed", String(hideAnnotations));
        obsidian.setIcon(toggle2, hideAnnotations ? "message-square-off" : "message-square");
      };
      update();
    }
    const visible = before || after ? /* @__PURE__ */ new Map() : rows;
    picker = tools ? selectionPanel(root, code, lines, tools, beginNote, visible) : void 0;
    if (picker) {
      const tip = createSpan();
      tip.className = "co-pick-tip";
      tip.textContent = "拖选行号创建节点";
      bar.insertBefore(tip, actions);
    }
    const grammar = prism?.languages[language(ref.path)];
    const first = Math.max(1, ref.start - before), last = Math.min(lines.length, ref.end + after);
    let indent = Infinity;
    const fieldLines = tools?.addField && !annotations?.readOnly && declaration(tools.entry)?.field === "" ? scanC(snippet(lines, ref)).clean : void 0;
    const recorded = /* @__PURE__ */ new Set();
    if (fieldLines) for (const child of tools.children) {
      if (!declaration(child)?.field || child.ref.url === ref.url) continue;
      for (let n = child.ref.start; n <= child.ref.end; n++) recorded.add(n);
    }
    for (let n = first; n <= last; n++) {
      const line = lines[n - 1];
      if (/\S/.test(line)) indent = Math.min(indent, (line.match(/^\t*/) || [""])[0].length);
    }
    code.style.setProperty("--co-indent", String(Number.isFinite(indent) ? indent : 0));
    const fragments = [];
    if (prism && grammar) {
      try {
        const tokenRoot = createSpan();
        appendTokens(tokenRoot, prism.tokenize(lines.slice(first - 1, last).join("\n"), grammar));
        let cell = createEl("code");
        fragments.push(cell);
        const visit = (node, classes) => {
          if (node.nodeType === 3) {
            (node.nodeValue || "").split("\n").forEach((part, i) => {
              if (i) {
                cell = createEl("code");
                fragments.push(cell);
              }
              if (!part) return;
              if (!classes.length) {
                cell.append(part);
                return;
              }
              const span = createSpan();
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
      const paint = (a3, b) => {
        if (picker) {
          picker.paint(a3, b);
          return;
        }
        code.querySelectorAll(".co-preview-row").forEach((row) => {
          const n = Number(row.dataset.line);
          row.classList.toggle("co-preview-selected", n >= Math.min(a3, b) && n <= Math.max(a3, b));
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
      code.onpointerup = (event) => {
        const span = drag;
        drag = void 0;
        if (!span && picker && (tools?.access || tools?.symbol) && !editing && !picker.busy()) {
          const sel = code.ownerDocument.getSelection();
          const node = sel?.anchorNode;
          const cell = node?.parentElement?.closest(".co-preview-text");
          const word = sel?.toString().trim();
          if (cell && cell.contains(event.target) && sel?.focusNode && cell.contains(sel.focusNode) && code.contains(cell) && word && (/(?:->|\.)\s*\w/.test(word) || tools.symbol && /^[A-Za-z_]\w*$/.test(word))) {
            const line = Number(cell.closest(".co-preview-row")?.dataset.line);
            picker.select(line, line, word);
          }
        }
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
      const row = createDiv();
      row.className = "co-preview-row" + (n >= ref.start && n <= ref.end ? " co-preview-selected" : "");
      row.dataset.line = String(n);
      const selected = n >= ref.start && n <= ref.end;
      if (selected) rows.set(n, row);
      if (visible !== rows) visible.set(n, row);
      if (annotations) {
        const gutter = createSpan();
        gutter.className = "co-line-gutter";
        if (selected && !annotations.readOnly) {
          const line = n;
          const available = notes2.has(n) && ranges?.children.find((e) => e.ref.start <= n && n <= e.ref.end && !e.lineNotes.has(n));
          const add2 = button5(gutter, "添加行批注", () => beginNote(line, available || void 0));
          add2.className = "co-line-add";
          add2.textContent = "";
          add2.title = notes2.has(n) && !available ? "编辑行批注" : "添加行批注";
          add2.setAttribute("aria-label", add2.title + "，第 " + n + " 行");
          obsidian.setIcon(add2, notes2.has(n) ? "message-square" : "message-square-plus");
        }
        row.appendChild(gutter);
      }
      const number = createEl("a");
      number.className = "co-preview-number";
      number.textContent = String(n);
      number.href = ref.url.split("#")[0] + "#L" + n;
      if (ref.repo.startsWith("local:")) number.addEventListener("click", (e) => {
        e.preventDefault();
        if (!choose && !picker || e.metaKey || e.ctrlKey) store.openEditor?.(fileRange(ref, n, n));
      });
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
        number.title = (picker && !selected ? "上下文 · " : "") + "选择第 " + n + " 行" + (picker ? " · Shift 扩选 · Ctrl/⌘ 打开" + (ref.repo.startsWith("local:") ? "编辑器" : " GitHub") : "");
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
      const text = fragments[n - first] || createEl("code");
      text.className = "co-preview-text";
      if (text.textContent !== lines[n - 1]) text.textContent = lines[n - 1];
      row.appendChild(number);
      const memberLine = fieldLines?.[n - ref.start]?.trim();
      const hasNote = notes2.has(n);
      let cell;
      if (fieldLines && selected && !editing && (hasNote || memberLine && /\w/.test(memberLine) && !/[{}]/.test(memberLine) && (!recorded.has(n) || /[,;].*\w/.test(memberLine)))) {
        cell = row.createSpan({ cls: "co-field-source" });
        cell.appendChild(text);
        const add2 = button5(cell, hasNote ? "转为字段" : "＋ 字段", () => {
          if (!alive || editing || picker?.busy()) {
            new obsidian.Notice("请先完成当前编辑。");
            return;
          }
          tools.addField(n);
        });
        add2.className = "co-field-add";
        add2.classList.toggle("has-note", hasNote);
        add2.title = hasNote ? "将第 " + n + " 行批注转为字段简注" : "将第 " + n + " 行声明记录为字段";
        add2.setAttribute("aria-label", add2.title);
      }
      if (selected && (accessLines?.has(n) || symbols?.has(n))) {
        if (!cell) {
          cell = row.createSpan();
          cell.appendChild(text);
        }
        cell.addClass("co-access-source");
        const tags = cell.createSpan({ cls: "co-line-fields" });
        for (const { entry, access: a3 } of accessLines?.get(n) ?? []) {
          const hint = ["L" + n + " · " + a3.operation + " " + a3.qualified, a3.object && "对象 " + a3.object, a3.note, entry.title].filter(Boolean).join("\n");
          const tag2 = tags.createEl("button", { type: "button", cls: "co-line-field", attr: { title: hint, "aria-label": hint } });
          tag2.dataset.operation = a3.operation;
          tag2.createSpan({ text: a3.operation });
          tag2.createSpan({ text: a3.qualified });
          tag2.disabled = !tools?.access && !annotations?.openField;
          tag2.onclick = (event) => {
            event.stopPropagation();
            if (!alive || editing || picker?.busy()) {
              new obsidian.Notice("请先完成当前编辑。");
              return;
            }
            if (annotations?.openField) return annotations.openField(a3.raw);
            tools?.access?.(entry, { line: n, text: lines[n - 1], record: a3.raw });
          };
        }
        for (const { entry, record, title } of symbols?.get(n) ?? []) {
          const hint = "进入定义 · " + title + "\n" + record.condition;
          const tag2 = tags.createEl("button", { type: "button", cls: "co-line-field co-line-symbol", attr: { title: hint, "aria-label": hint } });
          tag2.dataset.color = record.kind.startsWith("宏") ? "pink" : "cyan";
          tag2.createSpan({ text: record.kind === "宏定义" ? "宏引用" : record.kind });
          tag2.createSpan({ text: title });
          tag2.onclick = (event) => {
            event.stopPropagation();
            if (editing || picker?.busy()) {
              new obsidian.Notice("请先完成当前编辑。");
              return;
            }
            if (alive) tools?.symbol?.(entry, record.raw);
          };
        }
      } else if (!cell) row.appendChild(text);
      code.appendChild(row);
      if (selected && annotations) {
        renderNote(code, row, n);
        const sources = linkedNotes.get(n) || [];
        for (const owner of sources) renderNote(code, row, n, owner);
        if (editing?.line === n && editing.owner && !sources.includes(editing.owner)) renderNote(code, row, n, editing.owner);
      }
    }
    let ready;
    if (tools && picker) {
      const active = picker;
      const embedded = embedChildren(code, actions, tools, folded, () => !!editing || active.active(), rows, annotations?.annotationRenderer?.());
      if (embedded) rangeSwitch(actions, code, tools.children, rows, embedded.marked, showRanges, (next) => {
        showRanges = next;
      });
      if (embedded || notes2.size) disposeHover = annotationHover(root, code, tools, rows, embedded?.tree, annotations?.annotationRenderer);
      const nav = navigation({
        code,
        rows,
        actions,
        lines,
        ref,
        folded,
        refresh: embedded?.refresh,
        selected: active.selected,
        onJump: annotations?.onJump,
        select: (a3, b) => {
          if (!editing) active.select(a3, b);
        }
      });
      ready = () => annotations?.ready?.(nav, code, () => ({ top: active.scrollTop(), left: code.scrollLeft, before, after, contextOpen, folded: nav.folds() }), lines);
    }
    const prevFirst = Number(previous?.querySelector(".co-preview-row")?.dataset.line);
    const height = code.querySelector(".co-preview-row")?.offsetHeight || 0;
    code.scrollTop = scrollTop + (prevFirst > first ? (prevFirst - first) * height : 0);
    code.scrollLeft = scrollLeft;
    ready?.();
  }
  async function load() {
    const current = ++revision2;
    root.replaceChildren();
    const message2 = createDiv();
    message2.className = "co-preview-message";
    message2.textContent = "正在加载源码…";
    root.appendChild(message2);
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
      if (!alive || revision2 !== current) return;
      if (!snippet(result, ref).length) throw new Error("链接行号超出文件范围");
      lines = result;
      suggest();
      await Promise.resolve();
      if (!alive || revision2 !== current) return;
      const plain3 = !prism;
      render();
      if (plain3 && await highlighting && alive && revision2 === current && !editing && !picker?.active() && !root.querySelector(".co-search:not([hidden])")) render();
    } catch (error) {
      if (!alive || revision2 !== current) return;
      root.replaceChildren();
      message2.textContent = error instanceof Error ? error.message : "源码加载失败";
      root.appendChild(message2);
      button5(root, "重试", () => {
        void load();
      });
      if (store.openEditor) button5(root, "在编辑器中打开", () => store.openEditor(ref));
      if (ref.repo.startsWith("local:")) return;
      const link = createEl("a");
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
        const pending2 = drafts.get(editor) || /* @__PURE__ */ new Map();
        pending2.set(draftKey, [pending2.get(draftKey), text].filter(Boolean).join("\n\n"));
        drafts.set(editor, pending2);
        new obsidian.Notice("编辑中断，草稿暂留在本窗口的源码预览中。");
      }
    }
    disposeHover?.();
    alive = false;
    revision2++;
    root.remove();
  };
}

// src/compact-rows.ts
function rowAppearance({ entry, site }) {
  const kind = entry.kind ?? site?.kind;
  const style = site && !entry.kind && entry.style.icon === "none" && entry.style.color === "default" ? site.style : entry.style;
  const icon = kind === "call" && style.icon === "arrow-up-right" ? "square-function" : style.icon;
  return { kind, color: style.color, icon };
}
function bodyId(site, child) {
  if (site.target) {
    const link = targetParts(site.target);
    return link && !link.file ? link.id : void 0;
  }
  if (child?.parent !== site.id) return;
  const body = child.entry;
  if (!body.kind && body.ref.start === body.ref.end) return;
  if (site.ref.repo === body.ref.repo && site.ref.sha === body.ref.sha && relation(site.ref, body.ref) === "outside")
    return body.id;
}
function plain2(entry) {
  if (!entry.kind) return false;
  const style = kinds[entry.kind];
  return !entry.status && !entry.detail && !entry.lineNotes.size && !entry.unknownMetadata.length && !entry.unsafeMetadata && !entry.fieldGroup && entry.style.icon === style.icon && entry.style.color === style.color;
}
function compactRows(scope, getIds, keep) {
  if (!scope.some((r) => r.entry.kind === "block" || r.entry.kind === "call")) return scope;
  const ids2 = getIds();
  const children = /* @__PURE__ */ new Map();
  const calls = /* @__PURE__ */ new Map();
  for (let i = 1; i < scope.length; i++) {
    const row = scope[i];
    if (row.entry.kind === "call") {
      const id = bodyId(row.entry, scope[i + 1]);
      if (id) {
        const sites = calls.get(id) ?? [];
        sites.push(row);
        calls.set(id, sites);
      }
    }
    if (!row.parent) continue;
    const list = children.get(row.parent) ?? [];
    list.push(row);
    children.set(row.parent, list);
  }
  const merged = /* @__PURE__ */ new Map();
  const hidden = /* @__PURE__ */ new Set();
  for (const row of scope) {
    const fn2 = row.entry;
    if (!definitionNode(fn2) || fn2.unsafeMetadata || ids2.get(fn2.id)?.length !== 1) continue;
    const sites = row.parent ? calls.get(fn2.id)?.filter((r) => r.entry.id === row.parent ? r !== scope[0] && children.get(r.entry.id)?.length === 1 : r.parent === row.parent) : void 0;
    const candidate = sites?.length === 1 ? sites[0] : void 0;
    const site = candidate && (!candidate.hasChildren || candidate.entry.id === row.parent) && candidate.entry.title === fn2.title && plain2(candidate.entry) && !keep?.(candidate.entry) && ids2.get(candidate.entry.id)?.length === 1 ? candidate.entry : void 0;
    if (!site && !fn2.kind) continue;
    const blocks = children.get(fn2.id)?.filter((r) => r.entry.kind === "block" && r.entry.title === fn2.title && contains(fn2.ref, r.entry.ref));
    const block = blocks?.length === 1 && !blocks[0].hasChildren ? blocks[0].entry : void 0;
    const snippet2 = block && !block.note && plain2(block) && !keep?.(block) && ids2.get(block.id)?.length === 1 ? block : void 0;
    if (!site && !snippet2) continue;
    if (site) hidden.add(site.id);
    if (snippet2) hidden.add(snippet2.id);
    const nested = site && site.id === row.parent;
    merged.set(fn2.id, { ...row, site, snippet: snippet2, hidden: nested ? candidate.hidden : row.hidden });
  }
  if (!hidden.size) return scope;
  const result = [];
  const stack = [];
  for (const row of scope) {
    while (stack.length && stack.at(-1).depth >= row.depth) stack.pop();
    if (hidden.has(row.entry.id)) continue;
    const parent = stack.at(-1);
    if (parent) parent.display.hasChildren = true;
    const display = { ...merged.get(row.entry.id) ?? row, depth: scope[0].depth + stack.length, hasChildren: false };
    result.push(display);
    stack.push({ depth: row.depth, display });
  }
  return result;
}

// src/outline.ts
var toggle = import_state2.StateEffect.define();
var readingVersionChanged = import_state2.StateEffect.define();
var revealParents = import_state2.StateEffect.define();
var allRows = import_state2.StateEffect.define();
var showFlow = import_state2.StateEffect.define();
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
function outlineExtension(store, edit, add2, remove, annotate, app, extract, read2, definition2, rename, orders, references, status, version, perspective, shared, access, excerpts, relations2, favorite, typeJump) {
  const positions = /* @__PURE__ */ new WeakMap();
  const cleanup2 = /* @__PURE__ */ new WeakMap();
  const refreshRow = /* @__PURE__ */ new WeakMap();
  class OutlineWidget extends import_view.WidgetType {
    constructor(scope, row, sourceOpen, treeClosed, detailOpen, markdown, toolbarState, groupTitle, groupClosed, anyDetail, children, inlineOnly, collapsed, numbered, flow2, tabs, reading = "") {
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
      this.flow = flow2;
      this.tabs = tabs;
      this.reading = reading;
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
      if (this.flow || other.flow) {
        if (this.flow?.state !== other.flow?.state || this.row.entry !== other.row.entry) return false;
      }
      if (this.reading !== other.reading || this.tabs?.length !== other.tabs?.length || this.tabs?.some((t, i) => t.entry !== other.tabs?.[i].entry)) return false;
      return this.row.site === other.row.site && this.row.snippet === other.row.snippet && this.row.ordinal === other.row.ordinal && this.row.parent === other.row.parent && this.row.block === other.row.block && this.groupTitle === other.groupTitle && this.groupClosed === other.groupClosed && this.scope === other.scope && this.inlineOnly === other.inlineOnly && this.children.length === other.children.length && this.children.every((entry, i) => {
        const prior = other.children[i];
        return this.collapsed.has(entry.id) === other.collapsed.has(entry.id) && entry.kind === prior.kind && entry.target === prior.target && entry.id === prior.id && entry.from === prior.from && entry.ref.url === prior.ref.url && sameDefinition(entry.definition, prior.definition) && entry.path === prior.path && entry.rangePath === prior.rangePath && entry.ancestors.every((id, k) => id === prior.ancestors[k]) && entry.fieldType === prior.fieldType && entry.note === prior.note && entry.detail === prior.detail && entry.status === prior.status && sameNotes(entry.lineNotes, prior.lineNotes) && entry.style.color === prior.style.color && entry.style.icon === prior.style.icon;
      }) && this.markdown === other.markdown && this.toolbarState === other.toolbarState && this.row.entry.kind === other.row.entry.kind && this.row.entry.target === other.row.entry.target && this.row.entry.status === other.row.entry.status && this.row.entry.style.icon === other.row.entry.style.icon && this.row.entry.style.color === other.row.entry.style.color && this.row.first === other.row.first && this.row.entry.id === other.row.entry.id && this.row.entry.from === other.row.entry.from && this.row.entry.to === other.row.entry.to && this.row.entry.fieldType === other.row.entry.fieldType && this.row.entry.title === other.row.entry.title && this.row.entry.note === other.row.entry.note && sameNotes(this.row.entry.lineNotes, other.row.entry.lineNotes) && this.row.entry.detail === other.row.entry.detail && this.row.entry.ref.url === other.row.entry.ref.url && this.row.depth === other.row.depth && this.row.hasChildren === other.row.hasChildren && this.sourceOpen === other.sourceOpen && this.treeClosed === other.treeClosed;
    }
    toDOM(view) {
      const { entry, depth, hasChildren, site, snippet: snippet2 } = this.row;
      const host = createDiv();
      host.className = "co-entry";
      host.style.setProperty("--co-depth", String(depth));
      host.dataset.coId = entry.id;
      if (site) host.dataset.coSite = site.id;
      if (snippet2) host.dataset.coSnippet = snippet2.id;
      const body = host.createDiv({ cls: "co-body" });
      const row = body.createDiv({ cls: this.sourceOpen ? "co-row co-open" : "co-row" });
      const left = row.createDiv({ cls: depth ? "co-left co-child" : "co-left" });
      const button5 = (parent, cls, text, title2, action) => {
        const b = parent.createEl("button", { cls, text, attr: { type: "button", title: title2, "aria-label": title2 } });
        b.addEventListener("mousedown", (e) => e.preventDefault());
        b.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          action();
        });
        return b;
      };
      const change = (kind2) => {
        const unfold = site && site.id === this.row.parent && this.collapsed.has(site.id) ? site.id : void 0;
        view.dispatch({ effects: toggle.of({ kind: kind2, id: entry.id, unfold }) });
      };
      const navigate = (state) => {
        const effects = [showFlow.of({ block: this.row.block, state })];
        if (!this.row.first || this.flow) {
          const root = entriesFor(view.state).find((e) => e.id === this.row.block);
          if (root) effects.push(import_view.EditorView.scrollIntoView(root.from, { y: "nearest" }));
        }
        const focused = host.contains(host.ownerDocument.activeElement);
        const active = host.ownerDocument.activeElement;
        const nextFocus = active?.classList.contains("co-flow-order") ? ".co-flow-order" : active?.classList.contains("co-flow-select") ? ".co-flow-select" : ".co-flow-path button:last-child";
        view.dispatch({ effects });
        if (focused) {
          const target = view.dom.querySelector('[data-co-id="' + this.row.block + '"]');
          const button6 = target?.querySelector(nextFocus) ?? target?.querySelector(".co-tab[title='流程']");
          button6?.focus({ preventScroll: true });
        }
      };
      let detailTool, numberTool;
      let unbindBasket;
      if (this.row.first) {
        const toolbar = host.createDiv({ cls: "co-toolbar" });
        host.prepend(toolbar);
        const heading3 = toolbar.createDiv({ cls: "co-outline-heading" });
        const fold = button5(heading3, "co-group-toggle", "", this.groupClosed ? "展开大纲" : "收起大纲", () => change("group"));
        (0, import_obsidian14.setIcon)(fold, this.groupClosed ? "chevron-right" : "chevron-down");
        fold.setAttribute("aria-expanded", String(!this.groupClosed));
        const name2 = heading3.createSpan({ cls: "co-outline-title", text: this.groupTitle });
        name2.title = this.groupTitle;
        if (rename) {
          const editName = () => rename(entry, view, this.groupTitle);
          name2.ondblclick = editName;
          (0, import_obsidian14.setIcon)(button5(heading3, "co-rename-outline", "", "重命名大纲", editName), "pencil");
        }
        if (this.tabs) {
          const tabs = heading3.createDiv({ cls: "co-snapshots" });
          for (const tab of this.tabs) {
            const node = tab.entry;
            const b = button5(tabs, "co-snapshot", tab.label, node.ref.sha, () => {
              view.dispatch({ selection: { anchor: node.from }, scrollIntoView: true });
            });
            b.setAttribute("aria-pressed", String(node.id === entry.id));
          }
          if (version) button5(tabs, "co-snapshot", "＋", "对比并迁移到新版本", () => version(entry, view));
        }
        if (shared && entry.kind === "function") {
          const aliases = bindings(entry);
          for (const alias of aliases) {
            const b = button5(
              heading3,
              "co-snapshot co-shared-tab",
              "共享 · " + (alias.version || alias.ref.sha.slice(0, 8)),
              "查看共享版本 " + alias.ref.sha,
              () => shared(entry, view, alias.ref.sha)
            );
            b.setAttribute("aria-pressed", String(this.reading === alias.ref.sha));
          }
          if (this.reading && entry.ref.sha !== this.reading && !aliases.some((b) => b.ref.sha === this.reading))
            heading3.createSpan({ cls: "co-version-fallback", text: "其他版本 · " + entry.ref.sha.slice(0, 8) });
        }
        if (this.groupClosed) {
          body.remove();
          return host;
        }
        const [hasSource, folded, canRestore, layout] = this.toolbarState.split(",");
        const raw = this.markdown !== null;
        const tool = (label2, icon2, action, cls = "") => {
          const b = button5(toolbar, "co-tool " + cls, "", label2, action);
          (0, import_obsidian14.setIcon)(b.createSpan(), icon2);
          b.createSpan({ cls: "co-tool-label", text: label2 });
          return b;
        };
        const select = (action) => () => view.dispatch({ effects: blockAction.of({ block: this.row.block, action }) });
        tool("大纲", "list", select("outline"), "co-tab").setAttribute("aria-pressed", String(!raw && !this.flow));
        tool("流程", "list-tree", () => navigate({ ...this.flow?.state, focus: void 0, byLine: false }), "co-tab").setAttribute("aria-pressed", String(!!this.flow));
        tool("Markdown", "file-code-2", select("raw"), "co-tab").setAttribute("aria-pressed", String(raw));
        if (excerpts) {
          const basket = tool("摘录篮", "shopping-basket", excerpts.open, "co-basket");
          unbindBasket = bindBasket(basket, excerpts.basket);
          cleanup2.set(host, unbindBasket);
        }
        toolbar.createSpan({ cls: "co-spacer" });
        if (!raw && !this.flow) {
          if (layout) tool(layout === "full" ? "合并重复节点" : "显示完整大纲", "list-tree", () => change("full"), "co-icon co-layout-toggle");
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
        tool("新建独立大纲", "list-plus", () => add2(view, entry, true, true), "co-new-outline");
        tool("添加源码", "plus", () => add2(view, entry, true), "co-new");
      }
      if (this.flow) {
        body.replaceChildren();
        const renderer = noteRenderer(app, view);
        const path = view.state.field(import_obsidian14.editorInfoField, false)?.file?.path;
        const excerpt = path && excerpts ? { path, ...excerpts } : void 0;
        const unsubscribe = renderFlow(body, this.flow, { navigate, excerpt, openEditor: store.openEditor, markdown: renderer.markdown, read: read2 ? (item) => read2(item, view) : void 0 });
        cleanup2.set(host, () => {
          unbindBasket?.();
          unsubscribe?.();
          renderer.unload();
        });
        return host;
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
      const showNumber = orders?.bind(view, this.row, row, left, this.numbered, void 0, !!site || !!snippet2);
      if (hasChildren || this.treeClosed) {
        const arrow = button5(left, "co-arrow", this.treeClosed ? "›" : "⌄", this.treeClosed ? "展开子树" : "折叠子树", () => change("tree"));
        (0, import_obsidian14.setIcon)(arrow, this.treeClosed ? "chevron-right" : "chevron-down");
        arrow.setAttribute("aria-expanded", String(!this.treeClosed));
      } else left.createSpan({ cls: "co-dot" });
      const decl = declaration(entry);
      const { kind, color, icon } = rowAppearance(this.row);
      if (decl) {
        left.dataset.kind = decl.field ? "field" : "struct";
        left.title = "struct " + decl.qualified;
      } else if (kind) {
        left.dataset.kind = kind;
        row.dataset.kind = kind;
        left.title = kinds[kind].label;
      }
      left.dataset.color = color;
      if (icon !== "none") (0, import_obsidian14.setIcon)(left.createSpan({ cls: "co-node-icon" }), icon);
      const title = button5(left, "co-title", entry.title, "切换源码预览", () => change("source"));
      if (decl?.field) renderFieldType(
        left,
        entry,
        typeJump ? (field2) => typeJump(field2, view) : void 0,
        void 0,
        relations2 ? (field2) => relations2(field2, view) : void 0
      );
      title.setAttribute("aria-expanded", String(this.sourceOpen));
      title.title = entry.ref.repo + " · " + entry.ref.path + " · " + entry.ref.sha.slice(0, 8);
      if (entry.status) {
        const badge = status ? button5(left, "co-analysis-status", "", "修改分析状态 · " + statusLabel(entry.status), () => status(entry, view)) : left.createSpan();
        styleStatus(badge, entry.status);
      }
      const { markdown, unload } = noteRenderer(app, view);
      const editOnDoubleClick = (el) => el.addEventListener("dblclick", (e) => {
        if (e.target.closest("a,button,input")) return;
        e.preventDefault();
        e.stopPropagation();
        edit(entry, view);
      });
      const note2 = row.createDiv({ cls: "co-note", attr: { tabindex: "0", title: "双击编辑注释" } });
      if (site?.note) {
        const callNote = note2.createDiv({ cls: "co-site-note", attr: { title: "双击编辑调用点注释" } });
        markdown(callNote, site.note);
        callNote.ondblclick = (e) => {
          e.stopPropagation();
          if (!e.target.closest("a,button,input")) edit(site, view);
        };
      }
      if (entry.note) markdown(site?.note ? note2.createDiv() : note2, entry.note);
      else if (!site?.note) {
        note2.addClass("co-note-empty");
        note2.textContent = "添加注释";
      }
      editOnDoubleClick(note2);
      note2.onkeydown = (e) => {
        if (e.target === note2 && e.key === "Enter") {
          e.preventDefault();
          edit(site?.note && !entry.note ? site : entry, view);
        }
      };
      const actions = row.createDiv({ cls: "co-actions" });
      const detailButton = entry.detail ? button5(actions, "co-action co-detail-toggle", "", "显示详情", () => change("detail")) : void 0;
      if (detailButton) (0, import_obsidian14.setIcon)(detailButton, "message-square-text");
      const extras = actions.createDiv({ cls: "co-extras" });
      if (status && !entry.status) (0, import_obsidian14.setIcon)(button5(extras, "co-action co-set-status", "", "设置分析状态", () => status(entry, view)), "list-checks");
      if (favorite) (0, import_obsidian14.setIcon)(button5(extras, "co-action co-favorite", "", "收藏或取消收藏", () => favorite(entry, view)), "bookmark");
      if (relations2) (0, import_obsidian14.setIcon)(button5(extras, "co-action co-relations-open", "", "源码关系", () => relations2(entry, view)), "network");
      if (store.openEditor) (0, import_obsidian14.setIcon)(button5(extras, "co-action co-open-editor", "", "在编辑器中打开", () => store.openEditor(editorRange(entry))), "terminal");
      const sourceButton = button5(
        actions,
        "co-source-toggle",
        "",
        this.sourceOpen ? "收起本节点源码" : "展开本节点源码",
        () => change("source")
      );
      (0, import_obsidian14.setIcon)(sourceButton, "code-xml");
      sourceButton.setAttribute("aria-expanded", String(this.sourceOpen));
      const link = actions.createEl("a", {
        cls: "co-ref",
        text: entry.ref.start === entry.ref.end ? `L${entry.ref.start}` : `L${entry.ref.start}–${entry.ref.end}`,
        attr: { href: entry.ref.url, target: "_blank", rel: "noopener noreferrer", title: "在 GitHub 打开" }
      });
      (0, import_obsidian14.setIcon)(link.createSpan(), "arrow-up-right");
      if (entry.ref.repo.startsWith("local:")) {
        link.title = "在编辑器中打开";
        link.onclick = (e) => {
          e.preventDefault();
          store.openEditor?.(editorRange(entry));
        };
      }
      link.addEventListener("click", (e) => e.stopPropagation());
      const call = site ?? (entry.kind === "call" ? entry : void 0);
      if (call && definition2) {
        const dispatch = !call.target && relations2 && hasDispatch(call.detail);
        const action = call.target ? "进入定义" : dispatch ? "源码关系" : "关联定义";
        const go = button5(left, "co-call-target", "", action, () => dispatch ? relations2(call, view) : definition2(call, view, call, false));
        (0, import_obsidian14.setIcon)(go, call.target ? "arrow-up-right" : dispatch ? "network" : "link");
        go.title = call.target ? "进入定义 · " + call.target : dispatch ? "查看条件实现与候选" : "关联已有节点或粘贴函数定义";
        if (call.target || dispatch) (0, import_obsidian14.setIcon)(button5(extras, "co-action co-relink", "", "更改定义关联", () => definition2(call, view, call, true)), "link");
      }
      if (site) {
        title.title += "\n调用点 · " + site.ref.path + " " + label(site.ref);
        if (read2) button5(left, "co-site-location", label(site.ref), "查看调用点 " + label(site.ref), () => read2(site, view));
        (0, import_obsidian14.setIcon)(button5(extras, "co-action", "", "编辑调用点", () => edit(site, view)), "pencil-line");
      }
      if (snippet2 && read2) (0, import_obsidian14.setIcon)(button5(extras, "co-action", "", "查看逻辑块 " + label(snippet2.ref), () => read2(snippet2, view)), "locate");
      if (references && (!entry.kind || entry.kind === "function")) (0, import_obsidian14.setIcon)(button5(extras, "co-action co-references", "", "查看反向引用", () => references(entry, view)), "git-merge");
      (0, import_obsidian14.setIcon)(button5(extras, "co-action", "+", "添加子节点", () => add2(view, entry)), "plus");
      (0, import_obsidian14.setIcon)(button5(extras, "co-action", "", "编辑节点", () => edit(entry, view)), "pencil");
      if (access && (!decl || decl.field)) {
        const incoming = !!decl?.field;
        (0, import_obsidian14.setIcon)(button5(extras, "co-action co-fields", "", incoming ? "已记录访问" : "关联字段", () => access(entry, view)), incoming ? "list-tree" : "list-plus");
      }
      if (version) (0, import_obsidian14.setIcon)(button5(extras, "co-action co-version", "", "对比源码版本", () => version(entry, view)), "git-compare");
      if (hasChildren) (0, import_obsidian14.setIcon)(button5(extras, "co-action co-show-flow", "", "查看流程", () => navigate({ focus: entry.id })), "list-tree");
      if (read2) (0, import_obsidian14.setIcon)(button5(extras, "co-action co-read", "", "进入函数阅读", () => read2(entry, view)), "book-open");
      if (remove) (0, import_obsidian14.setIcon)(button5(extras, "co-action co-delete", "", "删除节点", () => remove(entry, view)), "trash-2");
      let dispose;
      if (this.sourceOpen) {
        const saved = positions.get(view) || /* @__PURE__ */ new Map();
        positions.set(view, saved);
        const sections2 = sectionFolds(this.scope, entry, this.children);
        const key3 = this.scope + "@" + entry.id + "@" + entry.ref.url;
        const position = saved.get(key3)?.() ?? {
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
          annotationRenderer: () => noteRenderer(app, view),
          ready: (_nav, _code, read3) => {
            current = read3;
            saved.set(key3, read3);
          },
          save: (line, text, scroll, owner) => preserve(scroll, () => annotate?.(owner || entry, view, line, text) ?? false),
          ranges: extract ? {
            externalDefinition: externalDefinitions(app, view.state.field(import_obsidian14.editorInfoField, false)?.file?.path || ""),
            entry,
            children: this.children,
            onFold: sections2.save,
            inlineOnly: this.inlineOnly,
            toggleLayout: () => change("inline"),
            tree: { closed: this.collapsed, expand: (ids2) => view.dispatch({ effects: revealParents.of([entry.id, ...ids2]) }) },
            edit: (child) => edit(child, view),
            status: status ? (child) => status(child, view) : void 0,
            addField: orders ? (line) => orders.addField(view, entry, line) : void 0,
            symbol: relations2 ? (e, s) => relations2(e, view, s) : void 0,
            access: access ? (e, selection) => access(e, view, selection) : void 0,
            follow: definition2 ? (child) => definition2(entry, view, child, false) : void 0,
            locate: (child) => {
              view.dispatch({ effects: [
                revealParents.of([child.id, ...this.children.find((e) => e.id === child.id)?.ancestors || [entry.id]]),
                import_view.EditorView.scrollIntoView(child.from, { y: "center" })
              ] });
              view.requestMeasure({
                read: () => view.dom.querySelector('[data-co-id="' + child.id + '"],[data-co-site="' + child.id + '"],[data-co-snippet="' + child.id + '"]'),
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
          if (current && saved.get(key3) === current) {
            const pos = current();
            saved.set(key3, () => pos);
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
          renderer.markdown(detail, accessDetail(entry.detail));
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
      cleanup2.set(host, () => {
        unbindBasket?.();
        dispose?.();
        unloadDetail?.();
        unload();
      });
      return host;
    }
    destroy(dom) {
      cleanup2.get(dom)?.();
      cleanup2.delete(dom);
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
      const root = createDiv();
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
    constructor(version2) {
      super();
      this.version = version2;
    }
    eq(other) {
      return other.version === this.version;
    }
    toDOM() {
      const span = createSpan();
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
      const note2 = text.includes("^co-") || /code-outline/i.test(text) ? scanNote(text) : void 0;
      result = note2 ? { entries: parseScanned(note2), markers: note2.markers } : { entries: [], markers: [] };
      parsed.set(state.doc, result);
    }
    return result;
  }
  const entriesFor = (state) => snapshot(state).entries;
  function decorate(state, ui) {
    const numbered = orders?.settings(ui.scope).numbered ?? false;
    if (!state.field(import_obsidian14.editorLivePreviewField, false)) return import_view.Decoration.none;
    const note2 = snapshot(state);
    const { entries, markers } = note2;
    const ids2 = () => note2.ids ?? (note2.ids = blockIdLines(state.doc.toString()));
    const rows = rowsFor(entries, ui.tree);
    const ranges = [];
    const starts = /* @__PURE__ */ new Map();
    for (const m of markers) {
      if (!m.supported) {
        ranges.push(import_view.Decoration.widget({ widget: new FormatWarning(m.version), side: 1 }).range(m.headerEnd));
      } else if (m.first !== void 0) starts.set(m.first, m);
    }
    const closed = (row) => row.hasChildren && ui.tree.has(row.entry.id);
    const showSource = (row) => !ui.group.has(row.block) && !ui.flow.has(row.block) && !row.hidden && !closed(row) && ui.source.has(row.entry.id);
    const collapsed = new Set(rows.filter(closed).map((r) => r.entry.id));
    const linked = /* @__PURE__ */ new Map();
    const embedded = /* @__PURE__ */ new Set();
    if (extract && ui.source.size) {
      const localDefinition = localDefinitions(rows, () => state.doc.toString());
      rows.forEach((row, index) => {
        const { entry } = row;
        if (embedded.has(entry.id) || !showSource(row)) return;
        const matches = descendants(rows, index, localDefinition);
        linked.set(entry.id, matches);
        if (ui.inline.has(entry.id)) for (const item of matches) embedded.add(item.id);
      });
    }
    const groups = /* @__PURE__ */ new Map();
    const mixed = new Set(rows.filter((r) => !r.first && !r.depth).map((r) => r.block));
    for (const { entry, first, block } of rows) {
      if (!first || entry.kind !== "function" || mixed.has(block)) continue;
      const key3 = groupId(entry);
      if (!key3) continue;
      const tabs = groups.get(key3) ?? [];
      const title = starts.get(entry.from)?.heading?.title;
      tabs.push({ entry, label: title?.split(" · ").slice(1).join(" · ") || entry.ref.sha.slice(0, 8) });
      groups.set(key3, tabs);
    }
    for (const [key3, tabs] of groups) {
      if (tabs.length < 2 || new Set(tabs.map((t) => t.entry.ref.sha)).size !== tabs.length) groups.delete(key3);
      else if (new Set(tabs.map((t) => t.label)).size !== tabs.length)
        for (const tab of tabs) tab.label = tab.entry.ref.sha.slice(0, 12);
    }
    for (let start2 = 0; start2 < rows.length; ) {
      const block = rows[start2].block;
      const raw = ui.raw.has(block);
      let detail = false, source = false, folded = false, restore = false, callout = false;
      let end2 = start2;
      do {
        const row = rows[end2++];
        const { id, detail: content } = row.entry;
        detail || (detail = ui.detail.has(id));
        source || (source = ui.source.has(id));
        folded || (folded = closed(row));
        restore || (restore = ui.lastSource.has(id));
        callout || (callout = /^\s*>[ \t>]*\[!/m.test(content));
      } while (rows[end2]?.block === block);
      const groupClosed = ui.group.has(block);
      const root = rows[start2].entry;
      const marker = starts.get(root.from);
      const selected = perspective?.() || "", prefix3 = root.ref.repo.toLowerCase() + "@";
      const reading = selected.startsWith(prefix3) ? selected.slice(prefix3.length) : "";
      const key3 = groupId(root), tabs = key3 && groups.get(key3);
      if (tabs && tabs.some((t) => t.entry === root)) {
        const active = tabs.find((t) => t.entry.id === ui.versions.get(key3)) ?? tabs.find((t) => t.entry.ref.sha === reading) ?? tabs.find((t) => bindings(t.entry).some((b) => b.ref.sha === reading)) ?? tabs[0];
        if (active.entry !== root) {
          ranges.push(import_view.Decoration.replace({ block: true }).range(marker?.from ?? root.from, rows[end2 - 1].entry.to));
          start2 = end2;
          continue;
        }
      }
      const title = marker?.heading?.title || root.title;
      const flowState = ui.flow.get(block);
      const flow2 = flowState && !groupClosed ? { state: flowState, rows: rows.slice(start2, end2) } : void 0;
      const scope = rows.slice(start2, end2);
      const compact = raw || flow2 || groupClosed || numbered ? scope : compactRows(scope, ids2, (e) => ui.source.has(e.id));
      const layout = compact === scope ? "" : ui.full.has(block) ? "full" : "compact";
      const projected = layout === "compact" ? new Map(compact.map((r) => [r.entry.id, r])) : void 0;
      const display = (i) => projected ? projected.get(rows[i].entry.id) : rows[i];
      const toolbar = [source ? "open" : "", folded ? "folded" : "", restore ? "restore" : "", layout].join(",");
      const items = [];
      for (let i = start2; i < end2; i++) {
        const row = display(i), entry = row.entry;
        if (groupClosed || flow2) i = end2 - 1;
        else if (!raw) while (i + 1 < end2) {
          const next = display(i + 1);
          if (next && !next.hidden && !embedded.has(next.entry.id)) break;
          i++;
        }
        const from = row.first && marker ? marker.from : entry.from;
        const folded2 = ui.tree.has(entry.id) || !!(row.site && row.site.id === row.parent && ui.tree.has(row.site.id));
        const widget = new OutlineWidget(
          ui.scope,
          row,
          !folded2 && showSource(row),
          folded2,
          ui.detail.has(entry.id),
          raw ? state.doc.sliceString(from, entry.to) : null,
          row.first ? toolbar : "",
          row.first ? title : "",
          groupClosed,
          row.first && detail,
          linked.get(entry.id) || [],
          ui.inline.has(entry.id),
          collapsed,
          numbered,
          flow2,
          tabs || void 0,
          reading
        );
        if (callout) items.push(widget);
        else ranges.push(import_view.Decoration.replace({ block: true, widget }).range(from, rows[i].entry.to));
      }
      if (callout) {
        ranges.push(import_view.Decoration.replace({ block: true, widget: new CalloutOutline(items) }).range(marker?.from ?? root.from, rows[end2 - 1].entry.to));
      }
      start2 = end2;
    }
    return import_view.Decoration.set(ranges, true);
  }
  const scopeFor = (state) => noteScope(app, state.field(import_obsidian14.editorInfoField, false)?.file?.path);
  function initial(state, scope) {
    const ui = {
      scope,
      full: /* @__PURE__ */ new Set(),
      versions: /* @__PURE__ */ new Map(),
      flow: /* @__PURE__ */ new Map(),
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
    update(value, tr2) {
      const scope = scopeFor(tr2.state);
      const loading = value.scope !== scope || tr2.docChanged && !tr2.startState.doc.length;
      let changed2 = loading || tr2.docChanged || tr2.effects.some((e) => e.is(orderChanged) || e.is(readingVersionChanged)) || tr2.startState.field(import_obsidian14.editorLivePreviewField, false) !== tr2.state.field(import_obsidian14.editorLivePreviewField, false);
      const focus = tr2.selection && entriesFor(tr2.state).find((e) => e.from <= tr2.selection.main.head && e.to >= tr2.selection.main.head);
      if (focus) changed2 = true;
      if (!changed2 && !tr2.effects.some((e) => e.is(showFlow) || e.is(toggle) || e.is(allRows) || e.is(blockAction) || e.is(revealParents))) return value;
      const ui = loading ? initial(tr2.state, scope) : { scope, full: new Set(value.full), versions: new Map(value.versions), flow: new Map(value.flow), group: new Set(value.group), inline: new Set(value.inline), raw: new Set(value.raw), lastSource: new Set(value.lastSource), source: new Set(value.source), tree: new Set(value.tree), detail: new Set(value.detail) };
      const activate = (id) => {
        const rows = rowsFor(entriesFor(tr2.state));
        const block = rows.find((r) => r.entry.id === id)?.block;
        const root = rows.find((r) => r.entry.id === block)?.entry;
        const key3 = root && groupId(root);
        if (key3 && root) ui.versions.set(key3, root.id);
      };
      if (focus) activate(focus.id);
      if (tr2.docChanged && ui.tree.size) {
        for (const row of rowsFor(entriesFor(tr2.state))) if (!row.hasChildren) ui.tree.delete(row.entry.id);
      }
      for (const effect of tr2.effects) {
        if (effect.is(readingVersionChanged)) ui.versions.clear();
        if (effect.is(showFlow)) {
          const { block, state } = effect.value;
          ui.raw.delete(block);
          ui.flow.set(block, state);
          changed2 = true;
        }
        if (effect.is(revealParents)) {
          activate(effect.value[0]);
          for (const id2 of effect.value.slice(1)) {
            ui.tree.delete(id2);
            ui.inline.delete(id2);
          }
          const block = rowsFor(entriesFor(tr2.state)).find((r) => effect.value[0] === r.entry.id)?.block;
          if (block) {
            ui.group.delete(block);
            ui.raw.delete(block);
            ui.flow.delete(block);
          }
          changed2 = true;
        }
        if (effect.is(allRows) || effect.is(blockAction)) {
          changed2 = true;
          const block = effect.is(blockAction) ? effect.value.block : void 0;
          const action = effect.is(blockAction) ? effect.value.action : effect.value;
          const rows = rowsFor(entriesFor(tr2.state)).filter((r) => !block || r.block === block);
          const remember = rows.some((r) => ui.source.has(r.entry.id));
          const parents = new Map(rows.map((r) => [r.entry.id, r.parent]));
          const restore = rows.some((r) => ui.lastSource.has(r.entry.id));
          for (const row of rows) {
            const id2 = row.entry.id;
            switch (action) {
              case "raw":
                ui.flow.delete(row.block);
                ui.raw.add(row.block);
                break;
              case "outline":
                ui.flow.delete(row.block);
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
        const { kind, id, unfold } = effect.value;
        if (unfold && (kind === "source" || kind === "tree")) {
          ui.tree.delete(unfold);
          ui.tree.delete(id);
          if (kind === "source") ui.source.add(id);
        } else if (kind === "source" && ui.tree.delete(id)) ui.source.add(id);
        else if (!ui[kind].delete(id)) ui[kind].add(id);
        changed2 = true;
      }
      if (!changed2) return value;
      return { ...ui, decorations: decorate(tr2.state, ui) };
    },
    provide: (f) => import_view.EditorView.decorations.from(f, (value) => value.decorations)
  });
  const persist = import_view.EditorView.updateListener.of((update) => {
    if (!update.transactions.some((tr2) => tr2.effects.some((e) => e.is(toggle) || e.is(allRows) || e.is(blockAction) || e.is(revealParents)))) return;
    const ui = update.state.field(field);
    saveFolds(ui.scope, entriesFor(update.state), ui);
  });
  return [field, persist, import_view.EditorView.atomicRanges.of((view) => view.state.field(field).decorations)];
}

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
    const note2 = scanNote(text);
    this.markers = note2.markers;
    for (const row of rowsFor(parseScanned(note2))) {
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
  duplicates() {
    if (this.duplicateBlocks) return this.duplicateBlocks;
    const result = /* @__PURE__ */ new Map();
    for (const [id, lines] of blockIdLines(this.text)) {
      const node = this.byId.get(id);
      if (node && lines.length > 1) {
        const issue = "#^" + id + " · 第 " + lines.join("、") + " 行";
        const old = result.get(node.block);
        result.set(node.block, old ? old + "，" + issue : issue);
      }
    }
    return this.duplicateBlocks = result;
  }
  writable(n, path = "") {
    const duplicate = this.duplicates().get(n.block);
    if (duplicate) throw Error("重复块 ID · " + path + duplicate + "，请先在源码模式核对。");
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
    for (const issue of this.duplicates().values()) lines.push("重复块 ID · " + issue + "，已停止该大纲的结构化编辑。");
    if (this.unsafe.size) lines.push(this.unsafe.size + " 个大纲存在无法安全写回的元数据。");
    return lines.join("\n");
  }
  // An edit in a neighboring block must not change the text or boundaries
  // of any protected list (including a version that uses unfamiliar syntax).
  verifyProtected(next) {
    const frozen = (tree) => tree.markers.filter((m) => !m.supported).map((m) => tree.text.slice(m.from, m.to));
    const before = frozen(this), after = frozen(next);
    for (const { entry, parent } of next.nodes) {
      if (!hasDeclaration(entry)) continue;
      const old = this.byId.get(entry.id);
      if (old && old.parent?.entry.id === parent?.entry.id && old.entry.ref.url === entry.ref.url && old.parent?.entry.ref.url === parent?.entry.ref.url && this.text.slice(old.entry.from, old.entry.to) === next.text.slice(entry.from, entry.to)) continue;
      const d = declaration(entry);
      if (!d) throw Error("声明标记与源码范围不符，请检查 " + entry.title + " 的永久链接。");
      if (d.field ? !parent || declaration(parent.entry)?.qualified !== d.name || !contains(parent.entry.ref, entry.ref) : !!parent && entry.kind !== "struct")
        throw Error("字段须保留在所属结构体下，跨笔记转移时请移动整个结构体。");
    }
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
    const choice2 = value.placement;
    if (choice2?.at === "before" || choice2?.at === "after") {
      const ref = siblings.find((s) => s.entry.id === choice2.ref);
      if (!ref) throw Error("参考节点已变化，请重新选择同级节点。");
      return choice2.at === "before" ? ref.entry.from : ref.end + 1;
    }
    if (!siblings.length) {
      if (parent) return parent.entry.to + 1;
      return exclude.entry.from;
    }
    if (choice2?.at === "first") return siblings[0].entry.from;
    if (parent && this.comparable(parent, value) && (choice2?.at === "auto" || !choice2 && !this.manual.has(parent.entry.id))) {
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
    const start2 = n.entry.from, end2 = n.end;
    const indent = parent ? this.childIndent(parent) : this.root(n).entry.indent;
    const moved = retab(content, n.entry.indent, indent);
    if (gap === start2 || gap === end2 + 1) return [{ from: start2, to: end2, insert: moved }];
    if (gap < start2) return [{ from: gap, to: end2, insert: moved + "\n" + this.text.slice(gap, start2 - 1) }];
    if (gap > end2 + 1) return [{ from: start2, to: gap - 1, insert: this.text.slice(end2 + 1, gap - 1) + "\n" + moved }];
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
    const ordered = [...slots].sort((a3, b) => a3.entry.ref.start - b.entry.ref.start);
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
    const start2 = marker ? marker.from : n.entry.from, end2 = n.end;
    if (this.text[end2] === "\n") return { from: start2, to: end2 + 1, insert: "" };
    return { from: Math.max(0, start2 - 1), to: end2, insert: "" };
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
  splitOutlineIssue(n) {
    if (declaration(n.entry)?.field) return "字段须保留在所属结构体下，请选择整个结构体。";
    if (n.block === n.entry.id && this.nodes[n.index + n.count + 1]?.block !== n.block)
      return "这个节点已经是独立大纲的唯一根节点。";
  }
  splitOutline(id, title) {
    const { root, text, remove } = this.exportSubtree(id);
    const issue = this.splitOutlineIssue(root);
    if (issue) throw Error(issue);
    const last = this.siblings(root.block).at(-1);
    this.checkBoundary(last);
    const moved = retab(text, root.entry.indent, "");
    const right = this.text[last.end + 1] && this.text[last.end + 1] !== "\n" ? "\n" : "";
    const outline = FORMAT_MARKER + "\n" + heading2(title.trim() || root.entry.title) + "\n" + moved + right;
    if (root.end === last.end)
      return [{ from: root.entry.from, to: last.end, insert: "\n" + outline }];
    return [remove, { from: last.end, to: last.end, insert: "\n\n" + outline }];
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
    const updated = nodeText(value, e.id, e.indent, this.text.slice(e.from, e.to), e, this.childIndent(n));
    if (parent === n.parent && !value.placement) return [{ from: e.from, to: e.to, insert: updated }];
    const gap = !parent && !value.placement ? this.root(n).end + 1 : this.gap(n.block, parent, value, n);
    return this.relocate(n, parent, gap, updated + this.text.slice(e.to, n.end));
  }
  /** The transfer planner works on the exact Markdown, not serialized nodes. */
  exportSubtree(id, path = "") {
    const n = this.target(id);
    if (!n) throw Error("请选择源码节点。");
    this.writable(n, path);
    this.checkBoundary(n);
    if (this.text.includes("\r")) throw Error("源笔记包含 CRLF，请先转换为 LF 再转移子树。");
    const nodes = this.nodes.slice(n.index, n.index + n.count + 1);
    for (const child of nodes) this.writable(child);
    return { root: n, nodes, text: this.text.slice(n.entry.from, n.end), remove: this.removeRange(n) };
  }
  insertSubtree(content, indent, title, anchorId, asChild = false) {
    if (this.text.includes("\r")) throw Error("目标笔记包含 CRLF，请先转换为 LF 再转移子树。");
    const anchor = this.target(anchorId || "");
    if (anchor) {
      this.writable(anchor);
      if (asChild) {
        this.checkBoundary(anchor);
        const gap2 = anchor.end + 1;
        this.checkGap(anchor.block, gap2);
        return { change: this.insertAt(gap2, retab(content, indent, this.childIndent(anchor))), parentId: anchor.entry.id };
      }
      const root = this.root(anchor);
      const sibling = this.siblings(root.block, void 0).at(-1);
      this.writable(sibling);
      this.checkBoundary(sibling);
      const gap = sibling.end + 1;
      this.checkGap(root.block, gap);
      return { change: this.insertAt(gap, retab(content, indent, root.entry.indent)), parentId: "" };
    }
    const moved = retab(content, indent, "");
    const prefix3 = !this.text || this.text.endsWith("\n\n") ? "" : this.text.endsWith("\n") ? "\n" : "\n\n";
    return { change: { from: this.text.length, to: this.text.length, insert: prefix3 + FORMAT_MARKER + "\n" + heading2(title) + "\n" + moved + "\n" }, parentId: "" };
  }
  remove(n, subtree) {
    this.writable(n);
    this.checkBoundary(n);
    if (subtree || !n.firstChild) return [this.removeRange(n)];
    const promoted = this.text.slice(n.firstChild.entry.from, n.end);
    return [{ from: n.entry.from, to: n.end, insert: retab(promoted, n.firstChild.entry.indent, n.entry.indent) }];
  }
};

// src/transfer.ts
function applyText(text, changes) {
  let cursor = 0, result = "";
  for (const c of [...changes].sort((a3, b) => a3.from - b.from || a3.to - b.to)) {
    if (c.from < cursor || c.to < c.from || c.to > text.length) throw Error("编辑区间重叠或越界，已取消转移。");
    result += text.slice(cursor, c.from) + c.insert;
    cursor = c.to;
  }
  return result + text.slice(cursor);
}
function allocateId(used) {
  let id;
  do {
    const bytes = new Uint8Array(8);
    if (typeof crypto !== "undefined" && crypto.getRandomValues) crypto.getRandomValues(bytes);
    else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    id = "co-" + Array.from(bytes, (v) => v.toString(16).padStart(2, "0")).join("");
  } while (used.has(id));
  return id;
}
function closingBackticks(text, run, from = 0) {
  for (let at2 = text.indexOf(run, from); at2 >= 0; at2 = text.indexOf(run, at2 + run.length)) if (text[at2 - 1] !== "`" && text[at2 + run.length] !== "`") return at2;
  return -1;
}
function wikiLinks(text) {
  const links = [];
  let offset = 0, fence = "", inline2 = "", comment = false;
  for (const line of text.split("\n")) {
    const marker = /^(?:[ \t]*(?:>[ \t]*|[-*+][ \t]+|\d+[.)][ \t]+))*[ \t]*(`{3,}|~{3,})(.*)\r?$/.exec(line);
    if (fence) {
      if (marker && marker[1].startsWith(fence) && !marker[2].trim()) fence = "";
      offset += line.length + 1;
      continue;
    }
    if (marker && !comment) {
      fence = marker[1];
      inline2 = "";
      offset += line.length + 1;
      continue;
    }
    let i = 0;
    if (inline2) {
      if (!line.trim()) inline2 = "";
      else {
        const end2 = closingBackticks(line, inline2);
        if (end2 < 0) {
          offset += line.length + 1;
          continue;
        }
        i = end2 + inline2.length;
        inline2 = "";
      }
    }
    while (i < line.length) {
      if (comment) {
        const end2 = line.indexOf("-->", i);
        if (end2 < 0) break;
        comment = false;
        i = end2 + 3;
        continue;
      }
      if (line.startsWith("<!--", i)) {
        comment = true;
        i += 4;
        continue;
      }
      if (line[i] === "\\") {
        i += 2;
        continue;
      }
      if (line[i] === "`") {
        const run = /^`+/.exec(line.slice(i))[0], end2 = closingBackticks(line, run, i + run.length);
        if (end2 >= 0) {
          i = end2 + run.length;
          continue;
        }
        const continuation = text.slice(offset + line.length + 1).split(/\n[ \t]*\n/, 1)[0];
        if (continuation.trim() && closingBackticks(continuation, run) >= 0) {
          inline2 = run;
          break;
        }
        i += run.length;
        continue;
      }
      if (line.startsWith("[[", i)) {
        const match = /^\[\[([^[\]|\r\n]+)(\|[^[\]\r\n]*)?\]\]/.exec(line.slice(i));
        if (match) {
          links.push({ from: offset + i, to: offset + i + match[0].length, link: match[1], alias: match[2] || "" });
          i += match[0].length;
          continue;
        }
      }
      i++;
    }
    offset += line.length + 1;
  }
  return links;
}
function splitLink(link) {
  const hash = link.indexOf("#");
  return hash < 0 ? { file: link, sub: "" } : { file: link.slice(0, hash), sub: link.slice(hash) };
}
function fullLink(path, from, sub, resolve2) {
  if (path === from && sub) return sub;
  for (const f of [path.replace(/\.md$/i, ""), path]) {
    if (f && !/[#|[\]\r\n]/.test(f) && resolve2(f, from) === path) return f + sub;
  }
  throw Error("不能创建无歧义的链接：" + path + "（来源：" + from + "）");
}
function linkEdit(link, value) {
  if (value === link.link) return;
  return { from: link.from, to: link.to, insert: "[[" + value + link.alias + "]]" };
}
function planTransfer(notes2, choice2, resolve2, allocate = allocateId) {
  const { source, destination, id, mode } = choice2;
  if (source === destination) throw Error("请选择另一篇笔记。");
  const srcText = notes2.get(source), destText = notes2.get(destination);
  if (srcText === void 0 || destText === void 0) throw Error("源或目标笔记不存在。");
  const src = new OutlineTree(srcText), dest = new OutlineTree(destText);
  const exported = src.exportSubtree(id, source);
  const srcIds = blockIdLines(srcText), destIds = blockIdLines(destText), used = new Set(destIds.keys());
  if (choice2.anchor) {
    const rows = destIds.get(choice2.anchor);
    if (rows && rows.length > 1) throw Error(duplicateMessage(destination, choice2.anchor, rows));
  }
  const idMap = /* @__PURE__ */ new Map();
  for (const n of exported.nodes) {
    const old = n.entry.id;
    if (srcIds.get(old)?.length !== 1) throw Error("源笔记存在重复块 ID · " + source + "#^" + old + " · 第 " + srcIds.get(old)?.join("、") + " 行");
    const next = mode === "move" && !used.has(old) ? old : allocate(/* @__PURE__ */ new Set([...used, ...srcIds.keys()]));
    if (used.has(next) || !/^co-[a-zA-Z0-9-]+$/.test(next)) throw Error("无法分配唯一块 ID。");
    used.add(next);
    idMap.set(old, next);
  }
  let references = 0;
  const relocated = (link) => {
    const { file, sub } = splitLink(link.link), path = file ? resolve2(file, source) : source;
    const block = /^#\^(co-[a-zA-Z0-9-]+)$/.exec(sub)?.[1];
    if (!path) {
      if (file && resolve2(file, destination)) throw Error("未解析的链接转移后可能指向其他笔记：" + link.link);
      return;
    }
    if (path === source && block && idMap.has(block)) {
      const result2 = linkEdit(link, "#^" + idMap.get(block));
      if (result2) references++;
      return result2;
    }
    const current = file ? resolve2(file, destination) : destination;
    if (current === path) return;
    const result = linkEdit(link, fullLink(path, destination, sub, resolve2));
    if (result) references++;
    return result;
  };
  const movedEdits = wikiLinks(exported.text).map(relocated).filter((v) => !!v);
  for (const n of exported.nodes) {
    const old = n.entry.id, next = idMap.get(old);
    if (next === old) continue;
    const pos = n.entry.from - exported.root.entry.from;
    const line = exported.text.slice(pos).split("\n", 1)[0];
    const match = /[ \t]+\^(co-[a-zA-Z0-9-]+)[ \t]*$/.exec(line);
    if (!match || match[1] !== old) throw Error("无法定位块 ID：" + old);
    const from = pos + match.index + match[0].indexOf("^") + 1;
    movedEdits.push({ from, to: from + old.length, insert: next });
  }
  const moved = applyText(exported.text, movedEdits);
  const insert = dest.insertSubtree(moved, exported.root.entry.indent, exported.root.entry.title, choice2.anchor, choice2.asChild);
  const changes = /* @__PURE__ */ new Map([[destination, [insert.change]]]);
  if (mode === "move") {
    changes.set(source, [exported.remove]);
    for (const [path, text] of notes2) {
      for (const match of text.matchAll(/\]\([^\r\n)]*#(?:\^|%5E)(co-[a-zA-Z0-9-]+)\b/gi)) {
        if (idMap.has(match[1])) throw Error("存在 Markdown 格式的块链接，请改用双链后再移动：" + path);
      }
      for (const link of wikiLinks(text)) {
        if (path === source && link.from >= exported.remove.from && link.to <= exported.remove.to) continue;
        const { file, sub } = splitLink(link.link), block = /^#\^(co-[a-zA-Z0-9-]+)$/.exec(sub)?.[1];
        if (!block || !idMap.has(block)) continue;
        const target = file ? resolve2(file, path) : path;
        if (file && !target) throw Error("存在无法解析的同 ID 双链，请先修复引用：" + path + " · " + link.link);
        if (target !== source) continue;
        const change = linkEdit(link, fullLink(destination, path, "#^" + idMap.get(block), resolve2));
        if (change) {
          const list = changes.get(path) || [];
          list.push(change);
          changes.set(path, list);
          references++;
        }
      }
    }
  }
  const edits = [];
  for (const [path, delta] of changes) {
    const before = notes2.get(path), after = applyText(before, delta);
    if (before === after) continue;
    const prev = path === source ? src : path === destination ? dest : new OutlineTree(before), next = new OutlineTree(after);
    prev.verifyProtected(next);
    const expected = new Map(prev.nodes.map((n) => [n.entry.id, { parent: n.parent?.entry.id || "", ref: n.entry.ref.url, status: n.entry.status, unknown: n.entry.unknownMetadata }]));
    if (path === source && mode === "move") for (const old of idMap.keys()) expected.delete(old);
    if (path === destination) for (const n of exported.nodes) expected.set(idMap.get(n.entry.id), { parent: n === exported.root ? insert.parentId : idMap.get(n.parent.entry.id), ref: n.entry.ref.url, status: n.entry.status, unknown: n.entry.unknownMetadata });
    if (expected.size !== next.nodes.length || next.nodes.some((n) => {
      const e = expected.get(n.entry.id);
      return !e || e.parent !== (n.parent?.entry.id || "") || e.ref !== n.entry.ref.url || e.status !== n.entry.status || JSON.stringify(e.unknown) !== JSON.stringify(n.entry.unknownMetadata);
    })) throw Error("转移会改变无关节点或布局：" + path);
    if (path === destination) {
      const counts = blockIdLines(after);
      for (const nextId of idMap.values()) if (counts.get(nextId)?.length !== 1) throw Error("目标笔记块 ID 冲突：" + nextId);
    }
    edits.push({ path, before, after, changes: delta });
  }
  edits.sort((a3, b) => (a3.path === destination ? 0 : a3.path === source ? 2 : 1) - (b.path === destination ? 0 : b.path === source ? 2 : 1));
  return { choice: choice2, idMap, edits, sourceGuard: { path: source, before: srcText, after: srcText, changes: [] }, nodes: exported.nodes.length, references, rootTitle: exported.root.entry.title };
}
function reverse(edit) {
  return { path: edit.path, before: edit.after, after: edit.before, changes: [{ from: 0, to: edit.after.length, insert: edit.before }] };
}
async function recoverTransfer(applied, io) {
  const pending2 = [...applied], restored = [];
  const checkRestored = async () => {
    for (const note2 of restored) if (await io.read(note2.path) !== note2.before) throw Error("恢复期间笔记又被修改：" + note2.path);
  };
  while (pending2.length) {
    const original = pending2.at(-1), edit = reverse(original);
    try {
      await checkRestored();
      const current = await io.read(edit.path);
      if (current !== edit.after) {
        if (current !== edit.before) throw Error("笔记已被修改，不能覆盖：" + edit.path);
        await io.write(edit);
        if (await io.read(edit.path) !== edit.after) throw Error("恢复结果无法验证：" + edit.path);
      }
      restored.push(original);
      pending2.pop();
      await checkRestored();
    } catch (error) {
      return { ok: false, message: String(error), pending: [...applied] };
    }
  }
  return { ok: true, message: "已恢复到转移前的内容。", pending: [] };
}
async function executeTransfer(plan, io) {
  const applied = [];
  try {
    for (const edit of plan.edits) {
      if (edit.path === plan.choice.source) {
        for (const done of applied) if (await io.read(done.path) !== done.after) throw Error("转移期间笔记又被修改：" + done.path);
      }
      if (await io.read(edit.path) !== edit.before) throw Error("笔记已变化：" + edit.path);
      applied.push(edit);
      await io.write(edit);
      if (await io.read(edit.path) !== edit.after) throw Error("写入结果无法验证：" + edit.path);
    }
    for (const done of applied) if (await io.read(done.path) !== done.after) throw Error("转移期间笔记又被修改：" + done.path);
    return { ok: true, message: "转移成功。", pending: plan.choice.mode === "copy" ? [...applied, plan.sourceGuard] : applied };
  } catch (error) {
    if (applied.length && !applied.some((edit) => edit.path === plan.choice.source)) applied.push(plan.sourceGuard);
    const recovered = await recoverTransfer(applied, io);
    return { ok: false, message: String(error) + (recovered.ok ? "；已回滚完成的写入。" : "；恢复未完成：" + recovered.message), pending: recovered.pending };
  }
}

// src/relations.ts
var relationKinds = ["条件实现", "待确认", "宏定义", "内嵌", "指针", "保护", "依赖", ...Object.keys(symbolRelations)];
var encode2 = (ref) => encodeURIComponent(ref.url).replaceAll("-", "%2D");
function relations(detail) {
  const rows = [];
  if (!detail.includes("<!-- co-relation ")) return rows;
  const links = new Map(wikiLinks(detail).map((l) => [l.from, l.link]));
  let offset = 0;
  for (const [row, raw] of detail.split("\n").entries()) {
    const start2 = offset;
    offset += raw.length + 1;
    const m = /^<!-- co-relation (\S+) (\S+) --> L([1-9]\d*) (\S+) (\[\[[^[\]]+\]\])(?: \[依据\]\((\S+)\))? · (.+)$/.exec(raw);
    if (!m || !relationKinds.includes(m[4])) continue;
    const link = links.get(start2 + raw.indexOf("[["));
    if (!link) continue;
    const evidence = m[6] ? parseRef(m[6]) : void 0;
    if (evidence === null) continue;
    rows.push({ row, raw, link, origin: m[1], destination: m[2], line: Number(m[3]), kind: m[4], evidence, condition: m[7] });
  }
  return rows;
}
function changed(encoded, ref) {
  try {
    const old = parseRef(decodeURIComponent(encoded));
    if (old && old.repo !== ref.repo) return "仓库已改绑";
    if (old && old.sha !== ref.sha) return "提交已变化";
  } catch {
    return "位置编码损坏";
  }
  return "文件或范围已变化";
}
function problem(source, r, target, catalog) {
  const e = source.entry;
  if (source.duplicateId) return "来源块 ID 重复";
  if (source.shared || e.unsafeMetadata) return "来源元数据无效或非原始节点";
  if (encode2(e.ref) !== r.origin) return "来源" + changed(r.origin, e.ref);
  if (r.line < e.ref.start || r.line > e.ref.end) return "来源行已超出节点范围";
  if (!target) return "目标 · " + (catalog?.missing(r.link, source.path) ?? "不存在");
  if (target.duplicateId) return "目标块 ID 重复";
  if (target.shared || target.entry.unsafeMetadata) return "目标元数据无效或非原始节点";
  if (encode2(target.entry.ref) !== r.destination) return "目标" + changed(r.destination, target.entry.ref);
  const required = symbolTarget(r.kind);
  if (required && target.entry.kind !== required) return required === "macro" ? "宏引用需要指向宏定义" : "变量访问需要指向全局变量";
  if (r.kind === "条件实现" && (!r.evidence || target.entry.kind !== "function" || e.kind !== "call")) return "条件实现需要调用点、函数定义和赋值依据";
  if (r.evidence && (r.evidence.repo.toLowerCase() !== e.ref.repo.toLowerCase() || r.evidence.sha !== e.ref.sha)) return "依据须与来源同仓库同提交";
}
function lineSymbols(root, children) {
  const lines = /* @__PURE__ */ new Map();
  for (const entry of [root, ...children]) {
    if (entry.unsafeMetadata || !contains(root.ref, entry.ref)) continue;
    for (const record of relations(entry.detail)) {
      if (!symbolTarget(record.kind) && record.kind !== "宏定义") continue;
      if (record.origin !== encode2(entry.ref) || record.line < entry.ref.start || record.line > entry.ref.end) continue;
      const list = lines.get(record.line) ?? [];
      const title = /\[\[[^|\]]+\|([^\]]+)\]\]/.exec(record.raw)?.[1] || record.link;
      list.push({ entry, record, title });
      lines.set(record.line, list);
    }
  }
  return lines;
}
function hasDispatch(detail) {
  return relations(detail).some((r) => r.kind === "条件实现" || r.kind === "待确认");
}
function relationIndex(nodes, catalog) {
  return nodes.filter((n) => !n.shared).flatMap((source) => relations(source.entry.detail).map((record) => {
    const target = catalog.lookup(record.link, source.path);
    return { source, record, target, error: problem(source, record, target, catalog) };
  }));
}
function editRelation(source, prior, next) {
  const e = source.entry, lines = e.detail ? e.detail.split("\n") : [];
  if (prior && lines[prior.row] !== prior.raw) throw Error("关系已变化。");
  if (!next) {
    if (!prior) throw Error("请选择一条关系。");
    lines.splice(prior.row, 1);
    return lines.join("\n");
  }
  const { target, link, input } = next, { kind, line, evidence } = input, condition = input.condition.trim();
  if (!condition || /[\r\n]|<!--|\[\[/.test(condition) || targetParts(link)?.id !== target.entry.id) throw Error("请填写单行条件或说明并选择有效目标。");
  const title = target.entry.title.replace(/[[\]|\r\n]/g, " ");
  const row = prior?.row ?? lines.length;
  const raw = "<!-- co-relation " + encode2(e.ref) + " " + encode2(target.entry.ref) + " --> L" + line + " " + kind + " [[" + link + "|" + title + "]]" + (evidence ? " [依据](" + evidence.url + ")" : "") + " · " + condition;
  lines[row] = raw;
  const result = lines.join("\n"), records = relations(result), r = records.find((x) => x.row === row);
  if (!r || r.raw !== raw || r.link !== link) throw Error("关系格式或详情中的 Markdown 未闭合。");
  const error = problem(source, r, target);
  if (error) throw Error(error);
  if (symbolTarget(kind) && records.some((x) => x.row !== row && x.kind === kind && x.line === line && x.link === link))
    throw Error("此行已记录该符号的相同操作，请编辑已有关系。");
  if (records.some((x) => x.row !== row && x.raw === raw)) throw Error("已有相同关系。");
  return result;
}

// src/call-tree.ts
function caller(c, site) {
  const owner = c.owner(site);
  return owner && contains(owner.entry.ref, site.entry.ref) ? owner : site;
}
function callEdges(catalog, snapshot, issue) {
  const problems = /* @__PURE__ */ new Set();
  const incoming = /* @__PURE__ */ new Map(), outgoing = /* @__PURE__ */ new Map();
  const add2 = (map, node, edge) => {
    const list = map.get(node) ?? [];
    list.push(edge);
    map.set(node, list);
  };
  const invalid = (site, from, to) => {
    const reason = from.duplicateId ? "块 ID 重复" : "元数据损坏";
    problems.add(nodeKey(from) + " " + reason);
    issue?.(site, reason, to);
  };
  for (const site of snapshot.nodes) {
    if (site.shared || site.entry.kind !== "call") continue;
    if (site.duplicateId || site.entry.unsafeMetadata) {
      invalid(site, site, catalog.definition(site));
      continue;
    }
    const to = catalog.definition(site);
    if (site.linkError || !to || to.entry.unsafeMetadata) {
      const link = site.entry.target;
      if (link) {
        const reason = "目标 · " + (!catalog.lookup(link, site.path) ? catalog.missing(link, site.path) : site.linkError || (to ? "元数据损坏" : "不是函数定义"));
        problems.add(nodeKey(site) + " 的" + reason);
        issue?.(site, reason, to);
      }
      continue;
    }
    const from = caller(catalog, site);
    if (from.duplicateId || from.entry.unsafeMetadata) {
      invalid(site, from, to);
      continue;
    }
    const edge = { from, site, to };
    add2(incoming, to, edge);
    add2(outgoing, from, edge);
  }
  const candidates = [];
  for (const { source: site, target: to, record, error } of relationIndex(snapshot.nodes, catalog)) {
    if (site.entry.kind !== "call" || !["待确认", "条件实现"].includes(record.kind)) continue;
    if (error || !to) {
      issue?.(site, error ?? "目标缺失", to);
      problems.add(nodeKey(site) + " · " + (error ?? "目标缺失"));
      continue;
    }
    const from = caller(catalog, site);
    if (from.duplicateId || from.entry.unsafeMetadata) {
      invalid(site, from, to);
      continue;
    }
    const edge = { from, site, to, record };
    if (record.kind === "待确认") {
      candidates.push(edge);
      continue;
    }
    add2(incoming, to, edge);
    add2(outgoing, from, edge);
  }
  return { incoming, outgoing, candidates, problems };
}
var identity = (n) => [nodeKey(n), n.entry.ref.url];
var CallTree = class {
  constructor(catalog, snap, edges = callEdges(catalog, snap)) {
    this.pending = { in: /* @__PURE__ */ new Map(), out: /* @__PURE__ */ new Map() };
    this.edges = edges;
    for (const e of this.edges.candidates) {
      for (const dir of ["in", "out"]) {
        const map = this.pending[dir], key3 = dir === "in" ? e.to : e.from;
        if (!map.has(key3)) map.set(key3, []);
        map.get(key3).push(e);
      }
    }
  }
  get problems() {
    return [...this.edges.problems].join(" · ");
  }
  root(node, dir) {
    return { node, dir, key: JSON.stringify([dir, ...identity(node)]) };
  }
  group({ node, dir }) {
    const confirmed = (dir === "in" ? this.edges.incoming : this.edges.outgoing).get(node) ?? [];
    const pending2 = this.pending[dir].get(node) ?? [];
    return { confirmed, pending: pending2, total: confirmed.length + pending2.length };
  }
  children(parent, limit = Infinity) {
    const { confirmed, pending: pending2 } = this.group(parent), dir = parent.dir;
    return confirmed.slice(0, limit).concat(pending2.slice(0, Math.max(0, limit - confirmed.length))).map((edge) => {
      const node = dir === "in" ? edge.from : edge.to;
      let back;
      for (let p = parent; p; p = p.parent) if (p.node === node) {
        back = p.key;
        break;
      }
      const key3 = parent.key + JSON.stringify([identity(edge.site), identity(node), edge.record?.raw ?? edge.site.entry.target]);
      return { parent, dir, node, key: key3, edge, back, pending: edge.record?.kind === "待确认" };
    });
  }
};
function verifyBranch(c, branch2) {
  for (let p = branch2; p; p = p.parent) {
    const fresh = c.current(p.node);
    if (fresh.entry.kind !== p.node.entry.kind || fresh.entry.unsafeMetadata) throw Error("节点角色或元数据已变化，请重新选择。");
    if (!p.parent) continue;
    verifyEdge(c, p.edge);
  }
}
function verifyEdge(c, { site, from, to, record }) {
  const current = c.current(site), target = c.current(to), owner = c.current(from);
  if (current.entry.kind !== "call" || current.entry.unsafeMetadata || target.entry.unsafeMetadata || target.entry.kind !== to.entry.kind || owner.entry.unsafeMetadata || caller(c, current) !== owner) throw Error("调用角色或归属已变化，请刷新并重选。");
  if (record) {
    const matches = relations(current.entry.detail).filter((r) => r.raw === record.raw);
    if (matches.length > 1) throw Error("关系记录重复，证据不唯一。");
    if (!matches.length || c.lookup(record.link, current.path) !== target) throw Error("调用关系或证据已变化，请刷新并重选。");
  } else if (current.linkError || current.entry.target !== site.entry.target || c.definition(current) !== target)
    throw Error("调用关系已变化，请刷新并重选。");
}
var TreeState = class {
  constructor() {
    this.dir = "both";
    this.open = /* @__PURE__ */ new Set();
    this.limits = /* @__PURE__ */ new Map();
    this.focus = "";
    this.scroll = 0;
  }
};
function drawTree(box, status, state, catalog, snap, refresh, visit) {
  const model = new CallTree(catalog, snap), page = 40;
  const dispose = () => {
    box.onkeydown = null;
  };
  let error = "";
  try {
    if (state.center) state.center = catalog.current(state.center);
  } catch (e) {
    error = String(e);
    state.center = void 0;
  }
  const options = snap.nodes.filter((n) => !n.duplicateId && !n.shared && !n.entry.unsafeMetadata && (n.entry.kind === "function" || n.entry.kind === "call" && caller(catalog, n) === n));
  const title = (n) => n.entry.title + " · " + n.entry.ref.path + " · " + n.entry.ref.sha.slice(0, 8) + " · " + nodeKey(n);
  const draw = () => {
    dispose();
    box.empty();
    const focus = /* @__PURE__ */ new Map();
    const center = state.center;
    status.textContent = [catalog.warning, error, model.problems, "方向键浏览 · Enter 展开或打开"].filter(Boolean).join(" · ");
    const bar = box.createDiv("co-flex");
    const select = bar.createEl("select", { attr: { "aria-label": "重新选根" } });
    select.createEl("option", { text: "重新选根" }).value = "";
    const populate = () => {
      if (select.options.length > 1) return;
      options.forEach((n, i) => select.createEl("option", { text: title(n) }).value = String(i));
    };
    select.onfocus = select.onpointerdown = populate;
    select.onchange = () => {
      if (select.value) {
        state.center = options[+select.value];
        error = "";
        state.open.clear();
        draw();
      }
    };
    const dir = bar.createEl("select", { attr: { "aria-label": "展开方向" } });
    for (const [value, text] of [["both", "两侧"], ["in", "调用者"], ["out", "调用目标"]]) dir.createEl("option", { text }).value = value;
    dir.value = state.dir;
    dir.onchange = () => {
      state.dir = dir.value;
      draw();
    };
    bar.createEl("button", { text: "收起全部" }).onclick = () => {
      state.open.clear();
      state.limits.clear();
      draw();
    };
    bar.createEl("button", { text: "刷新" }).onclick = () => {
      state.scroll = box.scrollTop;
      refresh();
    };
    if (!center) return;
    const save = (key3) => {
      state.focus = key3;
      state.scroll = box.scrollTop;
    };
    const head = box.createEl("button", { cls: "co-map-node", text: title(center) });
    head.onclick = () => {
      save("root");
      void visit(model.root(center, "out"), center);
    };
    focus.set("root", head);
    const branch2 = (p, depth) => {
      const group = model.group(p), limit = state.limits.get(p.key) ?? page;
      if (!depth) {
        focus.set(p.key, head);
        box.createEl("h3", { text: (p.dir === "in" ? "调用者" : "调用目标") + " · " + group.confirmed.length + " 已确认" });
      }
      let pending2 = false;
      for (const r of model.children(p, limit)) {
        const { key: key3, edge: { site, to, record }, node } = r;
        const line = record?.line ?? site.entry.ref.start;
        if (r.pending && !pending2) {
          box.createDiv({ text: "待确认 · " + group.pending.length, cls: "co-parent-help" });
          pending2 = true;
        }
        const row = box.createDiv("co-call-row");
        row.style.marginLeft = Math.min(depth, 8) * 0.85 + "em";
        const top = row.createDiv("co-flex"), expanded2 = state.open.has(key3), children = model.group(r);
        const can = !r.pending && !r.back && children.total;
        const toggle2 = top.createEl("button", { text: can ? expanded2 ? "▾" : "▸" : "·" });
        toggle2.disabled = !can;
        if (can) {
          toggle2.setAttribute("aria-expanded", String(expanded2));
          toggle2.setAttribute("aria-label", (expanded2 ? "收起" : "展开") + node.entry.title + " L" + line);
          toggle2.onclick = () => {
            save(key3);
            if (expanded2) state.open.delete(key3);
            else state.open.add(key3);
            draw();
          };
        }
        const name2 = top.createEl("button", { text: node.entry.title, cls: "co-tree-name" });
        name2.title = title(node);
        name2.onclick = () => {
          save(key3 + "n");
          void visit(r, node);
        };
        focus.set(key3, can ? toggle2 : name2);
        focus.set(key3 + "n", name2);
        const call = top.createEl("button", { text: "L" + line });
        call.onclick = () => {
          save(key3 + "l");
          void visit(r, site, line);
        };
        focus.set(key3 + "l", call);
        const version = sameRevision(site.entry.ref, to.entry.ref) ? "" : " · 跨版本 " + site.entry.ref.sha.slice(0, 8) + " / " + to.entry.ref.sha.slice(0, 8);
        row.createDiv({ cls: "co-parent-help", text: (record?.kind ?? "直接调用") + " · " + site.entry.ref.path + (site.entry.ref.path === node.entry.ref.path ? "" : " · " + node.entry.ref.path) + version + (can ? " · 下层 " + children.confirmed.length : "") });
        if (r.back && !r.pending) top.createEl("button", { text: "回到祖先" }).onclick = () => focus.get(r.back)?.focus();
        if (record) {
          const info = row.createEl("details");
          info.createEl("summary", { text: "条件与依据" });
          info.createDiv({ text: record.condition });
          const proof = record.evidence;
          if (proof) info.createEl("button", { text: proof.path + " " + label(proof) }).onclick = () => void visit(r, site, line, proof);
        }
        if (can && expanded2) branch2(r, depth + 1);
      }
      if (group.total > limit) box.createEl("button", { text: "继续加载 · 剩余 " + (group.total - limit) }).onclick = () => {
        state.limits.set(p.key, limit + page);
        save(p.key);
        draw();
      };
    };
    for (const dir2 of ["in", "out"]) if (state.dir === "both" || state.dir === dir2) branch2(model.root(center, dir2), 0);
    box.onkeydown = (e) => {
      if (!(e.target instanceof box.ownerDocument.defaultView.HTMLElement) || !e.target.closest(".co-call-row")) return;
      const b = e.target, buttons = [...box.querySelectorAll(".co-call-row > .co-flex button:enabled")];
      const i = buttons.findIndex((x) => x === b);
      if (i < 0 || !e.key.startsWith("Arrow")) return;
      e.preventDefault();
      if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && b.getAttribute("aria-expanded") === String(e.key === "ArrowLeft")) b.click();
      else buttons[i + (["ArrowLeft", "ArrowUp"].includes(e.key) ? -1 : 1)]?.focus();
    };
    box.scrollTop = state.scroll;
    focus.get(state.focus)?.focus({ preventScroll: true });
  };
  draw();
  return dispose;
}

// src/editor-window.ts
var import_obsidian15 = require("obsidian");
var EDITOR_VIEW = "code-outline-editor";
function editorView(leaf) {
  return new class extends import_obsidian15.ItemView {
    constructor() {
      super(...arguments);
      this.closed = false;
      this.caption = "编辑源码注释";
      this.navigation = false;
    }
    getViewType() {
      return EDITOR_VIEW;
    }
    getDisplayText() {
      return this.caption;
    }
    getIcon() {
      return "square-pen";
    }
    getState() {
      return {};
    }
    async setState() {
      if (!this.release) {
        this.contentEl.empty();
        this.contentEl.createDiv({ text: "此窗口没有可恢复的草稿，请从原笔记重新打开编辑器。" });
      }
    }
    mountEditor(root, caption, release) {
      if (this.closed) throw Error("窗口已关闭");
      this.contentEl.addClass("co-editor-window");
      this.contentEl.replaceChildren(root);
      this.caption = caption;
      this.release = release;
    }
    async onClose() {
      this.closed = true;
      this.release?.();
      this.release = void 0;
      this.contentEl.empty();
    }
  }(leaf);
}
async function openEditorWindow(app, root, caption, release) {
  let leaf;
  try {
    leaf = app.workspace.openPopoutLeaf({ size: { width: 1160, height: 810 } });
    await leaf.setViewState({ type: EDITOR_VIEW, active: true, state: {} });
    if (!root.isConnected) {
      leaf.detach();
      return;
    }
    const view = leaf.view;
    view.mountEditor(root, caption, release);
    return leaf;
  } catch (error) {
    leaf?.detach();
    new import_obsidian15.Notice("无法打开独立编辑窗口：" + String(error));
  }
}

// src/candidate-review.ts
var import_obsidian19 = require("obsidian");

// src/editor-candidates.ts
function decodeCandidates(file, raw) {
  if (new TextEncoder().encode(raw).length > 65536) throw Error("候选超过 64 KiB，请拆批。");
  const data = JSON.parse(raw);
  if (!data || data.version !== 1 || typeof data.id !== "string" || !/^[a-zA-Z0-9-]{1,96}$/.test(data.id) || file !== "relation-" + data.id + ".json" || Object.keys(data).length !== 4 || !Array.isArray(data.items) || !data.items.length)
    throw Error("候选版本、文件名或投递 ID 无效。");
  if (data.items.length > 64) throw Error("候选超过 64 项，请拆批。");
  const location3 = (url) => {
    const ref = typeof url === "string" && parseRef(url);
    if (!ref || ref.url !== url) throw Error("需要规范的固定源码范围。");
    return ref;
  };
  const source = location3(data.source), seen = /* @__PURE__ */ new Set();
  const items = data.items.map((item) => {
    if (!item || typeof item !== "object" || !("role" in item) || !("url" in item) || item.role !== "definition" && item.role !== "evidence" || Object.keys(item).length !== 2) throw Error("候选角色或字段无效。");
    const ref = location3(item.url), key3 = item.role + ref.url;
    if (!sameRevision(source, ref)) throw Error("仓库或提交与起点不同，请重新投递。");
    if (seen.has(key3)) throw Error("批内候选重复。");
    seen.add(key3);
    return { role: item.role, ref };
  });
  if (!items.some((i) => i.role === "definition")) throw Error("批次缺少目标定义，请先暂存依据再合并送审。");
  return { id: data.id, source, items };
}
function candidateNodes(nodes, ref, kind) {
  return nodes.filter((n) => n.entry.kind === kind && !n.shared && !n.duplicateId && !n.entry.unsafeMetadata && contains(n.entry.ref, ref));
}
function reviewedNode(catalog, old) {
  const fresh = catalog.current(old);
  const fingerprint2 = ({ entry: e }) => JSON.stringify({ ...e, implementations: void 0, lineNotes: [...e.lineNotes] });
  if (fingerprint2(old) !== fingerprint2(fresh)) throw Error("审阅后节点已变化，请重新核对 " + nodeKey(old));
  return fresh;
}
function reviewRelations(source, choices, catalog) {
  if (choices.length && source.entry.target) throw Error("已有直接调用定义，请先核对冲突。");
  let detail = source.entry.detail;
  const diff = [], records = [];
  for (const choice2 of choices) {
    const { target, input, link } = choice2;
    if (source.entry.kind !== "call" || target.entry.kind !== "function" || !sameRevision(source.entry.ref, target.entry.ref) || !["条件实现", "待确认"].includes(input.kind) || catalog && catalog.lookup(link, source.path) !== target) throw Error("请重新核对来源与函数定义。");
    const prior = relations(detail).filter((r) => r.line === input.line && (r.link === link || catalog?.lookup(r.link, source.path) === target));
    const matches = prior.filter((r) => r.destination === encodeURIComponent(target.entry.ref.url).replaceAll("-", "%2D") && r.origin === encodeURIComponent(source.entry.ref.url).replaceAll("-", "%2D"));
    const exact = matches.find((r) => r.kind === input.kind && r.condition === input.condition.trim() && r.evidence?.url === input.evidence?.url);
    if (exact && matches.filter((r) => r.raw === exact.raw).length > 1) throw Error("关系记录重复，请先人工核对。");
    if (exact) {
      records.push(exact.raw);
      diff.push("已存在 · " + target.entry.title + " · " + exact.condition);
      continue;
    }
    const promote = matches.length === 1 && matches[0].kind === "待确认" && input.kind === "条件实现" ? matches[0] : void 0;
    if (prior.length && (!promote || prior.length !== 1)) throw Error("与已有关系冲突，请在源码关系中核对 " + target.entry.title);
    detail = editRelation({ ...source, entry: { ...source.entry, detail } }, promote, choice2);
    const record = relations(detail).find((r) => r.link === link && r.line === input.line);
    records.push(record.raw);
    diff.push((promote ? "待确认 → " : "＋ ") + record.raw.slice(record.raw.indexOf("--> ") + 4));
  }
  return { detail, diff, records };
}
function deliveryState(results) {
  if (results.includes("冲突")) return "冲突";
  return results.every(Boolean) ? "已处理" : results.some(Boolean) ? "部分完成" : "待审核";
}
async function fingerprint(text) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), (v) => v.toString(16).padStart(2, "0")).join("");
}
var pin2 = (n) => ({ path: n.path, id: n.entry.id, url: n.entry.ref.url });
async function reviewProof(store, batch, choices) {
  const seen = /* @__PURE__ */ new Map();
  for (const { target, index, proof, input } of choices) {
    for (const ref of [batch.source, batch.items[index].ref, target.entry.ref, input.evidence]) {
      if (!ref || seen.has(ref.url)) continue;
      const selected = snippet(await store.get(ref), ref);
      if (!selected.length) throw Error("范围超界 · " + ref.url);
      seen.set(ref.url, selected.join("\n"));
    }
    if (input.kind === "条件实现" && (proof === void 0 || !input.evidence || !/(?:^|[^=!<>])=(?!=)/m.test(seen.get(input.evidence.url)))) throw Error("所选依据未包含赋值，请重新核对。");
  }
  return fingerprint(JSON.stringify([...seen]));
}
async function writingIntent(batch, source, choices, catalog, results, proofHash) {
  const plan = reviewRelations(source, choices, catalog);
  const snapshot = (node, detail = node.entry.detail) => {
    const { from, to, implementations, lineNotes, ...fields } = node.entry;
    return [pin2(node), catalog.ancestors(node).map(pin2), { ...fields, detail }, [...lineNotes]];
  };
  const items = await Promise.all(choices.map(async ({ target, index, proof }, i) => ({
    index,
    proof,
    target: pin2(target),
    record: await fingerprint(plan.records[i])
  })));
  const origin2 = pin2(source);
  const digest = await fingerprint(JSON.stringify([
    batch,
    items,
    results,
    proofHash,
    snapshot(source, plan.detail),
    choices.map((c) => snapshot(c.target))
  ]));
  return { source: origin2, items, results, digest };
}
async function verifyWriting(batch, w2, c, store) {
  if (!w2.source || !w2.items?.length || !w2.digest) throw Error("旧回执缺少节点和依据快照。");
  const resolve2 = (p, ref, kind) => {
    const n = c.locate(p.path, p.id);
    if (n.entry.ref.url !== p.url) throw Error((kind === "call" ? "来源" : "目标") + "已改绑或提交已变化，请重新选择。");
    if (!candidateNodes([n], ref, kind).length) throw Error("节点角色或范围已变化。");
    return n;
  };
  const source = resolve2(w2.source, batch.source, "call"), choices = [];
  const rows = relations(source.entry.detail);
  const hashed = await Promise.all(rows.map((r) => fingerprint(r.raw)));
  for (const { target, index, proof, record } of w2.items) {
    const item = batch.items[index], evidence = proof === void 0 ? void 0 : batch.items[proof];
    if (item?.role !== "definition" || proof !== void 0 && evidence?.role !== "evidence") throw Error("候选角色不匹配。");
    const node = resolve2(target, item.ref, "function");
    const matching = rows.filter((r2, i) => hashed[i] === record && c.lookup(r2.link, source.path) === node);
    if (matching.length !== 1) throw Error(matching.length ? "关系记录不唯一。" : "关系或赋值依据已变化，可能已撤销。");
    const r = matching[0];
    if (r.line < batch.source.start || r.line > batch.source.end || w2.results[index] !== r.kind || r.evidence?.url !== evidence?.ref.url || proof !== void 0 && w2.results[proof] !== "已配对")
      throw Error("行号、角色或依据与投递不一致。");
    choices.push({ index, proof, target: node, input: r, link: r.link });
  }
  const checksum = await reviewProof(store, batch, choices);
  if ((await writingIntent(batch, source, choices, c, w2.results, checksum)).digest !== w2.digest)
    throw Error("节点、条件或源码证据已变化。");
  return [source, ...choices.map((x) => x.target)];
}
function candidateProblem(nodes, ref, kind) {
  const samePath = nodes.filter((n) => !n.shared && n.entry.ref.repo.toLowerCase() === ref.repo.toLowerCase() && n.entry.ref.path === ref.path);
  const revision2 = samePath.filter((n) => sameRevision(n.entry.ref, ref));
  const range = revision2.filter((n) => contains(n.entry.ref, ref));
  const roles = range.filter((n) => n.entry.kind === kind);
  if (roles.some((n) => n.duplicateId)) return "块 ID 重复，请先消除重号";
  if (roles.some((n) => n.entry.unsafeMetadata)) return "元数据损坏，请核对原文";
  if (range.length && !roles.length) return "节点角色不符，需要" + (kind === "call" ? "调用点" : "函数定义");
  if (revision2.length) return "未找到覆盖所选行的节点";
  if (samePath.length) return "仅找到其他提交，请核对版本";
  return "索引中不存在匹配节点";
}

// src/definitions.ts
var import_obsidian17 = require("obsidian");

// src/index-modal.ts
var import_obsidian16 = require("obsidian");
var IndexModal = class extends CodeOutlineModal {
  constructor(app, title, load, pick, query = "", definitions3 = false, workFilter, markStatus, context, extras) {
    super(app);
    this.title = title;
    this.load = load;
    this.pick = pick;
    this.query = query;
    this.definitions = definitions3;
    this.workFilter = workFilter;
    this.markStatus = markStatus;
    this.context = context;
    this.extras = extras;
    this.live = false;
    this.busy = false;
  }
  onOpen() {
    this.live = true;
    const root = this.contentEl;
    root.addClass("co-modal", "co-index-modal");
    root.createEl("h2", { text: this.title });
    this.extras?.header?.(root, () => reload());
    const input = root.createEl("input", { type: "search", cls: "co-index-search", attr: { placeholder: "搜索标题、源码路径、笔记或注释", "aria-label": "搜索源码节点" } });
    input.value = this.query;
    const filter = this.definitions ? void 0 : root.createEl("select", { cls: "co-index-filter", attr: { "aria-label": "筛选节点类型" } });
    if (filter) {
      filter.createEl("option", { text: "全部节点类型" }).value = "";
      filter.createEl("option", { text: "普通节点" }).value = "plain";
      filter.createEl("option", { text: "字段" }).value = "field";
      for (const [kind, item] of Object.entries(kinds)) filter.createEl("option", { text: item.label }).value = kind;
    }
    const work = this.workFilter === void 0 ? void 0 : root.createEl("select", { cls: "co-index-work-filter", attr: { "aria-label": "筛选分析状态" } });
    if (work) {
      for (const [value, text] of [["all", "全部状态"], ["pending", "待处理（含未关联调用点）"], ["unset", "未标记"], ["unlinked", "未关联调用点"], ["broken", "失效调用"], ...Object.entries(analysisStatuses).map(([id, item]) => [id, item.label])]) work.createEl("option", { text }).value = value;
      work.value = this.workFilter;
    }
    const status = root.createDiv({ cls: "co-parent-help", text: "正在读取笔记索引…" });
    const results = root.createDiv({ cls: "co-index-results" });
    let snapshot;
    let loadGeneration = 0;
    let rows = [];
    const choose = async (node) => {
      if (!this.live || this.busy) return;
      this.busy = true;
      try {
        await this.pick(node);
        if (this.live) this.close();
      } catch (e) {
        if (this.live) new import_obsidian16.Notice(e instanceof Error ? e.message : "无法打开节点");
      } finally {
        this.busy = false;
      }
    };
    const render = () => {
      if (!snapshot || !this.live) return;
      const base = searchNodes(snapshot.nodes, input.value, this.definitions).filter((n) => {
        if (!filter?.value) return true;
        const decl = declaration(n.entry);
        return filter.value === (decl ? decl.field ? "field" : "struct" : n.entry.kind || "plain");
      });
      const matches = work ? base.filter((n) => matchesWork(n.entry, work.value, n.linkError)) : base;
      if (work) for (const option2 of Array.from(work.options)) {
        const key3 = option2.value;
        const labels = { all: "全部状态", pending: "待处理（含未关联调用点）", unset: "未标记", unlinked: "未关联调用点", broken: "失效调用" };
        const label2 = key3 in labels ? labels[key3] : analysisStatuses[key3].label;
        option2.textContent = label2 + " · " + base.filter((n) => matchesWork(n.entry, key3, n.linkError)).length;
      }
      results.empty();
      rows = [];
      status.textContent = `${matches.length} 个节点${matches.length > 100 ? "（显示前 100 个，请缩小搜索范围）" : ""}${snapshot.failed.length ? ` · ${snapshot.failed.length} 篇笔记读取失败，结果可能不完整` : ""}`;
      for (const node of matches.slice(0, 100)) {
        const { entry, path } = node;
        const row = this.markStatus ? results.createDiv({ cls: "co-index-result-row" }) : results;
        const item = row.createEl("button", { type: "button", cls: "co-index-result" });
        const heading3 = item.createDiv({ cls: "co-index-heading" });
        heading3.createSpan({ cls: "co-index-title", text: entry.title });
        if (node.shared) heading3.createSpan({ cls: "co-index-meta", text: "共享分析" });
        if (entry.status) styleStatus(heading3.createSpan(), entry.status);
        if (node.linkError) heading3.createSpan({ cls: "co-index-unlinked", text: node.linkError });
        if (entry.implementations) heading3.createSpan({ cls: "co-index-meta", text: "条件实现 · " + entry.implementations });
        else if (entry.kind === "call" && !entry.target) heading3.createSpan({ cls: "co-index-unlinked", text: "未关联" });
        const decl = declaration(entry);
        const type = decl ? "struct " + decl.qualified : entry.kind ? kinds[entry.kind].label : "普通节点";
        item.createSpan({ cls: "co-index-meta", text: [type, this.context?.(node), path].filter(Boolean).join(" · ") });
        item.createSpan({ cls: "co-index-meta", text: `${entry.ref.repo} · ${entry.ref.path} ${label(entry.ref)} · ${entry.ref.sha.slice(0, 8)}` });
        if (entry.note) item.createSpan({ cls: "co-index-note", text: entry.note });
        item.onclick = () => void choose(node);
        rows.push(item);
        if (this.markStatus && !node.shared) {
          if (node.linkError && node.linkError !== "读取失败" && this.extras?.repair) {
            const fix = row.createEl("button", { type: "button", cls: "co-index-mark", text: "修复" });
            fix.onclick = async () => {
              if (this.busy || !this.live) return;
              this.busy = true;
              try {
                await this.extras?.repair?.(node, reload);
              } catch (e) {
                if (this.live) new import_obsidian16.Notice(String(e));
              } finally {
                this.busy = false;
              }
            };
          }
          const mark = row.createEl("button", { type: "button", cls: "co-index-mark", text: "状态", attr: { title: "修改分析状态 · " + entry.title } });
          mark.onclick = async () => {
            if (!this.live || this.busy) return;
            this.busy = true;
            try {
              await this.markStatus?.(node, reload);
            } catch (e) {
              if (this.live) new import_obsidian16.Notice(e instanceof Error ? e.message : String(e));
            } finally {
              this.busy = false;
            }
          };
        }
      }
    };
    input.oninput = render;
    if (filter) filter.onchange = render;
    if (work) work.onchange = render;
    input.onkeydown = (e) => {
      if (e.isComposing) return;
      if (e.key === "Enter" && rows.length) {
        e.preventDefault();
        rows[0].click();
      }
      if (e.key === "ArrowDown" && rows.length) {
        e.preventDefault();
        rows[0].focus();
      }
    };
    results.onkeydown = (e) => {
      const i = rows.indexOf(e.target);
      if (i < 0) return;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const next = i + (e.key === "ArrowDown" ? 1 : -1);
        if (next < 0) input.focus();
        else rows[Math.min(rows.length - 1, next)]?.focus();
      }
    };
    const reload = () => {
      if (!this.live) return;
      const generation = ++loadGeneration;
      status.textContent = "正在读取笔记索引…";
      void this.load().then((value) => {
        if (this.live && generation === loadGeneration) {
          snapshot = value;
          render();
        }
      }, (err) => {
        if (this.live && generation === loadGeneration) status.textContent = err instanceof Error ? err.message : "索引读取失败";
      });
    };
    reload();
    input.focus();
  }
  onClose() {
    this.live = false;
    this.contentEl.empty();
  }
};

// src/definitions.ts
function filePath(view) {
  return view.state.field(import_obsidian17.editorInfoField, false)?.file?.path || "";
}
var canDefine = definitionNode;
async function editorForFile(app, file, source) {
  const find = (editor) => editor?.cm;
  const existing = app.workspace.getLeavesOfType("markdown").map((l) => l.view).filter((v) => v.file?.path === file.path && v.getMode() === "source" && find(v.editor)?.dom.isConnected).map((v) => find(v.editor));
  let cm = source?.dom.isConnected && filePath(source) === file.path ? source : existing[0];
  if (existing.some((v) => filePath(v) !== file.path || !v.state.doc.eq(cm.state.doc)))
    throw Error("多个编辑窗口内容不一致，请先核对：" + file.path);
  if (!cm) {
    const leaf = app.workspace.getLeaf("tab");
    await leaf.openFile(file, { active: false, state: { mode: "source" } });
    cm = find(leaf.view.editor);
  }
  if (!cm || !cm.dom.isConnected || filePath(cm) !== file.path)
    throw Error("请在编辑视图打开关联笔记后重试。");
  return cm;
}
async function resolveIndexedNode(app, path, id, source) {
  let view = source;
  if (!view || filePath(view) !== path || !view.dom.isConnected) {
    const file = app.vault.getFileByPath(path);
    if (!file || file.extension !== "md") throw Error("笔记已移动或删除，请重新搜索。");
    view = await editorForFile(app, file, source);
  }
  checkBlockId(view.state.doc.toString(), path, id);
  const entry = parseEntries(view.state.doc.toString()).find((e) => e.id === id);
  if (!entry) throw Error("节点已删除或块 ID 已改变，请重新搜索。");
  return { view, entry };
}
async function resolveTarget(app, source, target) {
  const link = targetParts(target);
  if (!link) throw Error("函数定义引用无效，请重新关联。");
  const path = filePath(source);
  let view = source;
  if (link.file) {
    const file = app.metadataCache.getFirstLinkpathDest(link.file, path);
    if (!file || file.extension !== "md") throw Error("没有找到关联笔记，请重新关联。");
    view = await editorForFile(app, file, source);
  }
  checkBlockId(view.state.doc.toString(), filePath(view), link.id);
  const entry = parseEntries(view.state.doc.toString()).find((e) => e.id === link.id);
  if (!entry) throw Error("定义节点已删除或块 ID 已改变，请重新关联。");
  if (!canDefine(entry)) throw Error("请选择函数定义或未标注类型的旧版节点。");
  return { view, entry };
}
var DefinitionModal = class extends CodeOutlineModal {
  constructor(host, store, call, entries, apply, index, view, navigate) {
    super(host);
    this.host = host;
    this.store = store;
    this.call = call;
    this.entries = entries;
    this.apply = apply;
    this.index = index;
    this.view = view;
    this.navigate = navigate;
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
    const input = root.createEl("label", { text: "源码永久链接或 Obsidian 块引用" }).createEl("input", { type: "text", cls: "co-definition-input" });
    input.placeholder = "https://github.com/…#L123 或 [[VFS#^co-001]]";
    const info = root.createDiv({ cls: "co-parent-help" });
    const suggestions = root.createDiv("co-ref-actions");
    let candidates = [];
    let picked;
    const update = () => {
      const ref = parseRef(input.value.trim());
      suggestions.empty();
      const same = candidates.filter((n) => ref ? identicalRange(n.entry.ref, ref) : n.entry.title === call.title && n.entry.ref.repo.toLowerCase() === call.ref.repo.toLowerCase() && n.entry.ref.sha === call.ref.sha);
      if (same.length && (!input.value || ref) && this.index && this.view) {
        suggestions.createSpan({ text: ref ? "相同源码范围" : "同版本同名候选" });
        for (const n of same.slice(0, 6)) {
          const target = this.index.target(n, filePath(this.view));
          if (!target) continue;
          const b = suggestions.createEl("button", { type: "button", text: n.path + " · " + label(n.entry.ref), cls: "co-definition-match" });
          b.title = n.entry.title + " · " + n.entry.ref.path + " · " + n.entry.id;
          b.onclick = () => {
            picked = n;
            select.value = "";
            input.value = "[[" + target + "]]";
            update();
          };
        }
      }
      info.textContent = ref ? "将预览 " + ref.path + " " + label(ref) + "，确认后新增函数定义节点。" : "复用已有节点时，所有调用点共用同一份分析。";
    };
    input.oninput = () => {
      picked = void 0;
      select.value = "";
      update();
    };
    select.onchange = () => {
      picked = void 0;
      input.value = select.value ? "[[#^" + select.value + "]]" : "";
      update();
    };
    update();
    if (this.index && this.view) {
      const index = this.index, view = this.view;
      void index.refresh(view).then((snapshot) => {
        if (!this.live) return;
        candidates = snapshot.nodes.filter((n) => !n.duplicateId && canDefine(n.entry) && !(n.path === filePath(view) && n.entry.id === call.id));
        update();
      }).catch(() => {
        if (this.live) info.textContent = "无法读取已有定义，请重试。";
      });
      const browse = root.createEl("button", { type: "button", cls: "co-global-definition", text: "在所有笔记中查找已有定义" });
      browse.onclick = () => {
        const draft = parseRef(input.value.trim());
        new IndexModal(this.host, "查找已有函数定义", async () => {
          const snapshot = await index.refresh(view);
          return { ...snapshot, nodes: snapshot.nodes.filter((n) => !(n.path === filePath(view) && n.entry.id === call.id)) };
        }, async (node) => {
          if (!this.live) throw Error("关联窗口已关闭");
          const latest = await index.refresh(view);
          if (!this.live) throw Error("关联窗口已关闭");
          const current = latest.nodes.find((n) => n.path === node.path && n.entry.id === node.entry.id && n.entry.ref.url === node.entry.ref.url && canDefine(n.entry));
          if (!current) throw Error("定义已变化，请重新搜索");
          const target = index.target(current, filePath(view));
          if (!target) throw Error("无法建立可靠的笔记块引用，请检查笔记路径");
          picked = current;
          select.value = "";
          input.value = "[[" + target + "]]";
          update();
          info.textContent = "已选择 " + node.path + " · " + node.entry.title + "，点击继续保存关联。";
        }, draft?.url || call.title, true).open();
      };
    }
    if (this.navigate) {
      const separate = root.createEl("button", { text: call.target ? "进入当前定义" : "查找匹配定义或独立归档", cls: "co-deep-definition" });
      separate.onclick = () => {
        this.close();
        this.navigate?.();
      };
      if (!call.target) root.createDiv({ cls: "co-parent-help", text: "独立归档优先查找同版本已有分析。粘贴永久链接后点「继续」可在当前调用点下新建定义。" });
    }
    const actions = root.createDiv({ cls: "co-form-actions" });
    const button5 = (text, cls, run) => {
      const b = actions.createEl("button", { type: "button", cls, text });
      b.onclick = () => void run();
      return b;
    };
    const submit = (action) => {
      if (this.apply(action)) this.close();
    };
    if (call.target) button5("解除关联", "co-unlink", () => submit({ type: "clear" }));
    if (supportsStructure(call.ref.path)) {
      const lookup = button5("查找同文件定义", "co-local-definition", async () => {
        lookup.disabled = true;
        const previous = input.value;
        try {
          const name2 = /^\s*([a-zA-Z_]\w*)\s*(?:\(.*\))?\s*$/.exec(call.title)?.[1];
          const lines = await this.store.get(call.ref);
          if (!this.live || input.value !== previous) return;
          const found = name2 ? localFunctions(lines, name2, call.ref.path) : [];
          if (found.length !== 1) {
            info.textContent = "未找到唯一、明确的同文件定义。请粘贴永久链接或选择已有节点。";
            return;
          }
          picked = void 0;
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
    button5("暂不关联", "co-later", () => this.close());
    const confirm = button5("继续", "mod-cta", async () => {
      if (confirm.disabled) return;
      const raw = input.value.trim();
      const ref = parseRef(raw);
      if (ref) {
        submit({ type: "new", ref });
        return;
      }
      const target = /^\[\[([^\]|]+)(?:\|[^\]]*)?\]\]$/.exec(raw)?.[1];
      const parts2 = target && targetParts(target);
      if (!target || !parts2) {
        new import_obsidian17.Notice("请粘贴完整永久链接或带块 ID 的双链。");
        return;
      }
      if (!this.view || !this.index) return;
      const from = filePath(this.view);
      const path = parts2.file ? this.host.metadataCache?.getFirstLinkpathDest(parts2.file, from)?.path : from;
      if (!path) {
        new import_obsidian17.Notice("没有找到关联笔记，请重新选择。");
        return;
      }
      confirm.disabled = true;
      try {
        const snapshot = await this.index.refresh(this.view);
        if (!this.live || raw !== input.value.trim() || from !== filePath(this.view)) return;
        if (snapshot.failed.includes(path)) throw Error("读取关联笔记失败，请重试。");
        const dest = snapshot.nodes.find((n) => n.path === path && n.entry.id === parts2.id);
        if (dest?.duplicateId) throw Error(duplicateMessage(path, parts2.id, dest.duplicateLines));
        if (parts2.file && this.host.metadataCache.getFirstLinkpathDest(parts2.file, from)?.path !== path)
          throw Error("关联笔记已变化，请重新选择。");
        if (!dest || !canDefine(dest.entry)) throw Error("请选择已存在的定义节点。");
        if (picked && (picked.path !== dest.path || picked.entry.id !== dest.entry.id || picked.entry.ref.url !== dest.entry.ref.url))
          throw Error("选择的定义已变化，请重新选择。");
        submit({ type: "existing", target });
      } catch (e) {
        if (this.live) new import_obsidian17.Notice(String(e));
      } finally {
        confirm.disabled = false;
      }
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

// src/proof.ts
var import_obsidian18 = require("obsidian");
var ProofModal = class extends CodeOutlineModal {
  constructor(app, store, ref, heading3, note2 = "") {
    super(app);
    this.store = store;
    this.ref = ref;
    this.heading = heading3;
    this.note = note2;
  }
  onOpen() {
    const box = this.contentEl;
    box.addClass("co-modal", "co-proof");
    box.createEl("h3", { text: this.heading });
    box.createDiv({ text: this.note });
    box.createEl("code", { text: this.ref.url });
    box.createEl("button", { text: "复制位置" }).onclick = () => void navigator.clipboard.writeText(this.ref.url).catch((e) => new import_obsidian18.Notice(String(e)));
    this.dispose = renderPreview(box.createDiv("co-proof-body"), this.ref, this.store);
  }
  onClose() {
    this.dispose?.();
    this.contentEl.empty();
  }
};

// src/candidate-review.ts
var location = (ref) => ref.path + " " + label(ref) + " · " + ref.sha.slice(0, 8);
var note = (n) => n.entry.title + " · " + nodeKey(n) + " · " + label(n.entry.ref);
var CandidateReview = class extends CodeOutlineModal {
  constructor(app, bridge, index, store, archive, write2) {
    super(app);
    this.bridge = bridge;
    this.index = index;
    this.store = store;
    this.archive = archive;
    this.write = write2;
    this.generation = 0;
    this.busy = false;
    this.drafts = /* @__PURE__ */ new Map();
    this.sources = /* @__PURE__ */ new Map();
    this.lines = /* @__PURE__ */ new Map();
    this.discards = /* @__PURE__ */ new Map();
  }
  onClose() {
    this.generation++;
    this.contentEl.empty();
  }
  onOpen() {
    this.contentEl.addClass("co-modal", "co-reading-map", "co-review");
    this.load();
  }
  load(id) {
    void this.draw(id).catch((e) => new import_obsidian19.Notice(String(e), 9e3));
  }
  // Live editors and cached file stamps can both hide external edits. Check
  // only the notes involved in this decision, without saving other editors.
  async verifyDisk(nodes, sourceView) {
    const disk = [];
    for (const path of new Set(nodes.map((n) => n.path))) {
      const file = this.app.vault.getFileByPath(path);
      if (!file) throw Error("笔记不存在 · " + path);
      const raw = await this.app.vault.read(file).catch(() => {
        throw Error("磁盘读取失败，请重试 · " + path);
      });
      const text = raw.replaceAll("\r\n", "\n");
      if (sourceView && path === nodes[0].path && sourceView.state.doc.toString() !== text)
        throw Error("来源窗口与磁盘不一致，请等待保存或核对外部修改 · " + path);
      disk.push(...indexedEntries(path, text));
    }
    const stored = new ReferenceCatalog(this.app, disk);
    for (const node of nodes) reviewedNode(stored, node);
  }
  async draw(id) {
    const generation = ++this.generation, root = this.contentEl;
    const queue = await this.bridge.candidateBatches();
    const { nodes, failed, conflicts } = await this.index.refresh(), catalog = new ReferenceCatalog(this.app, nodes, failed, conflicts);
    if (generation !== this.generation) return;
    root.empty();
    root.createEl("h2", { text: "审核编辑器候选" });
    if (!queue.length) {
      root.createDiv({ text: "没有待审核的批次。" });
      return;
    }
    const delivery = queue.find((d) => d.batch.id === id) ?? queue[0], { batch, receipt } = delivery;
    const live = () => generation === this.generation && root.isConnected && delivery.active();
    const bar = root.createDiv("co-flex");
    const select = bar.createEl("select", { attr: { "aria-label": "投递批次" } });
    for (const d of queue) select.createEl("option", { text: d.receipt.state + " · " + location(d.batch.source) + " · " + d.batch.id }).value = d.batch.id;
    select.value = batch.id;
    select.onchange = () => this.load(select.value);
    bar.createEl("button", { text: "重新核对" }).onclick = () => this.load(batch.id);
    if (failed.length) root.createDiv({ text: catalog.warning + "，请处理后重新核对。" });
    const status = root.createDiv({ cls: "co-parent-help", attr: { "aria-live": "polite" } });
    status.textContent = "仅在本机审核。行号是定位线索，请核对函数范围和实际赋值。";
    const verify2 = async (w2) => {
      const snapshot = await this.index.refresh();
      const c = new ReferenceCatalog(this.app, snapshot.nodes, snapshot.failed, snapshot.conflicts);
      const checked = await verifyWriting(batch, w2, c, this.store);
      await this.verifyDisk(checked);
      const latest = await this.index.refresh();
      const current = new ReferenceCatalog(this.app, latest.nodes, latest.failed, latest.conflicts);
      for (const n of checked) reviewedNode(current, n);
      if (!live()) throw Error("联动已暂停或审核窗口已关闭。");
    };
    if (receipt.writing) {
      const w2 = receipt.writing;
      const manual = (e) => status.textContent = "上次保存中断 · " + String(e) + " 请人工复核，未自动重写。";
      try {
        await verify2(w2);
        status.textContent = "已核对磁盘、节点、条件与依据。";
        const recover = bar.createEl("button", { text: "仅补回执" });
        recover.onclick = async () => {
          if (this.busy) return;
          this.busy = recover.disabled = true;
          try {
            await verify2(w2);
            await delivery.save({ batch: receipt.batch, state: deliveryState(w2.results), results: w2.results });
            if (live()) this.load(batch.id);
          } catch (e) {
            manual(e);
            recover.remove();
          } finally {
            this.busy = false;
          }
        };
        return;
      } catch (e) {
        if (!live()) return;
        manual(e);
      }
    }
    const body = root.createDiv("co-map-body");
    const preview = (el, text, ref) => el.createEl("button", { text }).onclick = () => new ProofModal(this.app, this.store, ref, text + " · " + location(ref)).open();
    const choose = (el, ref, kind, value, set) => {
      const list = candidateNodes(nodes, ref, kind);
      const control2 = el.createEl("select", { attr: { "aria-label": kind === "call" ? "来源调用点" : "目标函数" } });
      control2.createEl("option", { text: list.length === 1 ? "选择节点" : list.length ? "范围匹配不唯一，请选择节点" : candidateProblem(nodes, ref, kind) }).value = "";
      for (const n of list) control2.createEl("option", { text: note(n) }).value = nodeKey(n);
      control2.value = value || (list.length === 1 ? nodeKey(list[0]) : "");
      if (value && !control2.value) el.createDiv({ text: "原选择 " + value + " 在当前索引中不再匹配，请重新选择。" });
      if (!value) set(control2.value);
      control2.onchange = () => set(control2.value);
      if (!list.length) el.createEl("button", { text: "归档预览" }).onclick = () => this.archive(ref, kind, () => this.load(batch.id));
      return () => list.find((n) => nodeKey(n) === control2.value);
    };
    const sourceBar = body.createDiv("co-flex");
    preview(sourceBar, "调用点 · " + location(batch.source), batch.source);
    const source = choose(sourceBar, batch.source, "call", this.sources.get(receipt.batch) ?? "", (s) => this.sources.set(receipt.batch, s));
    const line = sourceBar.createEl("input", { type: "number", value: this.lines.get(receipt.batch) ?? String(batch.source.start), attr: { min: String(batch.source.start), max: String(batch.source.end), "aria-label": "来源行" } });
    line.oninput = () => this.lines.set(receipt.batch, line.value);
    line.hidden = batch.source.start === batch.source.end;
    if (source()?.entry.target) body.createDiv({ text: "已有直接调用目标，不能覆盖。" });
    const proof = batch.items.map((item, i) => ({ ...item, i })).filter((i) => i.role === "evidence");
    const definitions3 = [];
    const discard = this.discards.get(receipt.batch) ?? /* @__PURE__ */ new Set();
    this.discards.set(receipt.batch, discard);
    for (const [i, item] of batch.items.entries()) {
      if (item.role !== "definition") continue;
      const box = body.createDiv("co-review-row"), top = box.createDiv("co-flex");
      preview(top, "定义 · " + location(item.ref), item.ref);
      if (receipt.results[i]) {
        top.createSpan({ text: receipt.results[i] });
        continue;
      }
      const key3 = receipt.batch + ":" + i;
      const draft = this.drafts.get(key3) ?? { action: "留待下次", target: "", evidence: "", condition: "", checked: false };
      this.drafts.set(key3, draft);
      const controls = box.createDiv("co-flex");
      const check = box.createEl("label", { text: "已核对该赋值与目标函数 " }).createEl("input", { type: "checkbox" });
      const target = choose(top, item.ref, "function", draft.target, (s) => {
        if (s !== draft.target) draft.checked = check.checked = false;
        draft.target = s;
      });
      const action = controls.createEl("select", { cls: "co-decision", attr: { "aria-label": "处理方式" } });
      for (const text of ["留待下次", "确认条件实现", "记录为待确认", "忽略"]) action.createEl("option", { text }).value = text;
      action.value = draft.action;
      const evidence = controls.createEl("select", { cls: "co-evidence", attr: { "aria-label": "赋值依据" } });
      evidence.createEl("option", { text: "配对赋值依据" }).value = "";
      for (const p of proof) if (receipt.results[p.i] !== "忽略") evidence.createEl("option", { text: location(p.ref) }).value = String(p.i);
      evidence.value = draft.evidence;
      check.checked = draft.checked;
      check.onchange = () => draft.checked = check.checked;
      evidence.onchange = () => {
        draft.evidence = evidence.value;
        draft.checked = check.checked = false;
      };
      controls.createEl("button", { text: "查看依据" }).onclick = () => {
        if (!draft.evidence) return new import_obsidian19.Notice("请先配对赋值依据。");
        const ref = batch.items[+draft.evidence].ref;
        new ProofModal(this.app, this.store, ref, location(ref)).open();
      };
      const condition = box.createEl("input", { type: "text", value: draft.condition, attr: { placeholder: "适用条件或待核对的问题", "aria-label": "适用条件或疑问" } });
      condition.oninput = () => draft.condition = condition.value;
      const updateDecision = () => {
        draft.action = action.value;
        check.parentElement.hidden = action.value !== "确认条件实现";
        condition.hidden = action.value === "留待下次";
      };
      action.onchange = updateDecision;
      updateDecision();
      definitions3.push({ i, draft, target });
    }
    const unpaired = body.createEl("details");
    unpaired.createEl("summary", { text: "赋值依据 · 未配对的项目默认保留" });
    for (const p of proof) {
      const line2 = unpaired.createDiv("co-flex");
      preview(line2, location(p.ref), p.ref);
      if (receipt.results[p.i]) {
        line2.createSpan({ text: receipt.results[p.i] });
        continue;
      }
      const box = line2.createEl("label", { text: "忽略" }).createEl("input", { type: "checkbox" });
      box.checked = discard.has(p.i);
      box.onchange = () => {
        if (box.checked) discard.add(p.i);
        else discard.delete(p.i);
      };
    }
    const diff = root.createDiv("co-diff"), buttons = root.createDiv("co-flex");
    const inspect = buttons.createEl("button", { text: "预览差异" }), save = buttons.createEl("button", { text: "保存所选", cls: "mod-cta" });
    save.disabled = true;
    let revision2 = 0, previewHash = "";
    body.oninput = body.onchange = () => {
      revision2++;
      save.disabled = true;
      diff.empty();
    };
    const run = async (commit) => {
      if (this.busy) return;
      this.busy = true;
      inspect.disabled = save.disabled = true;
      const version = revision2;
      let dispatched = false;
      const check = () => {
        if (!live() || version !== revision2) throw Error("审核内容已变化或联动已暂停。");
      };
      try {
        const results = [...receipt.results], choices = [];
        const origin2 = source();
        for (const i of discard) results[i] = "忽略";
        for (const { target, draft, i } of definitions3) {
          const { action, condition, evidence, checked } = draft;
          if (action === "留待下次") continue;
          if (action === "忽略") {
            results[i] = "忽略";
            continue;
          }
          if (!origin2) throw Error("请先选择同提交的来源调用点。");
          const node = target(), confirmed = action === "确认条件实现";
          if (!node) throw Error("请先选择目标函数或单独归档。");
          const link = this.index.target(node, origin2.path);
          if (!link) throw Error("目标链接无法唯一解析。");
          const proof2 = evidence ? batch.items[+evidence].ref : void 0;
          if (confirmed && (!proof2 || !checked)) throw Error("必须配对并核对实际赋值依据。");
          if (proof2 && (discard.has(+evidence) || receipt.results[+evidence] === "忽略")) throw Error("不能忽略正在使用的依据。");
          if (!Number.isSafeInteger(+line.value) || +line.value < batch.source.start || +line.value > batch.source.end) throw Error("行号必须在来源选区内。");
          const input = { kind: confirmed ? "条件实现" : "待确认", condition, line: +line.value, evidence: proof2 };
          choices.push({ target: node, link, input, index: i, proof: evidence ? +evidence : void 0 });
          results[i] = input.kind;
          if (proof2) results[+evidence] = "已配对";
        }
        const proofHash = await reviewProof(this.store, batch, choices);
        if (commit && proofHash !== previewHash) throw Error("源码或赋值依据已变化，请重新预览差异。");
        check();
        if (results.every((r, i) => r === receipt.results[i])) throw Error("请先选择要处理的项目。");
        const plan = origin2 ? reviewRelations(origin2, choices, catalog) : { detail: "", diff: [], records: [] };
        const validate2 = async (view) => {
          const snap = await this.index.refresh(view);
          check();
          const c = new ReferenceCatalog(this.app, snap.nodes, snap.failed, snap.conflicts);
          if (!choices.length) return;
          const src = reviewedNode(c, origin2);
          const current = choices.map((item) => ({ ...item, target: reviewedNode(c, item.target) }));
          if (reviewRelations(src, current, c).detail !== plan.detail) throw Error("差异已变化，请重新核对。");
        };
        if (!commit) {
          await validate2();
          diff.empty();
          for (const text of plan.diff) diff.createDiv({ text });
          for (const [i, r] of results.entries()) if (r === "忽略" && !receipt.results[i]) diff.createDiv({ text: "忽略 · " + location(batch.items[i].ref) });
          previewHash = proofHash;
          save.disabled = false;
          return;
        }
        const next = { batch: receipt.batch, state: deliveryState(results), results };
        if (choices.length && origin2 && plan.detail !== origin2.entry.detail) {
          const { view } = await resolveIndexedNode(this.app, origin2.path, origin2.entry.id);
          await validate2(view);
          const writing = await writingIntent(batch, origin2, choices, catalog, results, proofHash);
          check();
          await delivery.save({ ...receipt, state: "冲突", writing });
          await this.verifyDisk([origin2, ...choices.map((item) => item.target)], view);
          await validate2(view);
          check();
          if (!this.write(view, origin2, plan.detail)) throw Error("原笔记已变化，请重新核对。");
          dispatched = true;
          const owner = this.app.workspace.getLeavesOfType("markdown").map((l) => l.view).find((v) => v.editor?.cm === view);
          if (!owner) throw Error("来源窗口已关闭，请重新核对磁盘。");
          await owner.save();
          await verify2(writing);
        } else {
          await validate2();
          if (choices.length && origin2) await verify2(await writingIntent(batch, origin2, choices, catalog, results, proofHash));
        }
        await delivery.save(next);
        new import_obsidian19.Notice(next.state + " · " + batch.id);
        if (live()) this.load(batch.id);
      } catch (e) {
        status.textContent = String(e) + (dispatched ? " 写入已发出，请重新核对回执。" : "");
        if (!dispatched && live() && (commit || /冲突|已变化|已删除|读取失败|重号/.test(String(e)))) await delivery.save({ ...receipt, state: "冲突" }).catch(() => {
        });
      } finally {
        this.busy = false;
        inspect.disabled = false;
      }
    };
    inspect.onclick = () => void run(false);
    save.onclick = () => void run(true);
  }
};

// src/organize.ts
var import_obsidian20 = require("obsidian");
var Favorites = class {
  constructor(app) {
    this.key = "favorites:" + noteScope(app, "nodes");
  }
  read() {
    if (this.session) return this.session.slice();
    let raw;
    try {
      raw = readState(window.localStorage, this.key);
    } catch {
      this.session = [];
      return [];
    }
    const list = JSON.parse(raw || "[]");
    if (!Array.isArray(list) || !list.every((f) => !!f && typeof f === "object" && "path" in f && typeof f.path === "string" && "id" in f && typeof f.id === "string" && "url" in f && typeof f.url === "string")) throw Error("收藏数据异常。");
    return list;
  }
  replace(old, node) {
    const list = this.read().filter((f) => !(old && old.path === f.path && old.id === f.id && old.url === f.url));
    if (node) {
      if (node.shared || node.duplicateId || !node.path) throw Error("请选择有唯一块 ID 的原分析节点。");
      if (!list.some((f) => f.path === node.path && f.id === node.entry.id && f.url === node.entry.ref.url))
        list.push({ path: node.path, id: node.entry.id, url: node.entry.ref.url });
    }
    try {
      if (this.session || !window.localStorage) throw Error();
      writeState(window.localStorage, this.key, JSON.stringify(list));
    } catch {
      new import_obsidian20.Notice("本机存储不可用，收藏更改只在本次会话有效。");
      this.session = list;
    }
    this.onChange?.();
  }
  toggle(node) {
    const old = this.read().find((f) => f.path === node.path && f.id === node.entry.id && f.url === node.entry.ref.url);
    this.replace(old, old ? void 0 : node);
    new import_obsidian20.Notice(old ? "已取消收藏" : "已收藏 · " + node.entry.title);
  }
};
var FavoritesModal = class extends CodeOutlineModal {
  constructor(host, favorites, load, visit) {
    super(host);
    this.host = host;
    this.favorites = favorites;
    this.load = load;
    this.visit = visit;
    this.live = false;
  }
  onClose() {
    this.live = false;
    this.contentEl.empty();
  }
  onOpen() {
    this.live = true;
    const root = this.contentEl;
    root.addClass("co-modal", "co-index-modal");
    root.createEl("h2", { text: "收藏的分析节点" });
    const query = root.createEl("input", { type: "search", cls: "co-index-search", attr: { placeholder: "搜索笔记、路径或注释" } });
    const filter = root.createEl("select", { attr: { "aria-label": "筛选分析状态" } });
    fillStatusSelect(filter);
    filter.createEl("option", { text: "待处理" }).value = "pending";
    filter.createEl("option", { text: "全部收藏" }).value = "all";
    filter.value = "all";
    const list = root.createDiv("co-index-results");
    let snapshot;
    const render = () => {
      if (!this.live || !snapshot) return;
      list.empty();
      const catalog = new ReferenceCatalog(this.host, snapshot.nodes, snapshot.failed);
      for (const f of this.favorites.read()) {
        let node, error = "";
        try {
          const found = catalog.locate(f.path, f.id);
          if (found.entry.ref.url !== f.url) throw Error("源码位置已变化");
          node = found;
        } catch (e) {
          error = String(e);
        }
        if (node && (!searchNodes([node], query.value).length || !matchesWork(node.entry, filter.value || "unset", node.linkError))) continue;
        const row = list.createDiv("co-index-result-row");
        const item = row.createEl("button", { cls: "co-index-result", text: node ? [node.entry.title, statusLabel(node.entry.status), node.path, node.entry.note].filter(Boolean).join(" · ") : f.path + "#^" + f.id + " · " + error });
        item.disabled = !node;
        item.title = f.url;
        item.onclick = () => void this.visit(node).then(() => this.close(), (e) => new import_obsidian20.Notice(String(e)));
        if (!node) row.createEl("button", { text: "修复" }).onclick = () => {
          new IndexModal(this.host, "重新选择收藏目标", this.load, async (target) => {
            const fresh = await this.load();
            const current = new ReferenceCatalog(this.host, fresh.nodes, fresh.failed).current(target);
            this.favorites.replace(f, current);
            snapshot = fresh;
            render();
          }, f.url).open();
        };
        row.createEl("button", { text: "移除" }).onclick = () => {
          try {
            this.favorites.replace(f);
            render();
          } catch (e) {
            new import_obsidian20.Notice(String(e));
          }
        };
      }
      if (!list.children.length) list.createDiv({ text: "没有匹配的收藏。可在节点的更多操作中收藏分析。" });
    };
    query.oninput = filter.onchange = render;
    void this.load().then((s) => {
      snapshot = s;
      render();
    }).catch((e) => new import_obsidian20.Notice(String(e)));
  }
};
function batchEdit(tree, ids2, status, parent) {
  const selected = tree.nodes.filter((n) => ids2.has(n.entry.id));
  if (!ids2.size || ids2.size !== selected.length || tree.nodes.length !== tree.byId.size) throw Error("请检查选区和重复块 ID。");
  if (status !== "keep" && status !== "" && !isAnalysisStatus(status)) throw Error("无效状态。");
  const parents = /* @__PURE__ */ new Map();
  const updates = selected.flatMap((n) => {
    const parentId = n.parent?.entry.id || "";
    parents.set(n.entry.id, parentId);
    return status === "keep" ? [] : tree.edit(n, { ...n.entry, parentId, status: isAnalysisStatus(status) ? status : void 0 });
  });
  if (parent === "keep") return { changes: updates, parents };
  const roots = selected.filter((n) => {
    for (let p = n.parent; p; p = p.parent) if (ids2.has(p.entry.id)) return false;
    return true;
  });
  const target = tree.byId.get(parent);
  if (parent && !target || roots.some((n) => n.block !== roots[0].block || target && (target.block !== n.block || target.index >= n.index && target.index <= n.index + n.count))) throw Error("只能在同一大纲中整理层级，不能移入自身或后代。");
  let updated = new OutlineTree(applyText(tree.text, updates));
  for (const root of roots) {
    const n = updated.byId.get(root.entry.id);
    const edits = updated.edit(n, { ...n.entry, parentId: parent, placement: { at: "last" } });
    const next = new OutlineTree(applyText(updated.text, edits));
    updated.verifyProtected(next);
    updated = next;
    parents.set(n.entry.id, parent);
  }
  tree.verifyProtected(updated);
  const group = tree.nodes.filter((n) => n.block === roots[0].block);
  const from = group[0].entry.from, to = group.at(-1).entry.to;
  if (!updated.text.startsWith(tree.text.slice(0, from)) || !updated.text.endsWith(tree.text.slice(to))) throw Error("移动会影响其他大纲。");
  return { changes: [{ from, to, insert: updated.text.slice(from, updated.text.length - (tree.text.length - to)) }], parents };
}
var BatchModal = class extends CodeOutlineModal {
  constructor(app, tree, apply) {
    super(app);
    this.tree = tree;
    this.apply = apply;
  }
  onClose() {
    this.contentEl.empty();
  }
  onOpen() {
    const root = this.contentEl;
    root.addClass("co-modal", "co-access-modal");
    root.createEl("h2", { text: "批量整理本篇节点" });
    const options = root.createDiv("co-access-bar");
    const status = options.createEl("label", { text: "状态" }).createEl("select", { cls: "co-batch-status" });
    fillStatusSelect(status);
    status.createEl("option", { text: "保持原状态" }).value = "keep";
    status.value = "keep";
    const parent = options.createEl("label", { text: "移至末尾" }).createEl("select", { cls: "co-batch-parent" });
    parent.createEl("option", { text: "保持原层级" }).value = "keep";
    parent.createEl("option", { text: "大纲顶层" }).value = "";
    for (const n of this.tree.parents()) parent.createEl("option", { text: n.path + " · " + label(n.ref) }).value = n.id;
    const ids2 = /* @__PURE__ */ new Set();
    const apply = root.createEl("button", { text: "应用", cls: "mod-cta co-batch-apply" });
    root.createDiv({ cls: "co-parent-help", text: "状态只改勾选项。移动时保留子树和所选节点的相对顺序。可一次撤销。" });
    const list = root.createDiv("co-index-results");
    for (const n of this.tree.nodes) {
      const row = list.createEl("label", { cls: "co-batch-row" });
      row.style.paddingLeft = Math.min(10, n.depth) + "em";
      const check = row.createEl("input", { type: "checkbox", value: n.entry.id });
      row.createSpan({ text: n.entry.title + " · " + label(n.entry.ref) + " · " + statusLabel(n.entry.status) });
      check.onchange = () => {
        if (check.checked) ids2.add(n.entry.id);
        else ids2.delete(n.entry.id);
        apply.textContent = "应用 · " + ids2.size;
      };
    }
    apply.onclick = () => {
      try {
        if (status.value === "keep" && parent.value === "keep") throw Error("请选择状态或目标层级。");
        const plan = batchEdit(this.tree, ids2, status.value, parent.value);
        if (this.apply(plan)) this.close();
      } catch (e) {
        new import_obsidian20.Notice(String(e));
      }
    };
  }
};

// src/structure-graph-view.ts
var import_obsidian21 = require("obsidian");

// src/structure-graph.ts
var structural = ["内嵌", "指针", "保护", "依赖"];
var StructureGraph = class {
  constructor(nodes, catalog) {
    this.owners = /* @__PURE__ */ new Map();
    this.adjacent = /* @__PURE__ */ new Map();
    this.fields = /* @__PURE__ */ new Map();
    this.problems = [];
    const valid2 = (n) => !n.shared && !n.duplicateId && !n.entry.unsafeMetadata && declaration(n.entry);
    for (const n of nodes) {
      const d = valid2(n);
      if (!d || !d.field) continue;
      const parent = catalog.ancestors(n).find((a3) => declaration(a3.entry));
      const type = parent && valid2(parent);
      if (!parent || !type || type.field || type.name !== d.name || !contains(parent.entry.ref, n.entry.ref)) continue;
      this.owners.set(n, parent);
      if (!this.fields.has(parent)) this.fields.set(parent, []);
      this.fields.get(parent).push(n);
    }
    for (const { source, target, record, error } of relationIndex(nodes, catalog)) {
      if (!structural.includes(record.kind)) continue;
      if (error || !target || !valid2(source) || !valid2(target)) {
        this.problems.push(source.entry.title + " L" + record.line + " · " + (error ?? "来源或目标声明无效"));
        continue;
      }
      const from = this.card(source), to = this.card(target);
      const edge = { source, target, record, from, to };
      for (const card of /* @__PURE__ */ new Set([from, to])) {
        if (!this.adjacent.has(card)) this.adjacent.set(card, []);
        this.adjacent.get(card).push(edge);
      }
    }
  }
  card(n) {
    return this.owners.get(n) ?? n;
  }
  visible(root, expanded2, direction, kind = "", excluded = /* @__PURE__ */ new Set()) {
    const cards = /* @__PURE__ */ new Map([[this.card(root), 0]]), edges = /* @__PURE__ */ new Set();
    for (const [node, depth] of cards) {
      const open = (endpoint) => expanded2.has(endpoint) || expanded2.has(node) && !excluded.has(endpoint);
      for (const e of this.adjacent.get(node) ?? []) {
        if (kind && kind !== e.record.kind) continue;
        const outgoing = direction !== "in" && e.from === node && open(e.source);
        const incoming = direction !== "out" && e.to === node && open(e.target);
        if (!outgoing && !incoming) continue;
        const next = e.from === node ? e.to : e.from;
        if (!cards.has(next)) cards.set(next, depth + 1);
        edges.add(e);
      }
    }
    return { cards, edges: [...edges] };
  }
};

// src/structure-graph-view.ts
var name = (n) => declaration(n.entry).qualified;
var StructureGraphView = class extends CodeOutlineModal {
  constructor(app, model, start2, store, check, warning, reload) {
    super(app);
    this.model = model;
    this.start = start2;
    this.store = store;
    this.check = check;
    this.warning = warning;
    this.reload = reload;
  }
  onClose() {
    this.observer?.disconnect();
    this.contentEl.empty();
  }
  onOpen() {
    const root = this.contentEl, g2 = this.model;
    root.addClass("co-modal", "co-reading-map", "co-structure");
    root.createEl("h2", { text: "结构关系 · " + name(this.start) });
    if (this.warning) root.createDiv({ text: this.warning });
    if (g2.problems.length) {
      const issues = root.createEl("details");
      issues.createEl("summary", { text: g2.problems.length + " 条无效关系，返回来源的「源码关系」修复" });
      for (const text of g2.problems) issues.createDiv({ text });
    }
    const bar = root.createDiv("co-flex");
    bar.createEl("button", { text: "重新检查" }).onclick = () => void this.reload().then(() => this.close(), (e) => new import_obsidian21.Notice(String(e)));
    const filter = (title, options) => {
      const select = bar.createEl("select", { attr: { "aria-label": title } });
      for (const text of options) select.createEl("option", { text }).value = text;
      select.onchange = () => draw();
      return select;
    };
    const dir = filter("方向", ["双向", "指出", "指入"]), kind = filter("关系类型", ["全部关系", ...structural]);
    const expanded2 = /* @__PURE__ */ new Set([this.start]), excluded = /* @__PURE__ */ new Set(), positions = /* @__PURE__ */ new Map();
    let list = root.clientWidth > 0 && root.clientWidth < 500, scale = 1, x = 0, y = 0;
    const toggle2 = bar.createEl("button"), stage = root.createDiv("co-stage"), world = stage.createDiv("co-world");
    const controls = [];
    const action = (text, fn2) => {
      const b = bar.createEl("button", { text });
      b.onclick = fn2;
      controls.push(b);
    };
    const transform = () => world.style.transform = list ? "" : "translate(" + x + "px," + y + "px) scale(" + scale + ")";
    const zoom = (k) => {
      const next = Math.min(3, Math.max(0.1, scale * k));
      x = (x - stage.clientWidth / 2) * next / scale + stage.clientWidth / 2;
      y = (y - stage.clientHeight / 2) * next / scale + stage.clientHeight / 2;
      scale = next;
      transform();
    };
    toggle2.onclick = () => {
      list = !list;
      draw();
    };
    action("−", () => zoom(0.8));
    action("+", () => zoom(1.25));
    const cards = /* @__PURE__ */ new Map();
    const fit = () => {
      if (list || !stage.clientWidth) return;
      const all = [...cards.values()], left = Math.min(...all.map((c) => c.offsetLeft)), top = Math.min(...all.map((c) => c.offsetTop));
      const w2 = Math.max(...all.map((c) => c.offsetLeft + c.offsetWidth)) - left + 72, h = Math.max(...all.map((c) => c.offsetTop + c.offsetHeight)) - top + 32;
      scale = Math.min(1, stage.clientWidth / w2, stage.clientHeight / h);
      x = (stage.clientWidth - scale * w2) / 2 + scale * (16 - left);
      y = (stage.clientHeight - scale * h) / 2 + scale * (16 - top);
      transform();
    };
    action("适应窗口", fit);
    action("复位", () => {
      positions.clear();
      scale = 1;
      x = y = 0;
      draw();
      fit();
    });
    const links = root.createDiv("co-graph-links");
    const guard = (fn2) => void this.check().then((c) => {
      if (root.isConnected) fn2(c);
    }).catch((e) => new import_obsidian21.Notice(String(e)));
    let lines = () => {
    };
    const draw = () => {
      this.observer?.disconnect();
      cards.clear();
      world.empty();
      links.empty();
      toggle2.textContent = list ? "切换图形" : "分层列表";
      stage.classList.toggle("is-list", list);
      controls.forEach((b) => b.hidden = list);
      const { cards: visible, edges } = g2.visible(this.start, expanded2, ["both", "out", "in"][dir.selectedIndex], kind.selectedIndex ? kind.value : "", excluded);
      const svg = createSvg("svg");
      if (!list) world.append(svg);
      const levels = /* @__PURE__ */ new Map();
      for (const [n, depth] of visible) {
        const card = world.createDiv("co-type-card");
        cards.set(n, card);
        card.tabIndex = 0;
        const title = card.createDiv("co-graph-grip");
        title.textContent = (declaration(n.entry)?.field ? "独立字段 " : "struct ") + name(n) + " · " + n.entry.ref.sha.slice(0, 8);
        title.title = n.path + " · " + n.entry.ref.url;
        const buttons = card.createDiv("co-flex");
        const expand = (el, m) => {
          const whole = expanded2.has(n), open = expanded2.has(m) || whole && !excluded.has(m);
          const text = open ? "收起" : "展开";
          const b = el.createEl("button", { text, attr: { "aria-label": text + " " + name(m), "aria-expanded": String(open) } });
          b.onclick = () => {
            if (m === n) {
              for (const field of g2.fields.get(n) ?? []) {
                expanded2.delete(field);
                excluded.delete(field);
              }
              if (whole) expanded2.delete(n);
              else expanded2.add(n);
            } else if (whole) {
              if (open) excluded.add(m);
              else excluded.delete(m);
            } else if (open) expanded2.delete(m);
            else expanded2.add(m);
            draw();
            cards.get(n)?.querySelectorAll("button")[index]?.focus({ preventScroll: true });
          };
          const index = [...card.querySelectorAll("button")].indexOf(b);
        };
        expand(buttons, n);
        const declarationLink = (container, m, text) => {
          const target = container.createEl("button", { text });
          if (m === this.start) target.addClass("mod-cta");
          target.onclick = () => guard((c) => {
            const fresh = c.current(m);
            if (declaration(fresh.entry)?.qualified !== name(m)) throw Error("声明已改绑，请重新选择。");
            new ProofModal(this.app, this.store, m.entry.ref, name(m) + " · " + label(m.entry.ref), fresh.entry.note).open();
          });
        };
        declarationLink(buttons, n, "声明 " + label(n.entry.ref));
        for (const field of g2.fields.get(n) ?? []) {
          const row = card.createDiv("co-flex co-graph-field");
          expand(row, field);
          declarationLink(row, field, "成员 · " + name(field));
        }
        if (list) {
          card.style.marginLeft = Math.min(6, depth) * 0.75 + "em";
          continue;
        }
        const at2 = positions.get(n) ?? { x: 16 + depth * 264, y: levels.get(depth) ?? 16 };
        positions.set(n, at2);
        levels.set(depth, at2.y + card.offsetHeight + 30);
        const place = () => {
          card.style.left = at2.x + "px";
          card.style.top = at2.y + "px";
        };
        place();
        title.onpointerdown = (e) => drag(e, (dx, dy) => {
          at2.x += dx / scale;
          at2.y += dy / scale;
          place();
          lines();
        });
      }
      lines = () => {
        if (list) return;
        svg.replaceChildren();
        for (const { from, to } of edges) {
          const a3 = cards.get(from), b = cards.get(to);
          const sign = a3.offsetLeft <= b.offsetLeft ? 1 : -1;
          const ax = a3.offsetLeft + (sign > 0 ? a3.offsetWidth : 0), ay = a3.offsetTop + a3.offsetHeight / 2;
          const bx = b.offsetLeft + (sign > 0 ? 0 : b.offsetWidth), by = b.offsetTop + b.offsetHeight / 2;
          const path = svg.createSvg("path");
          path.setAttribute("d", a3 === b ? "M" + ax + " " + (ay - 22) + " c54 -24 54 42 0 22 l9 -7 m-9 7 l10 2" : "M" + ax + " " + ay + " C" + (ax + 40 * sign) + " " + ay + " " + (bx - 40 * sign) + " " + by + " " + bx + " " + by + " l" + -8 * sign + " -5 m" + 8 * sign + " 5 l" + -8 * sign + " 5");
        }
      };
      links.createEl("h3", { text: "关系与依据 · " + edges.length });
      for (const { source, target, record: r, from, to } of edges) {
        const item = links.createDiv("co-flex");
        const revision2 = sameRevision(source.entry.ref, target.entry.ref) ? "" : " · 跨版本 " + source.entry.ref.sha.slice(0, 8) + " / " + target.entry.ref.sha.slice(0, 8);
        const title = name(source) + " —" + r.kind + "→ " + name(target) + (from === to ? " ↻" : "") + revision2;
        item.createDiv({ text: title + " · " + r.condition });
        const show = (proof) => guard((c) => {
          const a3 = c.current(source), b = c.current(target);
          if (declaration(a3.entry)?.qualified !== name(source) || declaration(b.entry)?.qualified !== name(target))
            throw Error("声明已改绑，请重新检查。");
          const count = relations(a3.entry.detail).filter((row) => row.raw === r.raw).length;
          if (count > 1) throw Error("关系记录重复，请在来源中修复。");
          if (!count || c.lookup(r.link, a3.path) !== b) throw Error("关系或证据已变化，请重新检查。");
          new ProofModal(this.app, this.store, proof ? r.evidence : fileRange(source.entry.ref, r.line, r.line), title, r.condition).open();
        });
        item.createEl("button", { text: "来源 L" + r.line }).onclick = () => show(false);
        if (r.evidence) item.createEl("button", { text: "依据 " + label(r.evidence) }).onclick = () => show(true);
      }
      transform();
      lines();
      if (typeof ResizeObserver !== "undefined") {
        this.observer = new ResizeObserver(() => lines());
        this.observer.observe(stage);
        for (const card of cards.values()) this.observer.observe(card);
      }
    };
    const drag = (e, move) => {
      if (list || e.button !== 0) return;
      e.stopPropagation();
      e.preventDefault();
      const el = e.currentTarget;
      el.setPointerCapture(e.pointerId);
      let a3 = e.clientX, b = e.clientY;
      el.onpointermove = (m) => {
        move(m.clientX - a3, m.clientY - b);
        a3 = m.clientX;
        b = m.clientY;
      };
      el.onlostpointercapture = () => {
        el.onpointermove = null;
      };
    };
    stage.onpointerdown = (e) => {
      if (!e.target.closest(".co-type-card")) drag(e, (dx, dy) => {
        x += dx;
        y += dy;
        transform();
      });
    };
    draw();
    fit();
  }
};

// src/relation-modal.ts
var import_obsidian22 = require("obsidian");

// src/field-type.ts
function typeName(text) {
  const base = text.replace(/\[[\w\s]*\]/g, " ").replace(/\*/g, " ").replace(/\b(?:const|volatile|restrict|__rcu|__user|__percpu|__iomem)\b/g, " ").trim();
  return /^(?:(?:struct|union|enum|class|interface)\s+)?([A-Za-z_]\w*)$/.exec(base)?.[1];
}
function localStructure(lines, ref, name2) {
  const scan = scanC(lines), matches = /* @__PURE__ */ new Map();
  const header = new RegExp("\\bstruct\\s+" + name2 + "\\s*(?:\\{|$)");
  for (const [i, line] of scan.clean.entries()) {
    if (!header.test(line)) continue;
    const found = scanDeclarations(lines, fileRange(ref, i + 1, i + 1), scan).structure;
    if (found?.name === name2) matches.set(found.root.url, found.root);
  }
  if (matches.size === 1) return matches.values().next().value;
}
async function fieldTypeTargets(app, store, snapshot, field, inferred) {
  const catalog = new ReferenceCatalog(app, snapshot.nodes, snapshot.failed, snapshot.conflicts);
  const source = catalog.current(field), e = source.entry, decl = declaration(e);
  const owner = catalog.ancestors(source)[0], parent = owner?.entry;
  if (!decl?.field || e.unsafeMetadata || !parent || owner.duplicateId || parent.unsafeMetadata || declaration(parent)?.qualified !== decl.name || !contains(parent.ref, e.ref) || decl.qualified !== declaration(field.entry)?.qualified || e.fieldType !== field.entry.fieldType || e.detail !== field.entry.detail)
    throw Error("字段声明已变化，请重新选择。");
  const choices = snapshot.nodes.filter((n) => !n.shared && !n.duplicateId && !n.entry.unsafeMetadata && sameRevision(n.entry.ref, e.ref) && declaration(n.entry)?.field === "");
  const links = relationIndex([source], catalog).filter((r) => r.record.kind === "内嵌" || r.record.kind === "指针");
  const broken = links.find((r) => r.error);
  if (broken) throw Error("字段的" + broken.record.kind + "关系已失效，请在「源码关系」中修复。" + broken.error);
  const linked = choices.filter((n) => links.some((r) => r.target === n));
  const explicit = e.fieldType || inferred;
  const named = explicit && typeName(explicit);
  if (linked.length) {
    const exact = linked.filter((n) => declaration(n.entry)?.name === named);
    if (exact.length) return { nodes: exact, name: named };
    return { nodes: linked, name: decl.qualified, confirm: !!named };
  }
  let lines;
  const load = async () => {
    try {
      return lines ?? (lines = await store.get(e.ref));
    } catch {
      return void 0;
    }
  };
  let type = explicit;
  if (!type && e.ref.url !== parent.ref.url) {
    const content = await load();
    if (content) type = fieldDescription(e, content).type;
  }
  const name2 = type && typeName(type);
  const matches = name2 ? choices.filter((n) => declaration(n.entry)?.name === name2) : [];
  if (matches.length) return { nodes: matches, name: name2 };
  if (name2 && !snapshot.failed.length) {
    const content = /\.(?:c|h)$/i.test(e.ref.path) ? await load() : void 0;
    const local = content && localStructure(content, e.ref, name2);
    if (local) return { nodes: [], name: name2, local };
  }
  return { nodes: choices, name: name2, search: true };
}

// src/relation-picker.ts
function relationPicker(form, source, nodes, kind, changed2, inferred) {
  const e = source.entry, field = declaration(e)?.field;
  const hint = typeName(e.fieldType || inferred || e.title);
  const input = form.createEl("label", { text: "搜索目标节点" }).createEl("input", { type: "search" });
  input.placeholder = "输入名称、源码路径或行号";
  const info = form.createDiv("co-relation-info");
  const count = info.createSpan({ attr: { "aria-live": "polite" } });
  const scope = info.createEl("button", { type: "button" });
  const list = form.createDiv("co-quick-picks");
  const available = nodes.filter((n) => !n.shared && !n.duplicateId && !n.entry.unsafeMetadata && nodeKey(n) !== nodeKey(source));
  const definitions3 = available.filter((n) => sameRevision(n.entry.ref, e.ref) && declaration(n.entry)?.field === "");
  const isType = () => !!field && (kind.value === "内嵌" || kind.value === "指针");
  const pageSize = 5;
  let all = false, limit = pageSize, choice2;
  const sourceLabel = (n) => n.entry.ref.repo + " · " + n.entry.ref.path + " · " + label(n.entry.ref) + " · " + n.entry.ref.sha.slice(0, 8);
  function render() {
    const symbol = symbolTarget(kind.value), narrow = isType() && !all, q2 = input.value.trim().toLowerCase();
    const terms = q2.split(/\s+/);
    const pool = symbol ? available.filter((n) => n.entry.kind === symbol && (all || sameRevision(n.entry.ref, e.ref))) : narrow ? definitions3 : kind.value === "条件实现" ? available.filter((n) => n.entry.kind === "function") : available;
    const matches = narrow ? pool.filter((n) => {
      const text = [declaration(n.entry)?.name, n.entry.title, sourceLabel(n), n.entry.id].join(" ").toLowerCase();
      return terms.every((t) => text.includes(t));
    }) : searchNodes(pool, q2);
    const ranked2 = matches.map((n) => {
      const d = declaration(n.entry), title = n.entry.title.toLowerCase(), name2 = d?.qualified.toLowerCase() || title;
      const same = sameRevision(n.entry.ref, e.ref);
      const exact = narrow && !!hint && d?.name === hint;
      const rank2 = (q2 && (name2 === q2 || title === q2) ? 32 : q2 && (name2.startsWith(q2) || title.startsWith(q2)) ? 16 : 0) + (exact ? 8 : 0) + (same ? 4 : 0) + (n.entry.ref.path === e.ref.path ? 2 : 0) + (d?.field === "" ? 1 : 0);
      return { n, d, exact, same, rank: rank2 };
    }).sort((a3, b) => Number(b.n === choice2) - Number(a3.n === choice2) || b.rank - a3.rank);
    const preferred = !q2 && limit === pageSize ? ranked2.filter((r) => r.exact) : [];
    const shown = (preferred.length ? preferred : ranked2).slice(0, limit);
    const range = symbol ? (all ? "所有版本的" : "同仓库、同提交的") + kinds[symbol].label : narrow ? "同仓库、同提交的类型定义" : "可选目标";
    count.textContent = range + " · " + (preferred.length ? "同名 " + preferred.length + " 项" : matches.length + " 项");
    scope.hidden = !isType() && !symbol;
    scope.textContent = symbol ? all ? "只看同仓库、同提交" : "包含其他仓库和提交" : narrow ? "搜索全部节点" : "只看同版本类型定义";
    list.empty();
    if (!shown.length) list.createDiv({ cls: "co-parent-help", text: symbol ? "没有匹配的" + kinds[symbol].label + "。请更换搜索词，或先将定义保存为「" + kinds[symbol].label + "」。" : narrow ? "没有匹配的类型定义。请检查名称，或先将定义保存为同一提交的「数据结构」。" : "没有匹配的目标，请更换搜索词。" });
    for (const { n, d, exact, same } of shown) {
      const row = list.createEl("button", { type: "button", cls: "co-quick-pick", attr: { "aria-pressed": String(n === choice2) } });
      const tag2 = d?.field ? "字段" : d ? "类型定义" : n.entry.kind ? kinds[n.entry.kind].label : "普通节点";
      row.createEl("strong", { text: (exact ? "同名定义 · " : tag2 + " · ") + (d?.qualified || n.entry.title) });
      row.createSpan({ text: sourceLabel(n) + (same ? "" : " · 其他仓库或提交") });
      row.createSpan({ text: (d && d.qualified !== n.entry.title ? n.entry.title + " · " : "") + n.path });
      if (n.entry.note) row.createSpan({ cls: "co-relation-note", text: n.entry.note });
      if (isType() && !definitions3.includes(n)) row.createSpan({ text: "仅记录关系，字段的 ↗ 无法跳转到此节点。" });
      row.onclick = () => {
        choice2 = n;
        for (const item of list.querySelectorAll(".co-quick-pick")) item.setAttribute("aria-pressed", String(item === row));
        changed2(choice2);
      };
    }
    if (shown.length < ranked2.length) {
      const more = list.createEl("button", { type: "button", cls: "co-relation-more", text: "再显示 " + Math.min(10, ranked2.length - shown.length) + " 项" });
      more.onclick = () => {
        limit = shown.length + 10;
        render();
      };
    }
    changed2(choice2);
  }
  function reset(target, query = "") {
    const required = symbolTarget(kind.value);
    choice2 = target && available.includes(target) && (!required || target.entry.kind === required) ? target : void 0;
    all = !!choice2 && (required ? !sameRevision(choice2.entry.ref, e.ref) : !definitions3.includes(choice2));
    input.value = choice2 ? declaration(choice2.entry)?.qualified || choice2.entry.title : query;
    limit = pageSize;
    list.scrollTop = 0;
    render();
  }
  const filter = () => {
    choice2 = void 0;
    limit = pageSize;
    list.scrollTop = 0;
    render();
  };
  input.oninput = filter;
  input.onkeydown = (event) => {
    if (event.isComposing || event.key !== "Enter") return;
    event.preventDefault();
    const first = list.querySelector(".co-quick-pick");
    first?.focus();
  };
  scope.onclick = () => {
    all = !all;
    filter();
    input.focus();
  };
  reset();
  return { reset, isType, query: () => input.value, focus: () => input.focus(), target: () => choice2 };
}

// src/relation-modal.ts
var RelationModal = class extends CodeOutlineModal {
  constructor(host, view, index, store, node, commit, visit, inferred, symbolSelection) {
    super(host);
    this.host = host;
    this.view = view;
    this.index = index;
    this.store = store;
    this.node = node;
    this.commit = commit;
    this.visit = visit;
    this.inferred = inferred;
    this.symbolSelection = symbolSelection;
    this.live = false;
  }
  onClose() {
    this.live = false;
    this.dispose?.();
    this.contentEl.empty();
  }
  onOpen() {
    this.live = true;
    this.contentEl.addClass("co-modal", "co-access-modal", "co-relations", "co-reading-map");
    void this.draw().catch((e) => new import_obsidian22.Notice(String(e)));
  }
  async snapshot() {
    const { nodes, failed, conflicts } = await this.index.refresh(this.view);
    const catalog = new ReferenceCatalog(this.host, nodes, failed, conflicts);
    const source = catalog.current(this.node);
    if (source.entry.unsafeMetadata || declaration(source.entry)?.qualified !== declaration(this.node.entry)?.qualified)
      throw Error("声明已变化或元数据损坏，请重新选择。");
    if (source.entry.fieldType !== this.node.entry.fieldType || source.entry.detail !== this.node.entry.detail || source.entry.kind !== this.node.entry.kind) throw Error("来源已变化，请重新打开。");
    return { nodes, catalog, source, failed };
  }
  async draw() {
    const { nodes, catalog, source, failed } = await this.snapshot();
    if (!this.live) return;
    const root = this.contentEl, e = source.entry;
    const decl = declaration(e), field = decl?.field;
    root.createEl("h2", { text: this.symbolSelection ? "关联符号 · " + e.title : field ? "字段关系 · " + decl.qualified : "源码关系 · " + e.title });
    root.createDiv({ cls: "co-parent-help", text: "来源 · " + e.ref.path + " · " + label(e.ref) + " · " + e.ref.sha.slice(0, 8) });
    if (failed.length) root.createDiv({ text: catalog.warning });
    const graphView = async () => {
      const current = await this.snapshot();
      if (!this.live) return;
      if (!declaration(current.source.entry)) throw Error("声明已变化，请重新选择。");
      new StructureGraphView(
        this.host,
        new StructureGraph(current.nodes, current.catalog),
        current.source,
        this.store,
        async () => (await this.snapshot()).catalog,
        current.catalog.warning,
        graphView
      ).open();
    };
    const form = root.createEl("details");
    form.createEl("summary", { text: "添加或修改关系" });
    const bar = form.createDiv("co-access-bar");
    const kind = bar.createEl("label", { text: "关系" }).createEl("select", { cls: "co-relation-kind" });
    for (const text of relationKinds) {
      const option2 = kind.createEl("option", { text: text === "宏定义" ? "宏定义（兼容旧节点）" : text });
      option2.value = text;
      if (this.symbolSelection && !symbolTarget(text)) option2.hidden = true;
    }
    kind.value = this.symbolSelection?.kind || (e.kind === "call" ? "条件实现" : field ? /\*/.test(e.fieldType || this.inferred || "") ? "指针" : "内嵌" : "依赖");
    const line = bar.createEl("label", { text: "来源行" }).createEl("input", { type: "number", value: String(this.symbolSelection?.line ?? e.ref.start) });
    const help = form.createDiv("co-parent-help");
    const results = form.createDiv();
    const extra = form.createEl("details");
    const footer = form.createDiv("co-relation-footer");
    const selected = footer.createDiv({ cls: "co-relation-selected", attr: { "aria-live": "polite" } });
    const save = footer.createEl("button", { text: "确认保存", cls: "mod-cta" });
    let saving = false;
    const picker = relationPicker(results, source, nodes, kind, (target) => {
      save.disabled = saving || !target;
      selected.textContent = target ? "已选 " + target.entry.title + " · " + target.entry.ref.path + " · " + label(target.entry.ref) : "点选一项目标后保存";
    }, this.inferred);
    const caption = extra.createEl("summary");
    const condition = extra.createEl("label", { text: "适用条件或疑问" }).createEl("input", { type: "text" });
    const proof = extra.createEl("label", { text: "依据永久链接（条件实现须填实际赋值位置）" }).createEl("input", { type: "text" });
    let prior;
    const configure = () => {
      const simple = picker.isType() || !!symbolTarget(kind.value);
      help.hidden = !picker.isType();
      help.textContent = "字段直接保存该类型的值时选「内嵌」，保存指针时选「指针」。";
      caption.textContent = simple ? "补充说明和依据（选填）" : "适用条件与依据";
      extra.open = !simple || !!prior;
    };
    configure();
    if (this.symbolSelection) {
      form.open = true;
      picker.reset(void 0, this.symbolSelection.name);
    }
    kind.onchange = () => {
      const target = picker.target(), required = symbolTarget(kind.value);
      if (!required || target?.entry.kind !== required) picker.reset(void 0, required ? picker.query() : "");
      configure();
    };
    const preview = root.createDiv("co-relation-preview");
    const show = (ref) => {
      this.dispose?.();
      preview.empty();
      this.dispose = renderPreview(preview, ref, this.store);
    };
    extra.createEl("button", { text: "预览依据" }).onclick = () => {
      const ref = parseRef(proof.value.trim());
      if (ref) show(ref);
      else new import_obsidian22.Notice("请填写有效永久链接。");
    };
    save.onclick = async () => {
      const target = picker.target();
      if (!target) return new import_obsidian22.Notice("请选择目标节点。");
      saving = true;
      save.disabled = true;
      try {
        const evidence = parseRef(proof.value.trim()) || void 0;
        if (proof.value.trim() && !evidence) throw Error("依据链接无效。");
        const note2 = condition.value.trim() || (picker.isType() ? field + " 的类型定义" : symbolTarget(kind.value) ? kind.value + " " + target.entry.title : "");
        const input = { kind: kind.value, line: Number(line.value), condition: note2, evidence };
        if (evidence) await this.store.get(evidence).then((lines) => {
          if (lines.length < evidence.end) throw Error("依据超出源码范围。");
        });
        const latest = await this.snapshot(), current = latest.catalog.current(target);
        if (!this.live || picker.target() !== target) return;
        if (symbolTarget(input.kind) && (current.entry.kind !== target.entry.kind || current.entry.title !== target.entry.title))
          throw Error("符号定义已变化，请重新选择。");
        if (declaration(current.entry)?.qualified !== declaration(target.entry)?.qualified)
          throw Error("目标声明已变化，请重新选择。");
        const link = this.index.target(current, source.path);
        if (!link) throw Error("目标链接无法唯一解析。");
        if (this.commit(editRelation(source, prior, { input, target: current, link }))) this.close();
      } catch (err) {
        new import_obsidian22.Notice(String(err));
      } finally {
        saving = false;
        save.disabled = !picker.target();
      }
    };
    if (decl) root.createEl("button", { text: "展开关系图" }).onclick = () => void graphView().catch((e2) => new import_obsidian22.Notice(String(e2)));
    const graph = root.createDiv("co-map-graph");
    const incoming = graph.createDiv("co-map-in"), center = graph.createDiv("co-map-center"), outgoing = graph.createDiv("co-map-out");
    incoming.createEl("h3", { text: "指向本节点" });
    center.createEl("h3", { text: e.title });
    outgoing.createEl("h3", { text: "本节点指向" });
    const rows = relationIndex(nodes, catalog);
    for (const { source: from, record: r, target, error } of rows) {
      const own = from === source;
      if (!own && (error || target !== source)) continue;
      const dest = own ? target : from;
      const confirmed = !error && r.kind !== "待确认";
      if (confirmed) graph.addClass(own ? "co-has-out" : "co-has-in");
      const item = (own ? outgoing : incoming).createDiv(confirmed ? "co-map-edge" : "co-unconfirmed");
      const b = item.createEl("button", { cls: "co-map-node", text: r.kind + " · " + (dest?.entry.title || r.link) });
      b.disabled = !!error;
      const symbol = !!symbolTarget(r.kind) || r.kind === "宏定义";
      b.onclick = () => void this.visit(dest, !own && symbol ? r.line : void 0).then(() => this.close(), (e2) => new import_obsidian22.Notice(String(e2)));
      item.createDiv({ text: error || r.condition + (!sameRevision(from.entry.ref, target.entry.ref) ? " · 跨版本" : "") });
      if (!own && symbol) item.createDiv({ text: from.entry.ref.repo + " · " + from.entry.ref.path + " · " + from.entry.ref.sha.slice(0, 8) });
      if (!error) item.createEl("button", { text: "来源 L" + r.line }).onclick = () => show(fileRange(from.entry.ref, r.line, r.line));
      if (r.evidence) item.createEl("button", { text: "依据 " + label(r.evidence) }).onclick = () => show(r.evidence);
      if (!own) continue;
      item.createEl("button", { text: error ? "修复" : "编辑" }).onclick = () => {
        for (const option2 of kind.options) option2.hidden = false;
        prior = r;
        form.open = true;
        line.value = String(r.line);
        kind.value = r.kind;
        condition.value = symbolTarget(r.kind) && r.condition === r.kind + " " + target?.entry.title ? "" : r.condition;
        proof.value = r.evidence?.url || "";
        picker.reset(target);
        configure();
        picker.focus();
      };
      item.createEl("button", { text: "解除", cls: "co-relation-remove" }).onclick = () => {
        void this.snapshot().then(({ source: fresh }) => {
          if (this.live && this.commit(editRelation(fresh, r))) this.close();
        }).catch((err) => new import_obsidian22.Notice(String(err)));
      };
    }
    const empty2 = !incoming.querySelector("button") && !outgoing.querySelector("button");
    graph.hidden = empty2;
    if (e.kind === "macro" || e.kind === "global") {
      const count = incoming.querySelectorAll(".co-map-node").length;
      incoming.querySelector("h3").textContent = "引用位置 · " + count;
      if (!count) root.createDiv({ cls: "co-parent-help", text: "尚未记录引用。选中使用处的标识符，点「关联符号」。" });
    }
    if (this.symbolSelection) picker.focus();
    if (empty2 || field && !rows.some((r) => r.source === source && (r.record.kind === "指针" || r.record.kind === "内嵌"))) {
      form.open = true;
      if (field) picker.focus();
    }
  }
};

// src/reading-map.ts
var import_obsidian23 = require("obsidian");
var ReadingMap = class extends CodeOutlineModal {
  constructor(host, view, index, current, pick, store, resume) {
    super(host);
    this.host = host;
    this.view = view;
    this.index = index;
    this.current = current;
    this.pick = pick;
    this.store = store;
    this.resume = resume;
    this.live = false;
    this.busy = false;
  }
  onClose() {
    this.dispose?.();
    this.live = false;
    this.contentEl.empty();
  }
  onOpen() {
    this.live = true;
    const root = this.contentEl, path = filePath(this.view), text = this.view.state.doc.toString();
    const scan = scanNote(text), entries = parseScanned(scan), rows = rowsFor(entries);
    const headings = new Map(scan.markers.map((m) => [m.first, m.heading?.title]));
    const counts = blockIdLines(text);
    const nodes = entries.map((entry) => ({ entry, path, duplicateId: (counts.get(entry.id)?.length ?? 0) > 1 }));
    root.addClass("co-modal", "co-reading-map");
    root.createEl("h2", { text: "分析目录 · " + path });
    const tabs = root.createDiv("co-map-tabs");
    const directory = tabs.createEl("button", { text: "本篇目录", type: "button" });
    const tree = tabs.createEl("button", { text: "调用树", cls: "co-tree-tab" });
    const calls = tabs.createEl("button", { text: "调用关系", type: "button" });
    const search = root.createEl("input", { type: "search", attr: { placeholder: "搜索节点、路径和注释", "aria-label": "筛选分析目录" } });
    const status = root.createDiv({ cls: "co-parent-help", attr: { "aria-live": "polite" } });
    const result = root.createDiv("co-map-body");
    const choose = async (n, line, state2) => {
      if (this.busy || !this.live) return;
      this.busy = true;
      try {
        await this.pick(n, line, state2);
        if (this.live) this.close();
      } catch (e) {
        if (this.live) new import_obsidian23.Notice(String(e));
      } finally {
        this.busy = false;
      }
    };
    let generation = 0;
    const toggle2 = (graph) => {
      generation++;
      this.dispose?.();
      tree.setAttribute("aria-pressed", "false");
      directory.setAttribute("aria-pressed", String(!graph));
      calls.setAttribute("aria-pressed", String(graph));
      search.hidden = graph;
      result.empty();
    };
    const render = () => {
      toggle2(false);
      const matches = new Set(searchNodes(nodes, search.value));
      status.textContent = matches.size + " / " + nodes.length + " 个节点";
      let heading3 = "", lastBlock = "";
      for (const [i, row] of rows.entries()) {
        if (row.first) heading3 = headings.get(row.entry.from) || row.entry.title;
        const n = nodes[i];
        if (!matches.has(n)) continue;
        if (lastBlock !== row.block) {
          result.createEl("h3", { text: heading3 });
          lastBlock = row.block;
        }
        const b = result.createEl("button", { type: "button", cls: "co-map-item" });
        b.style.setProperty("--depth", String(Math.min(8, row.depth)));
        b.createSpan({ text: row.ordinal + "  " + row.entry.title });
        b.createSpan({ text: n.duplicateId ? "块 ID 重复" : row.entry.ref.path + " " + label(row.entry.ref) });
        b.disabled = n.duplicateId;
        b.onclick = () => void choose(n);
        if (row.entry.id === this.current?.id) b.setAttribute("aria-current", "location");
      }
    };
    search.oninput = render;
    search.onkeydown = (e) => {
      if (e.key === "Enter" && !e.isComposing) {
        e.preventDefault();
        result.querySelector(".co-map-item:enabled")?.click();
      }
    };
    directory.onclick = () => {
      render();
      search.focus();
    };
    const state = this.resume ?? new TreeState();
    tree.onclick = async () => {
      toggle2(true);
      const token = generation;
      tree.setAttribute("aria-pressed", "true");
      calls.setAttribute("aria-pressed", "false");
      status.textContent = "正在核对调用树…";
      try {
        const snap = await this.index.refresh(this.view);
        if (!this.live || generation !== token) return;
        const catalog = new ReferenceCatalog(this.host, snap.nodes, snap.failed, snap.conflicts);
        if (!state.center && this.current) {
          try {
            const selected = catalog.current({ path, entry: this.current });
            state.center = selected.entry.kind === "function" ? selected : caller(catalog, selected);
          } catch (e) {
            new import_obsidian23.Notice(String(e));
          }
        }
        this.dispose = drawTree(result, status, state, catalog, snap, () => tree.click(), async (branch2, n, l, proof) => {
          try {
            const fresh = await this.index.refresh(this.view);
            if (!this.live || generation !== token) return;
            verifyBranch(new ReferenceCatalog(this.host, fresh.nodes, fresh.failed, fresh.conflicts), branch2);
            if (proof) new ProofModal(this.host, this.store, proof, "赋值依据 · " + proof.path).open();
            else await choose(n, l, state);
          } catch (e) {
            status.textContent = String(e) + " 请刷新并重新选根。";
          }
        });
      } catch (e) {
        status.textContent = String(e);
      }
    };
    calls.onclick = async () => {
      toggle2(true);
      const token = generation;
      status.textContent = "正在核对调用关系…";
      try {
        const snap = await this.index.refresh(this.view);
        if (!this.live || generation !== token) return;
        if (!this.current) throw Error("请先打开包含源码节点的笔记。");
        const catalog = new ReferenceCatalog(this.host, snap.nodes, snap.failed, snap.conflicts);
        const selected = catalog.current({ path, entry: this.current });
        const { incoming, outgoing, candidates } = callEdges(catalog, snap);
        const history = [];
        const draw = (center) => {
          result.empty();
          status.textContent = (snap.failed.length ? snap.failed.length + " 篇读取失败 · " : "") + "点击两侧节点展开调用路径，点击行号核对来源。待确认项单独列出。";
          if (history.length) result.createDiv({ cls: "co-parent-help", text: [...history, center].map((n) => n.entry.title).join(" › ") });
          if (history.length) result.createEl("button", { type: "button", text: "← 返回上一级" }).onclick = () => draw(history.pop());
          const graph = result.createDiv("co-map-graph");
          const card = (box, n, action) => {
            const b = box.createEl("button", { cls: "co-map-node", type: "button" });
            b.createEl("strong", { text: n.entry.title });
            b.createSpan({ text: n.path + " · " + label(n.entry.ref) });
            b.title = n.entry.ref.url;
            b.onclick = action;
            return b;
          };
          const side = (left) => {
            const edges = (left ? incoming : outgoing).get(center) ?? [];
            const col = graph.createDiv(left ? "co-map-in" : "co-map-out");
            col.createEl("h3", { text: (left ? "调用者" : "调用目标") + " · " + edges.length });
            if (edges.length) graph.addClass(left ? "co-has-in" : "co-has-out");
            else col.createDiv({ cls: "co-parent-help", text: "暂无已关联调用" });
            for (const { from, site, to, record } of edges) {
              const n = left ? from : to;
              const item = col.createDiv("co-map-edge");
              const b = card(item, n, () => {
                if (n !== center) {
                  history.push(center);
                  draw(n);
                }
              });
              if (n === center || history.includes(n)) {
                b.disabled = true;
                b.createSpan({ text: n === center ? "递归调用" : "循环路径，已停止" });
              }
              if (record) b.createSpan({ text: record.kind + " · " + record.condition });
              const version = sameRevision(site.entry.ref, to.entry.ref) ? "" : " · 跨版本";
              const link = item.createEl("button", { type: "button", text: (record ? "实现 L" + record.line : "调用 " + label(site.entry.ref)) + version, cls: "co-map-site" });
              link.title = site.path + " · " + site.entry.ref.path;
              link.onclick = () => void choose(site, record?.line);
            }
          };
          side(true);
          const focus = graph.createDiv("co-map-center");
          focus.createEl("h3", { text: "当前节点" });
          card(focus, center, () => void choose(center)).createSpan({ text: "打开阅读" });
          side(false);
          for (const { from, to, site, record } of candidates) {
            if (center !== from && center !== to) continue;
            const version = sameRevision(site.entry.ref, to.entry.ref) ? "" : " · 跨版本";
            result.createEl("button", { cls: "co-map-site", text: "待确认 · " + (center === from ? to : from).entry.title + " · " + record.condition + " · L" + record.line + version }).onclick = () => void choose(site, record.line);
          }
          result.scrollTop = 0;
        };
        draw(selected.entry.kind === "function" ? selected : catalog.owner(selected) ?? selected);
      } catch (e) {
        if (this.live && generation === token) status.textContent = String(e);
      }
    };
    if (this.resume) {
      tree.click();
      return;
    }
    render();
    search.focus();
    result.querySelector("[aria-current]")?.scrollIntoView?.({ block: "nearest" });
  }
};

// src/link-report.ts
var import_obsidian25 = require("obsidian");

// src/note-links.ts
var import_obsidian24 = require("obsidian");
var import_commands = require("@codemirror/commands");
var GroupModal = class extends CodeOutlineModal {
  constructor(app, view, tree, entry) {
    super(app);
    this.view = view;
    this.tree = tree;
    this.entry = entry;
  }
  onOpen() {
    const { contentEl: root, tree, entry, view } = this;
    root.addClass("co-modal");
    root.createEl("h2", { text: "函数版本组 · " + entry.title });
    const select = root.createEl("select");
    select.createEl("option", { text: "独立版本组" }).value = "";
    for (const n of tree.nodes) {
      const e = n.entry;
      if (n.parent || e.kind !== "function" || e.ref.sha === entry.ref.sha || e.ref.repo !== entry.ref.repo) continue;
      select.createEl("option", { text: e.title + " · " + e.ref.sha.slice(0, 8) + " · " + label(e.ref) }).value = e.id;
    }
    root.createDiv({ cls: "co-parent-help", text: "选择同篇笔记中的另一版本。仅修改分组，保留源码位置、块 ID 和引用。" });
    const save = root.createEl("button", { type: "button", cls: "mod-cta", text: "保存分组" });
    save.onclick = () => {
      const other = tree.byId.get(select.value)?.entry;
      const group = other && groupId(other) || allocateId(new Set(tree.byId.keys()));
      if (tree.nodes.some((n) => n.entry.id !== entry.id && groupId(n.entry) === group && n.entry.ref.sha === entry.ref.sha)) {
        new import_obsidian24.Notice("该组已有同一提交的分析。");
        return;
      }
      if (view.state.readOnly || !view.dom.isConnected || view.state.doc.toString() !== tree.text) {
        new import_obsidian24.Notice("笔记已变化");
        return;
      }
      const members2 = other ? [entry, other] : [entry];
      try {
        const changes = members2.map((e) => {
          tree.exportSubtree(e.id);
          const line = view.state.doc.lineAt(e.from);
          const head = line.text.replace(/ <!-- co-group [\w-]+ -->/g, "");
          return { from: line.from, to: line.to, insert: head.replace(/ (\^co-[\w-]+)\s*$/, " <!-- co-group " + group + " --> $1") };
        });
        const next = new OutlineTree(view.state.changes(changes).apply(view.state.doc).toString());
        tree.verifyProtected(next);
        if (next.nodes.length !== tree.nodes.length || members2.some((e) => groupId(next.byId.get(e.id).entry) !== group)) throw Error("分组校验失败");
        view.dispatch({ changes, selection: { anchor: next.byId.get(entry.id).entry.from }, annotations: import_commands.isolateHistory.of("full") });
        this.close();
      } catch (e) {
        new import_obsidian24.Notice(String(e));
      }
    };
  }
  onClose() {
    this.contentEl.empty();
  }
};
function linksIn(text, path, resolve2) {
  return scanLinks(text, path, parseEntries(text)).map((l) => ({
    ...l,
    path: l.file ? resolve2(l.file, path) : path
  }));
}
var LinkReader = class extends CodeOutlineModal {
  constructor(host, service, index, openNode, source, incoming) {
    super(host);
    this.host = host;
    this.service = service;
    this.index = index;
    this.openNode = openNode;
    this.source = source;
    this.incoming = incoming;
    this.live = false;
  }
  onOpen() {
    this.live = true;
    const root = this.contentEl;
    root.addClass("co-modal", "co-link-reader");
    root.createEl("h2", { text: this.incoming ? "引用笔记 · " + this.incoming.entry.title : "本篇引用流程" });
    const body = root.createDiv({ text: "正在读取笔记…" });
    void this.render(body).catch((e) => body.textContent = String(e));
  }
  async render(body) {
    const { source, service, incoming, host } = this;
    const path = source ? filePath(source) : "";
    const notes2 = await service.snapshot();
    if (!this.live) return;
    body.empty();
    if (incoming) {
      for (const [from, text] of notes2) {
        const links = linksIn(text, from, service.resolve).filter((l) => l.id === incoming.entry.id && l.path === incoming.path);
        for (const l of links) {
          const b = body.createEl("button", { text: l.kind + " · " + from + " · L" + l.line });
          b.onclick = () => {
            void host.workspace.openLinkText(from, incoming.path, true, { eState: { line: l.line } });
            this.close();
          };
        }
      }
      if (!body.childElementCount) body.textContent = "尚无笔记引用该节点。";
      return;
    }
    if (!source || !notes2.has(path)) throw Error("原笔记已关闭。");
    const original = notes2.get(path);
    const ids2 = /* @__PURE__ */ new Map();
    const trees = /* @__PURE__ */ new Map();
    const show = (parent, file, id, seen) => {
      const key3 = file + "#" + id;
      if (seen.has(key3)) {
        parent.createDiv({ text: "循环引用 · " + key3 });
        return true;
      }
      if (!notes2.has(file)) return false;
      if (!ids2.has(file)) ids2.set(file, blockIdLines(notes2.get(file)));
      const rows = ids2.get(file).get(id);
      if (rows && rows.length > 1) {
        parent.createDiv({ text: duplicateMessage(file, id, rows) });
        return false;
      }
      if (!trees.has(file)) trees.set(file, new OutlineTree(notes2.get(file)));
      const tree = trees.get(file), n = tree.byId.get(id);
      if (!n) return false;
      const e = n.entry, details = parent.createEl("details");
      details.createEl("summary", { text: e.title + "  " + e.note });
      details.createDiv({ cls: "co-parent-help", text: file + " · " + e.ref.sha.slice(0, 8) + " · " + label(e.ref) });
      const open = details.createEl("button", { text: "打开原分析" });
      open.onclick = () => void this.openNode({ path: file, entry: e }).then(() => this.close(), (e2) => new import_obsidian24.Notice(String(e2)));
      details.ontoggle = () => {
        if (!details.open || details.dataset.ready) return;
        details.dataset.ready = "1";
        if (e.detail) details.createDiv({ cls: "co-link-detail", text: e.detail });
        for (const [line, note2] of e.lineNotes) details.createDiv({ text: "L" + line + " · " + note2 });
        const chain = /* @__PURE__ */ new Set([...seen, key3]);
        for (const child of tree.nodes.slice(n.index + 1, n.index + n.count + 1))
          if (child.parent === n) show(details, file, child.entry.id, chain);
        if (e.target) {
          const target = targetParts(e.target);
          const dest = target?.file ? service.resolve(target.file, file) : file;
          if (!target || !dest || !show(details, dest, target.id, chain)) details.createDiv({ text: "调用目标失效，请在原分析中重新关联。" });
        }
      };
      return true;
    };
    const lines = original.split("\n");
    for (const l of linksIn(original, path, service.resolve)) {
      const row = body.createDiv({ cls: "co-link-item" });
      const context = lines[l.line - 1];
      row.createDiv({ cls: "co-parent-help", text: "L" + l.line + " · " + context.replace(/!?\[\[[^\]]+\]\]/g, "").trim() });
      if (l.path && show(row, l.path, l.id, /* @__PURE__ */ new Set())) continue;
      if (l.kind === "字段") {
        row.createDiv({ text: "请在来源节点的「关联字段」中修复。" });
        continue;
      }
      const fix = row.createEl("button", { text: "修复失效引用 · " + l.link });
      fix.onclick = () => repairLink(host, this.index, source, original, l, () => this.close(), l.kind === "调用点");
    }
    if (!body.childElementCount) body.textContent = "本篇暂无源码块引用。可在节点右键菜单复制引用。";
  }
  onClose() {
    this.live = false;
    this.contentEl.empty();
  }
};
function repairLink(host, index, source, original, l, done, definition2 = false) {
  const path = filePath(source);
  new IndexModal(host, "选择新的引用目标", () => index.refresh(source), async (node) => {
    const snapshot = await index.refresh(source);
    const current = new ReferenceCatalog(host, snapshot.nodes, snapshot.failed).current(node);
    if (definition2 && !definitionNode(current.entry)) throw Error("目标已不再是函数定义，请重新选择。");
    if (!source.dom.isConnected || source.state.readOnly || source.state.doc.toString() !== original || filePath(source) !== path)
      throw Error("原文已变化，请重新打开。");
    const target = index.target(current, path);
    if (!target) throw Error("无法确认引用位置。");
    const insert = "[[" + target + l.alias + "]]";
    if (!snapshot.links?.some((r) => r.source === path && r.from === l.from && r.to === l.to && r.alias === l.alias))
      throw Error("原引用位置已变化，请重新打开。");
    const next = new OutlineTree(original.slice(0, l.from) + insert + original.slice(l.to));
    new OutlineTree(original).verifyProtected(next);
    if (next.nodes.some((n) => n.entry.unsafeMetadata)) throw Error("大纲格式不安全，请手动修复。");
    source.dispatch({ changes: { from: l.from, to: l.to, insert }, annotations: import_commands.isolateHistory.of("full") });
    done();
  }, "", definition2).open();
}

// src/link-report.ts
function linkLocation(app, root, l) {
  const b = root.createEl("button", {
    type: "button",
    cls: "co-link-location",
    text: l.source + " · L" + l.line + " · " + l.kind + " · " + (l.node?.entry.title || l.link)
  });
  b.onclick = () => {
    const file = app.vault.getFileByPath(l.source);
    if (!file) {
      new import_obsidian25.Notice("笔记已移动，请重新检查。");
      return;
    }
    void app.workspace.getLeaf("tab").openFile(file, { active: true, eState: { line: l.line - 1 } }).catch((e) => new import_obsidian25.Notice(String(e)));
  };
  return b;
}
var BrokenLinksModal = class extends CodeOutlineModal {
  constructor(host, index, refresh, file) {
    super(host);
    this.host = host;
    this.index = index;
    this.refresh = refresh;
    this.file = file;
    this.token = 0;
  }
  onOpen() {
    this.contentEl.addClass("co-modal", "co-broken-links");
    this.contentEl.createEl("h2", { text: "失效引用" });
    const body = this.contentEl.createDiv("co-index-results");
    this.contentEl.createEl("button", { text: "重新检查" }).onclick = () => void this.load(body);
    void this.load(body);
  }
  async load(body) {
    const token = ++this.token;
    body.textContent = "正在读取索引…";
    try {
      const snap = await this.index.refresh();
      if (this.token !== token) return;
      body.empty();
      if (snap.failed.length) body.createDiv({ text: "检查不完整 · " + snap.failed.join("、") + " 读取失败" });
      const broken = snap.links?.filter((l) => l.error && (!this.file || l.source === this.file)) || [];
      body.createDiv({ text: broken.length + " 处失效或待核对" });
      for (const l of broken) {
        const row = body.createDiv("co-index-result-row");
        const go = linkLocation(this.host, row, l);
        go.addEventListener("click", () => this.close());
        row.createSpan({ text: l.error });
        if (l.error === "读取失败") continue;
        if (l.kind === "字段") {
          row.createSpan({ text: "在来源节点的「关联字段」中修复" });
          continue;
        }
        row.createEl("button", { text: "修复" }).onclick = async () => {
          try {
            const f = this.host.vault.getFileByPath(l.source);
            if (!f) throw Error("笔记已移动，请重新检查。");
            const view = await editorForFile(this.host, f);
            const original = view.state.doc.toString();
            if (token !== this.token) return;
            const latest = await this.index.refresh(view);
            if (token !== this.token) return;
            const match = latest.links?.find((n) => n.source === l.source && n.from === l.from && n.link === l.link && n.alias === l.alias && n.kind === l.kind && n.error === l.error);
            if (!match || original !== view.state.doc.toString()) throw Error("引用已变化，请重新检查。");
            repairLink(this.host, this.index, view, original, match, () => {
              this.refresh();
              if (token === this.token) void this.load(body);
            }, l.kind === "调用点");
          } catch (e) {
            new import_obsidian25.Notice(String(e));
          }
        };
      }
    } catch (e) {
      if (token === this.token) body.textContent = String(e);
    }
  }
  onClose() {
    this.token++;
    this.contentEl.empty();
  }
};

// src/lifecycle.ts
var categories = ["源码推断", "实测", "待验证"];
function pinAccess({ source, target, access: a3 }) {
  return { source: source.entry.ref.url, line: a3.line, qualified: a3.qualified, declaration: target.entry.ref.url, operation: a3.operation, object: a3.object };
}
function matchLife(record, rows) {
  const matched = rows.filter((r) => {
    if (r.error || !r.target || r.source.duplicateId || r.source.entry.unsafeMetadata) return false;
    const pin3 = pinAccess(r);
    return Object.keys(pin3).every((k) => record[k] === pin3[k]);
  });
  return matched.length === 1 ? matched[0] : void 0;
}
function validate(rows) {
  const seen = /* @__PURE__ */ new Set();
  for (const r of rows) {
    if (!r || Object.keys(r).length !== 11 || ![r.alias, r.object, r.before, r.after, r.trigger, r.qualified].every((s) => typeof s === "string" && s.length <= 256 && !/[\r\n\0]|(?:^|\s)(?:\/|~\/|[a-z]:[\\/])/i.test(s)) || !r.alias.trim() || !r.qualified || !operations.includes(r.operation) || !categories.includes(r.category) || typeof r.source !== "string" || typeof r.declaration !== "string" || parseRef(r.source)?.url !== r.source || parseRef(r.declaration)?.url !== r.declaration || !Number.isSafeInteger(r.line) || r.line < 1)
      throw Error("对象记录无效，请填写别名和简短的单行说明，勿写入本机路径。");
    const key3 = JSON.stringify([r.source, r.line, r.qualified, r.declaration, r.operation, r.object]);
    if (seen.has(key3)) throw Error("同一步的访问记录重复，请重新选择。");
    seen.add(key3);
  }
}
function encodeLife(records) {
  validate(records);
  return records.map((r) => "<!-- co-life v=1 " + encodeURIComponent(JSON.stringify(r)).replaceAll("-", "%2D") + " -->").join("\n");
}
function readLife(text) {
  const lines = text.split("\n"), records = [];
  let count = 0, error = "";
  while (/^<!-- co-life\b/.test(lines[count] ?? "")) {
    const m = /^<!-- co-life v=1 (\S+) -->$/.exec(lines[count++]);
    try {
      if (!m) throw Error();
      const json = decodeURIComponent(m[1]);
      if (encodeURIComponent(json).replaceAll("-", "%2D") !== m[1]) throw Error();
      records.push(JSON.parse(json));
    } catch {
      error = "对象标记损坏或版本未知，仅可读取。";
    }
  }
  try {
    validate(records);
  } catch {
    error = "对象记录重复或损坏，仅可读取。";
  }
  return { raw: lines.slice(0, count).join("\n"), records: error ? [] : records, markdown: lines.slice(count).join("\n"), error };
}
function lifeProblem(record, node, rows) {
  if (node.entry.ref.url !== record.source) {
    return node.entry.ref.sha !== parseRef(record.source)?.sha ? "来源提交已变化" : "来源位置已改绑";
  }
  if (matchLife(record, rows)) return "";
  const matches = rows.filter((row) => matchLife(record, [row]));
  if (matches.length > 1) return "访问匹配不唯一";
  const related = rows.filter((r) => r.access.line === record.line && r.access.qualified === record.qualified);
  if (related.length === 1 && related[0].error) return related[0].error;
  return rows.length ? "访问或声明证据已变化" : "访问记录不存在";
}

// src/reference-format.ts
var inline = "<!-- co-ref inline v=1 -->";
var start = "<!-- co-ref card v=1 -->";
var flow = "<!-- co-ref flow v=1 -->";
var end = "<!-- /co-ref -->";
function referenceLink(node, target) {
  const native = blockLink(node.path, node.entry);
  return target ? "[[" + target + native.slice(native.indexOf("|")) : native;
}
function cardText(node, target) {
  return referenceLink(node, target) + inline;
}
function flowText(steps) {
  if (!steps.length) throw Error("请先选择摘录节点。");
  return [flow, ...steps.map(({ node, depth, target }) => "  ".repeat(depth) + "- " + referenceLink(node, target)), end].join("\n");
}
function flowContextChange(text, block, index, value, records) {
  const link = index === null ? void 0 : block.links[index];
  if (block.kind !== "flow" || index !== null && !link) throw Error("无法定位流程步骤。");
  const owner = link ?? block;
  const from = link?.to ?? block.from + flow.length, to = owner.context?.to ?? from;
  const eol = text.startsWith("\r\n", from) ? "\r\n" : "\n";
  const indent = "  ".repeat((link?.depth ?? 0) + 1);
  const markdown = value.trim() ? value.replace(/\r\n?/g, "\n") : "";
  const life = link?.context?.life;
  if (life?.error) throw Error(life.error);
  const raw = records ? encodeLife(records) : life?.raw ?? "";
  const combined = [raw, markdown].filter(Boolean).join("\n");
  const insert = combined ? combined.split("\n").map((line, i) => eol + (!link && !i ? "- " : indent) + ">" + (line ? " " + line : "")).join("") : "";
  const next = text.slice(0, from) + insert + text.slice(to);
  const parsed = parseReferences(next).find((r) => r.from === block.from && r.kind === "flow");
  const saved = index === null ? parsed?.context : parsed?.links[index]?.context;
  if (!parsed || (saved?.life?.raw ?? "") !== raw || parsed.to !== block.to + insert.length - (to - from) || (saved?.markdown ?? "") !== markdown || parsed.links.length !== block.links.length || parsed.links.some((l, i) => l.link !== block.links[i].link))
    throw Error("注解影响了流程结构，请检查代码围栏或 HTML 注释是否闭合。");
  return { from, to, insert };
}
function parseReferences(text) {
  if (!text.includes(start) && !text.includes(flow) && !text.includes(inline)) return [];
  const skip = literalLines(text.replace(/\r\n/g, "\n"));
  const probe = text.replace(/^<!-- \/?co-ref(?: [^>\r\n]*)? -->$/gm, (s) => "[[x]]".padEnd(s.length));
  const visible = new Map(wikiLinks(probe).map((l) => [l.from, l]));
  const result = [];
  let offset = 0, nested = 0, open;
  for (const [i, raw] of text.split("\n").entries()) {
    const from = offset, line = raw.replace(/\r$/, "");
    offset += raw.length + 1;
    if (skip.has(i)) {
      open = void 0;
      continue;
    }
    if (visible.has(from) && /^<!-- co-ref\b.* -->$/.test(line)) {
      open = !nested && (line === start || line === flow) ? { kind: line === start ? "card" : "flow", from, to: 0, lineStart: i, lineEnd: 0, links: [] } : void 0;
      nested++;
    } else if (line === end && visible.has(from)) {
      if (nested) nested--;
      if (open && open.links.length && (open.kind === "flow" || open.links.length === 1)) result.push({ ...open, lineEnd: i, to: from + line.length });
      open = void 0;
    } else if (open) {
      if (open.kind === "flow") {
        const step = open.links.at(-1), owner = step ?? open;
        const prefix4 = (!step && !owner.context ? "- " : "  ".repeat((step?.depth ?? 0) + 1)) + ">";
        if (line === prefix4 || line.startsWith(prefix4 + " ")) {
          const prior = owner.context ? owner.context.markdown + "\n" : "";
          owner.context = { markdown: prior + line.slice(prefix4.length + 1), to: from + line.length };
          continue;
        }
      }
      const prefix3 = open.kind === "flow" ? /^(?: {2})*- /.exec(line)?.[0] : "";
      if (prefix3 === void 0) {
        open = void 0;
        continue;
      }
      const depth = prefix3 ? prefix3.length / 2 - 1 : 0;
      if (depth > (open.links.at(-1)?.depth ?? -1) + 1) {
        open = void 0;
        continue;
      }
      const link = visible.get(from + prefix3.length);
      if (!link || link.to !== from + line.length || !targetParts(link.link)) open = void 0;
      else open.links.push({ ...link, depth });
    } else if (!nested && line.includes(inline)) {
      for (const match of line.matchAll(/\[\[/g)) {
        const at2 = from + match.index, link = visible.get(at2);
        if (!link || text[at2 - 1] === "!" || !targetParts(link.link) || !text.startsWith(inline, link.to)) continue;
        result.push({ kind: "inline", from: at2, to: link.to + inline.length, lineStart: i, lineEnd: i, links: [{ ...link, depth: 0 }] });
      }
    }
  }
  for (const block of result) for (const { context } of block.links) {
    if (!context?.markdown.startsWith("<!-- co-life")) continue;
    const life = readLife(context.markdown);
    if (life.raw) {
      context.life = life;
      context.markdown = life.markdown;
    }
  }
  return result;
}

// src/reference-boundary.ts
function inProse(text, pos) {
  const tree = new OutlineTree(text);
  return !tree.blocked(pos) && !literalLines(text).has(text.slice(0, pos).split("\n").length - 1) && !tree.nodes.some(({ entry: e }) => e.from <= pos && pos <= e.to) && !parseReferences(text).some((r) => r.kind === "inline" ? r.from < pos && pos < r.to : r.from <= pos && pos <= r.to);
}
function verifyOutlines(text, next, from, before = new OutlineTree(text)) {
  const after = new OutlineTree(next);
  before.verifyProtected(after);
  const shifted = (pos) => pos === void 0 || pos < from ? pos : pos + next.length - text.length;
  if (before.markers.length !== after.markers.length || before.markers.some((m, i) => {
    const nextMarker = after.markers[i];
    return shifted(m.from) !== nextMarker.from || shifted(m.heading?.from) !== nextMarker.heading?.from || shifted(m.first) !== nextMarker.first;
  })) throw Error("此处会影响大纲标题或格式标记，请换一个正文位置。");
  if (before.nodes.length !== after.nodes.length || before.nodes.some(({ entry: e, parent }, i) => {
    const n = after.nodes[i];
    return parent?.entry.id !== n.parent?.entry.id || text.slice(e.from, e.to) !== next.slice(n.entry.from, n.entry.to);
  })) throw Error("此处会影响大纲，请换一个正文位置。");
}
function verifyLinkInsert(text, pos, insert) {
  if (!inProse(text, pos)) throw Error("请在大纲外的普通正文中插入。");
  const next = text.slice(0, pos) + insert + text.slice(pos);
  verifyOutlines(text, next, pos);
  return next;
}

// src/excerpt-modal.ts
var import_obsidian26 = require("obsidian");

// src/reference-canvas.ts
function noteReferences(text, from, to) {
  const skip = literalLines(text), entries = parseEntries(text);
  const result = [];
  const contexts = parseReferences(text).flatMap((block) => {
    const spans = block.context ? [{ from: block.from, to: block.context.to }] : [];
    for (const link of block.links) if (link.context) spans.push({ from: link.to, to: link.context.to });
    return spans;
  });
  let line = 0, offset = 0, entry = 0, context = 0;
  for (const l of wikiLinks(text)) {
    if (l.from < from || l.to > to || text[l.from - 1] === "!" || !targetParts(l.link)) continue;
    while (contexts[context]?.to <= l.from) context++;
    if (contexts[context]?.from <= l.from) continue;
    while (offset < l.from) if (text[offset++] === "\n") line++;
    while (entry < entries.length && entries[entry].to <= l.from) entry++;
    if (skip.has(line) || entries[entry]?.from <= l.from) continue;
    result.push(l.link);
  }
  return result;
}
function canvasData(catalog, selected) {
  if (!selected.length) throw Error("请先选择节点。");
  const steps = selected.map((n) => catalog.current(n));
  const nodes = [], edges = [];
  const id = (i) => i.toString(16).padStart(16, "0");
  for (const [i, node] of steps.entries()) {
    const e = node.entry, parent = i - 1;
    const location3 = e.ref.path + " " + label(e.ref) + " · " + e.ref.sha.slice(0, 8);
    const safe = location3.replace(/([\\[\]])/g, "\\$1");
    nodes.push({
      id: id(i + 1),
      type: "text",
      x: 0,
      y: 0,
      width: 340,
      height: 112 + Math.min(4, Math.floor(e.title.length / 28) + Math.floor(location3.length / 36)) * 24,
      text: blockLink(node.path, e) + "\n\n[" + safe + "](" + e.ref.url + ")",
      color: e.kind === "call" ? "4" : e.kind === "flow" ? "2" : e.kind === "function" ? "6" : "5"
    });
    if (parent < 0) continue;
    const prior = steps[parent];
    const direct = sameRevision(prior.entry.ref, e.ref) && catalog.definition(prior) === node;
    const description = relation2(catalog, prior, node, i);
    edges.push({
      id: id(steps.length + i),
      fromNode: nodes[parent].id,
      toNode: nodes[i].id,
      fromSide: "bottom",
      toSide: "top",
      fromEnd: "none",
      toEnd: direct ? "arrow" : "none",
      label: description.startsWith("按本文顺序") ? "讲解顺序" : description
    });
  }
  let y = 0;
  for (const box of nodes) {
    box.y = y;
    y += box.height + 100;
  }
  return { nodes, edges };
}
function extendCanvas(raw, flow2) {
  const data = JSON.parse(raw);
  if (!Array.isArray(data?.nodes) || !Array.isArray(data.edges)) throw Error("白板格式无法识别。");
  const used = /* @__PURE__ */ new Set(), mapping = /* @__PURE__ */ new Map(), added = /* @__PURE__ */ new Set();
  const available = /* @__PURE__ */ new Map();
  let bottom = 0, serial = 0;
  const key3 = (n) => {
    if (n.type !== "text" || typeof n.text !== "string") return;
    const link = wikiLinks(n.text)[0]?.link;
    const url = n.text.match(/\]\(((?:https:\/\/github\.com\/|co-git:\/\/)[^\s)]+#L\d+(?:-L\d+)?)\)/)?.[1];
    if (link && url) return JSON.stringify([link, url]);
  };
  for (const item of [...data.nodes, ...data.edges]) {
    if (typeof item?.id !== "string" || used.has(item.id)) throw Error("白板 ID 无效或重复。");
    used.add(item.id);
  }
  for (const n of data.nodes) {
    if (![n.x, n.y, n.width, n.height].every(Number.isFinite)) throw Error("白板坐标无效。");
    bottom = Math.max(bottom, n.y + n.height);
    const id = key3(n);
    if (!id) continue;
    if (!available.has(id)) available.set(id, []);
    available.get(id).push(n.id);
  }
  const allocate = () => {
    let id;
    do {
      id = (++serial).toString(16).padStart(16, "0");
    } while (used.has(id));
    used.add(id);
    return id;
  };
  for (const n of flow2.nodes) {
    const k = key3(n);
    if (!k) throw Error("无法识别源码卡片。");
    const previous = available.get(k)?.shift();
    if (previous) {
      mapping.set(n.id, previous);
      continue;
    }
    const id = allocate();
    mapping.set(n.id, id);
    added.add(id);
    const y = bottom + 100;
    data.nodes.push({ ...n, id, y });
    bottom = y + n.height;
  }
  const count = data.edges.length;
  for (const edge of flow2.edges) {
    const fromNode = mapping.get(edge.fromNode), toNode = mapping.get(edge.toNode);
    if (!fromNode || !toNode) throw Error("白板连线缺少端点。");
    if (added.has(fromNode) || added.has(toNode)) data.edges.push({ ...edge, id: allocate(), fromNode, toNode });
  }
  return { text: added.size ? JSON.stringify(data, null, 2) : raw, nodes: added.size, edges: data.edges.length - count };
}

// src/excerpt-modal.ts
function outputPath(app, source, format) {
  const canvas = format === "canvas";
  const name2 = source.replace(/\.md$/i, "") + (canvas ? " - 源码流程图" : " - 流程总结");
  const ext = canvas ? ".canvas" : ".md";
  let path = name2 + ext;
  for (let i = 2; app.vault.getAbstractFileByPath?.(path); i++) path = name2 + " " + i + ext;
  return path;
}
async function saveExcerptFile(app, path, content) {
  const canvas = path.endsWith(".canvas");
  const file = await app.vault.create(path, content);
  return async () => {
    try {
      await app.workspace.getLeaf("tab").openFile(file, { active: true });
    } catch {
      new import_obsidian26.Notice("已保存 " + path + (canvas ? "，请启用 Obsidian 白板核心插件后打开。" : "，请在文件列表中打开。"), 9e3);
    }
  };
}
var ExcerptModal = class extends CodeOutlineModal {
  constructor(host, session, load, done, options) {
    super(host);
    this.host = host;
    this.session = session;
    this.load = load;
    this.done = done;
    this.options = options;
    this.live = false;
    this.busy = false;
    this.generation = 0;
    this.shouldRestoreSelection = false;
  }
  onOpen() {
    this.live = true;
    this.contentEl.addClass("co-modal", "co-excerpt-modal");
    if (this.session instanceof ExcerptBasket) this.unsubscribe = this.session.subscribe(() => void this.render());
    else void this.render();
  }
  onClose() {
    this.live = false;
    this.unsubscribe?.();
    this.picker?.close();
    this.contentEl.empty();
    this.done();
  }
  confirm(message2, action, run) {
    const root = this.contentEl;
    root.querySelector(".co-basket-confirm")?.remove();
    const panel = root.createDiv("co-basket-confirm");
    panel.createDiv({ text: message2 });
    const buttons = panel.createDiv("co-ref-actions");
    const cancel = buttons.createEl("button", { text: "取消" });
    cancel.onclick = () => panel.remove();
    buttons.createEl("button", { text: action }).onclick = run;
    cancel.focus();
    return panel;
  }
  repair(i, session, index, valid2) {
    const revision2 = session.revision;
    const refresh = () => index.refresh();
    this.picker = new IndexModal(this.host, "选择替代节点", refresh, async (node) => {
      const catalog = await this.load();
      if (!valid2()) return;
      const candidate = session.replacement(i, node, catalog);
      const original = session.review(catalog)[i].item;
      const describe = (item) => (item.lastTitle || item.node.id) + " · " + item.node.path + " · " + item.node.url;
      const drop = original.via && !candidate.via;
      const panel = this.confirm("第 " + (i + 1) + " 步，从 " + describe(original) + " 改为 " + describe(candidate) + (drop ? "。原调用上下文不再适用，将改为直接选择。" : "。"), "确认替换", () => {
        if (!valid2()) return;
        this.busy = true;
        void this.load().then((latest) => {
          if (!this.live || session.revision !== revision2 || !this.contentEl.contains(panel)) return;
          const checked = session.replacement(i, node, latest);
          if (JSON.stringify(checked) !== JSON.stringify(candidate)) throw Error("来源已变化，请重新选择。");
          session.replace(i, checked);
        }).catch((e) => new import_obsidian26.Notice(String(e))).finally(() => {
          this.busy = false;
        });
      });
    });
    this.picker.open();
  }
  async render() {
    const root = this.contentEl, session = this.session, token = ++this.generation;
    const basket = session instanceof ExcerptBasket ? session : void 0;
    const options = "index" in this.options ? this.options : void 0;
    const revision2 = session.revision;
    const live = () => this.live && token === this.generation && revision2 === session.revision;
    const valid2 = () => live() && !this.busy;
    const catalog = await this.load().catch((e) => {
      if (live()) new import_obsidian26.Notice(String(e));
    });
    if (!live()) return;
    if (!catalog) {
      root.empty();
      root.createEl("button", { text: "读取失败，重新加载" }).onclick = () => void this.render();
      return;
    }
    const scroll = root.querySelector(".co-excerpt-list")?.scrollTop ?? 0;
    root.empty();
    const rows = session.review(catalog);
    root.createEl("h2", { text: (basket ? "摘录篮" : "白板流程图") + " · " + rows.length + " 步" });
    if (basket?.warning) {
      const warning = root.createDiv({ cls: "co-basket-warning", text: basket.warning });
      if (basket.locked) warning.createEl("button", { text: "重置草稿" }).onclick = () => this.confirm("重置后将丢弃无法读取的草稿。", "确认重置", () => {
        if (valid2()) basket.clear();
      });
      else if (basket.conflict) {
        const old = basket.conflict.items;
        if (old) warning.createEl("button", { text: "恢复本机草稿" }).onclick = () => this.confirm("恢复本机的 " + old.length + " 步，将丢弃本次的 " + rows.length + " 步。", "确认恢复", () => {
          if (valid2()) basket.save("restore");
        });
        warning.createEl("button", { text: "覆盖本机草稿" }).onclick = () => this.confirm("用本次的 " + rows.length + " 步覆盖本机旧草稿，旧数据将丢失。", "确认覆盖", () => {
          if (valid2()) basket.save("overwrite");
        });
      } else warning.createEl("button", { text: "重试保存" }).onclick = () => {
        if (valid2()) basket.save();
      };
    }
    root.createDiv({ cls: "co-parent-help", text: !basket ? "将新建独立白板，可拖动节点和编辑连线。箭头表示已确认的直接调用。" : !rows.length ? "在流程或阅读窗口点「选择步骤」，勾选要保留的节点。" : "按勾选顺序整理，输出后仍保留。" + (rows.some((r) => r.item.via) ? "如需在总结里保留调用位置，请一并勾选调用点。" : "") });
    const list = root.createDiv("co-excerpt-list");
    const change = (fn2) => {
      if (valid2()) {
        fn2();
        if (!basket) void this.render();
      }
    };
    for (const [i, { node, item, depth, label: relation3, context, error }] of rows.entries()) {
      const row = list.createDiv("co-excerpt-row");
      row.style.setProperty("--step-depth", String(Math.min(4, depth)));
      const heading3 = row.createDiv("co-ref-actions");
      heading3.createEl("strong", { text: i + 1 + ". " + (node?.entry.title || item.lastTitle || item.node.id) });
      for (const [text, by] of [["上移", -1], ["下移", 1], ["移除", 0]]) {
        const b = heading3.createEl("button", { type: "button", text, attr: { "aria-label": text + "第 " + (i + 1) + " 步" } });
        b.disabled = i + by < 0 || i + by >= rows.length;
        b.onclick = () => change(() => {
          this.focusStep = { index: by ? i + by : Math.min(i, rows.length - 2), action: text };
          if (by) session.move(i, by);
          else session.remove(i);
        });
      }
      if (error && basket && options) {
        const repair = heading3.createEl("button", { text: "重新选择", attr: { "aria-label": "重新选择第 " + (i + 1) + " 步" } });
        repair.onclick = () => {
          if (valid2()) this.repair(i, basket, options.index, valid2);
        };
        if (options.focus === item) this.focusStep = { index: i, action: "重新选择" };
      }
      if (node?.entry.note) row.createDiv({ cls: "co-excerpt-note", text: node.entry.note });
      row.createDiv({ cls: "co-ref-relation" + (error ? " is-error" : ""), text: relation3 });
      if (context) row.createDiv({ text: context });
      if (item.via) {
        const call = item.via.call;
        row.createDiv({ cls: "co-basket-via", text: "经 " + call.path + " · L" + parseRef(call.url).start + " 进入" });
      }
      const ref = parseRef(item.node.url);
      row.createDiv({ cls: "co-parent-help", text: [item.node.path, ref.path, label(ref), ref.sha.slice(0, 8)].join(" · ") });
    }
    list.scrollTop = scroll;
    if (options) options.focus = void 0;
    if (this.focusStep) {
      const { index, action } = this.focusStep;
      this.focusStep = void 0;
      const selected = list.children[index];
      const button5 = selected?.querySelector('button[aria-label^="' + action + '"]:enabled') ?? selected?.querySelector("button:enabled");
      button5?.focus({ preventScroll: true });
      button5?.scrollIntoView?.({ block: "nearest" });
    }
    const source = "path" in this.options ? this.options.path : rows[0]?.item.node.path;
    const paths = source ? { summary: outputPath(this.host, source, "summary"), canvas: outputPath(this.host, source, "canvas") } : void 0;
    const blocked = !rows.length || rows.some((r) => r.error);
    if (paths) {
      const hints = root.createDiv("co-basket-target");
      if (options) {
        hints.createDiv({ text: options.target.hint });
        hints.createDiv({ text: "新建总结 · " + paths.summary });
      }
      hints.createDiv({ text: "生成白板 · " + paths.canvas });
    }
    const actions = root.createDiv("co-ref-actions");
    const buttons = [];
    const boards = this.host.vault.getFiles?.().filter((f) => f.extension === "canvas") || [];
    let picked;
    const isOpen = (path) => this.host.workspace.getLeavesOfType("canvas").some((leaf) => leaf.view.getState?.().file === path || leaf.getViewState?.().state?.file === path);
    const submit = async (format, approved) => {
      if (!valid2() || blocked || !source || !paths) return;
      this.busy = true;
      for (const button5 of buttons) button5.disabled = true;
      try {
        const snapshot = await this.load(), current = session.review(snapshot);
        if (!live()) return;
        if (current.length !== rows.length || current.some((r, i) => r.error || r.depth !== rows[i].depth || r.label !== rows[i].label || r.context !== rows[i].context || r.node?.entry.title !== rows[i].node?.entry.title || r.node?.entry.note !== rows[i].node?.entry.note)) {
          new import_obsidian26.Notice("节点或调用关系已变化，请核对摘录。");
          await this.render();
          return;
        }
        const steps = current.map((r) => ({ node: r.node, depth: r.depth }));
        if (format === "insert") {
          if (!options?.target.insert) return;
          options.target.insert(options.index, steps);
          this.close();
          options.target.view?.focus();
        } else if (format === "append") {
          const path = picked;
          const file = path && this.host.vault.getFileByPath(path);
          if (!path || !file || file.extension !== "canvas" || file.path !== path) throw Error("请选择已有白板。");
          if (isOpen(path)) throw Error("请先保存并关闭待更新的白板。");
          const before = await this.host.vault.read(file);
          if (!live() || picked !== path) return;
          const merged = extendCanvas(before, canvasData(snapshot, steps.map((r) => r.node)));
          if (!approved) {
            if (!merged.nodes) {
              new import_obsidian26.Notice("白板已包含全部步骤，文件未改动。");
              return;
            }
            const panel = this.confirm("向 " + path + " 追加 " + merged.nodes + " 张卡片、" + merged.edges + " 条连线。保留原有文字、位置和连线，不删除旧步骤。", "确认追加", () => {
              if (!valid2() || picked !== path || !root.contains(panel)) return;
              panel.remove();
              void submit("append", { path, before, after: merged.text });
            });
            return;
          }
          if (path !== approved.path || before !== approved.before || merged.text !== approved.after)
            throw Error("白板或来源已变化，请重新预览。");
          await this.host.vault.process(file, (raw) => {
            if (!live() || picked !== path || file.path !== path || raw !== before || isOpen(path))
              throw Error("白板已打开或内容有变化，请重新预览。");
            return merged.text;
          });
          new import_obsidian26.Notice("已追加 " + merged.nodes + " 张卡片 · " + path);
          if (this.live) this.close();
        } else if (format === "copy") {
          await navigator.clipboard.writeText(flowText(steps));
          if (this.live) {
            new import_obsidian26.Notice("已复制摘录，请粘贴到专题笔记空行。");
            this.close();
          }
        } else {
          if (paths[format] !== outputPath(this.host, source, format)) {
            new import_obsidian26.Notice("目标文件已存在，请核对新路径。");
            await this.render();
            return;
          }
          const content = format === "canvas" ? JSON.stringify(canvasData(snapshot, steps.map((r) => r.node)), null, 2) : flowText(steps) + "\n\n";
          const open = await saveExcerptFile(this.host, paths[format], content);
          if (this.live) {
            this.close();
            options?.finishReader();
          }
          await open();
        }
      } catch (e) {
        const error = { append: "未能追加白板", canvas: "未能创建白板", summary: "未能新建总结笔记", copy: "未能复制", insert: "未能插入" };
        if (this.live) new import_obsidian26.Notice(error[format] + "，已保留选择。" + String(e));
      } finally {
        this.busy = false;
        for (const button5 of buttons) button5.disabled = false;
      }
    };
    const add2 = (text, format, primary = false) => {
      const b = actions.createEl("button", { text, cls: primary ? "mod-cta" : "" });
      b.disabled = blocked || format === "insert" && !options?.target.insert;
      b.onclick = () => submit(format);
      if (!b.disabled) buttons.push(b);
    };
    if (options) add2("插入当前笔记", "insert", !!options.target.insert);
    else add2("生成白板流程图", "canvas", true);
    add2("复制摘录", "copy", !!options && !options.target.insert);
    if (basket) {
      add2("新建总结笔记", "summary");
      add2("生成白板流程图", "canvas");
      if (rows.some((r) => r.error)) actions.createEl("button", { text: "重新校验" }).onclick = () => {
        if (valid2()) void this.render();
      };
    }
    if (boards.length && !blocked) {
      const more = root.createEl("details", { cls: "co-canvas-extend" });
      more.createEl("summary", { text: "追加到已有白板" });
      const form = more.createDiv("co-ref-actions");
      const pick = form.createEl("select", { attr: { "aria-label": "选择要追加的白板" } });
      pick.createEl("option", { text: "选择已关闭的白板" }).value = "";
      for (const file of boards) pick.createEl("option", { text: file.path }).value = file.path;
      const preview = form.createEl("button", { text: "预览追加" });
      preview.disabled = true;
      pick.onchange = () => {
        picked = pick.value;
        preview.disabled = !picked;
        root.querySelector(".co-basket-confirm")?.remove();
      };
      preview.onclick = () => {
        if (valid2()) void submit("append");
      };
    }
    actions.createEl("button", { text: basket ? "继续选择" : "取消" }).onclick = () => this.close();
    if (basket && rows.length) actions.createEl("button", { text: "清空", cls: "co-basket-clear" }).onclick = () => {
      if (valid2()) this.confirm("确定清空摘录篮中的 " + rows.length + " 步？已保存的笔记不会改变。", "确认清空", () => change(() => basket.clear()));
    };
  }
};
async function previewReferences(app, path, links, load) {
  try {
    if (!links.length) throw Error("请选中源码节点引用，或在函数阅读窗口点「选择步骤」。");
    const catalog = await load();
    const nodes = links.map((link) => {
      const node = catalog.lookup(link, path);
      if (!node) throw Error("请先修复失效或有歧义的引用 · " + link);
      return node;
    });
    new ExcerptModal(app, new Excerpt(nodes), load, () => {
    }, { path }).open();
  } catch (e) {
    new import_obsidian26.Notice(e instanceof Error ? e.message : String(e));
  }
}

// src/lifecycle-view.ts
var import_obsidian27 = require("obsidian");
function lifeForm(root, records, rows) {
  const panel = root.createEl("details");
  panel.open = !!records.length;
  panel.createEl("summary", { text: "对象与访问 · 仅在本流程有效" });
  panel.createDiv({ cls: "co-parent-help", text: "保存对象前，请将所有写入设备升级到 1.2.0。旧版编辑本步注解会删除对象记录。" });
  const list = panel.createDiv();
  const forms = [];
  const add2 = (record) => {
    const box = list.createDiv("co-life-record");
    const select = box.createEl("select", { attr: { "aria-label": "已记录访问" } });
    const match = record && matchLife(record, rows);
    select.createEl("option", { text: record && !match ? "待复核 · 请选择新的访问" : "选择已记录访问" }).value = "";
    rows.forEach((r, i) => {
      const a3 = r.access;
      const opt = select.createEl("option", { text: "L" + a3.line + " · " + a3.operation + " " + a3.object + " · " + a3.qualified + " " + (r.error ?? "") });
      opt.disabled = !!r.error || !r.target;
      opt.value = String(i);
      if (r === match) opt.selected = true;
    });
    const fields = box.createDiv("co-flex");
    const input = (text, value = "") => fields.createEl("label", { text }).createEl("input", { type: "text", value });
    const alias = input("对象别名", record?.alias), before = input("变化前", record?.before), after = input("变化后", record?.after);
    const trigger = input("条件或并发关系", record?.trigger);
    const category = fields.createEl("select", { attr: { "aria-label": "证据类别" } });
    for (const text of categories) category.createEl("option", { text }).value = text;
    category.value = record?.category ?? "待验证";
    const get = () => {
      if (!select.value && record && !match) {
        if (alias.value !== record.alias || before.value !== record.before || after.value !== record.after || trigger.value !== record.trigger || category.value !== record.category) throw Error("访问待复核，请重选访问后保存对象修改。");
        return record;
      }
      if (!select.value) throw Error("请选择唯一的访问，或解除对象记录。");
      return {
        ...pinAccess(rows[+select.value]),
        alias: alias.value.trim(),
        before: before.value,
        after: after.value,
        trigger: trigger.value,
        category: category.value
      };
    };
    forms.push(get);
    box.createEl("button", { text: "解除对象记录" }).onclick = () => {
      forms.splice(forms.indexOf(get), 1);
      box.remove();
    };
  };
  records.forEach(add2);
  panel.createEl("button", { text: "＋ 对象记录" }).onclick = () => add2();
  return () => forms.map((get) => get());
}
var LifeView = class extends CodeOutlineModal {
  constructor(app, block, path, index, store, step) {
    super(app);
    this.block = block;
    this.path = path;
    this.index = index;
    this.store = store;
    this.step = step;
  }
  onClose() {
    this.observer?.disconnect();
    this.contentEl.empty();
  }
  onOpen() {
    void this.draw().catch((e) => new import_obsidian27.Notice(String(e)));
  }
  async snapshot() {
    const { nodes, failed, conflicts } = await this.index.refresh();
    return new ReferenceCatalog(this.app, nodes, failed, conflicts);
  }
  async draw() {
    let catalog = await this.snapshot();
    const root = this.contentEl;
    if (!root.isConnected) return;
    root.addClass("co-modal", "co-lifetime");
    root.createEl("h2", { text: "按对象查看 · " + this.path });
    const help = root.createDiv("co-parent-help");
    const steps = this.block.links, aliases = [...new Set(steps.flatMap((l) => l.context?.life?.records.map((r) => r.alias) ?? []))];
    const tools = root.createDiv("co-flex"), filter = tools.createEl("select", { attr: { "aria-label": "筛选对象" } });
    filter.createEl("option", { text: "全部对象" }).value = "";
    for (const text of aliases) filter.createEl("option", { text }).value = text;
    const body = root.createDiv("co-life-scroll");
    let narrow = false, selected;
    const render = () => {
      help.textContent = "按作者编排展示，线程先后未知。" + (narrow ? "仅列有记录或标记异常的步骤。" : "空白表示缺少记录。") + catalog.warning;
      body.empty();
      const names = filter.value ? [filter.value] : aliases;
      const list = narrow ? body.createEl("ol", { cls: "co-life-list" }) : void 0;
      const table = narrow ? void 0 : body.createEl("table");
      const head = table?.createEl("thead").createEl("tr"), rows = table?.createEl("tbody");
      for (const text of ["步骤", ...names]) head?.createEl("th", { text });
      for (const [i, l] of steps.entries()) {
        const n = catalog.lookup(l.link, this.path), life = l.context?.life;
        if (narrow && !life?.error && !life?.records.some((r) => names.includes(r.alias))) continue;
        const row = list ? list.createEl("li", { attr: { value: String(i + 1) } }) : rows.createEl("tr");
        const title = row.createEl(list ? "div" : "th", { text: i + 1 + " · " + (n?.entry.title || l.link), cls: "co-life-title" });
        title.createEl("button", { text: "来源步骤" }).onclick = () => {
          try {
            this.step(i);
            this.close();
          } catch (e) {
            new import_obsidian27.Notice(String(e));
          }
        };
        if (life?.error) title.createDiv({ text: life.error });
        if (!n) title.createDiv({ text: "来源 · " + catalog.missing(l.link, this.path) + "，请修复引用" });
        if (l.context?.markdown) {
          const note2 = title.createEl("details");
          note2.createEl("summary", { text: "注解" });
          note2.createDiv({ text: l.context.markdown });
        }
        const accesses2 = n ? catalog.accesses(n) : [];
        for (const alias of names) {
          const cell = rows ? row.createEl("td") : row;
          for (const r of life?.records.filter((x) => x.alias === alias) ?? []) {
            const match = n && matchLife(r, accesses2), td = cell.createDiv("co-life-event");
            td.createEl("strong", { text: (list ? r.alias + " · " : "") + r.operation + " · " + r.object + " · " + r.category });
            td.createDiv({ text: (r.before || "未知") + " → " + (r.after || "未知") });
            td.createDiv({ text: r.trigger });
            if (!match) {
              td.createDiv({ text: "待复核 · " + (n ? lifeProblem(r, n, accesses2) : "来源失效") + "，请回来源步骤重选访问" });
              continue;
            }
            const open = async (field) => {
              const c = await this.snapshot(), source = c.current(match.source);
              if (!root.isConnected) return;
              if (c.lookup(l.link, this.path) !== source) throw Error("步骤引用已变化，请重新检查。");
              const current = c.accesses(source), fresh = matchLife(r, current);
              if (!fresh) throw Error(lifeProblem(r, source, current) + "，请重新检查。");
              if (fresh.target !== c.current(match.target)) throw Error("字段声明已改绑，请重新检查。");
              const ref = field ? fresh.target.entry.ref : fileRange(fresh.source.entry.ref, r.line, r.line);
              new ProofModal(this.app, this.store, ref, r.alias + " · " + r.qualified, fresh.access.note).open();
            };
            for (const field of [false, true]) td.createEl("button", { text: field ? r.qualified : "L" + r.line }).onclick = () => void open(field).catch((e) => new import_obsidian27.Notice(String(e)));
          }
        }
      }
    };
    const resize = () => {
      const next = root.clientWidth > 0 && root.clientWidth < 500;
      if (next === narrow && body.childElementCount) return;
      const focused = body.contains(root.ownerDocument.activeElement);
      narrow = next;
      filter.value = selected ?? (narrow ? aliases[0] ?? "" : "");
      render();
      if (focused) filter.focus();
    };
    filter.onchange = () => {
      selected = filter.value;
      render();
      body.scrollTop = 0;
    };
    tools.createEl("button", { text: "重新检查" }).onclick = () => void this.snapshot().then((c) => {
      if (root.isConnected) {
        catalog = c;
        render();
      }
    }).catch((e) => new import_obsidian27.Notice(String(e)));
    resize();
    if (typeof ResizeObserver !== "undefined") {
      this.observer = new ResizeObserver(resize);
      this.observer.observe(root);
    }
    if (!aliases.length) root.createDiv({ text: "暂无对象。编辑步骤注解，从已记录访问中选择证据。" });
  }
};

// src/flow-edit.ts
var import_obsidian28 = require("obsidian");
var import_commands2 = require("@codemirror/commands");
var FlowDraft = class {
  constructor(text, block, catalog, path) {
    this.text = text;
    this.block = block;
    if (block.kind !== "flow" || !block.links.length) throw Error("无法定位流程。");
    this.rows = block.links.map((l) => {
      const indent = "  ".repeat(l.depth);
      const raw = text.slice(l.from - indent.length - 2, l.context?.to ?? l.to).split("\n").map((line) => line.slice(indent.length)).join("\n");
      const node = catalog.lookup(l.link, path);
      return { raw, depth: l.depth, title: node?.entry.title || l.alias.slice(1) || l.link, life: l.context?.life?.raw, note: l.context?.markdown };
    });
  }
  end(i) {
    let j2 = i + 1;
    while (j2 < this.rows.length && this.rows[j2].depth > this.rows[i].depth) j2++;
    return j2;
  }
  sibling(i, dir) {
    const d = this.rows[i].depth;
    let j2 = dir === 1 ? this.end(i) : i - 1;
    if (dir === -1) while (j2 >= 0 && this.rows[j2].depth > d) j2--;
    return this.rows[j2]?.depth === d ? j2 : -1;
  }
  move(i, dir) {
    const j2 = this.sibling(i, dir);
    if (j2 < 0) return i;
    const a3 = Math.min(i, j2), b = Math.max(i, j2), end2 = this.end(b);
    const last = this.rows.splice(b, end2 - b);
    this.rows.splice(a3, 0, ...last);
    return dir === -1 ? a3 : a3 + last.length;
  }
  remove(i, group) {
    const end2 = this.end(i);
    if (group ? end2 - i === this.rows.length : this.rows.length === 1) throw Error("请至少保留一个步骤。");
    if (!group) for (let j2 = i + 1; j2 < end2; j2++) this.rows[j2].depth--;
    this.rows.splice(i, group ? end2 - i : 1);
  }
  change() {
    const { text, rows, block } = this, first = block.links[0], last = block.links.at(-1);
    const from = first.from - 2, to = last.context?.to ?? last.to;
    const eol = text.slice(from - 2, from) === "\r\n" ? "\r\n" : "\n";
    const insert = rows.map((r) => r.raw.split("\n").map((s) => "  ".repeat(r.depth) + s).join("\n")).join(eol);
    const next = text.slice(0, from) + insert + text.slice(to);
    const before = parseReferences(text), after = parseReferences(next);
    const updated = after.find((r) => r.from === block.from);
    if (!updated || updated.kind !== "flow" || updated.to !== block.to + insert.length - (to - from) || updated.context?.markdown !== block.context?.markdown || updated.links.length !== rows.length || updated.links.some((l, i) => l.context?.life?.raw !== rows[i].life || l.depth !== rows[i].depth || l.context?.markdown !== rows[i].note || "- " + next.slice(l.from, l.to) !== rows[i].raw.split(/\r?\n/, 1)[0]) || before.length !== after.length || before.some((r, i) => r.from !== block.from && text.slice(r.from, r.to) !== next.slice(after[i].from, after[i].to)))
      throw Error("步骤或注解结构不完整，未写入。");
    verifyOutlines(text, next, from);
    return { from, to, insert };
  }
};
var FlowEditModal = class extends CodeOutlineModal {
  constructor(host, view, block, catalog, index, basket, revision2, closed) {
    super(host);
    this.host = host;
    this.view = view;
    this.index = index;
    this.basket = basket;
    this.revision = revision2;
    this.closed = closed;
    this.live = false;
    this.busy = false;
    this.dirty = false;
    this.shouldRestoreSelection = false;
    this.originalDoc = view.state.doc;
    this.path = filePath(view);
    this.draft = new FlowDraft(this.originalDoc.toString(), block, catalog, this.path);
  }
  onOpen() {
    this.live = true;
    this.contentEl.addClass("co-modal", "co-excerpt-modal", "co-flow-editor");
    this.render();
  }
  onClose() {
    this.live = false;
    this.closed();
    this.contentEl.empty();
  }
  async apply(anchor) {
    if (this.busy || !this.live) return;
    this.busy = true;
    const { view, path, originalDoc: doc, index, basket, draft } = this;
    const version = basket.revision, notes2 = this.revision();
    try {
      const isInsert = anchor !== void 0;
      const snap = await index.refresh(view);
      if (snap.failed.includes(path)) throw Error("窗口内容不一致，已保留草稿。");
      if (isInsert || draft.rows.some((r) => r.added)) {
        if (!this.live) return;
        if (basket.revision !== version || notes2 !== this.revision()) throw Error("摘录篮或笔记已变化，请重新核对。");
        const catalog = new ReferenceCatalog(this.host, snap.nodes, snap.failed);
        const current = basket.review(catalog);
        const make = (i) => {
          const row = current[i], node = row?.node;
          if (!node) throw Error("摘录篮第 " + (i + 1) + " 步失效 · " + (row?.error || "选择已变化"));
          const target = index.target(node, path);
          if (!target) throw Error("无法确认引用位置 · " + node.path);
          const raw = "- " + referenceLink(node, target);
          const signature = JSON.stringify([raw, row.depth, row.label, row.context, node.entry.title, node.entry.note]);
          return { raw, title: node.entry.title, depth: row.depth, added: { index: i, revision: version, signature } };
        };
        for (const { added } of draft.rows) if (added && (version !== added.revision || make(added.index).added.signature !== added.signature))
          throw Error("摘录篮或来源已变化，请移除新增项后重新插入。");
        if (isInsert) {
          if (!current.length) throw Error("请先选择摘录。");
          const at2 = anchor < 0 ? 0 : draft.end(anchor), level2 = anchor < 0 ? 0 : draft.rows[anchor].depth;
          const steps = current.map((_2, i) => make(i));
          for (const s of steps) s.depth += level2;
          draft.rows.splice(at2, 0, ...steps);
          this.dirty = true;
          this.render(at2);
          return;
        }
      }
      if (!this.live) return;
      if (!view.dom.isConnected || view.state.readOnly || filePath(view) !== path || !view.state.doc.eq(doc))
        throw Error("总结笔记已变化或不可编辑，请重新打开。");
      const changes = draft.change();
      if (doc.sliceString(changes.from, changes.to) !== changes.insert)
        view.dispatch({ changes, annotations: import_commands2.isolateHistory.of("full") });
      this.close();
    } catch (e) {
      if (this.live) new import_obsidian28.Notice(e instanceof Error ? e.message : String(e));
    } finally {
      this.busy = false;
    }
  }
  render(focus) {
    const { contentEl: root, draft, basket } = this, rows = draft.rows;
    const scroll = root.querySelector(".co-excerpt-list")?.scrollTop ?? 0;
    root.empty();
    root.createEl("h2", { text: "编辑步骤 · " + rows.length + " 步" });
    const add2 = (el, text, fn2, disabled = false, cls = "") => {
      const b = el.createEl("button", { type: "button", text, cls });
      b.disabled = disabled;
      b.onclick = () => {
        if (this.live && !this.busy) fn2();
      };
      return b;
    };
    const head = root.createDiv("co-ref-actions");
    if (basket.size) add2(head, "在开头插入", () => void this.apply(-1));
    head.createSpan({ cls: "co-parent-help", text: basket.size ? "摘录篮 " + basket.size + " 步 · 插入到所选步骤及其子项之后" : "摘录篮为空，可先在阅读窗口勾选步骤。" });
    root.createDiv({ cls: "co-parent-help", text: "移动时带上注解和全部子项。保存前仅预览，取消可放弃全部调整。" });
    const list = root.createDiv("co-excerpt-list");
    rows.forEach((r, i) => {
      const row = list.createDiv("co-excerpt-row");
      row.style.setProperty("--step-depth", String(Math.min(6, r.depth)));
      row.tabIndex = -1;
      const tools = row.createDiv("co-ref-actions");
      tools.createEl("strong", { text: i + 1 + ". " + (r.added ? "新增 · " : "") + r.title });
      for (const dir of [-1, 1]) add2(tools, dir < 0 ? "上移" : "下移", () => {
        this.dirty = true;
        this.render(draft.move(i, dir));
      }, draft.sibling(i, dir) < 0);
      if (basket.size) add2(tools, "从篮中插入", () => void this.apply(i));
      add2(tools, "移除", () => {
        root.querySelector(".co-basket-confirm")?.remove();
        const end2 = draft.end(i), count = end2 - i - 1;
        const panel = row.createDiv("co-basket-confirm");
        const notes2 = rows.slice(i, end2).filter((s) => s.note !== void 0).length;
        panel.createDiv({ text: "第 " + (i + 1) + " 步" + (r.note !== void 0 ? "含本文注解" : "无注解") + "，有 " + count + " 个子项。整组共 " + notes2 + " 条注解，移除的步骤会一并移除其注解。" });
        const actions2 = panel.createDiv("co-ref-actions");
        const remove = (group) => {
          draft.remove(i, group);
          this.dirty = true;
          this.render(Math.min(i, rows.length - 1));
        };
        add2(actions2, "返回", () => panel.remove()).focus();
        add2(actions2, "仅移除本步", () => remove(false));
        if (count) add2(actions2, "移除整组", () => remove(true), count + 1 === rows.length);
      }, rows.length === 1);
      if (r.note !== void 0) row.createDiv({ cls: "co-excerpt-note", text: r.note });
      for (const b of tools.querySelectorAll("button")) b.setAttribute("aria-label", b.textContent + " · 第 " + (i + 1) + " 步");
    });
    list.scrollTop = scroll;
    const actions = root.createDiv("co-form-actions");
    add2(actions, "取消", () => this.close());
    add2(actions, "保存步骤", () => void this.apply(), !this.dirty, "mod-cta");
    if (focus !== void 0) list.children[focus]?.focus();
  }
};

// src/reference-view.ts
var import_obsidian30 = require("obsidian");
var import_state3 = require("@codemirror/state");
var import_view2 = require("@codemirror/view");

// src/flow-context.ts
var import_commands3 = require("@codemirror/commands");
var import_obsidian29 = require("obsidian");
var FlowContextModal = class extends CodeOutlineModal {
  constructor(host, view, block, index, title, vault, catalog) {
    super(host);
    this.host = host;
    this.view = view;
    this.block = block;
    this.index = index;
    this.title = title;
    this.vault = vault;
    this.catalog = catalog;
    this.shouldRestoreSelection = false;
  }
  onOpen() {
    const { view, block, index, contentEl: root } = this;
    const { doc } = view.state, path = filePath(view);
    const owner = index === null ? block : block.links[index];
    const initial = owner.context?.markdown ?? "";
    root.addClass("co-modal", "co-flow-context-modal");
    root.createEl("h2", { text: index === null ? "流程引言" : "第 " + (index + 1) + " 步后 · " + this.title });
    root.createDiv({ cls: "co-parent-help", text: "仅保存在「" + path + "」。支持 Obsidian Markdown，清空后保存可移除。" });
    const input = root.createEl("textarea", { attr: {
      rows: "9",
      "aria-label": "Markdown 注解",
      placeholder: index === null ? "这段流程要解释什么问题？" : "这一步为什么重要？它和下一步有什么联系？"
    } });
    input.value = initial;
    const link = index === null ? void 0 : block.links[index], life = link?.context?.life;
    const node = link && this.catalog.lookup(link.link, path);
    const rows = node ? this.catalog.accesses(node) : [];
    const form = !life?.error && (rows.length || life) ? lifeForm(root, life?.records ?? [], rows) : void 0;
    if (life?.error) {
      root.createDiv({ text: life.error });
      input.readOnly = true;
    }
    const preview = root.createDiv("co-flow-context-preview");
    preview.hidden = true;
    const actions = root.createDiv("co-form-actions");
    const toggle2 = actions.createEl("button", { text: "预览" });
    toggle2.onclick = () => {
      this.unloadPreview?.();
      this.unloadPreview = void 0;
      preview.empty();
      input.hidden = !input.hidden;
      preview.hidden = !input.hidden;
      toggle2.textContent = input.hidden ? "继续编辑" : "预览";
      if (input.hidden) {
        const renderer = noteRenderer(this.host, path);
        this.unloadPreview = renderer.unload;
        renderer.markdown(preview.createDiv(), input.value);
      } else input.focus();
    };
    actions.createEl("button", { text: "取消" }).onclick = () => this.close();
    const save = actions.createEl("button", { text: "保存", cls: "mod-cta", attr: { title: "Ctrl / ⌘ + Enter" } });
    save.disabled = !!life?.error;
    save.onclick = async () => {
      if (!view.dom.isConnected || view.state.readOnly || filePath(view) !== path || !view.state.doc.eq(doc)) {
        new import_obsidian29.Notice("总结笔记已变化或不可编辑。请复制草稿，重新打开注解。");
        return;
      }
      try {
        const records = form?.();
        const changed2 = records && JSON.stringify(records) !== JSON.stringify(life?.records ?? []);
        if (input.value !== initial || changed2) {
          save.disabled = true;
          const { nodes, failed, conflicts } = await this.vault.refresh(view);
          if (!root.isConnected) return;
          if (failed.includes(path) || !view.dom.isConnected || view.state.readOnly || filePath(view) !== path || !view.state.doc.eq(doc))
            throw Error("笔记已变化或窗口不一致，已保留草稿。");
          if (changed2 && records.length && link) {
            const c = new ReferenceCatalog(this.host, nodes, failed, conflicts), current = c.lookup(link.link, path);
            if (!node || !current || c.current(node) !== current || records.some((r) => !life?.records.includes(r) && !matchLife(r, c.accesses(current))))
              throw Error("来源已变化或访问不唯一，请重新核对。");
          }
          const changes = flowContextChange(doc.toString(), block, index, input.value, changed2 ? records : void 0);
          view.dispatch({ changes, annotations: import_commands3.isolateHistory.of("full") });
        }
        this.close();
      } catch (e) {
        new import_obsidian29.Notice(e instanceof Error ? e.message : String(e));
      } finally {
        save.disabled = !!life?.error;
      }
    };
    input.onkeydown = (event) => {
      if (event.key === "Enter" && !event.isComposing && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        event.stopPropagation();
        save.click();
      }
    };
    input.focus();
  }
  onClose() {
    this.unloadPreview?.();
    this.contentEl.empty();
  }
};

// src/reference-view.ts
function button2(el, text, action, cls = "") {
  const b = el.createEl("button", { cls, type: "button", text });
  b.onclick = (event) => {
    event.stopPropagation();
    action();
  };
  return b;
}
function cleanup(m) {
  for (const dispose of m.disposers) dispose();
  m.disposers.clear();
}
var ReferenceWidget = class extends import_view2.WidgetType {
  constructor(service, path, block, raw) {
    super();
    this.service = service;
    this.path = path;
    this.block = block;
    this.raw = raw;
  }
  eq(other) {
    return this.path === other.path && this.raw === other.raw && this.block.from === other.block.from;
  }
  toDOM(view) {
    const el = createEl(this.block.kind === "inline" ? "span" : "div");
    this.service.mount({ el, view, path: this.path, block: this.block, raw: this.raw, disposers: /* @__PURE__ */ new Set() });
    return el;
  }
  destroy(el) {
    this.service.remove(el);
  }
};
var ReferenceView = class {
  constructor(app, index, store, basket, revision2, open) {
    this.app = app;
    this.index = index;
    this.store = store;
    this.basket = basket;
    this.revision = revision2;
    this.open = open;
    this.mounts = /* @__PURE__ */ new Map();
    this.generation = 0;
    this.sections = /* @__PURE__ */ new WeakMap();
    this.pendingMount = false;
  }
  extension() {
    const cache = /* @__PURE__ */ new WeakMap();
    const render = (state) => {
      const path = state.field(import_obsidian30.editorInfoField, false)?.file?.path;
      if (!path || !state.field(import_obsidian30.editorLivePreviewField, false)) return import_view2.Decoration.none;
      let blocks = cache.get(state.doc);
      if (!blocks) {
        blocks = parseReferences(state.doc.toString());
        cache.set(state.doc, blocks);
      }
      return import_view2.Decoration.set(blocks.flatMap((block) => {
        const { from, to } = block;
        if (state.selection.ranges.some((r) => r.to > from && r.from < to)) return [];
        const widget = new ReferenceWidget(this, path, block, state.sliceDoc(from, to));
        return [import_view2.Decoration.replace({ block: block.kind !== "inline", widget }).range(from, to)];
      }));
    };
    return import_state3.StateField.define({
      create: render,
      update: (value, tr2) => tr2.docChanged || tr2.selection || tr2.state.field(import_obsidian30.editorInfoField, false)?.file?.path !== tr2.startState.field(import_obsidian30.editorInfoField, false)?.file?.path || tr2.state.field(import_obsidian30.editorLivePreviewField, false) !== tr2.startState.field(import_obsidian30.editorLivePreviewField, false) ? render(tr2.state) : value,
      provide: (f) => import_view2.EditorView.decorations.from(f)
    });
  }
  // Obsidian may split the two HTML comments from the paragraph. Match the link
  // section against the complete source, and never replace unrelated siblings.
  reading(el, ctx) {
    if (!el.querySelector("a.internal-link[data-href]")) return;
    const section = ctx.getSectionInfo(el);
    if (!section || !section.text.includes("<!-- co-ref ")) return;
    let cached = this.sections.get(ctx);
    if (!cached || cached.source !== section.text) {
      const text2 = section.text.replace(/\r\n/g, "\n");
      const lines2 = [0];
      for (const m of text2.matchAll(/\n/g)) lines2.push(m.index + 1);
      cached = { source: section.text, text: text2, blocks: parseReferences(text2), lines: lines2 };
      this.sections.set(ctx, cached);
    }
    const { text, lines } = cached;
    const start2 = lines[section.lineStart] ?? 0, end2 = lines[section.lineEnd + 1] ?? text.length;
    const inline2 = cached.blocks.filter((r) => r.kind === "inline" && r.from >= start2 && r.to <= end2);
    if (inline2.length) {
      const anchors = Array.from(el.querySelectorAll("a.internal-link[data-href]")).filter((a3) => !a3.closest("code,pre,.internal-embed,.co-reference"));
      const links = wikiLinks(text.slice(start2, end2)).filter((l) => text[start2 + l.from - 1] !== "!");
      const byOffset = new Map(inline2.map((r) => [r.from, r]));
      const counts = /* @__PURE__ */ new Map();
      for (const link of links) counts.set(link.link, (counts.get(link.link) || 0) + 1);
      const seen = /* @__PURE__ */ new Map();
      for (const link of links) {
        const i = seen.get(link.link) || 0;
        seen.set(link.link, i + 1);
        const ref = byOffset.get(start2 + link.from);
        if (!ref) continue;
        const matches = anchors.filter((a3) => a3.getAttribute("data-href") === link.link);
        if (matches.length !== counts.get(link.link)) continue;
        const root = createSpan();
        matches[i].replaceWith(root);
        this.attach(root, ctx, ref, text);
      }
    }
    const blocks = cached.blocks.filter((r) => r.kind !== "inline" && r.lineStart + 1 >= section.lineStart && r.lineEnd - 1 <= section.lineEnd);
    if (!blocks.length) return;
    const candidates = el.matches("p,ul") ? [el] : Array.from(el.querySelectorAll("p,ul"));
    const groups = /* @__PURE__ */ new Map();
    for (const block of blocks) {
      const key3 = JSON.stringify([block.kind, !!block.context, block.links.map((l) => [l.link, !!l.context])]);
      if (!groups.has(key3)) groups.set(key3, []);
      groups.get(key3).push(block);
    }
    for (const group of groups.values()) {
      const [block] = group;
      const matches = candidates.filter((p) => {
        if (!el.contains(p) || p.closest("pre,blockquote,.co-reference,li") || p.tagName !== (block.kind === "flow" ? "UL" : "P")) return false;
        const copy = p.cloneNode(true);
        if (block.kind === "flow") {
          const expected = block.links.map((l) => !!l.context);
          if (block.context) expected.unshift(true);
          const quotes = Array.from(copy.querySelectorAll("blockquote,.callout")).filter((q2) => !q2.parentElement?.closest("blockquote,.callout"));
          const owners = new Set(quotes.map((q2) => q2.closest("li")));
          for (const q2 of quotes) q2.remove();
          const items = Array.from(copy.querySelectorAll("li"));
          if (items.length !== expected.length || quotes.length !== expected.filter(Boolean).length || items.some((li, i) => expected[i] !== owners.has(li))) return false;
        }
        const links = copy.querySelectorAll("a.internal-link[data-href]");
        if (links.length !== block.links.length || !Array.from(links).every((a3, i) => a3.getAttribute("data-href") === block.links[i].link)) return false;
        copy.querySelectorAll("a.internal-link,.list-bullet,.list-collapse-indicator").forEach((a3) => a3.remove());
        return !copy.textContent?.trim() && !copy.querySelector("img,code,button,.internal-embed");
      });
      if (matches.length !== group.length) continue;
      for (const [i, paragraph] of matches.entries()) {
        const ref = group[i], root = createDiv();
        if (paragraph === el) el.replaceChildren(root);
        else paragraph.replaceWith(root);
        this.attach(root, ctx, ref, text);
      }
    }
  }
  attach(el, ctx, block, text) {
    const dispose = () => this.remove(el);
    ctx.addChild(new class extends import_obsidian30.MarkdownRenderChild {
      onunload() {
        dispose();
      }
    }(el));
    this.mount({ el, path: ctx.sourcePath, raw: text.slice(block.from, block.to), block, disposers: /* @__PURE__ */ new Set() });
  }
  mount(m) {
    this.mounts.set(m.el, m);
    m.el.addClass("co-reference", m.block.kind === "flow" ? "co-entry" : "co-ref-compact");
    m.el.textContent = m.block.links.map((l) => l.alias.slice(1) || l.link).join(" · ");
    this.pendingMount = true;
    this.changed(0);
  }
  remove(el) {
    const m = this.mounts.get(el);
    if (m) cleanup(m);
    this.mounts.delete(el);
  }
  close() {
    this.editor?.close();
    this.generation++;
    window.clearTimeout(this.timer);
    for (const el of this.mounts.keys()) this.remove(el);
  }
  changed(delay = 90) {
    if (!this.mounts.size) return;
    const generation = ++this.generation;
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(async () => {
      try {
        this.pendingMount = false;
        if (!this.mounts.size) return;
        const { nodes } = await this.index.refresh();
        if (generation !== this.generation) return;
        const catalog = new ReferenceCatalog(this.app, nodes);
        for (const m of this.mounts.values()) this.draw(m, catalog);
      } catch (e) {
        if (generation === this.generation) new import_obsidian30.Notice("无法刷新源码引用 · " + String(e));
      }
    }, this.pendingMount ? 0 : delay);
  }
  async repair(m, link) {
    try {
      const file = this.app.vault.getFileByPath(m.path);
      const source = m.view || file && await editorForFile(this.app, file);
      if (!source || !source.dom.isConnected || filePath(source) !== m.path || source.state.readOnly || source.state.sliceDoc(m.block.from, m.block.to) !== m.raw) throw Error("原文已变化，请重新打开。");
      repairLink(this.app, this.index, source, source.state.doc.toString(), link, () => this.changed(0));
    } catch (e) {
      new import_obsidian30.Notice(String(e));
    }
  }
  draw(m, catalog) {
    const { el, view, block } = m;
    const nodes = block.links.map((l) => catalog.lookup(l.link, m.path));
    const labels = block.kind === "flow" ? nodes.map((n, i) => relation2(catalog, nodes[i - 1], n, i)) : [];
    const signature = JSON.stringify(nodes.map((n, i) => n && [
      labels[i],
      n,
      Array.from(n.entry.lineNotes),
      catalog.definition(n),
      catalog.owner(n)?.entry.title,
      catalog.accesses(n).map((r) => [r.error, r.target?.path, r.target?.entry.ref.url])
    ]));
    if (signature === m.signature) return;
    const folded = el.querySelector(".co-ref-flow")?.open === false;
    const expanded2 = Array.from(el.querySelectorAll(".co-ref-step-body > details"), (d) => d.open);
    const shown = el.querySelector(".co-ref-trigger")?.getAttribute("aria-expanded") === "true";
    m.signature = signature;
    cleanup(m);
    el.empty();
    if (block.kind !== "flow") {
      const node = nodes[0], link = block.links[0];
      const trigger = button2(el, node?.entry.title || link.alias.slice(1) || link.link, () => toggle2(!panel.hidden), "co-ref-trigger");
      trigger.title = node ? "展开节点 · " + node.entry.ref.path + " " + label(node.entry.ref) : "引用失效，点击修复";
      trigger.classList.toggle("is-unresolved", !node);
      const panel = el.createSpan("co-ref-expanded co-entry");
      const toggle2 = (hide) => {
        panel.hidden = hide;
        trigger.setAttribute("aria-expanded", String(!hide));
        if (hide) {
          cleanup(m);
          panel.empty();
        } else {
          if (view) this.editButton(panel, view, block);
          this.card(m, panel, link, node, catalog);
        }
        view?.requestMeasure();
      };
      el.onkeydown = (e) => {
        if (e.key === "Escape" && !panel.hidden) {
          e.stopPropagation();
          e.preventDefault();
          toggle2(true);
          trigger.focus();
        }
      };
      toggle2(!shown);
      return;
    }
    this.flow(m, catalog, nodes, labels, folded, expanded2);
    view?.requestMeasure();
  }
  editButton(el, view, block) {
    button2(el, "编辑引用", () => {
      view.dispatch({ selection: { anchor: block.from + 1 } });
      view.focus();
    }, "co-ref-edit");
  }
  flow(m, catalog, nodes, labels, folded, expanded2) {
    const { el, block, view } = m;
    const tools = el.createDiv("co-ref-tools");
    const edit = (index, title = "") => {
      if (!view || !this.mounts.has(el) || !view.dom.isConnected || view.state.readOnly || filePath(view) !== m.path || view.state.sliceDoc(block.from, block.to) !== m.raw) {
        new import_obsidian30.Notice("摘录已变化或不可编辑，请重新打开。");
        return;
      }
      new FlowContextModal(this.app, view, block, index, title, this.index, catalog).open();
    };
    const renderer = noteRenderer(this.app, m.path);
    m.disposers.add(renderer.unload);
    const writable = view && !view.state.readOnly;
    button2(tools, "按对象查看", () => new LifeView(this.app, block, m.path, this.index, this.store, (i) => {
      if (!this.mounts.has(el) || !el.isConnected || view && view.state.sliceDoc(block.from, block.to) !== m.raw)
        throw Error("流程步骤已变化，请重新打开时间线。");
      const step = el.querySelectorAll(".co-ref-step-body > details")[i];
      if (!step) throw Error("来源步骤不存在，请重新定位。");
      group.open = step.open = true;
      el.ownerDocument.defaultView?.requestAnimationFrame(() => {
        const title = step.querySelector("summary");
        title?.focus();
        title?.scrollIntoView?.({ block: "center" });
      });
    }).open());
    if (view && writable) button2(tools, "编辑步骤", () => {
      if (block.links.some((l) => l.context?.life?.error)) {
        new import_obsidian30.Notice("有损坏或未知的对象标记，流程仅可读取。");
        return;
      }
      if (this.editor) return;
      if (!this.mounts.has(el) || !view.dom.isConnected || view.state.readOnly || filePath(view) !== m.path || view.state.sliceDoc(block.from, block.to) !== m.raw) {
        new import_obsidian30.Notice("摘录已变化，请重新打开。");
        return;
      }
      this.editor = new FlowEditModal(this.app, view, block, catalog, this.index, this.basket(), this.revision, () => {
        this.editor = void 0;
      });
      this.editor.open();
    }, "co-ref-edit");
    if (writable) button2(tools, block.context ? "编辑引言" : "＋ 引言", () => edit(null), "co-ref-intro-edit");
    button2(tools, "白板流程图", () => void previewReferences(this.app, m.path, block.links.map((l) => l.link), async () => {
      const snapshot = await this.index.refresh(m.view);
      if (!this.mounts.has(el)) throw Error("摘录已变化，请重新打开。");
      return new ReferenceCatalog(this.app, snapshot.nodes);
    }), "co-ref-board");
    if (view) this.editButton(tools, view, block);
    const group = el.createEl("details", { cls: "co-ref-flow" });
    group.open = !folded;
    group.createEl("summary", { text: "流程摘录 · " + nodes.length + " 步" });
    group.ontoggle = () => m.view?.requestMeasure();
    if (block.context) renderer.markdown(group.createDiv("co-ref-intro"), block.context.markdown);
    for (const [i, link] of block.links.entries()) {
      const node = nodes[i], row = group.createDiv("co-ref-step");
      row.style.setProperty("--step-depth", String(Math.min(4, link.depth)));
      row.createSpan({ cls: "co-ref-number", text: String(i + 1) });
      const content = row.createDiv("co-ref-step-body");
      const header = content.createDiv("co-ref-step-head");
      header.createDiv({ cls: "co-ref-relation", text: labels[i] });
      if (writable) {
        const title = node?.entry.title || link.alias.slice(1) || link.link;
        const annotate = button2(header, link.context ? "编辑注解" : "＋ 注解", () => edit(i, title), "co-ref-annotate");
        annotate.setAttribute("aria-label", "第 " + (i + 1) + " 步后" + (link.context ? "编辑" : "添加") + "本文注解");
      }
      const step = content.createEl("details");
      if (link.context?.life?.error) content.createDiv({ text: link.context.life.error });
      if (link.context?.markdown) renderer.markdown(content.createDiv("co-ref-local"), link.context.markdown);
      if (!node) {
        step.open = true;
        step.createEl("summary", { text: link.alias.slice(1) || link.link });
        this.card(m, step, link, node, catalog);
        continue;
      }
      step.open = !!expanded2[i];
      const summary = step.createEl("summary");
      summary.createSpan({ cls: "co-ref-step-title", text: node.entry.title });
      if (node.entry.note) summary.createSpan({ cls: "co-ref-step-note", text: node.entry.note });
      const context = stepContext(catalog, node);
      if (context) summary.createSpan({ cls: "co-ref-context", text: context });
      step.ontoggle = () => {
        if (!this.mounts.has(el) || !el.contains(step)) return;
        if (step.open && !step.querySelector(".co-ref-card")) this.card(m, step, link, node, catalog);
        m.view?.requestMeasure();
      };
    }
  }
  card(m, parent, link, node, catalog) {
    const body = parent.createDiv("co-ref-card");
    if (!node) {
      const a3 = body.createEl("a", { cls: "internal-link", text: link.alias.slice(1) || link.link, attr: { "data-href": link.link, href: link.link } });
      a3.onclick = (ev) => {
        ev.preventDefault();
        void this.app.workspace.openLinkText(link.link, m.path, true);
      };
      button2(body, "修复失效引用", () => void this.repair(m, link));
      return;
    }
    const open = (n) => void this.open(n, m.view).catch((e2) => new import_obsidian30.Notice(String(e2)));
    const e = node.entry, fields = catalog.accesses(node), definition2 = catalog.definition(node);
    const title = button2(body, e.title, () => open(node), "co-ref-title");
    title.title = "打开原分析 · " + node.path;
    if (e.note) {
      const note2 = button2(body, e.note, () => {
        note2.setAttribute("aria-expanded", String(note2.classList.toggle("is-expanded")));
      }, "co-ref-note");
      note2.setAttribute("aria-expanded", "false");
      note2.title = "展开或收起简注";
    }
    const location3 = body.createEl("a", {
      cls: "co-ref-location",
      text: e.ref.path + " " + label(e.ref) + " · " + e.ref.sha.slice(0, 8),
      attr: { href: e.ref.url, target: "_blank", rel: "noopener", title: e.ref.repo + " · " + e.ref.sha }
    });
    if (e.ref.repo.startsWith("local:")) location3.onclick = (ev) => {
      ev.preventDefault();
      this.store.openEditor?.(editorRange(e));
    };
    const actions = body.createDiv("co-ref-actions");
    const panel = (text, render) => {
      let dispose;
      const host = body.createDiv("co-ref-panel");
      host.hidden = true;
      const toggle2 = button2(actions, text, () => {
        host.hidden = !host.hidden;
        toggle2.setAttribute("aria-expanded", String(!host.hidden));
        if (host.hidden) {
          if (dispose) {
            dispose();
            m.disposers.delete(dispose);
          }
          host.empty();
        } else {
          dispose = render(host);
          if (dispose) m.disposers.add(dispose);
        }
        m.view?.requestMeasure();
      });
      toggle2.setAttribute("aria-expanded", "false");
    };
    panel("查看源码", (host) => renderPreview(host, e.ref, this.store, void 0, void 0, {
      notes: e.lineNotes,
      readOnly: true,
      save: () => false,
      fieldEntry: e,
      openField: (raw) => {
        const row = fields.find((r) => r.access.raw === raw);
        if (row?.target && !row.error) open(row.target);
        else new import_obsidian30.Notice(row?.error || "关联字段已失效");
      }
    }));
    const prose = proseEditor(e.detail).prose.trim();
    if (prose) panel("详细分析", (host) => {
      host.createDiv({ cls: "co-ref-prose", text: prose });
    });
    if (fields.length) panel("关联字段 " + fields.length, (host) => {
      for (const { access: a3, target, error } of fields) {
        const text = ["L" + a3.line, a3.operation, a3.object, a3.qualified, a3.note, error].filter(Boolean).join(" · ");
        if (target && !error) button2(host, text, () => open(target), "co-ref-field");
        else host.createDiv({ text });
      }
    });
    if (this.store.openEditor) button2(actions, "在编辑器中打开", () => this.store.openEditor(editorRange(e)));
    if (definition2) button2(actions, "进入定义", () => open(definition2));
    else if (e.implementations) button2(actions, "查看条件实现 · " + e.implementations, () => open(node));
    else if (e.kind === "call") actions.createSpan({ text: e.target ? "调用目标失效" : "未关联定义" });
  }
};

// src/reference-insert.ts
var import_obsidian31 = require("obsidian");
var import_commands4 = require("@codemirror/commands");
async function copyCard(node) {
  try {
    await navigator.clipboard.writeText(cardText(node));
    new import_obsidian31.Notice("已复制行内节点，粘贴到正文后可点击展开。");
  } catch (e) {
    new import_obsidian31.Notice(e instanceof Error ? e.message : "无法访问剪贴板");
  }
}
var InsertPreview = class extends CodeOutlineModal {
  constructor(app, node, insert) {
    super(app);
    this.node = node;
    this.insert = insert;
    this.live = false;
    this.shouldRestoreSelection = false;
  }
  onOpen() {
    this.live = true;
    const root = this.contentEl, { entry: e, path } = this.node;
    root.addClass("co-modal");
    root.createEl("h2", { text: e.title });
    if (e.note) root.createDiv({ text: e.note });
    root.createDiv({ cls: "co-parent-help", text: [path, e.ref.repo, e.ref.path, label(e.ref), e.ref.sha.slice(0, 8)].join(" · ") });
    root.createDiv({ cls: "co-parent-help", text: "节点卡片与正文同行，点击标题展开。" });
    const actions = root.createDiv("co-ref-actions");
    let busy = false;
    for (const card of [true, false]) {
      const b = actions.createEl("button", { type: "button", cls: card ? "mod-cta" : "", text: card ? "插入节点卡片" : "普通链接" });
      b.onclick = async () => {
        if (busy) return;
        busy = true;
        try {
          await this.insert(card, () => this.live);
          if (this.live) this.close();
        } catch (e2) {
          if (this.live) new import_obsidian31.Notice(String(e2));
        } finally {
          busy = false;
        }
      };
    }
    actions.createEl("button", { text: "取消" }).onclick = () => this.close();
  }
  onClose() {
    this.live = false;
    this.contentEl.empty();
  }
};
function insertReference(app, index, view, active) {
  const { doc, selection } = view.state, pos = selection.main.head, path = filePath(view);
  const text = doc.toString();
  if (!path || selection.ranges.length !== 1 || !selection.main.empty || !inProse(text, pos)) {
    new import_obsidian31.Notice("请将单个光标放在笔记正文中。");
    return;
  }
  let catalog;
  new IndexModal(app, "插入源码引用", async () => {
    const snapshot = await index.refresh(view);
    catalog = new ReferenceCatalog(app, snapshot.nodes);
    return snapshot;
  }, (node) => new InsertPreview(app, node, async (card, live) => {
    const current = new ReferenceCatalog(app, (await index.refresh(view)).nodes).current(node);
    if (!live()) return;
    if (active() !== view || !view.dom.isConnected || view.state.readOnly || filePath(view) !== path || !view.state.doc.eq(doc) || !view.state.selection.eq(selection)) throw Error("笔记或光标已变化，请重新插入。");
    const target = index.target(current, path);
    if (!target) throw Error("无法确认引用位置。");
    const insert = card ? cardText(current, target) : referenceLink(current, target);
    const next = verifyLinkInsert(text, pos, insert);
    if (card && !parseReferences(next).some((r) => r.kind === "inline" && r.from === pos))
      throw Error("此处无法显示行内引用，请选择普通正文位置。");
    view.dispatch({ changes: { from: pos, insert }, selection: { anchor: pos + insert.length }, annotations: import_commands4.isolateHistory.of("full"), scrollIntoView: true });
  }).open(), "", false, void 0, void 0, (n) => catalog.owner(n)?.entry.title).open();
}
function basketTarget(app, inReader) {
  if (inReader) return { hint: "请回到总结笔记，在正文空行运行「打开摘录篮」后插入。" };
  const active = () => {
    const md = app.workspace.getActiveViewOfType(import_obsidian31.MarkdownView);
    return md?.getMode() === "source" ? md.editor.cm : void 0;
  };
  const view = active();
  if (!view || view.state.readOnly || !filePath(view)) return { hint: "插入需要可编辑的 Markdown 笔记。" };
  const { doc, selection } = view.state, path = filePath(view), line = doc.lineAt(selection.main.head);
  const text = doc.toString(), refs = parseReferences(text), before = new OutlineTree(text);
  if (selection.ranges.length !== 1 || !selection.main.empty || line.text.trim() || literalLines(text).has(line.number - 1) || before.blocked(line.from) || before.nodes.some(({ entry: e }) => e.from <= line.from && line.from <= e.to) || refs.some((r) => r.from <= line.from && line.from <= r.to)) {
    return { view, hint: "请将单个光标放在正文空行，避开代码、属性、大纲和已有摘录。" };
  }
  return { view, hint: "插入到 " + path + " · 第 " + line.number + " 行", insert(index, steps) {
    if (active() !== view || !view.dom.isConnected || view.state.readOnly || filePath(view) !== path || !view.state.doc.eq(doc) || !view.state.selection.eq(selection)) throw Error("笔记或光标已变化，请重新打开摘录篮。");
    const links = steps.map((step) => {
      const target = index.target(step.node, path);
      if (!target) throw Error("无法确认引用位置 · " + step.node.path);
      return { ...step, target };
    });
    const block = flowText(links);
    const insert = block + "\n";
    const next = text.slice(0, line.from) + insert + text.slice(line.to);
    const parsed = parseReferences(next);
    const added = parsed.find((r) => r.from === line.from && r.kind === "flow");
    if (!added || added.to !== line.from + block.length || added.links.length !== links.length || added.links.some((l, i) => l.link !== links[i].target || l.depth !== links[i].depth) || parsed.length !== refs.length + 1 || parsed.filter((r) => r !== added).some((r, i) => next.slice(r.from, r.to) !== text.slice(refs[i].from, refs[i].to)))
      throw Error("此处会影响摘录结构，请换一个正文空行。");
    verifyOutlines(text, next, line.from, before);
    view.dispatch({
      changes: { from: line.from, to: line.to, insert },
      selection: { anchor: line.from + insert.length },
      annotations: import_commands4.isolateHistory.of("full"),
      scrollIntoView: true
    });
  } };
}

// src/field-access-modal.ts
var import_commands5 = require("@codemirror/commands");
var import_obsidian32 = require("obsidian");
var message = (err) => new import_obsidian32.Notice(err instanceof Error ? err.message : String(err));
var option = (el, text, value) => el.createEl("option", { text }).value = value;
function button3(el, text, run, cls = "") {
  const b = el.createEl("button", { type: "button", text, cls });
  b.onclick = run;
  return b;
}
var FieldAccessModal = class _FieldAccessModal extends CodeOutlineModal {
  constructor(app, view, index, node, actions, accessSelection) {
    super(app);
    this.view = view;
    this.index = index;
    this.node = node;
    this.actions = actions;
    this.accessSelection = accessSelection;
    this.live = false;
    this.request = 0;
    this.filters = { query: "", op: "", version: "", scroll: 0 };
    this.resolve = (link, path) => this.app.metadataCache.getFirstLinkpathDest(link, path)?.path;
    this.app = app;
  }
  onOpen() {
    this.live = true;
    this.contentEl.addClass("co-modal", "co-access-modal");
    void this.load();
  }
  onClose() {
    this.live = false;
    this.request++;
    this.contentEl.empty();
  }
  async snapshot() {
    const data = await this.index.refresh(this.view);
    const current = data.nodes.find((n) => n.path === this.node.path && n.entry.id === this.node.entry.id);
    if (!current || current.entry.ref.url !== this.node.entry.ref.url || current.entry.detail !== this.node.entry.detail || declaration(current.entry)?.qualified !== declaration(this.node.entry)?.qualified)
      throw Error("来源已变化，请重新打开字段关联。");
    return { ...data, current };
  }
  async load() {
    const token = ++this.request, root = this.contentEl;
    root.empty();
    root.createDiv({ text: "正在读取字段关联…" });
    try {
      const { nodes, failed, current } = await this.snapshot();
      if (!this.live || token !== this.request) return;
      const d = declaration(current.entry);
      const lookup = accessIndex(nodes, this.resolve);
      root.empty();
      root.createEl("h2", { text: d?.field ? "已记录访问 · " + d.qualified : "关联字段 · " + current.entry.title });
      root.createDiv({ cls: "co-parent-help", text: current.entry.ref.path + " " + label(current.entry.ref) + " · " + current.entry.ref.sha.slice(0, 8) + (failed.length ? " · " + failed.length + " 篇笔记读取失败，结果可能不完整" : "") });
      if (d?.field) this.reverse(root, nodes, lookup);
      else this.forward(root, nodes, lookup.from(current));
    } catch (err) {
      if (this.live && token === this.request) root.textContent = String(err);
    }
  }
  async jump(target, line) {
    try {
      await this.actions.visit(target, line, () => {
        const restored = new _FieldAccessModal(this.app, this.view, this.index, this.node, this.actions);
        restored.filters = { ...this.filters };
        restored.open();
      });
      this.close();
    } catch (err) {
      message(err);
    }
  }
  reverse(root, nodes, lookup) {
    const field = this.node.entry, qualified = declaration(field).qualified;
    const versions = nodes.filter((n) => !n.shared && n.entry.ref.repo.toLowerCase() === field.ref.repo.toLowerCase() && n.entry.ref.path === field.ref.path && declaration(n.entry)?.qualified === qualified);
    const bar = root.createDiv({ cls: "co-access-bar" });
    const query = bar.createEl("input", { type: "search", attr: { placeholder: "筛选函数、对象或说明", "aria-label": "筛选访问" } });
    const op = bar.createEl("select", { attr: { "aria-label": "筛选操作" } });
    option(op, "全部操作", "");
    for (const item of operations) option(op, item, item);
    const version = bar.createEl("select", { attr: { "aria-label": "字段版本" } });
    const ids2 = versions.map((n) => JSON.stringify([n.path, n.entry.id]));
    versions.forEach((n, i) => option(version, (n.version || n.entry.ref.sha.slice(0, 8)) + " · " + label(n.entry.ref) + " · " + n.path, ids2[i]));
    const filter = this.filters;
    query.value = filter.query;
    op.value = filter.op;
    version.value = ids2.includes(filter.version) ? filter.version : JSON.stringify([this.node.path, field.id]);
    const lifecycle = bar.createEl("label", { text: "按生命周期排序" }).createEl("input", { type: "checkbox" });
    lifecycle.checked = !!filter.lifecycle;
    const count = root.createDiv({ cls: "co-parent-help" });
    const list = root.createDiv({ cls: "co-index-results co-access-list" });
    const render = () => {
      list.empty();
      const target = versions[version.selectedIndex];
      if (!target) return;
      const all = lookup.to(target);
      const matches = all.filter((r) => (!op.value || op.value === r.access.operation) && [r.owner.entry.title, r.source.entry.title, r.source.entry.ref.path, r.access.object, r.access.note].join(" ").toLowerCase().includes(query.value.trim().toLowerCase()));
      if (lifecycle.checked) {
        const order = ["初始化", "读取", "校验", "写入", "释放", "其他"];
        matches.sort((a3, b) => order.indexOf(a3.access.operation) - order.indexOf(b.access.operation));
      }
      count.textContent = "仅统计本库明确记录的访问 · " + matches.length + " / " + all.length + " · " + target.entry.ref.sha.slice(0, 8);
      for (const r of matches) {
        const a3 = r.access;
        if (this.actions.excerpt) {
          const add2 = list.createEl("label", { text: "加入摘录篮 " }).createEl("input", { type: "checkbox" });
          add2.onchange = async () => {
            try {
              const latest = await this.snapshot();
              const current = latest.nodes.find((n) => n.path === r.source.path && n.entry.id === r.source.entry.id);
              if (!current || current.duplicateId || current.entry.ref.url !== r.source.entry.ref.url || current.entry.detail !== r.source.entry.detail) throw Error("访问已变化，请重新打开。");
              if (this.live) this.actions.excerpt?.(current);
              add2.disabled = true;
            } catch (e) {
              add2.checked = false;
              message(e);
            }
          };
        }
        const b = button3(list, "", () => {
          this.filters = { lifecycle: lifecycle.checked, query: query.value, op: op.value, version: version.value, scroll: list.scrollTop };
          void this.jump(r.source, a3.line);
        }, "co-index-result");
        b.createEl("strong", { text: [a3.operation, a3.object, r.owner.entry.title].filter(Boolean).join(" · ") });
        b.createSpan({ cls: "co-index-meta", text: r.source.entry.ref.path + " L" + a3.line + (r.source === r.owner ? "" : " · " + r.source.entry.title) });
        if (a3.note) b.createSpan({ text: a3.note });
      }
      if (!matches.length) list.createDiv({ cls: "co-parent-help", text: all.length ? "没有符合筛选的访问。" : "在函数源码上选行，点击「关联字段」开始记录。" });
    };
    query.oninput = lifecycle.onchange = op.onchange = version.onchange = () => {
      render();
      list.scrollTop = 0;
    };
    render();
    list.scrollTop = filter.scroll;
  }
  saved(before, target, operation, line) {
    const view = this.view, after = view.state.doc;
    const fragment = createFragment();
    fragment.append((before === after ? "已有关联" : "已关联") + " · L" + line + " " + operation + " " + declaration(target.entry).qualified + " ");
    if (before !== after) {
      const revert = createEl("button");
      revert.textContent = "撤销";
      revert.onclick = () => {
        if (!view.dom.isConnected || view.state.doc !== after || view.state.readOnly || !(0, import_commands5.undo)(view)) {
          new import_obsidian32.Notice("笔记已变化，请在原笔记中撤销。");
          return;
        }
        revert.disabled = true;
        revert.textContent = "已撤销";
      };
      fragment.append(revert);
    }
    new import_obsidian32.Notice(fragment, 8e3);
  }
  forward(root, nodes, rows) {
    const { entry, path } = this.node;
    const scope = (key3) => "access:" + noteScope(this.app, key3);
    const recentKey = scope("recent");
    const pendingKey = scope(JSON.stringify([path, entry.id, entry.ref.url]));
    const read2 = (key3) => {
      try {
        const data = JSON.parse(readState(this.view.dom.ownerDocument.defaultView?.localStorage, key3) || "[]");
        return Array.isArray(data) ? data : [];
      } catch {
        return [];
      }
    };
    const write2 = (key3, value) => {
      try {
        const storage = this.view.dom.ownerDocument.defaultView?.localStorage;
        if (!storage) return false;
        writeState(storage, key3, JSON.stringify(value));
        return true;
      } catch {
        return false;
      }
    };
    const recent = read2(recentKey).filter((k) => typeof k === "string");
    const pending2 = () => read2(pendingKey).filter((p) => !!p && typeof p === "object" && "text" in p && typeof p.text === "string" && "line" in p && typeof p.line === "number" && Number.isSafeInteger(p.line) && p.line >= entry.ref.start && p.line <= entry.ref.end);
    const other = (s) => pending2().filter((p) => p.line !== s.line || p.text !== s.text);
    const queue = root.createDiv({ cls: "co-pending-fields" });
    const editor = root.createDiv({ cls: "co-access-editor" });
    const list = root.createDiv({ cls: "co-index-results co-access-list" });
    const edit = (prior) => {
      editor.empty();
      const source = this.node.entry;
      const selected = prior ? void 0 : this.accessSelection;
      if (selected) editor.createEl("pre", { cls: "co-access-selection", text: selected.text.trim() });
      const expr = expressions(selected?.text.split("\n")[0] || "");
      const initial = expr.length === 1 ? expr[0] : void 0;
      const quick = editor.createDiv({ cls: "co-quick-fields" });
      const form = editor.createEl("details", { cls: "co-access-more" });
      form.createEl("summary", { text: "搜索字段、填写说明或从声明归档" });
      const bar = form.createDiv({ cls: "co-access-bar" });
      const line = bar.createEl("label", { text: "访问行" }).createEl("input", { type: "number", cls: "co-access-line" });
      line.min = String(source.ref.start);
      line.max = String(source.ref.end);
      line.value = String(prior?.line ?? selected?.line ?? source.ref.start);
      const op = bar.createEl("label", { text: "操作" }).createEl("select", { cls: "co-access-op" });
      for (const item of operations) option(op, item, item);
      op.value = prior?.operation || "读取";
      const object = bar.createEl("label", { text: "对象表达式" }).createEl("input", { type: "text", cls: "co-access-object" });
      object.value = prior?.object || initial?.object || "";
      const query = form.createEl("label", { text: "字段名、块引用或定义永久链接" }).createEl("input", { type: "search", cls: "co-field-search" });
      query.value = prior?.qualified || initial?.field || "";
      const candidates = form.createEl("select", { cls: "co-field-choices", attr: { "aria-label": "同版本字段" } });
      const info = form.createDiv({ cls: "co-parent-help" });
      let choices = [];
      const note2 = form.createEl("label", { text: "场景、适用条件或说明（可选）" }).createEl("input", { type: "text", cls: "co-access-note" });
      note2.value = prior?.note || "";
      const controls = form.createDiv({ cls: "co-access-bar" });
      const create = button3(controls, "从声明归档…", () => {
        const ref = parseRef(query.value.trim());
        if (!ref || !sameRevision(ref, source.ref)) {
          new import_obsidian32.Notice("请粘贴同仓库、同提交的字段声明永久链接。");
          return;
        }
        this.actions.create(ref, (n) => {
          if (!this.live || !editor.contains(query)) return;
          if (!declaration(n.entry)?.field) {
            new import_obsidian32.Notice("已归档，请选择具体字段后关联。");
            return;
          }
          query.value = declaration(n.entry).qualified;
          if (!nodes.some((t) => t.path === n.path && t.entry.id === n.entry.id)) nodes.push(n);
          render(n);
          info.textContent = "字段已保存至 " + n.path + "，确认下方关联后写入来源。";
        });
      });
      const renderQuick = () => {
        quick.empty();
        quick.hidden = !!prior || !selected || !choices.length || !query.value.trim();
        if (quick.hidden) return;
        const picks = quick.createDiv({ cls: "co-quick-picks" });
        for (const [i, n] of choices.entries()) {
          const d = declaration(n.entry);
          const pick = button3(picks, "", () => {
            candidates.value = String(i);
            renderQuick();
          }, "co-quick-pick");
          pick.setAttribute("aria-pressed", String(candidates.value === String(i)));
          pick.createEl("strong", { text: d.qualified });
          pick.createSpan({ text: n.entry.ref.path + " " + label(n.entry.ref) + (recent.includes(fieldKey(n)) ? " · 最近" : "") });
          if (choices.length > 1) pick.createSpan({ text: n.path });
        }
        const actions = quick.createDiv({ cls: "co-quick-ops" });
        actions.createSpan({ text: candidates.value ? "选择操作并保存" : "先选择字段" });
        for (const operation of operations) {
          const b = button3(actions, operation, () => {
            op.value = operation;
            save.click();
          }, "co-quick-op");
          b.dataset.operation = operation;
          b.disabled = !candidates.value;
        }
      };
      candidates.onchange = renderQuick;
      const render = (preferred, inferred = false) => {
        choices = fieldChoices(nodes, this.node, query.value, this.resolve, recent);
        const exact = inferred ? choices.filter((n) => declaration(n.entry).field.split(".").at(-1) === query.value) : [];
        if (exact.length) choices = exact;
        candidates.empty();
        const pick = preferred && choices.findIndex((n) => n.path === preferred.path && n.entry.id === preferred.entry.id);
        const manualPick = choices.length !== 1 || !query.value.trim() || inferred && !exact.length;
        if (manualPick) option(candidates, choices.length ? "请选择字段" : "未找到同版本字段", "");
        choices.forEach((n, i) => option(candidates, declaration(n.entry).qualified + " · " + n.entry.ref.path + " " + label(n.entry.ref) + " · " + n.path, String(i)));
        if (pick !== void 0 && pick >= 0) candidates.value = String(pick);
        info.textContent = choices.length ? "同一提交 · " + choices.length + " 个候选" : "未找到同版本字段。若访问的是宏或别名，请搜索实际成员。也可粘贴字段声明的源码永久链接，先归档再关联。";
        create.hidden = !parseRef(query.value.trim());
        if (!choices.length || !selected || prior || !query.value.trim() || inferred && !exact.length) form.open = true;
        renderQuick();
      };
      query.oninput = () => render();
      if (expr.length > 1) {
        const options = editor.createDiv({ cls: "co-access-bar" });
        for (const x of expr) button3(options, x.object + " → " + x.field, () => {
          query.value = x.field;
          object.value = x.object;
          render(void 0, true);
        });
        quick.before(options);
      }
      if (selected) button3(editor, "保留待处理选区", () => {
        if (!write2(pendingKey, [selected, ...other(selected)])) {
          new import_obsidian32.Notice("本机存储不可用，选区未保存。");
          return;
        }
        new import_obsidian32.Notice("已保存在本机，重新打开此节点的字段关联即可继续。");
        this.close();
      }, "co-keep-access");
      render(prior && rows.find((r) => r.access === prior && !r.error)?.target, !!initial);
      if (prior) button3(controls, "取消修改", () => edit());
      const save = button3(controls, prior ? "更新关联" : "保存关联", () => void saveAccess(), "mod-cta co-access-save");
      const saveAccess = async () => {
        if (!candidates.value) {
          new import_obsidian32.Notice("请选择字段。");
          return;
        }
        const chosen = choices[Number(candidates.value)];
        const input = { line: Number(line.value), object: object.value, operation: op.value, note: note2.value };
        save.disabled = true;
        editor.inert = true;
        try {
          const { nodes: latest, current } = await this.snapshot();
          if (!this.live || !editor.contains(query)) return;
          const target = latest.find((n) => n.path === chosen.path && n.entry.id === chosen.entry.id);
          if (!target || target.entry.ref.url !== chosen.entry.ref.url || declaration(target.entry)?.qualified !== declaration(chosen.entry)?.qualified)
            throw Error("目标已变化，请重新选择。已归档的字段仍可复用。");
          const link = this.index.target(target, current.path);
          if (!link) throw Error("字段链接尚无法解析，请稍后重试。");
          const detail = editAccess(current, accessIndex(latest, this.resolve).from(current), prior, { target, link, input });
          const before = this.view.state.doc;
          if (this.actions.commit(current, detail)) {
            const key3 = fieldKey(target);
            write2(recentKey, [key3, ...read2(recentKey).filter((x) => x !== key3)].slice(0, 24));
            if (selected && pending2().length) write2(pendingKey, other(selected));
            this.close();
            this.saved(before, target, input.operation, input.line);
          }
        } catch (err) {
          message(err);
        } finally {
          save.disabled = false;
          editor.inert = false;
        }
      };
    };
    const showPending = () => {
      queue.empty();
      for (const s of pending2()) {
        const row = queue.createDiv({ cls: "co-access-bar" });
        button3(row, "待处理 · L" + s.line + " " + s.text, () => {
          this.accessSelection = s;
          edit();
        }, "co-resume-access");
        button3(row, "移除", () => {
          if (write2(pendingKey, other(s))) showPending();
        });
      }
    };
    const focus = rows.find((r) => r.access.raw === this.accessSelection?.record);
    if (focus) {
      button3(queue, "管理本节点全部关联", () => {
        this.accessSelection = void 0;
        void this.load();
      }, "co-access-all");
    } else {
      showPending();
      edit();
    }
    for (const r of focus ? [focus] : rows) {
      const a3 = r.access, row = list.createDiv({ cls: "co-index-result-row" });
      const dest = button3(row, "", () => {
        if (r.target && !r.error) void this.jump(r.target);
      }, "co-index-result");
      dest.createEl("strong", { text: [a3.operation, a3.object, a3.qualified, "L" + a3.line].filter(Boolean).join(" · ") });
      if (r.error) {
        dest.disabled = true;
        dest.createSpan({ text: "待修复 · " + r.error + " · " + (a3.link || "链接格式异常") });
      }
      if (a3.note) dest.createSpan({ text: a3.note });
      button3(row, r.error ? "修复" : "编辑", () => edit(a3), "co-access-edit");
      const remove = button3(row, "解除", () => {
        if (this.actions.commit(this.node, editAccess(this.node, rows, a3))) this.close();
      }, "co-access-unlink");
      remove.title = "只解除这条关联，可撤销";
    }
  }
};

// src/version.ts
var MAX_CANDIDATES = 30;
function versionTarget(original, input) {
  input = input.trim();
  const explicit = parseRef(input);
  const ref = explicit || (/^[a-fA-F0-9]{40}$/.test(input) ? parseRef(original.url.replace("/blob/" + original.sha + "/", "/blob/" + input + "/")) : null);
  if (!ref || ref.repo.toLowerCase() !== original.repo.toLowerCase() || ref.sha === original.sha)
    throw Error("请输入同一仓库、不同提交的完整 40 位 SHA 或源码永久链接。");
  return { ref, explicit: !!explicit };
}
function exactRanges(needle, lines, within) {
  if (!needle.length || !needle.some((s) => s.trim())) return [];
  const prefix3 = new Uint32Array(needle.length);
  for (let i = 1, j2 = 0; i < needle.length; i++) {
    while (j2 && needle[i] !== needle[j2]) j2 = prefix3[j2 - 1];
    if (needle[i] === needle[j2]) j2++;
    prefix3[i] = j2;
  }
  const found = [];
  for (let n = within.start, j2 = 0; n <= within.end; n++) {
    while (j2 && lines[n - 1] !== needle[j2]) j2 = prefix3[j2 - 1];
    if (lines[n - 1] === needle[j2]) j2++;
    if (j2 === needle.length) {
      found.push({ start: n - j2 + 1, end: n });
      j2 = prefix3[j2 - 1];
      if (found.length >= MAX_CANDIDATES) break;
    }
  }
  return found;
}
function versionCandidates(oldRef, newRef, oldLines, newLines, title) {
  const found = /* @__PURE__ */ new Map();
  const add2 = (r, reason) => {
    const key3 = r.start + ":" + r.end;
    if (!found.has(key3)) found.set(key3, { ...r, reason });
  };
  for (const r of exactRanges(snippet(oldLines, oldRef), newLines, { start: 1, end: newLines.length })) add2(r, "原选区文本完全相同");
  let name2 = /^\s*([A-Za-z_]\w*)\s*\(.*\)\s*$/.exec(title)?.[1];
  if (supportsStructure(oldRef.path)) {
    const scan = scanSource(oldLines, oldRef.path), fn2 = scan.functionAt(oldRef.start);
    if (fn2 && fn2.start === oldRef.start && fn2.close.line === oldRef.end) {
      const header = scan.clean.slice(fn2.start - 1, fn2.open.line - 1).concat(scan.clean[fn2.open.line - 1].slice(0, fn2.open.column)).join(" ");
      const inferred = /\.rs$/i.test(oldRef.path) ? /\bfn\s+([a-zA-Z_]\w*)/.exec(header)?.[1] : /\b([a-zA-Z_]\w*)\s*\(/.exec(header)?.[1];
      if (inferred) name2 = inferred;
    }
  }
  if (name2 && supportsStructure(newRef.path) && supportsStructure(oldRef.path)) {
    const old = localFunctions(oldLines, name2, oldRef.path);
    if (old.some((r) => r.start === oldRef.start && r.end === oldRef.end))
      for (const r of localFunctions(newLines, name2, newRef.path)) add2(r, "同名函数（需核对实现和所属类型）");
  }
  return [...found.values()].slice(0, MAX_CANDIDATES);
}
function parseRange(input, max) {
  const m = /^L?([1-9]\d*)(?:\s*[-–:]\s*L?([1-9]\d*))?$/.exec(input.trim());
  if (!m) return;
  const start2 = Number(m[1]), end2 = Number(m[2] || m[1]);
  if (Number.isSafeInteger(start2) && Number.isSafeInteger(end2) && start2 <= end2 && end2 <= max) return { start: start2, end: end2 };
}
function rangeText(r) {
  return r.start === r.end ? String(r.start) : r.start + "-" + r.end;
}
function mapRange(old, oldLines, newLines, inside) {
  return exactRanges(oldLines.slice(old.start - 1, old.end), newLines, inside);
}
function mapLine(line, oldLines, newLines, oldRange, newRange) {
  const value = oldLines[line - 1];
  if (value === void 0) return { kind: "missing", candidates: [] };
  const oldMatches = exactRanges([value], oldLines, oldRange);
  const candidates = exactRanges([value], newLines, newRange).map((r) => r.start);
  if (value.trim() && oldMatches.length === 1 && candidates.length === 1) return { kind: "exact", line: candidates[0], candidates };
  for (const radius of [1, 2, 3]) {
    const start2 = Math.max(oldRange.start, line - radius), end2 = Math.min(oldRange.end, line + radius);
    if (start2 === end2) continue;
    const context = oldLines.slice(start2 - 1, end2);
    const from = exactRanges(context, oldLines, oldRange), to = exactRanges(context, newLines, newRange);
    if (from.length === 1 && to.length === 1) return { kind: "exact", line: to[0].start + line - start2, candidates: to.map((r) => r.start + line - start2) };
  }
  if (candidates.length) return { kind: "ambiguous", candidates };
  if (line > oldRange.start && line < oldRange.end) {
    const unique = (n) => {
      const pattern = [oldLines[n - 1]];
      const a3 = exactRanges(pattern, oldLines, oldRange), b = exactRanges(pattern, newLines, newRange);
      return a3.length === 1 && b.length === 1 ? b[0].start : void 0;
    };
    const before = unique(line - 1), after = unique(line + 1);
    if (before !== void 0 && after !== void 0 && after > before) {
      if (after === before + 1) return { kind: "deleted", candidates: [] };
      return { kind: "changed", candidates: Array.from({ length: Math.min(after - before - 1, MAX_CANDIDATES) }, (_2, i) => before + i + 1) };
    }
  }
  return { kind: "missing", candidates: [] };
}
function versionDiff(oldRef, newRef, oldLines, newLines) {
  const a3 = snippet(oldLines, oldRef), b = snippet(newLines, newRef);
  if (!a3.length || !b.length) throw Error("选区超出源码范围。");
  const rows = [];
  const pushA = (i2) => rows.push({ kind: "remove", old: oldRef.start + i2, text: a3[i2] });
  const pushB = (j3) => rows.push({ kind: "add", next: newRef.start + j3, text: b[j3] });
  if ((a3.length + 1) * (b.length + 1) > 15e5) {
    a3.forEach((_2, i2) => pushA(i2));
    b.forEach((_2, j3) => pushB(j3));
    return { rows, coarse: true };
  }
  const cols = b.length + 1, dp = new Uint32Array((a3.length + 1) * cols);
  for (let i2 = a3.length - 1; i2 >= 0; i2--) for (let j3 = b.length - 1; j3 >= 0; j3--)
    dp[i2 * cols + j3] = a3[i2] === b[j3] ? 1 + dp[(i2 + 1) * cols + j3 + 1] : Math.max(dp[(i2 + 1) * cols + j3], dp[i2 * cols + j3 + 1]);
  let i = 0, j2 = 0;
  while (i < a3.length || j2 < b.length) {
    if (i < a3.length && j2 < b.length && a3[i] === b[j2]) {
      rows.push({ kind: "same", old: oldRef.start + i, next: newRef.start + j2, text: a3[i] });
      i++;
      j2++;
    } else if (i < a3.length && (j2 === b.length || dp[(i + 1) * cols + j2] >= dp[i * cols + j2 + 1])) pushA(i++);
    else pushB(j2++);
  }
  return { rows, coarse: false };
}
function migratedRef(target, r) {
  return fileRange(target, r.start, r.end);
}
function inVersion(root, ref) {
  return sameFile(root, ref);
}

// src/version-copy.ts
function versionCopy(tree, id, choices) {
  return versionCopies(tree, [{ id, choices }], "", "todo");
}
function versionCopies(tree, copies, alias, changedStatus = "review") {
  const used = new Set(Array.from(tree.text.matchAll(/\^(co-[a-zA-Z0-9-]+)\s*$/gm), (m) => m[1]));
  const plans = copies.map((c) => prepareCopy(tree, c.id, c.choices, alias, used, changedStatus));
  const change = { ...plans[0].change };
  for (const plan of plans.slice(1)) change.insert += "\n" + plan.change.insert.trimStart();
  const nextText = applyText(tree.text, [change]), next = new OutlineTree(nextText);
  tree.verifyProtected(next);
  if (!nextText.startsWith(tree.text) || next.nodes.length !== tree.nodes.length + copies.reduce((n, c) => n + c.choices.length, 0))
    throw Error("复制将改变原分析或节点边界，已取消。");
  const parents = /* @__PURE__ */ new Map();
  for (const plan of plans) plan.verify(next, parents);
  return { change, id: plans[0].id, parents };
}
function prepareCopy(tree, id, choices, alias, used, changedStatus) {
  const exported = tree.exportSubtree(id), root = exported.root;
  if (choices.length !== exported.nodes.length || choices.some((c, i) => c.entry !== exported.nodes[i].entry))
    throw Error("迁移计划与原节点不一致，请重新生成。");
  const ids2 = /* @__PURE__ */ new Map();
  const changes = exported.nodes.map((n, i) => {
    const e = n.entry, c = choices[i], nextId = allocateId(used);
    used.add(nextId);
    ids2.set(e.id, nextId);
    const raw = tree.text.slice(e.from, e.to);
    const value = { ...e, ref: c.ref, lineNotes: c.notes, status: c.changed ? changedStatus : e.status, parentId: n.parent?.entry.id || "" };
    const serialized = nodeText(value, e.id, e.indent, raw, e);
    const split = serialized.indexOf("\n"), head = split < 0 ? serialized : serialized.slice(0, split);
    if (!head.match(/\^co-[a-zA-Z0-9-]+\s*$/)) throw Error("无法确认节点块 ID。");
    const clean = head.replace(/[ \t]+<!--\s*co-reuse\s(?:(?!-->).)*-->/g, "");
    const insert = clean.replace(/\^co-[a-zA-Z0-9-]+(\s*)$/, "^" + nextId + "$1") + (split < 0 ? "" : serialized.slice(split));
    return { from: e.from - root.entry.from, to: e.to - root.entry.from, insert };
  });
  const content = applyText(exported.text, changes);
  const allocated = new Set(ids2.values());
  for (const match of content.matchAll(/\s\^([a-zA-Z0-9-]+)[ \t]*$/gm))
    if (!allocated.has(match[1])) throw Error("子树正文包含其他块 ID，请先单独整理后迁移。");
  const title = root.entry.title + " · " + (alias || choices[0].ref.sha.slice(0, 8));
  const { change } = tree.insertSubtree(content, root.entry.indent, title);
  function verify2(next, parents) {
    for (const [i, n] of exported.nodes.entries()) {
      const c = choices[i], id2 = ids2.get(n.entry.id), copy = next.byId.get(id2), parent = n === root ? "" : ids2.get(n.parent.entry.id);
      if (!copy || copy.entry.unsafeMetadata || (copy.parent?.entry.id || "") !== parent || copy.entry.ref.url !== c.ref.url || copy.entry.title !== n.entry.title || copy.entry.note !== n.entry.note || copy.entry.detail !== n.entry.detail || copy.entry.kind !== n.entry.kind || copy.entry.target !== n.entry.target || styleMarker(copy.entry.style) !== styleMarker(n.entry.style) || copy.entry.status !== (c.changed ? changedStatus : n.entry.status) || JSON.stringify(copy.entry.unknownMetadata) !== JSON.stringify(n.entry.unknownMetadata.filter((t) => !isReuse(t))) || !sameNotes(copy.entry.lineNotes, c.notes))
        throw Error("复制后节点校验失败：" + n.entry.title);
      parents.set(id2, parent);
    }
  }
  return { change, id: ids2.get(root.entry.id), verify: verify2 };
}

// src/file-version.ts
function sourceGroups(tree) {
  const groups = /* @__PURE__ */ new Map();
  for (const { entry: e, parent } of tree.nodes) {
    if (parent || e.kind !== "function") continue;
    for (const from of [e.ref, ...bindings(e).map((b) => b.ref)]) {
      const key3 = from.url.split("#")[0];
      if (!groups.has(key3)) groups.set(key3, []);
      groups.get(key3).push({ entry: e, from });
    }
  }
  return [...groups.values()];
}
function definitions2(lines, path) {
  const result = /* @__PURE__ */ new Map();
  if (!supportsStructure(path)) return result;
  const { pairs, clean } = scanSource(lines, path);
  for (const p of pairs) {
    if (!p.functionBody) continue;
    const header = clean.slice(p.start - 1, p.open.line - 1).concat(clean[p.open.line - 1].slice(0, p.open.column)).join(" ");
    const name2 = "name" in p && typeof p.name === "string" ? p.name : /\b([A-Za-z_]\w*)\s*\(/.exec(header)?.[1];
    if (!name2) continue;
    if (!result.has(name2)) result.set(name2, []);
    result.get(name2).push({ start: p.uncertain ? 0 : p.start, end: p.close.line });
  }
  return result;
}
function equal(a3, b, old, next) {
  return a3.end - a3.start === b.end - b.start && old.slice(a3.start - 1, a3.end).every((s, i) => s === next[b.start + i - 1]);
}
function migrate(tree, entry, original, target, old, next) {
  const mapped = /* @__PURE__ */ new Map();
  for (const { entry: canonical, parent } of tree.exportSubtree(entry.id).nodes) {
    if (!contains(entry.ref, canonical.ref) || canonical !== entry && canonical.kind === "function")
      throw Error(canonical.title + " 含独立函数或超出函数范围，请单独核对");
    const e = offsetEntry(canonical, entry.ref, original);
    let ref = target;
    if (parent) {
      const from = offsetEntry(parent.entry, entry.ref, original).ref, to = mapped.get(parent.entry.id);
      if (!contains(from, e.ref)) throw Error(e.title + " 超出父节点");
      if (!to.changed) ref = offsetEntry(e, from, to.ref).ref;
      else {
        const hits = mapRange(e.ref, old, next, to.ref);
        if (hits.length === 1 && mapRange(e.ref, old, old, from).length === 1) ref = fileRange(target, hits[0].start, hits[0].end);
        else {
          const locate = (line) => {
            const m = mapLine(line, old, next, from, to.ref);
            if (m.kind === "exact") return m.line;
            if (m.kind === "changed" && m.candidates.length === 1) return m.candidates[0];
          };
          const a3 = locate(e.ref.start), b = locate(e.ref.end);
          if (!a3 || !b || b < a3) throw Error(e.title + " 边界不明确");
          ref = fileRange(target, a3, b);
        }
      }
    }
    const changed2 = !equal(e.ref, ref, old, next), notes2 = /* @__PURE__ */ new Map();
    for (const [line, note2] of e.lineNotes) {
      if (line < e.ref.start || line > e.ref.end) throw Error(e.title + " 批注越界");
      const dest = changed2 ? mapLine(line, old, next, e.ref, ref).line : line + ref.start - e.ref.start;
      if (!dest || notes2.has(dest)) throw Error(e.title + " 的 L" + line + " 批注需手动定位");
      notes2.set(dest, note2);
    }
    mapped.set(e.id, { entry: canonical, ref, changed: changed2, notes: notes2 });
  }
  return [...mapped.values()];
}
function planFile(tree, source, target, old, next, known = []) {
  if (target.repo.toLowerCase() !== source.repo.toLowerCase() || target.path !== source.path || target.sha === source.sha)
    throw Error("请选择同一仓库、同一路径的另一个提交。");
  const before = definitions2(old, source.path), after = definitions2(next, target.path);
  const names = /* @__PURE__ */ new Map();
  for (const [name2, ranges] of before) if (ranges.length === 1) names.set(ranges[0].start + ":" + ranges[0].end, name2);
  const roots = sourceGroups(tree).find((g2) => sameFile(source, g2[0].from)) || [];
  const existing = /* @__PURE__ */ new Set(), groups = /* @__PURE__ */ new Set();
  for (const e of [...tree.nodes.map((n) => n.entry), ...known]) {
    if (e.kind !== "function" || e.ref.path !== target.path || e.ref.repo.toLowerCase() !== target.repo.toLowerCase()) continue;
    for (const ref of [e.ref, ...bindings(e).map((b) => b.ref)]) {
      if (ref.sha !== target.sha) continue;
      existing.add(ref.start + ":" + ref.end);
      const group = groupId(e);
      if (group) groups.add(group);
    }
  }
  const rows = roots.map(({ entry, from: original }) => {
    const row = { entry, from: original, kind: "manual", reason: "原函数范围或名称不唯一", choices: [] };
    const name2 = names.get(original.start + ":" + original.end);
    if (!name2) return row;
    const matches = after.get(name2);
    if (matches?.length !== 1 || !matches[0].start) return { ...row, reason: matches ? "目标定义不唯一或结构不确定" : "未找到同名定义" };
    const ref = row.target = fileRange(target, matches[0].start, matches[0].end);
    if (existing.has(ref.start + ":" + ref.end) || groups.has(groupId(entry) || ""))
      return { ...row, kind: "exists", reason: "目标版本已有分析" };
    try {
      if (tree.nodes.length !== tree.byId.size) throw Error("本篇存在重复块 ID，请先修复");
      if (entry.unknownMetadata.filter(isReuse).length !== bindings(entry).length) throw Error("已有复用信息失效，请检查原链接");
      row.choices = migrate(tree, entry, original, ref, old, next);
      const changed2 = row.choices.filter((c) => c.changed).length;
      if (changed2) return { ...row, kind: "review", reason: changed2 + " 个节点源码变化，复制后待复审" };
      const shift = ref.start - original.start;
      return { ...row, kind: shift ? "shift" : "same", reason: shift ? "仅行号偏移 " + (shift > 0 ? "+" : "") + shift : "源码与行号相同" };
    } catch (error) {
      return { ...row, reason: error instanceof Error ? error.message : String(error) };
    }
  });
  for (const row of rows) if (row.target && rows.some((r) => r !== row && r.target?.url === row.target?.url)) {
    row.kind = "manual";
    row.reason = "多份分析指向相同目标，请单独核对";
    row.choices = [];
  }
  return rows;
}
function applyFile(tree, picks, alias) {
  alias = alias.trim();
  if (alias.length > 80 || hasControlCharacter(alias) || /[<>#[\]]/.test(alias)) throw Error("版本别名需为不含标记的单行文本，最多 80 个字符。");
  const changes = [], copies = [];
  const selected = /* @__PURE__ */ new Set();
  for (const { row, action } of picks) {
    if (action === "skip") continue;
    const e = row.entry, id = e.id;
    if (!row.target || !row.choices.length || tree.byId.get(id)?.entry !== e || selected.has(row.target.url) || row.kind === "manual" || row.kind === "exists") throw Error("迁移计划已失效，请重新预览。");
    selected.add(row.target.url);
    let metadata2 = groupId(e) ? "" : " <!-- co-group " + id + " -->";
    if (action === "share") {
      if (row.choices.some((c) => c.changed)) throw Error("源码有变化，无法共享分析。");
      metadata2 += " " + reuseMarker(e.ref, row.target, alias);
    } else copies.push({ id, choices: row.choices });
    if (metadata2) {
      const head = tree.text.slice(e.from, e.to).split("\n")[0];
      const marker = /[ \t]+\^co-[\w-]+[ \t]*$/.exec(head);
      if (!marker) throw Error("节点头已变化，请重新预览。");
      const from = e.from + marker.index;
      changes.push({ from, to: from, insert: metadata2 });
    }
  }
  if (!selected.size) throw Error("请选择需要迁移的函数。");
  const updated = new OutlineTree(applyText(tree.text, changes));
  tree.verifyProtected(updated);
  if (updated.nodes.length !== tree.nodes.length) throw Error("复用将改变原节点边界。");
  for (const { row, action } of picks) if (action === "share") {
    const e = updated.byId.get(row.entry.id)?.entry;
    if (!e || e.unsafeMetadata || !bindings(e).some((b) => b.ref.url === row.target?.url)) throw Error("复用信息校验失败。");
  }
  if (copies.length) {
    const { change } = versionCopies(updated, copies.map((c) => ({ id: c.id, choices: c.choices.map((choice2) => ({
      ...choice2,
      entry: updated.byId.get(choice2.entry.id).entry
    })) })), alias);
    changes.push({ from: tree.text.length, to: tree.text.length, insert: change.insert });
  }
  return changes;
}

// src/file-version-modal.ts
var FileVersionModal = class extends CodeOutlineModal {
  constructor(app, store, tree, initial, hooks, input = "") {
    super(app, "version");
    this.store = store;
    this.tree = tree;
    this.initial = initial;
    this.hooks = hooks;
    this.input = input;
    this.generation = 0;
  }
  onClose() {
    this.generation++;
    this.contentEl.empty();
  }
  onOpen() {
    const root = this.contentEl, groups = sourceGroups(this.tree);
    root.addClass("co-modal", "co-version-modal", "co-file-version");
    root.createEl("h2", { text: "按源码文件批量迁移分析" });
    if (!groups.length) {
      root.createDiv({ text: "本篇没有独立的函数节点。请先按源码归档或标记函数。" });
      return;
    }
    root.createDiv({ cls: "co-parent-help", text: "仅处理本篇已记录的顶层函数。共享分析沿用原块 ID，修改原分析会同步到共享版本。独立副本使用新 ID，保留原有引用。" });
    const file = root.createEl("select", { attr: { "aria-label": "原文件与版本" } });
    groups.forEach(([e, ...rest], i) => {
      const r = e.from;
      file.createEl("option", { text: r.repo + "/" + r.path + " · " + r.sha.slice(0, 12) + " · " + (rest.length + 1) + " 个函数" }).value = String(i);
      if (this.initial?.ref.url.split("#")[0] === r.url.split("#")[0]) file.value = String(i);
    });
    const target = root.createEl("input", { type: "text", cls: "co-version-target", attr: { "aria-label": "目标提交", placeholder: "目标 40 位 SHA 或同文件永久链接" } });
    target.value = this.input;
    const alias = root.createEl("input", { type: "text", attr: { "aria-label": "目标版本别名", placeholder: "版本别名（可选，如 Linux 6.18）" } });
    const load = root.createEl("button", { type: "button", text: "预览文件迁移", cls: "co-file-load" });
    const message2 = root.createDiv({ cls: "co-parent-help", attr: { "aria-live": "polite" } });
    const result = root.createDiv({ cls: "co-file-results" });
    const reset = () => {
      this.generation++;
      load.disabled = false;
      result.empty();
      message2.textContent = "";
    };
    target.oninput = file.onchange = reset;
    load.onclick = async () => {
      reset();
      const token = this.generation;
      message2.textContent = "正在核对源码和已有记录…";
      load.disabled = true;
      try {
        const source = groups[Number(file.value)][0].from, ref = versionTarget(source, target.value).ref;
        if (ref.path !== source.path) throw Error("文件路径发生变化，请使用单节点对比。");
        const [old, next, known] = await Promise.all([this.store.get(source), this.store.get(ref, false), this.hooks.known()]);
        if (token !== this.generation) return;
        const rows = planFile(this.tree, source, ref, old, next, known);
        const picks = rows.map((row) => ({ row, action: row.kind === "same" || row.kind === "shift" ? "share" : "skip" }));
        const summary = result.createDiv({ cls: "co-file-summary" });
        const controls = result.createDiv({ cls: "co-file-actions" });
        const selects = [];
        const refresh = () => {
          const count = (a3) => picks.filter((p) => p.action === a3).length;
          summary.textContent = "共享 " + count("share") + " · 独立副本 " + count("copy") + " · 跳过 " + count("skip");
          save.disabled = count("skip") === picks.length;
          selects.forEach((s, i) => s.value = picks[i].action);
        };
        controls.createEl("button", { type: "button", text: "包含可复审副本" }).onclick = () => {
          for (const p of picks) if (p.row.kind === "review") p.action = "copy";
          refresh();
        };
        controls.createEl("button", { type: "button", text: "全部跳过" }).onclick = () => {
          for (const p of picks) p.action = "skip";
          refresh();
        };
        for (const p of picks) {
          const { entry: e, target: to, kind, reason, choices } = p.row;
          const item = result.createDiv({ cls: "co-file-row" });
          item.dataset.kind = kind;
          const body = item.createDiv();
          body.createEl("strong", { text: e.title });
          body.createDiv({ text: label(p.row.from) + (to ? " → " + label(to) : "") + " · " + reason });
          const select = item.createEl("select", { attr: { "aria-label": e.title + " 迁移方式" } });
          selects.push(select);
          select.createEl("option", { text: "跳过" }).value = "skip";
          if (kind === "same" || kind === "shift") select.createEl("option", { text: "共享分析" }).value = "share";
          if (choices.length) select.createEl("option", { text: kind === "review" ? "复制待复审" : "独立副本" }).value = "copy";
          select.disabled = !choices.length;
          select.onchange = () => {
            p.action = select.value;
            refresh();
          };
          if (kind === "manual") body.createEl("button", { type: "button", text: "转到单独对比（放弃本次预览）" }).onclick = () => {
            this.close();
            this.hooks.manual(e, ref.sha);
          };
          if (to && (kind === "review" || kind === "manual")) {
            const details = item.createEl("details");
            details.createEl("summary", { text: "查看节点和源码差异" });
            details.ontoggle = () => {
              if (!details.open || details.childElementCount > 1) return;
              for (const c of choices) details.createDiv({ text: (c.changed ? "待复审 · " : "沿用 · ") + c.entry.title + " " + label(c.ref) });
              const diff = versionDiff(p.row.from, to, old, next), code = details.createDiv({ cls: "co-version-diff" });
              for (const line of diff.rows) {
                const r = code.createDiv({ cls: "co-version-diff-row co-diff-" + line.kind });
                r.createSpan({ text: String(line.old || "") });
                r.createSpan({ text: String(line.next || "") });
                r.createSpan({ text: line.kind === "add" ? "+" : line.kind === "remove" ? "−" : " " });
                r.createEl("code", { text: line.text || " " });
              }
            };
          }
        }
        message2.textContent = "仅逐行一致的函数默认共享。变更可能影响语义，展开差异后再选择复制。";
        const save = result.createEl("button", { type: "button", cls: "mod-cta co-file-save", text: "确认迁移" });
        refresh();
        save.onclick = async () => {
          if (save.disabled) return;
          save.disabled = true;
          try {
            const current = await this.hooks.known();
            if (token !== this.generation) return;
            const latest = planFile(this.tree, source, ref, old, next, current);
            if (picks.some((p, i) => p.action !== "skip" && latest[i].kind !== p.row.kind))
              throw Error("目标已有新分析，请重新预览。");
            if (this.hooks.commit(applyFile(this.tree, picks, alias.value))) this.close();
          } catch (error) {
            if (token === this.generation) message2.textContent = error instanceof Error ? error.message : String(error);
          } finally {
            if (token === this.generation) refresh();
          }
        };
      } catch (error) {
        if (token === this.generation) message2.textContent = error instanceof Error ? error.message : String(error);
      } finally {
        if (token === this.generation) load.disabled = false;
      }
    };
  }
};

// src/shared-reader.ts
var SharedReader = class extends CodeOutlineModal {
  constructor(app, store, nodes, selected, edit) {
    super(app, "version");
    this.store = store;
    this.nodes = nodes;
    this.selected = selected;
    this.edit = edit;
  }
  onClose() {
    this.dispose?.();
    this.contentEl.empty();
  }
  onOpen() {
    const root = this.contentEl;
    root.addClass("co-modal", "co-version-modal", "co-shared-reader");
    const first = this.nodes[0];
    root.createEl("h2", { text: first.entry.title + " · " + (first.version || first.entry.ref.sha.slice(0, 8)) });
    root.createDiv({ cls: "co-parent-help", text: "共享分析 · 目标源码 " + first.entry.ref.sha.slice(0, 12) + " · 修改原分析会同步到所有共享版本" });
    const picker = root.createEl("select", { attr: { "aria-label": "共享分析节点" } });
    for (const { entry: e } of this.nodes) picker.createEl("option", { text: label(e.ref) + " · " + e.title }).value = e.id;
    const edit = root.createEl("button", { type: "button", text: "打开原分析", cls: "co-shared-edit" });
    const copy = root.createEl("button", { type: "button" });
    const body = root.createDiv();
    const show = () => {
      this.dispose?.();
      body.empty();
      const node = this.nodes.find((n) => n.entry.id === picker.value), e = node.entry;
      copy.textContent = "引用原分析 · " + node.shared.origin.sha.slice(0, 8);
      copy.onclick = () => this.edit(node, true);
      edit.onclick = () => {
        this.close();
        this.edit(node);
      };
      body.createEl("a", { text: e.ref.path + " " + label(e.ref), attr: { href: e.ref.url, target: "_blank", rel: "noopener" } });
      if (e.note) body.createDiv({ cls: "co-shared-note", text: e.note });
      if (e.detail) body.createDiv({ cls: "co-shared-note", text: e.detail });
      this.dispose = renderPreview(body, e.ref, this.store, void 0, void 0, { notes: e.lineNotes, readOnly: true, save: () => false });
    };
    picker.value = this.selected;
    picker.onchange = show;
    show();
  }
};

// src/entry-paths.ts
var import_obsidian33 = require("obsidian");

// src/knowledge-search.ts
var identity2 = (n) => JSON.stringify([n.path, n.entry.id, n.entry.ref.url]);
var revision = (n) => n.entry.ref.repo.toLowerCase() + "@" + n.entry.ref.sha;
var collator = new Intl.Collator(void 0, { numeric: true });
var compare = collator.compare;
var fileKey = (n) => n.entry.ref.repo.toLowerCase() + "/" + n.entry.ref.path;
function nodeKind({ entry: e }) {
  const decl = declaration(e);
  return decl?.field ? "field" : decl ? "struct" : e.kind || "plain";
}
function fileLabels(nodes) {
  const files = /* @__PURE__ */ new Map();
  const counts = /* @__PURE__ */ new Map();
  for (const node of nodes) {
    const key3 = fileKey(node);
    if (files.has(key3)) continue;
    const parts2 = node.entry.ref.path.split("/");
    const labels = [parts2.slice(-2).join("/")];
    for (let i = 3; i <= parts2.length; i++) labels.push(parts2.slice(-i).join("/"));
    for (const label2 of labels) counts.set(label2, (counts.get(label2) || 0) + 1);
    files.set(key3, labels);
  }
  return new Map([...files].map(([key3, labels]) => [key3, labels.find((s) => counts.get(s) === 1) || key3]));
}
function searchRecord(node, business) {
  const title = node.entry.title;
  const lower = title.toLowerCase();
  const offset = /^(?:(?:pub|async|unsafe|struct|fn|enum|class|union|function)\s+)+/i.exec(title)?.[0].length || 0;
  const initials = [];
  for (let i = offset; i < title.length; i++) {
    if (/[\p{L}\p{N}]/u.test(title[i]) && (i === offset || /[\s_:./-]/.test(title[i - 1]) || /[a-z]/.test(title[i - 1]) && /[A-Z]/.test(title[i]))) initials.push(i);
  }
  return {
    node,
    business: business?.toLowerCase(),
    id: identity2(node),
    kind: nodeKind(node),
    revision: revision(node),
    file: fileKey(node),
    lower,
    offset,
    name: lower.slice(offset).replace(/\(\)$/, ""),
    initials,
    short: initials.map((i) => lower[i]).join(""),
    path: (fileKey(node) + "\n" + node.path).toLowerCase(),
    fields: searchFields(node).filter((v) => !!v).map((text) => ({ text, lower: text.toLowerCase() }))
  };
}
function rank(record, terms, priority) {
  const { name: name2, offset, lower, short, initials } = record;
  const positions = [];
  let score = 0, excerpt = "";
  for (const term of terms) {
    const index = lower.indexOf(term);
    if (term.length > 1 && term === short && index !== offset && index !== 0) {
      score = Math.max(score, 1.5);
      positions.push(...initials);
      continue;
    }
    if (index !== -1) {
      score = Math.max(score, term === name2 || term === lower ? 0 : index === offset || index === 0 ? 1 : 2);
      for (let i = 0; i < term.length; i++) positions.push(index + i);
      continue;
    }
    if (record.business?.includes(term)) {
      score = Math.max(score, record.business === term ? 0.5 : 2);
      continue;
    }
    const start2 = short.indexOf(term);
    if (start2 !== -1) {
      score = Math.max(score, 3);
      positions.push(...initials.slice(start2, start2 + term.length));
      continue;
    }
    let pos = offset - 1;
    const before = positions.length;
    for (let i = 0; i < term.length; i++) {
      pos = lower.indexOf(term[i], pos + 1);
      if (pos === -1) break;
      positions.push(pos);
    }
    if (pos !== -1) {
      score = Math.max(score, 4);
      continue;
    }
    positions.length = before;
    const field = record.fields.find((f) => f.lower.includes(term));
    if (!field) return;
    const path = record.path.includes(term);
    if (!excerpt || !path) {
      const at2 = field.lower.indexOf(term);
      const from = Math.max(at2 - 16, 0);
      excerpt = (from ? "…" : "") + field.text.slice(from, at2 + term.length + 36).replace(/\s+/g, " ");
    }
    score = Math.max(score, path ? 5 : 6);
  }
  return { record, score, positions, excerpt, priority };
}
function ranked(records, terms, favorites, recent) {
  const hits = [];
  const order = new Map(recent.map((id, i) => [id, i + 1]));
  for (const record of records) {
    const hit = rank(record, terms, favorites.has(record.id) ? 0 : order.get(record.id) ?? recent.length + 1);
    if (hit) hits.push(hit);
  }
  return hits.sort((a3, b) => a3.score - b.score || a3.priority - b.priority || compare(a3.record.file, b.record.file) || a3.record.node.entry.ref.start - b.record.node.entry.ref.start || compare(a3.record.node.path, b.record.node.path));
}
function highlight(el, text, positions) {
  if (!positions.length) {
    el.textContent = text;
    return;
  }
  const marked = new Set(positions);
  for (let i = 0; i < text.length; ) {
    const start2 = i++, match = marked.has(start2);
    while (i < text.length && marked.has(i) === match) i++;
    if (match) el.createEl("mark", { text: text.slice(start2, i) });
    else el.append(text.slice(start2, i));
  }
}

// src/reading-entries.ts
var empty = () => ({ up: 0, down: 0, sites: [], issues: [], uncertain: false });
function add(map, key3, edge) {
  const list = map.get(key3) ?? [];
  list.push(edge);
  map.set(key3, list);
}
function definition(node) {
  if (node.shared || node.entry.kind !== "function" || node.duplicateId || node.entry.unsafeMetadata)
    throw Error("仅可标记有效的原始函数定义。");
  return node;
}
var ReadingGraph = class {
  constructor(app, snapshot, marks) {
    this.targets = /* @__PURE__ */ new Map();
    this.incoming = /* @__PURE__ */ new Map();
    this.outgoing = /* @__PURE__ */ new Map();
    this.manual = /* @__PURE__ */ new Set();
    this.details = /* @__PURE__ */ new Map();
    const c = this.catalog = new ReferenceCatalog(app, snapshot.nodes, snapshot.failed, snapshot.conflicts);
    this.functions = snapshot.nodes.filter((n) => !n.shared && n.entry.kind === "function");
    const warn = (n, msg, up = false) => {
      const info = this.info(n);
      if (!info.issues.includes(msg)) info.issues.push(msg);
      if (up) info.uncertain = true;
    };
    for (const n of this.functions) {
      if (n.duplicateId || n.entry.unsafeMetadata) warn(n, n.duplicateId ? "块 ID 重复" : "元数据损坏", true);
      else if (marks?.has(identity2(n))) this.manual.add(n);
    }
    const raw = callEdges(c, snapshot, (site, reason, to) => {
      warn(site, reason);
      const owner = c.owner(site);
      if (owner) warn(owner, "下游失效 · " + reason);
      if (to) warn(to, "上游失效 · " + reason, true);
    });
    for (const { site, to, record } of raw.candidates) {
      warn(site, "待确认 · " + record.condition);
      warn(to, "待确认 · " + record.condition, true);
    }
    for (const [to, edges] of raw.incoming) {
      const records = /* @__PURE__ */ new Map();
      const key3 = (e) => JSON.stringify([nodeKey(e.site), e.record?.raw]);
      for (const e of edges) if (e.record) records.set(key3(e), (records.get(key3(e)) ?? 0) + 1);
      for (const e of edges) {
        const { from, site, record } = e;
        if (to.entry.kind !== "function") {
          warn(site, "目标未标记为函数定义");
          continue;
        }
        if (!sameRevision(site.entry.ref, to.entry.ref)) {
          warn(site, "跨版本或仓库");
          warn(to, "跨版本或仓库的调用现场", true);
          warn(from, "下游跨版本或仓库");
          continue;
        }
        if (record && records.get(key3(e)) > 1) {
          warn(site, "条件记录重复");
          warn(to, "条件记录重复", true);
          continue;
        }
        add(this.targets, site, e);
        if (from === site) {
          this.info(to).sites.push(site);
          warn(to, "已知调用现场，所属函数未知", true);
          continue;
        }
        add(this.incoming, to, e);
        add(this.outgoing, from, e);
      }
    }
    for (const [n, list] of this.incoming) this.info(n).up = new Set(list.map((e) => e.from)).size;
    for (const [n, list] of this.outgoing) this.info(n).down = new Set(list.map((e) => e.to)).size;
    this.tree = new CallTree(c, snapshot, { incoming: this.incoming, outgoing: this.outgoing, candidates: [], problems: raw.problems });
  }
  info(n) {
    if (!this.details.has(n)) this.details.set(n, empty());
    return this.details.get(n);
  }
  role(n, manual = this.manual) {
    if (n.shared) return "共享映射，请返回原分析";
    if (manual.has(n)) return "手动入口";
    const info = this.info(n);
    if (info.uncertain || !info.up && this.catalog.warning) return "上游待核对";
    if (info.up) return "被调用函数";
    return info.down ? "推测入口" : "未建立关系";
  }
  trace(target, manual = this.manual, through = /* @__PURE__ */ new Set()) {
    return new EntrySearch(this, target, manual, through);
  }
  verify(route) {
    const root = definition(this.catalog.current(route.root));
    for (const e of route.edges) verifyEdge(this.catalog, e);
    if (route.selected) verifyEdge(this.catalog, route.selected);
    if (route.boundary && this.role(root) !== route.boundary) throw Error("入口状态已变化，请重新追溯。");
  }
  // Only components unreachable from any visible starting point need extra
  // top-level rows. Do not enumerate paths to construct the sidebar.
  sections() {
    const sections2 = new Map(["手动入口", "推测入口", "待核对或循环", "未建立关系"].map((k) => [k, []]));
    const reached = /* @__PURE__ */ new Set();
    for (const n of this.functions) {
      const role = this.role(n);
      if (role === "被调用函数") continue;
      sections2.get(role === "上游待核对" ? "待核对或循环" : role).push(n);
      reached.add(n);
    }
    for (const n of reached) for (const e of this.outgoing.get(n) ?? []) reached.add(e.to);
    const active = /* @__PURE__ */ new Set(), cycles = /* @__PURE__ */ new Set();
    for (const start2 of this.functions) {
      if (reached.has(start2)) continue;
      const stack = [{ node: start2, index: 0 }];
      while (stack.length) {
        const frame = stack.at(-1), n = frame.node;
        reached.add(n);
        active.add(n);
        const next = this.outgoing.get(n)?.[frame.index++]?.to;
        if (!next) {
          active.delete(n);
          stack.pop();
        } else if (active.has(next)) cycles.add(next);
        else if (!reached.has(next)) stack.push({ node: next, index: 0 });
      }
    }
    for (const n of cycles) sections2.get("待核对或循环").push(n);
    return sections2;
  }
};
var EntrySearch = class {
  constructor(graph, target, manual, through) {
    this.graph = graph;
    this.manual = manual;
    this.through = through;
    this.groups = /* @__PURE__ */ new Map();
    this.cycle = false;
    this.blocked = /* @__PURE__ */ new Set();
    this.depth = 32;
    this.paused = false;
    this.work = this.walk(target);
  }
  *walk(target) {
    let queue = [{ root: target, edges: [] }];
    while (queue.length) {
      const level2 = queue;
      queue = [];
      for (const route of level2) {
        const { root, edges } = route;
        const incoming = this.graph.incoming.get(root) ?? [];
        if (this.manual.has(root) && !this.through.has(root) || !incoming.length && this.graph.role(root, this.manual) === "推测入口") {
          yield { ...route, boundary: this.graph.role(root, this.manual) };
          continue;
        }
        if (!incoming.length) {
          if (root !== target) for (const issue of this.graph.info(root).issues) this.blocked.add(root.entry.title + " · " + issue);
          continue;
        }
        if (edges.length >= this.depth) {
          this.depth += 32;
          this.paused = true;
          yield;
        }
        for (const edge of incoming) {
          if (edge.from === root || edges.some((e) => e.to === edge.from)) this.cycle = true;
          else queue.push({ root: edge.from, edges: [edge, ...edges] });
          yield;
        }
      }
    }
  }
  next() {
    let partial = true;
    this.paused = false;
    for (let steps = 0, count = 0; steps < 2e3 && count < 10; steps++) {
      const step = this.work.next();
      if (step.done) {
        partial = false;
        break;
      }
      if (this.paused) break;
      if (!step.value) continue;
      const route = step.value, root = route.root;
      if (!this.groups.has(root)) this.groups.set(root, { root, routes: [] });
      this.groups.get(root).routes.push(route);
      count++;
    }
    const groups = [...this.groups.values()].sort((a3, b) => Number(this.manual.has(b.root)) - Number(this.manual.has(a3.root)) || a3.routes[0].edges.length - b.routes[0].edges.length || compare(a3.root.entry.ref.path, b.root.entry.ref.path) || a3.root.entry.ref.start - b.root.entry.ref.start || compare(nodeKey(a3.root), nodeKey(b.root)));
    return { groups, partial, cycle: this.cycle, blocked: [...this.blocked] };
  }
};

// src/entry-paths.ts
var location2 = (n) => n.entry.ref.path + " · " + n.entry.ref.sha.slice(0, 8) + " · " + n.path + "#^" + n.entry.id;
var lineOf = (e) => e.record?.line ?? e.site.entry.ref.start;
var button4 = (host, text, run, cls = "") => {
  const b = host.createEl("button", { type: "button", text, cls });
  b.onclick = run;
  return b;
};
var EntryService = class {
  constructor(app, index, navigate) {
    this.app = app;
    this.index = index;
    this.navigate = navigate;
    this.marks = /* @__PURE__ */ new Map();
    this.listeners = /* @__PURE__ */ new Set();
    this.temporary = false;
    this.epoch = 0;
    this.revision = 0;
    this.key = "reading-entries:" + noteScope(app, "library");
    try {
      const entries = JSON.parse(readState(window.localStorage, this.key) || "[]");
      for (const { path, id, url, name: name2 } of entries) {
        if ([path, id, url, name2].every((s) => typeof s === "string")) this.marks.set(JSON.stringify([path, id, url]), name2);
      }
    } catch {
      this.temporary = true;
    }
  }
  changed() {
    this.revision++;
  }
  invalidate() {
    this.epoch++;
  }
  guard() {
    const epoch = this.epoch;
    return () => this.epoch === epoch;
  }
  build(snapshot) {
    return new ReadingGraph(this.app, snapshot, this.marks);
  }
  async fresh() {
    const revision2 = this.revision;
    const snapshot = await this.index.refresh();
    if (revision2 !== this.revision) throw Error("读取期间笔记已变化，请刷新。");
    return this.build(snapshot);
  }
  save() {
    try {
      if (this.temporary || !window.localStorage) throw Error();
      writeState(window.localStorage, this.key, JSON.stringify([...this.marks].map(([key3, name2]) => {
        const [path, id, url] = JSON.parse(key3);
        return { path, id, url, name: name2 };
      })));
    } catch {
      new import_obsidian33.Notice("本机入口存储不可用，修改仅在本次会话有效。");
    }
    this.listeners.forEach((f) => f());
  }
  remove(id) {
    this.marks.delete(id);
    this.save();
  }
  async set(node, name2, old, valid2 = () => true) {
    definition(node);
    const graph = await this.fresh();
    if (!valid2()) return;
    const id = identity2(definition(graph.catalog.current(node)));
    if (old && old !== id) {
      if (!this.marks.has(old) || this.marks.has(id)) throw Error("入口已变化或目标已有标记，请重新选择。");
      this.marks.delete(old);
    }
    this.marks.set(id, name2.trim());
    this.save();
  }
  repair(id) {
    new IndexModal(this.app, "重新绑定阅读入口 · " + (this.marks.get(id) || JSON.parse(id)[1]), async () => {
      const snap = await this.index.refresh();
      return { ...snap, nodes: snap.nodes.filter((n) => n.entry.kind === "function" && !n.duplicateId && !n.entry.unsafeMetadata) };
    }, (n) => this.set(n, this.marks.get(id) || "", id)).open();
  }
  show(node, trigger, menu = false) {
    new EntryPaths(this, node, trigger, menu).open();
  }
  async visit(node, route, line, valid2 = this.guard(), action, target) {
    const graph = await this.fresh();
    if (!valid2()) return;
    if (route) graph.verify(route);
    const fresh = graph.catalog.current(node);
    if (fresh.entry.kind !== node.entry.kind || fresh.entry.unsafeMetadata) throw Error("节点角色或元数据已变化，请刷新。");
    const revision2 = this.revision;
    await this.navigate({ node: fresh, route, line, action, target, valid: () => {
      if (!valid2()) return false;
      if (revision2 !== this.revision) throw Error("笔记已变化，请重新选择。");
      return true;
    } });
  }
};
function drawRoute(box, route, visit, current) {
  const { root, edges } = route;
  const draw = (expanded2 = false) => {
    box.empty();
    box.addClass("co-entry-route");
    const link = (n, text, line) => {
      const b = button4(box, text, () => visit(n, line), line ? "co-entry-line" : "co-entry-function");
      b.title = location2(n) + "\n" + n.entry.ref.url;
      if (current && identity2(current) === identity2(n)) {
        b.setAttribute("aria-current", "location");
        b.prepend("当前 · ");
      }
    };
    link(root, root.entry.title);
    for (const [i, e] of edges.entries()) {
      if (!expanded2 && edges.length > 3 && i < edges.length - 2) {
        if (!i) button4(box, "展开中间 " + (edges.length - 2) + " 级", () => draw(true));
        continue;
      }
      const { site, to, record } = e;
      box.createSpan({ text: "→" });
      link(site, "L" + lineOf(e), lineOf(e));
      if (record) {
        const proof = record.evidence;
        const detail = box.createEl("details");
        detail.createEl("summary", { text: "条件实现 · " + record.condition });
        detail.createEl("a", { text: "赋值依据 · " + proof.path + " L" + proof.start, attr: { href: proof.url, title: proof.url } });
      }
      link(to, to.entry.title);
    }
  };
  draw();
}
var EntryPaths = class extends CodeOutlineModal {
  constructor(service, original, trigger, menu) {
    super(service.app);
    this.service = service;
    this.original = original;
    this.trigger = trigger;
    this.menu = menu;
    this.live = false;
    this.busy = false;
    this.generation = 0;
    this.active = () => this.live && this.valid();
    this.go = (n, route, line, action, target) => void this.run(() => this.service.visit(n, route, line, this.active, action, target));
    this.valid = service.guard();
  }
  onOpen() {
    this.live = true;
    const host = this.contentEl;
    host.addClass("co-modal", "co-entry-paths");
    host.onkeydown = (e) => {
      if (e.key === "Escape" && !e.isComposing) {
        e.preventDefault();
        e.stopPropagation();
        this.close();
      }
    };
    void this.load();
  }
  onClose() {
    this.live = false;
    this.contentEl.empty();
    if (this.trigger.isConnected) this.trigger.focus({ preventScroll: true });
  }
  fail(e) {
    if (!this.live) return;
    if (!this.valid()) {
      this.close();
      return;
    }
    const host = this.contentEl;
    host.empty();
    host.createDiv({ text: e instanceof Error ? e.message : String(e), attr: { role: "alert" } });
    button4(host, "刷新", () => void this.load()).focus();
  }
  async run(task) {
    if (this.busy || !this.live) return;
    if (!this.active()) {
      this.close();
      return;
    }
    this.busy = true;
    try {
      await task();
      if (this.live) this.close();
    } catch (e) {
      this.fail(e);
    } finally {
      this.busy = false;
    }
  }
  async load() {
    const host = this.contentEl, token = ++this.generation;
    host.textContent = "正在核对调用关系…";
    try {
      const g2 = await this.service.fresh();
      if (!this.live || token !== this.generation) return;
      if (!this.active()) {
        this.close();
        return;
      }
      host.empty();
      const src = this.original;
      if (src.shared) {
        const origin2 = g2.catalog.locate(src.path, src.entry.id);
        if (origin2.entry.ref.url !== src.shared.origin.url) throw Error("原分析已更换源码");
        host.createDiv({ text: g2.role(src) + "，共享版本不继承调用路径。" });
        button4(host, "返回原分析", () => this.go(origin2)).focus();
        return;
      }
      let node = g2.catalog.current(src);
      if (node.entry.kind !== src.entry.kind || node.entry.unsafeMetadata) throw Error("节点角色已变化或元数据损坏");
      if (node.entry.kind !== "function" && node.entry.kind !== "call") {
        const owner = g2.catalog.owner(node);
        if (!owner) throw Error("当前节点没有所属函数");
        node = owner;
      }
      if (node.entry.kind === "call") this.site(g2, node);
      else this.draw(g2, node);
      host.querySelector("button")?.focus({ preventScroll: true });
    } catch (e) {
      this.fail(e);
    }
  }
  site(g2, node) {
    const host = this.contentEl, options = g2.targets.get(node) ?? [];
    if (options.length !== 1) host.createDiv({ text: "当前调用现场 · " + node.entry.title + " · " + location2(node) + " L" + node.entry.ref.start });
    for (const issue of g2.info(node).issues) host.createDiv({ text: issue });
    if (!options.length) {
      host.createDiv({ text: "没有可追溯的已确认目标。" + g2.catalog.warning });
      button4(host, "关联定义", () => this.go(node, void 0, void 0, "link"));
      return;
    }
    if (options.length === 1) {
      this.draw(g2, options[0].to, options[0]);
      return;
    }
    host.createEl("h3", { text: "选择已确认目标" });
    for (const edge of options) {
      button4(host, edge.to.entry.title + " · " + (edge.record?.condition || "直接调用") + " · " + location2(edge.to), () => {
        host.empty();
        this.draw(g2, edge.to, edge);
        host.querySelector("button")?.focus();
      });
    }
  }
  draw(g2, node, selected) {
    const host = this.contentEl, service = this.service, id = identity2(node), manual = g2.manual.has(node);
    const info = g2.info(node), incoming = g2.incoming.get(node) ?? [];
    const heading3 = host.createEl("h2", { text: (this.menu ? "节点操作" : "追溯入口") + " · " + node.entry.title });
    heading3.title = node.entry.ref.url;
    host.createDiv({ cls: "co-parent-help", text: [
      service.marks.get(id),
      location2(node),
      g2.role(node),
      info.up + " 个调用函数 · " + new Set(incoming.map((e) => e.site)).size + " 处调用点 · " + info.down + " 个下游",
      g2.catalog.warning
    ].filter(Boolean).join(" · ") });
    if (selected) {
      button4(host, "当前调用现场 · " + selected.site.entry.ref.path + " L" + lineOf(selected), () => this.go(selected.site, { root: node, edges: [], selected }, lineOf(selected)));
      if (selected.record) host.createDiv({ text: "条件实现 · " + selected.record.condition + " · 依据 " + selected.record.evidence.url });
    }
    const results = host.createDiv();
    const actions = host.createDiv("co-entry-actions");
    if (this.menu) button4(actions, "追溯入口", () => {
      this.menu = false;
      void this.load();
    });
    button4(actions, "查看调用树", () => this.go(node, selected ? { root: node, edges: [], selected } : void 0, void 0, "tree"));
    button4(actions, manual ? "修改业务名称" : "设为阅读入口", () => {
      actions.empty();
      const input = actions.createEl("input", { type: "text", attr: { placeholder: "业务名称（可选）", "aria-label": "业务名称" } });
      input.value = service.marks.get(id) || "";
      input.focus();
      const save = button4(actions, "保存", () => void this.run(() => service.set(node, input.value, void 0, this.active)), "mod-cta");
      input.onkeydown = (e) => {
        if (!e.isComposing && e.key === "Enter") {
          e.preventDefault();
          save.click();
        }
      };
    });
    if (manual) button4(actions, "取消阅读入口", () => {
      service.remove(id);
      this.close();
    });
    if (this.menu) return;
    const through = /* @__PURE__ */ new Set();
    let search = g2.trace(node, g2.manual, through);
    const draw = () => {
      const page = search.next();
      results.empty();
      results.createDiv({ cls: "co-parent-help", text: "按当前版本已记录的调用关系推测" });
      for (const { root, routes } of page.groups) {
        const group = results.createDiv("co-entry-group");
        const name2 = service.marks.get(identity2(root));
        group.createEl("strong", { text: [g2.role(root), name2, root.entry.title, page.partial ? "已列 " + routes.length + " 条" : routes.length + " 条路径"].filter(Boolean).join(" · ") });
        group.createDiv({ cls: "co-parent-help", text: location2(root) });
        const route = (r) => ({ ...r, selected });
        button4(group, "从入口阅读", () => this.go(
          root,
          route(routes[0]),
          void 0,
          void 0,
          routes.length > 1 || page.partial ? node : void 0
        ), "mod-cta");
        if (g2.manual.has(root) && g2.info(root).up) button4(group, "继续向上", () => {
          through.add(root);
          search = g2.trace(node, g2.manual, through);
          draw();
        });
        for (const r of routes) {
          const row = group.createDiv();
          drawRoute(row, r, (n, line) => this.go(n, route(r), line));
          if (routes.length > 1 || page.partial) button4(row, "选此路线", () => this.go(root, route(r)));
        }
      }
      if (page.partial) button4(results, "已展示部分路径 · 继续加载", draw);
      if (page.cycle) results.createDiv({ text: "存在循环，可手动指定入口。" });
      if (!page.groups.length && !page.partial) results.createDiv({ text: "暂无可靠入口路径。可手动标记入口或关联调用点。" });
      for (const issue of /* @__PURE__ */ new Set([...info.issues, ...page.blocked])) results.createDiv({ cls: "co-parent-help", text: issue });
      for (const site of info.sites) {
        const edge = g2.targets.get(site).find((e) => e.to === node);
        button4(results, "已知调用现场 · " + site.entry.ref.path + " L" + lineOf(edge), () => this.go(site, { root: node, edges: [], selected: edge }, lineOf(edge)));
      }
    };
    draw();
  }
};

// src/knowledge.ts
var import_obsidian34 = require("obsidian");
var KNOWLEDGE_VIEW = "code-outline-knowledge";
function branch() {
  return { children: /* @__PURE__ */ new Map(), groups: /* @__PURE__ */ new Map(), count: 0 };
}
function knowledgeTree(nodes, flat = false) {
  const root = branch();
  for (const node of nodes) {
    const { entry } = node;
    let level2 = root;
    for (const part of flat ? [fileKey(node)] : [entry.ref.repo.toLowerCase(), ...entry.ref.path.split("/")]) {
      if (!level2.children.has(part)) level2.children.set(part, branch());
      level2 = level2.children.get(part);
      level2.count++;
    }
    const group = entry.kind === "function" && groupId(entry);
    const key3 = group ? JSON.stringify([node.path, group]) : identity2(node);
    if (!level2.groups.has(key3)) level2.groups.set(key3, []);
    level2.groups.get(key3).push(node);
  }
  return root;
}
function outlineOwners(nodes) {
  const owners = /* @__PURE__ */ new Map();
  const notes2 = /* @__PURE__ */ new Map();
  const shared = /* @__PURE__ */ new Map();
  for (const n of nodes) {
    if (n.shared) {
      const key3 = JSON.stringify([n.path, n.shared.root, revision(n)]);
      if (n.entry.id === n.shared.root) shared.set(key3, n);
      else if (shared.has(key3)) owners.set(n, shared.get(key3));
    } else {
      if (!notes2.has(n.path)) notes2.set(n.path, []);
      notes2.get(n.path).push(n);
    }
  }
  for (const entries of notes2.values()) {
    let root;
    rowsFor(entries.map((n) => n.entry)).forEach((row, i) => {
      if (!row.depth) root = entries[i];
      else owners.set(entries[i], root);
    });
  }
  return owners;
}
var iconButton = (host, icon, title, action) => {
  const b = host.createEl("button", { type: "button", cls: "clickable-icon", attr: { title, "aria-label": title } });
  (0, import_obsidian34.setIcon)(b, icon);
  b.onclick = action;
  return b;
};
var _KnowledgePanel = class _KnowledgePanel {
  constructor(root, library) {
    this.root = root;
    this.library = library;
    this.live = false;
    this.token = 0;
    this.snapshot = { nodes: [], failed: [] };
    this.records = [];
    this.byId = /* @__PURE__ */ new Map();
    this.labels = /* @__PURE__ */ new Map();
    this.owners = /* @__PURE__ */ new Map();
    this.query = "";
    this.mode = "tree";
    this.status = "all";
    this.kind = "";
    this.scroll = /* @__PURE__ */ new Map();
    this.lastScope = "";
    this.expand = /* @__PURE__ */ new Map();
    this.favorites = /* @__PURE__ */ new Set();
    this.selected = 0;
    this.lastSearch = "";
    this.hits = [];
    this.pageSizes = /* @__PURE__ */ new Map();
    this.reveal = "";
    this.panelId = "co-k-result-" + ++_KnowledgePanel.count;
    const layout = library.preference("layout");
    this.layout = layout === "tree" || layout === "entries" ? layout : "list";
    try {
      const entries = JSON.parse(library.preference("folds") || "[]");
      if (Array.isArray(entries)) for (const item of entries) {
        if (Array.isArray(item) && typeof item[0] === "string" && typeof item[1] === "boolean") this.expand.set(item[0], item[1]);
      }
    } catch {
    }
  }
  get version() {
    return this.library.version;
  }
  get source() {
    return this.mode === "tree";
  }
  get searching() {
    return this.source && !!this.query;
  }
  get scope() {
    return JSON.stringify([this.mode, this.layout, this.version, this.status, this.kind]);
  }
  mount() {
    this.live = true;
    const root = this.root;
    root.empty();
    root.addClass("co-knowledge");
    const head = root.createDiv({ cls: "co-k-head" });
    const search = this.search = head.createEl("input", { type: "search", attr: { placeholder: "搜索节点、路径、注释…", "aria-label": "搜索源码知识库" } });
    search.oninput = () => this.applyQuery();
    search.onkeydown = (e) => this.keydown(e);
    iconButton(head, "refresh-cw", "重建索引", () => {
      this.library.index.clear();
      void this.reload();
    });
    this.filters = root.createDiv({ cls: "co-k-filters" });
    const selects = root.createDiv({ cls: "co-k-selects" });
    this.picker = selects.createEl("select", { attr: { "aria-label": "版本" } });
    this.picker.onchange = () => this.library.select(this.picker.value);
    this.filterButton = iconButton(selects, "list-filter", "筛选", () => {
      this.options.hidden = !this.options.hidden;
      this.filterButton.setAttribute("aria-expanded", String(!this.options.hidden));
    });
    this.filterButton.setAttribute("aria-expanded", "false");
    this.options = root.createDiv("co-k-selects");
    this.options.hidden = true;
    const status = this.options.createEl("select", { attr: { "aria-label": "分析状态" } });
    for (const [value, text] of [["all", "全部状态"], ...Object.entries(analysisStatuses).map(([id, item]) => [id, item.label]), ["unlinked", "未关联调用"], ["broken", "失效调用"], ["unset", "未标记"]])
      status.createEl("option", { text }).value = value;
    status.onchange = () => {
      this.status = status.value;
      this.render();
    };
    const kind = this.typePicker = this.options.createEl("select", { attr: { "aria-label": "节点类型" } });
    for (const [value, text] of [["", "全部类型"], ...Object.entries(kinds).map(([id, k]) => [id, k.label]), ["field", "字段"], ["plain", "普通节点"]])
      kind.createEl("option", { text }).value = value;
    kind.onchange = () => {
      this.kind = kind.value;
      this.render();
    };
    this.tools = root.createDiv("co-k-tools");
    this.message = root.createDiv({ cls: "co-k-message", attr: { "aria-live": "polite" } });
    this.result = root.createDiv({ cls: "co-k-results" });
    this.result.id = this.panelId;
    search.setAttribute("aria-controls", this.panelId);
    this.library.panels.add(this);
    void this.reload();
  }
  toolbar() {
    const bar = this.tools;
    bar.empty();
    this.typePicker.hidden = !this.source;
    if (this.source && !this.query) {
      for (const id of ["list", "tree", "entries"]) {
        const b = bar.createEl("button", { type: "button", text: id === "list" ? "列表" : id === "tree" ? "目录树" : "调用入口", attr: { "aria-pressed": String(id === this.layout) } });
        b.dataset.layout = id;
        b.onclick = () => {
          this.layout = id;
          this.library.save("layout", id);
          this.render();
        };
      }
      bar.createSpan("co-k-spacer");
      iconButton(bar, "locate-fixed", "定位当前节点", () => this.locate(true));
      iconButton(bar, "fold-vertical", "全部折叠", () => {
        this.reveal = "";
        this.expand.set(this.scope, false);
        for (const key3 of this.expand.keys()) if (key3.startsWith(this.scope + "/")) this.expand.delete(key3);
        this.persistFolds();
        this.render();
      });
    }
    const chips = [];
    if (this.status !== "all") chips.push(this.options.querySelector("select"));
    if (this.source && this.kind) chips.push(this.typePicker);
    this.filterButton.classList.toggle("is-active", !!chips.length);
    for (const sel of chips) {
      const text = sel.selectedOptions[0].text;
      const chip = bar.createEl("button", { type: "button", cls: "co-k-chip", text: text + " ×", attr: { "aria-label": "移除筛选 " + text } });
      chip.onclick = () => {
        sel.selectedIndex = 0;
        sel.dispatchEvent(new window.Event("change"));
      };
    }
    bar.hidden = !bar.children.length;
  }
  focusSearch() {
    this.mode = "tree";
    this.render();
    this.search.focus();
    this.search.select();
  }
  applyQuery() {
    this.library.entries.invalidate();
    this.query = this.search.value.trim();
    this.selected = 0;
    this.render();
  }
  keydown(e) {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === "Escape" && this.search.value) {
      e.preventDefault();
      e.stopPropagation();
      this.search.value = "";
      this.applyQuery();
      return;
    }
    if (!this.searching) {
      if (e.key === "Enter") this.result.querySelector(".co-k-node")?.click();
      return;
    }
    if (!["ArrowUp", "ArrowDown", "Enter"].includes(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    const buttons = this.result.getElementsByClassName("co-k-node");
    if (e.key === "Enter") {
      buttons[this.selected]?.click();
      return;
    }
    if (!buttons.length) return;
    buttons[this.selected]?.classList.remove("is-selected");
    if (e.key === "ArrowDown" && this.selected === buttons.length - 1) this.nextPage?.();
    this.selected = Math.max(0, Math.min(buttons.length - 1, this.selected + (e.key === "ArrowDown" ? 1 : -1)));
    const row = buttons[this.selected];
    row.addClass("is-selected");
    row.scrollIntoView?.({ block: "nearest" });
    this.search.setAttribute("aria-activedescendant", row.id);
  }
  dispose() {
    this.saveScroll();
    this.live = false;
    this.token++;
    window.clearTimeout(this.timer);
    this.library.panels.delete(this);
    this.root.empty();
  }
  schedule() {
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => void this.reload(), 350);
  }
  async reload() {
    const token = ++this.token;
    this.message.textContent = "正在读取本库笔记…";
    try {
      const physical = await this.library.index.refresh();
      if (!this.live || token !== this.token) return;
      const graph = this.graph = this.library.entries.build(physical);
      const snapshot = this.snapshot = withReuse(physical);
      this.owners = outlineOwners(snapshot.nodes);
      this.records = snapshot.nodes.map((n) => searchRecord(n, graph.manual.has(n) ? this.library.entries.marks.get(identity2(n)) : void 0));
      this.byId = new Map(this.records.map((r) => [r.id, r.node]));
      this.labels = fileLabels(snapshot.nodes);
      const versions = /* @__PURE__ */ new Map();
      for (const node of snapshot.nodes) {
        const key3 = revision(node);
        if (!versions.has(key3) || node.version) versions.set(key3, (node.version ? node.version + " · " : "") + node.entry.ref.sha.slice(0, 8) + " · " + node.entry.ref.repo);
      }
      this.picker.empty();
      this.picker.createEl("option", { text: "全部版本" }).value = "";
      for (const [key3, text] of versions) this.picker.createEl("option", { text }).value = key3;
      this.render();
    } catch (e) {
      if (this.live && token === this.token) this.message.textContent = String(e);
    }
  }
  node(host, node, versionOnly = false, hit) {
    const { entry: e, path } = node;
    const rev = e.ref.sha.slice(0, 8), alias = node.version;
    const version = (node.shared ? "共享 · " : "") + (alias && alias !== rev ? alias + " · " + rev : rev);
    const row = host.createDiv("co-k-row");
    const b = row.createEl("button", { type: "button", cls: "co-k-node" });
    const decl = declaration(e);
    const type = decl ? "struct " + decl.qualified : e.kind ? kinds[e.kind].label : "普通节点";
    const kind = nodeKind(node);
    b.dataset.kind = kind;
    const id = identity2(node);
    if (this.library.current === id && !node.duplicateId && !host.closest(".co-k-quick")) {
      b.setAttribute("aria-current", "true");
      if (host.closest(".co-k-catalog")) this.currentRow = b;
    }
    const g2 = this.graph, service = this.library.entries;
    const manual = g2.manual.has(node), business = manual ? service.marks.get(id) : "";
    const title = versionOnly ? version : e.title;
    const description = [
      type,
      path,
      e.ref.path + " " + label(e.ref),
      version,
      e.ref.sha,
      node.linkError,
      e.status && statusLabel(e.status),
      e.note,
      accessDetail(e.detail)
    ].filter(Boolean).join("\n");
    b.title = e.title + "\n" + description;
    b.setAttribute("aria-description", description);
    if (this.source) {
      const icon = kind === "field" ? "list-tree" : kind === "plain" ? "dot" : kinds[kind].icon;
      const flag = e.kind === "function" && (manual || g2.role(node) === "推测入口");
      const glyph = b.createSpan({ cls: "co-k-type", attr: { title: flag ? g2.role(node) : type } });
      if (flag) {
        glyph.textContent = manual ? "⚑" : "⚐";
        glyph.setAttribute("aria-label", g2.role(node));
      } else (0, import_obsidian34.setIcon)(glyph, icon);
    }
    const body = b.createSpan("co-k-body");
    highlight(body.createSpan("co-k-text"), title, hit?.positions || []);
    if (business && !hit) body.querySelector(".co-k-text").append(" · " + business);
    if (hit) {
      const context = body.createSpan("co-k-context");
      const owner = this.owners.get(node);
      if (owner) context.createSpan({ cls: "co-k-owner", text: owner.entry.title });
      const file = this.labels.get(fileKey(node));
      const details = [business, !this.version && version, file + ":" + e.ref.start, path].filter(Boolean).join(" · ");
      const terms = this.query.toLowerCase().split(/\s+/);
      const extra = terms.some((term) => hit.excerpt.toLowerCase().includes(term) && !details.toLowerCase().includes(term));
      const text = extra ? hit.excerpt + " · " + details : details;
      const positions = [];
      for (const term of terms) {
        const start2 = text.toLowerCase().indexOf(term);
        if (start2 >= 0) for (let i = 0; i < term.length; i++) positions.push(start2 + i);
      }
      highlight(context.createSpan(), text, positions);
      b.setAttribute("aria-label", title + " · " + context.textContent);
    }
    if (this.source && e.status) {
      const status = statusLabel(e.status);
      b.createSpan({ cls: "co-k-state", attr: { title: status, "aria-label": status, "data-status": e.status } });
    }
    b.onclick = () => void this.library.open(node).catch((err) => new import_obsidian34.Notice(String(err)));
    if (this.source && (e.kind === "function" || e.kind === "call")) {
      const info = g2.info(node), fn2 = e.kind === "function";
      const summary = fn2 ? [g2.role(node), info.up + " 个调用函数", info.down + " 个下游", ...info.issues].join(" · ") : "调用现场 L" + e.ref.start;
      const trace = row.createEl("button", {
        type: "button",
        cls: "co-k-trace",
        text: info.up ? "↑ " + info.up : info.down ? "↓ " + info.down : "↑",
        attr: { title: summary, "aria-label": "追溯入口 " + e.title + " · " + summary }
      });
      trace.onclick = () => service.show(node, trace);
      row.oncontextmenu = (e2) => {
        e2.preventDefault();
        e2.stopPropagation();
        service.show(node, trace, true);
      };
      b.onkeydown = (e2) => {
        if (e2.key === "ContextMenu" || e2.shiftKey && e2.key === "F10") {
          e2.preventDefault();
          service.show(node, b, true);
        }
      };
    }
    if (this.source && !node.shared && !node.duplicateId) {
      const saved = this.favorites.has(id);
      const star = iconButton(row, "star", (saved ? "取消收藏 " : "收藏 ") + e.title, async () => {
        star.disabled = true;
        try {
          await this.library.toggleFavorite(node);
        } catch (err) {
          new import_obsidian34.Notice(String(err));
        } finally {
          star.disabled = false;
        }
      });
      star.addClass("co-k-star");
      star.setAttribute("aria-pressed", String(saved));
    }
    return b;
  }
  entryView(host, visible, target) {
    const graph = this.graph, service = this.library.entries, tree = graph.tree;
    host.addClass("co-k-entries");
    const sections2 = graph.sections();
    const marked = new Set([...graph.manual].map(identity2));
    for (const [id, name2] of service.marks) if (!marked.has(id)) {
      const [path, block, url] = JSON.parse(id);
      const row = host.createDiv("co-k-row");
      row.createSpan({ cls: "co-k-label", text: "失效入口 · " + (name2 || block) + " · " + path, attr: { title: path + "#^" + block + "\n" + url } });
      iconButton(row, "link", "重新绑定入口", () => service.repair(id));
      iconButton(row, "x", "移除失效入口", () => service.remove(id));
    }
    const pinned = target && visible.has(target) && !Array.from(sections2.values()).some((nodes) => nodes.includes(target));
    if (pinned) {
      host.createDiv({ cls: "co-k-owner", text: "当前节点" });
      this.node(host, target);
    }
    const draw = (box, branch2, route, back = false) => {
      const { node } = branch2, key3 = this.scope + "/" + branch2.key;
      const b = this.node(box, node), row = b.parentElement;
      const last = route.edges.at(-1);
      if (last) {
        const line = last.record?.line ?? last.site.entry.ref.start;
        const go = (to, line2) => void service.visit(to, route, line2).catch((e) => new import_obsidian34.Notice(String(e)));
        b.onclick = () => go(node);
        const site = row.createEl("button", { type: "button", cls: "co-k-trace co-k-site" });
        if (back) site.createSpan({ text: "循环" });
        if (last.record) site.createSpan({ text: "条件" });
        site.createSpan({ text: "L" + line });
        site.title = [last.site.entry.ref.path, last.record?.condition, last.record?.evidence?.url].filter(Boolean).join("\n");
        site.onclick = () => go(last.site, line);
      }
      const count = tree.group(branch2).total;
      if (back || !count) return;
      const children = box.createDiv("co-k-indent co-k-downstream");
      children.style.setProperty("--co-k-depth", String(route.edges.length + 2));
      const toggle2 = iconButton(row, "chevron-right", "展开下游 " + node.entry.title, () => {
        this.expand.set(key3, !!children.hidden);
        this.persistFolds();
        update();
      });
      row.prepend(toggle2);
      const update = () => {
        const open = this.expand.get(key3) === true;
        children.hidden = !open;
        toggle2.setAttribute("aria-expanded", String(open));
        (0, import_obsidian34.setIcon)(toggle2, open ? "chevron-down" : "chevron-right");
        if (!open || children.childElementCount) return;
        let limit = 0;
        const more = children.createEl("button", { cls: "co-k-more" });
        const load = () => {
          more.remove();
          const next = tree.children(branch2, limit + 40).slice(limit);
          limit += next.length;
          for (const child of next) draw(children, child, { root: route.root, edges: [...route.edges, child.edge] }, !!child.back);
          if (limit < count) {
            more.textContent = "继续加载 · 剩余 " + (count - limit);
            children.append(more);
          }
        };
        more.onclick = load;
        load();
      };
      update();
    };
    for (const [title, all] of sections2) {
      const nodes = all.filter((n) => visible.has(n));
      if (!nodes.length) continue;
      const key3 = this.scope + "/" + title, index = target ? nodes.indexOf(target) : -1;
      this.folder(
        host,
        key3,
        title,
        "flag",
        nodes.length,
        title.endsWith("入口"),
        (body) => this.batch(body, nodes, (n) => draw(body, tree.root(n, "out"), { root: n, edges: [] }), index, key3),
        title,
        index >= 0
      );
    }
    if (!host.childElementCount) host.createDiv({ cls: "co-k-owner", text: "当前筛选下没有入口。清除筛选或搜索函数名。" });
  }
  saveScroll() {
    if (!this.lastScope) return;
    this.scroll.set(this.lastScope, this.result.scrollTop);
    if (JSON.parse(this.lastScope)[1] === "entries") this.library.save("scroll:" + this.lastScope, String(this.result.scrollTop));
  }
  persistFolds() {
    this.library.save("folds", JSON.stringify([...this.expand].slice(-500)));
  }
  folder(parent, key3, title, icon, count, defaultOpen, fill, full = title, force = false) {
    const d = parent.createEl("details");
    const summary = d.createEl("summary");
    (0, import_obsidian34.setIcon)(summary.createSpan({ cls: "co-k-chevron" }), "chevron-right");
    (0, import_obsidian34.setIcon)(summary.createSpan({ cls: "co-k-glyph" }), icon);
    summary.createSpan({ cls: "co-k-label", text: title });
    summary.createSpan({ cls: "co-k-count", text: String(count) });
    summary.title = full;
    if (key3.startsWith("quick:")) d.addClass("co-k-quick");
    let built = false;
    const expand = () => {
      if (d.open && !built) {
        built = true;
        fill(d.createDiv({ cls: "co-k-indent" }));
      }
    };
    const catalog = key3.startsWith(this.scope + "/");
    const initial = force || (this.expand.get(key3) ?? (catalog ? this.expand.get(this.scope) : void 0) ?? defaultOpen);
    d.open = initial;
    expand();
    let prior = initial;
    d.ontoggle = () => {
      if (!d.isConnected || prior === d.open) return;
      prior = d.open;
      if (force && !d.open) this.reveal = "";
      this.expand.delete(key3);
      this.expand.set(key3, d.open);
      expand();
      if (catalog || key3.startsWith("quick:")) this.persistFolds();
    };
    return d;
  }
  tree(parent, branch2, parts2, filtered, matching, target) {
    const flat = this.layout === "list";
    const root = target && (this.owners.get(target) || target);
    const targetPath = root && fileKey(root);
    const entries = [...branch2.children].sort(([a3], [b]) => compare(a3, b));
    const draw = ([name2, child]) => {
      const path = [...parts2, name2], chain = [name2];
      let next = child;
      while (!flat && parts2.length && !next.groups.size && next.children.size === 1) {
        const [part, only] = next.children.entries().next().value;
        if (only.groups.size) break;
        path.push(part);
        chain.push(part);
        next = only;
      }
      const full = path.join("/");
      const title = flat ? this.labels.get(name2) : chain.length > 3 ? name2 + "/…/" + chain.at(-1) : chain.join("/");
      const key3 = this.scope + "/" + JSON.stringify(path);
      const icon = flat || next.groups.size ? "file-code" : !parts2.length ? "library" : "folder";
      const force = targetPath === full || !!targetPath?.startsWith(full + "/");
      this.folder(
        parent,
        key3,
        title,
        icon,
        next.count,
        flat || filtered || !parts2.length && branch2.children.size === 1,
        (body) => this.tree(body, next, path, filtered, matching, force ? target : void 0),
        flat ? full : path.slice(1).join("/") || full,
        force
      );
    };
    if (flat && entries.length) this.batch(
      parent,
      entries,
      draw,
      entries.findIndex(([name2]) => name2 === targetPath),
      this.scope + "/files",
      ([, file]) => Math.min(80, file.count)
    );
    else entries.forEach(draw);
    const groups = [...branch2.groups].sort(([, a3], [, b]) => a3[0].entry.ref.start - b[0].entry.ref.start);
    const render = (host, owner, versionOnly = false) => {
      const hits = matching.get(owner);
      const children = hits.filter((n) => n !== owner);
      if (hits.includes(owner)) this.node(host, owner, versionOnly);
      else host.createDiv({ cls: "co-k-owner", text: versionOnly ? owner.version || owner.entry.ref.sha.slice(0, 8) : owner.entry.title });
      if (children.length) {
        const group = host.createDiv({ cls: "co-k-indent co-k-matches", attr: { role: "group", "aria-label": owner.entry.title } });
        for (const child of children) this.node(group, child);
      }
    };
    if (groups.length) this.batch(parent, groups, ([key3, nodes]) => {
      if (nodes.length === 1) render(parent, nodes[0]);
      else this.folder(
        parent,
        this.scope + "/" + JSON.stringify([parts2, key3]),
        nodes[0].entry.title,
        "square-function",
        nodes.length,
        filtered,
        (body) => nodes.forEach((n) => render(body, n, true)),
        nodes[0].entry.title,
        !!root && nodes.includes(root)
      );
    }, groups.findIndex(([, nodes]) => !!root && nodes.includes(root)), this.scope + "/groups/" + JSON.stringify(parts2));
  }
  batch(parent, rows, draw, through = -1, key3 = "", weight = () => 1) {
    let pos = 0;
    const more = parent.createEl("button", { type: "button", cls: "co-k-more" });
    const next = () => {
      more.remove();
      const minimum = Math.max(through + 1, this.pageSizes.get(key3) || 0);
      let budget = 80;
      while (pos < rows.length && (pos < minimum || budget > 0)) {
        const row = rows[pos];
        draw(row, pos++);
        budget -= weight(row);
      }
      if (key3 && (pos < rows.length || minimum > 0)) this.pageSizes.set(key3, pos);
      if (pos < rows.length) {
        more.textContent = "继续显示 · 剩余 " + (rows.length - pos);
        parent.append(more);
      }
    };
    more.onclick = next;
    next();
    return next;
  }
  shortcuts(matches, recent) {
    const saved = [];
    const missing2 = [];
    for (const id of this.favorites) {
      const n = this.byId.get(id);
      if (!n || n.duplicateId || n.shared) missing2.push(id);
      else if (matches.has(n)) saved.push(n);
    }
    if (saved.length || missing2.length) {
      this.folder(this.result, "quick:saved", "收藏", "star", saved.length + missing2.length, true, (body) => {
        for (const n of saved) this.node(body, n);
        for (const id of missing2) {
          const [path, block, url] = JSON.parse(id);
          const row = body.createDiv("co-k-row");
          const label2 = row.createSpan({ cls: "co-k-label", text: "待核对 · " + path + "#^" + block });
          label2.title = "运行「查看收藏的分析节点」修复\n" + url;
          iconButton(row, "x", "移除失效收藏", () => {
            try {
              this.library.favorites.replace({ path, id: block, url });
            } catch (err) {
              new import_obsidian34.Notice(String(err));
            }
          });
        }
      });
    }
    const last = recent.filter((n) => !this.favorites.has(identity2(n)));
    if (last.length) this.folder(this.result, "quick:recent", "最近访问", "history", last.length, false, (body) => {
      for (const node of last.slice(0, 5)) this.node(body, node);
      if (last.length > 5) body.createEl("button", { text: "查看全部最近访问", cls: "co-k-more" }).onclick = () => {
        this.mode = "recent";
        this.render();
      };
    });
  }
  locate(explicit = false) {
    const id = this.library.current;
    const node = this.byId.get(id);
    if (!explicit && (!this.source || this.query || this.options.contains(this.root.ownerDocument.activeElement))) {
      this.render();
      return;
    }
    const reason = !id ? "本次会话尚未打开节点" : !node || node.duplicateId ? "节点已变化或块 ID 重复，请重新查找" : this.version && this.version !== revision(node) ? "请在版本选择器中选择 " + node.entry.ref.repo + " · " + node.entry.ref.sha.slice(0, 8) : !matchesWork(node.entry, this.status, node.linkError) ? "请移除状态筛选" : this.kind && nodeKind(node) !== this.kind ? "请移除类型筛选" : "";
    if (reason) {
      if (explicit) new import_obsidian34.Notice(reason);
      this.render();
      return;
    }
    this.reveal = id;
    this.render();
    this.currentRow?.scrollIntoView?.({ block: "nearest" });
  }
  render() {
    if (!this.live) return;
    if (this.version && ![...this.picker.options].some((o) => o.value === this.version))
      this.picker.createEl("option", { text: "当前版本无记录 · " + this.version.slice(-40, -32) }).value = this.version;
    this.picker.value = this.version;
    const result = this.result;
    const searchKey = this.searching ? JSON.stringify([this.scope, this.query]) : "";
    const sameSearch = !!searchKey && this.lastSearch === searchKey;
    const anchor = sameSearch ? this.hits[this.selected]?.record.id : void 0;
    this.lastSearch = searchKey;
    this.saveScroll();
    this.lastScope = this.query ? "" : this.scope;
    const scroll = sameSearch ? result.scrollTop : this.scroll.get(this.lastScope) || Number(this.library.preference("scroll:" + this.lastScope)) || 0;
    this.currentRow = void 0;
    this.nextPage = void 0;
    this.search.removeAttribute("aria-activedescendant");
    result.empty();
    this.filters.empty();
    this.toolbar();
    let warning = "";
    try {
      this.favorites = new Set(this.library.favorites.read().map((f) => JSON.stringify([f.path, f.id, f.url])));
    } catch {
      this.favorites.clear();
      warning = "收藏读取失败 · ";
    }
    const terms = this.query.toLowerCase().split(/\s+/).filter(Boolean);
    const records = this.records.filter((r) => (!this.version || r.revision === this.version) && matchesWork(r.node.entry, this.status, r.node.linkError));
    const base = (terms.length ? records.filter((r) => terms.every((term) => r.fields.some((f) => f.lower.includes(term)))) : records).map((r) => r.node);
    const scoped = this.kind ? records.filter((r) => r.kind === this.kind) : records;
    const hits = this.query ? ranked(scoped, terms, this.favorites, this.library.recent) : void 0;
    this.hits = this.searching && hits ? hits : [];
    const searching = !!this.query || this.status !== "all";
    const filtered = searching || !!this.version || this.source && !!this.kind;
    const target = this.reveal === this.library.current ? this.byId.get(this.reveal) : void 0;
    const matching = /* @__PURE__ */ new Map();
    const matches = new Set(base);
    const catalogue = /* @__PURE__ */ new Set();
    if (!hits) for (const { node } of scoped) {
      catalogue.add(node);
      const owner = this.owners.get(node);
      if (owner && !searching && !this.kind && node !== target) continue;
      const root = owner || node;
      if (!matching.has(root)) matching.set(root, []);
      matching.get(root).push(node);
    }
    const recent = this.library.recent.map((key3) => this.byId.get(key3)).filter((n) => !!n && matches.has(n) && !n.duplicateId);
    const topics = /* @__PURE__ */ new Map();
    const query = this.query.toLowerCase();
    for (const l of this.snapshot.links || []) {
      if (l.owner || l.kind === "字段") continue;
      if (!l.node) {
        if (this.version || this.status !== "all" || !(l.source + " " + l.link + l.alias).toLowerCase().includes(query)) continue;
      } else if (!matches.has(l.node)) {
        if (!l.source.toLowerCase().includes(query) && !l.alias.toLowerCase().includes(query)) continue;
        if (this.version && revision(l.node) !== this.version || !matchesWork(l.node.entry, this.status, l.node.linkError)) continue;
      }
      if (!topics.has(l.source)) topics.set(l.source, []);
      topics.get(l.source).push(l);
    }
    const entryLayout = this.layout === "entries" && this.graph;
    const views = {
      tree: hits ? hits.map((hit) => hit.record.node) : entryLayout ? entryLayout.functions.filter((n) => catalogue.has(n)) : [...matching.keys()],
      recent,
      pending: base.filter((n) => matchesWork(n.entry, "pending", n.linkError)),
      question: base.filter((n) => n.entry.status === "question")
    };
    for (const [name2, text] of [["tree", "源码"], ["topics", "专题"], ["recent", "最近"], ["pending", "待办"], ["question", "疑问"]]) {
      const b = this.filters.createEl("button", { type: "button", text: text + " " + (name2 === "topics" ? topics.size : views[name2].length) });
      b.dataset.mode = name2;
      b.setAttribute("aria-pressed", String(this.mode === name2));
      b.onclick = () => {
        this.mode = name2;
        this.selected = 0;
        this.render();
      };
    }
    const rows = views[this.mode];
    const failed = this.snapshot.failed.length;
    if (this.mode === "topics") {
      this.message.textContent = (failed ? failed + " 篇读取失败 · " : "") + (topics.size ? topics.size + " 篇引用笔记" : "在正文中引用源码节点后，笔记会在这里显示。");
      for (const [path, links] of [...topics].sort(([a3], [b]) => compare(a3, b))) {
        this.folder(result, "topic:" + path, path, "book-open", links.length, searching || topics.size === 1, (body) => {
          const open = body.createEl("button", { text: "打开专题笔记", cls: "co-k-node" });
          open.onclick = () => this.library.openTopic(path);
          for (const l of links) {
            if (l.node) this.node(body, l.node);
            else body.createEl("button", { text: "L" + l.line + " · " + l.error + " · " + l.link, cls: "co-k-node" }).onclick = () => this.library.review(path);
          }
        });
      }
      result.scrollTop = scroll;
      return;
    }
    if (this.mode === "pending") {
      result.createEl("button", { text: "检查全库失效引用", cls: "co-k-more" }).onclick = () => this.library.review();
    }
    this.message.textContent = warning + (failed ? failed + " 篇笔记读取失败 · " : "") + (rows.length ? !this.source ? rows.length + " 条记录" : hits ? hits.length + " 条匹配" : rows.length + (entryLayout ? " 个函数定义" : " 个主节点") + (searching || this.kind ? " · " + catalogue.size + " 条匹配" : "") : !this.snapshot.nodes.length ? "暂无记录，粘贴源码永久链接开始" : "没有符合条件的记录" + (filtered ? "，请检查关键词、版本和筛选" : ""));
    if (this.source && this.graph) {
      if (this.graph.catalog.warning) this.message.append(" · " + this.graph.catalog.warning);
      if (!hits && !this.graph.targets.size && this.graph.functions.length && !this.graph.manual.size)
        this.message.append(" · 暂无已确认调用，点 ↑ 标记阅读入口或关联调用点。");
    }
    if (this.source && hits) {
      this.selected = anchor ? Math.max(0, hits.findIndex((hit) => hit.record.id === anchor)) : 0;
      this.nextPage = this.batch(result, hits, (hit, i) => {
        const button5 = this.node(result, hit.record.node, false, hit);
        button5.id = this.panelId + "-" + i;
        if (i === this.selected) {
          button5.addClass("is-selected");
          this.search.setAttribute("aria-activedescendant", button5.id);
        }
      }, this.selected);
    } else if (this.source) {
      if (this.layout !== "entries") this.shortcuts(catalogue, recent.filter((n) => catalogue.has(n)));
      const catalog = result.createDiv("co-k-catalog");
      if (this.layout === "entries" && this.graph) this.entryView(catalog, catalogue, target);
      else this.tree(
        catalog,
        knowledgeTree(rows, this.layout === "list"),
        [],
        filtered && catalogue.size <= 120,
        matching,
        target && catalogue.has(target) ? target : void 0
      );
    } else this.batch(result, rows, (n) => this.node(result, n));
    result.scrollTop = scroll;
    if (anchor && this.hits[this.selected]?.record.id === anchor && this.root.ownerDocument.activeElement === this.search)
      result.querySelector(".is-selected")?.scrollIntoView?.({ block: "nearest" });
  }
};
_KnowledgePanel.count = 0;
var KnowledgePanel = _KnowledgePanel;
var KnowledgeLibrary = class {
  constructor(app, index, open, favorites = new Favorites(app), navigate) {
    this.app = app;
    this.index = index;
    this.open = open;
    this.favorites = favorites;
    this.panels = /* @__PURE__ */ new Set();
    this.recent = [];
    this.version = "";
    this.current = "";
    this.preferences = /* @__PURE__ */ new Map();
    this.entries = new EntryService(app, index, navigate ?? ((request) => open(request.node)));
    this.entries.listeners.add(() => this.panels.forEach((p) => void p.reload()));
    favorites.onChange = () => this.panels.forEach((panel) => panel.render());
    this.key = "recent:" + noteScope(app, "library");
    try {
      this.version = readState(window.localStorage, "version:" + this.key) || "";
      const ids2 = JSON.parse(readState(window.localStorage, this.key) || "[]");
      if (Array.isArray(ids2)) this.recent = ids2.filter((id) => typeof id === "string").slice(0, 30);
    } catch {
    }
  }
  preference(name2) {
    if (!this.preferences.has(name2)) {
      try {
        this.preferences.set(name2, readState(window.localStorage, "nav:" + name2 + ":" + this.key) || "");
      } catch {
      }
    }
    return this.preferences.get(name2);
  }
  save(name2, value) {
    this.preferences.set(name2, value);
    try {
      writeState(window.localStorage, "nav:" + name2 + ":" + this.key, value);
    } catch {
    }
  }
  async toggleFavorite(node) {
    const snapshot = await this.index.refresh();
    this.favorites.toggle(new ReferenceCatalog(this.app, snapshot.nodes, snapshot.failed, snapshot.conflicts).current(node));
  }
  select(value) {
    this.entries.invalidate();
    this.version = value;
    try {
      writeState(window.localStorage, "version:" + this.key, value);
    } catch {
    }
    this.panels.forEach((p) => p.render());
    for (const leaf of this.app.workspace.getLeavesOfType?.("markdown") || []) {
      const view = leaf.view.editor?.cm;
      if (view?.dom.isConnected) view.dispatch({ effects: readingVersionChanged.of(null) });
    }
  }
  async reading(view) {
    const snapshot = withReuse(await this.index.refresh(view));
    if (this.version) snapshot.nodes = snapshot.nodes.filter((n) => revision(n) === this.version);
    return snapshot;
  }
  openTopic(path) {
    const file = this.app.vault.getFileByPath(path);
    if (!file) {
      new import_obsidian34.Notice("专题笔记已移动，请刷新索引。");
      return;
    }
    void this.app.workspace.getLeaf("tab").openFile(file).catch((e) => new import_obsidian34.Notice(String(e)));
  }
  review(path) {
    new BrokenLinksModal(this.app, this.index, () => this.changed(), path).open();
  }
  remember(node) {
    const id = identity2(node);
    this.current = id;
    this.recent = [id, ...this.recent.filter((r) => r !== id)].slice(0, 30);
    try {
      writeState(window.localStorage, this.key, JSON.stringify(this.recent));
    } catch {
    }
    this.panels.forEach((panel) => panel.locate());
  }
  changed() {
    this.entries.changed();
    this.panels.forEach((panel) => panel.schedule());
  }
  create(leaf) {
    return new class extends import_obsidian34.ItemView {
      constructor(leaf2, library) {
        super(leaf2);
        this.library = library;
      }
      getViewType() {
        return KNOWLEDGE_VIEW;
      }
      getDisplayText() {
        return "源码知识库";
      }
      getIcon() {
        return "library";
      }
      focusSearch() {
        this.panel?.focusSearch();
      }
      async onOpen() {
        this.panel = new KnowledgePanel(this.contentEl, this.library);
        this.panel.mount();
      }
      async onClose() {
        this.panel?.dispose();
      }
    }(leaf, this);
  }
  async show(search = false) {
    const workspace = this.app.workspace;
    let leaf = workspace.getLeavesOfType(KNOWLEDGE_VIEW)[0];
    if (!leaf) {
      const side = workspace.getLeftLeaf(false);
      if (!side) throw Error("无法打开左侧栏");
      await side.setViewState({ type: KNOWLEDGE_VIEW, active: true });
      leaf = side;
    }
    await workspace.revealLeaf(leaf);
    if (search) leaf.view.focusSearch?.();
  }
};

// src/editor-bridge.ts
var import_obsidian35 = require("obsidian");
function missing(error) {
  return !!error && typeof error === "object" && "code" in error && error.code === "ENOENT";
}
function editorSnapshot(snapshot) {
  const files = /* @__PURE__ */ Object.create(null);
  for (const { path, entry: e } of withReuse(snapshot).nodes) {
    const key3 = e.ref.repo.toLowerCase() + "/" + e.ref.url.split("/blob/" + e.ref.sha + "/")[1].split("#")[0];
    (files[key3] ?? (files[key3] = [])).push({
      path,
      id: e.id,
      sha: e.ref.sha,
      start: e.ref.start,
      end: e.ref.end,
      title: e.title,
      note: e.note,
      detail: accessDetail(e.detail),
      lines: Object.fromEntries(e.lineNotes),
      kind: e.kind || "",
      status: e.status || ""
    });
  }
  return { format: 1, updated: Date.now(), failed: snapshot.failed.length, files };
}
function decodeDraft(raw) {
  const data = JSON.parse(raw);
  const ref = typeof data?.url === "string" && parseRef(data.url);
  const note2 = typeof data?.note === "string" && data.note.trim();
  if (!ref || !note2 || note2.length > 4096 || /[\r\n\0]|<!--\s*co-/.test(note2)) throw Error("无效的 Vim 草稿");
  return { ref, note: note2 };
}
async function importDraft(service, { ref, note: note2 }, active) {
  const plan = await service.prepare(ref);
  const { exact, parents, ambiguous, fn: fn2, group, declarations, structure } = plan.analysis;
  if (plan.ambiguous || exact.length > 1 || ambiguous || declarations.length > 1 || plan.analysis.stored.length || plan.offline || !declarations.length && (structure || !fn2 && !parents.length && !exact.length) || plan.other.length)
    throw Error("归属不明确，请在 Obsidian 确认");
  if (!active()) throw Error("已停止联动");
  const prior = declarations.length ? matchDeclaration(plan.analysis, declarations[0]).existing : exact[0];
  if (prior && (prior.note === note2 || prior.detail.split("\n").includes(note2))) return;
  await service.save(
    plan,
    { ref, title: "", note: note2, detail: "", lineNotes: /* @__PURE__ */ new Map(), parentId: "" },
    { duplicate: exact[0]?.id, parent: parents[0]?.id, group }
  );
}
var EditorBridge = class {
  constructor(app, index, service, review) {
    this.index = index;
    this.service = service;
    this.review = review;
    this.folder = "";
    this.dirty = false;
    this.busy = false;
    this.disabled = false;
    this.lastFolder = "";
    this.saving = false;
    this.key = "vim:" + noteScope(app, "bridge");
  }
  get fs() {
    return require("fs").promises;
  }
  async start(id) {
    if (!/^[a-f0-9]{32}$/.test(id)) throw Error("无效的索引目录");
    const dir = require("os").homedir() + "/.cache/code-outline/" + id;
    await this.fs.mkdir(dir, { recursive: true, mode: 448 });
    if (this.disabled) return;
    this.folder = dir;
    this.lastFolder = dir;
    this.dirty = true;
    if (this.timer === void 0) this.timer = window.setInterval(() => void this.tick(), 1800);
    await this.tick();
  }
  restore() {
    try {
      const id = readState(window.localStorage, this.key);
      if (id) void this.start(id).catch((e) => new import_obsidian35.Notice(String(e)));
    } catch {
    }
  }
  async enable() {
    const id = readState(window.localStorage, this.key) || readState(window.localStorage, this.key + "-previous") || Array.from(crypto.getRandomValues(new Uint8Array(16)), (v) => v.toString(16).padStart(2, "0")).join("");
    this.disabled = false;
    writeState(window.localStorage, this.key, id);
    await this.start(id);
    try {
      await navigator.clipboard.writeText(this.folder);
      new import_obsidian35.Notice("已启用本机 Vim 联动，目录已复制。");
    } catch {
      new import_obsidian35.Notice("Vim 联动目录：" + this.folder, 15e3);
    }
  }
  changed() {
    this.dirty = true;
  }
  stop() {
    this.disabled = true;
    if (this.timer !== void 0) window.clearInterval(this.timer);
    this.timer = void 0;
    this.folder = "";
  }
  async disable() {
    const dir = this.folder || this.lastFolder;
    this.stop();
    const id = readState(window.localStorage, this.key);
    if (id) writeState(window.localStorage, this.key + "-previous", id);
    writeState(window.localStorage, this.key, "");
    if (dir) await this.fs.unlink(dir + "/index.json").catch((e) => {
      if (!missing(e)) throw e;
    });
    new import_obsidian35.Notice("已停止 Vim 联动。未处理的草稿保留在 " + dir);
  }
  async jump(local, ref) {
    const dir = this.folder;
    if (!dir) throw Error("尚未启用本机 Vim 联动。");
    const session = local.config().session || "default";
    if (!/^[\w-]{1,48}$/.test(session)) throw Error("无效的会话名。");
    const location3 = await local.location(ref);
    if (dir !== this.folder) throw Error("联动已停止。");
    const base = dir + "/open-" + session + "-" + crypto.randomUUID();
    const request = base + ".json", ack = base + ".ack";
    try {
      await this.fs.writeFile(base + ".tmp", JSON.stringify({ ...location3, expires: Date.now() + 4500 }), { mode: 384 });
      await this.fs.rename(base + ".tmp", request);
      for (let i = 0; i < 45 && dir === this.folder; i++) {
        await new Promise((resolve2) => window.setTimeout(resolve2, 100));
        const reply = await this.fs.readFile(ack, "utf8").catch((e) => {
          if (!missing(e)) throw e;
        });
        if (reply) {
          if (!reply.startsWith("OK ")) throw Error(reply);
          return reply.slice(3).trim();
        }
      }
      throw Error("编辑器会话 " + session + " 未响应，请检查 :CodeOutlineListen。");
    } finally {
      for (const path of [request, ack, base + ".tmp"]) await this.fs.unlink(path).catch(() => {
      });
    }
  }
  async candidateBatches() {
    const dir = this.folder;
    if (!dir) throw Error("请先启用本机 Vim 联动。");
    const list = [];
    for (const name2 of (await this.fs.readdir(dir)).sort()) {
      if (!/^relation-.*\.json$/.test(name2)) continue;
      try {
        const path = dir + "/" + name2;
        if ((await this.fs.stat(path)).size > 65536) throw Error("候选超过 64 KiB，请拆批。");
        const raw = await this.fs.readFile(path, "utf8"), batch = decodeCandidates(name2, raw);
        const signature = await fingerprint(JSON.stringify(batch));
        const read2 = () => this.fs.readFile(path + ".ack", "utf8").catch((e) => {
          if (missing(e)) return "";
          throw e;
        });
        let stored = await read2();
        const receipt = stored ? JSON.parse(stored) : { batch: signature, state: "待审核", results: batch.items.map(() => "") };
        if (receipt.batch !== signature || !Array.isArray(receipt.results) || receipt.results.length !== batch.items.length)
          throw Error("冲突 · 投递 ID 已有其他内容，请人工核对。");
        const validate2 = (next) => {
          if (next.batch !== signature || !Array.isArray(next.results) || next.results.length !== batch.items.length || next.results.some((r, i) => !["", "忽略", ...batch.items[i].role === "definition" ? ["条件实现", "待确认"] : ["已配对"]].includes(r)))
            throw Error("回执角色与候选不符，请人工核对。");
        };
        validate2(receipt);
        let previous = receipt;
        if (receipt.results.every(Boolean) && !receipt.writing) continue;
        const active = () => this.folder === dir;
        const save = async (next) => {
          validate2(next);
          if (previous.results.some((r, i) => r && r !== next.results[i])) throw Error("冲突 · 不可覆盖已处理项目。");
          if (this.saving) throw Error("正在保存另一批候选。");
          this.saving = true;
          try {
            if (!active() || await read2() !== stored || await this.fs.readFile(path, "utf8") !== raw) throw Error("联动暂停或批次已变化，请重开审核。");
            const tmp = path + "." + crypto.randomUUID() + ".tmp", text = JSON.stringify(next);
            await this.fs.writeFile(tmp, text, { mode: 384 });
            try {
              if (!active() || await read2() !== stored || await this.fs.readFile(path, "utf8") !== raw) throw Error("联动暂停或批次已变化，请重开审核。");
              await this.fs.rename(tmp, path + ".ack");
              stored = text;
              previous = next;
            } finally {
              await this.fs.unlink(tmp).catch(() => {
              });
            }
          } finally {
            this.saving = false;
          }
        };
        list.push({ batch, receipt, save, active });
      } catch (e) {
        new import_obsidian35.Notice(name2 + " · " + String(e), 1e4);
      }
    }
    return list;
  }
  async complete(file, claimed) {
    const data = JSON.parse(await this.fs.readFile(claimed, "utf8"));
    if (typeof data?.id === "string" && data.id && file.endsWith("/note-" + data.id + ".json")) await this.fs.rename(claimed, file + ".done");
    else await this.fs.unlink(claimed);
    this.dirty = true;
  }
  async tick() {
    const dir = this.folder;
    if (this.busy || !dir) return;
    this.busy = true;
    try {
      const names = new Set(await this.fs.readdir(dir));
      const requests = new Set(Array.from(names).filter((n) => /^note-[a-zA-Z0-9-]+\.json(?:\.working)?$/.test(n)).map((n) => n.replace(/\.working$/, "")).sort());
      for (const name2 of Array.from(requests).slice(0, 8)) {
        if (dir !== this.folder) return;
        const file = dir + "/" + name2, claimed = file + ".working";
        if (names.has(name2 + ".done") || names.has(name2 + ".review") || names.has(name2 + ".working")) {
          if (names.has(name2)) {
            const prior = await this.fs.readFile(file + (names.has(name2 + ".done") ? ".done" : names.has(name2 + ".review") ? ".review" : ".working"), "utf8");
            if (prior === await this.fs.readFile(file, "utf8")) await this.fs.unlink(file);
            else await this.fs.rename(file, dir + "/note-" + crypto.randomUUID() + ".json.review");
          }
          if (!names.has(name2 + ".working")) continue;
        } else await this.fs.rename(file, claimed);
        try {
          const draft = decodeDraft(await this.fs.readFile(claimed, "utf8"));
          await importDraft(this.service, draft, () => this.folder === dir);
          await this.complete(file, claimed);
        } catch (e) {
          if (this.folder !== dir) return;
          await this.fs.rename(claimed, file + ".review");
          new import_obsidian35.Notice("Vim 草稿已保留，请运行「处理 Vim 草稿」。" + String(e), 9e3);
        }
      }
      if (!this.dirty || dir !== this.folder) return;
      this.dirty = false;
      const data = editorSnapshot(await this.index.refresh());
      if (dir !== this.folder) return;
      const temp = dir + "/index.tmp";
      await this.fs.writeFile(temp, JSON.stringify(data), { mode: 384 });
      if (dir === this.folder) await this.fs.rename(temp, dir + "/index.json");
      else await this.fs.unlink(temp);
    } catch (e) {
      this.stop();
      new import_obsidian35.Notice("本次 Vim 联动已停止：" + String(e));
    } finally {
      this.busy = false;
    }
  }
  async retry() {
    if (!this.folder || this.busy) {
      new import_obsidian35.Notice("请先启用 Vim 联动或稍后重试。");
      return;
    }
    const dir = this.folder;
    const name2 = (await this.fs.readdir(dir)).sort().find((n) => /^note-[a-zA-Z0-9-]+\.json\.review$/.test(n));
    if (!name2) {
      new import_obsidian35.Notice("没有待确认的草稿。");
      return;
    }
    const file = dir + "/" + name2;
    const draft = decodeDraft(await this.fs.readFile(file, "utf8"));
    this.review(draft, () => void this.complete(file.slice(0, -7), file).catch((e) => new import_obsidian35.Notice(String(e))));
  }
};

// src/archive-service.ts
var import_obsidian36 = require("obsidian");
var import_commands6 = require("@codemirror/commands");
var ArchiveService = class {
  constructor(app, store, index, manual) {
    this.app = app;
    this.store = store;
    this.index = index;
    this.manual = manual;
    this.tail = Promise.resolve();
  }
  pref(key3, next) {
    try {
      const name2 = "archive:" + noteScope(this.app, key3);
      if (next !== void 0) writeState(window.localStorage, name2, next);
      return readState(window.localStorage, name2);
    } catch {
      return null;
    }
  }
  folder(ref) {
    return this.pref(ref.repo.toLowerCase()) || "Code/" + ref.repo.split("/")[1];
  }
  open(path) {
    const views = this.app.workspace.getLeavesOfType("markdown").map((l) => l.view).filter((v) => v.file?.path === path && v.getMode() === "source");
    if (!views.length) return;
    const view = views[0], editor = view.editor?.cm;
    if (views.length > 1 || !editor?.dom.isConnected || filePath(editor) !== path || editor.state.readOnly)
      throw Error("请保留一个可编辑的归档窗口后重试。");
    return { editor, view };
  }
  async folders(path, create = false) {
    const vault = this.app.vault;
    const parts2 = path.split("/");
    const prefixes = new Set(parts2.map((_2, i) => parts2.slice(0, i + 1).join("/")));
    const key3 = (s) => s.normalize("NFC").toLowerCase();
    const folded = new Set(Array.from(prefixes, key3));
    const conflict = vault.getAllLoadedFiles?.().find((f) => folded.has(key3(f.path)) && !prefixes.has(f.path));
    if (conflict) throw Error("归档路径大小写或字符规范化冲突：" + conflict.path);
    let current = "";
    for (const part of path.split("/").slice(0, -1)) {
      current = current ? current + "/" + part : part;
      const item = vault.getAbstractFileByPath(current);
      if (item && (!("children" in item) || item.path !== current)) throw Error("目录冲突：" + current);
      if (!item && create) await vault.createFolder(current);
    }
    const target = vault.getAbstractFileByPath(path);
    if (target && (!("extension" in target) || target.path !== path)) throw Error("目标路径冲突：" + path);
  }
  async prepare(ref, source, folder, selected) {
    const [snapshot, lines] = await Promise.all([this.index.refresh(source), this.store.get(ref).catch((error) => {
      if (ref.repo.startsWith("local:") || this.store.local?.mapping(ref.repo)) throw error;
      return void 0;
    })]);
    if (snapshot.failed.length) throw Error("部分笔记读取失败，请重建索引后重试。");
    const shared = withReuse(snapshot).nodes.filter((n) => n.shared && contains(n.entry.ref, ref));
    const known = snapshot.nodes.filter((n) => managed(n.entry) && n.entry.ref.repo.toLowerCase() === ref.repo.toLowerCase() && n.entry.ref.path === ref.path);
    const paths = Array.from(new Set(known.map((n) => n.path)));
    const enclosing2 = Array.from(new Set(known.filter((n) => contains(n.entry.ref, ref)).map((n) => n.path)));
    const preferred = enclosing2.length ? enclosing2 : paths;
    const other = snapshot.nodes.filter((n) => identicalRange(n.entry.ref, ref) && !paths.includes(n.path));
    const base = folder || this.folder(ref);
    const fallback = archivePath(ref, base);
    const chosen = selected && paths.includes(selected) ? selected : void 0;
    const path = chosen || (folder ? fallback : preferred[0] || fallback);
    if (path === fallback && snapshot.nodes.some((n) => managed(n.entry) && n.path.startsWith(base + "/") && n.entry.ref.repo.toLowerCase() !== ref.repo.toLowerCase())) throw Error("目录已用于另一个仓库，可改为 Code/" + ref.repo);
    if (path.split("/").some((s) => s.startsWith(".") || /[#|[\]]/.test(s))) throw Error("该笔记路径无法安全引用。");
    await this.folders(path);
    const file = this.app.vault.getFileByPath(path);
    const content = this.open(path)?.editor.state.doc.toString() ?? (file ? await this.app.vault.read(file) : "");
    let analysis;
    try {
      analysis = inspectArchive(content, ref, lines, this.manual(path));
    } catch (e) {
      throw Error(path + "\n" + (e instanceof Error ? e.message : String(e)));
    }
    return { analysis, path, paths, other: [...shared, ...other.filter((n) => n.path !== path)], base, folder, exists: !!file, ambiguous: !folder && !chosen && preferred.length > 1, offline: !lines };
  }
  async reuse(node) {
    const snapshot = withReuse(await this.index.refresh());
    const current = snapshot.nodes.find((n) => n.path === node.path && n.entry.id === node.entry.id && identicalRange(n.entry.ref, node.entry.ref));
    if (!current) throw Error("引用目标已变化，请重新选择。");
    return current;
  }
  save(plan, value, choice2) {
    const result = this.tail.then(() => this.write(plan, value, choice2));
    this.tail = result.then(() => {
    }, () => {
    });
    return result;
  }
  async write(plan, value, choice2) {
    const { path, analysis } = plan, vault = this.app.vault;
    const before = analysis.tree.text;
    const result = archiveEdit(analysis, value, choice2);
    if (plan.exists && !vault.getFileByPath(path)) throw Error("笔记已移动，请重新预览。");
    await this.folders(path, true);
    const file = vault.getFileByPath(path);
    if (!!file !== plan.exists) throw Error("归档文件已变化，请重新预览。");
    if (!file) await vault.create(path, result.text);
    else {
      const open = this.open(path);
      if (open) {
        if (open.editor.state.doc.toString() !== before) throw Error("归档笔记已变化，请刷新预览。");
        if (result.changes.length) open.editor.dispatch({ changes: result.changes, annotations: import_commands6.isolateHistory.of("full") });
        await open.view.save();
      } else if (result.changes.length) await vault.process(file, (current) => {
        if (current !== before || file.path !== path || this.open(path)) throw Error("归档笔记已变化，请刷新预览。");
        return result.text;
      });
    }
    this.index.invalidate(path);
    const saved = vault.getFileByPath(path);
    if (!saved || await vault.read(saved) !== result.text) throw Error("目标笔记内容有变化，请核对后再操作。");
    if (plan.folder) this.pref(value.ref.repo.toLowerCase(), plan.folder);
    return { path, entry: result.entry };
  }
};
function archiveNotice(node, open, retry) {
  const message2 = createFragment();
  message2.append((retry ? "已归档，引用未插入。" : "已归档 · ") + node.path + " ");
  const action = (label2, run) => {
    const b = createEl("button");
    b.textContent = label2;
    b.onclick = run;
    message2.append(b);
  };
  action("打开归档", open);
  action("复制引用", () => void navigator.clipboard.writeText(blockLink(node.path, node.entry)).catch(() => new import_obsidian36.Notice("复制失败")));
  if (retry) action("重试插入", retry);
  new import_obsidian36.Notice(message2, retry ? 3e4 : 8e3);
}
async function retryLink(app, node) {
  const view = app.workspace.getActiveViewOfType(import_obsidian36.MarkdownView);
  const file = app.vault.getFileByPath(node.path);
  if (!view || view.getMode() !== "source" || !file || view.file === file) throw Error("请在目标专题笔记的空白行重试。");
  const cm = view.editor.cm;
  if (!cm || filePath(cm) === node.path) throw Error("请在目标专题笔记的空白行重试。");
  const { doc, selection } = cm.state, path = filePath(cm), pos = selection.main.head;
  if (!path || selection.ranges.length !== 1 || !selection.main.empty || doc.lineAt(pos).text.trim())
    throw Error("请先定位到正文空白行。");
  const text = await app.vault.read(file);
  checkBlockId(text, node.path, node.entry.id);
  if (!parseEntries(text).some((e) => e.id === node.entry.id && e.ref.url === node.entry.ref.url))
    throw Error("引用目标已变化，请重新查找。");
  if (app.workspace.getActiveViewOfType(import_obsidian36.MarkdownView) !== view || view.getMode() !== "source" || !cm.dom.isConnected || filePath(cm) !== path || cm.state.readOnly || cm.state.doc !== doc || !cm.state.selection.eq(selection) || app.metadataCache.getFirstLinkpathDest(node.path.replace(/\.md$/, ""), path)?.path !== node.path)
    throw Error("当前位置不可写或引用目标不明确。");
  const insert = blockLink(node.path, node.entry);
  verifyLinkInsert(doc.toString(), pos, insert);
  cm.dispatch({ changes: { from: pos, insert }, selection: { anchor: pos + insert.length }, annotations: import_commands6.isolateHistory.of("full") });
}

// src/declaration-picker.ts
var import_obsidian37 = require("obsidian");
function parseRange2(ref, text) {
  const match = /^L?(\d+)(?:\s*[-–]\s*L?(\d+))?$/i.exec(text.trim());
  if (!match) throw Error("请输入行号或范围，例如 12 或 12-36。");
  return fileRange(ref, Number(match[1]), Number(match[2] || match[1]));
}
function declarationPicker(host, a3, update, promote = false) {
  const { declarations, structure, ref, lines } = a3;
  const panel = host.createDiv({ cls: "co-declaration" });
  const select = panel.createEl("label", { text: "归档对象" }).createEl("select", { cls: "co-archive-member" });
  const option2 = (text, value) => select.createEl("option", { text }).value = value;
  if (declarations.length > 1 || a3.stored.length) option2("请选择具体成员…", "");
  for (const [i, d] of declarations.entries())
    option2("struct " + d.name + (d.field ? "." + d.field : "") + " · " + label(d.ref), String(i));
  for (const [i, d] of a3.stored.entries())
    option2("复用 struct " + d.name + (d.field ? "." + d.field : "") + " · " + label(d.ref), "saved-" + i);
  if (!promote) {
    if (!structure) option2("沿用节点类型 · 无法定位时待归类", "normal");
    option2("待归类 · 保留原选区", "inbox");
  }
  if (lines) option2("手动指定结构体与字段…", "manual");
  const manual = panel.createDiv({ cls: "co-decl-manual" });
  const input = (caption, value, placeholder) => {
    const el = manual.createEl("label", { text: caption }).createEl("input", { type: "text" });
    el.value = value;
    el.placeholder = placeholder;
    return el;
  };
  const name2 = input("结构体名", structure?.name || "", "dentry");
  const root = input("结构体范围", label(structure?.root || ref), "12-36");
  if (promote) {
    name2.disabled = true;
    root.disabled = true;
  }
  const field = input(promote ? "字段路径" : "字段路径 · 留空记录结构体", "", "d_u.d_alias");
  const range = input("字段范围", label(ref), "18-19");
  const summary = panel.createDiv({ cls: "co-archive-info" });
  const preview = panel.createEl("details");
  preview.createEl("summary", { text: "查看完整定义" });
  const code = preview.createEl("pre");
  const read2 = () => {
    const key3 = select.value;
    if (!key3) throw Error("请先选择具体成员。");
    if (key3.startsWith("saved-")) {
      const d = a3.stored[Number(key3.slice(6))];
      return { choice: { manual: d }, selected: d };
    }
    if (key3 === "normal") return { choice: {} };
    if (key3 === "inbox") return { choice: { inbox: true } };
    if (key3 === "manual") {
      const owner = parseRange2(ref, root.value);
      const path = field.value.trim() || void 0;
      if (promote && !path) throw Error("请指定要提升的字段。");
      const d = { name: name2.value.trim(), root: owner, field: path, ref: path ? parseRange2(ref, range.value) : owner };
      return { choice: { manual: d }, selected: d };
    }
    const selected = declarations[Number(key3)];
    return { choice: { member: selected.field || "" }, selected };
  };
  const render = () => {
    manual.hidden = select.value !== "manual";
    preview.hidden = true;
    summary.textContent = "";
    try {
      const { selected: d } = read2();
      if (!d) {
        update();
        return;
      }
      const { existing } = matchDeclaration(a3, d);
      update(d.field || "struct " + d.name, d);
      summary.textContent = "struct " + d.name + " " + label(d.root) + (d.field ? "  ›  " + d.field + " " + label(d.ref) : "") + (existing ? "\n已有记录 · " + existing.title + "，新说明将追加到详情" : "");
      if (lines) {
        preview.hidden = false;
        code.textContent = lines.slice(d.root.start - 1, d.root.end).map((s, i) => String(i + d.root.start) + "  " + s).join("\n");
      }
    } catch (e) {
      summary.textContent = e instanceof Error ? e.message : String(e);
      update();
    }
  };
  select.onchange = render;
  manual.oninput = render;
  render();
  return read2;
}
var PromoteFieldModal = class extends CodeOutlineModal {
  constructor(app, analysis, save, hasNote) {
    super(app);
    this.analysis = analysis;
    this.save = save;
    this.hasNote = hasNote;
  }
  onOpen() {
    const root = this.contentEl;
    root.addClass("co-modal");
    root.createEl("h2", { text: this.hasNote ? "转为字段" : "添加字段" });
    const { ref, lines } = this.analysis;
    if (lines) root.createEl("pre", { text: "L" + ref.start + "  " + lines[ref.start - 1].trim() });
    const read2 = declarationPicker(root, this.analysis, () => {
    }, true);
    root.createEl("button", { type: "button", text: "保存字段", cls: "mod-cta" }).onclick = () => {
      try {
        if (this.save(read2().choice)) this.close();
      } catch (e) {
        new import_obsidian37.Notice(String(e));
      }
    };
  }
  onClose() {
    this.contentEl.empty();
  }
};

// src/version-modal.ts
var import_obsidian38 = require("obsidian");
var VersionModal = class extends CodeOutlineModal {
  constructor(app, store, nodes, save, batch, initial = "") {
    super(app, "version");
    this.store = store;
    this.nodes = nodes;
    this.save = save;
    this.batch = batch;
    this.initial = initial;
    this.live = false;
    this.generation = 0;
  }
  onOpen() {
    this.live = true;
    const root = this.contentEl, original = this.nodes[0].entry;
    root.addClass("co-modal", "co-version-modal");
    root.createEl("h2", { text: "源码版本对比与迁移" });
    root.createDiv({ cls: "co-parent-help", text: original.title + " · " + original.ref.path + " " + label(original.ref) + " · " + original.ref.sha });
    root.createDiv({ cls: "co-parent-help", text: "新建独立大纲；原节点、原链接、已有引用不会修改。其它文件或提交的子节点保留原链接，请确认。" });
    const target = root.createEl("input", { type: "text", cls: "co-version-target", attr: { placeholder: "新的完整 commit SHA 或源码永久链接", "aria-label": "目标版本" } });
    target.value = this.initial;
    if (this.batch) root.createEl("button", { type: "button", cls: "co-file-open", text: "按文件检查复用与批量迁移" }).onclick = () => {
      this.close();
      this.batch?.(target.value);
    };
    const load = root.createEl("button", { type: "button", cls: "mod-cta co-version-load", text: "查找目标源码" });
    root.createEl("button", { type: "button", cls: "co-version-cancel", text: "取消" }).onclick = () => this.close();
    const status = root.createDiv({ cls: "co-parent-help", attr: { "aria-live": "polite" } });
    const result = root.createDiv({ cls: "co-version-result" });
    const reset = () => {
      this.generation++;
      result.empty();
      status.textContent = "";
      load.disabled = false;
    };
    target.oninput = reset;
    load.onclick = async () => {
      const token = ++this.generation;
      result.empty();
      load.disabled = true;
      status.textContent = "正在读取两个版本…";
      try {
        const { ref, explicit } = versionTarget(original.ref, target.value);
        const [oldLines, newLines] = await Promise.all([this.store.get(original.ref), this.store.get(ref, false)]);
        if (!this.live || token !== this.generation) return;
        if (!snippet(oldLines, original.ref).length || !newLines.length) throw Error("原选区无效或目标文件为空。");
        if (explicit && !snippet(newLines, ref).length) throw Error("目标永久链接超出文件行数。");
        status.textContent = "目标：" + ref.path + " · " + ref.sha + " · " + newLines.length + " 行";
        const candidates = versionCandidates(original.ref, ref, oldLines, newLines, original.title);
        const picker = result.createEl("select", { cls: "co-version-candidates", attr: { "aria-label": "目标候选区间" } });
        picker.createEl("option", { text: candidates.length ? "选择候选或手动输入区间" : "未找到可靠候选，请手动输入区间" }).value = "";
        for (const candidate of candidates) picker.createEl("option", { text: "L" + rangeText(candidate) + " · " + candidate.reason }).value = rangeText(candidate);
        const range = result.createEl("input", { type: "text", cls: "co-version-range", attr: { placeholder: "目标行号，例如 120-145", "aria-label": "目标区间" } });
        range.value = explicit ? rangeText(ref) : candidates.length === 1 ? rangeText(candidates[0]) : "";
        picker.value = range.value;
        const locator = result.createDiv({ cls: "co-version-locator" });
        const search = locator.createEl("input", { type: "search", attr: { placeholder: "在目标文件中查找源码文本（辅助定位）", "aria-label": "目标源码搜索" } });
        const hits = locator.createDiv({ cls: "co-version-hits" });
        search.oninput = () => {
          hits.empty();
          const needle = search.value.trim();
          if (!needle) return;
          let count = 0;
          for (let i = 0; i < newLines.length; i++) {
            if (!newLines[i].includes(needle)) continue;
            if (count++ >= 40) continue;
            const item = hits.createEl("button", { type: "button", text: "L" + (i + 1) + " · " + newLines[i].trim().slice(0, 160) });
            item.onclick = () => {
              range.value = String(i + 1);
              body.empty();
            };
          }
          if (count > 40) hits.createDiv({ text: "共 " + count + " 处，显示前 40 处，请缩小搜索。" });
          else if (!count) hits.createDiv({ text: "没有匹配" });
        };
        const preview = result.createEl("button", { type: "button", cls: "co-version-preview", text: "生成差异与迁移预览" });
        const body = result.createDiv({ cls: "co-version-body" });
        picker.onchange = () => {
          range.value = picker.value;
          body.empty();
        };
        range.oninput = () => body.empty();
        preview.onclick = () => {
          body.empty();
          const r = parseRange(range.value, newLines.length);
          if (!r) {
            body.createDiv({ text: "请输入目标文件的有效行号范围。" });
            return;
          }
          this.renderPlan(body, ref, r, oldLines, newLines);
        };
        if (range.value) preview.click();
      } catch (e) {
        if (this.live && token === this.generation) status.textContent = e instanceof Error ? e.message : String(e);
      } finally {
        if (this.live && token === this.generation) load.disabled = false;
      }
    };
    if (this.initial) load.click();
  }
  renderPlan(body, target, rootRange, oldLines, newLines) {
    const original = this.nodes[0].entry, targetRoot = migratedRef(target, rootRange);
    const diff = versionDiff(original.ref, targetRoot, oldLines, newLines);
    const plus = diff.rows.filter((row) => row.kind === "add").length, minus = diff.rows.filter((row) => row.kind === "remove").length;
    body.createEl("h3", { text: "源码差异" });
    body.createDiv({ cls: "co-parent-help", text: "+" + plus + " / −" + minus + " 行" + (diff.coarse ? "（区间较大，显示整段替换，不计算精细差异）" : "") });
    const code = body.createDiv({ cls: "co-version-diff" });
    const show = (start2, end2) => {
      for (const row of diff.rows.slice(start2, end2)) {
        const el = code.createDiv({ cls: "co-version-diff-row co-diff-" + row.kind });
        el.createSpan({ text: row.old ? String(row.old) : "" });
        el.createSpan({ text: row.next ? String(row.next) : "" });
        el.createSpan({ text: row.kind === "add" ? "+" : row.kind === "remove" ? "−" : " " });
        el.createEl("code", { text: row.text || " " });
      }
    };
    show(0, 500);
    if (diff.rows.length > 500) {
      const more = body.createEl("button", { text: "继续显示差异（每次 500 行）" });
      let shown = 500;
      more.onclick = () => {
        show(shown, shown + 500);
        shown += 500;
        if (shown >= diff.rows.length) more.remove();
      };
    }
    body.createEl("h3", { text: "节点与行批注迁移" });
    body.createDiv({ cls: "co-parent-help", text: "空白表示待确认。仅相同文本或唯一上下文自动建议；输入新行号须核对。批注填「-」表示仅保留在原分析，不复制。" });
    const inputs = [];
    const list = body.createDiv({ cls: "co-version-nodes" });
    const ready = body.createDiv({ cls: "co-parent-help" });
    for (const [i, row] of this.nodes.entries()) {
      const e = row.entry, box = list.createDiv({ cls: "co-version-node" });
      box.createDiv({ text: " ".repeat(row.depth * 2) + e.title + " · " + label(e.ref) });
      if (!inVersion(original.ref, e.ref)) {
        box.createDiv({ cls: "co-parent-help", text: "其他文件或提交：原样保留源码链接与批注" });
        continue;
      }
      const field = box.createEl("input", { type: "text", cls: "co-migrate-range", attr: { "aria-label": "目标区间 · " + e.title, placeholder: "目标区间（例如 120-145）" } });
      const matches = i === 0 ? [rootRange] : contains(original.ref, e.ref) ? mapRange(e.ref, oldLines, newLines, rootRange) : [];
      field.value = matches.length === 1 ? rangeText(matches[0]) : "";
      field.disabled = i === 0;
      const describe = box.createDiv({ cls: "co-parent-help", text: i === 0 ? "用户指定的根区间" : matches.length === 1 ? "唯一相同文本区间" : matches.length ? "多处相同文本，请选择：" + matches.map(rangeText).join("、") : "原区间未找到或不在根区间内，请手动确认" });
      const notes2 = /* @__PURE__ */ new Map();
      const noteRows = box.createDiv();
      const fill = () => {
        noteRows.empty();
        notes2.clear();
        const next = parseRange(field.value, newLines.length);
        for (const [line, text] of e.lineNotes) {
          const info = noteRows.createDiv({ cls: "co-version-annotation" });
          info.createDiv({ text: "L" + line + " · " + text });
          info.createEl("code", { cls: "co-version-old-line", text: oldLines[line - 1] || "(空行)" });
          const map = next ? mapLine(line, oldLines, newLines, e.ref, next) : { kind: "missing", candidates: [] };
          const f = info.createEl("input", { type: "text", cls: "co-migrate-line", attr: { "aria-label": e.title + " L" + line + " 新行号", placeholder: "目标行号或 -" } });
          f.value = map.kind === "exact" && "line" in map ? String(map.line) : "";
          info.createDiv({ cls: "co-parent-help", text: map.kind === "exact" ? "唯一相同文本/上下文" : map.kind === "ambiguous" ? "有歧义：" + map.candidates.join("、") : map.kind === "changed" ? "相邻锚点匹配，疑似修改，候选行：" + map.candidates.join("、") : map.kind === "deleted" ? "相邻锚点匹配，原行在目标区间已删除，请确认" : "原行未找到（可能修改/删除），请核对" });
          const current = info.createEl("code", { cls: "co-version-new-line" });
          const update = () => {
            const r = parseRange(f.value, newLines.length);
            current.textContent = r && r.start === r.end ? "新 L" + r.start + " · " + (newLines[r.start - 1] || "(空行)") : "";
          };
          f.oninput = () => {
            update();
            check();
          };
          update();
          notes2.set(line, f);
        }
      };
      inputs.push({ row, range: field, notes: notes2 });
      field.oninput = () => {
        describe.textContent = "手动区间，请核对对应代码";
        fill();
        check();
      };
      fill();
    }
    const confirm = body.createEl("button", { type: "button", cls: "mod-cta co-version-confirm", text: "确认新建迁移大纲" });
    const choose = () => {
      const choices = [];
      for (const row of this.nodes) {
        const e = row.entry, field = inputs.find((input) => input.row === row);
        if (!field) {
          choices.push({ entry: e, ref: e.ref, notes: new Map(e.lineNotes), changed: false });
          continue;
        }
        const r = parseRange(field.range.value, newLines.length);
        if (!r) throw Error(e.title + "：请确认目标区间。");
        if (contains(original.ref, e.ref) && (r.start < rootRange.start || r.end > rootRange.end)) throw Error(e.title + "：目标区间应包含在新的根区间内。");
        const notes2 = /* @__PURE__ */ new Map();
        for (const [line, input] of field.notes) {
          if (input.value.trim() === "-") continue;
          const n = parseRange(input.value, newLines.length);
          if (!n || n.start !== n.end || n.start < r.start || n.start > r.end) throw Error(e.title + " L" + line + "：请填写选区内目标行号，或明确填 -。");
          if (notes2.has(n.start)) throw Error(e.title + "：多条批注不能迁移到同一行。");
          notes2.set(n.start, e.lineNotes.get(line));
        }
        choices.push({ entry: e, ref: migratedRef(target, r), notes: notes2, changed: true });
      }
      const parents = [];
      for (let i = 0; i < choices.length; i++) {
        const depth = this.nodes[i].depth, parent = parents[depth - 1], child = choices[i];
        if (parent && parent.changed && child.changed && contains(parent.entry.ref, child.entry.ref) && !contains(parent.ref, child.ref))
          throw Error(child.entry.title + "：新范围不在原逻辑父节点的新范围内。");
        parents[depth] = child;
        parents.length = depth + 1;
      }
      return choices;
    };
    function check() {
      try {
        const choices = choose();
        const skipped = choices.reduce((n, c) => n + c.entry.lineNotes.size - c.notes.size, 0);
        ready.textContent = choices.length + " 个节点可复制" + (skipped ? " · " + skipped + " 条批注仅保留在原分析" : "") + "；迁移节点标记待分析。原分析不变。";
        confirm.disabled = false;
      } catch (e) {
        ready.textContent = e instanceof Error ? e.message : String(e);
        confirm.disabled = true;
      }
    }
    confirm.onclick = () => {
      try {
        if (this.save(choose())) this.close();
      } catch (e) {
        new import_obsidian38.Notice(e instanceof Error ? e.message : String(e));
      }
    };
    check();
  }
  onClose() {
    this.live = false;
    this.generation++;
    this.contentEl.empty();
  }
};

// src/transfer-service.ts
var import_state4 = require("@codemirror/state");
var import_commands7 = require("@codemirror/commands");
var TransferService = class {
  constructor(app) {
    this.app = app;
    this.busy = false;
    this.resolve = (link, from) => this.app.metadataCache.getFirstLinkpathDest(link, from)?.path;
  }
  get running() {
    return this.busy;
  }
  get needsRecovery() {
    return !!this.journal?.failed;
  }
  openNotes(path, source, strict = true) {
    const notes2 = [];
    for (const leaf of this.app.workspace.getLeavesOfType("markdown")) {
      const view = leaf.view;
      if (view.file?.path !== path) continue;
      const editor = view.editor?.cm;
      if (view.getMode() === "source" && editor?.dom.isConnected && filePath(editor) === path && !notes2.some((n) => n.editor === editor)) notes2.push({ view, editor });
      else if (view.getMode() === "source" && (!editor || !editor.dom.isConnected)) throw Error("请先关闭无法读取的编辑窗口：" + path);
    }
    if (source && filePath(source) === path && source.dom.isConnected && !notes2.some((n) => n.editor === source)) throw Error("源笔记编辑窗口已变化，请重新打开。");
    if (notes2.length > 1 && (strict || notes2.some((n) => n.editor.state.doc.toString() !== notes2[0].editor.state.doc.toString()))) throw Error("同一笔记有多个编辑窗口，请保留一个：" + path);
    return notes2;
  }
  /** A snapshot uses current editor content instead of stale cached file contents. */
  async snapshot(source) {
    const notes2 = /* @__PURE__ */ new Map();
    for (const file of this.app.vault.getMarkdownFiles()) {
      const open = this.openNotes(file.path, source, false)[0];
      notes2.set(file.path, open ? open.editor.state.doc.toString() : await this.app.vault.read(file));
    }
    return notes2;
  }
  countLinks(notes2, guard, original, skip = /* @__PURE__ */ new Set()) {
    const counts = original ? guard.baseline : /* @__PURE__ */ new Map();
    for (const [path, text] of notes2) {
      if (path === guard.destination || skip.has(path) || !text.includes("#^co-")) continue;
      for (const { link } of wikiLinks(text)) {
        const part = targetParts(link);
        if (!part?.file || !guard.ids.has(part.id) || this.resolve(part.file, path) !== guard.destination) continue;
        const key3 = JSON.stringify([path, link]);
        const count = (counts.get(key3) ?? 0) + 1;
        if (!original && count > (guard.baseline.get(key3) ?? 0))
          throw Error("恢复会使新增引用失效，请先核对：" + path + " · [[" + link + "]]");
        counts.set(key3, count);
      }
    }
  }
  io(source) {
    const get = (path) => {
      const file = this.app.vault.getFileByPath(path);
      if (!file || file.extension !== "md") throw Error("笔记已删除或重命名：" + path);
      return file;
    };
    const read2 = async (path) => {
      const file = get(path);
      const disk = await this.app.vault.read(file);
      const open = this.openNotes(path, source)[0];
      if (open && open.editor.state.doc.toString() !== disk) throw Error("笔记尚未保存或磁盘内容已变化，请等待保存后重试：" + path);
      return disk;
    };
    return { read: read2, write: async (edit) => {
      const file = get(edit.path);
      if (await read2(edit.path) !== edit.before) throw Error("笔记内容已变化：" + edit.path);
      const open = this.openNotes(edit.path, source)[0];
      if (open) {
        const { editor, view } = open;
        if (editor.state.readOnly || editor.state.doc.toString() !== edit.before) throw Error("编辑窗口不可写或已变化：" + edit.path);
        const changes = editor.state.changes(edit.changes);
        if (changes.apply(editor.state.doc).toString() !== edit.after) throw Error("无法验证编辑结果：" + edit.path);
        editor.dispatch({ changes, annotations: [import_state4.Transaction.userEvent.of("input.outline.transfer"), import_state4.Transaction.addToHistory.of(false), import_commands7.isolateHistory.of("full")] });
        await view.save();
      } else {
        await this.app.vault.process(file, (text) => {
          if (text !== edit.before || this.openNotes(edit.path, source).length) throw Error("笔记内容或编辑窗口已变化：" + edit.path);
          return edit.after;
        });
      }
      if (await read2(edit.path) !== edit.after) throw Error("保存后内容校验失败：" + edit.path);
    } };
  }
  async run(plan, preview, source) {
    if (this.busy || this.needsRecovery) throw Error("已有跨笔记操作或待恢复内容，请先完成恢复。");
    this.busy = true;
    try {
      const current = await this.snapshot(source);
      const equal2 = (a3, b) => a3.size === b.size && [...a3].every(([path, text]) => b.get(path) === text);
      if (!equal2(current, preview)) throw Error("预览后笔记库内容已变化，请重新生成预览。");
      const assigned = [...plan.idMap].filter(([a3, b]) => a3 !== b).map(([, b]) => b);
      const verified = planTransfer(current, plan.choice, this.resolve, () => {
        const next = assigned.shift();
        if (!next) throw Error("块 ID 分配已变化，请重新预览。");
        return next;
      });
      if (assigned.length || verified.edits.length !== plan.edits.length || verified.edits.some((e, i) => e.path !== plan.edits[i].path || e.after !== plan.edits[i].after)) throw Error("链接解析已变化，请重新生成预览。");
      const io = this.io(source);
      for (const edit of plan.edits) if (await io.read(edit.path) !== edit.before) throw Error("笔记已变化：" + edit.path);
      const guard = { destination: plan.choice.destination, ids: new Set(plan.idMap.values()), baseline: /* @__PURE__ */ new Map() };
      this.countLinks(preview, guard, true);
      const expected = new Map(preview);
      const guarded = { read: io.read, write: async (edit) => {
        if (plan.choice.mode === "move" && edit.path === plan.choice.source && edit.before === plan.sourceGuard.before && edit.after !== edit.before) {
          const latest = await this.snapshot(source);
          if (!equal2(latest, expected)) throw Error("写入过程中笔记库发生变化，已阻止删除源子树。");
        }
        if (edit.path === guard.destination && edit.after === preview.get(guard.destination))
          this.countLinks(await this.snapshot(source), guard, false);
        await io.write(edit);
        expected.set(edit.path, edit.after);
      } };
      const result = await executeTransfer(plan, guarded);
      if (result.pending.length) this.journal = { edits: result.pending, failed: !result.ok, guard };
      return result;
    } finally {
      this.busy = false;
    }
  }
  async recover() {
    if (this.busy) throw Error("正在执行跨笔记操作。");
    const journal = this.journal;
    if (!journal) throw Error("没有可恢复的跨笔记操作（恢复记录仅保留在当前插件会话）。");
    this.busy = true;
    try {
      const io = this.io();
      if (!journal.failed) {
        for (const edit of journal.edits) if (await io.read(edit.path) !== edit.after) throw Error("笔记已被修改，不能自动撤销：" + edit.path);
      }
      const { guard, edits } = journal;
      this.countLinks(await this.snapshot(), guard, false, new Set(edits.map((e) => e.path)));
      const result = await recoverTransfer(edits, { read: io.read, write: async (edit) => {
        if (edit.path === guard.destination) this.countLinks(await this.snapshot(), guard, false);
        await io.write(edit);
      } });
      this.journal = result.pending.length ? { edits: result.pending, failed: true, guard } : void 0;
      return result;
    } finally {
      this.busy = false;
    }
  }
};

// src/split-outline.ts
function splitForm(root, { tree, save }, close, fixedId) {
  const form = root.createEl("form", { cls: "co-split-outline" });
  const headings = new Map(tree.markers.map((m) => [m.first, m.heading?.title]));
  const choices = tree.parents().map((item) => {
    const node = tree.byId.get(item.id);
    const first = tree.byId.get(node.block).entry;
    const group = headings.get(first.from) || first.title;
    const source = item.ref.path + " " + label(item.ref) + " · " + item.ref.sha.slice(0, 8);
    return { node, group, source, path: item.path, issue: tree.splitOutlineIssue(node) };
  });
  const search = fixedId ? void 0 : form.createEl("label", { text: "搜索当前笔记" }).createEl("input", { type: "search", cls: "co-split-search" });
  const select = fixedId ? void 0 : form.createEl("label", { text: "选择根节点" }).createEl("select", { cls: "co-split-select" });
  const location3 = form.createDiv({ cls: "co-parent-path" });
  const title = form.createEl("label", { text: "大纲标题" }).createEl("input", { type: "text", cls: "co-outline-input" });
  const summary = form.createDiv({ cls: "co-parent-help", attr: { "aria-live": "polite" } });
  const actions = form.createDiv({ cls: "co-form-actions" });
  actions.createEl("button", { type: "button", text: "取消" }).onclick = close;
  const apply = actions.createEl("button", { type: "submit", text: "拆分为独立大纲", cls: "mod-cta" });
  const selected = () => choices.find((c) => c.node.entry.id === (fixedId || select?.value));
  const update = () => {
    const choice2 = selected();
    apply.disabled = title.disabled = !choice2 || !!choice2.issue;
    title.placeholder = choice2?.node.entry.title || "默认使用节点标题";
    location3.textContent = choice2 ? choice2.path + " · " + choice2.source : "";
    if (!choice2) {
      summary.textContent = "";
      return;
    }
    const { node, group, issue } = choice2;
    const children = node.count ? "及其下的 " + node.count + " 个节点" : "";
    summary.textContent = issue || "将「" + node.entry.title + "」" + children + "移出「" + group + "」，在该大纲下方新建独立大纲。原有批注和块引用会保留。";
  };
  if (search && select) {
    search.placeholder = "节点标题、大纲标题、源码路径或块 ID";
    search.onkeydown = (event) => {
      if (event.key === "Enter") event.preventDefault();
    };
    const filter = () => {
      const query = search.value.trim().toLowerCase();
      const matches = choices.filter((c) => [c.node.entry.title, c.group, c.source, c.node.entry.id].join(" ").toLowerCase().includes(query));
      select.empty();
      select.createEl("option", { text: matches.length ? "请选择现有节点" : "没有匹配的节点" }).value = "";
      for (const { node, group, issue } of matches) {
        const text = node.entry.title + " · " + label(node.entry.ref) + " · " + group + " · ^" + node.entry.id;
        const option2 = select.createEl("option", { text: issue ? text + "（" + issue + "）" : text });
        option2.value = node.entry.id;
        option2.disabled = !!issue;
      }
      const only = matches.length === 1 ? matches[0] : void 0;
      select.value = only && !only.issue ? only.node.entry.id : "";
      update();
      if (only?.issue) summary.textContent = only.issue;
    };
    search.oninput = filter;
    select.onchange = update;
    filter();
  } else update();
  form.onsubmit = (event) => {
    event.preventDefault();
    const choice2 = selected();
    if (choice2 && !choice2.issue && save(choice2.node.entry.id, title.value.trim())) close();
  };
  return { form, focus: () => (search || title).focus() };
}
function outlineSourcePicker(root, create, context, close) {
  const modes = root.createDiv({ cls: "co-outline-modes" });
  create.before(modes);
  const fresh = modes.createEl("button", { type: "button", text: "新增源码" });
  const existing = modes.createEl("button", { type: "button", text: "选择现有节点", cls: "co-use-existing" });
  let panel;
  const switchMode = (move) => {
    fresh.setAttribute("aria-pressed", String(!move));
    existing.setAttribute("aria-pressed", String(move));
    create.hidden = move;
    if (move) panel ?? (panel = splitForm(root, context, close));
    if (panel) panel.form.hidden = !move;
    if (move) panel?.focus();
  };
  fresh.onclick = () => switchMode(false);
  existing.onclick = () => switchMode(true);
  switchMode(false);
}
var SplitOutlineModal = class extends CodeOutlineModal {
  constructor(app, context, id) {
    super(app, "title");
    this.context = context;
    this.id = id;
  }
  onOpen() {
    this.contentEl.addClass("co-modal");
    this.contentEl.createEl("h2", { text: "拆分为独立大纲" });
    splitForm(this.contentEl, this.context, () => this.close(), this.id).focus();
  }
  onClose() {
    this.contentEl.empty();
  }
};

// src/transfer-modal.ts
var import_obsidian39 = require("obsidian");
var TransferModal = class extends CodeOutlineModal {
  constructor(app, view, entry, service, mode = "copy", completed = () => {
  }) {
    super(app);
    this.view = view;
    this.entry = entry;
    this.service = service;
    this.mode = mode;
    this.completed = completed;
    this.live = false;
    this.active = false;
  }
  onOpen() {
    this.live = true;
    const root = this.contentEl;
    root.addClass("co-modal", "co-transfer-modal");
    root.createEl("h2", { text: "跨笔记转移子树 · " + this.entry.title });
    const source = filePath(this.view);
    root.createDiv({ cls: "co-parent-path", text: "源笔记：" + source });
    const mode = root.createEl("label", { text: "操作" }).createEl("select", { cls: "co-transfer-mode" });
    mode.createEl("option", { text: "复制子树（保留原分析）" }).value = "copy";
    mode.createEl("option", { text: "移动子树（更新引用）" }).value = "move";
    mode.value = this.mode;
    const search = root.createEl("label", { text: "搜索目标笔记" }).createEl("input", { type: "search", cls: "co-transfer-search" });
    const dest = root.createEl("label", { text: "目标笔记" }).createEl("select", { cls: "co-transfer-destination" });
    const anchor = root.createEl("label", { text: "插入位置" }).createEl("select", { cls: "co-transfer-anchor" });
    const status = root.createDiv({ cls: "co-parent-help", text: "正在读取笔记库…" });
    const summary = root.createDiv({ cls: "co-transfer-summary" });
    const actions = root.createDiv({ cls: "co-form-actions" });
    const cancel = actions.createEl("button", { type: "button", text: "取消" });
    cancel.onclick = () => {
      if (!this.active) this.close();
    };
    const preview = actions.createEl("button", { type: "button", text: "预览影响范围", cls: "co-transfer-preview" });
    const apply = actions.createEl("button", { type: "button", text: "确认转移", cls: "mod-cta co-transfer-apply" });
    let snapshot, plan;
    preview.disabled = apply.disabled = true;
    const clearPlan = () => {
      plan = void 0;
      apply.disabled = true;
      summary.empty();
    };
    const fillAnchor = () => {
      clearPlan();
      anchor.empty();
      anchor.createEl("option", { text: "新建独立大纲（笔记末尾）" }).value = "";
      const content = snapshot?.get(dest.value);
      if (content === void 0) return;
      const tree = new OutlineTree(content);
      for (const n of tree.nodes) {
        if (n.entry.unsafeMetadata) continue;
        if (n.block === n.entry.id) anchor.createEl("option", { text: "追加到大纲顶层 · " + n.entry.title }).value = "top:" + n.entry.id;
        anchor.createEl("option", { text: "　".repeat(Math.min(n.depth, 10)) + "作为子节点 · " + n.entry.title }).value = "child:" + n.entry.id;
      }
      preview.disabled = false;
    };
    const fillDest = () => {
      const old = dest.value, filter = search.value.toLowerCase();
      dest.empty();
      for (const path of [...snapshot?.keys() || []].filter((p) => p !== source && p.toLowerCase().includes(filter)).sort()) dest.createEl("option", { text: path }).value = path;
      if ([...dest.options].some((o) => o.value === old)) dest.value = old;
      fillAnchor();
      preview.disabled = !dest.value;
    };
    search.oninput = fillDest;
    dest.onchange = fillAnchor;
    anchor.onchange = clearPlan;
    mode.onchange = clearPlan;
    const freeze = (state) => {
      this.active = state;
      for (const el of [mode, search, dest, anchor, preview, cancel]) el.disabled = state;
      apply.disabled = state || !plan;
    };
    preview.onclick = async () => {
      if (!snapshot || !dest.value || this.active) return;
      clearPlan();
      freeze(true);
      try {
        const [kind, id] = anchor.value.split(":");
        const destination = dest.value, selectedMode = mode.value;
        const fresh = await this.service.snapshot(this.view);
        if (!this.live) return;
        const text = fresh.get(source);
        const current = text !== void 0 && new OutlineTree(text).byId.get(this.entry.id);
        if (!current || current.entry.ref.url !== this.entry.ref.url) throw Error("源节点已变化，请重新选择。");
        snapshot = fresh;
        if (!snapshot.has(destination)) {
          fillDest();
          throw Error("目标笔记已移动或删除，请重新选择。");
        }
        if (id && !new OutlineTree(snapshot.get(destination)).byId.has(id)) {
          fillAnchor();
          throw Error("目标节点已变化，请重新选择。");
        }
        plan = planTransfer(snapshot, { source, id: this.entry.id, destination, anchor: id, asChild: kind === "child", mode: selectedMode }, this.service.resolve);
        summary.createDiv({ cls: "co-transfer-headline", text: `${plan.nodes} 个节点 · ${plan.references} 处链接调整 · ${plan.edits.length} 篇笔记写入` });
        summary.createDiv({ text: "目标：" + plan.choice.destination + " · 根节点 ID " + plan.idMap.get(this.entry.id) });
        for (const edit of plan.edits) summary.createDiv({ cls: "co-transfer-file", text: edit.path });
        const changed2 = [...plan.idMap].filter(([a3, b]) => a3 !== b);
        if (changed2.length) {
          const details = summary.createEl("details");
          details.createEl("summary", { text: `${changed2.length} 个块 ID 将重新分配` });
          for (const [old, next] of changed2) details.createDiv({ cls: "co-transfer-file", text: old + " → " + next });
        }
        summary.createDiv({ cls: "co-parent-help", text: "目标优先写入，源最后移除。跨文件操作请使用专用恢复命令，不要逐篇 Ctrl+Z。只重写原生 Wiki 双链；Markdown 格式块链接须先手动转换。恢复前会检查新增的目标块双链。恢复记录仅保留在当前插件会话。" });
        status.textContent = "请核对写入范围。任何笔记发生变化都会要求重新预览。";
        apply.disabled = false;
      } catch (e) {
        if (this.live) status.textContent = e instanceof Error ? e.message : String(e);
        plan = void 0;
      } finally {
        if (this.live) freeze(false);
      }
    };
    apply.onclick = async () => {
      if (!plan || !snapshot || this.active) return;
      freeze(true);
      try {
        const result = await this.service.run(plan, snapshot, this.view);
        if (!result.ok) {
          const message2 = result.message + (result.pending.length ? "；待恢复笔记：" + result.pending.map((e) => e.path).join("、") + "。请勿重启插件，先运行「恢复上次跨笔记转移」。" : "");
          new import_obsidian39.Notice(message2, 15e3);
          if (this.live) status.textContent = message2;
          clearPlan();
          return;
        }
        new import_obsidian39.Notice((plan.choice.mode === "move" ? "已移动" : "已复制") + ` ${plan.nodes} 个节点到 ${plan.choice.destination}。可用「恢复上次跨笔记转移」撤销。`, 1e4);
        this.completed();
        if (this.live) this.close();
      } catch (e) {
        if (this.live) status.textContent = e instanceof Error ? e.message : String(e);
        clearPlan();
      } finally {
        if (this.live) freeze(false);
      }
    };
    void this.service.snapshot(this.view).then((notes2) => {
      if (!this.live) return;
      const text = notes2.get(source);
      const n = text !== void 0 && new OutlineTree(text).byId.get(this.entry.id);
      if (!n || n.entry.ref.url !== this.entry.ref.url || n.entry.from !== this.entry.from) {
        status.textContent = "源节点已变化，请重新选择。";
        return;
      }
      snapshot = notes2;
      fillDest();
      status.textContent = dest.value ? "选择目标后预览。" : "没有其他可用笔记。";
    }, (e) => {
      if (this.live) status.textContent = e instanceof Error ? e.message : String(e);
    });
  }
  onClose() {
    this.live = false;
    this.contentEl.empty();
  }
};

// src/field-hover.ts
function fieldHover(host, list, renderer, edit) {
  const doc = host.ownerDocument, win = doc.defaultView;
  let timer, release;
  const close = () => {
    win.clearTimeout(timer);
    release?.();
    release = void 0;
  };
  list.addEventListener("scroll", close);
  const bind = (row, name2, entry, caption, summary) => {
    row.addClass("co-declaration-row");
    if (summary) {
      const text = summary.replace(/\[\[(?:[^\]|]+\|)?([^\]]+)\]\]/g, "$1").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/(`+|\*\*|~~)(.+?)\1/g, "$2");
      name2.createSpan({ cls: "co-field-summary", text });
    }
    const trigger = row.createEl("button", { type: "button", cls: "co-field-trigger", attr: {
      "aria-label": "查看详情 · " + caption + " · " + statusLabel(entry.status),
      "aria-expanded": "false",
      "aria-haspopup": "dialog"
    } });
    const dot = trigger.createSpan({ cls: "co-field-status", attr: { "aria-hidden": "true" } });
    if (entry.status) styleStatus(dot, entry.status);
    const panel = doc.createElement("div");
    panel.className = "co-field-card";
    panel.tabIndex = -1;
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", caption + " 详情");
    const head = panel.createDiv("co-field-head");
    head.createEl("strong", { text: caption });
    if (caption !== entry.title) head.createSpan({ text: entry.title });
    const meta = panel.createDiv("co-field-meta");
    meta.createDiv({ text: entry.ref.path + " · " + label(entry.ref) });
    const notes2 = panel.createDiv("co-field-notes");
    const links = panel.createDiv("co-field-links");
    const tools = panel.createDiv("co-reader-item-tools");
    const position = () => {
      const bounds = host.getBoundingClientRect(), rect = row.getBoundingClientRect();
      const edge = rect.right - bounds.left + 6;
      panel.style.maxWidth = Math.max(240, bounds.width - edge - 8) + "px";
      const left = Math.min(edge, bounds.width - panel.offsetWidth - 8);
      const top = Math.min(rect.top - bounds.top, bounds.height - panel.offsetHeight - 8);
      panel.style.left = Math.max(8, left) + "px";
      panel.style.top = Math.max(8, top) + "px";
    };
    const outside = (e) => {
      if (!panel.contains(e.target) && !trigger.contains(e.target)) close();
    };
    const escape = (e) => {
      if (e.key !== "Escape" || e.isComposing) return;
      e.preventDefault();
      e.stopPropagation();
      const restore = panel.contains(doc.activeElement);
      close();
      if (restore) trigger.focus({ preventScroll: true });
    };
    const open = () => {
      if (!row.isConnected || panel.isConnected) return;
      close();
      host.append(panel);
      panel.scrollTop = 0;
      trigger.setAttribute("aria-expanded", "true");
      row.addClass("co-field-open");
      const render = renderer();
      if (entry.note || entry.detail || entry.lineNotes.size) annotationContent(notes2, entry, render);
      position();
      const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(position) : void 0;
      observer?.observe(panel);
      observer?.observe(list);
      doc.addEventListener("keydown", escape, true);
      doc.addEventListener("pointerdown", outside, true);
      doc.addEventListener("focusin", outside, true);
      release = () => {
        observer?.disconnect();
        doc.removeEventListener("keydown", escape, true);
        doc.removeEventListener("pointerdown", outside, true);
        doc.removeEventListener("focusin", outside, true);
        render.unload();
        notes2.replaceChildren();
        panel.remove();
        trigger.setAttribute("aria-expanded", "false");
        row.classList.remove("co-field-open");
      };
    };
    const leave = () => {
      win.clearTimeout(timer);
      if (release && !panel.contains(doc.activeElement)) timer = win.setTimeout(close, 180);
    };
    row.addEventListener("mouseenter", () => {
      win.clearTimeout(timer);
      if (!panel.isConnected) timer = win.setTimeout(open, 300);
    });
    row.addEventListener("mouseleave", leave);
    panel.onmouseenter = () => win.clearTimeout(timer);
    panel.onmouseleave = leave;
    panel.addEventListener("focusin", () => win.clearTimeout(timer));
    panel.addEventListener("click", (e) => {
      if (e.target.closest("button,a")) close();
    }, true);
    trigger.onclick = (event) => {
      if (panel.isConnected) {
        close();
        return;
      }
      open();
      if (!event.detail) panel.focus({ preventScroll: true });
    };
    row.addEventListener("click", (event) => {
      if (!trigger.contains(event.target)) close();
    }, true);
    notes2.ondblclick = (event) => {
      if (!event.target.closest("a,button,input")) {
        close();
        edit(entry);
      }
    };
    return { head, meta, links, tools };
  };
  return { bind, dispose: () => {
    close();
    list.removeEventListener("scroll", close);
  } };
}

// src/comparison.ts
var import_obsidian40 = require("obsidian");
var import_commands8 = require("@codemirror/commands");
var ComparisonPane = class {
  constructor(app, host, destination, store, actions) {
    this.app = app;
    this.host = host;
    this.store = store;
    this.actions = actions;
    this.live = true;
    this.queued = false;
    this.unloadNotes = () => {
    };
    this.details = false;
    this.view = destination.view;
    this.entry = destination.entry;
    this.file = filePath(this.view);
    this.refresh();
  }
  changed(view) {
    if (!this.live || this.queued || view !== this.view) return;
    this.queued = true;
    queueMicrotask(() => {
      this.queued = false;
      if (this.live) this.refresh();
    });
  }
  refresh() {
    if (!this.live) return;
    const previous = this.position?.() || this.state;
    this.dispose?.();
    this.dispose = void 0;
    this.position = void 0;
    this.nav = void 0;
    this.unloadNotes();
    this.unloadNotes = () => {
    };
    const host = this.host;
    host.replaceChildren();
    const head = host.createDiv({ cls: "co-compare-heading" });
    const title = head.createDiv({ cls: "co-compare-title", text: this.entry.title });
    const controls = head.createDiv({ cls: "co-compare-controls" });
    const button5 = (name2, icon, run) => {
      const b = controls.createEl("button", { type: "button", cls: "co-reader-control", attr: { title: name2, "aria-label": name2 } });
      (0, import_obsidian40.setIcon)(b, icon);
      b.onclick = run;
      return b;
    };
    button5("切换对照节点", "replace", this.actions.choose);
    button5("关闭源码对照", "x", this.actions.close);
    const snapshot = this.view.state.doc.toString();
    const rows = this.view.dom.isConnected && filePath(this.view) === this.file ? rowsFor(parseEntries(snapshot)) : [];
    const at2 = rows.findIndex((row) => row.entry.id === this.entry.id);
    if (at2 < 0) {
      host.createDiv({ cls: "co-preview-message", text: "对照笔记已关闭、移动或节点已删除，请重新选择。" });
      return;
    }
    const entry = rows[at2].entry;
    if (entry.ref.url !== this.entry.ref.url) this.state = previous && contains(entry.ref, this.entry.ref) ? expandedPosition(previous, this.entry.ref, entry.ref) : void 0;
    else this.state = previous;
    this.entry = entry;
    title.textContent = entry.title;
    title.title = this.file + " · " + entry.ref.repo + " · " + entry.ref.path + " " + label(entry.ref);
    button5("编辑对照节点", "pencil", () => this.actions.edit(this.view, entry));
    if (this.actions.status) button5("设置对照节点分析状态", "list-checks", () => this.actions.status?.(this.view, entry));
    button5("撤销对照笔记修改", "undo-2", () => (0, import_commands8.undo)(this.view));
    button5("重做对照笔记修改", "redo-2", () => (0, import_commands8.redo)(this.view));
    const info = host.createDiv({ cls: "co-compare-info" });
    info.createSpan({ text: this.file + " · " + entry.ref.path + " " + label(entry.ref) + " · " + entry.ref.sha.slice(0, 8), attr: { title: entry.ref.repo + " · " + entry.ref.sha } });
    if (entry.status) {
      const badge = info.createSpan();
      styleStatus(badge, entry.status);
      badge.title = statusLabel(entry.status);
    }
    const { markdown, unload } = noteRenderer(this.app, this.view);
    this.unloadNotes = unload;
    if (entry.note || entry.detail) {
      const notes2 = host.createDiv({ cls: "co-compare-notes" });
      if (entry.note) markdown(notes2.createDiv({ cls: "co-reader-note" }), entry.note);
      if (entry.detail) {
        const disclosure = notes2.createEl("details");
        disclosure.open = this.details;
        disclosure.createEl("summary", { text: "详细注释" });
        markdown(disclosure.createDiv({ cls: "co-reader-detail" }), entry.detail);
        disclosure.ontoggle = () => {
          this.details = disclosure.open;
        };
      }
    }
    const body = host.createDiv({ cls: "co-compare-body" });
    const children = descendants(rows, at2, localDefinitions(rows, () => snapshot));
    const fresh = () => {
      if (this.live && this.view.dom.isConnected && filePath(this.view) === this.file && !this.view.state.readOnly && this.view.state.doc.toString() === snapshot) return true;
      new import_obsidian40.Notice("对照笔记已变化，请重新选择后保存。");
      return false;
    };
    this.dispose = renderPreview(body, entry.ref, this.store, void 0, () => this.actions.edit(this.view, entry), {
      editor: this.view,
      notes: entry.lineNotes,
      position: this.state,
      annotationRenderer: () => noteRenderer(this.app, this.view),
      save: (line, text, position, owner) => {
        this.state = position;
        return fresh() && this.actions.annotate(this.view, owner || entry, line, text);
      },
      ranges: {
        externalDefinition: externalDefinitions(this.app, this.file),
        entry,
        children,
        inlineOnly: false,
        reader: true,
        toggleLayout: () => {
        },
        edit: (child) => this.actions.edit(this.view, child),
        status: this.actions.status ? (child) => {
          if (fresh()) this.actions.status?.(this.view, child);
        } : void 0,
        locate: (child) => this.nav?.jump(child.ref.start, child.ref.end, false),
        apply: (draft, more, position) => {
          this.state = position;
          return fresh() && this.actions.apply(this.view, entry, draft, more);
        }
      },
      ready: (nav, _code, position) => {
        this.nav = nav;
        this.position = position;
      }
    });
  }
  close() {
    this.live = false;
    this.dispose?.();
    this.dispose = void 0;
    this.unloadNotes();
    this.host.replaceChildren();
  }
};

// src/reader.ts
var import_obsidian41 = require("obsidian");
var import_commands9 = require("@codemirror/commands");
function control(host, icon, title, run) {
  const b = host.createEl("button", { type: "button", cls: "co-reader-control", attr: { title, "aria-label": title } });
  (0, import_obsidian41.setIcon)(b, icon);
  b.onclick = run;
  return b;
}
var FunctionReader = class extends CodeOutlineModal {
  constructor(app, view, store, root, actions) {
    super(app, "reader");
    this.view = view;
    this.store = store;
    this.root = root;
    this.actions = actions;
    this.live = false;
    this.selecting = false;
    this.checkUpdates = [];
    this.compact = true;
    this.itemById = /* @__PURE__ */ new Map();
    this.trail = [];
    this.ahead = [];
    this.navigationId = 0;
    this.pendingJump = false;
    this.past = [];
    this.future = [];
    this.updateButtons = () => {
    };
    this.returnTop = 0;
    this.returnLeft = 0;
    this.grouped = false;
    this.closedGroups = /* @__PURE__ */ new Set();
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
    this.drawEntryRoute = () => {
      const service = this.actions.entries, box = this.routeBox, toggle2 = this.routeToggle;
      if (!service || !box || !toggle2) return;
      const current = this.currentNode(), mark = service.marks.get(identity2(current));
      this.traceButton.title = "追溯入口" + (mark === void 0 ? "" : " · 手动入口 " + mark);
      this.traceButton.setAttribute("aria-description", this.traceButton.title);
      toggle2.setAttribute("aria-pressed", String(!box.hidden));
      box.empty();
      if (box.hidden) return;
      const route = this.route;
      const name2 = route && service.marks.get(identity2(route.root));
      box.createEl("strong", { text: route ? "入口路径 · 已选路线" + (name2 ? " · " + name2 : "") : "入口路径 · 尚未选择路线" });
      const choose = box.createEl("button", { text: route ? "选择其他路径" : "选择路径", type: "button" });
      choose.onclick = () => service.show(this.routeTarget ?? current, choose);
      if (route) {
        drawRoute(box.createDiv(), route, (n, line) => {
          const token = ++this.navigationId, guard = service.guard();
          void service.visit(n, route, line, () => this.live && this.navigationId === token && guard()).catch((e) => new import_obsidian41.Notice(String(e) + " 请重新选择路径。"));
        }, current);
        if (!box.querySelector("[aria-current]")) box.createSpan({ text: "当前位置 · " + current.entry.title });
      }
    };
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
    this.grouped = !!saved?.grouped;
    this.closedGroups = new Set(saved?.closedGroups);
    this.restoreListTop = saved?.listTop;
    this.resume = saved;
  }
  onOpen() {
    this.live = true;
    this.actions.visited?.(this.view, this.root);
    this.returnTop = this.view.scrollDOM.scrollTop;
    this.returnLeft = this.view.scrollDOM.scrollLeft;
    const host = this.contentEl;
    host.addClass("co-reader", "co-entry");
    const bar = host.createDiv({ cls: "co-reader-bar" });
    this.crumbs = bar.createDiv({ cls: "co-crumbs" });
    const toggle2 = control(bar, "panel-left", "切换大纲", () => {
      const visible = this.list.ownerDocument.defaultView?.getComputedStyle(this.list).display !== "none";
      this.treePreference = !visible;
      this.showTree(this.treePreference);
    });
    bar.prepend(toggle2);
    bar.createSpan({ cls: "co-spacer" });
    const back = control(bar, "arrow-left", "后退", () => this.past.length ? this.travel(this.past, this.future) : this.returnTo(this.trail.length - 1));
    const forward = control(bar, "arrow-right", "前进", () => this.future.length ? this.travel(this.future, this.past) : this.forwardRoot());
    this.updateButtons = () => {
      back.disabled = !this.past.length && !this.trail.length;
      forward.disabled = !this.future.length && !this.ahead.length;
    };
    this.updateButtons();
    const more = bar.createEl("details", { cls: "co-reader-options" });
    more.createEl("summary", { text: "更多", attr: { "aria-label": "更多阅读操作" } });
    const tools = more.createDiv("co-reader-options-list");
    tools.onclick = () => {
      more.open = false;
    };
    more.onkeydown = (event) => {
      if (more.open && event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        more.open = false;
        more.querySelector("summary")?.focus();
      }
    };
    host.addEventListener("pointerdown", (event) => {
      if (!more.contains(event.target)) more.open = false;
    });
    this.compactButton = control(tools, "list-tree", "显示完整大纲", () => {
      this.compact = !this.compact;
      this.renderTree();
      this.itemById.get(this.active)?.scrollIntoView?.({ block: "nearest" });
    });
    this.numbers = control(tools, "list-ordered", "显示编号", () => {
      this.actions.orders.toggleNumbers(this.view);
      this.renderTree();
    });
    const overview = () => this.actions.overview?.(this.currentEntry());
    if (this.actions.overview) control(bar, "network", "分析目录、调用树与调用关系 · Alt+G", overview);
    if (this.actions.chooseComparison) {
      this.compareButton = control(tools, "columns-2", "并排源码对照", () => this.actions.chooseComparison?.());
      this.compareButton.setAttribute("aria-pressed", "false");
    }
    if (this.actions.version) control(tools, "git-compare", "对比源码版本", () => this.actions.version?.(this.byId.get(this.panel?.id || this.active) || this.root));
    control(tools, "undo-2", "撤销笔记修改", () => (0, import_commands9.undo)(this.view));
    control(tools, "redo-2", "重做笔记修改", () => (0, import_commands9.redo)(this.view));
    const service = this.actions.entries;
    if (service) {
      const trace = this.traceButton = control(bar, "route", "追溯入口", () => service.show(this.currentNode(), trace));
      const toggle3 = this.routeToggle = control(bar, "waypoints", "入口路径", () => {
        box.hidden = !box.hidden;
        this.drawEntryRoute();
      });
      const box = this.routeBox = host.createDiv("co-reader-route");
      box.hidden = true;
      service.listeners.add(this.drawEntryRoute);
    }
    const shell = this.shell = host.createDiv({ cls: "co-reader-shell" });
    if (this.actions.excerpts) this.excerptControls(bar, this.actions.excerpts);
    control(bar, "x", "退出阅读", () => this.close());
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
      if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === "g" && this.actions.overview) {
        e.preventDefault();
        e.stopPropagation();
        overview();
        return;
      }
      if (e.altKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        e.preventDefault();
        e.stopPropagation();
        (e.key === "ArrowLeft" ? back : forward).click();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
        e.preventDefault();
        e.stopPropagation();
        const pane = e.target.closest(".co-compare-pane") ? this.compareHost || this.source : this.source;
        const search = pane.querySelector(".co-find");
        if (search?.parentElement?.hidden) pane.querySelector('[title="函数内搜索"]')?.click();
        else search?.focus();
      }
    };
    this.refresh();
  }
  currentNode() {
    return { path: this.file, entry: this.currentEntry() };
  }
  selectRoute(route, target, line, focus) {
    this.route = target ? void 0 : route;
    this.routeTarget = target ?? route?.edges.at(-1)?.to ?? route?.root;
    if (this.routeBox) this.routeBox.hidden = !this.routeTarget;
    if (focus) {
      this.routeSite = line !== void 0 && focus.kind === "call" ? focus.id : void 0;
      this.accessLine = line;
      this.locate(focus, void 0, false);
      if (focus.id !== this.root.id) this.actions.visited?.(this.view, focus);
    }
    this.drawEntryRoute();
  }
  // Without a manual preference, let the responsive layout decide outside selection.
  showTree(visible) {
    this.shell.classList.toggle("co-hide-tree", visible === false);
    this.shell.classList.toggle("co-show-tree", visible === true);
  }
  excerptControls(bar, controls) {
    const toggle2 = bar.createEl("button", { type: "button", cls: "co-excerpt-toggle", text: "选择步骤", attr: { "aria-pressed": "false" } });
    const review = bar.createEl("button", { type: "button", cls: "co-basket", text: "摘录篮" });
    review.onclick = () => controls.open();
    const stopCount = bindBasket(review, controls.basket);
    const stopChecks = controls.basket.subscribe(() => this.checkUpdates.forEach((update) => update()));
    this.unsubscribe = () => {
      stopCount();
      stopChecks();
    };
    toggle2.onclick = () => {
      this.selecting = !this.selecting;
      this.showTree(this.selecting || this.treePreference);
      toggle2.textContent = this.selecting ? "收起选择" : "选择步骤";
      toggle2.setAttribute("aria-pressed", String(this.selecting));
      this.renderTree();
    };
  }
  /** A pinned second pane never navigates or replaces the primary reader. */
  openComparison(destination) {
    if (!this.live || !this.actions.compareEdit || !this.actions.compareAnnotate || !this.actions.compareApply) return;
    const primary = this.code;
    const scroll = primary && { top: primary.scrollTop, left: primary.scrollLeft };
    this.closeComparison();
    this.shell.classList.add("co-compare-active");
    this.compareDivider = this.shell.createDiv({ cls: "co-compare-divider" });
    this.compareHost = this.shell.createDiv({ cls: "co-reader-source co-compare-pane" });
    this.compareButton?.setAttribute("aria-pressed", "true");
    this.comparison = new ComparisonPane(this.hostApp, this.compareHost, destination, this.store, {
      choose: () => this.actions.chooseComparison?.(),
      close: () => this.closeComparison(),
      edit: this.actions.compareEdit,
      status: this.actions.compareStatus,
      annotate: this.actions.compareAnnotate,
      apply: this.actions.compareApply
    });
    if (primary && scroll) {
      primary.scrollTop = scroll.top;
      primary.scrollLeft = scroll.left;
    }
  }
  closeComparison() {
    const primary = this.code;
    const scroll = primary && { top: primary.scrollTop, left: primary.scrollLeft };
    this.comparison?.close();
    this.comparison = void 0;
    this.compareHost?.remove();
    this.compareHost = void 0;
    this.compareDivider?.remove();
    this.compareDivider = void 0;
    this.shell?.classList.remove("co-compare-active");
    this.compareButton?.setAttribute("aria-pressed", "false");
    if (primary && scroll) {
      primary.scrollTop = scroll.top;
      primary.scrollLeft = scroll.left;
    }
  }
  editorChanged(view) {
    if (view === this.view) this.changed();
    this.comparison?.changed(view);
  }
  frame() {
    return {
      view: this.view,
      file: this.file,
      entry: this.root,
      via: this.via,
      routeSite: this.routeSite,
      focusLine: this.nav?.line() ?? this.resumeFocus,
      active: this.active,
      panel: this.panel,
      grouped: this.grouped,
      closedGroups: this.closedGroups,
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
      grouped: this.grouped,
      closedGroups: [...this.closedGroups],
      listTop: this.list.scrollTop,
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
  switchRoot({ view, entry }, prior, via) {
    this.persist();
    this.dispose?.();
    this.dispose = void 0;
    this.position = void 0;
    this.code = void 0;
    this.nav = void 0;
    this.view = view;
    this.file = filePath(view);
    this.root = entry;
    this.via = via;
    this.actions.visited?.(view, entry);
    this.storage = readingState(this.hostApp, view);
    const saved = this.storage.load(entry, () => parseEntries(view.state.doc.toString()));
    if (prior?.entry.ref.url !== entry.ref.url) prior = void 0;
    this.routeSite = prior?.routeSite;
    this.panel = prior ? prior.panel : saved?.panel;
    this.pendingJump = false;
    this.accessLine = void 0;
    this.state = prior ? prior.position : saved?.position;
    this.resume = prior ? prior.mark : saved;
    this.resumeFocus = prior?.focusLine;
    this.grouped = prior?.grouped ?? !!saved?.grouped;
    this.closedGroups = prior?.closedGroups ?? new Set(saved?.closedGroups);
    this.restoreListTop = prior?.listTop ?? saved?.listTop ?? 0;
    this.active = prior?.active || saved?.active || entry.id;
    this.collapsed = prior?.collapsed || new Set(saved?.collapsed);
    this.sourceHidden = prior?.sourceHidden ?? saved?.sourceHidden === true;
    this.details = prior?.details || new Set(saved?.details);
    this.past = prior?.past || [];
    this.future = prior?.future || [];
    this.updateButtons();
    this.refresh();
  }
  checked(frame) {
    const { view, file } = frame;
    if (!view.dom.isConnected || filePath(view) !== file) throw Error("原笔记已关闭或移动，请重新打开。");
    const text = view.state.doc.toString();
    checkBlockId(text, file, frame.entry.id);
    const entry = parseEntries(text).find((n) => n.id === frame.entry.id);
    if (!entry || entry.ref.url !== frame.entry.ref.url) throw Error("阅读节点已移除或源码已变化，请重新打开。");
    return { view, entry };
  }
  returnTo(index, arrival) {
    ++this.navigationId;
    const prior = this.trail[index];
    if (!prior) return;
    let dest;
    try {
      dest = this.checked(prior);
    } catch (e) {
      new import_obsidian41.Notice(String(e));
      return;
    }
    if (arrival) this.ahead = [];
    else {
      this.ahead.push(this.frame());
      for (let i = this.trail.length - 1; i > index; i--) this.ahead.push(this.trail[i]);
    }
    this.trail.length = index;
    this.switchRoot(dest, prior, (arrival ?? prior).via);
    prior.restoreList?.();
  }
  forwardRoot() {
    ++this.navigationId;
    const next = this.ahead.at(-1);
    if (!next) return;
    try {
      const dest = this.checked(next);
      const site = next.via?.call;
      if (site) {
        const call = this.byId.get(site.entry.id);
        checkBlockId(this.view.state.doc.toString(), this.file, site.entry.id);
        if (this.file !== site.path || call?.ref.url !== site.entry.ref.url || call.target !== site.entry.target)
          throw Error("原调用点已变化，请重新进入定义。");
      }
      this.ahead.pop();
      this.trail.push(this.frame());
      this.switchRoot(dest, next, next.via);
    } catch (e) {
      this.ahead = [];
      this.updateButtons();
      new import_obsidian41.Notice(String(e));
    }
  }
  openAccess(dest, focus, line, restoreList) {
    if (!this.live) throw Error("原阅读窗口已关闭。");
    ++this.navigationId;
    this.ahead = [];
    this.trail.push({ ...this.frame(), restoreList });
    this.switchRoot(dest);
    this.accessLine = line;
    this.locate(focus, void 0, false);
    this.actions.visited?.(this.view, focus);
  }
  /** Reverse references enter the selected call site, not the function it calls. */
  openDestination(dest, via, keepHistory = false) {
    if (!this.live) return;
    ++this.navigationId;
    this.ahead = [];
    if (!keepHistory && dest.view === this.view && dest.entry.id === this.root.id) {
      this.via = via;
      this.renderTree();
      this.locate(this.root);
      return;
    }
    const index = this.trail.findIndex((frame) => frame.view === dest.view && frame.entry.id === dest.entry.id);
    if (!keepHistory && index >= 0) {
      this.returnTo(index, { via });
      return;
    }
    this.trail.push(this.frame());
    this.switchRoot(dest, void 0, via);
  }
  async follow(call) {
    if (!this.live || !this.byId.has(call.id)) return;
    if (call.kind === "call" && !call.target) {
      if (this.actions.relations && hasDispatch(call.detail)) this.actions.relations(call);
      else this.actions.link(call);
      return;
    }
    const token = ++this.navigationId;
    const snapshot = this.snapshot;
    try {
      const dest = call.kind === "call" ? await resolveTarget(this.hostApp, this.view, call.target) : { view: this.view, entry: call };
      if (!this.live || token !== this.navigationId || this.view.state.doc.toString() !== snapshot) return;
      this.openDestination(dest, call.kind === "call" ? {
        call: { path: this.file, entry: call },
        definition: { path: filePath(dest.view), entry: dest.entry }
      } : void 0);
    } catch (error) {
      if (this.live && token === this.navigationId) new import_obsidian41.Notice(error instanceof Error ? error.message : "无法进入函数定义，请检查关联。");
    }
  }
  navigationGuard() {
    const id = ++this.navigationId;
    return () => this.live && this.navigationId === id;
  }
  isSelecting() {
    return this.selecting;
  }
  currentEntry() {
    return this.byId.get(this.active) ?? this.root;
  }
  openSection(dest) {
    if (this.view === dest.view && this.includesNode(dest.entry.id)) this.locate(dest.entry);
    else this.openDestination(dest);
  }
  includesNode(id) {
    return this.byId.has(id);
  }
  focusField(entry) {
    this.actions.visited?.(this.view, entry);
    this.locate(entry);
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
    this.ahead = [];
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
    const { start: start2, end: end2 } = entry.ref;
    const accessLine = this.accessLine;
    this.accessLine = void 0;
    if (accessLine !== void 0 && accessLine >= start2 && accessLine <= end2) {
      nav.jump(accessLine, accessLine, false);
      return;
    }
    nav.jump(start2, entry.id === owner.id && (entry.kind === "function" || declaration(entry)?.field === "") ? start2 : end2, false);
  }
  locate(entry, target, record = true) {
    if (!this.byId.has(entry.id)) return;
    ++this.navigationId;
    if (record) this.accessLine = void 0;
    if (!target && record) this.record();
    const owner = this.panelFor(entry);
    const next = owner.id === this.root.id ? void 0 : { id: owner.id, url: owner.ref.url };
    const switchPane = next?.id !== this.panel?.id;
    const returning = target && target.panel?.id === next?.id && target.panel?.url === next?.url ? target : void 0;
    const old = this.active;
    this.active = entry.id;
    this.resumeFocus = void 0;
    this.drawEntryRoute();
    this.sourceHidden = false;
    const wasClosed = this.collapsed.delete(owner.id);
    if (this.grouped) for (let e = entry; e; e = this.byId.get(this.parents.get(e.id) || "")) {
      if (declaration(e)?.field) this.closedGroups.delete(e.fieldGroup || "");
    }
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
    if (wasClosed || this.routeSite === old || this.routeSite === entry.id || !this.itemById.has(entry.id)) this.renderTree();
    else {
      this.itemById.get(old)?.classList.remove("is-active");
      this.itemById.get(entry.id)?.classList.add("is-active");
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
    const at2 = rows.findIndex((r) => r.entry.id === this.root.id);
    if (at2 < 0) {
      new import_obsidian41.Notice("阅读节点已移除，已返回笔记。");
      this.close();
      return;
    }
    const outline = rows[at2].entry;
    const scope = rows.slice(at2, at2 + 1);
    for (let i = at2 + 1; i < rows.length && rows[i].block === rows[at2].block && rows[i].depth > rows[at2].depth; i++) scope.push(rows[i]);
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
      this.ahead = [];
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
    if (this.code) this.restoreListTop = this.list.scrollTop;
    this.dispose?.();
    this.dispose = void 0;
    this.nav = void 0;
    this.position = void 0;
    this.code = void 0;
    const children = descendants(scope, scope.findIndex((r) => r.entry.id === root.id), localDefinitions(rows, () => this.snapshot));
    const childrenById = new Set(children.map((e) => e.id));
    this.drawEntryRoute();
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
    this.title.title = this.file + " · " + this.title.textContent;
    this.crumbs.setAttribute("aria-label", "阅读路径");
    this.crumbs.scrollLeft = this.crumbs.scrollWidth;
    const branches = new Set(scope.filter((r) => r.hasChildren).map((r) => r.entry.id));
    for (const id of this.collapsed) if (!branches.has(id)) this.collapsed.delete(id);
    const ancestry = [];
    for (let id = root.id; id; id = this.parents.get(id)) ancestry.push(id);
    const rootClosed = () => this.sourceHidden || ancestry.some((id) => this.collapsed.has(id));
    const initiallyClosed = rootClosed();
    const layout = declaration(outline)?.field === "" ? fieldLayout(scope) : void 0;
    const compactRows2 = layout ? scope : compactRows(scope, () => blockIdLines(this.snapshot));
    let sourceLines = [];
    let expandAll;
    const changeGroup = (fields, rename = false) => {
      const snapshot = this.snapshot, view = this.view;
      new FieldGroupModal(this.hostApp, layout.fields, fields, rename, (name2) => {
        if (!this.live || this.view !== view || this.root.id !== outline.id || view.state.doc.toString() !== snapshot) {
          new import_obsidian41.Notice("笔记已变化，请重新打开分组。");
          return false;
        }
        if (!this.actions.group?.(fields, name2)) return false;
        this.closedGroups.delete(name2);
        return true;
      }).open();
    };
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
      const hover = layout ? fieldHover(this.contentEl, this.list, () => noteRenderer(this.hostApp, this.file), (entry) => this.actions.edit(entry)) : void 0;
      this.unloadNotes = () => {
        hover?.dispose();
        unload();
      };
      const top = this.restoreListTop ?? this.list.scrollTop;
      this.code?.querySelectorAll(".co-field-hover").forEach((r) => r.classList.remove("co-field-hover"));
      this.checkUpdates = [];
      this.itemById.clear();
      this.list.replaceChildren();
      this.list.classList.toggle("co-structure-list", !!layout);
      this.compactButton.hidden = compactRows2 === scope || this.selecting || numbered;
      this.compactButton.title = this.compact ? "显示完整大纲" : "合并重复节点";
      this.compactButton.setAttribute("aria-label", this.compactButton.title);
      const display = layout ? [...layout.flat] : this.compact && !this.selecting && !numbered ? compactRows2 : scope;
      if (layout) {
        const summary = this.list.createDiv({ cls: "co-struct-summary" });
        summary.createEl("strong", { text: "已记录 " + layout.fields.length + " 个字段" });
        const all = summary.createEl("button", { type: "button", text: "查看全部源码" });
        all.onclick = () => {
          if (this.panel || rootClosed()) {
            this.panel = void 0;
            this.sourceHidden = false;
            this.collapsed.clear();
            this.state = void 0;
            this.position = void 0;
            this.resume = void 0;
            this.pendingJump = true;
            this.active = outline.id;
            this.refresh();
          } else {
            expandAll?.();
            if (this.code) this.code.scrollTop = 0;
          }
        };
        const modes = summary.createDiv({ cls: "co-field-modes" });
        for (const grouped of [false, true]) {
          const mode = modes.createEl("button", { type: "button", text: grouped ? "按分组" : "声明顺序" });
          mode.setAttribute("aria-pressed", String(grouped === this.grouped));
          mode.onclick = () => {
            if (this.grouped === grouped) return;
            this.grouped = grouped;
            this.renderTree();
            this.persist();
          };
        }
        if (this.grouped) {
          display.length = 1;
          if (!this.collapsed.has(outline.id)) {
            for (const [key3, sections2] of layout.groups) {
              const closed = this.closedGroups.has(key3);
              display.push(() => {
                const bar = this.list.createDiv({ cls: "co-group-heading" });
                const b = bar.createEl("button", { type: "button", text: (key3 || "未分组") + " · " + sections2.length });
                b.setAttribute("aria-expanded", String(!closed));
                b.onclick = () => {
                  if (!this.closedGroups.delete(key3)) this.closedGroups.add(key3);
                  this.renderTree();
                  this.persist();
                };
                if (key3 && this.actions.group) control(bar, "pencil", "重命名分组 " + key3, () => changeGroup(sections2.map((s) => s[0].entry), true));
              });
              if (!closed) display.push(...sections2.flat());
            }
            if (layout.other.length) {
              display.push(() => this.list.createDiv({ cls: "co-group-heading", text: "其他节点" }));
              display.push(...layout.other);
            }
          }
        }
      }
      const hiddenRanges = new Set(this.nav?.folds() || this.state?.folded);
      let skip = Infinity;
      for (const row of display) {
        if (typeof row === "function") {
          row();
          continue;
        }
        if (row.depth > skip) continue;
        const { entry, site, snippet: snippet2 } = row;
        const nested = site && row.parent === site.id;
        const branch2 = nested ? site : entry;
        const atSite = row.hasChildren && site?.id === this.active && this.routeSite === this.active;
        const folded = atSite || this.collapsed.has(entry.id) || this.collapsed.has(branch2.id);
        skip = folded ? row.depth : Infinity;
        const line = this.list.createDiv({ cls: "co-reader-item" });
        const { kind, color, icon } = layout ? { kind: entry.kind, ...entry.style } : rowAppearance(row);
        if (kind) line.dataset.kind = kind;
        line.dataset.node = entry.id;
        line.dataset.color = color;
        const level2 = row.depth - rows[at2].depth;
        line.style.setProperty("--level", String(level2));
        if (level2 > 0) line.addClass("co-nested");
        if (site) line.dataset.site = site.id;
        for (const node of [entry, site, snippet2]) {
          if (!node) continue;
          this.itemById.set(node.id, line);
          if (node.id === this.active) line.addClass("is-active");
        }
        orders.bind(this.view, row, line, line, numbered, outline.id, !!layout || !!site || !!snippet2);
        if (this.selecting && this.actions.excerpts) {
          this.checkUpdates.push(basketCheck(line, this.actions.excerpts, { path: this.file, entry }, this.via));
        }
        if (row.hasChildren || folded) {
          const arrow = control(line, folded ? "chevron-right" : "chevron-down", folded ? "展开分支" : "收起分支", () => {
            if (folded) {
              if (atSite) this.routeSite = void 0;
              this.collapsed.delete(branch2.id);
              this.collapsed.delete(entry.id);
            } else this.collapsed.add(branch2.id);
            updateFolds();
          });
          arrow.setAttribute("aria-expanded", String(!folded));
        } else line.createSpan({ cls: "co-reader-dot" });
        const body = line.createDiv({ cls: "co-reader-caption" });
        const decl = declaration(entry);
        const heading3 = layout ? body : body.createDiv({ cls: "co-reader-headline" });
        const name2 = heading3.createEl("button", { type: "button", cls: "co-reader-name" });
        const title = name2.createSpan();
        if (icon !== "none" && (layout || entry.kind !== "block" || icon !== "layers")) {
          const symbol = title.createSpan();
          if (icon === "square-function") symbol.addClass("co-reader-symbol");
          (0, import_obsidian41.setIcon)(symbol, icon);
        }
        const caption = layout && decl?.field || entry.title;
        title.createSpan({ text: caption });
        const precise = layout && decl?.field && entry.ref.url !== outline.ref.url && sourceLines.length && contains(root.ref, entry.ref);
        const description = precise ? fieldDescription(entry, sourceLines) : void 0;
        const summary = entry.note || (entry.title !== caption ? entry.title : entry.fieldType || description?.type);
        const card = decl && hover?.bind(line, name2, entry, caption, summary);
        const headline = card?.head ?? heading3;
        const render = (cls, text, owner = entry) => {
          const brief = cls === "co-reader-note";
          const wrap = brief ? body.createDiv("co-reader-brief") : body;
          if (brief) annotationButton(wrap, this.hostApp, this.file, owner);
          const el = wrap.createDiv({ cls });
          markdown(el, text);
          el.ondblclick = (e) => {
            if (!e.target.closest("a,button,input")) this.actions.edit(owner);
          };
        };
        if (entry.status) {
          const badge = this.actions.status ? headline.createEl("button", { type: "button", attr: { title: "修改分析状态 · " + statusLabel(entry.status) } }) : headline.createSpan();
          styleStatus(badge, entry.status);
          if (!layout) {
            badge.setAttribute("aria-label", badge.title || statusLabel(entry.status));
            badge.empty();
            (0, import_obsidian41.setIcon)(badge, analysisStatuses[entry.status].icon);
          }
          if (this.actions.status) badge.onclick = () => this.actions.status?.(entry);
        }
        if (site?.note) render("co-reader-note", site.note, site);
        if (!card && entry.note) render("co-reader-note", entry.note);
        name2.title = entry.ref.path + " " + label(entry.ref);
        const parent = row.parent && this.byId.get(row.parent);
        const outside = parent && !contains(parent.ref, entry.ref);
        if (layout && !card && outside) {
          name2.createSpan({ cls: "co-reader-outside", text: "↗ " + label(entry.ref), attr: { title: name2.title } });
        }
        if (!layout && decl?.field) renderFieldType(headline, entry, this.actions.typeJump, void 0, this.actions.relations);
        if (card && decl?.field) {
          line.addClass("co-field-row");
          if (description?.raw && (entry.fieldType || description.type)) card.meta.createEl("code", { text: description.raw });
          renderFieldType(card.meta, entry, this.actions.typeJump, description, this.actions.relations);
          if (description) {
            const preview = (on2) => {
              for (let n = entry.ref.start; n <= entry.ref.end; n++)
                this.code?.querySelector('.co-preview-row[data-line="' + n + '"]')?.classList.toggle("co-field-hover", on2);
            };
            line.onmouseenter = () => preview(true);
            line.onmouseleave = () => preview(false);
            name2.onfocus = () => preview(true);
            name2.onblur = () => preview(false);
          }
          if (this.actions.group) {
            const b = card.links.createEl("button", { type: "button", cls: "co-group-assign", text: entry.fieldGroup || "＋ 分组" });
            b.title = "设置分组 " + decl.qualified;
            b.onclick = () => changeGroup([entry]);
          }
        }
        if (card) name2.removeAttribute("title");
        else if (decl) name2.title = "struct " + decl.qualified + " · " + name2.title;
        else if (kind) name2.title = kinds[kind].label + " · " + name2.title;
        if (site) name2.title += "\n调用点 · " + site.ref.path + " " + label(site.ref);
        name2.onclick = () => {
          if (entry.kind === "call" && (layout || entry.target)) void this.follow(entry);
          else show(entry);
        };
        const call = site ?? (entry.kind === "call" ? entry : void 0);
        const tail = layout ? line : line.createDiv("co-reader-tail");
        if (!layout && (outside || kind === "function" || kind === "call")) {
          tail.createSpan({ cls: "co-reader-range", text: label(entry.ref), attr: { title: name2.title } });
        }
        const buttons = card?.tools ?? (layout ? line : tail.createDiv("co-reader-buttons"));
        if (call) {
          const action = call.target ? "进入定义" : hasDispatch(call.detail) ? "源码关系" : "关联定义";
          const go = (layout ? headline : buttons).createEl("button", { type: "button", cls: "co-call-target", attr: { title: action, "aria-label": action } });
          if (layout) go.textContent = action;
          else (0, import_obsidian41.setIcon)(go, call.target ? "arrow-up-right" : hasDispatch(call.detail) ? "network" : "link");
          go.onclick = () => void this.follow(call);
        }
        const isRoot = entry.id === root.id;
        if (isRoot || childrenById.has(entry.id) && !rootClosed()) {
          const hidden = isRoot ? rootClosed() : folded || hiddenRanges.has(entry.id);
          const source = control(buttons, "code-xml", hidden ? "展开本节点源码" : "收起本节点源码", () => {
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
        const actions = card?.tools ?? line.createDiv({ cls: "co-reader-item-tools" });
        if (!layout) {
          const more = control(buttons, "ellipsis", "更多操作 " + entry.title, () => {
            const open = !!actions.hidden;
            for (const other of this.list.querySelectorAll(".co-reader-item-tools:not([hidden])")) {
              other.hidden = true;
              other.parentElement?.classList.remove("co-tools-open");
              other.parentElement?.querySelector(".co-reader-more")?.setAttribute("aria-expanded", "false");
            }
            actions.hidden = !open;
            line.classList.toggle("co-tools-open", open);
            more.setAttribute("aria-expanded", String(open));
          });
          more.addClass("co-reader-more");
          more.setAttribute("aria-expanded", "false");
          actions.hidden = true;
          line.appendChild(actions);
          actions.onkeydown = (event) => {
            if (event.key === "Escape") {
              event.stopPropagation();
              actions.hidden = true;
              line.classList.remove("co-tools-open");
              more.setAttribute("aria-expanded", "false");
              more.focus();
            }
          };
        }
        if (this.actions.favorite) control(actions, "bookmark", "收藏或取消收藏 " + entry.title, () => this.actions.favorite(entry));
        if (this.actions.relations) control(actions, "network", "源码关系 " + entry.title, () => this.actions.relations(entry));
        if (this.store.openEditor) control(actions, "terminal", "在编辑器中打开 " + entry.title, () => this.store.openEditor(editorRange(entry)));
        if (this.actions.access && (!decl || decl.field)) {
          const records = accesses(entry.detail);
          if (decl || records.length) {
            const names = [...new Set(records.map((a3) => a3.qualified))];
            const short = names[0]?.split(".").at(-1) || "字段";
            const link = (card?.links ?? headline).createEl("button", {
              type: "button",
              cls: "co-call-target co-access-open",
              text: decl ? "已记录访问" : short + (names.length > 1 ? " +" + (names.length - 1) : "")
            });
            link.setAttribute("aria-description", records.map((a3) => "L" + a3.line + " " + a3.operation + " " + a3.qualified).join("\n"));
            link.title = (decl ? "已记录访问 " : "关联字段 ") + entry.title;
            link.onclick = () => this.actions.access?.(entry);
          } else control(actions, "list-plus", "关联字段 " + entry.title, () => this.actions.access?.(entry));
        }
        if (this.actions.status && !entry.status) control(actions, "list-checks", "设置分析状态 " + entry.title, () => this.actions.status?.(entry));
        if (call) {
          control(actions, "crosshair", "定位调用点 " + call.title, () => show(call));
          if (call.target || hasDispatch(call.detail)) control(actions, "link", "更改定义关联 " + call.title, () => this.actions.link(call));
        }
        if (site) control(actions, "pencil-line", "编辑调用点 " + site.title, () => this.actions.edit(site));
        if (snippet2) control(actions, "locate", "定位逻辑块 " + label(snippet2.ref), () => show(snippet2));
        if (this.actions.references && (!entry.kind || entry.kind === "function")) control(actions, "git-merge", "查看反向引用 " + entry.title, () => this.actions.references?.(entry));
        const detail = layout ? accessDetail(entry.detail) : proseEditor(entry.detail).prose;
        if (card && (entry.note || detail.trim() || entry.lineNotes.size)) {
          annotationButton(actions, this.hostApp, this.file, entry);
        } else if (!entry.note && (detail.trim() || entry.lineNotes.size)) {
          const open = annotationButton(headline, this.hostApp, this.file, entry);
          if (layout) line.insertBefore(open, actions);
        }
        if (!card && detail.trim()) {
          const expanded2 = this.details.has(entry.id);
          const toggle2 = control(line, "message-square-text", (expanded2 ? "隐藏详情 " : "显示详情 ") + entry.title, () => {
            if (!this.details.delete(entry.id)) this.details.add(entry.id);
            this.renderTree();
            this.persist();
          });
          toggle2.addClass("co-detail-toggle");
          if (layout) line.insertBefore(toggle2, actions);
          else headline.appendChild(toggle2);
          toggle2.setAttribute("aria-expanded", String(expanded2));
          if (expanded2) render("co-reader-detail", detail);
        }
        control(actions, "pencil", "编辑 " + entry.title, () => this.actions.edit(entry));
        control(actions, "trash-2", "删除 " + entry.title, () => this.actions.remove(entry));
      }
      this.list.scrollTop = top;
      if (this.code || rootClosed()) this.restoreListTop = void 0;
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
      new import_obsidian41.Notice("笔记已变化，请重新确认后保存。");
      return false;
    };
    this.dispose = renderPreview(this.source, root.ref, this.store, void 0, () => this.actions.edit(root), {
      editor: this.view,
      position: this.state,
      notes: root.lineNotes,
      annotationRenderer: () => noteRenderer(this.hostApp, this.view),
      save: (line, text, position, owner) => {
        this.state = position;
        return fresh() && this.actions.annotate(owner || root, line, text);
      },
      ranges: {
        externalDefinition: externalDefinitions(this.hostApp, this.file),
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
        controls: (refresh, toggle2, expand) => {
          refreshRanges = refresh;
          toggleRange = toggle2;
          expandAll = expand;
        },
        onFold: () => {
          this.renderTree();
          this.persist();
        },
        addField: (line) => {
          if (fresh()) this.actions.orders.addField(this.view, root, line);
        },
        symbol: this.actions.relations ? (e, s) => this.actions.relations(e, void 0, s) : void 0,
        access: this.actions.access,
        locate: show,
        edit: this.actions.edit,
        status: this.actions.status,
        follow: (e) => void this.follow(e),
        apply: (draft, more, position) => {
          this.state = position;
          return fresh() && this.actions.apply(root, draft, more);
        }
      },
      onJump: () => this.record(),
      ready: (nav, code, position, lines) => {
        sourceLines = lines;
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
          const jumping = this.pendingJump;
          this.pendingJump = false;
          if (this.resume && !jumping && this.resumeFocus !== void 0) nav.restoreFocus(this.resumeFocus);
          if (this.resume) restorePosition(code, this.resume);
          this.resumeFocus = void 0;
          if (jumping) this.list.querySelector(".is-active")?.scrollIntoView?.({ block: "nearest" });
          this.resume = void 0;
        }
      }
    });
  }
  shutdown() {
    if (this.live) super.close();
  }
  onClose() {
    this.live = false;
    this.actions.entries?.listeners.delete(this.drawEntryRoute);
    this.unsubscribe?.();
    this.checkUpdates = [];
    this.closeComparison();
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
var import_obsidian44 = require("obsidian");
var import_view3 = require("@codemirror/view");
var import_state5 = require("@codemirror/state");
var import_commands10 = require("@codemirror/commands");

// src/detail-editor.ts
function detailEditor(parent, app, initial, path) {
  const section = parent.createDiv("co-detail-editor");
  const bar = section.createDiv("co-detail-bar");
  bar.createSpan({ text: "详细注释 · Markdown" });
  const modes = bar.createDiv({ cls: "co-detail-modes", attr: { role: "group", "aria-label": "详细注释视图" } });
  const body = section.createDiv("co-detail-body");
  const input = body.createEl("textarea", { attr: { "aria-label": "详细注释 · Markdown" } });
  input.value = initial;
  input.placeholder = "可使用列表、引用、代码块和 Obsidian 标注";
  const preview = body.createDiv({ cls: "co-detail-preview", attr: { role: "region", "aria-label": "详细注释预览", tabindex: "0" } });
  let renderer;
  let timer;
  const clear = () => {
    window.clearTimeout(timer);
    renderer?.unload();
    renderer = void 0;
    preview.empty();
  };
  const refresh = () => {
    const top = preview.scrollTop;
    const atEnd = top > 0 && top + preview.clientHeight >= preview.scrollHeight - 2;
    clear();
    if (preview.hidden) return;
    if (!input.value.trim()) {
      preview.createDiv({ cls: "co-parent-help", text: "写下详细注释后，可在这里预览。" });
      return;
    }
    renderer = noteRenderer(app, path(), true);
    const target = preview.createDiv();
    void renderer.markdown(target, input.value)?.then(() => {
      if (target.parentElement === preview) preview.scrollTop = atEnd ? preview.scrollHeight : top;
    });
  };
  const select = (mode) => {
    for (const button5 of modes.querySelectorAll("button"))
      button5.setAttribute("aria-pressed", String(button5.dataset.mode === mode));
    input.hidden = mode === "preview";
    preview.hidden = mode === "edit";
    refresh();
  };
  for (const [mode, text] of [["edit", "编辑"], ["preview", "预览"], ["split", "对照"]]) {
    const button5 = modes.createEl("button", { type: "button", text });
    button5.dataset.mode = mode;
    if (mode === "split") button5.title = "边写边预览";
    button5.onclick = () => {
      select(mode);
      (input.hidden ? preview : input).focus({ preventScroll: true });
    };
  }
  input.oninput = () => {
    if (preview.hidden) return;
    window.clearTimeout(timer);
    timer = window.setTimeout(refresh, 200);
  };
  select("edit");
  return { input, refresh, dispose: clear, focus: () => (input.hidden ? preview : input).focus() };
}

// src/structure-editor.ts
function structureEditor(form, initial) {
  const panel = form.createDiv("co-structure-editor");
  const existing = initial.declaration;
  const input = (parent, cls, label2, placeholder) => {
    const el = parent.createEl("input", { type: "text", cls, attr: { "aria-label": label2 } });
    el.placeholder = placeholder;
    return el;
  };
  if (existing?.field) {
    const type = input(panel.createEl("label", { text: "字段类型" }), "co-field-type", "字段类型", "留空时从源码推断");
    type.value = initial.fieldType || "";
    return { panel, update: () => {
    }, read: () => ({ fieldType: type.value.trim() }) };
  }
  const name2 = input(panel.createEl("label", { text: "结构名" }), "co-struct-name", "结构名", "留空使用标题中的标识符，如 dentry");
  const prior = initial.existingFields || [];
  if (prior.length) panel.createDiv({ cls: "co-parent-help", text: "已定义 " + prior.join("、") + "。编辑或删除请打开对应字段节点。" });
  const rows = panel.createDiv("co-field-drafts");
  const add2 = panel.createEl("button", { type: "button", cls: "co-add-field", text: "＋ 添加字段" });
  panel.createDiv({ cls: "co-parent-help", text: "字段名支持点分路径，如 d_u.d_alias。行号留空时沿用整个结构的范围。" });
  const drafts2 = /* @__PURE__ */ new Map();
  add2.onclick = () => {
    const row = rows.createDiv("co-field-draft");
    const field = input(row, "co-field-name", "字段名", "字段名");
    const type = input(row, "co-field-type", "字段类型", "类型（选填）");
    const range = input(row, "co-field-range", "字段行号", "行号或范围");
    const note2 = input(row, "co-field-note", "字段说明", "说明（选填）");
    const remove = row.createEl("button", { type: "button", text: "移除", attr: { "aria-label": "移除字段" } });
    drafts2.set(row, { field, type, range, note: note2 });
    remove.onclick = () => {
      drafts2.delete(row);
      row.remove();
      add2.focus();
    };
    field.focus();
  };
  let owner = existing;
  let manualName = "";
  const update = (enabled, selected) => {
    owner = existing || selected;
    panel.hidden = !enabled || !!owner?.field;
    if (!name2.readOnly) manualName = name2.value;
    name2.value = owner?.name ?? manualName;
    name2.readOnly = !!owner;
  };
  const read2 = (ref, title) => {
    if (panel.hidden) return {};
    const identifier = name2.value.trim() || /^(?:(?:struct|class|enum|union|interface)\s+)?([A-Za-z_]\w*)$/.exec(title)?.[1];
    if (!identifier) {
      name2.focus();
      throw Error("请填写结构名，例如 dentry。标题可以使用中文。");
    }
    const declaration2 = owner || { name: identifier, root: ref, ref };
    validateDeclaration(declaration2, ref);
    const fields = [], used = new Set(prior), ids2 = /* @__PURE__ */ new Set();
    for (const row of drafts2.values()) {
      const field = row.field.value.trim();
      if (!field || used.has(field)) {
        row.field.focus();
        throw Error(field ? "字段名重复：" + field : "请填写字段名或移除空行。");
      }
      const range = row.range.value.trim();
      const target = range ? parseRange2(declaration2.root, range) : declaration2.root;
      validateDeclaration({ ...declaration2, field, ref: target }, target);
      const id = allocateId(ids2);
      ids2.add(id);
      used.add(field);
      fields.push({ id, field, fieldType: row.type.value.trim(), note: row.note.value.trim(), ref: target });
    }
    return { declaration: declaration2, fields };
  };
  return { panel, update, read: read2 };
}

// src/archive-panel.ts
var import_obsidian42 = require("obsidian");
function archivePanel(form, ctx, ref, local, canLink, close, suggest) {
  const { service, source } = ctx;
  const panel = form.createDiv({ cls: "co-archive" });
  const mode = panel.createEl("select", { cls: "co-archive-mode", attr: { "aria-label": "保存位置" } });
  if (!ctx.only) mode.createEl("option", { text: "插入当前位置" }).value = "local";
  if (canLink) mode.createEl("option", { text: "按源码归档，插入引用" }).value = "link";
  mode.createEl("option", { text: "仅归档" }).value = "archive";
  const last = service.pref("mode");
  if (last && Array.from(mode.options).some((o) => o.value === last)) mode.value = last;
  const body = panel.createDiv({ cls: "co-archive-body" });
  const info = body.createDiv({ cls: "co-archive-info" });
  const options = body.createDiv({ cls: "co-archive-options" });
  const more = body.createEl("details");
  more.createEl("summary", { text: "归档目录与版本别名" });
  const folder = more.createEl("label", { text: "仓库目录" }).createEl("input", { cls: "co-archive-folder", type: "text" });
  const alias = more.createEl("label", { text: "新章节版本别名" }).createEl("input", { cls: "co-archive-alias", type: "text" });
  const refresh = body.createEl("button", { cls: "co-archive-refresh", type: "button", text: "刷新预览" });
  form.querySelector(".co-style-controls").before(panel);
  const urlRow = form.querySelector(".co-form-field");
  urlRow.after(mode);
  let token = 0, plan, busy = false, previous = "", selected = "", previewError = "";
  const original = local.map((e) => e.hidden);
  const active = () => mode.value !== "local";
  let pick;
  const typeRow = form.querySelector(".co-type-row");
  const select = (cls, text) => {
    const field = options.createEl("label", { text });
    return field.createEl("select", { cls: "co-archive-" + cls });
  };
  const option2 = (el, text, id) => el.createEl("option", { text }).value = id;
  const update = async () => {
    const id = ++token, r = ref();
    plan = void 0;
    previewError = "";
    options.empty();
    pick = void 0;
    typeRow.hidden = false;
    suggest();
    panel.hidden = !active();
    local.forEach((e, i) => e.hidden = active() || original[i]);
    if (!active()) return;
    info.textContent = r ? "正在定位源码和已有笔记…" : "粘贴固定链接后预览归档位置";
    if (!r) return;
    if (previous !== r.repo + "#" + r.path) {
      if (!previous.startsWith(r.repo + "#")) folder.value = "";
      selected = "";
      alias.value = "";
      previous = r.repo + "#" + r.path;
    }
    folder.placeholder = service.folder(r);
    alias.placeholder = r.sha.slice(0, 8);
    try {
      const p = await service.prepare(r, source, folder.value.trim(), selected);
      if (token !== id || ref()?.url !== r.url) return;
      const { parents, fn: fn2, exact, ambiguous, groups, group, structure } = p.analysis;
      info.textContent = (p.exists ? "归档到 " : "新建 ") + p.path + "\n" + (fn2 ? fn2.title + " " + label(fn2.ref) : structure ? "struct " + structure.name : parents.at(-1)?.title || "原选区") + "  ·  " + r.sha.slice(0, 8) + "  ›  " + label(r) + (p.offline ? "  ·  无源码缓存，可刷新重试或保存原选区" : "");
      if (p.other.length) {
        const external = select("other", p.other.some((n) => n.shared) ? "该区间已有共享分析" : "其他笔记有相同区间");
        option2(external, "继续归档，不改动其他笔记", "");
        p.other.forEach((n, i) => option2(external, (n.shared ? "引用共享分析 " + label(n.entry.ref) + " · " : "仅复用 ") + n.path + " · " + n.entry.title, String(i)));
      }
      if (p.paths.length > 1 && !folder.value) {
        const dest = select("path", "目标笔记");
        if (p.ambiguous) option2(dest, "请选择已有笔记", "");
        for (const path of p.paths) option2(dest, path, path);
        dest.value = p.ambiguous ? "" : p.path;
        dest.onchange = () => {
          selected = dest.value;
          void update();
        };
      }
      let duplicateRow;
      if (exact.length) {
        const duplicate = select("duplicate", "已有记录 · 新注释将追加到详情");
        duplicateRow = duplicate.parentElement;
        if (exact.length > 1) option2(duplicate, "请选择记录", "");
        for (const e of exact) option2(duplicate, e.title + " · " + (e.note || e.id), e.id);
        option2(duplicate, "另存为独立节点", "new");
      }
      if (!fn2 && !parents.length && /\.(c|h)$/i.test(r.path) && (!p.offline || p.analysis.stored.length)) {
        pick = declarationPicker(options, p.analysis, (name2, selected2) => {
          typeRow.hidden = !!name2;
          if (duplicateRow) duplicateRow.hidden = !!name2;
          suggest(name2, selected2);
        });
      }
      if (parents.length) {
        const parent = select("parent", "归属节点");
        if (ambiguous) option2(parent, "请选择父节点", "");
        for (const e of parents) option2(parent, e.title + " · " + label(e.ref), e.id);
      } else if (groups.length && fn2) {
        const target = select("group", "跨版本函数组");
        option2(target, "独立函数组", "");
        for (const e of groups) option2(target, e.title + " · " + e.ref.sha.slice(0, 8), groupId(e));
        target.value = group || "";
      }
      plan = p;
    } catch (e) {
      if (token !== id || ref()?.url !== r.url) return;
      previewError = e instanceof Error ? e.message : String(e);
      info.textContent = previewError;
    }
  };
  mode.onchange = () => {
    if (!ctx.only) service.pref("mode", mode.value);
    void update();
  };
  folder.oninput = () => {
    selected = "";
    void update();
  };
  refresh.onclick = () => void update();
  if (!ref()) void update();
  const choice2 = (key3) => options.querySelector(".co-archive-" + key3)?.value;
  return { active, update, destination: () => plan?.path, dispose: () => {
    token++;
  }, save: async (value, again) => {
    if (busy) return;
    if (!plan || plan.analysis.ref.url !== value.ref.url) {
      new import_obsidian42.Notice(previewError || "请等待归档预览完成。");
      return;
    }
    if (plan.ambiguous) {
      new import_obsidian42.Notice("请选择目标笔记。");
      return;
    }
    busy = true;
    const link = mode.value === "link";
    form.inert = true;
    try {
      const other = choice2("other");
      if (other && (value.note || value.detail || value.lineNotes.size || value.fields?.length))
        throw Error("仅复用不会写入新注释或字段。请改选继续归档，或清空注释和字段再复用。");
      const node = other ? await service.reuse(plan.other[Number(other)]) : await service.save(
        plan,
        value,
        { parent: choice2("parent"), duplicate: choice2("duplicate"), group: choice2("group"), alias: alias.value, ...pick?.().choice }
      );
      const reopen = !link && !again && !!declaration(node.entry) && plan.analysis.tree.byId.has(node.entry.id);
      close();
      ctx.done(node, link, again, reopen);
    } catch (e) {
      new import_obsidian42.Notice(String(e));
    } finally {
      busy = false;
      form.inert = false;
    }
  } };
}

// src/modal.ts
var import_obsidian43 = require("obsidian");
var OutlineModal = class extends CodeOutlineModal {
  constructor(app, store, initial, editing, parents, saveValue, remove, newBlock = false, descendants2 = [], defining = false, findDuplicates, archive, split) {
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
    this.findDuplicates = findDuplicates;
    this.archive = archive;
    this.split = split;
    this.alive = false;
    this.manualTitle = false;
    this.previewUrl = "";
    this.path = "";
  }
  openFor(view) {
    this.origin = view;
    this.path = view ? filePath(view) : "";
    this.open();
  }
  sameNote() {
    if (!this.origin || filePath(this.origin) === this.path) return true;
    new import_obsidian43.Notice("原笔记已切换，请回到原笔记后再保存。");
    return false;
  }
  finish() {
    if (this.detached) this.detached.detach();
    else this.close();
  }
  onOpen() {
    this.alive = true;
    this.modalEl.addClass("co-dialog-editor");
    const root = this.contentEl.createDiv("co-modal co-node-editor");
    const header = root.createDiv("co-editor-header");
    const caption = this.archive?.only ? "按源码归档" : this.defining ? "新建并关联函数定义" : this.editing ? "编辑源码注释" : this.newBlock ? "新建源码大纲" : "添加源码";
    header.createEl("h2", { text: caption });
    const popout = header.createEl("button", { type: "button", cls: "co-editor-popout", attr: { title: "在独立窗口继续编辑，返回原页查看代码" } });
    (0, import_obsidian43.setIcon)(popout, "external-link");
    popout.createSpan({ text: "独立窗口" });
    const focus = header.createEl("button", { type: "button", cls: "co-editor-focus", text: "专注写作", attr: { "aria-pressed": "false" } });
    const form = root.createEl("form", { cls: "co-node-form" });
    const body = form.createDiv("co-editor-body");
    const source = body.createDiv("co-editor-source");
    const fields = body.createDiv("co-editor-fields");
    const field = (label2, host = fields) => {
      const row = host.createDiv({ cls: "co-form-field" });
      return row.createEl("label", { text: label2 });
    };
    const url = field("源码永久链接 · 从一行开始", source).createEl("input", { type: "text" });
    url.placeholder = "https://github.com/…/blob/提交 SHA/文件#L1666";
    url.value = this.initial.ref?.url || "";
    const preview = source.createDiv({ cls: "co-form-preview" });
    const title = field(this.newBlock ? "节点标题" : "标题").createEl("input", { type: "text" });
    title.value = this.initial.title || "";
    this.manualTitle = !!title.value;
    title.placeholder = "根据源码自动建议";
    const note2 = field("简注").createEl("input", { type: "text" });
    note2.value = this.initial.note || "";
    note2.placeholder = "支持 **重点**、行内代码和 [[双向链接]]";
    const details = this.details = detailEditor(fields, this.app, this.initial.detail || "", () => this.routing?.destination() || this.path);
    const detail = details.input;
    const writing = (active) => {
      root.classList.toggle("co-writing", active);
      focus.textContent = active ? "返回表单" : "专注写作";
      focus.setAttribute("aria-pressed", String(active));
      if (active) details.focus();
    };
    focus.onclick = () => writing(!root.classList.contains("co-writing"));
    popout.onclick = async () => {
      if (popout.disabled || form.inert) return;
      popout.disabled = true;
      const code = preview.querySelector(".co-preview-code");
      const top = code?.scrollTop, left = code?.scrollLeft;
      const leaf = await openEditorWindow(this.app, root, title.value || caption, () => this.dispose());
      if (!leaf) {
        popout.disabled = false;
        return;
      }
      this.detached = leaf;
      popout.remove();
      this.close();
      details.refresh();
      if (code) {
        code.scrollTop = top || 0;
        code.scrollLeft = left || 0;
      }
      if (url.value || root.classList.contains("co-writing")) details.focus();
      else url.focus();
    };
    const outlineTitle = this.newBlock ? field("大纲标题").createEl("input", { type: "text", cls: "co-outline-input" }) : void 0;
    if (outlineTitle) outlineTitle.placeholder = "留空使用首个节点的标题";
    let kind = this.initial.kind;
    const style = { ...this.initial.style || kindStyle(kind) };
    const typeRow = fields.createDiv({ cls: "co-type-row" });
    typeRow.createSpan({ text: "节点类型" });
    const type = kindSelector(typeRow, kind, "co-type");
    type.disabled = this.defining || !!this.initial.declaration;
    if (this.editing && this.initial.declaration) {
      url.readOnly = true;
      const d = this.initial.declaration;
      typeRow.textContent = (d.field ? "字段 · " + d.name + "." + d.field : "数据结构 · " + d.name) + " · 声明范围固定";
    }
    const structure = structureEditor(fields, this.initial);
    let archiveDeclaration;
    const updateStructure = () => structure.update(archiveDeclaration ? !archiveDeclaration.field : kind === "struct" || !!this.initial.declaration, archiveDeclaration);
    const linked = typeRow.createSpan({ cls: "co-link-status" });
    const duplicates = this.findDuplicates && !this.editing ? fields.createDiv({ cls: "co-parent-help co-duplicate-hint" }) : void 0;
    let duplicateToken = 0;
    const checkDuplicates = () => {
      if (!duplicates || !this.findDuplicates) return;
      const token = ++duplicateToken, ref = parseRef(url.value.trim());
      duplicates.textContent = "";
      duplicates.hidden = true;
      if (kind !== "function" || !ref) return;
      void this.findDuplicates(ref).then((items) => {
        if (!this.alive || token !== duplicateToken || kind !== "function" || ref.url !== parseRef(url.value.trim())?.url) return;
        if (!items.length) return;
        duplicates.hidden = false;
        duplicates.textContent = `已有 ${items.length} 份相同源码区间的分析：${items.slice(0, 3).map((n) => n.path + " · " + n.title).join("、")}。可通过全库源码节点搜索复用；也可继续创建独立分析。`;
      }, () => {
      });
    };
    const updateKind = (next) => {
      const old = kindStyle(kind), fresh = kindStyle(next);
      if (style.color === old.color) style.color = fresh.color;
      if (style.icon === old.icon) style.icon = fresh.icon;
      kind = next;
      type.value = kind || "";
      updateStructure();
      for (const button5 of controls.querySelectorAll("button[data-choice]"))
        button5.setAttribute("aria-pressed", String(button5.dataset.choice === style[button5.dataset.group]));
      linked.textContent = this.initial.target ? kind === "call" ? "已关联 " + this.initial.target : "保存后将解除关联，定义节点保留" : kind === "call" ? "保存调用点后可关联定义" : "";
      checkDuplicates();
    };
    type.onchange = () => {
      updateKind(type.value || void 0);
      refreshTitle();
    };
    const controls = fields.createDiv({ cls: "co-style-controls" });
    for (const kind2 of ["color", "icon"]) {
      const group = controls.createDiv({ cls: "co-choice" });
      group.createSpan({ text: kind2 === "color" ? "颜色" : "图标" });
      for (const [key3, label2] of Object.entries(kind2 === "color" ? colors : icons)) {
        const option2 = group.createEl("button", { type: "button", attr: { title: label2, "aria-label": label2 } });
        option2.dataset.choice = key3;
        option2.dataset.group = kind2;
        option2.setAttribute("aria-pressed", String(style[kind2] === key3));
        if (kind2 === "color") option2.createSpan({ cls: "co-swatch" }).dataset.color = key3;
        else (0, import_obsidian43.setIcon)(option2, key3 === "none" ? "minus" : key3);
        option2.onclick = () => {
          Object.assign(style, { [kind2]: key3 });
          group.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b === option2)));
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
    const path = fields.createDiv({ cls: "co-parent-path" });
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
        const option2 = parentSelect.createEl("option", { text: indent + parent.title + " · " + range });
        option2.value = parent.id;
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
    fields.append(typeRow, structure.panel, controls);
    const analysis = field("分析状态").createEl("select", { cls: "co-status-select" });
    fillStatusSelect(analysis, this.initial.status);
    if (this.editing) fields.createDiv({ cls: "co-parent-help", text: "更改父节点时，当前节点及其子树会一起移动。" });
    const feedback = fields.createDiv({ cls: "co-parent-help" });
    const diff = fields.createDiv({ cls: "co-parent-help" });
    const confirmRange = fields.createEl("label", { cls: "co-range-confirm" });
    const confirmBox = confirmRange.createEl("input", { type: "checkbox" });
    confirmRange.createSpan({ text: "确认调整范围。下列子节点将保留原链接和层级。" });
    const affected = fields.createDiv({ cls: "co-parent-help" });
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
    const notes2 = new Map(this.initial.lineNotes);
    let noteSource = this.initial.ref?.url || "";
    const compatible = (ref) => [...notes2.keys()].every((line) => canAttach(ref, line, noteSource));
    let declarationTitle, sourceTitle = "", selectedLines = [];
    const refreshTitle = () => {
      if (this.manualTitle) return;
      const name2 = kind && definitionName(kind, selectedLines);
      title.value = declarationTitle || name2 || sourceTitle;
    };
    if (this.archive) {
      const local = [...form.querySelectorAll(".co-parent-path,.co-duplicate-hint")];
      for (const input of [outlineTitle, search, parentSelect, ...form.querySelectorAll(".co-insert-at,.co-insert-ref")]) {
        const row = input?.closest(".co-form-field");
        if (row) local.push(row);
      }
      this.routing = archivePanel(form, this.archive, () => parseRef(url.value.trim()), local, !!this.archive.source, () => this.finish(), (name2, selected) => {
        archiveDeclaration = selected;
        updateStructure();
        declarationTitle = name2;
        refreshTitle();
      });
    }
    const updatePreview = () => {
      if (!this.alive) return;
      const ref = parseRef(url.value.trim());
      checkDuplicates();
      review(ref);
      if ((ref?.url || "") === this.previewUrl) return;
      sourceTitle = "";
      selectedLines = [];
      void this.routing?.update();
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
      this.disposePreview = renderPreview(preview, ref, this.store, (suggestion, selected) => {
        if (this.alive && this.previewUrl === current && parseRef(url.value.trim())?.url === current && !this.manualTitle) {
          sourceTitle = suggestion;
          selectedLines = selected;
          refreshTitle();
        }
      }, void 0, {
        notes: notes2,
        selectRange: (next, whole) => {
          if (this.editing && this.initial.declaration) {
            new import_obsidian43.Notice("声明范围固定，可添加普通子节点记录局部源码。");
            return false;
          }
          if (parseRef(url.value.trim())?.url !== current) return false;
          if (!compatible(next)) {
            new import_obsidian43.Notice("选区将排除行批注 " + [...notes2.keys()].filter((n) => !canAttach(next, n, noteSource)).map((n) => "L" + n).join("、") + "，未更改范围。");
            return false;
          }
          if (whole && !kind) updateKind("function");
          review(next);
          current = this.previewUrl = url.value = next.url;
          void this.routing?.update();
          checkDuplicates();
          return true;
        },
        save: (line, text) => {
          if (parseRef(url.value.trim())?.url !== current) return false;
          if (text) {
            try {
              encodeAnnotation(parseRef(current), line, text);
            } catch (e) {
              new import_obsidian43.Notice(String(e));
              return false;
            }
            noteSource = current;
            notes2.set(line, text);
          } else notes2.delete(line);
          feedback.textContent = "批注已暂存。点击下方“保存”后写入笔记。";
          return true;
        }
      });
    };
    url.addEventListener("input", () => {
      if (!this.manualTitle) title.value = "";
      if (this.timer) window.clearTimeout(this.timer);
      this.timer = window.setTimeout(updatePreview, 300);
    });
    url.addEventListener("paste", () => window.setTimeout(() => {
      if (this.alive && parseRef(url.value.trim())) note2.focus();
    }, 0));
    title.addEventListener("input", () => {
      this.manualTitle = true;
    });
    const actions = form.createDiv({ cls: "co-form-actions" });
    if (this.remove) {
      const remove = actions.createEl("button", { text: "删除节点…", type: "button", cls: "co-danger-link" });
      remove.onclick = () => {
        if (this.sameNote()) {
          this.finish();
          this.remove?.();
        }
      };
    }
    const cancel = actions.createEl("button", { text: "取消", type: "button" });
    cancel.onclick = () => this.finish();
    if (!this.editing && !this.defining) {
      const next = actions.createEl("button", { text: "保存并继续", type: "button" });
      next.onclick = () => submit(true);
    }
    const save = actions.createEl("button", { text: "保存", type: "submit", cls: "mod-cta" });
    const submit = (again) => {
      if (root.classList.contains("co-writing")) writing(false);
      if (!this.routing?.active() && !this.sameNote()) return;
      const ref = parseRef(url.value.trim());
      if (!ref) {
        new import_obsidian43.Notice("请输入包含完整提交 SHA 和行号的源码链接");
        url.focus();
        return;
      }
      const draft = preview.querySelector(".co-line-input");
      if (draft?.value.trim()) {
        new import_obsidian43.Notice("请先保存或取消行批注，再保存节点。");
        draft.focus();
        return;
      }
      if (!compatible(ref)) {
        new import_obsidian43.Notice("新链接不包含原行批注，未保存修改。");
        return;
      }
      if (this.previewUrl !== ref.url) updatePreview();
      review(ref);
      if (!confirmRange.hidden && !confirmBox.checked) {
        new import_obsidian43.Notice("请确认范围外的子节点。");
        confirmBox.focus();
        return;
      }
      let structureValue;
      try {
        structureValue = structure.read(ref, title.value.trim());
      } catch (e) {
        new import_obsidian43.Notice(e instanceof Error ? e.message : String(e));
        return;
      }
      if (!title.value.trim() && structureValue.declaration) title.value = structureValue.declaration.name;
      if (!this.routing?.active() && !title.value.trim()) {
        new import_obsidian43.Notice("请填写标题");
        title.focus();
        return;
      }
      if (/<!-- co-(?:style|type|status) /.test(note2.value) || /^\s*<!-- \/?co-detail -->\s*$/m.test(detail.value)) {
        new import_obsidian43.Notice("注释中包含插件保留的格式标记。");
        return;
      }
      const value = {
        ...structureValue,
        ref,
        style,
        kind,
        status: analysis.value || void 0,
        placement: placement(),
        outlineTitle: outlineTitle?.value.trim(),
        target: kind === "call" ? this.initial.target : void 0,
        title: title.value.trim(),
        note: note2.value.trim(),
        detail: detail.value.replace(/\r\n?/g, "\n"),
        lineNotes: notes2,
        parentId: parentSelect.value
      };
      if (this.routing?.active()) {
        void this.routing.save(value, again);
        return;
      }
      if (this.saveValue(value, again)) this.finish();
    };
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (!event.submitter || event.submitter === save) submit(false);
    });
    updatePreview();
    if (this.split) outlineSourcePicker(root, form, this.split, () => this.finish());
    if (url.value) note2.focus();
    else url.focus();
  }
  onClose() {
    if (!this.detached) this.dispose();
  }
  dispose() {
    this.details?.dispose();
    this.routing?.dispose();
    this.alive = false;
    if (this.timer) window.clearTimeout(this.timer);
    this.disposePreview?.();
    this.contentEl.empty();
  }
};
var DeleteModal = class extends CodeOutlineModal {
  constructor(app, title, descendants2, confirmed, ownNotes = 0, totalNotes = 0, preview, revision2) {
    super(app, "delete");
    this.title = title;
    this.descendants = descendants2;
    this.confirmed = confirmed;
    this.ownNotes = ownNotes;
    this.totalNotes = totalNotes;
    this.preview = preview;
    this.revision = revision2;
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
    const report = root.createDiv("co-delete-report");
    let subtree = false;
    const actions = root.createDiv({ cls: "co-form-actions" });
    const cancel = actions.createEl("button", { type: "button", text: "取消" });
    cancel.onclick = () => this.close();
    const confirm = actions.createEl("button", { type: "button", cls: "mod-warning co-confirm-delete", text: "删除节点" });
    let show, revision2 = this.revision?.();
    const draw = () => {
      if (show) report.textContent = show(subtree).join("\n");
    };
    const load = () => {
      if (!this.preview) return;
      revision2 = this.revision?.();
      confirm.disabled = true;
      report.textContent = "正在检查引用…";
      void this.preview().then((result) => {
        show = result;
        draw();
      }, () => {
        show = () => ["检查不完整，无法读取引用。请确认后再删除。"];
        draw();
      }).finally(() => {
        confirm.disabled = false;
      });
    };
    load();
    if (this.descendants) {
      hint.textContent = "保留全部 " + this.descendants + " 个后代节点，直接子节点提升一级。";
      const choice2 = createEl("label");
      choice2.className = "co-delete-choice";
      const box = choice2.createEl("input", { type: "checkbox" });
      choice2.createSpan({ text: "同时删除全部 " + this.descendants + " 个后代节点" });
      root.insertBefore(choice2, actions);
      box.onchange = () => {
        subtree = box.checked;
        draw();
        impact(subtree ? this.totalNotes : this.ownNotes);
        confirm.textContent = subtree ? "删除 " + (this.descendants + 1) + " 个节点" : "删除节点";
        hint.textContent = subtree ? "整棵子树及其注释将被删除。" : "保留全部 " + this.descendants + " 个后代节点，直接子节点提升一级。";
      };
    } else hint.textContent = "这个节点没有子节点。";
    confirm.onclick = () => {
      if (this.preview && revision2 !== this.revision?.()) {
        new import_obsidian43.Notice("笔记有变化，请重新核对引用。");
        load();
        return;
      }
      if (this.confirmed(subtree)) this.close();
    };
    cancel.focus();
  }
  onClose() {
    this.contentEl.empty();
  }
};
var OutlineTitleModal = class extends CodeOutlineModal {
  constructor(app, initialTitle, saveTitle) {
    super(app, "title");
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
var StatusModal = class extends CodeOutlineModal {
  constructor(app, title, current, apply) {
    super(app, "status");
    this.title = title;
    this.current = current;
    this.apply = apply;
  }
  onOpen() {
    const root = this.contentEl;
    root.addClass("co-modal", "co-status-modal");
    root.createEl("h2", { text: "分析状态 · " + this.title });
    const list = root.createDiv({ cls: "co-status-choices" });
    const choice2 = (status) => {
      const button5 = list.createEl("button", { type: "button", cls: "co-status-choice" });
      const badge = button5.createSpan();
      if (status) styleStatus(badge, status);
      else badge.textContent = "未标记";
      button5.createEl("small", { text: status ? analysisStatuses[status].hint : "清除当前状态" });
      button5.dataset.value = status || "";
      button5.setAttribute("aria-pressed", String(this.current === status));
      button5.onclick = () => {
        if (this.apply(status)) this.close();
      };
    };
    for (const status of Object.keys(analysisStatuses)) choice2(status);
    choice2();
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
var CodeOutlinePlugin = class extends import_obsidian44.Plugin {
  constructor() {
    super(...arguments);
    this.noteRevision = 0;
    this.openBasket = (focus) => {
      if (this.basketModal) return;
      const reader = this.reader;
      const target = basketTarget(this.app, !!reader);
      const load = async () => {
        const revision2 = this.noteRevision;
        const snapshot = await this.index.refresh(reader?.view ?? target.view);
        if (revision2 !== this.noteRevision) throw Error("读取期间笔记已变化，请重新校验。");
        return new ReferenceCatalog(this.app, snapshot.nodes, snapshot.failed);
      };
      this.basketModal = new ExcerptModal(
        this.app,
        this.basket,
        load,
        () => {
          this.basketModal = void 0;
        },
        { index: this.index, target, focus, finishReader: () => reader?.shutdown() }
      );
      this.basketModal.open();
    };
    this.store = new SourceStore();
    this.typeJumpId = 0;
  }
  onload() {
    this.index = new VaultIndex(this.app);
    this.favorites = new Favorites(this.app);
    this.basket = new ExcerptBasket(this.app);
    this.addCommand({ id: "open-excerpt-basket", name: "打开摘录篮", callback: () => this.openBasket() });
    this.refs = new ReferenceView(this.app, this.index, this.store, () => this.basket, () => this.noteRevision, (node, view) => this.openIndexed(node, view));
    this.transfers = new TransferService(this.app);
    this.library = new KnowledgeLibrary(this.app, this.index, (node) => this.openIndexed(node), this.favorites, (visit) => this.visitEntry(visit));
    this.registerView?.(EDITOR_VIEW, editorView);
    this.registerView?.(ANNOTATION_VIEW, annotationView);
    this.registerView?.(KNOWLEDGE_VIEW, (leaf) => this.library.create(leaf));
    const showLibrary = () => void this.library.show().catch((e) => new import_obsidian44.Notice(String(e)));
    this.addCommand({ id: "knowledge-library", name: "打开源码知识库", callback: showLibrary });
    this.addCommand({ id: "knowledge-search", name: "聚焦源码知识库搜索", callback: () => void this.library.show(true).catch((e) => new import_obsidian44.Notice(String(e))) });
    this.addRibbonIcon("library", "打开源码知识库", showLibrary);
    const invalidate = (path) => {
      if (/\.md$/i.test(path)) this.noteRevision++;
      this.index.invalidate(path);
      this.refs.changed();
      this.bridge?.changed();
      this.library.changed();
    };
    if (this.app.vault) {
      this.registerEvent(this.app.vault.on("modify", (file) => invalidate(file.path)));
      this.registerEvent(this.app.vault.on("create", (file) => invalidate(file.path)));
      this.registerEvent(this.app.vault.on("delete", (file) => invalidate(file.path)));
      this.registerEvent(this.app.vault.on("rename", (file, old) => {
        invalidate(old);
        invalidate(file.path);
      }));
    }
    this.orders = new OrderControls(this.app, (view, entry, request, root) => this.order(view, entry, request, root));
    this.archives = new ArchiveService(this.app, this.store, this.index, (path) => this.orders.settings(noteScope(this.app, path)).manual);
    this.bridge = new EditorBridge(this.app, this.index, this.archives, (draft, done) => this.archiveOnly(void 0, draft, done));
    const local = this.store.local = new LocalGit(this.app);
    this.addCommand({ id: "local-git", name: "配置本机 Git 仓库与编辑器", callback: () => new GitSettings(this.app, local).open() });
    this.store.openEditor = (ref) => void this.bridge.jump(local, ref).then((result) => new import_obsidian44.Notice(result), (error) => {
      const message2 = createFragment();
      message2.append(String(error) + " ");
      const copy = createEl("button");
      copy.textContent = "复制源码位置";
      copy.onclick = async () => {
        try {
          await navigator.clipboard.writeText(ref.url);
          new import_obsidian44.Notice("已复制永久链接。");
        } catch {
          new import_obsidian44.Notice(ref.url, 15e3);
        }
      };
      message2.append(copy);
      new import_obsidian44.Notice(message2, 15e3);
    });
    this.app.workspace.onLayoutReady?.(() => this.bridge.restore());
    this.addCommand({ id: "review-candidates", name: "审核编辑器候选", callback: () => new CandidateReview(
      this.app,
      this.bridge,
      this.index,
      this.store,
      (ref, kind, done) => this.archiveOnly(void 0, { ref, kind }, done),
      (view, source, detail) => this.writeCandidates(view, source, detail)
    ).open() });
    for (const [id, name2, action] of [
      ["enable-vim", "启用本机 Vim 联动并复制目录", () => this.bridge.enable()],
      ["disable-vim", "停用本机 Vim 联动并清除索引", () => this.bridge.disable()],
      ["review-vim", "处理 Vim 草稿", () => this.bridge.retry()]
    ]) this.addCommand({ id, name: name2, callback: () => void action().catch((e) => new import_obsidian44.Notice(String(e))) });
    this.registerObsidianProtocolHandler?.("code-outline", (data) => {
      const ref = parseRef(data.url || "");
      if (!ref) {
        new import_obsidian44.Notice("请输入带提交 SHA 和行号的源码永久链接。");
        return;
      }
      if (data.mode === "record") this.archiveOnly(void 0, { ref, note: (data.note || "").replace(/[\r\n]/g, " ") });
      else if (data.mode === "jump") void this.jumpSource(ref).catch((e) => new import_obsidian44.Notice(String(e)));
      else this.lookupSource(ref, data.mode);
    });
    this.addCommand({ id: "read-note-links", name: "阅读本篇引用流程", callback: () => {
      const view = active();
      if (view) this.noteLinks(view);
    } });
    this.addCommand({ id: "archive-source", name: "按源码归档", callback: () => {
      const md = this.app.workspace.getActiveViewOfType(import_obsidian44.MarkdownView);
      const view = md?.getMode() === "source" ? md.editor.cm : void 0;
      this.archiveOnly(view);
    } });
    this.registerEditorExtension([
      this.refs.extension(),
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
          if (!link && !entry.target && hasDispatch(entry.detail)) this.relations(view, entry);
          else if (link || !entry.target) this.linkDefinition(view, entry);
          else void this.read(view, owner).follow(entry);
        },
        (entry, view, title) => this.renameOutline(entry, view, title),
        this.orders,
        (entry, view) => this.references(view, entry),
        (entry, view) => this.changeStatus(view, entry),
        (entry, view) => this.version(view, entry),
        () => this.library.version,
        (entry, view, sha) => this.shared(view, entry.id, sha),
        (entry, view, selection) => this.fieldAccess(view, entry, selection),
        { basket: this.basket, open: this.openBasket },
        (entry, view, selection) => this.relations(view, entry, void 0, selection),
        (entry, view) => void this.favorite(view, entry),
        (entry, view) => void this.jumpToType(view, entry)
      ),
      import_view3.EditorView.updateListener.of((update) => {
        if (update.docChanged) {
          this.noteRevision++;
          this.refs.changed();
          this.reader?.editorChanged(update.view);
          this.library.changed();
        }
      }),
      import_view3.EditorView.domEventHandlers({
        paste: (event, view) => {
          if (!view.state.field(import_obsidian44.editorLivePreviewField, false)) return false;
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
    this.registerMarkdownPostProcessor((el, ctx) => this.refs.reading(el, ctx));
    const active = () => {
      const md = this.app.workspace.getActiveViewOfType(import_obsidian44.MarkdownView);
      const view = md && md.editor.cm;
      if (!view) {
        new import_obsidian44.Notice("请先打开 Markdown 笔记");
        return;
      }
      if (md?.getMode() !== "source" || view.state.readOnly) {
        new import_obsidian44.Notice("请先切换到编辑视图");
        return;
      }
      return view;
    };
    this.addCommand({ id: "insert-reference", name: "插入源码引用", callback: () => {
      const view = active();
      if (view) insertReference(this.app, this.index, view, active);
    } });
    const fromReferences = (selectionOnly = false) => {
      const view = active();
      if (!view) return;
      const { doc, selection } = view.state, path = filePath(view);
      if (!path || selection.ranges.length !== 1) {
        new import_obsidian44.Notice("请在一篇笔记中选择一段正文。");
        return;
      }
      const range = selection.main;
      if (selectionOnly && range.empty) {
        new import_obsidian44.Notice("选区已变化，请重新选择。");
        return;
      }
      const links = noteReferences(doc.toString(), range.empty ? 0 : range.from, range.empty ? doc.length : range.to);
      void previewReferences(this.app, path, links, async () => {
        const snapshot = await this.index.refresh(view);
        if (!view.dom.isConnected || filePath(view) !== path || !view.state.doc.eq(doc)) throw Error("笔记已变化，请重新选择引用。");
        return new ReferenceCatalog(this.app, snapshot.nodes);
      });
    };
    this.addCommand({ id: "references-to-canvas", name: "从笔记引用生成白板流程图", callback: () => fromReferences() });
    this.registerEvent(this.app.workspace.on("editor-menu", (menu, editor) => {
      if (editor.somethingSelected() && editor.getSelection().includes("#^co-"))
        menu.addItem((item) => item.setTitle("从选中引用生成白板流程图").setIcon("workflow").onClick(() => fromReferences(true)));
    }));
    const open = () => {
      const view = active();
      if (view) this.add(view);
    };
    for (const [id, name2, action] of [
      ["collapse-source", "收起全部源码", "hideSource"],
      ["collapse-tree", "折叠到顶层", "fold"],
      ["expand-tree", "展开全部层级", "expand"],
      ["show-details", "显示全部详细注释", "details"],
      ["hide-details", "收起全部详细注释", "hideDetails"]
    ]) {
      this.addCommand({ id, name: name2, callback: () => active()?.dispatch({ effects: allRows.of(action) }) });
    }
    this.addCommand({ id: "new-outline", name: "新建独立大纲", callback: () => {
      const view = active();
      if (view) this.add(view, void 0, void 0, "", true);
    } });
    this.addCommand({ id: "check-format", name: "检查笔记格式版本", callback: () => {
      const view = active();
      if (view) new import_obsidian44.Notice(this.tree(view).formatReport(), 1e4);
    } });
    const openReader = (resume) => {
      const view = active();
      if (!view) return;
      const tree = this.tree(view);
      const pos = view.state.selection.main.head;
      const last = resume && readingState(this.app, view).last();
      const previous = last && tree.byId.get(last);
      if (last && !previous) new import_obsidian44.Notice("上次阅读的节点已移除，回到光标附近。");
      const node = previous || tree.nodes.find((n) => n.entry.from <= pos && n.entry.to >= pos) || tree.nodes.find((n) => n.entry.from >= pos) || tree.nodes.at(-1);
      if (node) this.read(view, node.entry);
      else new import_obsidian44.Notice("请先添加源码节点。");
    };
    const search = (pending2) => {
      const md = this.app.workspace.getActiveViewOfType(import_obsidian44.MarkdownView);
      const view = md?.editor?.cm;
      const title = (pending2 ? "全局分析进度" : "全库源码节点搜索") + (this.library.version ? " · " + this.library.version.slice(-40, -32) : "");
      const resolve2 = async (node) => {
        const dest = await resolveIndexedNode(this.app, node.path, node.entry.id, view);
        if (dest.entry.ref.url !== node.entry.ref.url) throw Error("源码节点已变化，请重新搜索。");
        return dest;
      };
      new IndexModal(
        this.app,
        title,
        () => this.library.reading(view),
        (node) => this.openIndexed(node, view),
        "",
        false,
        pending2 ? "pending" : "all",
        async (node, refresh) => {
          const dest = await resolve2(node);
          this.changeStatus(dest.view, dest.entry, refresh);
        },
        void 0,
        {
          header: (root, refresh) => {
            root.createEl("button", { text: "检查全库失效引用" }).onclick = () => new BrokenLinksModal(this.app, this.index, refresh).open();
          },
          repair: async (node, refresh) => {
            const dest = await resolve2(node);
            this.linkDefinition(dest.view, dest.entry, refresh);
          }
        }
      ).open();
    };
    this.addCommand({ id: "favorites", name: "查看收藏的分析节点", callback: () => {
      const reader = this.reader;
      new FavoritesModal(this.app, this.favorites, () => this.index.refresh(reader?.view), (node) => this.openIndexed(node, reader?.view, reader)).open();
    } });
    this.addCommand({ id: "batch-organize", name: "批量整理本篇节点", callback: () => {
      const view = this.reader?.view ?? active();
      if (!view) return;
      const tree = this.tree(view), path = filePath(view);
      new BatchModal(this.app, tree, ({ changes, parents }) => {
        const [id, parent] = parents.entries().next().value;
        if (filePath(view) !== path) throw Error("来源已切换，请重新选择。");
        return this.commit(view, tree, () => changes, id, parent, void 0, true, parents);
      }).open();
    } });
    this.addCommand({ id: "search-index", name: "全库源码节点搜索", callback: () => search(false) });
    this.addCommand({ id: "analysis-queue", name: "全局待分析与疑问列表", callback: () => search(true) });
    this.addCommand({ id: "rebuild-index", name: "重建全库源码索引", callback: () => {
      this.index.clear();
      this.bridge.changed();
      this.library.changed();
      void this.index.refresh().then((s) => new import_obsidian44.Notice(`已索引 ${s.nodes.length} 个源码节点${s.failed.length ? `，${s.failed.length} 篇读取失败` : ""}`), () => new import_obsidian44.Notice("索引重建失败"));
    } });
    this.addCommand({ id: "transfer-subtree", name: "复制或移动当前源码子树到其他笔记", callback: () => {
      const view = active();
      if (!view) return;
      const pos = view.state.selection.main.head;
      const node = this.tree(view).nodes.find((n) => n.entry.from <= pos && pos <= n.entry.to);
      if (!node) {
        new import_obsidian44.Notice("请将光标放在源码节点上，或使用节点的右键菜单。");
        return;
      }
      this.transfer(view, node.entry);
    } });
    this.addCommand({ id: "migrate-file", name: "按源码文件批量迁移分析", callback: () => {
      const view = active();
      if (!view) return;
      const pos = view.state.selection.main.head;
      this.migrateFile(view, this.tree(view).nodes.find((n) => n.entry.from <= pos && pos <= n.entry.to)?.entry);
    } });
    this.addCommand({ id: "compare-version", name: "对比源码版本并迁移分析", callback: () => {
      const view = active();
      if (!view) return;
      const pos = view.state.selection.main.head, node = this.tree(view).nodes.find((n) => n.entry.from <= pos && pos <= n.entry.to);
      if (node) this.version(view, node.entry);
      else new import_obsidian44.Notice("请将光标放在源码节点上，或使用节点的版本对比按钮。");
    } });
    this.addCommand({ id: "recover-transfer", name: "恢复上次跨笔记转移", callback: () => {
      void this.transfers.recover().then((result) => {
        this.index.clear();
        new import_obsidian44.Notice(result.message + (result.pending.length ? "；待恢复笔记：" + result.pending.map((e) => e.path).join("、") : ""), 1e4);
      }, (e) => new import_obsidian44.Notice(e instanceof Error ? e.message : String(e), 1e4));
    } });
    this.addCommand({ id: "analysis-map", name: "打开分析目录与调用关系", callback: () => {
      if (this.reader) return this.overview(this.reader.view, this.reader.currentEntry());
      const view = active();
      if (!view) return;
      const pos = view.state.selection.main.head, nodes = this.tree(view).nodes;
      const selected = nodes.find((n) => n.entry.to >= pos) ?? nodes.at(-1);
      this.overview(view, selected?.entry);
    } });
    this.addCommand({ id: "function-reader", name: "进入函数阅读", callback: () => openReader(false) });
    this.addCommand({ id: "resume-reader", name: "继续上次函数阅读", callback: () => openReader(true) });
    this.addCommand({ id: "resume-vault-reader", name: "继续全库上次阅读", callback: async () => {
      const last = lastReading(this.app);
      if (!last) {
        new import_obsidian44.Notice("本库暂无阅读记录。");
        return;
      }
      const previous = this.reader;
      try {
        const dest = await resolveIndexedNode(this.app, last.path, last.id);
        if (this.reader !== previous) return;
        if (dest.entry.ref.url !== last.url) throw Error("上次阅读的源码已变化，请重新选择。");
        this.read(dest.view, dest.entry);
      } catch (e) {
        new import_obsidian44.Notice(String(e));
      }
    } });
    this.addRibbonIcon("list-tree", "添加源码", open);
    this.addCommand({ id: "add-source", name: "添加源码", callback: open });
    this.addCommand({ id: "clear-source-cache", name: "清除源码缓存", callback: () => {
      void this.store.clear().then(() => new import_obsidian44.Notice("源码缓存已清除"), () => new import_obsidian44.Notice("本地缓存清除失败，请重试"));
    } });
  }
  async duplicates(view, ref) {
    return (await this.index.refresh(view)).nodes.filter((n) => definitionNode(n.entry) && identicalRange(n.entry.ref, ref)).map((n) => ({ path: n.path, title: n.entry.title }));
  }
  shared(view, id, sha, url) {
    const path = filePath(view);
    const snapshot = withReuse({ nodes: this.tree(view).nodes.map(({ entry }) => ({ entry, path })), failed: [] });
    const selected = snapshot.nodes.find((n) => n.shared && n.entry.id === id && n.entry.ref.sha === sha);
    if (!selected || url && selected.entry.ref.url !== url) {
      new import_obsidian44.Notice("共享版本已变化，请重新查找。");
      return;
    }
    const nodes = snapshot.nodes.filter((n) => n.shared?.root === selected.shared.root && n.entry.ref.sha === sha);
    this.library.remember(selected);
    new SharedReader(this.app, this.store, nodes, id, (node, copy) => {
      const entry = this.tree(view).byId.get(node.entry.id)?.entry;
      if (!view.dom.isConnected || path !== filePath(view) || !entry || entry.ref.url !== node.shared?.origin.url) {
        new import_obsidian44.Notice("原分析已变化，请重新打开。");
        return;
      }
      if (copy) return void copyCard({ path, entry });
      this.read(view, entry);
    }).open();
  }
  async visitEntry({ node, route, line, action, valid: valid2, target }) {
    const reader = this.reader;
    const dest = await resolveIndexedNode(this.app, node.path, node.entry.id, reader?.view);
    if (!valid2()) return;
    if (this.reader !== reader || dest.entry.ref.url !== node.entry.ref.url || dest.entry.kind !== node.entry.kind)
      throw Error("阅读窗口或节点已变化，请刷新。");
    if (action === "tree") {
      const state = new TreeState();
      state.center = node;
      state.dir = "in";
      return this.overview(dest.view, dest.entry, state);
    }
    if (action === "link") return this.linkDefinition(dest.view, dest.entry);
    let root = dest.entry;
    if (route && line !== void 0 && node.entry.kind === "call") {
      const edges = route.selected ? [...route.edges, route.selected] : route.edges;
      const from = edges.find((e) => e.site.path === node.path && e.site.entry.id === node.entry.id)?.from;
      if (from?.entry.kind === "function") {
        let owner = this.tree(dest.view).byId.get(dest.entry.id)?.parent;
        while (owner && owner.entry.kind !== "function") owner = owner.parent;
        if (!owner || owner.entry.id !== from.entry.id || owner.entry.ref.url !== from.entry.ref.url || !contains(owner.entry.ref, dest.entry.ref)) throw Error("调用归属已变化，请重新选择路径。");
        root = owner.entry;
      }
    }
    const active = reader ?? this.read(dest.view, root);
    const same = reader && reader.view === dest.view && reader.currentEntry().id === dest.entry.id && line === void 0;
    if (reader && !same) reader.openDestination({ view: dest.view, entry: root }, void 0, true);
    active.selectRoute(route, target, line, same ? void 0 : dest.entry);
  }
  async openIndexed(node, source, within) {
    const destination = await resolveIndexedNode(this.app, node.path, node.entry.id, source);
    if (node.shared) return this.shared(destination.view, node.entry.id, node.entry.ref.sha, node.entry.ref.url);
    if (destination.entry.ref.url !== node.entry.ref.url) throw Error("源码节点已变化，请重新搜索。");
    if (within && this.reader === within) within.openDestination(destination);
    else this.read(destination.view, destination.entry);
  }
  references(view, entry) {
    const path = filePath(view);
    const within = this.reader?.view === view ? this.reader : void 0;
    const modal = new IndexModal(this.app, "谁引用了它 · " + entry.title, async () => {
      const current = this.tree(view).byId.get(entry.id)?.entry;
      if (!current || !definitionNode(current) || current.ref.url !== entry.ref.url) throw Error("定义节点已变化，请重新选择。");
      const snapshot = await this.index.refresh(view);
      return { ...snapshot, nodes: this.index.incoming(snapshot, path, entry.id) };
    }, (node) => this.openIndexed(node, view, within), "", false, void 0, void 0, void 0, {
      header: (root) => {
        const tabs = root.createDiv("co-ref-actions"), all = root.createDiv("co-index-results");
        all.hidden = true;
        const calls = tabs.createEl("button", { text: "调用点" }), notes2 = tabs.createEl("button", { text: "全部引用" });
        const toggle2 = (on2) => {
          all.hidden = !on2;
          for (const el of Array.from(root.children)) if (el !== tabs && el !== all && el.tagName !== "H2") el.hidden = on2;
          calls.disabled = !on2;
          notes2.disabled = on2;
        };
        calls.disabled = true;
        calls.onclick = () => toggle2(false);
        notes2.onclick = async () => {
          toggle2(true);
          all.textContent = "读取中…";
          try {
            const snap = await this.index.refresh(view);
            all.empty();
            if (snap.failed.length) all.createDiv({ text: "检查不完整 · " + snap.failed.length + " 篇读取失败" });
            const links = snap.links?.filter((l) => l.path === path && l.id === entry.id) || [];
            for (const l of links) linkLocation(this.app, all, l).addEventListener("click", () => modal.close());
            if (!links.length) all.createDiv({ text: "没有找到引用。" });
          } catch (e) {
            all.textContent = String(e);
          }
        };
      }
    });
    modal.open();
  }
  linkDefinition(view, entry, refresh) {
    const tree = this.tree(view);
    const n = tree.byId.get(entry.id);
    if (!n || n.entry.kind !== "call" || n.entry.ref.url !== entry.ref.url || n.entry.target !== entry.target) {
      new import_obsidian44.Notice("调用点已变化，请重新选择。");
      return;
    }
    const call = n.entry, parentId = n.parent?.entry.id || "", path = filePath(view);
    const link = (target) => tree.edit(n, { ...call, target, parentId });
    new DefinitionModal(this.app, this.store, call, tree.nodes.map((n2) => n2.entry), (action) => {
      if (filePath(view) !== path) {
        new import_obsidian44.Notice("笔记已切换，请重新打开。");
        return false;
      }
      if (!this.unchanged(view, tree.text)) return false;
      if (action.type !== "new") {
        const saved = this.commit(view, tree, () => link(action.type === "existing" ? action.target : void 0), call.id, parentId, void 0, true);
        if (saved) refresh?.();
        return saved;
      }
      const line = view.state.doc.lineAt(call.from);
      const initial = { ref: action.ref, parentId: call.id, title: call.title, kind: "function", note: "", detail: "", lineNotes: /* @__PURE__ */ new Map() };
      new OutlineModal(this.app, this.store, initial, false, tree.parents(void 0, n.block), (value) => {
        if (value.kind !== "function") {
          new import_obsidian44.Notice("请保持节点类型为函数定义。");
          return false;
        }
        const id = freshId(tree.byId);
        const saved = this.placed(view, value, this.commit(view, tree, () => [...link("#^" + id), ...tree.add(value, id, line, n)], id, value.parentId, void 0, true));
        if (saved) refresh?.();
        return saved;
      }, void 0, false, [], true, (ref) => this.duplicates(view, ref)).openFor(view);
      return true;
    }, this.index, view, () => {
      if (this.unchanged(view, tree.text)) void this.deep(view, call).catch((e) => new import_obsidian44.Notice(String(e)));
    }).open();
  }
  overview(view, current, state) {
    const reader = this.reader;
    new ReadingMap(this.app, view, this.index, current, async (node, line, restore) => {
      const dest = await resolveIndexedNode(this.app, node.path, node.entry.id, view);
      if (this.reader !== reader || dest.entry.ref.url !== node.entry.ref.url)
        throw Error("阅读窗口或源码已变化，请重新打开目录。");
      if (line || restore) {
        const active = reader || this.read(dest.view, dest.entry);
        active.openAccess(dest, dest.entry, line, () => this.overview(view, current, restore));
      } else if (reader) reader.openSection(dest);
      else this.read(dest.view, dest.entry);
    }, this.store, state).open();
  }
  chooseComparison(reader) {
    new IndexModal(this.app, "选择对照源码节点", () => this.index.refresh(reader.view), async (node) => {
      const dest = await resolveIndexedNode(this.app, node.path, node.entry.id, reader.view);
      if (dest.entry.ref.url !== node.entry.ref.url) throw Error("源码节点已变化，请重新选择。");
      if (this.reader !== reader) throw Error("原阅读窗口已关闭。");
      reader.openComparison(dest);
    }).open();
  }
  read(view, entry) {
    const field = declaration(entry);
    const parent = field?.field ? this.tree(view).byId.get(entry.id)?.parent?.entry : void 0;
    const owner = parent && declaration(parent)?.qualified === field?.name && contains(parent.ref, entry.ref) ? parent : entry;
    if (this.reader?.isSelecting()) {
      this.reader.openDestination({ view, entry: owner });
      if (owner !== entry) this.reader.focusField(entry);
      return this.reader;
    }
    this.reader?.close();
    const reader = new FunctionReader(this.app, view, this.store, owner, {
      entries: this.library.entries,
      orders: this.orders,
      excerpts: { basket: this.basket, open: this.openBasket },
      group: (fields, name2) => {
        const view2 = reader.view, tree = this.tree(view2);
        const parentId = tree.byId.get(fields[0].id)?.parent?.entry.id;
        if (!parentId) return false;
        return this.commit(view2, tree, () => fields.flatMap((e) => {
          const n = tree.byId.get(e.id);
          if (!n || n.parent?.entry.id !== parentId || !declaration(n.entry)?.field || n.entry.ref.url !== e.ref.url)
            throw Error("字段归属已变化，请重新打开分组。");
          return tree.edit(n, { ...n.entry, fieldGroup: name2, parentId });
        }), fields[0].id, parentId, void 0, true);
      },
      favorite: (entry2) => void this.favorite(reader.view, entry2),
      relations: (entry2, inferred, selection) => this.relations(reader.view, entry2, inferred, selection),
      access: (entry2, selection) => this.fieldAccess(reader.view, entry2, selection),
      typeJump: (entry2, type) => void this.jumpToType(reader.view, entry2, reader, type),
      visited: (view2, entry2) => this.library.remember({ path: filePath(view2), entry: entry2 }),
      link: (target) => this.linkDefinition(reader.view, target),
      references: (target) => this.references(reader.view, target),
      status: (target) => this.changeStatus(reader.view, target),
      version: (target) => this.version(reader.view, target),
      chooseComparison: () => this.chooseComparison(reader),
      overview: (entry2) => this.overview(reader.view, entry2),
      compareEdit: (view2, target) => this.edit(view2, target),
      compareStatus: (view2, target) => this.changeStatus(view2, target),
      compareAnnotate: (view2, target, line, text) => this.annotate(view2, target, line, text),
      compareApply: (view2, target, draft, more) => this.fromSelection(view2, target, draft, more, (commit) => commit()),
      edit: (target) => this.edit(reader.view, target),
      remove: (target) => this.remove(reader.view, target),
      annotate: (owner2, line, text) => this.annotate(reader.view, owner2, line, text),
      apply: (owner2, draft, more) => this.fromSelection(reader.view, owner2, draft, more, (commit) => commit()),
      closed: () => {
        if (this.reader === reader) this.reader = void 0;
      }
    });
    this.reader = reader;
    reader.open();
    if (owner !== entry) reader.focusField(entry);
    return reader;
  }
  onunload() {
    this.basketModal?.close();
    this.basket?.dispose();
    this.refs?.close();
    this.bridge?.stop();
    this.reader?.shutdown();
    this.index?.clear();
    this.store.close();
  }
  unchanged(view, snapshot) {
    if (view.dom.isConnected && !view.state.readOnly && view.state.doc.toString() === snapshot) return true;
    new import_obsidian44.Notice("笔记已变化，请重新打开后再保存");
    return false;
  }
  commit(view, tree, build, id, parentId, deleting, keepPosition = false, reassigned, form) {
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
        const metadata2 = node.entry.id === id && form?.kind === "struct" && form.declaration && !hasDeclaration(node.entry) ? [...node.entry.unknownMetadata, declarationMarker(form.declaration, form.ref).trim()] : node.entry.unknownMetadata;
        if (retained && (retained.unknownMetadata.length !== metadata2.length || retained.unknownMetadata.some((raw, i) => raw !== metadata2[i]))) {
          throw Error("操作会改变未知元数据，已取消。");
        }
        const parent = deleting === "only" && node.parent === current ? current?.parent : node.parent;
        expected.set(node.entry.id, parent?.entry.id || "");
      }
      if (!deleting) expected.set(id, parentId);
      for (const field of form?.fields || []) {
        const child = next.byId.get(field.id);
        if (expected.has(field.id) || !child || child.entry.unsafeMetadata || declaration(child.entry)?.field !== field.field)
          throw Error("字段无法安全写入，请检查字段名和说明。");
        expected.set(field.id, id);
      }
      reassigned?.forEach((parent, child) => expected.set(child, parent));
      if (expected.size !== next.nodes.length || next.nodes.some((n) => expected.get(n.entry.id) !== (n.parent?.entry.id || "")))
        throw Error("操作会改变其他节点的归属，请检查列表缩进或重复的块 ID。");
      const focus = next.byId.get(id);
      const ancestors = [];
      for (let parent = focus?.parent; parent; parent = parent.parent) ancestors.push(parent.entry.id);
      view.dispatch({
        changes: edits,
        effects: focus && !keepPosition && this.reader?.view !== view ? [revealParents.of([id, ...ancestors]), import_view3.EditorView.scrollIntoView(focus.entry.from, { y: "nearest" })] : [],
        annotations: [import_state5.Transaction.userEvent.of(deleting ? "delete.outline" : "input.outline"), import_commands10.isolateHistory.of("full")]
      });
      return true;
    } catch (err) {
      new import_obsidian44.Notice(err instanceof Error ? err.message : "未能更新大纲");
      return false;
    }
  }
  fromSelection(view, entry, draft, more, preserve) {
    const tree = this.tree(view);
    const n = tree.byId.get(entry.id);
    if (!n || n.entry.from !== entry.from || n.entry.ref.url !== entry.ref.url || !sameFile(n.entry.ref, draft.ref) || !this.unchanged(view, tree.text)) {
      new import_obsidian44.Notice("源码节点已变化，请重新选择。");
      return false;
    }
    if (!draft.title.trim() || /[\r\n]/.test(draft.title + draft.note) || /<!-- co-(?:style|type|status) /.test(draft.note)) {
      new import_obsidian44.Notice("请填写单行标题和简注，避免使用保留的样式标记。");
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
        new import_obsidian44.Notice(e instanceof Error ? e.message : "拆分失败");
        return false;
      }
    }
    const expand = draft.mode === "expand";
    if (expand && more || draft.mode === "choose" && !more) return false;
    const parentId = draft.mode === "sibling" ? sibling : draft.mode === "child" && draft.parentId || entry.id;
    if (draft.mode === "child") {
      const parent = tree.byId.get(parentId);
      if (!parent || parent.index < n.index || parent.index > n.index + n.count || !contains(parent.entry.ref, draft.ref)) {
        new import_obsidian44.Notice("父节点范围已改变，请重新选择。");
        return false;
      }
    }
    const initial = { kind: draft.kind, parentId, ref: draft.ref, title: draft.title, note: draft.note, detail: "", lineNotes: /* @__PURE__ */ new Map() };
    const save = (value, again) => {
      if (!this.unchanged(view, tree.text)) return false;
      const id = allocate();
      const line = view.state.doc.lineAt(entry.from);
      const saved = preserve(() => this.commit(view, tree, () => {
        const add2 = tree.add(value, id, line, n);
        if (!expand) return add2;
        const ref = expanded(n.entry.ref, value.ref);
        const change = tree.edit(n, { ...n.entry, ref, parentId: sibling });
        return [...change, ...add2];
      }, id, value.parentId, void 0, true, void 0, value));
      this.placed(view, value, saved);
      if (saved && this.reader?.view === view && !this.reader.includesNode(value.parentId))
        new import_obsidian44.Notice("节点已保存到当前阅读子树之外，退出阅读可在大纲中查看。");
      if (saved && again) {
        const next = this.tree(view).byId.get(id);
        window.setTimeout(() => {
          if (next && view.dom.isConnected) this.add(view, next.entry, void 0, value.parentId);
        }, 0);
      }
      return saved;
    };
    if (!more && draft.kind !== "struct") return save(initial, false);
    new OutlineModal(this.app, this.store, initial, false, tree.parents(void 0, n.block), save).openFor(view);
    return true;
  }
  migrateFile(view, entry, input = "") {
    const tree = this.tree(view), path = filePath(view);
    new FileVersionModal(this.app, this.store, tree, entry, {
      known: async () => {
        const snapshot = await this.index.refresh(view);
        if (snapshot.failed.length) throw Error("部分笔记读取失败，请重建索引后重试。");
        return snapshot.nodes.filter((n) => n.path !== path).map((n) => n.entry);
      },
      commit: (changes) => {
        if (path !== filePath(view) || !this.unchanged(view, tree.text)) throw Error("原笔记已变化，请重新预览。");
        view.dispatch({ changes, annotations: [import_state5.Transaction.userEvent.of("input.outline"), import_commands10.isolateHistory.of("full")] });
        this.index.clear();
        this.library.changed();
        this.bridge.changed();
        new import_obsidian44.Notice("迁移完成，可一次撤销。打开源码知识库切换版本。");
        return true;
      },
      manual: (e, sha) => this.version(view, e, sha)
    }, input).open();
  }
  version(view, entry, initial = "") {
    try {
      const tree = this.tree(view), exported = tree.exportSubtree(entry.id), file = filePath(view);
      if (exported.root.entry.ref.url !== entry.ref.url) throw Error("节点已变化，请重新选择。");
      new VersionModal(this.app, this.store, exported.nodes.map((n) => ({ entry: n.entry, depth: n.depth - exported.root.depth })), (choices) => {
        if (filePath(view) !== file || !this.unchanged(view, tree.text)) return false;
        const plan = versionCopy(tree, entry.id, choices);
        const saved = this.commit(view, tree, () => [plan.change], plan.id, "", void 0, true, plan.parents);
        if (saved) {
          this.index.clear();
          new import_obsidian44.Notice("已新建迁移大纲，原分析保持不变。");
        }
        return saved;
      }, (input) => this.migrateFile(view, entry, input), initial).open();
    } catch (e) {
      new import_obsidian44.Notice(e instanceof Error ? e.message : String(e));
    }
  }
  changeStatus(view, entry, after) {
    const tree = this.tree(view), node = tree.byId.get(entry.id);
    if (!node || node.entry.ref.url !== entry.ref.url || node.entry.status !== entry.status) {
      new import_obsidian44.Notice("节点状态已变化，请重新选择。");
      return;
    }
    const parentId = node.parent?.entry.id || "";
    new StatusModal(this.app, node.entry.title, node.entry.status, (next) => {
      if (next === node.entry.status) return true;
      const saved = this.commit(view, tree, () => tree.edit(node, { ...node.entry, status: next, parentId }), entry.id, parentId, void 0, true);
      if (saved) after?.();
      return saved;
    }).open();
  }
  annotate(view, entry, line, text) {
    const tree = this.tree(view);
    const n = tree.byId.get(entry.id);
    if (!n || n.entry.ref.url !== entry.ref.url || n.entry.lineNotes.get(line) !== entry.lineNotes.get(line)) {
      new import_obsidian44.Notice("批注已变化，请重新展开源码。");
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
  splitContext(view, tree) {
    const path = filePath(view);
    return { tree, save: (id, title) => {
      if (filePath(view) !== path) {
        new import_obsidian44.Notice("笔记已切换，请重新打开。");
        return false;
      }
      return this.commit(view, tree, () => tree.splitOutline(id, title), id, "");
    } };
  }
  transfer(view, entry) {
    if (this.transfers.running || this.transfers.needsRecovery) {
      new import_obsidian44.Notice("请先完成正在执行的操作或恢复上次转移。");
      return;
    }
    new TransferModal(this.app, view, entry, this.transfers, "copy", () => this.index.clear()).open();
  }
  async jumpSource(ref) {
    const snapshot = withReuse(await this.index.refresh());
    const { matches } = sourceMatches(snapshot.nodes, ref, "find");
    const [first, second] = matches;
    if (!first || snapshot.failed.length || second && identicalRange(first.entry.ref, second.entry.ref)) {
      this.lookupSource(ref, "find");
      return;
    }
    await this.openIndexed(first);
  }
  lookupSource(ref, mode) {
    const title = mode === "copy" ? "选择节点复制引用" : mode === "references" ? "选择节点查看引用" : "源码笔记";
    new IndexModal(this.app, title + " · " + ref.path + " · " + ref.sha.slice(0, 8), async () => {
      const snapshot = withReuse(await this.index.refresh());
      let { matches, historical } = sourceMatches(snapshot.nodes, ref, mode);
      if (mode !== "file" && !matches.some((n) => n.entry.kind === "function") && snapshot.nodes.some((n) => n.entry.ref.repo === ref.repo && n.entry.ref.path === ref.path && n.entry.ref.sha !== ref.sha)) {
        const symbol = await this.store.get(ref).then((lines) => enclosing(lines, ref)?.title, () => void 0);
        historical = sourceMatches(snapshot.nodes, ref, mode, symbol).historical;
      }
      const nodes = matches.map((node) => {
        const note2 = node.entry.lineNotes.get(ref.start);
        return note2 ? { ...node, entry: { ...node.entry, note: "L" + ref.start + " · " + note2 + "  " + node.entry.note } } : node;
      });
      for (const node of historical) nodes.push({ ...node, entry: { ...node.entry, title: "历史版本 · " + node.entry.title } });
      return { nodes, failed: snapshot.failed };
    }, async (choice2) => {
      const current = withReuse(await this.index.refresh()).nodes.find((n) => n.path === choice2.path && n.entry.id === choice2.entry.id && n.entry.ref.url === choice2.entry.ref.url);
      if (!current) throw Error("笔记已变化，请重新查找。");
      if (mode === "references") this.noteLinks(void 0, current);
      else if (mode === "copy") {
        await navigator.clipboard.writeText(blockLink(current.path, current.entry));
        new import_obsidian44.Notice("已复制节点引用");
      } else await this.openIndexed(current);
    }).open();
  }
  noteLinks(view, node) {
    new LinkReader(this.app, this.transfers, this.index, (n) => this.openIndexed(n, view), view, node).open();
  }
  async deep(view, entry) {
    if (entry.target) {
      await this.read(view, entry).follow(entry);
      return;
    }
    const name2 = /^([a-zA-Z_]\w*)(?:\(\))?$/.exec(entry.title)?.[1];
    const lines = await this.store.get(entry.ref).catch(() => []);
    const found = name2 ? localFunctions(lines, name2, entry.ref.path) : [];
    const ref = found.length === 1 ? fileRange(entry.ref, found[0].start, found[0].end) : void 0;
    const snapshot = await this.index.refresh(view);
    const definitions3 = snapshot.nodes.filter((n) => n.entry.kind === "function" && (ref ? identicalRange(n.entry.ref, ref) : n.entry.ref.repo === entry.ref.repo && n.entry.ref.sha === entry.ref.sha && n.entry.title === entry.title));
    const connect = (node) => {
      const tree = this.tree(view), n = tree.byId.get(entry.id);
      const target = filePath(view) === node.path ? "#^" + node.entry.id : this.index.target(node, filePath(view));
      if (node.duplicateId || !target || node.entry.kind !== "function" || !n || n.entry.kind !== "call" || n.entry.target || n.entry.ref.url !== entry.ref.url)
        throw Error("无法自动关联，请在调用点选择已有定义。");
      const parentId = n.parent?.entry.id || "";
      if (this.commit(view, tree, () => tree.edit(n, { ...n.entry, parentId, target }), entry.id, parentId, void 0, true))
        void this.openIndexed(node, view, this.reader).catch((e) => new import_obsidian44.Notice(String(e)));
    };
    if (definitions3.length) {
      new IndexModal(this.app, "关联并进入已有定义", async () => ({ ...snapshot, nodes: definitions3 }), async (choice2) => {
        connect(await this.archives.reuse(choice2));
      }, "", true).open();
      return;
    }
    if (!ref) new import_obsidian44.Notice("未找到唯一的同文件定义，请粘贴完整函数定义链接。");
    this.archiveOnly(void 0, { ref, title: entry.title, kind: "function" }, (node) => {
      try {
        connect(node);
      } catch (e) {
        new import_obsidian44.Notice(String(e));
      }
    });
  }
  async favorite(view, entry) {
    try {
      const path = filePath(view), snapshot = await this.index.refresh(view);
      const node = new ReferenceCatalog(this.app, snapshot.nodes, snapshot.failed).current({ path, entry });
      this.favorites.toggle(node);
    } catch (e) {
      new import_obsidian44.Notice(String(e));
    }
  }
  writeCandidates(view, source, detail) {
    const tree = this.tree(view), e = source.entry, node = tree.byId.get(e.id);
    if (!node || filePath(view) !== source.path || view.state.readOnly || !view.dom.isConnected || node.entry.kind !== "call" || node.entry.target || node.entry.detail !== e.detail || node.entry.ref.url !== e.ref.url) return false;
    const parentId = node.parent?.entry.id ?? "";
    return this.commit(view, tree, () => tree.edit(node, { ...node.entry, detail, parentId }), e.id, parentId, void 0, true);
  }
  relations(view, entry, inferred, selection) {
    const path = filePath(view), tree = this.tree(view), node = tree.byId.get(entry.id);
    if (!path || !node || entry.ref.url !== node.entry.ref.url || node.entry.detail !== entry.detail) {
      new import_obsidian44.Notice("请重新选择来源。");
      return;
    }
    const parentId = node.parent?.entry.id || "";
    if (typeof selection === "string") {
      const reader = this.reader;
      void this.index.refresh(view).then(async ({ nodes, failed, conflicts }) => {
        if (!this.unchanged(view, tree.text) || filePath(view) !== path || reader !== this.reader) return;
        const catalog = new ReferenceCatalog(this.app, nodes, failed, conflicts);
        const current = catalog.current({ path, entry });
        const row = relationIndex([current], catalog).find((r) => r.record.raw === selection);
        if (!row?.target || row.error) {
          new import_obsidian44.Notice(row?.error || "引用已变化，请重新选择。");
          this.relations(view, entry);
          return;
        }
        await this.openIndexed(row.target, view, reader);
      }).catch((e) => new import_obsidian44.Notice(String(e)));
      return;
    }
    new RelationModal(
      this.app,
      view,
      this.index,
      this.store,
      { path, entry },
      (detail) => filePath(view) === path && this.commit(view, tree, () => tree.edit(node, { ...node.entry, detail, parentId }), entry.id, parentId, void 0, true),
      (target, line) => line === void 0 ? this.openIndexed(target, view, this.reader) : this.visitAccess(view, entry, target, line),
      inferred,
      selection
    ).open();
  }
  async jumpToType(view, entry, reader, inferred) {
    const path = filePath(view), doc = view.state.doc, id = ++this.typeJumpId;
    const active = reader?.navigationGuard(), originalReader = this.reader;
    const current = () => id === this.typeJumpId && this.reader === originalReader && (!active || active()) && view.dom.isConnected && filePath(view) === path && view.state.doc === doc;
    try {
      const snapshot = await this.index.refresh(view);
      if (!current()) return;
      const result = await fieldTypeTargets(this.app, this.store, snapshot, { path, entry }, inferred);
      if (!current()) return;
      const { nodes, name: name2 } = result;
      const visit = async (target) => {
        if (!current()) throw Error("来源已变化，请重新点击字段类型。");
        const dest = await resolveIndexedNode(this.app, target.path, target.entry.id, view);
        if (!current()) return;
        if (dest.entry.ref.url !== target.entry.ref.url || dest.entry.unsafeMetadata || declaration(dest.entry)?.qualified !== declaration(target.entry)?.qualified)
          throw Error("类型定义已变化，请重新查找。");
        if (reader && reader.currentEntry().id !== entry.id) reader.focusField(entry);
        (reader || this.read(view, entry)).openDestination(dest);
      };
      if (result.local) {
        new ProofModal(this.app, this.store, result.local, "类型定义 · " + name2, "同一源码文件中的声明，尚未归档。").open();
      } else if (!result.search && !result.confirm && nodes.length === 1 && !snapshot.failed.length) {
        await visit(nodes[0]);
      } else if (!nodes.length) {
        new import_obsidian44.Notice(snapshot.failed.length ? "索引不完整，请检查笔记后重试。" : "未找到同仓库、同提交的类型定义，请先归档数据结构。");
      } else {
        const title = result.search ? "查找类型定义 · " + (name2 || entry.title) : "选择类型定义 · " + name2;
        const hint = result.confirm ? "已记录的关系与字段类型名称不同，请核对目标。" : result.search ? "未找到明确的定义。可修改搜索词，或先用「按源码归档」记录该版本的类型定义。" : "请核对定义所在的文件和行号。";
        new IndexModal(this.app, title, async () => ({ ...snapshot, nodes }), visit, result.search ? name2 : "", false, void 0, void 0, void 0, {
          header: (box) => box.createDiv({ cls: "co-parent-help", text: hint })
        }).open();
      }
    } catch (error) {
      if (current()) new import_obsidian44.Notice(error instanceof Error ? error.message : "无法打开类型定义。");
    }
  }
  async visitAccess(view, current, target, line, back) {
    const dest = await resolveIndexedNode(this.app, target.path, target.entry.id, view);
    if (target.entry.ref.url !== dest.entry.ref.url || target.entry.detail !== dest.entry.detail || declaration(target.entry)?.qualified !== declaration(dest.entry)?.qualified)
      throw Error("目标已变化，请重新查询。");
    const node = this.tree(dest.view).byId.get(dest.entry.id);
    let owner = dest.entry;
    for (let p = node.parent; p; p = p.parent) {
      if (contains(p.entry.ref, dest.entry.ref) && (p.entry.kind === "function" || declaration(p.entry)?.field === "")) {
        owner = p.entry;
        break;
      }
    }
    const reader = this.reader?.view === view ? this.reader : this.read(view, current);
    reader.openAccess({ view: dest.view, entry: owner }, dest.entry, line, back);
  }
  fieldAccess(view, entry, selection) {
    const path = filePath(view);
    if (!path) {
      new import_obsidian44.Notice("请先保存来源笔记。");
      return;
    }
    const current = this.tree(view).byId.get(entry.id)?.entry;
    if (!current || current.ref.url !== entry.ref.url || current.detail !== entry.detail) {
      new import_obsidian44.Notice("节点已变化，请重新选择。");
      return;
    }
    new FieldAccessModal(this.app, view, this.index, { entry: current, path }, {
      excerpt: (n) => {
        if (!this.basket.status(n).checked && !this.basket.toggle(n)) return;
        new import_obsidian44.Notice("已加入来源步骤 · " + n.entry.title + "，在专题注解中选择访问。");
      },
      create: (ref, done) => this.archiveOnly(void 0, { ref }, done),
      commit: (source, detail) => {
        const tree = this.tree(view), node = tree.byId.get(entry.id);
        if (filePath(view) !== path || !node || node.entry.ref.url !== source.entry.ref.url || node.entry.detail !== source.entry.detail) {
          new import_obsidian44.Notice("来源已变化，未覆盖原笔记。请重新打开关联窗口。");
          return false;
        }
        if (detail === node.entry.detail) return true;
        const parentId = node.parent?.entry.id || "";
        return this.commit(view, tree, () => tree.edit(node, { ...node.entry, detail, parentId }), entry.id, parentId, void 0, true);
      },
      visit: (target, line, back) => this.visitAccess(view, current, target, line, back)
    }, selection).open();
  }
  async promoteField(view, tree, entry, line, note2) {
    const ref = fileRange(entry.ref, line, line);
    const lines = await this.store.get(ref);
    if (!this.unchanged(view, tree.text)) return;
    const analysis = inspectArchive(tree.text, ref, lines, void 0, entry.id);
    const root = analysis.tree.byId.get(entry.id);
    if (!root || !contains(entry.ref, ref)) throw Error("请在结构体定义范围内选择字段。");
    const name2 = declaration(entry).name;
    analysis.structure = { name: name2, root: entry.ref };
    const belongs = (d) => !!d.field && d.root.url === entry.ref.url && d.name === name2;
    analysis.declarations = analysis.declarations.filter(belongs);
    analysis.stored = analysis.stored.filter(belongs);
    const save = (choice2) => {
      const draft = { ref, note: note2, title: "", detail: "", lineNotes: /* @__PURE__ */ new Map(), parentId: "" };
      const result = archiveEdit(analysis, draft, choice2);
      if (!result.changes.length) {
        new import_obsidian44.Notice("该字段已记录。");
        return true;
      }
      const lineNotes = new Map(entry.lineNotes);
      const changes = lineNotes.delete(line) ? [...analysis.tree.edit(root, { ...entry, lineNotes, parentId: root.parent?.entry.id || "" }), ...result.changes] : result.changes;
      return this.commit(view, tree, () => changes, result.entry.id, entry.id, void 0, true);
    };
    if (analysis.declarations.length === 1) save({});
    else new PromoteFieldModal(this.app, analysis, save, !!note2).open();
  }
  order(view, entry, request, root) {
    const tree = this.tree(view), n = tree.byId.get(entry.id);
    if (!n || n.entry.from !== entry.from || n.entry.ref.url !== entry.ref.url) {
      new import_obsidian44.Notice("节点已变化，请重新选择。");
      return;
    }
    try {
      switch (request.type) {
        case "edit":
          return this.edit(view, entry);
        case "transfer":
          return this.transfer(view, entry);
        case "splitOutline": {
          const issue = tree.splitOutlineIssue(n);
          if (issue) throw Error(issue);
          return new SplitOutlineModal(this.app, this.splitContext(view, tree), entry.id).open();
        }
        case "group":
          return new GroupModal(this.app, view, tree, n.entry).open();
        case "copyCard":
          return void copyCard({ path: filePath(view), entry: n.entry });
        case "copyLink":
          return void navigator.clipboard.writeText(blockLink(filePath(view), n.entry)).then(() => new import_obsidian44.Notice("已复制节点引用"), () => new import_obsidian44.Notice("无法访问剪贴板"));
        case "access":
          return this.fieldAccess(view, n.entry);
        case "incoming":
          return definitionNode(n.entry) ? this.references(view, n.entry) : this.noteLinks(view, { path: filePath(view), entry: n.entry });
        case "associate":
          return this.linkDefinition(view, n.entry);
        case "later": {
          const parentId = n.parent?.entry.id || "";
          this.commit(view, tree, () => tree.edit(n, { ...n.entry, parentId, status: "todo" }), entry.id, parentId);
          return;
        }
        case "field":
        case "promote": {
          const line = request.line, lineNotes = new Map(n.entry.lineNotes), note2 = lineNotes.get(line);
          if (note2 !== entry.lineNotes.get(line) || !note2 && request.type === "promote") throw Error("批注已变化。");
          if (declaration(n.entry)?.field === "")
            return void this.promoteField(view, tree, n.entry, line, note2 || "").catch((e) => new import_obsidian44.Notice(String(e)));
          if (request.type === "field" || !note2) throw Error("请选择结构体中的字段声明。");
          lineNotes.delete(line);
          const id = freshId(tree.byId);
          const value = { title: "L" + line, ref: fileRange(n.entry.ref, line, line), kind: "block", lineNotes: /* @__PURE__ */ new Map(), note: note2, detail: "", parentId: entry.id };
          this.commit(view, tree, () => [
            ...tree.edit(n, { ...n.entry, lineNotes, parentId: n.parent?.entry.id || "" }),
            ...tree.add(value, id, view.state.doc.lineAt(n.entry.from), n)
          ], id, entry.id);
          return;
        }
        case "chooseBefore":
          return this.edit(view, entry, { at: "before" });
        case "chooseAfter":
          return this.edit(view, entry, { at: "after" });
        case "sort": {
          const changes = tree.sortChildren(n);
          if (!changes.length || this.commit(view, tree, () => changes, entry.id, n.parent?.entry.id || "", void 0, true)) {
            this.orders.manual(view, entry.id, false);
            new import_obsidian44.Notice("子节点已按源码行号整理，后续按行号插入。");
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
      window.setTimeout(() => host.querySelector('.co-grip[data-order-id="' + entry.id + '"]')?.focus({ preventScroll: true }), 0);
    } catch (err) {
      new import_obsidian44.Notice(err instanceof Error ? err.message : "调整顺序失败");
    }
  }
  edit(view, entry, placement) {
    const tree = this.tree(view);
    const n = tree.byId.get(entry.id);
    if (!n || n.entry.from !== entry.from) {
      new import_obsidian44.Notice("节点已变化，请重新打开");
      return;
    }
    const { ref, title, note: note2, detail, id, lineNotes, style, kind, target, status } = n.entry;
    const d = declaration(n.entry);
    const editor = proseEditor(detail);
    const existingFields = d && !d.field ? tree.nodes.filter((child) => child.parent === n).flatMap((child) => declaration(child.entry)?.field || []) : void 0;
    const identity3 = d ? { name: d.name, field: d.field || void 0, ref, root: d.field && n.parent ? n.parent.entry.ref : ref } : void 0;
    new OutlineModal(
      this.app,
      this.store,
      { ref, title, note: note2, detail: editor.prose, lineNotes, style, kind, target, status, declaration: identity3, existingFields, fieldType: n.entry.fieldType, placement, parentId: n.parent?.entry.id || "" },
      true,
      tree.parents(n),
      (value) => this.placed(view, value, this.commit(view, tree, () => tree.edit(n, { ...value, detail: editor.merge(value.detail) }), id, value.parentId, void 0, false, void 0, value)),
      () => {
        if (this.unchanged(view, tree.text)) this.remove(view, entry);
      },
      false,
      tree.nodes.slice(n.index + 1, n.index + n.count + 1).map((child) => child.entry)
    ).openFor(view);
  }
  remove(view, entry) {
    const tree = this.tree(view);
    const n = tree.byId.get(entry.id);
    if (!n || n.entry.from !== entry.from) {
      new import_obsidian44.Notice("节点已变化，请重新打开");
      return;
    }
    const path = filePath(view);
    const preview = async () => {
      const snap = await this.index.refresh(view);
      return (all) => {
        const ids2 = new Set(tree.nodes.slice(n.index, n.index + 1 + (all ? n.count : 0)).map((m) => m.entry.id));
        const hits = (snap.links || []).filter((l) => l.path === path && ids2.has(l.id) && !(l.source === path && l.from >= n.entry.from && l.from <= (all ? n.end : n.entry.to)));
        const result = [hits.length ? "将影响 " + hits.length + " 处引用，其中 " + hits.filter((l) => l.kind === "调用点").length + " 处调用。" : "未发现其他引用。"];
        if (snap.failed.length) result.unshift("检查不完整，读取失败 · " + snap.failed.join("、"));
        for (const l of hits) result.push(l.source + " · L" + l.line + " · " + l.kind + " · " + l.id);
        return result;
      };
    };
    const notes2 = tree.nodes.slice(n.index, n.index + n.count + 1).reduce((sum, node) => sum + node.entry.lineNotes.size, 0);
    new DeleteModal(this.app, n.entry.title, n.count, (subtree) => {
      if (filePath(view) !== path) {
        new import_obsidian44.Notice("笔记已切换，请重新打开。");
        return false;
      }
      return this.commit(view, tree, () => tree.remove(n, subtree), entry.id, "", subtree ? "subtree" : "only");
    }, n.entry.lineNotes.size, notes2, this.app.vault ? preview : void 0, () => this.noteRevision).open();
  }
  renameOutline(entry, view, title) {
    const tree = this.tree(view);
    const n = tree.byId.get(entry.id);
    if (!n || n.entry.from !== entry.from || n.block !== entry.id) {
      new import_obsidian44.Notice("大纲已变化，请重新选择。");
      return;
    }
    new OutlineTitleModal(
      this.app,
      title,
      (next) => this.commit(view, tree, () => tree.renameOutline(n, next), entry.id, "", void 0, true)
    ).open();
  }
  archiveOnly(view, initial = {}, after) {
    const ctx = this.archiveContext(view, true, after);
    new OutlineModal(this.app, this.store, initial, false, [], () => false, void 0, true, [], false, void 0, ctx).openFor(view);
  }
  archiveContext(view, only = false, after) {
    const doc = view?.state.doc, pos = view?.state.selection.main.head ?? 0;
    const line = doc?.lineAt(pos), path = view ? filePath(view) : "";
    const source = view && line && !view.state.readOnly && !line.text.trim() && view.state.selection.main.empty && view.state.selection.ranges.length === 1 && inProse(doc.toString(), pos) ? view : void 0;
    const selection = source?.state.selection;
    return { service: this.archives, source, only, done: (node, link, again, reopen) => {
      const open = () => void this.openIndexed(node, view).catch((e) => new import_obsidian44.Notice(String(e)));
      let failed = false;
      if (view && view.dom.isConnected && filePath(view) === node.path) {
        const n = this.tree(view).byId.get(node.entry.id);
        if (n) {
          const ids2 = [n.entry.id];
          for (let parent = n.parent; parent; parent = parent.parent) ids2.push(parent.entry.id);
          view.dispatch({ effects: [revealParents.of(ids2), import_view3.EditorView.scrollIntoView(n.entry.from, { y: "nearest" })] });
        }
      }
      if (link && source && node.path !== path) {
        try {
          const workspace = this.app.workspace;
          const active = workspace.getActiveViewOfType(import_obsidian44.MarkdownView)?.editor?.cm;
          if (active !== source && workspace.activeLeaf?.view.getViewType() !== EDITOR_VIEW || !selection || !source.state.selection.eq(selection) || !source.dom.isConnected || source.state.doc !== doc || source.state.readOnly || filePath(source) !== path)
            throw Error("原笔记已变化");
          const resolved = this.app.metadataCache.getFirstLinkpathDest(node.path.replace(/\.md$/, ""), path);
          if (!resolved || resolved.path !== node.path) throw Error("尚无法确认引用目标");
          const insert = blockLink(node.path, node.entry) + (again ? "\n" : "");
          verifyLinkInsert(doc.toString(), pos, insert);
          source.dispatch({ changes: { from: pos, insert }, selection: { anchor: pos + insert.length }, annotations: import_commands10.isolateHistory.of("full") });
        } catch {
          failed = true;
        }
      }
      archiveNotice(node, open, failed ? () => void retryLink(this.app, node).catch((e) => new import_obsidian44.Notice(String(e))) : void 0);
      if (reopen && !after) open();
      after?.(node);
      if (again && !failed) window.setTimeout(() => this.archiveOnly(source), 0);
    } };
  }
  add(view, after, pastedUrl, preferredParent, separate = false) {
    const tree = this.tree(view);
    const line = view.state.doc.lineAt(view.state.selection.main.head);
    if (!after && literalLines(tree.text).has(line.number - 1)) {
      new import_obsidian44.Notice("请在代码块或属性之外插入源码");
      return;
    }
    const marker = !after && tree.blocked(line.from);
    const first = separate && marker && marker.supported ? marker.first : void 0;
    if (marker && first === void 0) {
      new import_obsidian44.Notice("此处是格式标记或不支持的格式，已禁止插件写入。请在大纲外添加源码。");
      return;
    }
    const target = after ? tree.byId.get(after.id) : !pastedUrl ? tree.nodes.find((n) => n.entry.from === first || n.entry.from <= line.from && n.entry.to >= line.from) : void 0;
    if (after && target?.entry.from !== after.from) {
      new import_obsidian44.Notice("节点已变化，请重新添加");
      return;
    }
    const ref = pastedUrl ? parseRef(pastedUrl) : null;
    const parentId = preferredParent ?? target?.entry.id ?? "";
    const previous = !line.text.trim() ? tree.nodes.find((n) => n.end + 1 === line.from) : void 0;
    const nextBlock = tree.nodes.find((n) => n.entry.from === line.to + 1);
    if (!target && previous && nextBlock && previous.block !== nextBlock.block) separate = true;
    const block = target?.block ?? previous?.block ?? nextBlock?.block;
    new OutlineModal(
      this.app,
      this.store,
      { ref: ref || void 0, parentId },
      false,
      separate || !block ? [] : tree.parents(void 0, block),
      (value, again) => {
        const id = freshId(tree.byId);
        if (!this.placed(view, value, this.commit(view, tree, () => tree.add(value, id, line, target, separate), id, value.parentId, void 0, false, void 0, value))) return false;
        if (again) {
          const next = this.tree(view).byId.get(id);
          window.setTimeout(() => {
            if (next && view.dom.isConnected) this.add(view, next.entry, void 0, value.parentId);
          }, 0);
        }
        return true;
      },
      void 0,
      separate || !block,
      [],
      false,
      (ref2) => this.duplicates(view, ref2),
      !after && preferredParent === void 0 ? this.archiveContext(view) : void 0,
      separate && preferredParent === "" && tree.nodes.length ? this.splitContext(view, tree) : void 0
    ).openFor(view);
  }
};
/*!
# License information

## Contribution License Agreement

If you contribute code to this project, you are implicitly allowing your code
to be distributed under the MIT license. You are also implicitly verifying that
all code is your original work. `</legalese>`

## Marked

Copyright (c) 2018+, MarkedJS (https://github.com/markedjs/)
Copyright (c) 2011-2018, Christopher Jeffrey (https://github.com/chjj/)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.

## Markdown

Copyright © 2004, John Gruber
http://daringfireball.net/
All rights reserved.

Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:

* Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.
* Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution.
* Neither the name “Markdown” nor the names of its contributors may be used to endorse or promote products derived from this software without specific prior written permission.

This software is provided by the copyright holders and contributors “as is” and any express or implied warranties, including, but not limited to, the implied warranties of merchantability and fitness for a particular purpose are disclaimed. In no event shall the copyright owner or contributors be liable for any direct, indirect, incidental, special, exemplary, or consequential damages (including, but not limited to, procurement of substitute goods or services; loss of use, data, or profits; or business interruption) however caused and on any theory of liability, whether in contract, strict liability, or tort (including negligence or otherwise) arising in any way out of the use of this software, even if advised of the possibility of such damage.

*/
