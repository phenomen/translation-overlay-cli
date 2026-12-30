import type { PDFPageProxy } from "pdfjs-dist";
type OperationsFilter = NonNullable<Parameters<PDFPageProxy["render"]>[0]["operationsFilter"]>;

export function renderPaper(
	page: PDFPageProxy,
	canvas: HTMLCanvasElement,
	operationsFilter?: OperationsFilter
) {
	const { width, height } = page.getViewport({ scale: 1 });
	const scale = Math.min(3, 8192 / Math.max(width, height), Math.sqrt(14000000 / (width * height)));
	const viewport = page.getViewport({ scale });
	canvas.width = Math.ceil(viewport.width);
	canvas.height = Math.ceil(viewport.height);
	return page.render({ canvas, viewport, operationsFilter });
}

export async function textFilter(): Promise<OperationsFilter> {
	const { OPS } = await import("pdfjs-dist");
	const text = new Set<number>([
		OPS.showText,
		OPS.showSpacedText,
		OPS.nextLineShowText,
		OPS.nextLineSetSpacingShowText
	]);
	return (index, list) => !text.has(list.fnArray[index]);
}

export function edgeColor(data: Uint8ClampedArray, side: number) {
	const channels: number[][] = [[], [], []];
	for (let y = 0; y < side; y++)
		for (let x = 0; x < side; x++) {
			if (x && y && x < side - 1 && y < side - 1) continue;
			for (let c = 0; c < 3; c++) channels[c].push(data[4 * (y * side + x) + c]);
		}
	return `rgb(${channels.map((values) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)]).join(",")})`;
}
