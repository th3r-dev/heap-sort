// Vault history in git. The repository lives outside the vault (in ~/.heap-sort), so a synced vault
// (Google Drive, iCloud, Dropbox) never carries a .git folder that sync could corrupt.
import { FileSystemAdapter, FuzzySuggestModal, Modal, Notice, Platform, type App, type TFile } from "obsidian";
import { DELETED_LOG_ARGS, LOG_FORMAT, asText, blobRef, sameBytes, deletedFiles, excludeText, lineDiff, parseLog, repoName, type Entry } from "./git.ts";
import { fmtSize } from "./kind.ts";

// Only the parts of Node this file uses, typed here so no Node module is imported (mobile has none).
type ExecError = Error & { code?: unknown };
type ExecFile = (file: string, args: string[], opts: { cwd: string; maxBuffer?: number; encoding?: "buffer" },
	cb: (err: ExecError | null, stdout: string | Uint8Array, stderr: string | Uint8Array) => void) => void;
interface Node {
	child_process: { execFile: ExecFile };
	fs: {
		existsSync(p: string): boolean;
		mkdirSync(p: string, o: { recursive: boolean }): unknown;
		rmSync(p: string, o: { force: boolean }): void;
		readFileSync(p: string, enc: "utf8"): string;
		writeFileSync(p: string, data: string): void;
	};
	os: { homedir(): string };
	path: { join(...parts: string[]): string };
}
/** Git and Node exist only in the desktop app; isMobile also covers Obsidian's mobile emulation. */
export const historyAvailable = () => Platform.isDesktopApp && !Platform.isMobile;

const req = <K extends keyof Node>(id: K): Node[K] => {
	if (!historyAvailable()) throw new Error("History needs the desktop app.");
	return (window as unknown as { require: (id: string) => Node[K] }).require(id);
};
const IDENT = ["-c", "user.name=heap-sort", "-c", "user.email=heap-sort@localhost", "-c", "core.quotepath=false"];

export class History {
	private chain: Promise<unknown> = Promise.resolve();
	readonly gitDir: string;
	private readonly work: string;
	/** info/exclude as last written, so it's only rewritten when a file crosses the size limit or the limit changes. */
	private exclude?: string;

	constructor(private app: App, private gitPath: () => string, private limitMb: () => number) {
		const adapter = app.vault.adapter;
		if (!(adapter instanceof FileSystemAdapter)) throw new Error("History needs the desktop app.");
		this.work = adapter.getBasePath();
		const path = req("path");
		this.gitDir = path.join(req("os").homedir(), ".heap-sort", repoName(this.work));
	}

	private git(args: string[], maxBuffer = 64 * 1024 * 1024): Promise<string> {
		return new Promise((resolve, reject) => {
			req("child_process").execFile(
				this.gitPath() || "git",
				[...IDENT, `--git-dir=${this.gitDir}`, `--work-tree=${this.work}`, ...args],
				{ cwd: this.work, maxBuffer },
				(err, stdout, stderr) => (err ? reject(new Error(String(stderr).trim() || err.message)) : resolve(String(stdout))),
			);
		});
	}

	/** Exit code for commands that answer with it (0 or 1); anything else is an error. */
	private gitCode(args: string[]): Promise<number> {
		return new Promise((resolve, reject) => {
			req("child_process").execFile(
				this.gitPath() || "git",
				[...IDENT, `--git-dir=${this.gitDir}`, `--work-tree=${this.work}`, ...args],
				{ cwd: this.work },
				(err, _out, stderr) => {
					const code = err ? err.code : 0;
					if (code === 0 || code === 1) resolve(code); else reject(new Error(String(stderr).trim() || String(err?.message)));
				},
			);
		});
	}

