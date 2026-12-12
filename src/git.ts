// Pure helpers for the vault history. No Obsidian or Node imports, so they run under node --test.

export interface Entry { hash: string; date: string; subject: string; path: string }

/** Folders and files never worth a version: Obsidian's trash and window layout. */
export const alwaysExcluded = (configDir: string) => ["/.trash/", `/${configDir}/workspace*.json`, ".DS_Store"];

/** One gitignore line that matches exactly this path, whatever characters it holds. */
export const exactPattern = (path: string) => "/" + path.replace(/[\\*?[\]!#]/g, c => "\\" + c).replace(/ +$/, s => s.replace(/ /g, "\\ "));

/** The info/exclude text: fixed patterns, then every file over the size limit (0 = no limit). */
export function excludeText(files: { path: string; size: number }[], limitMb: number, configDir: string): string {
	const big = limitMb > 0 ? files.filter(f => f.size > limitMb * 1024 * 1024).map(f => exactPattern(f.path)) : [];
	return [...alwaysExcluded(configDir), ...big].join("\n") + "\n";
}

export const LOG_FORMAT = "%x1e%H%x1f%cI%x1f%s";

/** Parses `git log --name-only --format=LOG_FORMAT`; one entry per (commit, path). */
export function parseLog(out: string): Entry[] {
	const entries: Entry[] = [];
	for (const block of out.split("\x1e")) {
		if (!block.trim()) continue;
		const [head, ...paths] = block.split("\n");
		const [hash, date, subject] = head.split("\x1f");
		for (const p of paths) if (p.trim()) entries.push({ hash, date, subject, path: p });
	}
	return entries;
}

/**
 * `git log` filter for "Restore a deleted file". Rename detection (-M) turns a move into R, which
 * --diff-filter=D drops, so a sorted file isn't listed as deleted at its old path.
 */
export const DELETED_LOG_ARGS = ["--diff-filter=D", "-M"];

/**
 * The blob to read for a restore: `<hash>:<path the file had in that commit>`. For a deletion the file
 * is gone in `hash` itself, so read the commit before it.
 */
export const blobRef = (e: Entry, beforeCommit: boolean) => `${e.hash}${beforeCommit ? "^" : ""}:${e.path}`;

/** Latest deletion per path, newest first, for paths that don't exist again now. */
export function deletedFiles(log: Entry[], exists: (p: string) => boolean): Entry[] {
	const seen = new Set<string>();
	return log.filter(e => !seen.has(e.path) && (seen.add(e.path), !exists(e.path)));
}

/** A short, stable folder name for one vault's history, from its absolute path. */
export function repoName(vaultPath: string): string {
	let h = 0x811c9dc5;
	for (let i = 0; i < vaultPath.length; i++) h = Math.imul(h ^ vaultPath.charCodeAt(i), 0x01000193) >>> 0;
	const name = vaultPath.split(/[\\/]/).filter(Boolean).pop() ?? "vault";
	return `${name.replace(/[^\p{L}\p{N}._-]+/gu, "-")}-${h.toString(16).padStart(8, "0")}.git`;
}

export type DiffLine = { op: " " | "+" | "-"; text: string } | { op: "…"; skipped: number };

/**
 * Line diff from `a` to `b`, unchanged runs cut down to `context` lines around each change.
 * Null when the changed middle is too big for the LCS table.
 */
export function lineDiff(a: string, b: string, context = 3, maxCells = 4_000_000): DiffLine[] | null {
	const x = a.split("\n"), y = b.split("\n");
	let p = 0;
	while (p < x.length && p < y.length && x[p] === y[p]) p++;
	let s = 0;
	while (s < x.length - p && s < y.length - p && x[x.length - 1 - s] === y[y.length - 1 - s]) s++;
	const xm = x.slice(p, x.length - s), ym = y.slice(p, y.length - s);
	const n = xm.length, m = ym.length, w = m + 1;
	// ponytail: O(n·m) LCS on the changed middle, capped at maxCells; Myers diff if big notes need it
	if (n * m > maxCells) return null;
	const L = new Uint32Array((n + 1) * w);
	for (let i = n - 1; i >= 0; i--)
		for (let j = m - 1; j >= 0; j--)
			L[i * w + j] = xm[i] === ym[j] ? L[(i + 1) * w + j + 1] + 1 : Math.max(L[(i + 1) * w + j], L[i * w + j + 1]);

	const full: { op: " " | "+" | "-"; text: string }[] = x.slice(0, p).map(text => ({ op: " ", text }));
	let i = 0, j = 0;
	while (i < n || j < m) {
		if (i < n && j < m && xm[i] === ym[j]) { full.push({ op: " ", text: xm[i] }); i++; j++; }
		else if (i < n && (j === m || L[(i + 1) * w + j] >= L[i * w + j + 1])) full.push({ op: "-", text: xm[i++] });
		else full.push({ op: "+", text: ym[j++] });
	}
	for (const text of x.slice(x.length - s)) full.push({ op: " ", text });

	const keep = full.map(() => false);
	full.forEach((l, k) => { if (l.op !== " ") for (let d = Math.max(0, k - context); d <= Math.min(full.length - 1, k + context); d++) keep[d] = true; });
	const out: DiffLine[] = [];
	let skipped = 0;
	full.forEach((l, k) => {
		if (!keep[k]) { skipped++; return; }
		if (skipped) { out.push({ op: "…", skipped }); skipped = 0; }
		out.push(l);
	});
	if (skipped) out.push({ op: "…", skipped });
	return out;
}

/** The bytes as text when they are valid UTF-8 without NUL bytes, else null (an image, a PDF). */
export function asText(bytes: ArrayBuffer): string | null {
	try {
		const t = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
		return t.includes("\0") ? null : t;
	} catch { return null; }
}

export function sameBytes(a: ArrayBuffer, b: ArrayBuffer): boolean {
	if (a.byteLength !== b.byteLength) return false;
	const x = new Uint8Array(a), y = new Uint8Array(b);
	for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
	return true;
}
