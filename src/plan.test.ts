import { test } from "node:test";
import assert from "node:assert/strict";
import { plan, autoTarget, flushDue, groupFolder, inScope, type PlanInput } from "./plan.ts";

const base = (o: Partial<PlanInput> = {}): PlanInput => ({
	assets: [],
	links: {},
	canvasLinked: new Set(),
	existing: new Set(),
	mode: "central",
	heap: "Assets",
	sub: "_assets",
	folders: {},
	pins: {},
	...o,
});
const find = (p: ReturnType<typeof plan>, path: string) => {
	for (const g of p.groups) for (const m of g.moves) if (m.path === path) return { g, m };
	throw new Error("not planned: " + path);
};

void test("T-1 FR-1 one owner folder -> note group", () => {
	const p = plan(base({ assets: [{ path: "Assets/a.png", size: 1 }], links: { "Assets/a.png": ["Note/Work/Acme/x.md", "Note/Work/Acme/y.md"] } }));
	const { g, m } = find(p, "Assets/a.png");
	assert.equal(g.key, "note:Note/Work/Acme");
	assert.equal(m.to, "Assets/Note/Work/Acme/a.png");
});

void test("T-2 FR-1 owners in two folders -> shared; none -> unused", () => {
	const p = plan(base({
		assets: [{ path: "Assets/s.png", size: 1 }, { path: "Assets/u.pdf", size: 2 }],
		links: { "Assets/s.png": ["A/x.md", "B/y.md"] },
	}));
	assert.equal(find(p, "Assets/s.png").m.to, "Assets/_shared/s.png");
	assert.equal(find(p, "Assets/u.pdf").m.to, "Assets/_unused/u.pdf");
	assert.equal(p.stats.unused.count, 1);
	assert.equal(p.stats.unused.size, 2);
});

void test("T-3 FR-2 beside mode, root note, override", () => {
	assert.equal(groupFolder("note:Note/Work", base({ mode: "beside" })), "Note/Work/_assets");
	assert.equal(groupFolder("note:", base({ mode: "beside" })), "_assets");
	assert.equal(groupFolder("note:", base()), "Assets/_root");
	assert.equal(groupFolder("note:A", base({ folders: { "note:A": "Pics/A/" } })), "Pics/A");
});

void test("T-4 FR-3 already in place is not moved", () => {
	const p = plan(base({ assets: [{ path: "Assets/A/a.png", size: 1 }], links: { "Assets/A/a.png": ["A/n.md"] } }));
	assert.equal(p.stats.inPlace.count, 1);
	assert.equal(p.stats.move.count, 0);
	assert.equal(find(p, "Assets/A/a.png").m.status, "in-place");
});

void test("T-5 FR-4 conflicts: existing target and two files to one path", () => {
	const p = plan(base({
		assets: [{ path: "Assets/a.png", size: 1 }, { path: "Assets/x/b.png", size: 1 }, { path: "Assets/y/b.png", size: 1 }],
		links: { "Assets/a.png": ["A/n.md"], "Assets/x/b.png": ["A/n.md"], "Assets/y/b.png": ["A/n.md"] },
		existing: new Set(["Assets/A/a.png"]),
	}));
	assert.equal(find(p, "Assets/a.png").m.status, "conflict");
	const st = [find(p, "Assets/x/b.png").m.status, find(p, "Assets/y/b.png").m.status].sort();
	assert.deepEqual(st, ["conflict", "move"]);
	assert.equal(p.stats.conflict.count, 2);
});

void test("T-6 FR-5 canvas-linked files stay", () => {
	const p = plan(base({ assets: [{ path: "Assets/c.png", size: 1 }], links: { "Assets/c.png": ["A/n.md"] }, canvasLinked: new Set(["Assets/c.png"]) }));
	assert.equal(find(p, "Assets/c.png").m.status, "kept");
	assert.equal(p.stats.move.count, 0);
});

void test("T-7 FR-6 pin moves the file into the pinned group", () => {
	const p = plan(base({ assets: [{ path: "Assets/a.png", size: 1 }], links: { "Assets/a.png": ["A/n.md"] }, pins: { "Assets/a.png": "shared" } }));
	const { g, m } = find(p, "Assets/a.png");
	assert.equal(g.key, "shared");
	assert.equal(m.to, "Assets/_shared/a.png");
	assert.ok(m.pinned);
});

void test("T-8 FR-7 scope: heap and sub folders, not notes", () => {
	const i = base();
	assert.ok(inScope("Assets/x.png", i));
	assert.ok(inScope("Note/Work/_assets/x.png", i));
	assert.ok(!inScope("Assets/x.md", i));
	assert.ok(!inScope("Assets/x.canvas", i));
	assert.ok(!inScope("Note/x.png", i));
	assert.ok(!inScope("Assetsy/x.png", i));
});

void test("T-9 NFR-1 1000 files plan under 100 ms", () => {
	const assets = Array.from({ length: 1000 }, (_, i) => ({ path: `Assets/f${i}.webp`, size: 10 }));
	const links: Record<string, string[]> = {};
	assets.forEach((a, i) => (links[a.path] = [`Note/F${i % 60}/n${i % 600}.md`]));
	const t = performance.now();
	const p = plan(base({ assets, links }));
	assert.ok(performance.now() - t < 100);
	assert.equal(p.stats.move.count, 1000);
	assert.equal(p.groups.length, 60);
});

void test("T-16 FR-8 undo list is saved during a run, batched", () => {
	assert.equal(flushDue(0, 60_000), false); // nothing new to save
	assert.equal(flushDue(1, 10), false);
	assert.equal(flushDue(25, 10), true); // every 25 moves
	assert.equal(flushDue(3, 2000), true); // or every 2 s on slow moves
	let saves = 0, unsaved = 0;
	for (let i = 0; i < 644; i++) if (flushDue(++unsaved, 0)) { saves++; unsaved = 0; }
	assert.equal(saves, 25); // 644 fast moves: 25 saves during the run, not 644
});

void test("T-17 FR-5 FR-9 auto-sort keeps canvas files, waits for one owner folder, else moves", () => {
	const i = base();
	const none = new Set<string>();
	assert.equal(autoTarget("Assets/a.png", ["A/n.md"], new Set(["Assets/a.png"]), i), "keep");
	assert.equal(autoTarget("Assets/a.png", [], none, i), "wait");
	assert.equal(autoTarget("Assets/a.png", ["A/n.md", "B/m.md"], none, i), "wait");
	assert.equal(autoTarget("Assets/A/a.png", ["A/n.md"], none, i), "keep");
	assert.equal(autoTarget("Assets/a.png", ["A/n.md"], none, i), "Assets/A/a.png");
	// Same answer as the report gives for that file.
	const p = plan(base({ assets: [{ path: "Assets/c.png", size: 1 }], links: { "Assets/c.png": ["A/n.md"] }, canvasLinked: new Set(["Assets/c.png"]) }));
	assert.equal(find(p, "Assets/c.png").m.status, "kept");
	assert.equal(autoTarget("Assets/c.png", ["A/n.md"], new Set(["Assets/c.png"]), i), "keep");
});