	/** A file's bytes at a revision (`<hash>:<path>`), untouched by text decoding. */
	private blob(ref: string): Promise<ArrayBuffer> {
		return new Promise((resolve, reject) => {
			req("child_process").execFile(
				this.gitPath() || "git",
				[...IDENT, `--git-dir=${this.gitDir}`, "show", ref],
				{ cwd: this.work, encoding: "buffer", maxBuffer: Infinity },
				(err, stdout, stderr) => {
					if (err) return reject(new Error(String(stderr).trim() || err.message));
					const b = stdout as Uint8Array; // encoding "buffer" gives bytes
					resolve(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
				},
			);
		});
	}

	/** Runs git jobs one at a time, so two snapshots never race for the index lock. */
	private queue<T>(job: () => Promise<T>): Promise<T> {
		const next = this.chain.then(job, job);
		this.chain = next.catch(() => undefined);
		return next;
	}

	/** Before anything that writes the index: create the repo once, clear a crash's lock, refresh info/exclude if it changed. */
	private async prepareWrite() {
		const fs = req("fs");
		if (!fs.existsSync(this.gitDir)) {
			fs.mkdirSync(this.gitDir, { recursive: true });
			await this.git(["init", "--quiet"]);
		}
		// Only this plugin uses this repo and every call is queued, so a lock left here is from a crash.
		fs.rmSync(`${this.gitDir}/index.lock`, { force: true });
		// File sizes come from Obsidian's in-memory index; nothing on disk is read to build this.
		const text = excludeText(this.app.vault.getFiles().map(f => ({ path: f.path, size: f.stat.size })), this.limitMb(), this.app.vault.configDir);
		if (text === this.exclude) return;
		const file = `${this.gitDir}/info/exclude`;
		if (!fs.existsSync(file) || fs.readFileSync(file, "utf8") !== text) {
			fs.mkdirSync(`${this.gitDir}/info`, { recursive: true });
			fs.writeFileSync(file, text);
		}
		this.exclude = text;
	}

	/** Commits whatever changed. Returns false when nothing did. */
	snapshot(reason: string): Promise<boolean> {
		return this.queue(async () => {
			await this.prepareWrite();
			await this.git(["add", "--all"]);
			// Index against HEAD only: status would scan the whole work tree a second time. Exit 1 = staged changes.
			if (await this.gitCode(["diff", "--cached", "--quiet"]) === 0) return false;
			await this.git(["commit", "--quiet", "--no-verify", "-m", reason]);
			return true;
		});
	}

	private async log(args: string[]): Promise<Entry[]> {
		return this.queue(async () => {
			if (!req("fs").existsSync(this.gitDir)) return []; // reading never creates the repo
			try { return parseLog(await this.git(["log", "--name-only", `--format=${LOG_FORMAT}`, ...args])); }
			catch { return []; } // no commit yet
		});
	}

	async deleted(): Promise<Entry[]> {
		const log = await this.log(DELETED_LOG_ARGS);
		return deletedFiles(log, p => this.app.vault.getAbstractFileByPath(p) !== null);
	}

	async versions(path: string): Promise<Entry[]> {
		return this.log(["--follow", "--", path]);
	}

	/** The file's bytes in that commit, at the path it had then. */
	readVersion(e: Entry): Promise<ArrayBuffer> {
		return this.queue(() => this.blob(blobRef(e, false)));
	}

	/** Brings a deleted file back at its old path, as it was just before the deletion. Snapshots first so it can be undone. */
	async restoreDeleted(e: Entry) {
		await this.snapshot(`before restoring ${e.path}`);
		await this.queue(async () => { await this.prepareWrite(); return this.git(["checkout", `${e.hash}^`, "--", e.path]); });
		await this.snapshot(`restored ${e.path}`);
	}

	/**
	 * Puts an earlier version into the file at its current path. `e.path` is where the file was in that
	 * commit (log --follow), which differs after a sort, so the bytes are read there and written here.
	 */
	async restoreVersion(e: Entry, file: TFile) {
		await this.snapshot(`before restoring ${file.path}`);
		const data = await this.readVersion(e);
		await this.app.vault.modifyBinary(file, data);
		await this.snapshot(`restored ${file.path}`);
	}
}

const when = (iso: string) => new Date(iso).toLocaleString();

export class EntryPicker extends FuzzySuggestModal<Entry> {
	constructor(app: App, private entries: Entry[], private onPick: (e: Entry) => void, placeholder: string, private showPath: boolean) {
		super(app);
		this.setPlaceholder(placeholder);
	}
	getItems() { return this.entries; }
	getItemText(e: Entry) { return this.showPath ? `${e.path}  ·  deleted ${when(e.date)}` : `${when(e.date)}  ·  ${e.subject}`; }
	onChooseItem(e: Entry) { this.onPick(e); }
}

export async function pickDeleted(app: App, h: History) {
	const list = await h.deleted();
	if (!list.length) { new Notice("No deleted files in the history."); return; }
	new EntryPicker(app, list, e => void h.restoreDeleted(e).then(() => new Notice(`Restored ${e.path}`), (err: Error) => new Notice(`Restore failed: ${err.message}`)), "Restore a deleted file", true).open();
}

export async function pickVersion(app: App, h: History, file: TFile) {
	const list = await h.versions(file.path);
	if (list.length < 1) { new Notice("No saved versions of this file yet."); return; }
	new EntryPicker(app, list, e => new VersionModal(app, h, file, e).open(), `Restore ${file.name} from`, false).open();
}

/** What restoring a version would change in the file, with Restore and Cancel. */
export class VersionModal extends Modal {
	constructor(app: App, private h: History, private file: TFile, private e: Entry) { super(app); }

