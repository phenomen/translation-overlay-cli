<script lang="ts">
	import { edgeColor } from "./paper.js";
	import { pageUnits, type Box } from "./translation.js";

	let { source, box, sample }: { source: HTMLCanvasElement; box: Box; sample: boolean } = $props();
	let canvas: HTMLCanvasElement;
	$effect(() => {
		const sx = source.width / pageUnits,
			sy = source.height / pageUnits;
		const w = box.width * sx,
			h = box.height * sy;
		canvas.width = sample ? 32 : Math.ceil(w);
		canvas.height = sample ? 32 : Math.ceil(h);
		const context = canvas.getContext("2d")!;
		context.drawImage(source, box.x * sx, box.y * sy, w, h, 0, 0, canvas.width, canvas.height);
		if (sample) {
			context.fillStyle = edgeColor(context.getImageData(0, 0, 32, 32).data, 32);
			context.fillRect(0, 0, 32, 32);
		}
	});
</script>

<canvas
	bind:this={canvas}
	aria-hidden="true"
></canvas>

<style>
	canvas {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}
</style>
