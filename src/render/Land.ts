import { BufferAttribute, BufferGeometry, DataTexture, DataUtils, HalfFloatType, LinearFilter, Mesh, RGFormat } from 'three';
import { createTerrainMaterial, terrainUniforms } from '../line/render/TerrainMaterial';
import type { Hill } from '../world/Hill';
import { forest, ground, halfWidth, SECOND } from '../world/Land';

export const range = (a: number, b: number, step: number) => Array.from({ length: Math.ceil((b - a) / step) + 1 }, (_, i) => Math.min(b, a + i * step));

/** rows × columns of points as one sheet, facing up; forward is −z: world z = −x of the profile */
export function grid(xs: number[], sides: number[], at: (x: number, s: number) => [number, number, number]) {
	const pos: number[] = [];
	const index: number[] = [];
	for (const x of xs) for (const s of sides) pos.push(...at(x, s));
	const w = sides.length;
	for (let i = 0; i < xs.length - 1; i++)
		for (let j = 0; j < w - 1; j++) {
			const a = i * w + j;
			index.push(a, a + 1, a + w, a + 1, a + w + 1, a + w);
		}
	const g = new BufferGeometry();
	g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
	g.setIndex(index);
	g.computeVertexNormals();
	return g;
}

/** from `a` outwards, the steps growing to `most` */
function outwards(a: number, to: number, step: number, most: number) {
	const out: number[] = [];
	for (let v = a + step; v < to; v += step = Math.min(most, step * 1.25)) out.push(v);
	return [...out, to];
}

/** the snow from the hill to the last mountain, one mesh: fine on the hill, coarse far out */
export function buildLand(hill: Hill) {
	const near = range(-150, hill.end + 60, 1.5);
	const xs = [...outwards(150, 4500, 2, 110).map((v) => -v).reverse(), ...near, ...outwards(hill.end + 60, 7500, 2, 110)];
	const inside = range(-1, 1, 0.1);
	const outside = outwards(0, 6500, 1, 110);
	// a column inside the strip is a share of its width (−1..1), outside it m past its edge
	const cols = [...outside.map((v) => -v - 1).reverse(), ...inside, ...outside.map((v) => v + 1)];
	const place = (x: number, c: number) => {
		// past the hill the strip's columns fan out, or they'd be slivers on the far mountains
		const half = halfWidth(hill, x) + 0.3 * (Math.max(0, x - hill.end - 60) + Math.max(0, -150 - x));
		return Math.abs(c) <= 1 ? c * half : Math.sign(c) * (half + Math.abs(c) - 1);
	};
	const g = grid(xs, cols, (x, c) => {
		const side = place(x, c);
		return [side, ground(hill, x, side), -x];
	});
	const pos = g.getAttribute('position');
	const biome = new Float32Array(pos.count * 4);
	for (let i = 0; i < pos.count; i++) {
		const f = forest(hill, -pos.getZ(i), pos.getX(i), pos.getY(i));
		biome[i * 4] = 1 - f;
		biome[i * 4 + 1] = f;
	}
	g.setAttribute('biome', new BufferAttribute(biome, 4));
	groom(hill);
	const mesh = new Mesh(g, createTerrainMaterial());
	mesh.receiveShadow = true;
	mesh.frustumCulled = false;
	return mesh;
}

/** the prepared strip as Line's snow knows a piste: m from its middle, and where the groomer's ridges are */
function groom(hill: Hill) {
	const u = terrainUniforms;
	const side0 = -64;
	const x0 = -10;
	const cols = 128;
	const rows = Math.ceil(hill.end + 30);
	const data = new Uint16Array(cols * rows * 2);
	for (let r = 0; r < rows; r++)
		for (let c = 0; c < cols; c++) {
			const x = x0 + r + 0.5;
			const side = side0 + c + 0.5;
			const own = Math.max(Math.abs(side) - halfWidth(hill, x), 0.5 - x, x - hill.end);
			const second = Math.max(Math.abs(side - SECOND.side) - SECOND.half, SECOND.x + 1 - x, x - hill.U.x);
			const past = Math.min(own, second);
			data[(r * cols + c) * 2] = DataUtils.toHalfFloat(u.uPisteHalf.value + past);
			data[(r * cols + c) * 2 + 1] = DataUtils.toHalfFloat(1);
		}
	const map = new DataTexture(data, cols, rows, RGFormat, HalfFloatType);
	map.minFilter = map.magFilter = LinearFilter;
	map.needsUpdate = true;
	u.uArea.value = 1;
	u.uAreaMap.value = map;
	u.uAreaBox.value.set(side0, -x0, cols, rows);
}
