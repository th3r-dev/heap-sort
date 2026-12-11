import { App, Menu, Modal, Notice, setIcon } from "obsidian";
import { plan, type Group, type Move, type Plan, type PlanInput } from "./plan.ts";
import type HeapSort from "./main.ts";
import { ICON, brandLinks } from "./brand.ts";

const MB = 1024 * 1024;
const files = (n: number) => `${n} ${n === 1 ? "file" : "files"}`;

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
	private progressEl!: HTMLElement;

	constructor(app: App, private plugin: HeapSort) {
		super(app);
		this.pins = { ...plugin.settings.pins };
	}

	async onOpen() {
		const { contentEl, modalEl } = this;
		modalEl.addClass("hs-modal");
		this.setTitle("Attachment heap");
		setIcon(this.titleEl.createSpan({ cls: "hs-logo", prepend: true }), ICON);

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
		// The layout decides every destination, so it comes first; search fills the rest of the row.
		const search = top.createEl("input", { type: "search", cls: "hs-search", attr: { placeholder: "Find a file", "aria-label": "Find a file" } });
		search.oninput = () => { this.filter = search.value.trim().toLowerCase(); this.render(); };

		if (!this.plugin.linkUpdatesOn())
			contentEl.createDiv({ cls: "hs-warn", text: "Link updating is off (Settings → Files and links). Full-path links won't follow moved files." });

		this.statsEl = contentEl.createDiv("hs-stats");
		this.bodyEl = contentEl.createDiv("hs-body");
		this.bodyEl.setText("Reading the vault…");

		const foot = contentEl.createDiv("hs-foot");
		brandLinks(foot);
		this.progressEl = foot.createDiv({ cls: "hs-progress", attr: { "aria-live": "polite" } });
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
		if (!this.busy) this.goBtn.setText(moving.length ? `Move ${files(moving.length)}` : "Nothing to move");
	}

	private renderStats(p: Plan) {
		const el = this.statsEl;
		el.empty();
		const moving = this.toMove();
		const main = el.createDiv("hs-lead");
		main.createSpan({ cls: "hs-num", text: String(moving.length) });
		main.createSpan({ cls: "hs-lead-text", text: ` ${moving.length === 1 ? "file" : "files"} to move · ${fmtSize(moving.reduce((a, m) => a + m.size, 0))}` });
		const facts = el.createDiv("hs-facts");
		const fact = (n: number, text: string, icon: string, tone = "") => {
			if (!n) return;
			const f = tone === "is-bad" ? facts.createEl("button", { cls: `hs-fact ${tone}`, attr: { "aria-label": "Show files whose name is taken" } }) : facts.createSpan({ cls: `hs-fact ${tone}` });
			// The warning opens the groups holding the clash, so the red lands on the rows it's about.
			if (tone === "is-bad") f.onclick = () => { for (const g of p.groups) if (g.moves.some(m => m.status === "conflict")) this.open_.add(g.key); this.render(); };
			setIcon(f.createSpan("hs-fact-icon"), icon);
			f.createSpan({ text: `${n} ${text}` });
		};
		fact(p.stats.inPlace.count, "in place", "check");
		fact(p.stats.shared.count, "in several folders", "share-2");
		fact(p.stats.unused.count, "not linked", "unlink");
		fact(p.stats.kept.count, "on a canvas", "layout-dashboard", "is-quiet");
		fact(p.stats.conflict.count, p.stats.conflict.count === 1 ? "name taken" : "names taken", "alert-triangle", "is-bad");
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

		const toggle = () => { if (this.open_.has(g.key)) this.open_.delete(g.key); else this.open_.add(g.key); this.render(); };
		const head = sec.createDiv("hs-ghead");
		const tog = head.createEl("button", { cls: "hs-tog", attr: { "aria-expanded": String(isOpen) } });
		setIcon(tog.createSpan("hs-chev"), isOpen ? "chevron-down" : "chevron-right");
		setIcon(tog.createSpan("hs-gicon"), g.key === "unused" ? "unlink" : g.key === "shared" ? "share-2" : "folder");
		const full = label(g.key);
		const cut = g.key.startsWith("note:") ? full.lastIndexOf("/") + 1 : 0;
		const name = tog.createSpan({ cls: "hs-gname", attr: { title: full } });
		if (cut) name.createSpan({ cls: "hs-gparent", text: full.slice(0, cut) });
		name.createSpan({ text: full.slice(cut) });
		const moving = g.moves.filter(m => m.status === "move");
		tog.createSpan({ cls: "hs-gcount", text: `${moving.length} · ${fmtSize(moving.reduce((a, m) => a + m.size, 0))}` });

		const dest = head.createEl("label", { cls: "hs-dest" });
		setIcon(dest.createSpan({ cls: "hs-arrow", attr: { "aria-hidden": "true" } }), "corner-down-right");
		const inp = dest.createEl("input", { type: "text", value: g.folder, attr: { "aria-label": `Folder for ${full}`, spellcheck: "false" } });
		setIcon(dest.createSpan({ cls: "hs-pen", attr: { "aria-hidden": "true" } }), "pencil");
		inp.onkeydown = e => { if (e.key === "Enter") inp.blur(); };
		inp.onchange = async () => {
			const v = inp.value.trim();
			if (v) this.plugin.settings.folders[g.key] = v; else delete this.plugin.settings.folders[g.key];
			await this.plugin.save();
			this.replan();
		};
		tog.onclick = toggle;

		if (!isOpen) return;
		const list = sec.createDiv({ cls: "hs-rows", attr: { role: "list" } });
		for (const m of rows) {
			const r = list.createDiv({ cls: `hs-row is-${m.status}`, attr: { role: "listitem", draggable: String(m.status !== "kept") } });
			r.ondragstart = e => { e.dataTransfer?.setData("text/plain", m.path); r.addClass("is-dragging"); };
			r.ondragend = () => r.removeClass("is-dragging");

			setIcon(r.createSpan({ cls: "hs-grip", attr: { "aria-hidden": "true" } }), "grip-vertical");
			const cb = r.createEl("input", { type: "checkbox", attr: { "aria-label": `Move ${m.name}` } });
			cb.checked = m.status === "move" && !this.skip.has(m.path);
			cb.disabled = m.status !== "move";
			cb.onchange = () => { if (cb.checked) this.skip.delete(m.path); else this.skip.add(m.path); this.render(); };

			setIcon(r.createSpan({ cls: "hs-ticon", attr: { "aria-hidden": "true" } }), typeIcon(m.name));
			const cell = r.createDiv("hs-namecell");
			const nm = cell.createEl("a", { cls: "hs-name", text: m.name, attr: { title: m.path, href: "#" } });
			nm.onclick = e => { e.preventDefault(); void this.app.workspace.openLinkText(m.path, "", "tab"); };
			// Image Converter names files after their note; only show the owner when it says something new.
			const owner = m.owners[0] ? m.owners[0].slice(m.owners[0].lastIndexOf("/") + 1).replace(/\.md$/, "") : "";
			if (owner && (!m.name.startsWith(owner) || m.owners.length > 1))
				cell.createSpan({ cls: "hs-owner", text: m.owners.length > 1 ? `${owner} +${m.owners.length - 1}` : owner, attr: { title: m.owners.join("\n") } });
			if (m.status !== "move") cell.createSpan({ cls: "hs-chip", text: m.status === "in-place" ? "In place" : m.status === "kept" ? "On a canvas" : "Name taken" });
			r.createSpan({ cls: "hs-size", text: fmtSize(m.size) });

			const mv = r.createEl("button", { cls: "clickable-icon hs-moveto", attr: { "aria-label": `Move ${m.name} to another group` } });
			setIcon(mv, "folder-input");
			if (m.status === "kept") mv.disabled = true;
			else mv.onclick = () => {
				// Anchored to the button, so a keyboard press opens it in the right place too.
				const r = mv.getBoundingClientRect();
				this.groupMenu(m.path, g.key).showAtPosition({ x: r.left, y: r.bottom });
			};
		}
	}

	private groupMenu(path: string, current: string): Menu {
		const keys = [...new Set([...(this.p?.groups ?? []).map(o => o.key), "shared", "unused"])];
		const menu = new Menu();
		for (const k of keys)
			menu.addItem(i => i.setTitle(label(k)).setIcon(k === "unused" ? "unlink" : k === "shared" ? "share-2" : "folder").setChecked(k === current).onClick(() => this.assign(path, k)));
		return menu;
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
		const total = this.toMove().length;
		const { moved, skipped } = await this.plugin.run(this.p, this.skip, n => { this.goBtn.setText(`Moving ${n} of ${total}…`); });
		this.busy = false;
		new Notice(`Moved ${files(moved)}${skipped ? `, skipped ${skipped}` : ""}.`);
		this.progressEl.setText(moved ? `Moved ${moved}. Undo with "Undo last sort".` : "");
		this.input = await this.plugin.input();
		this.pins = { ...this.plugin.settings.pins };
		this.skip.clear();
		this.replan();
	}

	onClose() { this.contentEl.empty(); }
}
