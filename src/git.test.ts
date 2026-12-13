import { test } from "node:test";
import assert from "node:assert/strict";
import { DELETED_LOG_ARGS, asText, blobRef, deletedFiles, exactPattern, excludeText, lineDiff, parseLog, repoName, sameBytes } from "./git.ts";

void test("T-10 FR-11 big files are excluded by exact path, fixed patterns always", () => {
	const t = excludeText([{ path: "Assets/v.mp4", size: 300 * 1024 * 1024 }, { path: "a.png", size: 10 }], 100, ".obsidian");
	assert.match(t, /^\/\.trash\//);
	assert.ok(t.includes("/.obsidian/workspace*.json"));
	assert.ok(t.includes("/Assets/v.mp4\n"));
	assert.ok(!t.includes("a.png"));
	assert.ok(!excludeText([{ path: "Assets/v.mp4", size: 3e9 }], 0, ".obsidian").includes("v.mp4"));
});

void test("T-11 FR-11 special characters are escaped", () => {
	assert.equal(exactPattern("A/[x] *#1?.png"), "/A/\\[x\\] \\*\\#1\\?.png");
	assert.equal(exactPattern("ไฟล์ (ร่าง).webp"), "/ไฟล์ (ร่าง).webp");
});

void test("T-12 FR-12 parse log and keep the latest deletion of files still missing", () => {
	const out = "\x1eaaa\x1f2026-12-12T10:00:00+07:00\x1fauto\nAssets/x.png\nNote/n.md\n\x1ebbb\x1f2026-12-11T10:00:00+07:00\x1fauto\nAssets/x.png\n";
	const log = parseLog(out);
	assert.equal(log.length, 3);
	assert.deepEqual(log[0], { hash: "aaa", date: "2026-12-12T10:00:00+07:00", subject: "auto", path: "Assets/x.png" });
	const del = deletedFiles(log, p => p === "Note/n.md");
	assert.deepEqual(del.map(e => [e.hash, e.path]), [["aaa", "Assets/x.png"]]);
});

void test("T-13 FR-11 one repo per vault, stable name", () => {
	const a = repoName("/Users/me/My Drive/My Vault");
	assert.equal(a, repoName("/Users/me/My Drive/My Vault"));
	assert.notEqual(a, repoName("/Users/me/Other/My Vault"));
	assert.match(a, /^My-Vault-[0-9a-f]{8}\.git$/);
});

void test("T-14 FR-12 moved files are not deleted files: rename detection on, deletions only", () => {
	assert.ok(DELETED_LOG_ARGS.includes("-M"));
	assert.ok(DELETED_LOG_ARGS.includes("--diff-filter=D"));
	assert.ok(!DELETED_LOG_ARGS.includes("--no-renames"));
	// What git returns with these args after a sort plus one real deletion (see TEST_PLAN, G-1).
	const log = parseLog("\x1eabc\x1f2026-12-12T10:00:00+07:00\x1fsorted 3 files\nAssets/old.pdf\n");
	assert.deepEqual(deletedFiles(log, () => false).map(e => e.path), ["Assets/old.pdf"]);
});

void test("T-15 FR-13 a version is read from the path it had in that commit", () => {
	// log --follow after a sort: the newest entry has the new path, the oldest the pre-sort path.
	const log = parseLog("\x1enew\x1f2026-12-12T11:00:00+07:00\x1fsorted\nAssets/Note/a.png\n\x1eold\x1f2026-12-12T10:00:00+07:00\x1fopened\nAssets/a.png\n");
	assert.equal(blobRef(log[1], false), "old:Assets/a.png");
	assert.equal(blobRef(log[0], false), "new:Assets/Note/a.png");
	assert.equal(blobRef({ hash: "del", date: "", subject: "", path: "Assets/x.pdf" }, true), "del^:Assets/x.pdf");
});

void test("T-21 FR-15 line diff: changes with context, unchanged runs folded", () => {
	const a = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"].join("\n");
	const b = ["1", "2", "3", "4", "5", "six", "7", "8", "9", "10", "11"].join("\n");
	assert.deepEqual(lineDiff(a, b, 1), [
		{ op: "…", skipped: 4 }, { op: " ", text: "5" }, { op: "-", text: "6" }, { op: "+", text: "six" }, { op: " ", text: "7" },
		{ op: "…", skipped: 2 }, { op: " ", text: "10" }, { op: "+", text: "11" },
	]);
	assert.deepEqual(lineDiff("same", "same"), [{ op: "…", skipped: 1 }]);
	assert.deepEqual(lineDiff("", "new"), [{ op: "-", text: "" }, { op: "+", text: "new" }]);
	assert.equal(lineDiff("a\nb\nc", "x\ny\nz", 3, 4), null);
});

void test("T-22 FR-15 text vs binary, byte compare", () => {
	const enc = (s: string) => new TextEncoder().encode(s).buffer;
	assert.equal(asText(enc("สวัสดี\n")), "สวัสดี\n");
	assert.equal(asText(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 1]).buffer), null);
	assert.equal(asText(new Uint8Array([0xff, 0xfe]).buffer), null);
	assert.equal(sameBytes(enc("ab"), enc("ab")), true);
	assert.equal(sameBytes(enc("ab"), enc("ac")), false);
	assert.equal(sameBytes(enc("ab"), enc("abc")), false);
});
