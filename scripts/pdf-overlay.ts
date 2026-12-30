import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile, writeFile, mkdir, stat } from "node:fs/promises";
import { join, extname } from "node:path";
import { parseArgs } from "node:util";
import {
	readTranslation,
	checkSource,
	type Translation
} from "../src/translation.ts";
import { excessiveShrink } from "../src/layout.ts";
import type { Renderer } from "./overlay-renderer.ts";

const help = `node scripts/pdf-overlay.ts inspect book.pdf [--pages 1-3,5] [--output layout.json]
node scripts/pdf-overlay.ts validate translation.json [--pdf book.pdf]
node scripts/pdf-overlay.ts render book.pdf translation.json --output previews/ [--pages 1-3,5]
node scripts/pdf-overlay.ts audit book.pdf translation.json [--pages 1-3,5] [--output report.json]`;

export function pageNumbers(count: number, range?: string) {
	if (range === undefined) return Array.from({ length: count }, (_, i) => i + 1);
	const pages = new Set<number>();
	for (const part of range.split(",")) {
		const match = /^(\d+)(?:-(\d+))?$/.exec(part);
		const start = Number(match?.[1]),
			end = Number(match?.[2] ?? start);
		if (!match || start < 1 || end < start || end > count)
			throw new Error("Invalid PDF page range " + part);
		for (let i = start; i <= end; i++) pages.add(i);
	}
	return [...pages];
}

async function inspect(bytes: Buffer, range?: string, layout = false) {
	const { getDocument, Util } = await import("pdfjs-dist/legacy/build/pdf.mjs");
	const root = join(import.meta.dirname, "../node_modules/pdfjs-dist/");
	const task = getDocument({
		data: new Uint8Array(bytes),
		verbosity: 0,
		standardFontDataUrl: root + "standard_fonts/",
		cMapUrl: root + "cmaps/",
		wasmUrl: root + "wasm/"
	});
	try {
		const pdf = await task.promise;
		const pages = [];
		if (layout)
			for (const number of pageNumbers(pdf.numPages, range)) {
				const page = await pdf.getPage(number);
				const viewport = page.getViewport({ scale: 1 });
				const { items, styles } = await page.getTextContent();
				const blocks = items.flatMap((item) => {
					if (!("str" in item) || !item.str.trim()) return [];
					const [a, b, c, d, x, y] = Util.transform(viewport.transform, item.transform);
					return [
						{
							text: item.str,
							baseline: { x, y },
							width: item.width * viewport.scale,
							height: Math.hypot(c, d),
							angle: (Math.atan2(b, a) * 180) / Math.PI,
							font: item.fontName,
							family: styles[item.fontName]?.fontFamily
						}
					];
				});
				pages.push({
					page: number,
					width: viewport.width,
					height: viewport.height,
					rotation: viewport.rotation,
					blocks
				});
				page.cleanup();
			}
		return { pageCount: pdf.numPages, pages };
	} finally {
		await task.destroy();
	}
}

