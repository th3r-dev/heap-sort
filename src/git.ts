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
