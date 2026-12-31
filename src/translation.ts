import { z } from "zod";

export const fonts = [
	"Alegreya",
	"Cinzel",
	"Cormorant Garamond",
	"EB Garamond",
	"Literata",
	"Lora",
	"Montserrat",
	"Noto Sans",
	"Noto Sans Symbols 2",
	"Noto Serif",
	"Old Standard TT",
	"Open Sans",
	"Oswald",
	"PT Sans",
	"PT Serif",
	"Playfair Display",
	"Roboto",
	"Roboto Condensed",
	"Roboto Mono",
	"Source Serif 4"
] as const;

export const fallbackFont = "Noto Sans";

export function isBundledFont(font: string) {
	return fonts.some((family) => family === font);
}

export function fontFamily(font: string) {
	const fallback = `"${fallbackFont} Variable", "Noto Sans Symbols 2", sans-serif`;
	if (!isBundledFont(font) || font === fallbackFont) return fallback;
	const fixed = ["PT Sans", "PT Serif", "Old Standard TT", "Noto Sans Symbols 2"].includes(font);
	return `"${font}${fixed ? "" : " Variable"}", ${fallback}`;
}

export const paletteLimit = 24;
export const rowLimit = 40;
export const columnLimit = 12;
export const pageUnits = 10000;
export const minSide = 100;
export const trackingMin = -0.2;
export const trackingMax = 1;
const color = z.string().regex(/^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/);
const side = z.int().min(minSide).max(pageUnits);
const offset = z
	.int()
	.nonnegative()
	.max(pageUnits - minSide);
const base = {
	id: z.int().positive().describe("Unique across all pages."),
	page: z.int().positive().describe("One-based PDF page number, at most pageCount."),
	x: offset,
	y: offset,
	width: side,
	height: side
};
const points = z.number().min(0).max(144);
const weight = z.number().min(0.001).max(100000);
const alignment = z.enum(["left", "center", "right", "justify"]);
const mask = z
	.union([z.enum(["pdfText", "sample"]), color])
	.optional()
	.describe(
		"Restore paper without native PDF text, sample the edge color, or fill with a hex color inside the layer."
	);
