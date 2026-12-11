import { addIcon, setIcon } from "obsidian";

export const LINKS = { github: "https://github.com/th3r-dev/heap-sort", sponsor: "https://github.com/sponsors/th3r-dev" };
export const ICON = "heap-sort";

/** The heap mark: seven file tiles, the top one in the theme's accent. */
export function registerIcon() {
	const tiles = [[27, 10], [13, 28], [41, 28], [6, 46], [20, 46], [34, 46], [48, 46]].map(([x, y], i) =>
		`<rect x="${x * 1.5625}" y="${y * 1.5625}" width="15.6" height="15.6" rx="3.9" ${i ? 'fill="currentColor"' : 'style="fill: var(--interactive-accent)"'}/>`);
	addIcon(ICON, tiles.join(""));
}

export function iconLink(parent: HTMLElement, icon: string, text: string, href: string, cls = "") {
	const a = parent.createEl("a", { cls: `hs-link ${cls}`.trim(), href, attr: { target: "_blank", rel: "noopener" } });
	setIcon(a.createSpan(), icon);
	a.createSpan({ text });
}

/** Logo, GitHub and Sponsor in one row. */
export function brandLinks(parent: HTMLElement) {
	const row = parent.createDiv("hs-links");
	setIcon(row.createSpan({ cls: "hs-logo", attr: { "aria-label": "heap-sort" } }), ICON);
	iconLink(row, "github", "GitHub", LINKS.github);
	iconLink(row, "heart", "Sponsor", LINKS.sponsor, "is-sponsor");
}
