<script lang="ts">
	import { fontFamily, type Layer } from "./translation.js";
	import { paragraphs, fitTypography, type Fit } from "./layout.js";
	import "./fonts.css";

	interface Props {
		layer: Exclude<Layer, { kind: "background" }>;
		onfit: (result: Fit | undefined) => void;
	}
	let { layer, onfit }: Props = $props();
	let content: HTMLDivElement;
	let vertical = $derived(layer.verticalAlign ?? (layer.kind === "table" ? "middle" : "top"));

	function tracks(weights: number[] | undefined, count: number) {
		if (!weights) return `repeat(${count}, minmax(0,1fr))`;
		const total = weights.reduce((sum, n) => sum + n, 0);
		return weights.map((n) => `minmax(0,${(100 * n) / total}fr)`).join(" ");
	}

	function overflows(node: HTMLElement) {
		return node.scrollHeight > node.clientHeight || node.scrollWidth > node.clientWidth;
	}
	$effect(() => {
		const current = layer;
		const node = content;
		const report = onfit;
		let active = true;
		function measure() {
			const cells = Array.from(node.querySelectorAll<HTMLElement>(".cell"));
			function apply(size: number, tracking: number, lineHeight: number) {
				node.style.fontSize = size + "px";
				node.style.letterSpacing = tracking + "em";
				node.style.lineHeight = String(lineHeight);
				return !overflows(node) && !cells.some(overflows);
			}
			const result = fitTypography(current, apply);
			apply(result.renderedSize, result.renderedTracking, result.renderedLineHeight);
			const clipped = cells
				.filter(overflows)
				.map((cell) => ({ row: Number(cell.dataset.row), column: Number(cell.dataset.column) }));
			report({
				requestedSize: current.size,
				...result,
				overflow: overflows(node) || clipped.length > 0,
				cells: clipped
			});
		}
		measure();
		document.fonts.ready.then(() => {
			if (active) measure();
		});
		return () => {
			active = false;
			report(undefined);
		};
	});
</script>

<div
	bind:this={content}
	class={["content", { block: layer.kind === "text" }]}
	lang={layer.language}
	style:font-family={fontFamily(layer.font)}
	style:font-weight={layer.bold ? 700 : 400}
	style:font-style={layer.italic ? "italic" : "normal"}
	style:text-align={layer.align}
	style:color={layer.color}
	style:hyphens={layer.hyphenation ?? "manual"}
	style:--vertical={vertical === "middle"
		? "safe center"
		: vertical === "bottom"
			? "safe end"
			: "start"}
	style:--indent="{layer.firstLineIndent ?? 0}px"
	style:--spacing="{layer.paragraphSpacing ?? 0}px"
>
	{#if layer.kind === "text"}
		{#each paragraphs(layer) as line, i (i)}
			<div
				class="paragraph"
				dir="auto"
			>
				{#each line as run, j (j)}<span
						style:font-weight={(run.bold ?? layer.bold) ? 700 : 400}
						style:font-style={(run.italic ?? layer.italic) ? "italic" : "normal"}
						style:text-decoration={(run.underline ?? layer.underline) ? "underline" : "none"}
						>{run.text}</span
					>{:else}<br />{/each}
			</div>
		{/each}
	{:else}
		<table
			style:grid-template-columns={tracks(layer.columnWidths, layer.cells[0].length)}
			style:grid-template-rows={tracks(layer.rowHeights, layer.cells.length)}
			style:--border="{layer.border?.width ?? 1}px solid {layer.border?.color ?? 'currentColor'}"
			style:--padding={layer.padding
				? `${layer.padding.vertical}px ${layer.padding.horizontal}px`
				: "0.2em 0.35em"}
			style:--header={layer.headerBackground === null
				? "transparent"
				: (layer.headerBackground ?? "color-mix(in srgb, currentColor 12%, transparent)")}
			style:text-decoration={layer.underline ? "underline" : "none"}
		>
			<tbody>
				{#each layer.cells as row, i (i)}
					<tr>
						{#each row as cell, j (j)}
							<svelte:element
								this={layer.header && !i ? "th" : "td"}
								class="cell"
								data-row={i + 1}
								data-column={j + 1}
								style:text-align={layer.columnAlignments?.[j] ?? layer.align}
								><div dir="auto">{cell}</div></svelte:element
							>
						{/each}
					</tr>
				{/each}
			</tbody>
		</table>
	{/if}
</div>

<style>
	.content,
	table {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	.block,
	.cell {
		display: flex;
		flex-direction: column;
		justify-content: var(--vertical);
	}
	.paragraph,
	.cell > div {
		flex: none;
		min-width: 0;
	}
	.paragraph {
		text-indent: var(--indent);
	}
	.paragraph + .paragraph {
		margin-top: var(--spacing);
	}
	table {
		display: grid;
		font: inherit;
		color: inherit;
		border-collapse: separate;
		border-spacing: 0;
		border-top: var(--border);
		border-left: var(--border);
	}
	tbody,
	tr {
		display: contents;
	}
	.cell {
		box-sizing: border-box;
		overflow: hidden;
		padding: var(--padding);
		border-bottom: var(--border);
		border-right: var(--border);
	}
	tr :global(th) {
		background: var(--header);
		font-weight: 700;
	}
</style>
