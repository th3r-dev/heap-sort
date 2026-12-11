// Pure planner: which folder each attachment should live in. No Obsidian imports, so it runs under node --test.

export type Mode = "central" | "beside";
export type Status = "move" | "in-place" | "conflict" | "kept";

export interface Asset { path: string; size: number }
export interface PlanInput {
	assets: Asset[];
	/** asset path -> paths of the notes that link it */
	links: Record<string, string[]>;
	canvasLinked: Set<string>;
	/** every file path in the vault, to catch name clashes at the target */
	existing: Set<string>;
	mode: Mode;
	heap: string;
	sub: string;
	/** group key -> folder the user typed */
	folders: Record<string, string>;
	/** asset path -> group key the user dragged it to */
	pins: Record<string, string>;
}
export interface Move { path: string; name: string; size: number; owners: string[]; to: string; status: Status; pinned: boolean }
export interface Group { key: string; folder: string; moves: Move[] }
export interface Stat { count: number; size: number }
export interface Plan { groups: Group[]; stats: Record<"move" | "inPlace" | "conflict" | "kept" | "shared" | "unused", Stat> }

const trim = (p: string) => p.replace(/^\/+|\/+$/g, "");
const join = (...p: string[]) => p.map(trim).filter(Boolean).join("/");
export const parent = (p: string) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");
export const base = (p: string) => p.slice(p.lastIndexOf("/") + 1);

export function inScope(path: string, i: Pick<PlanInput, "heap" | "sub">): boolean {
	if (/\.(md|canvas|base)$/i.test(path)) return false;
	const heap = trim(i.heap);
	return path.startsWith(heap + "/") || parent(path).split("/").includes(i.sub);
}

export function groupOf(owners: string[]): string {
	if (!owners.length) return "unused";
	const dirs = new Set(owners.map(parent));
	return dirs.size === 1 ? "note:" + [...dirs][0] : "shared";
}

export function groupFolder(key: string, i: Pick<PlanInput, "mode" | "heap" | "sub" | "folders">): string {
	const custom = i.folders[key];
	if (custom?.trim()) return trim(custom.trim());
	if (key === "unused" || key === "shared") return join(i.heap, "_" + key);
	const dir = key.slice("note:".length);
	if (i.mode === "beside") return join(dir, i.sub);
	return join(i.heap, dir || "_root");
}

export function plan(i: PlanInput): Plan {
	const groups = new Map<string, Group>();
	const taken = new Set<string>();
	const zero = (): Stat => ({ count: 0, size: 0 });
	const stats: Plan["stats"] = { move: zero(), inPlace: zero(), conflict: zero(), kept: zero(), shared: zero(), unused: zero() };
	const add = (s: Stat, n: number) => { s.count++; s.size += n; };

	for (const a of i.assets) {
		const owners = i.links[a.path] ?? [];
		const pin = i.pins[a.path];
		const key = pin ?? groupOf(owners);
		let g = groups.get(key);
		if (!g) groups.set(key, (g = { key, folder: groupFolder(key, i), moves: [] }));
		const to = join(g.folder, base(a.path));
		let status: Status = "move";
		if (i.canvasLinked.has(a.path)) status = "kept";
		else if (to === a.path) status = "in-place";
		else if (i.existing.has(to) || taken.has(to)) status = "conflict";
		if (status === "move") taken.add(to);
		g.moves.push({ path: a.path, name: base(a.path), size: a.size, owners, to: status === "kept" ? a.path : to, status, pinned: pin !== undefined });
		add(status === "in-place" ? stats.inPlace : stats[status], a.size);
		if (key === "shared" || key === "unused") add(stats[key], a.size);
	}
	const rank = (g: Group) => (g.key === "shared" ? 1 : g.key === "unused" ? 2 : 0);
	const sorted = [...groups.values()].sort((a, b) => rank(a) - rank(b) || b.moves.length - a.moves.length || a.key.localeCompare(b.key));
	for (const g of sorted) g.moves.sort((a, b) => a.name.localeCompare(b.name));
	return { groups: sorted, stats };
}

/**
 * Auto-sort's decision for one new file: a target path, "wait" until a single note folder links it,
 * or "keep" when it stays put for good: a canvas uses it (FR-5, as in plan()) or it's already there.
 */
export function autoTarget(path: string, owners: string[], canvasLinked: Set<string>, i: Pick<PlanInput, "mode" | "heap" | "sub" | "folders">): string {
	if (canvasLinked.has(path)) return "keep";
	const key = groupOf(owners);
	if (!key.startsWith("note:")) return "wait";
	const to = join(groupFolder(key, i), base(path));
	return to === path ? "keep" : to;
}

/** During a run, save the undo list every `every` moves or `ms` milliseconds, whichever comes first. */
export const flushDue = (unsaved: number, sinceMs: number, every = 25, ms = 2000) => unsaved >= every || (unsaved > 0 && sinceMs >= ms);
