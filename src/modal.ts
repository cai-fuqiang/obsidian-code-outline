import { Modal, Notice, App } from "obsidian";
import { parseRef, Ref, SourceStore } from "./source";
import { renderPreview } from "./preview";

export type FormValue = { ref: Ref; title: string; note: string; detail: string; relation: "sibling" | "child" };

export class OutlineModal extends Modal {
  private disposePreview?: () => void;
  private timer?: ReturnType<typeof setTimeout>;
  private alive = false;
  private manualTitle = false;
  private previewUrl = "";
  constructor(app: App, private store: SourceStore, private initial: Partial<FormValue>,
    private editing: boolean, private hasParent: boolean,
    private saveValue: (value: FormValue, again: boolean) => boolean) {
    super(app);
  }

  onOpen(): void {
    this.alive = true;
    const root = this.contentEl;
    root.empty();
    root.addClass("co-modal");
    root.createEl("h2", { text: this.editing ? "编辑源码注释" : "添加源码" });
    const form = root.createEl("form");
    const field = (label: string) => {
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
    let relation: HTMLSelectElement | undefined;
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
      this.disposePreview = undefined;
      this.previewUrl = ref?.url || "";
      preview.empty();
      if (!this.manualTitle) title.value = "";
      if (!ref) return;
      const current = ref.url;
      this.disposePreview = renderPreview(preview, ref, this.store, suggestion => {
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
    title.addEventListener("input", () => { this.manualTitle = true; });
    const actions = form.createDiv({ cls: "co-form-actions" });
    const cancel = actions.createEl("button", { text: "取消", type: "button" });
    cancel.onclick = () => this.close();
    if (!this.editing) {
      const next = actions.createEl("button", { text: "保存并继续", type: "button" });
      next.onclick = () => submit(true);
    }
    actions.createEl("button", { text: "保存", type: "submit", cls: "mod-cta" });
    const submit = (again: boolean) => {
      const ref = parseRef(url.value.trim());
      if (!ref) { new Notice("请输入包含完整提交 SHA 和行号的 GitHub 链接"); url.focus(); return; }
      if (this.previewUrl !== ref.url) updatePreview();
      if (!title.value.trim()) { new Notice("请填写标题"); title.focus(); return; }
      if (/\^co-[\w-]+\s*$/.test(note.value) || /\^[\w-]+\s*$/m.test(detail.value) || /^\s*\[[ xX-]\]\s/m.test(detail.value)) {
        new Notice("请将任务和独立块 ID 放在节点注释之外"); return;
      }
      const value: FormValue = { ref, title: title.value.trim(), note: note.value.trim(),
        detail: detail.value.split(/\r?\n/).map(s => s.trim()).filter(Boolean).join("\n"),
        relation: relation?.value === "child" ? "child" : "sibling" };
      if (this.saveValue(value, again)) this.close();
    };
    form.addEventListener("submit", event => { event.preventDefault(); submit(false); });
    updatePreview();
    if (url.value) note.focus(); else url.focus();

  }

  onClose(): void {
    this.alive = false;
    if (this.timer) clearTimeout(this.timer);
    this.disposePreview?.();
    this.contentEl.empty();
  }
}
