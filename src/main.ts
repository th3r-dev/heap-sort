import { Notice, Plugin, PluginSettingTab, TFile, TFolder, debounce, normalizePath, setIcon, type App, type SettingDefinitionItem } from "obsidian";
import { autoTarget, flushDue, inScope, parent, type Mode, type Plan, type PlanInput } from "./plan.ts";
import { ReportModal } from "./modal.ts";
import { History, pickDeleted, pickVersion } from "./history.ts";

interface Settings {
	heap: string;
	mode: Mode;
	sub: string;
	autoSort: boolean;
	folders: Record<string, string>;
	pins: Record<string, string>;
	lastRun: { from: string; to: string }[];
	history: boolean;
	historyLimitMb: number;
	historyDelaySec: number;
	gitPath: string;
}
const DEFAULTS: Settings = { heap: "", mode: "central", sub: "_assets", autoSort: true, folders: {}, pins: {}, lastRun: [],
	history: false, historyLimitMb: 100, historyDelaySec: 60, gitPath: "" };
const SETTLE_MS = 5000;
const PENDING_TTL_MS = 10 * 60 * 1000;

type Vault = App["vault"] & { getConfig?: (k: string) => unknown };

export default class HeapSort extends Plugin {
	settings: Settings = { ...DEFAULTS };
	private pending = new Map<string, number>();
	private hist?: History;
	private snapSoon = debounce(() => void this.snap("auto"), 60_000, true);

	/** The vault's git history, or undefined when it's off or this isn't the desktop app. */
	history(): History | undefined {
		if (!this.settings.history) return undefined;
		try { this.hist ??= new History(this.app, () => this.settings.gitPath, () => this.settings.historyLimitMb); }
		catch (e) { console.error("heap-sort: history unavailable", e); }
		return this.hist;
	}

	async snap(reason: string): Promise<void> {
		const h = this.history();
		if (!h) return;
		try { await h.snapshot(reason); }
		catch (e) { new Notice(`heap-sort history: ${(e as Error).message}`); }
	}

	resetSnapTimer() {
		this.snapSoon.cancel();
		this.snapSoon = debounce(() => void this.snap("auto"), Math.max(5, this.settings.historyDelaySec) * 1000, true);
	}

	async onload() {
		this.settings = { ...DEFAULTS, ...((await this.loadData()) as Partial<Settings> | null) };
		if (!this.settings.heap) this.settings.heap = this.defaultHeap();
		this.addSettingTab(new HeapSortSettings(this.app, this));
		this.addRibbonIcon("folder-tree", "Sort attachments", () => this.openReport());
		this.addCommand({ id: "open-report", name: "Open attachment report", callback: () => this.openReport() });
		this.addCommand({ id: "undo-last", name: "Undo last sort", callback: () => void this.undo() });
		this.addCommand({ id: "restore-deleted", name: "Restore a deleted file", checkCallback: c => this.withHistory(c, h => void pickDeleted(this.app, h)) });
		this.addCommand({ id: "restore-version", name: "Restore this file from history", checkCallback: c => {
			const f = this.app.workspace.getActiveFile();
			return f ? this.withHistory(c, h => void pickVersion(this.app, h, f)) : false;
		} });
		this.addCommand({ id: "snapshot", name: "Save a snapshot now", checkCallback: c => this.withHistory(c, () => void this.snap("manual snapshot").then(() => new Notice("Snapshot saved."))) });
		this.registerEvent(this.app.workspace.on("file-menu", (menu, f) => {
			const h = this.history();
			if (h && f instanceof TFile) menu.addItem(i => i.setTitle("Restore from history").setIcon("history").onClick(() => void pickVersion(this.app, h, f)));
		}));
		this.resetSnapTimer();

		this.app.workspace.onLayoutReady(() => {
			this.registerEvent(this.app.vault.on("create", f => {
				if (f instanceof TFile && this.settings.autoSort && inScope(f.path, this.settings)) this.pending.set(f.path, Date.now());
			}));
			this.registerEvent(this.app.vault.on("rename", (f, old) => {
				const t = this.pending.get(old);
				if (t !== undefined) { this.pending.delete(old); this.pending.set(f.path, t); }
			}));
			this.registerEvent(this.app.metadataCache.on("resolve", () => void this.sweep()));
			const changed = () => { if (this.settings.history) this.snapSoon(); };
			this.registerEvent(this.app.vault.on("create", changed));
			this.registerEvent(this.app.vault.on("modify", changed));
			this.registerEvent(this.app.vault.on("delete", changed));
			this.registerEvent(this.app.vault.on("rename", changed));
			void this.snap("opened vault");
			this.registerInterval(window.setInterval(() => void this.sweep(), 30_000));
		});
	}

	private withHistory(checking: boolean, run: (h: History) => void): boolean {
		const h = this.history();
		if (!h) return false;
		if (!checking) run(h);
		return true;
	}

	private defaultHeap(): string {
		const v = (this.app.vault as Vault).getConfig?.("attachmentFolderPath");
		return typeof v === "string" && v && !v.startsWith("./") && v !== "/" ? v : "Assets";
	}