	onOpen() {
		this.modalEl.addClass("hs-version");
		this.setTitle(`${this.file.name} · ${when(this.e.date)}`);
		const body = this.contentEl.createDiv({ cls: "hs-vbody", text: "Reading this version…" });
		const bar = this.contentEl.createDiv("hs-foot");
		bar.createEl("button", { text: "Cancel" }).onclick = () => this.close();
		const restore = bar.createEl("button", { cls: "mod-cta", text: "Restore this version" });
		restore.disabled = true;
		restore.onclick = () => {
			restore.disabled = true;
			void this.h.restoreVersion(this.e, this.file).then(
				() => { new Notice(`Restored ${this.file.name} from ${when(this.e.date)}`); this.close(); },
				(err: Error) => { new Notice(`Restore failed: ${err.message}`); restore.disabled = false; });
		};
		Promise.all([this.h.readVersion(this.e), this.app.vault.readBinary(this.file)]).then(([then, now]) => {
			body.empty();
			restore.disabled = this.show(body, then, now);
		}, (err: Error) => body.setText(`Can't read this version: ${err.message}`));
	}

	/** Fills the body; returns true when the version equals the current file, so there's nothing to restore. */
	private show(body: HTMLElement, then: ArrayBuffer, now: ArrayBuffer): boolean {
		const a = asText(now), b = asText(then);
		const same = sameBytes(then, now);
		if (same) { body.createDiv({ cls: "hs-vnote", text: "This version is the same as the file now." }); return true; }
		const diff = a !== null && b !== null ? lineDiff(a, b) : null;
		if (!diff) {
			const why = a === null || b === null ? "Not a text file, so there are no lines to compare." : "Too many changed lines to compare.";
			body.createDiv({ cls: "hs-vnote", text: `${why} This version is ${fmtSize(then.byteLength)}; the file now is ${fmtSize(now.byteLength)}.` });
			return false;
		}
		const del = diff.filter(l => l.op === "-").length, add = diff.filter(l => l.op === "+").length;
		body.createDiv({ cls: "hs-vnote", text: `Restoring removes ${del} ${del === 1 ? "line" : "lines"} (red, −) and brings back ${add} (green, +).` });
		const pre = body.createEl("pre", { cls: "hs-diff" });
		for (const l of diff) {
			if (l.op === "…") pre.createDiv({ cls: "hs-dgap", text: `⋯ ${l.skipped} unchanged ${l.skipped === 1 ? "line" : "lines"}` });
			else pre.createDiv({ cls: l.op === "+" ? "hs-dadd" : l.op === "-" ? "hs-ddel" : "hs-dctx", text: `${l.op} ${l.text}` });
		}
		return false;
	}
}