const types: Record<string, string> = {
	"": "text/html",
	".js": "text/javascript",
	".mjs": "text/javascript",
	".css": "text/css",
	".woff2": "font/woff2",
	".wasm": "application/wasm",
	".pdf": "application/pdf"
};
async function render(bytes: Buffer, data: Translation, range?: string, directory?: string) {
	const { chromium } = await import("playwright-core");
	const { bundle } = await import("./overlay-bundle.ts");
	const assets = await bundle();
	const pdfRoot = join(import.meta.dirname, "../node_modules/pdfjs-dist");
	assets.set("/book.pdf", bytes);
	assets.set("/worker.mjs", await readFile(join(pdfRoot, "build/pdf.worker.min.mjs")));
	const executablePath =
		process.env.CHROMIUM_PATH ||
		[
			"/usr/bin/chromium",
			"/usr/bin/google-chrome-stable",
			"/usr/bin/google-chrome",
			"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
		].find((p) => existsSync(p));
	const browser = await chromium.launch({ executablePath, headless: true }).catch((error) => {
		throw new Error(
			"Cannot launch local Chromium. Set CHROMIUM_PATH to its executable. " + error.message
		);
	});
	try {
		const context = await browser.newContext({ deviceScaleFactor: 2, serviceWorkers: "block" });
		const origin = "https://overlay.invalid";
		await context.route("**/*", async (route) => {
			const url = new URL(route.request().url());
			if (url.origin !== origin) return route.abort();
			const path = url.pathname;
			let body = assets.get(path);
			if (/^\/pdfjs\/(cmaps|iccs|standard_fonts|wasm)\/[\w.-]+$/.test(path)) {
				body = await readFile(join(pdfRoot, path.slice(7))).catch(() => undefined);
			}
			if (!body) return route.abort();
			return route.fulfill({
				body,
				contentType: types[extname(path)] ?? "application/octet-stream"
			});
		});
		const page = await context.newPage();
		await page.goto(origin);
		await page.evaluate(
			async (overlay) => (window as unknown as Renderer).openOverlay(overlay),
			data
		);
		const pages = pageNumbers(data.pageCount, range);
		const fits = [];
		if (directory) await mkdir(directory, { recursive: true });
		for (const number of pages) {
			const frame = await page.evaluate((n) => (window as unknown as Renderer).drawPage(n), number);
			fits.push(...frame.fits);
			if (directory) {
				const { width, height } = frame;
				if (width * height > 25000000 || Math.max(width, height) > 15000)
					throw new Error("Page too large for PNG output.");
				await page.setViewportSize({ width: Math.ceil(width), height: Math.ceil(height) });
				const image = await page.screenshot({ type: "png" });
				await writeFile(
					join(directory, "page-" + String(number).padStart(3, "0") + ".png"),
					image,
					{ flag: "wx" }
				);
			}
		}
		return {
			pages,
			fits,
			overflow: fits.filter((f) => f.overflow),
			excessiveShrink: fits.filter(excessiveShrink)
		};
	} finally {
		await browser.close();
	}
}

async function main() {
	const {
		values,
		positionals: [command, file, translation, ...rest]
	} = parseArgs({
		allowPositionals: true,
		options: {
			pages: { type: "string" },
			output: { type: "string" },
			pdf: { type: "string" },
			help: { type: "boolean", short: "h" }
		}
	});
	if (values.help) {
		console.log(help);
		return;
	}
	const preview = command === "render" || command === "audit";
	if (
		!file ||
		rest.length ||
		!["inspect", "validate", "render", "audit"].includes(command) ||
		preview !== !!translation ||
		(command === "render" && !values.output) ||
		(values.pdf && command !== "validate") ||
		(values.pages && command === "validate")
	)
		throw new Error(help);
	const path = command === "validate" ? values.pdf : file;
	const bytes = path ? await readFile(path) : undefined;
	const sourceSha256 = bytes ? createHash("sha256").update(bytes).digest("hex") : undefined;
	const info =
		bytes && !preview ? await inspect(bytes, values.pages, command === "inspect") : undefined;
	let result: unknown;
	if (command === "inspect") result = { sourceSha256, ...info };
	else {
		const json = translation ?? file;
		if ((await stat(json)).size > 32 * 1024 * 1024) throw new Error("Translation exceeds 32 MiB.");
		const data = readTranslation(await readFile(json, "utf8"), info?.pageCount);
		if (sourceSha256) checkSource(data, sourceSha256);
		const summary = {
			valid: true,
			pageCount: data.pageCount,
			layerCount: data.layers.length,
			sourceSha256
		};
		if (preview) {
			const report = await render(
				bytes!,
				data,
				values.pages,
				command === "render" ? values.output : undefined
			);
			result = { ...summary, ...report };
		} else result = summary;
	}
	const message = JSON.stringify(result, null, 2);
	if (values.output && command !== "render")
		await writeFile(values.output, message + "\n", { flag: "wx" });
	else console.log(message);
}
if (import.meta.main)
	main().catch((error) => {
		console.error(JSON.stringify({ valid: false, error: error.message }));
		process.exitCode = 1;
	});
