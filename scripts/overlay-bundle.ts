import { build } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { join } from "node:path";

export async function bundle() {
	const result = await build({
		configFile: false,
		publicDir: false,
		logLevel: "error",
		plugins: [
			svelte({ configFile: false, compilerOptions: { runes: true, experimental: { async: true } } })
		],
		build: {
			write: false,
			cssCodeSplit: false,
			assetsInlineLimit: 0,
			rolldownOptions: { input: join(import.meta.dirname, "overlay-renderer.ts") }
		}
	});
	if (!("output" in result)) throw new Error("Could not bundle the overlay renderer.");
	const assets = new Map<string, Buffer>();
	let head =
		'<meta charset="utf-8"><style>*{box-sizing:border-box;margin:0;padding:0;border:0 solid}</style>';
	for (const file of result.output) {
		assets.set("/" + file.fileName, Buffer.from(file.type === "chunk" ? file.code : file.source));
		if (file.type === "chunk" && file.isEntry)
			head += `<script type="module" src="/${file.fileName}"></script>`;
		if (file.fileName.endsWith(".css")) head += `<link rel="stylesheet" href="/${file.fileName}">`;
	}
	assets.set("/", Buffer.from(`<!doctype html><html><head>${head}</head><body></body></html>`));
	return assets;
}