	async save() { await this.saveData(this.settings); }

	openReport() { new ReportModal(this.app, this).open(); }

	/** Inverse of resolvedLinks, limited to files in scope. */
	private owners(): Record<string, string[]> {
		const out: Record<string, string[]> = {};
		for (const [src, dests] of Object.entries(this.app.metadataCache.resolvedLinks)) {
			if (src.endsWith(".canvas")) continue;
			for (const d of Object.keys(dests)) (out[d] ??= []).push(src);
		}
		return out;
	}

	private async canvasLinked(): Promise<Set<string>> {
		const out = new Set<string>();
		for (const f of this.app.vault.getFiles()) {
			if (f.extension !== "canvas") continue;
			try {
				const data = JSON.parse(await this.app.vault.cachedRead(f)) as { nodes?: { file?: string }[] };
				for (const n of data.nodes ?? []) if (n.file) out.add(n.file);
			} catch { /* unreadable canvas: its files just aren't protected */ }
		}
		return out;
	}

	async input(): Promise<PlanInput> {
		const files = this.app.vault.getFiles();
		const s = this.settings;
		return {
			assets: files.filter(f => inScope(f.path, s)).map(f => ({ path: f.path, size: f.stat.size })),
			links: this.owners(),
			canvasLinked: await this.canvasLinked(),
			existing: new Set(files.map(f => f.path)),
			mode: s.mode, heap: s.heap, sub: s.sub, folders: s.folders, pins: s.pins,
		};
	}

	linkUpdatesOn(): boolean {
		return (this.app.vault as Vault).getConfig?.("alwaysUpdateLinks") !== false;
	}

	private async ensureFolder(path: string) {
		let cur = "";
		for (const part of path.split("/")) {
			cur = cur ? `${cur}/${part}` : part;
			const f = this.app.vault.getAbstractFileByPath(cur);
			if (!f) await this.app.vault.createFolder(cur);
			else if (!(f instanceof TFolder)) throw new Error(`${cur} is a file, not a folder`);
		}
	}

	/** Moves one file; never overwrites. Returns false when skipped. */
	private async moveOne(from: string, to: string): Promise<boolean> {
		const f = this.app.vault.getAbstractFileByPath(from);
		to = normalizePath(to);
		if (!(f instanceof TFile) || this.app.vault.getAbstractFileByPath(to)) return false;
		const dir = parent(to);
		if (dir) await this.ensureFolder(dir);
		await this.app.fileManager.renameFile(f, to);
		return true;
	}

	/** Deletes folders left empty by a run, walking up but never removing the heap itself. */
	private async pruneEmpty(dirs: Set<string>) {
		const heap = normalizePath(this.settings.heap);
		const sorted = [...dirs].sort((a, b) => b.split("/").length - a.split("/").length);
		for (let d of sorted) {
			while (d && d !== heap) {
				const f = this.app.vault.getAbstractFileByPath(d);
				if (!(f instanceof TFolder) || f.children.length) break;
				await this.app.fileManager.trashFile(f);
				d = parent(d);
			}
		}
	}

	async run(p: Plan, skip: Set<string>, onProgress?: (done: number) => void): Promise<{ moved: number; skipped: number }> {
		await this.snap("before sort");
		const done: { from: string; to: string }[] = [];
		const left = new Set<string>();
		let skipped = 0;
		// Saved as it grows, so a run cut short by a crash or quit can still be undone.
		let unsaved = 0, savedAt = Date.now();
		for (const g of p.groups)
			for (const m of g.moves) {
				if (m.status !== "move" || skip.has(m.path)) continue;
				try {
					if (await this.moveOne(m.path, m.to)) {
						done.push({ from: m.path, to: m.to });
						if (done.length === 1) this.settings.lastRun = done;
						onProgress?.(done.length);
						left.add(parent(m.path));
						if (m.pinned) { delete this.settings.pins[m.path]; this.settings.pins[m.to] = g.key; }
						if (flushDue(++unsaved, Date.now() - savedAt)) { await this.save(); unsaved = 0; savedAt = Date.now(); }
					} else skipped++;
				} catch (e) {
					skipped++;
					console.error("heap-sort: move failed", m.path, e);
				}
			}
		await this.save();
		await this.pruneEmpty(left);
		if (done.length) await this.snap(`sorted ${done.length} files`);
		return { moved: done.length, skipped };
	}

	async undo() {
		const run = this.settings.lastRun;
		if (!run.length) { new Notice("Nothing to undo."); return; }
		await this.snap("before undo");
		let back = 0;
		for (const { from, to } of [...run].reverse()) if (await this.moveOne(to, from)) back++;
		this.settings.lastRun = [];
		await this.save();
		await this.pruneEmpty(new Set(run.map(r => parent(r.to))));
		new Notice(`Moved ${back} of ${run.length} back.`);
		await this.snap("undid last sort");
	}

