<script lang="ts">
	import Content from "./Content.svelte";
	import Mask from "./Mask.svelte";
	import type { Fit } from "./layout.js";
	import { pageUnits, type Layer } from "./translation.js";

	interface Props {
		layers: Layer[];
		measurements: Map<number, Fit>;
		original: HTMLCanvasElement;
		clean?: HTMLCanvasElement;
	}

	let { layers, measurements, original, clean }: Props = $props();
</script>

{#each layers as layer (layer.id)}
	<div
		class="box"
		style:left="{(100 * layer.x) / pageUnits}%"
		style:top="{(100 * layer.y) / pageUnits}%"
		style:width="{(100 * layer.width) / pageUnits}%"
		style:height="{(100 * layer.height) / pageUnits}%"
		style:background-color={layer.kind === "background"
			? layer.color
			: layer.mask?.startsWith("#")
				? layer.mask
				: undefined}
	>
		{#if layer.kind !== "background"}
			{const source = $derived(
				layer.mask === "sample" ? original : layer.mask === "pdfText" ? clean : undefined
			)}
			{#if source}
				<Mask {source} box={layer} sample={layer.mask === "sample"} />
			{/if}
			<Content
				{layer}
				onfit={(fit) => {
					if (fit) measurements.set(layer.id, fit);
					else measurements.delete(layer.id);
				}}
			/>
		{/if}
	</div>
{/each}

<style>
	.box {
		position: absolute;
	}
</style>
