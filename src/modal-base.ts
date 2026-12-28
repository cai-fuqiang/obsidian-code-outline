import {App, Modal} from "obsidian";

export class CodeOutlineModal extends Modal {
  constructor(app:App, variant:"default"|"reader"|"version"|"delete"|"title"|"status"="default") {
    super(app);
    this.modalEl.addClass("co-dialog", "co-dialog-"+variant);
  }
}
