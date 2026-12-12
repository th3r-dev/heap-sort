// What a file is, from its name. Pure, so it runs under `node --test`.
export type Kind = "image" | "video" | "audio" | "pdf" | "sheet" | "other";

const MB = 1024 * 1024;

export function kind(name: string): Kind {
	const ext = name.slice(name.lastIndexOf(".") + 1).toLowerCase();
	if (/^(png|jpe?g|webp|gif|svg|avif|bmp)$/.test(ext)) return "image";
	if (/^(mp4|webm|mov|mkv|ogv)$/.test(ext)) return "video";
	if (/^(m4a|mp3|wav|ogg|flac|aac)$/.test(ext)) return "audio";
	if (ext === "pdf") return "pdf";
	if (/^(xlsx?|csv)$/.test(ext)) return "sheet";
	return "other";
}

export const ICONS: Record<Kind, string> = { image: "image", video: "film", audio: "audio-lines", pdf: "file-text", sheet: "sheet", other: "file" };

/** Next index when stepping through a list, wrapping at both ends. */
export const step = (i: number, d: number, n: number) => (i + d + n) % n;

export const fmtSize = (n: number) =>
	n >= 1024 * MB ? `${(n / 1024 / MB).toFixed(1)} GB` : n >= MB ? `${(n / MB).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