const run = z.strictObject({
	text: z.string(),
	bold: z.boolean().optional(),
	italic: z.boolean().optional(),
	underline: z.boolean().optional()
});
export type Run = z.infer<typeof run>;
export const languageTag = /^[A-Za-z]{2,8}(-[A-Za-z0-9]{1,8})*$/;
const typography = {
	color,
	font: z
		.string()
		.trim()
		.min(1)
		.max(128)
		.regex(/^[A-Za-z0-9\u00c0-\uffff][A-Za-z0-9\u00c0-\uffff .&'+_-]*$/)
		.describe(`Font family name. Unavailable families render in ${fallbackFont}.`),
	size: z.number().min(4).max(144).describe("Font size in PDF points."),
	lineHeight: z.number().min(0.8).max(3).describe("Multiplier of the font size."),
	tracking: z
		.number()
		.min(trackingMin)
		.max(trackingMax)
		.default(0)
		.describe("Extra letter spacing in em."),
	bold: z.boolean(),
	italic: z.boolean(),
	underline: z.boolean(),
	align: alignment,
	verticalAlign: z.enum(["top", "middle", "bottom"]).optional(),
	firstLineIndent: points.optional(),
	paragraphSpacing: points.optional(),
	language: z.string().regex(languageTag).max(63).optional(),
	hyphenation: z.enum(["auto", "manual", "none"]).optional(),
	minTracking: z
		.number()
		.min(trackingMin)
		.max(trackingMax)
		.optional()
		.describe("Optional auto-fit tracking floor in em, applied first."),
	minLineHeight: z
		.number()
		.min(0.8)
		.max(3)
		.optional()
		.describe("Optional line-height floor applied before size reduction."),
	minSize: z
		.number()
		.min(4)
		.max(144)
		.optional()
		.describe("Auto-fit floor in PDF points. Defaults to 9 and never enlarges text."),
	autoFit: z.boolean().describe("Shrink text as needed to fit its box.")
};
export const styleNameLimit = 64;
export const textFormatting = z.object(typography);
const styleSchema = z.strictObject({
	name: z.string().trim().min(1).max(styleNameLimit),
	formatting: textFormatting.strict()
});

const layerSchema = z.discriminatedUnion("kind", [
	z.strictObject({ ...base, kind: z.literal("background"), color }),
	z
		.strictObject({
			...base,
			kind: z.literal("text"),
			...typography,
			mask,
			text: z.string().optional(),
			runs: z.array(run).min(1).optional()
		})
		.refine((l) => (l.text === undefined) !== (l.runs === undefined), "Supply either text or runs.")
		.meta({ oneOf: [{ required: ["text"] }, { required: ["runs"] }] }),
	z
		.strictObject({
			...base,
			kind: z.literal("table"),
			...typography,
			mask,
			header: z.boolean(),
			columnWidths: z
				.array(weight)
				.min(1)
				.max(columnLimit)
				.optional()
				.describe("One relative weight per column. Defaults to equal widths."),
			rowHeights: z
				.array(weight)
				.min(1)
				.max(rowLimit)
				.optional()
				.describe("One relative weight per row. Defaults to equal heights."),
			columnAlignments: z.array(alignment).min(1).max(columnLimit).optional(),
			padding: z.strictObject({ horizontal: points, vertical: points }).optional(),
			border: z.strictObject({ width: z.number().min(0).max(12), color }).optional(),
			headerBackground: color.nullable().optional(),
			cells: z
				.array(z.array(z.string()).min(1).max(columnLimit))
				.min(1)
				.max(rowLimit)
				.refine((rows) => rows.every((row) => row.length === rows[0].length))
				.describe("Rows of plain text cells. Every row must have the same number of columns.")
		})
		.refine(
			(t) =>
				(!t.columnWidths || t.columnWidths.length === t.cells[0]?.length) &&
				(!t.columnAlignments || t.columnAlignments.length === t.cells[0]?.length) &&
				(!t.rowHeights || t.rowHeights.length === t.cells.length),
			"Table dimensions must match the cell grid."
		)
]);

const schema = z
	.strictObject({
		version: z.literal(1),
		sourceSha256: z
			.string()
			.regex(/^[a-f0-9]{64}$/)
			.optional(),
		pageCount: z
			.int()
			.positive()
			.describe("Total pages in the original PDF, including untranslated pages."),
		palette: z
			.array(color)
			.max(paletteLimit)
			.refine((colors) => new Set(colors).size === colors.length)
			.meta({ uniqueItems: true }),
		styles: z
			.array(styleSchema)
			.refine((styles) => new Set(styles.map((style) => style.name)).size === styles.length)
			.optional()
			.describe(
				"Reusable formatting presets with unique names. Each layer carries its own formatting."
			),
		layers: z
			.array(layerSchema)
			.describe("Back to front. Backgrounds always render below text and tables.")
	})
	.refine(
		({ pageCount, layers }) =>
			new Set(layers.map((layer) => layer.id)).size === layers.length &&
			layers.every(
				(layer) =>
					layer.page <= pageCount &&
					layer.x + layer.width <= pageUnits &&
					layer.y + layer.height <= pageUnits
			),
		"Layer IDs must be unique and all boxes must fit on existing PDF pages."
	);

export function translationJsonSchema() {
	return {
		...schema.toJSONSchema({ io: "input" }),
		title: "Translation Overlay v1",
		description: `Overlay data only. Use integer coordinates from the top left of the displayed PDF page. Each axis spans 0 to ${pageUnits}. Both x + width and y + height must be at most ${pageUnits}.`
	};
}

export type Translation = z.infer<typeof schema>;
export type TextStyle = z.infer<typeof styleSchema>;
export type Layer = z.infer<typeof layerSchema>;
export type Kind = Layer["kind"];
export type Box = Pick<Layer, "x" | "y" | "width" | "height">;
export type Point = Pick<Box, "x" | "y">;

export function blank(pageCount: number): Translation {
	return {
		version: 1,
		pageCount,
		palette: ["#ffffff", "#000000"],
		layers: []
	};
}

export function readTranslation(json: string, pageCount?: number) {
	const result = schema.safeParse(JSON.parse(json));
	if (!result.success) {
		const issue = result.error.issues[0];
		throw new Error(
			`Invalid translation at ${issue.path.join(".") || "document"}. ${issue.message}`
		);
	}
	if (pageCount !== undefined && result.data.pageCount !== pageCount) {
		throw new Error(
			`This translation needs a ${result.data.pageCount}-page PDF. The open PDF has ${pageCount} pages.`
		);
	}
	return result.data;
}

export function checkSource(data: Translation, sha256: string) {
	if (data.sourceSha256 && data.sourceSha256 !== sha256)
		throw new Error("The PDF checksum does not match this translation. Open the matching edition.");
}
