import { Modal, TFile, setIcon, type App } from "obsidian";
import { ICONS, fmtSize, kind, step } from "./kind.ts";

/** Quick look at one file of a group: the file itself, its size and folder, ← → for the others. */
export class PreviewModal extends Modal {
	constructor(app: App, private paths: string[], private i: number) { super(app); }

	onOpen() {
		this.modalEl.addClass("hs-preview");
		this.scope.register([], "ArrowLeft", () => { this.go(-1); return false; });
		this.scope.register([], "ArrowRight", () => { this.go(1); return false; });
		this.show();
	}

	onClose() { this.contentEl.empty(); } // stops a playing video or audio

	private go(d: number) {
		this.i = step(this.i, d, this.paths.length);
		this.show();
	}

	private show() {
		const { contentEl } = this;
		contentEl.empty();
		const path = this.paths[this.i];
		const f = this.app.vault.getAbstractFileByPath(path);
		this.setTitle(path.slice(path.lastIndexOf("/") + 1));

		const stage = contentEl.createDiv("hs-stage");
		const k = kind(path);
		const none = (text: string) => {
			stage.empty();
			const box = stage.createDiv("hs-none");
			setIcon(box.createDiv("hs-none-icon"), ICONS[k]);
			box.createDiv({ text });
		};
		if (!(f instanceof TFile)) none("This file is gone.");
		else {
			const src = this.app.vault.getResourcePath(f);
			// A file that can't be decoded (or a cloud placeholder that isn't downloaded) gets the same box, not a broken image.
			const media = k === "image" ? stage.createEl("img", { attr: { src, alt: f.name } })
				: k === "video" ? stage.createEl("video", { attr: { src, controls: "", preload: "metadata" } })
				: k === "audio" ? stage.createEl("audio", { attr: { src, controls: "" } })
				: undefined;
			if (media) media.onerror = () => none("Can't show this file.");
			else if (k === "pdf") stage.createEl("iframe", { attr: { src, title: f.name } });
			else none("No preview for this kind of file.");
		}

		const bar = contentEl.createDiv("hs-pbar");
		const many = this.paths.length > 1;
		const nav = (icon: string, label: string, d: number) => {
			const b = bar.createEl("button", { cls: "clickable-icon", attr: { "aria-label": label } });
			setIcon(b, icon);
			b.onclick = () => this.go(d);
		};
		if (many) nav("chevron-left", "Previous file", -1);
		const dir = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "/";
		bar.createSpan({ cls: "hs-pinfo", text: [many ? `${this.i + 1} of ${this.paths.length}` : "", f instanceof TFile ? fmtSize(f.stat.size) : "", dir].filter(Boolean).join(" · ") });
		if (many) nav("chevron-right", "Next file", 1);
		const open = bar.createEl("button", { text: "Open" });
		open.onclick = () => { void this.app.workspace.openLinkText(path, "", "tab"); this.close(); };
	}
}
