// Local entry point for the CLI. The page and its resources are supplied from memory.
import { mount, tick, unmount } from "svelte";
import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from "pdfjs-dist";
import type { Fit } from "../src/layout.js";
import { renderPaper, textFilter } from "../src/paper.js";
import Surface from "../src/Surface.svelte";
import type { Translation } from "../src/translation.js";

let pdf: PDFDocumentProxy;
let surface: ReturnType<typeof mount> | undefined;
let translation: Translation;
async function openOverlay(data: Translation) {
	GlobalWorkerOptions.workerSrc = "/worker.mjs";
	const root = location.origin + "/pdfjs/";
	pdf = await getDocument({
		data: await (await fetch("/book.pdf")).arrayBuffer(),
		cMapUrl: root + "cmaps/",
		standardFontDataUrl: root + "standard_fonts/",
		iccUrl: root + "iccs/",
		wasmUrl: root + "wasm/"
	}).promise;
	if (pdf.numPages !== data.pageCount) throw new Error("Page count mismatch.");
	translation = data;
}
async function drawPage(number: number) {
	if (surface) await unmount(surface);
	const layers = translation.layers
		.filter((layer) => layer.page === number)
		.sort((a, b) => Number(b.kind === "background") - Number(a.kind === "background"));
	const measurements = new Map<number, Fit>();
	const page = await pdf.getPage(number);
	const { width, height } = page.getViewport({ scale: 1 });
	const original = document.createElement("canvas");
	original.style.cssText = "display:block;width:100%;height:100%";
	await renderPaper(page, original).promise;
	let clean: HTMLCanvasElement | undefined;
	if (layers.some((l) => l.kind !== "background" && l.mask === "pdfText")) {
		clean = document.createElement("canvas");
		await renderPaper(page, clean, await textFilter()).promise;
	}
	const target = document.body;
	target.style.cssText = `position:relative;width:${width}px;height:${height}px;overflow:hidden`;
	target.replaceChildren(original);
	surface = mount(Surface, {
		target,
		props: { layers, measurements, original, clean }
	});
	await tick();
	// Force initial layout before waiting for all font loads and the final fit pass.
	target.getBoundingClientRect();
	await document.fonts.ready;
	await tick();
	page.cleanup();
	const fits = layers.flatMap((l) => {
		if (l.kind === "background") return [];
		const fit = measurements.get(l.id);
		if (!fit) throw new Error("Missing fit result for layer " + l.id);
		return [{ page: number, layerId: l.id, ...fit }];
	});
	return { width, height, fits };
}
Object.assign(window, { openOverlay, drawPage });
export type Renderer = { openOverlay: typeof openOverlay; drawPage: typeof drawPage };
