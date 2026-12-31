# Translation Overlay CLI

Inspect a local PDF, validate a Translation Overlay v1 JSON file, check whether translated text fits and render page previews. The CLI leaves the PDF unchanged. You supply the translation.

## Install

Use Git and npm with Node.js 24.15 or later in the 24.x line, or Node.js 26.

```sh
git clone --depth 1 https://github.com/phenomen/translation-overlay-cli.git
cd translation-overlay-cli
npm ci
```

Only `audit` and `render` need Chrome or Chromium. If the CLI cannot find your installation, set `CHROMIUM_PATH` to the full path of the executable. For example, in Windows PowerShell run `$env:CHROMIUM_PATH = 'C:\Program Files\Google\Chrome\Application\chrome.exe'`. The renderer runs headlessly and serves the PDF, fonts and other resources from local files and memory. No server is required.

## Commands

Run these commands from the repository root. Replace the example paths with paths to your own files outside the checkout. Use fresh output names. Existing files are never overwritten.

```sh
node scripts/pdf-overlay.ts inspect book.pdf --pages 14 --output layout.json
node scripts/pdf-overlay.ts validate translation.json --pdf book.pdf
node scripts/pdf-overlay.ts audit book.pdf translation.json --output audit.json
node scripts/pdf-overlay.ts render book.pdf translation.json --pages 1-3,14 --output previews/
```

Page numbers start at 1. Omit `--pages` for the entire book. JSON goes to standard output unless a file is specified.

- **Inspect** extracts native text fragments, baselines and dimensions in displayed page points, measured from the top left. Font names are PDF.js identifiers and fallback families. Scans require separate OCR. Copy `sourceSha256` into a translation to bind it to the exact PDF.
- **Validate** checks the overlay format, page bounds, layer IDs and table dimensions. With `--pdf`, it also checks the page count and any supplied fingerprint.
- **Audit** reports per-layer measurements in `fits`, clipped layers in `overflow` and excessive size reductions in `excessiveShrink`. It flags sizes below 80% of the requested size or reductions below 9 pt. Cell rows and columns start at 1. Check these arrays even on exit code zero. You can search the editor for `#396` to find layer 396.
- **Render** writes one PNG per selected page at two pixels per PDF point and prints the same measurements as audit. Check the images for missing glyphs, exposed source text, incorrect masks, alignment and unintended overlap. Hyphenation and fallback fonts can vary across operating systems.

Keep the PDF, extracted text and previews private. Share only the translation JSON.

## File format

Use the requested font family name in text layers, tables and saved styles. If the family is unavailable, audit and render use the bundled Noto Sans and leave the JSON unchanged. Recheck text fit after adding the requested font.

An empty overlay for a one-page PDF looks like this.

```json
{ "version": 1, "pageCount": 1, "palette": ["#ffffff", "#000000"], "layers": [] }
```

Set `pageCount` to the full PDF page count. Each axis spans 0 to 10000 from the top left of the displayed page. To print the complete JSON Schema, run

```sh
node --input-type=module -e "import { translationJsonSchema } from './src/translation.ts'; console.log(JSON.stringify(translationJsonSchema(), null, 2))"
```

## Development

Run `npm run check` for type checks and `npm test` for the CLI tests and renderer build. These checks work without Chrome.
