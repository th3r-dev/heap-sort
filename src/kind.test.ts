import { test } from "node:test";
import assert from "node:assert/strict";
import { fmtSize, kind, step } from "./kind.ts";

void test("T-18 FR-14 a file's preview kind comes from its extension, any case", () => {
	assert.equal(kind("Design review.WEBP"), "image");
	assert.equal(kind("a.jpeg"), "image");
	assert.equal(kind("clip.mov"), "video");
	assert.equal(kind("memo.m4a"), "audio");
	assert.equal(kind("spec.pdf"), "pdf");
	assert.equal(kind("budget.xlsx"), "sheet");
	assert.equal(kind("archive.zip"), "other");
	assert.equal(kind("no-extension"), "other");
});

void test("T-19 FR-14 stepping through a group wraps at both ends", () => {
	assert.equal(step(0, -1, 5), 4);
	assert.equal(step(4, 1, 5), 0);
	assert.equal(step(2, 1, 5), 3);
	assert.equal(step(0, 1, 1), 0);
});

void test("T-20 sizes read as KB, MB, GB", () => {
	assert.equal(fmtSize(10), "1 KB");
	assert.equal(fmtSize(1.5 * 1024 * 1024), "1.5 MB");
	assert.equal(fmtSize(2 * 1024 ** 3), "2.0 GB");
});
