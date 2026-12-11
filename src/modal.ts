import { App, Modal, Notice, setIcon } from "obsidian";
import { plan, type Group, type Move, type Plan, type PlanInput, type Stat } from "./plan.ts";
import type HeapSort from "./main.ts";

const MB = 1024 * 1024;
export const fmtSize = (n: number) =>
	n >= 1024 * MB ? `${(n / 1024 / MB).toFixed(1)} GB` : n >= MB ? `${(n / MB).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;

const label = (key: string) =>
	key === "shared" ? "Used by several folders" : key === "unused" ? "Not linked" : key.slice(5) || "Vault root";

const typeIcon = (name: string) => {
	const ext = name.slice(name.lastIndexOf(".") + 1).toLowerCase();
	if (/^(png|jpe?g|webp|gif|svg|avif|bmp)$/.test(ext)) return "image";
	if (/^(mp4|webm|mov|mkv)$/.test(ext)) return "film";
	if (/^(m4a|mp3|wav|ogg|flac)$/.test(ext)) return "audio-lines";
	if (/^(xlsx?|csv)$/.test(ext)) return "sheet";
	if (ext === "pdf") return "file-text";
	return "file";
};

export class ReportModal extends Modal {
	private input?: PlanInput;
	private p?: Plan;
	private pins: Record<string, string>;
	private skip = new Set<string>();
	private open_ = new Set<string>();
	private filter = "";
	private busy = false;
	private bodyEl!: HTMLElement;
	private statsEl!: HTMLElement;
	private goBtn!: HTMLButtonElement;

	constructor(app: App, private plugin: HeapSort) {
		super(app);
		this.pins = { ...plugin.settings.pins };
	}

	async onOpen() {
		const { contentEl, modalEl } = this;
		modalEl.addClass("hs-modal");
		this.setTitle("Attachment heap");

		const top = contentEl.createDiv("hs-top");
		const mode = top.createDiv({ cls: "hs-seg", attr: { role: "radiogroup", "aria-label": "Layout" } });
		for (const [v, text] of [["central", "Central"], ["beside", "Beside the note"]] as const) {
			const b = mode.createEl("button", { text, attr: { role: "radio" } });
			const sync = () => { b.toggleClass("is-active", this.plugin.settings.mode === v); b.setAttr("aria-checked", String(this.plugin.settings.mode === v)); };
			sync();
			b.onclick = async () => {
				this.plugin.settings.mode = v;
				await this.plugin.save();
				mode.querySelectorAll("button").forEach(x => { x.toggleClass("is-active", x === b); x.setAttr("aria-checked", String(x === b)); });
				this.replan();
			};
		}
		const search = top.createEl("input", { type: "search", cls: "hs-search", attr: { placeholder: "Find a file", "aria-label": "Find a file" } });
		search.oninput = () => { this.filter = search.value.trim().toLowerCase(); this.render(); };

		if (!this.plugin.linkUpdatesOn())
			contentEl.createDiv({ cls: "hs-warn", text: "Link updating is off (Settings → Files and links). Full-path links won't follow moved files." });

		this.statsEl = contentEl.createDiv("hs-stats");
		this.bodyEl = contentEl.createDiv("hs-body");
		this.bodyEl.setText("Reading the vault…");

		const foot = contentEl.createDiv("hs-foot");
		foot.createEl("button", { text: "Close" }).onclick = () => this.close();
		this.goBtn = foot.createEl("button", { cls: "mod-cta" });
		this.goBtn.onclick = () => void this.go();

		this.input = await this.plugin.input();
		this.replan();
		search.focus();
	}

	private replan() {
		if (!this.input) return;
		const s = this.plugin.settings;
		this.p = plan({ ...this.input, mode: s.mode, folders: s.folders, pins: this.pins });
		this.render();
	}

	private toMove(): Move[] {
		return this.p ? this.p.groups.flatMap(g => g.moves).filter(m => m.status === "move" && !this.skip.has(m.path)) : [];
	}

	private render() {
		const p = this.p;
		if (!p) return;
		this.renderStats(p);
		const body = this.bodyEl;
		body.empty();
		let shown = 0;
		for (const g of p.groups) {
			const rows = g.moves.filter(m => (this.filter ? m.name.toLowerCase().includes(this.filter) : m.status !== "in-place"));
			if (!rows.length && (this.filter || !g.moves.length)) continue;
			shown += rows.length;
			this.renderGroup(body, g, rows);
		}
		if (!shown) body.createDiv({ cls: "hs-empty", text: this.filter ? "No file matches." : "Everything is in place." });

		const moving = this.toMove();
		this.goBtn.disabled = this.busy || !moving.length;
		this.goBtn.setText(this.busy ? "Moving…" : `Move ${moving.length} files`);
	}

	private renderStats(p: Plan) {
		const el = this.statsEl;
		el.empty();
		const tile = (title: string, s: Stat, tone = "") => {
			const t = el.createDiv({ cls: `hs-tile ${tone}` });
			t.createDiv({ cls: "hs-num", text: String(s.count) });
			t.createDiv({ cls: "hs-cap", text: s.size ? `${title} · ${fmtSize(s.size)}` : title });
		};
		tile("To move", p.stats.move, "is-main");
		tile("In place", p.stats.inPlace);
		tile("Several folders", p.stats.shared);
		tile("Not linked", p.stats.unused);
		if (p.stats.conflict.count) tile("Name taken", p.stats.conflict, "is-bad");
		if (p.stats.kept.count) tile("On a canvas", p.stats.kept);
	}

	private renderGroup(parent: HTMLElement, g: Group, rows: Move[]) {
		const isOpen = !!this.filter || this.open_.has(g.key);
		const sec = parent.createDiv({ cls: "hs-group" });
		sec.ondragover = e => { e.preventDefault(); sec.addClass("is-drop"); };
		sec.ondragleave = e => { if (!sec.contains(e.relatedTarget as Node)) sec.removeClass("is-drop"); };
		sec.ondrop = e => {
			e.preventDefault();
			sec.removeClass("is-drop");
			const path = e.dataTransfer?.getData("text/plain");
			if (path) this.assign(path, g.key);
		};

		const head = sec.createDiv("hs-ghead");
		const tog = head.createEl("button", { cls: "hs-tog clickable-icon", attr: { "aria-expanded": String(isOpen), "aria-label": `${isOpen ? "Collapse" : "Expand"} ${label(g.key)}` } });
		setIcon(tog, isOpen ? "chevron-down" : "chevron-right");
		tog.onclick = () => { if (this.open_.has(g.key)) this.open_.delete(g.key); else this.open_.add(g.key); this.render(); };
		const name = head.createDiv({ cls: "hs-gname" });
		setIcon(name.createSpan("hs-gicon"), g.key === "unused" ? "unlink" : g.key === "shared" ? "share-2" : "folder");
		name.createSpan({ text: label(g.key) });
		const moving = g.moves.filter(m => m.status === "move");
		head.createSpan({ cls: "hs-gcount", text: `${moving.length}/${g.moves.length} · ${fmtSize(moving.reduce((a, m) => a + m.size, 0))}` });

		const dest = head.createDiv("hs-dest");
		setIcon(dest.createSpan("hs-arrow"), "arrow-right");
		const inp = dest.createEl("input", { type: "text", value: g.folder, attr: { "aria-label": `Folder for ${label(g.key)}`, spellcheck: "false" } });
		inp.onchange = async () => {
			const v = inp.value.trim();
			if (v) this.plugin.settings.folders[g.key] = v; else delete this.plugin.settings.folders[g.key];
			await this.plugin.save();
			this.replan();
		};

		if (!isOpen) return;
		const list = sec.createDiv({ cls: "hs-rows", attr: { role: "list" } });
		const groups = this.p?.groups ?? [];
		for (const m of rows) {
			const r = list.createDiv({ cls: `hs-row is-${m.status}`, attr: { role: "listitem", draggable: String(m.status !== "kept") } });
			r.ondragstart = e => { e.dataTransfer?.setData("text/plain", m.path); r.addClass("is-dragging"); };
			r.ondragend = () => r.removeClass("is-dragging");

			const cb = r.createEl("input", { type: "checkbox", attr: { "aria-label": `Move ${m.name}` } });
			cb.checked = m.status === "move" && !this.skip.has(m.path);
			cb.disabled = m.status !== "move";
			cb.onchange = () => { if (cb.checked) this.skip.delete(m.path); else this.skip.add(m.path); this.render(); };

			setIcon(r.createSpan("hs-ticon"), typeIcon(m.name));
			const nm = r.createEl("a", { cls: "hs-name", text: m.name, attr: { title: m.path, href: "#" } });
			nm.onclick = e => { e.preventDefault(); void this.app.workspace.openLinkText(m.path, "", "tab"); };
			const owner = m.owners[0];
			r.createSpan({ cls: "hs-owner", text: owner ? owner.slice(owner.lastIndexOf("/") + 1).replace(/\.md$/, "") + (m.owners.length > 1 ? ` +${m.owners.length - 1}` : "") : "—", attr: { title: m.owners.join("\n") } });
			r.createSpan({ cls: "hs-size", text: fmtSize(m.size) });
			if (m.status !== "move") r.createSpan({ cls: "hs-chip", text: m.status === "in-place" ? "In place" : m.status === "kept" ? "Canvas" : "Name taken" });

			if (m.status === "kept") continue;
			const sel = r.createEl("select", { cls: "dropdown hs-sel", attr: { "aria-label": `Group for ${m.name}` } });
			for (const o of groups) sel.createEl("option", { value: o.key, text: label(o.key) });
			if (!groups.some(o => o.key === "unused")) sel.createEl("option", { value: "unused", text: label("unused") });
			if (!groups.some(o => o.key === "shared")) sel.createEl("option", { value: "shared", text: label("shared") });
			sel.value = g.key;
			sel.onchange = () => this.assign(m.path, sel.value);
		}
	}

	private assign(path: string, key: string) {
		this.pins[path] = key;
		this.open_.add(key);
		this.replan();
	}

	private async go() {
		if (!this.p || this.busy) return;
		this.busy = true;
		this.render();
		// Pins become settings only when the user commits to a run.
		Object.assign(this.plugin.settings.pins, this.pins);
		const { moved, skipped } = await this.plugin.run(this.p, this.skip);
		this.busy = false;
		new Notice(`Moved ${moved} files${skipped ? `, skipped ${skipped}` : ""}. Undo: "heap-sort: Undo last sort".`);
		this.input = await this.plugin.input();
		this.pins = { ...this.plugin.settings.pins };
		this.skip.clear();
		this.replan();
	}

	onClose() { this.contentEl.empty(); }
}
