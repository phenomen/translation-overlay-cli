import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { bundle } from "../scripts/overlay-bundle.ts";
import { pageNumbers } from "../scripts/pdf-overlay.ts";
import { blank, fontFamily, readTranslation } from "../src/translation.ts";

test("page ranges preserve order, deduplicate and enforce PDF bounds", () => {
	assert.deepEqual(pageNumbers(3), [1, 2, 3]);
	assert.deepEqual(pageNumbers(5, "4,1-3,2"), [4, 1, 2, 3]);
	for (const range of ["0", "4-2", "1-6", "2,", "x"]) {
		assert.throws(() => pageNumbers(5, range), /Invalid PDF page range/);
	}
});

test("unbundled fonts are preserved in overlays and fall back to Noto Sans for rendering", () => {
	const formatting = {
		font: "Atkinson Hyperlegible",
		size: 12,
		lineHeight: 1.3,
		color: "#000000",
		align: "left",
		bold: false,
		italic: false,
		underline: false,
		autoFit: true
	};
	const block = { ...formatting, page: 1, x: 0, y: 0, width: 2000, height: 1000 };
	const overlay = {
		...blank(1),
		layers: [
			{ ...block, id: 1, kind: "text", text: "Title" },
			{ ...block, id: 2, y: 1000, kind: "table", header: false, cells: [["Cell"]] }
		],
		styles: [{ name: "Body", formatting }]
	};
	const data = readTranslation(JSON.stringify(overlay));
	assert.partialDeepStrictEqual(data, overlay);
	assert.equal(fontFamily(formatting.font), fontFamily("Noto Sans"));
	assert.match(fontFamily("Noto Sans"), /^"Noto Sans Variable"/);
	assert.match(fontFamily("PT Serif"), /^"PT Serif"/);
	assert.match(fontFamily("Lora"), /^"Lora Variable"/);
	for (const font of [" ", "A".repeat(129), "url(x)", "Lora, serif"]) {
		assert.throws(() => readTranslation(JSON.stringify({
			...overlay, layers: [{ ...overlay.layers[0], font }]
		})), /layers.0.font/);
	}
});

test("the local renderer bundles its entry point, stylesheet and fonts", async () => {
	const assets = await bundle();
	const html = assets.get("/")!.toString();
	const script = html.match(/<script type="module" src="([^"]+)"/);
	const style = html.match(/<link rel="stylesheet" href="([^"]+)"/);
	assert.ok(script && assets.has(script[1]));
	assert.ok(style && assets.has(style[1]));
	assert.ok([...assets.keys()].some((name) => name.endsWith(".woff2")));
});

function samplePdf() {
	const stream = "0.5 0.5 0.5 rg 0 0 200 300 re f 0 0 0 rg BT /F1 17 Tf 20 180 Td (Sample) Tj ET";
	const objects = [
		"<< /Type /Catalog /Pages 2 0 R >>",
		"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
		"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 300] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
		`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
		"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"
	];
	let pdf = "%PDF-1.7\n",
		xref = "xref\n0 6\n0000000000 65535 f \n";
	for (const [i, obj] of objects.entries()) {
		xref += String(pdf.length).padStart(10, "0") + " 00000 n \n";
		pdf += `${i + 1} 0 obj\n${obj}\nendobj\n`;
	}
	return pdf + xref + `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${pdf.length}\n%%EOF`;
}

test("local inspect and validate agree on the source and refuse to overwrite it", () => {
	const dir = mkdtempSync(join(tmpdir(), "translation-overlay-"));
	try {
		const pdf = join(dir, "book.pdf"),
			json = join(dir, "translation.json");
		writeFileSync(pdf, samplePdf());
		const cli = (...args: string[]) =>
			JSON.parse(
				execFileSync(process.execPath, ["scripts/pdf-overlay.ts", ...args], { encoding: "utf8" })
			);
		const layout = cli("inspect", pdf, "--pages", "1");
		assert.partialDeepStrictEqual(layout.pages[0], {
			width: 200,
			height: 300,
			blocks: [{ text: "Sample", baseline: { x: 20, y: 120 } }]
		});
		writeFileSync(json, JSON.stringify({ ...blank(1), sourceSha256: layout.sourceSha256 }));
		assert.partialDeepStrictEqual(cli("validate", json, "--pdf", pdf), {
			valid: true,
			sourceSha256: layout.sourceSha256
		});
		const failure = spawnSync(
			process.execPath,
			["scripts/pdf-overlay.ts", "validate", json, "--output", pdf],
			{ encoding: "utf8" }
		);
		assert.equal(failure.status, 1);
		assert.match(failure.stderr, /EEXIST/);
		assert.equal(readFileSync(pdf, "utf8"), samplePdf());
		writeFileSync(json, JSON.stringify({ ...blank(1), sourceSha256: "0".repeat(64) }));
		const mismatch = spawnSync(
			process.execPath,
			["scripts/pdf-overlay.ts", "validate", json, "--pdf", pdf],
			{ encoding: "utf8" }
		);
		assert.equal(mismatch.status, 1);
		assert.match(mismatch.stderr, /checksum/);
	} finally {
		rmSync(dir, { force: true, recursive: true });
	}
});