	/** Auto-sort: move new files once a note links them and they've stopped changing. */
	private sweeping = false;
	private async sweep() {
		if (this.sweeping || !this.pending.size || !this.settings.autoSort) return;
		this.sweeping = true;
		try {
			const owners = this.owners();
			const now = Date.now();
			let canvas: Set<string> | undefined;
			for (const [path, seen] of [...this.pending]) {
				const f = this.app.vault.getAbstractFileByPath(path);
				if (!(f instanceof TFile) || now - seen > PENDING_TTL_MS) { this.pending.delete(path); continue; }
				if (now - f.stat.mtime < SETTLE_MS) continue;
				canvas ??= await this.canvasLinked(); // read once per sweep, only when a file is ready
				const to = autoTarget(path, owners[path] ?? [], canvas, this.settings);
				if (to === "wait") continue;
				this.pending.delete(path);
				if (to !== "keep") await this.moveOne(path, to).catch(e => console.error("heap-sort: auto-sort failed", path, e));
			}
		} finally { this.sweeping = false; }
	}
}

/** Declarative settings, so they show up in Obsidian's settings search. */
class HeapSortSettings extends PluginSettingTab {
	constructor(app: App, private plugin: HeapSort) { super(app, plugin); }

	getSettingDefinitions(): SettingDefinitionItem[] {
		return [
			{ name: "Heap folder", desc: "The folder holding the unsorted attachments.", control: { type: "text", key: "heap", placeholder: "Assets", defaultValue: "Assets" } },
			{ name: "Layout", desc: "Central keeps files under the heap folder. Beside the note puts them in a subfolder next to the note.", control: { type: "dropdown", key: "mode", options: { central: "Central", beside: "Beside the note" }, defaultValue: DEFAULTS.mode } },
			{ name: "Subfolder name", desc: "Used by the beside layout.", control: { type: "text", key: "sub", placeholder: "_assets", defaultValue: DEFAULTS.sub } },
			{ name: "Sort new attachments", desc: "Moves a new file to its note's folder once the note links it.", control: { type: "toggle", key: "autoSort", defaultValue: DEFAULTS.autoSort } },
			{ name: "Reset folders and pins", desc: "Forgets folder names you typed and files you dragged.", action: () => void this.reset() },
			{
				type: "group",
				heading: "History",
				items: [
					{ name: "Keep history", desc: "Saves versions of the vault with git, so deleted and changed files can be restored. Needs git installed.", control: { type: "toggle", key: "history", defaultValue: DEFAULTS.history } },
					{ name: "Save after changes stop for", desc: "Seconds.", visible: () => this.plugin.settings.history, control: { type: "text", key: "historyDelaySec", placeholder: "60", defaultValue: String(DEFAULTS.historyDelaySec) } },
					{ name: "Skip files larger than", desc: "Megabytes; 0 keeps every file. Each kept file takes its size again on this computer.", visible: () => this.plugin.settings.history, control: { type: "text", key: "historyLimitMb", placeholder: "100", defaultValue: String(DEFAULTS.historyLimitMb) } },
					{ name: "Git program", desc: "Leave empty to use git from the system path.", visible: () => this.plugin.settings.history, control: { type: "text", key: "gitPath", placeholder: "git", defaultValue: "" } },
					{ name: "History folder", desc: "Kept outside the vault so sync never touches it.", visible: () => this.plugin.settings.history, render: s => { s.controlEl.createEl("code", { text: this.plugin.history()?.gitDir ?? "-" }); } },
				],
			},
			{
				type: "group",
				heading: "Support",
				items: [{
					name: "heap-sort is free and open source",
					desc: "Report bugs on GitHub. Sponsoring keeps it maintained.",
					render: (setting) => {
						setting.controlEl.addClass("hs-links");
						iconLink(setting.controlEl, "github", "GitHub", "https://github.com/th3r-dev/heap-sort");
						iconLink(setting.controlEl, "heart", "Sponsor", "https://github.com/sponsors/th3r-dev");
					},
				}],
			},
		];
	}

	getControlValue(key: string): unknown {
		const v = this.plugin.settings[key as keyof Settings];
		return typeof v === "number" ? String(v) : v;
	}

	async setControlValue(key: string, value: unknown): Promise<void> {
		const s = this.plugin.settings as unknown as Record<string, unknown>;
		const v = typeof value === "string" ? value.trim() : value;
		if (key === "historyDelaySec" || key === "historyLimitMb") {
			const n = Number(v);
			if (!Number.isFinite(n) || n < 0) return;
			s[key] = n;
		} else s[key] = key === "heap" ? normalizePath((v as string) || "Assets") : key === "sub" ? (v) || "_assets" : v;
		await this.plugin.save();
		if (key === "historyDelaySec") this.plugin.resetSnapTimer();
		if (key === "history") { this.update(); if (v) void this.plugin.snap("history turned on"); }
	}

	private async reset() {
		this.plugin.settings.folders = {};
		this.plugin.settings.pins = {};
		await this.plugin.save();
		new Notice("Folders and pins reset.");
	}
}

function iconLink(parent: HTMLElement, icon: string, text: string, href: string) {
	const a = parent.createEl("a", { cls: "hs-link", href, attr: { target: "_blank", rel: "noopener" } });
	setIcon(a.createSpan(), icon);
	a.createSpan({ text });
}
