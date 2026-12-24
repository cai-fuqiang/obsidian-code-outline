import * as obsidian from "obsidian";
import { Ref, SourceStore, snippet, suggestTitle } from "./source";

type PrismLike = {
  languages: Record<string, unknown>;
  tokenize: (text: string, grammar: unknown) => unknown[];
};

function language(path: string): string {
  const ext = path.split(".").pop()?.toLowerCase() || "";
  const names: Record<string, string> = { h: "c", cc: "cpp", cxx: "cpp", hpp: "cpp", rs: "rust", js: "javascript", ts: "typescript", py: "python", sh: "bash", yml: "yaml", md: "markdown" };
  return names[ext] || ext;
}

function appendTokens(parent: HTMLElement, tokens: unknown[]): void {
  for (const token of tokens) {
    if (typeof token === "string") {
      parent.appendChild(document.createTextNode(token));
    } else if (token && typeof token === "object") {
      const t = token as { type?: string; alias?: string | string[]; content?: unknown };
      const span = document.createElement("span");
      span.className = ["token", t.type || "", ...(Array.isArray(t.alias) ? t.alias : t.alias ? [t.alias] : [])].join(" ");
      appendTokens(span, Array.isArray(t.content) ? t.content : [t.content]);
      parent.appendChild(span);
    }
  }
}

export function renderPreview(host: HTMLElement, ref: Ref, store: SourceStore, onTitle?: (title: string) => void, onEdit?: () => void): () => void {
  const root = document.createElement("div");
  root.className = "co-preview";
  host.appendChild(root);
  let alive = true;
  let lines: string[] = [];
  let before = 0, after = 0;
  let prism: PrismLike | null = null;
  let revision = 0;
  let contextOpen = false;

  const button = (parent: HTMLElement, label: string, action: () => void) => {
    const el = document.createElement("button");
    el.type = "button";
    el.className = "co-preview-button";
    el.textContent = label;
    el.addEventListener("click", action);
    parent.appendChild(el);
    return el;
  };

  function render(): void {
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
    const iconButton = (icon: string, label: string, action: () => void) => {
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
      if (!navigator.clipboard) { status.textContent = "无法访问剪贴板"; return; }
      void navigator.clipboard.writeText(text).then(() => { status.textContent = "已复制"; }, () => { status.textContent = "复制失败"; });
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
    button(context, "上方 +", () => { before = Math.min(ref.start - 1, before + 10); render(); }).disabled = before >= ref.start - 1;
    button(context, "上方 −", () => { before = Math.max(0, before - 10); render(); }).disabled = before === 0;
    button(context, "下方 +", () => { after = Math.min(lines.length - ref.end, after + 10); render(); }).disabled = after >= lines.length - ref.end;
    button(context, "下方 −", () => { after = Math.max(0, after - 10); render(); }).disabled = after === 0;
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
    // Tokenize the selected window once, preserving tokens across newlines.
    const fragments: HTMLElement[] = [];
    if (prism && grammar) {
      try {
        const tokenRoot = document.createElement("span");
        appendTokens(tokenRoot, prism.tokenize(lines.slice(first-1,last).join("\n"), grammar));
        let cell = document.createElement("code");
        fragments.push(cell);
        const visit = (node: Node, classes: string[]) => {
          if (node.nodeType === 3) {
            (node.nodeValue || "").split("\n").forEach((part,i) => {
              if (i) {cell = document.createElement("code"); fragments.push(cell);}
              if (!part) return;
              if (!classes.length) {cell.append(part); return;}
              const span = document.createElement("span");
              span.className = classes.join(" ");
              span.textContent = part;
              cell.append(span);
            });
          } else {
            const cls = (node as HTMLElement).className;
            node.childNodes.forEach(child => visit(child, cls ? classes.concat(cls) : classes));
          }
        };
        visit(tokenRoot, []);
      } catch { fragments.length = 0; }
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
      if (text.textContent !== lines[n-1]) text.textContent = lines[n-1];
      row.append(number, text);
      code.appendChild(row);
    }
  }

  async function load(): Promise<void> {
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
      const loadPrism = (obsidian as unknown as { loadPrism?: () => Promise<PrismLike> }).loadPrism;
      if (loadPrism) {
        try {
          prism = await loadPrism();
          if (alive && revision === current) render();
        } catch { /* Plain text remains available. */ }
      }
    } catch (error) {
      if (!alive || revision !== current) return;
      root.replaceChildren();
      message.textContent = error instanceof Error ? error.message : "源码加载失败";
      root.appendChild(message);
      button(root, "重试", () => { void load(); });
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
  return () => { alive = false; revision++; root.remove(); };
}
