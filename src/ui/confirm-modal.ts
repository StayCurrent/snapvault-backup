import { App, Modal, Notice } from "obsidian";
import { describeError } from "../core/errors";
import { localizeDom, localizeText } from "../i18n";

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  toggles?: ConfirmToggle[];
  onConfirm: () => Promise<void> | void;
}

export interface ConfirmToggle {
  label: string;
  description?: string;
  checked?: boolean;
  onChange?: (checked: boolean) => void;
}

export class ConfirmModal extends Modal {
  constructor(app: App, private readonly options: ConfirmOptions) {
    super(app);
  }

  onOpen(): void {
    this.titleEl.setText(this.options.title);
    this.contentEl.addClass("snapvault-confirm-modal");
    for (const paragraph of this.options.message.split("\n")) {
      this.contentEl.createEl("p", { text: paragraph });
    }
    for (const toggle of this.options.toggles ?? []) {
      const option = this.contentEl.createEl("label", { cls: "snapvault-confirm-option" });
      const input = option.createEl("input", { type: "checkbox" });
      input.checked = toggle.checked ?? false;
      input.addEventListener("change", () => toggle.onChange?.(input.checked));
      const copy = option.createDiv({ cls: "snapvault-confirm-option-copy" });
      copy.createDiv({ cls: "snapvault-confirm-option-label", text: toggle.label });
      if (toggle.description) {
        copy.createDiv({ cls: "snapvault-confirm-option-description", text: toggle.description });
      }
    }
    const buttons = this.contentEl.createDiv({ cls: "snapvault-modal-buttons" });
    const cancel = buttons.createEl("button", { text: "取消", cls: "snapvault-btn is-ghost" });
    const confirm = buttons.createEl("button", {
      text: this.options.confirmLabel,
      cls: this.options.danger ? "snapvault-btn is-danger-filled" : "snapvault-btn is-primary",
    });
    cancel.addEventListener("click", () => this.close());
    confirm.addEventListener("click", () => {
      void (async () => {
        cancel.disabled = true;
        confirm.disabled = true;
        try {
          await this.options.onConfirm();
          this.close();
        } catch (error) {
          new Notice(`SnapVault: ${localizeText(describeError(error))}`, 10000);
          cancel.disabled = false;
          confirm.disabled = false;
        }
      })();
    });
    localizeDom(this.contentEl);
    localizeDom(this.titleEl);
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
