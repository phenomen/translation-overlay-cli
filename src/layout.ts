import type { Layer, Run } from "./translation.js";

type TextLayer = Extract<Layer, { kind: "text" }>;

export function paragraphs(layer: TextLayer) {
	const lines: Run[][] = [[]];
	for (const run of layer.runs ?? [{ text: layer.text! }]) {
		for (const [index, text] of run.text.split(/\r\n?|\n/).entries()) {
			if (index) lines.push([]);
			if (text) lines.at(-1)!.push({ ...run, text });
		}
	}
	return lines;
}

export interface Fit {
	renderedTracking: number;
	renderedLineHeight: number;
	requestedSize: number;
	renderedSize: number;
	overflow: boolean;
	cells: { row: number; column: number }[];
}

// Try the requested value, then the floor. Search only if the floor fits.
function reduceToFit(value: number, floor: number, step: number, fits: (n: number) => boolean) {
	if (floor >= value || !fits(floor)) return Math.min(floor, value);
	let low = Math.ceil(floor / step),
		high = Math.ceil(value / step) - 1;
	while (low <= high) {
		const mid = Math.floor((low + high) / 2);
		if (fits(Number((mid * step).toFixed(4)))) low = mid + 1;
		else high = mid - 1;
	}
	return Math.max(floor, Number((high * step).toFixed(4)));
}

export function fitTypography(
	layer: Pick<
		TextLayer,
		"autoFit" | "tracking" | "minTracking" | "lineHeight" | "minLineHeight" | "size" | "minSize"
	>,
	fits: (size: number, tracking: number, lineHeight: number) => boolean
) {
	const { size, autoFit, minSize = 9 } = layer;
	let { tracking, lineHeight } = layer;
	if (autoFit && layer.minTracking !== undefined && !fits(size, tracking, lineHeight))
		tracking = reduceToFit(tracking, layer.minTracking, 0.001, (n) => fits(size, n, lineHeight));
	if (autoFit && layer.minLineHeight !== undefined && !fits(size, tracking, lineHeight))
		lineHeight = reduceToFit(lineHeight, layer.minLineHeight, 0.01, (n) => fits(size, tracking, n));
	const renderedSize = fitSize(size, minSize, autoFit, (n) => fits(n, tracking, lineHeight));
	return { renderedSize, renderedTracking: tracking, renderedLineHeight: lineHeight };
}

export function fitSize(
	size: number,
	minSize: number,
	autoFit: boolean,
	fits: (size: number) => boolean
) {
	if (!autoFit || fits(size)) return size;
	return reduceToFit(size, minSize, 0.1, fits);
}

export function excessiveShrink(fit: Pick<Fit, "requestedSize" | "renderedSize">) {
	return (
		fit.renderedSize < Math.min(9, fit.requestedSize) || fit.renderedSize < fit.requestedSize * 0.8
	);
}
