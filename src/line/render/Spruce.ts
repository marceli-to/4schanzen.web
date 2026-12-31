import {
	BufferAttribute,
	BufferGeometry,
	Color,
	DataTexture,
	DoubleSide,
	Group,
	LinearFilter,
	LinearMipmapLinearFilter,
	Matrix4,
	MeshDepthMaterial,
	MeshStandardMaterial,
	RGBAFormat,
	Vector2,
	Vector3,
} from 'three';
import { patchAtmosphere } from './Atmosphere';
import { CulledMesh, type View } from './CulledMesh';
import { terrainUniforms } from './TerrainMaterial';
import { origin } from './Origin';
import { TREE_SNOW, treeLoad } from './Props';
import { render as R, terrain as terrainConfig, world as W } from '../config';
import { clamp, hash2, smoothstep } from '../core/noise';

/**
 * The winter spruce (config `render.spruces`; the plain ones before it are kept: 'cones'): whorls of drooping boughs with needles, snow lying on them, a bark trunk.
 * All in code: the shapes here, the needles in one small texture (boughTexture). The trees stand where the plain ones
 * do, as big, with the same trunk to run into (Props, Scatter); only the looks differ.
 *
 * Three levels of detail, by the camera's distance to each tree: NEAR (its snow is a layer of its own, a few shapes),
 * MID, and WIDE for the rest of the chunks' trees. NEAR and MID are gathered round the camera (SpruceField), WIDE is
 * drawn per chunk in place of the plain model (Props). From one to the next a tree changes over a few metres, pixel
 * by pixel. Past the chunks FarTrees goes on as before.
 */

/** the spruces with boughs, not the plain cones; winter only */
export const BOUGHS = R.spruces === 'boughs' && terrainConfig.season !== 'summer';

/** m from the camera to which a tree is NEAR and MID; low (phones) has no NEAR */
export const RANGES = { low: [0, 45], medium: [24, 75], high: [36, 105] } as const;
/** m over which one level goes over into the next */
export const BLEND = 7;
/** m the camera moves before the trees round it are gathered again (they are gathered this much further out) */
const STEP = 4;
/** m a tree may reach past its shape as built: the wind, the snow's weight on its boughs (its ball, for the culling) */
const SWAY = 0.5;

/** the same height and width as the plain spruce (Props.pine) */
export const HEIGHT = 7.1;
const FOOT = 1.05;
const REACH = 2.1;

interface Level {
	whorls: number;
	/** boughs in the lowest whorl and the top one */
	boughs: [number, number];
	/** pieces along a bough */
	along: number;
	/** a bough's width by its length */
	wide: number;
	/** twigs hanging under the bough, so it has a side to be seen from */
	hanging: boolean;
	/** points across a bough: 3 for a ridge along it, 2 flat */
	across: 2 | 3;
	/** the snow as its own layer */
	pads: boolean;
	trunk: number;
}
export const LEVELS: Record<'near' | 'mid' | 'wide', Level> = {
	near: { whorls: 18, boughs: [7, 5], along: 3, wide: 0.7, hanging: true, pads: true, trunk: 8, across: 3 },
	mid: { whorls: 14, boughs: [6, 5], along: 2, wide: 0.9, hanging: false, pads: false, trunk: 5, across: 3 },
	wide: { whorls: 10, boughs: [5, 4], along: 1, wide: 1.3, hanging: false, pads: false, trunk: 3, across: 2 },
};
/** how many different NEAR and MID trees there are */
export const SHAPES = 4;

const BARK = 0;
const NEEDLE = 1;
const PAD = 2;
/** the dark inside of the tree, behind the boughs: no sky through it */
const CORE = 0.4;

/** a tree's points, collected */
class Mesher {
	pos: number[] = [];
	nor: number[] = [];
	uv: number[] = [];
	col: number[] = [];
	part: number[] = [];
	idx: number[] = [];
	private n = 0;
	add(p: Vector3, n: Vector3, u: number, v: number, shade: number, part: number, own: number) {
		this.pos.push(p.x, p.y, p.z);
		this.nor.push(n.x, n.y, n.z);
		this.uv.push(u, v);
		this.col.push(shade);
		this.part.push(part, own);
		return this.n++;
	}
	/** a sheet of rows × cols points added row by row, starting at `from` */
	sheet(from: number, rows: number, cols: number) {
		for (let r = 0; r < rows - 1; r++)
			for (let c = 0; c < cols - 1; c++) {
				const a = from + r * cols + c;
				this.idx.push(a, a + 1, a + cols, a + 1, a + cols + 1, a + cols);
			}
	}
	build() {
		const g = new BufferGeometry();
		g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
		g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3));
		g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2));
		g.setAttribute('shade', new BufferAttribute(new Float32Array(this.col), 1));
		g.setAttribute('part', new BufferAttribute(new Float32Array(this.part), 2));
		g.setIndex(this.idx);
		return g;
	}
}

/** a tree's outline: how far its boughs reach at t (0 the lowest, 1 the tip) */
const outline = (t: number) => REACH * (1 - t) ** 0.8 * (0.86 + 0.14 * smoothstep(0, 0.12, t)) + 0.16;

export function spruce(level: Level, seed: number): BufferGeometry {
	const m = new Mesher();
	const rand = (i: number, k: number) => hash2(i, k, seed * 97 + 401);
	const p = new Vector3();
	const n = new Vector3();

	// the trunk, a little wider at the foot
	const rows: [number, number][] = [[0, 0.25], [0.35, 0.17], [HEIGHT * 0.6, 0.085], [HEIGHT - 0.25, 0.015]];
	const t0 = m.pos.length / 3;
	for (const [y, r] of rows)
		for (let i = 0; i <= level.trunk; i++) {
			const a = (i / level.trunk) * Math.PI * 2;
			n.set(Math.cos(a), 0, Math.sin(a));
			m.add(p.set(n.x * r, y, n.z * r), n, i / level.trunk, y / HEIGHT, 0.55 + 0.45 * (1 - smoothstep(0.3, 1.6, y)), BARK, 0);
		}
	m.sheet(t0, rows.length, level.trunk + 1);

	const c0 = m.pos.length / 3;
	const ring = level.trunk + 1;
	for (const [y, k] of [[FOOT + 0.35, 0.22], [HEIGHT * 0.5, 0.3], [HEIGHT - 0.5, 0.25]] as const)
		for (let i = 0; i < ring; i++) {
			const a = (i / level.trunk) * Math.PI * 2;
			const r = outline((y - FOOT) / (HEIGHT - FOOT)) * k;
			n.set(Math.cos(a), 0.3, Math.sin(a)).normalize();
			m.add(p.set(Math.cos(a) * r, y, Math.sin(a) * r), n, 0.3, 0.5, 0.5, CORE, 0.4);
		}
	m.sheet(c0, 3, ring);

	for (let w = 0; w < level.whorls; w++) {
		const t = w / (level.whorls - 0.4);
		// closer together towards the tip
		const y = FOOT + (HEIGHT - 0.35 - FOOT) * (1 - (1 - t) ** 1.12);
		const count = Math.round(level.boughs[0] + (level.boughs[1] - level.boughs[0]) * t);
		const turn = w * 2.399 + rand(w, 1) * 0.5;
		for (let b = 0; b < count; b++) {
			const id = w * 16 + b;
			const a = turn + ((b + (rand(id, 2) - 0.5) * 0.45) / count) * Math.PI * 2;
			const len = outline(t) * (0.84 + 0.26 * rand(id, 3));
			bough(m, level, a, y + (rand(id, 4) - 0.5) * 0.16, len, t, rand(id, 5));
		}
	}
	// the tip: two small sheets crossed, upright
	for (let k = 0; k < 2; k++) {
		const a = k * 1.571 + rand(3, 77);
		const f = m.pos.length / 3;
		for (let i = 0; i < 2; i++)
			for (let j = -1; j <= 1; j += 2) {
				n.set(Math.sin(a) * 0.4, 0.8, Math.cos(a) * 0.4).normalize();
				m.add(p.set(Math.cos(a) * j * 0.2, HEIGHT - 0.95 + i * 0.98, Math.sin(a) * j * 0.2), n, i * 0.98 + 0.01, (j + 1) / 2, 0.9, NEEDLE, 0.5);
			}
		m.sheet(f, 2, 2);
	}
	return m.build();
}

/** one bough: out from the trunk at the angle a and the height y; t: how far up the tree */
function bough(m: Mesher, L: Level, a: number, y: number, len: number, t: number, own: number) {
	const cos = Math.cos(a);
	const sin = Math.sin(a);
	// the snow's weight: out from the trunk nearly level, then bending down, the low ones most; the very top's shoots stand up
	const slope = -0.47 + 0.27 * t ** 1.3 + 0.5 * smoothstep(0.86, 1, t) + (own - 0.5) * 0.14;
	const p = new Vector3();
	const n = new Vector3();
	const height = (s: number) => y + len * slope * s ** 1.45;
	/** a point s along, v across (−1..1), up by h */
	const put = (s: number, v: number, half: number, h: number, u: number, tv: number, shade: number, part: number, up: number) => {
		const d = len * s;
		const x = cos * d - sin * v * half;
		const z = sin * d + cos * v * half;
		// soft, rounded light: out from the tree and up, and a little to the bough's own side
		n.set(cos * 0.62 - sin * v * 0.45, up, sin * 0.62 + cos * v * 0.45).normalize();
		// the lowest ones lie on the snow
		m.add(p.set(x, Math.max(height(s), 0.12) + Math.max(h, -0.2), z), n, u, tv, shade, part, own);
	};
	const half = (len * L.wide) / 2 + 0.05;
	const N = L.along;
	let from = m.pos.length / 3;
	// the needles, a shallow roof along the bough
	for (let i = 0; i <= N; i++) {
		const s = i / N;
		const shade = 0.55 + 0.45 * smoothstep(0.1, 0.85, s);
		for (let v = -1; v <= 1; v += L.across === 3 ? 1 : 2) put(0.02 + s * 0.98, v, half, -Math.abs(v) * half * (L.across === 3 ? 0.42 : 0.2), s, (v + 1) / 2, shade, NEEDLE, 0.6);
	}
	m.sheet(from, N + 1, L.across);
	if (L.hanging) {
		from = m.pos.length / 3;
		const drop = 0.1 + len * 0.2;
		for (let i = 0; i <= N; i++) {
			const s = i / N;
			const shade = 0.5 + 0.35 * smoothstep(0.1, 0.9, s);
			for (let v = 0; v <= 1; v++) put(0.04 + s * 0.92, 0, half, -v * drop, s, 0.5 + v * 0.5, shade * (1 - 0.3 * v), NEEDLE, 0.15);
		}
		m.sheet(from, N + 1, 2);
	}
	if (L.pads) {
		from = m.pos.length / 3;
		const fat = 0.045 + 0.055 * Math.min(1, len / 1.5);
		for (let i = 0; i <= N; i++) {
			const s = i / N;
			const round = Math.sqrt(Math.max(0, 1 - (2 * s - 1) ** 2));
			for (let k = 0; k <= 3; k++) {
				const v = (k / 3) * 2 - 1;
				const over = Math.abs(v) < 0.5 ? fat * (0.55 + round * 0.9) : -0.015;
				put(0.1 + s * 0.88, v * 0.86, half, over - Math.abs(v) * half * 0.36, s, k / 3, 1, PAD, 1.25);
			}
		}
		m.sheet(from, N + 1, 4);
	}
}

const TW = 512;
const TH = 256;

/**
 * A bough from above, drawn in code: u along it (0 at the trunk), v across. Red: the needles' brightness; green: how
 * readily snow lies there; blue: the snow layer's own edge; alpha: needles or nothing.
 */
export function boughPixels(): Uint8Array {
	const a = new Float32Array(TW * TH);
	const lit = new Float32Array(TW * TH);
	/** a stroke from x0, y0 to x1, y1 (pixels), r wide, thinner towards its end */
	const stroke = (x0: number, y0: number, x1: number, y1: number, r: number, l: number) => {
		const L2 = (x1 - x0) ** 2 + (y1 - y0) ** 2 || 1;
		for (let y = Math.max(0, Math.floor(Math.min(y0, y1) - r - 1)); y <= Math.min(TH - 1, Math.max(y0, y1) + r + 1); y++)
			for (let x = Math.max(0, Math.floor(Math.min(x0, x1) - r - 1)); x <= Math.min(TW - 1, Math.max(x0, x1) + r + 1); x++) {
				const t = clamp(((x - x0) * (x1 - x0) + (y - y0) * (y1 - y0)) / L2, 0, 1);
				const d = Math.hypot(x - x0 - t * (x1 - x0), y - y0 - t * (y1 - y0));
				const c = clamp(r * (1 - 0.55 * t) - d + 0.5, 0, 1);
				const i = y * TW + x;
				if (c > 0) lit[i] = lit[i]! * (1 - c) + l * c;
				a[i] = Math.max(a[i]!, c);
			}
	};
	/** a twig with its needles */
	const twig = (x0: number, y0: number, ang: number, len: number, seed: number) => {
		const n = Math.max(3, Math.round(len / 4));
		const c = Math.cos(ang);
		const s = Math.sin(ang);
		for (let i = 0; i <= n; i++) {
			const t = i / n;
			const x = x0 + c * len * t;
			const y = y0 + s * len * t;
			const l = 13 * (1 - 0.45 * t);
			for (const side of [-1, 1]) {
				const k = ang + side * (0.75 + 0.3 * hash2(i, seed, side + 5)) * (1 - 0.35 * t);
				stroke(x, y, x + Math.cos(k) * l, y + Math.sin(k) * l, 2.1, 0.62 + 0.38 * hash2(i, seed, side + 9));
			}
		}
		stroke(x0, y0, x0 + c * len, y0 + s * len, 1.9, 0.5);
	};
	const mid = TH / 2;
	twig(0, mid, 0, TW - 16, 1);
	const N = 21;
	for (let i = 0; i < N; i++) {
		const t = (i + 0.3) / N;
		// the bough's outline: full from early on, to a point
		const reach = (TH / 2 - 14) * Math.min(1, 0.5 + t * 2.4) * (1 - t ** 2.6) ** 0.8;
		for (const side of [-1, 1]) {
			const ang = side * (0.95 - 0.3 * t + 0.2 * (hash2(i, side + 3, 21) - 0.5));
			twig(t * (TW - 24), mid, ang, (reach / Math.sin(Math.abs(ang))) * (0.8 + 0.2 * hash2(i, side + 3, 22)), 40 + i * 2 + side);
		}
	}
	const out = new Uint8Array(TW * TH * 4);
	const blob = (x: number, y: number, k: number) => {
		const X = Math.floor(x);
		const Y = Math.floor(y);
		const u = smoothstep(0, 1, x - X);
		const v = smoothstep(0, 1, y - Y);
		return (hash2(X, Y, k) * (1 - u) + hash2(X + 1, Y, k) * u) * (1 - v) + (hash2(X, Y + 1, k) * (1 - u) + hash2(X + 1, Y + 1, k) * u) * v;
	};
	for (let y = 0; y < TH; y++)
		for (let x = 0; x < TW; x++) {
			const i = y * TW + x;
			const u = x / TW;
			const v = Math.abs((y / (TH - 1)) * 2 - 1);
			const lump = blob(u * 13, y / 24, 31) * 0.6 + blob(u * 30, y / 11, 32) * 0.4;
			const across = v / Math.max(0.05, Math.min(1, 0.5 + u * 2.4) * (1 - u ** 2.6) ** 0.8);
			out[i * 4] = 255 * lit[i]!;
			out[i * 4 + 1] = 255 * clamp(1 - across * 0.75 + (lump - 0.5) * 0.9 * Math.min(1, 0.25 + across), 0, 1);
			out[i * 4 + 2] = 255 * clamp(1 - across * 0.85 + (lump - 0.5) * 1.1 * Math.min(1, across * 1.3) - 0.6 * (1 - smoothstep(0, 0.1, u)), 0, 1);
			out[i * 4 + 3] = 255 * a[i]!;
		}
	return out;
}

let texture: DataTexture | null = null;
function boughTexture() {
	if (texture) return texture;
	texture = new DataTexture(boughPixels(), TW, TH, RGBAFormat);
	texture.magFilter = LinearFilter;
	texture.minFilter = LinearMipmapLinearFilter;
	texture.generateMipmaps = true;
	texture.anisotropy = 4;
	texture.needsUpdate = true;
	return texture;
}

const LOOK = {
	needle: new Color(0x3f6049),
	tip: new Color(0x5a7a58),
	bark: new Color(0x4a3a30),
};
const f3 = (v: number) => v.toFixed(3);
const rgb = (c: Color) => `vec3(${f3(c.r)}, ${f3(c.g)}, ${f3(c.b)})`;

/** where this level begins and ends (m from the camera), −1 for never: set by the quality */
type Range = { value: Vector2 };

/** `cut`: how far down the needles' snow comes under a full load (0 everywhere): less where the snow layer lies over it */
function material(range: Range, cut: number): MeshStandardMaterial {
	const m = new MeshStandardMaterial({ roughness: 0.92, side: DoubleSide });
	return patchAtmosphere(
		m,
		(shader) => {
			shader.uniforms.uBough = { value: boughTexture() };
			shader.uniforms.uRange = range;
			shader.uniforms.uCut = { value: cut };
			shader.uniforms.uArea = terrainUniforms.uArea;
			shader.vertexShader = shader.vertexShader
				.replace(
					'#include <common>',
					`#include <common>
					attribute float shade; attribute vec2 part;
					uniform float uTime; uniform float uArea; uniform vec3 uOrigin; uniform vec3 uCamPos; uniform vec2 uRange;
					varying vec2 vBough; varying vec3 vPart; varying float vLoad; varying vec2 vFade; varying float vUp;`,
				)
				.replace(
					'#include <begin_vertex>',
					`#include <begin_vertex>
					vBough = uv; vPart = vec3(part, shade); vLoad = 0.0; vFade = vec2(1.0, 0.0); vUp = position.y / ${f3(HEIGHT)};
					#ifdef USE_INSTANCING
					{
						vec4 at = modelMatrix * instanceMatrix[3];
						${treeLoad('at.y + uOrigin.y')}
						float d = distance(at.xz, uCamPos.xz);
						vFade.x = uRange.x < 0.0 ? 1.0 : clamp((d - uRange.x) / ${f3(BLEND)}, 0.0, 1.0);
						vFade.y = uRange.y < 0.0 ? 0.0 : clamp((d - uRange.y) / ${f3(BLEND)}, 0.0, 1.0);
						// none of it here: nothing to draw
						if (vFade.x <= 0.0 || vFade.y >= 1.0) transformed *= 0.0;
						// little snow: a thin layer, close on the needles
						if (part.x > 1.5) transformed.y -= 0.07 * (1.0 - smoothstep(0.1, 0.7, vLoad));
						// more snow, more weight on the boughs' ends (never under the snow on the ground)
						if (part.x > 0.5) transformed.y = max(transformed.y - 0.13 * vLoad * uv.x * length(position.xz), min(position.y, 0.1));
						// the wind as in the other props, and the boughs' ends a little by themselves
						float h = max(transformed.y - 1.5, 0.0);
						float ph = uTime * 1.3 + instanceMatrix[3].x * 0.05 + instanceMatrix[3].z * 0.07;
						transformed.x += sin(ph) * h * h * 0.006;
						transformed.z += cos(ph * 0.8) * h * h * 0.004;
						transformed.y += sin(uTime * 2.1 + part.y * 40.0) * 0.02 * uv.x * step(0.5, part.x);
					}
					#endif`,
				);
			shader.fragmentShader = shader.fragmentShader
				.replace(
					'#include <common>',
					`#include <common>
					uniform sampler2D uBough; uniform float uCut;
					varying vec2 vBough; varying vec3 vPart; varying float vLoad; varying vec2 vFade; varying float vUp;`,
				)
				.replace(
					'#include <color_fragment>',
					`
					{
						// from one level of detail to the next: this one's pixels are the ones the other leaves out
						float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
						if (grain >= vFade.x || grain < vFade.y) discard;
						vec4 b = texture2D(uBough, vBough);
						float needles = step(0.5, vPart.x) * step(vPart.x, 1.5), pad = step(1.5, vPart.x);
						vec3 snow = vec3(${TREE_SNOW.color.map(f3).join(', ')});
						if (pad > 0.5) {
							float cut = mix(0.92, 0.2, vLoad) + (vPart.y - 0.5) * 0.3;
							if (b.b < cut) discard;
							diffuseColor.rgb = snow * (0.93 + 0.07 * smoothstep(cut, cut + 0.25, b.b));
						} else if (needles > 0.5) {
							// (smaller in the picture the needles close up into one shape instead of thinning out)
							if (b.a < mix(0.42, 0.24, smoothstep(1.0, 4.0, log2(max(1.0, 512.0 * fwidth(vBough.x)))))) discard;
							vec3 green = mix(${rgb(LOOK.needle)}, ${rgb(LOOK.tip)}, smoothstep(0.55, 1.0, vBough.x) * 0.7);
							diffuseColor.rgb = green * (0.55 + 0.6 * b.r) * vPart.z * (0.86 + 0.28 * vPart.y);
							float cut = mix(1.0, uCut, vLoad) + (vPart.y - 0.5) * 0.3;
							float w = fwidth(b.g) + 0.03;
							float lies = smoothstep(cut - w, cut + w, b.g) * (gl_FrontFacing ? 1.0 : 0.75 * smoothstep(0.35, 0.8, vUp));
							diffuseColor.rgb = mix(diffuseColor.rgb, snow, lies);
							// the underside in the tree's own shade
							if (!gl_FrontFacing) diffuseColor.rgb *= 0.78;
						} else if (vPart.x > 0.2) {
							diffuseColor.rgb = ${rgb(LOOK.needle)} * 0.42;
						} else {
							float s = fract(sin(floor(vBough.x * 16.0) * 12.9898 + floor(vBough.y * 60.0 + floor(vBough.x * 16.0) * 0.37) * 78.233) * 43758.5453);
							diffuseColor.rgb = ${rgb(LOOK.bark)} * (0.7 + 0.5 * s) * vPart.z;
						}
					}`,
				)
				// lit as one soft shape, whichever side of a bough is seen
				.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;')
				.replace(
					'#include <emissivemap_fragment>',
					'#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uSunFogColor * 0.12;',
				);
		},
		'spruce',
	);
}

/** the shadow map's: the needles' own outline */
function depthMaterial(): MeshDepthMaterial {
	const m = new MeshDepthMaterial({ side: DoubleSide });
	m.onBeforeCompile = (shader) => {
		shader.uniforms.uBough = { value: boughTexture() };
		shader.vertexShader = shader.vertexShader
			.replace('#include <common>', '#include <common>\nattribute vec2 part;\nvarying vec3 vBough;')
			.replace('#include <begin_vertex>', '#include <begin_vertex>\nvBough = vec3(uv, part.x);');
		shader.fragmentShader = shader.fragmentShader
			.replace('#include <common>', '#include <common>\nuniform sampler2D uBough;\nvarying vec3 vBough;')
			.replace(
				'#include <map_fragment>',
				'if (vBough.z > 0.5) { vec4 b = texture2D(uBough, vBough.xy); if ((vBough.z > 1.5 ? b.b : b.a) < 0.42) discard; }',
			);
	};
	m.customProgramCacheKey = () => 'spruce-depth';
	return m;
}

const near: Range = { value: new Vector2(-1, 42) };
const mid: Range = { value: new Vector2(42, 125) };
const wide: Range = { value: new Vector2(125, -1) };

/** the rest of the chunks' trees: drawn by Props in place of the plain model, left out where NEAR and MID stand */
export const wideSpruce = () => ({ geo: spruce(LEVELS.wide, 9), mat: material(wide, 0.22) });

const m4 = new Matrix4();

/** a chunk's trees: where its corner is in the world, and each tree's matrix from there (as its InstancedMesh has them) */
export interface Stand {
	base: Vector3;
	mats: ArrayLike<number>;
	count: number;
}

/** which of the shapes a tree has: by its place, to 25 cm */
export const shapeOf = (x: number, z: number) => Math.floor(hash2(Math.floor(x * 4), Math.floor(z * 4), 733) * SHAPES) % SHAPES;

/** the trees near the camera, NEAR and MID, out of all the chunks'; drawn: those in view, and into the shadow map those by
 *  the rider (CulledMesh) */
export class SpruceField {
	readonly group = new Group();
	private meshes: CulledMesh[] = []; // SHAPES of NEAR, then SHAPES of MID
	/** the same trees again, for the shadow map only */
	private shadows: CulledMesh[] = [];
	private depth = depthMaterial();
	private at = new Vector3(Infinity, 0, 0);
	private corner = new Vector3();
	private dirty = true;

	constructor() {
		this.group.name = 'spruces';
		const mats = [material(near, 0.42), material(mid, 0.22)];
		for (let i = 0; i < SHAPES * 2; i++) {
			const isMid = i >= SHAPES;
			const geo = spruce(isMid ? LEVELS.mid : LEVELS.near, 1 + (i % SHAPES));
			this.meshes.push(this.mesh(geo, mats[isMid ? 1 : 0]!, 64));
			this.shadows.push(this.mesh(geo, mats[isMid ? 1 : 0]!, 64, true));
		}
	}

	private mesh(geo: BufferGeometry, mat: MeshStandardMaterial, room: number, shadow = false) {
		if (!geo.boundingSphere) {
			geo.computeBoundingSphere();
			geo.boundingSphere!.radius += SWAY;
		}
		const im = new CulledMesh(geo, mat, room, shadow, shadow);
		im.customDepthMaterial = this.depth;
		im.receiveShadow = true;
		im.live = 0;
		this.group.add(im);
		return im;
	}

	setQuality(q: keyof typeof RANGES) {
		const [a, b] = RANGES[q];
		if (mid.value.y === b && near.value.y === a) return;
		near.value.set(-1, a);
		mid.value.set(a > 0 ? a : -1, b);
		wide.value.set(b, -1);
		this.dirty = true;
	}

	/** the chunks' trees changed */
	touch() {
		this.dirty = true;
	}

	/** x, z: the camera in the world */
	update(x: number, z: number, stands: Iterable<Stand>) {
		if (this.dirty || Math.hypot(x - this.at.x, z - this.at.z) > STEP) this.gather(x, z, stands);
		this.place();
	}

	place() {
		this.group.position.set(this.corner.x - origin.x, -origin.y, this.corner.z - origin.z);
	}

	/** once the camera and the sun are in place: what the frame draws */
	cull(v: View) {
		for (const im of this.meshes) im.cull(v);
		for (const im of this.shadows) im.cull(v);
	}

	private gather(x: number, z: number, stands: Iterable<Stand>) {
		this.dirty = false;
		this.at.set(x, 0, z);
		const S = W.chunkSize;
		// from a chunk's corner: a tree's load of snow goes by its place in its chunk
		this.corner.set(Math.floor(x / S) * S, 0, Math.floor(z / S) * S);
		const nearTo = near.value.y > 0 ? near.value.y + BLEND + STEP : 0;
		const midFrom = mid.value.x > 0 ? mid.value.x - STEP : -1;
		const midTo = mid.value.y + BLEND + STEP;
		const lists: number[][] = this.meshes.map(() => []);
		const all = [...stands];
		all.forEach((st, s) => {
			const dx = Math.max(st.base.x - x, 0, x - st.base.x - S);
			const dz = Math.max(st.base.z - z, 0, z - st.base.z - S);
			if (dx * dx + dz * dz > midTo * midTo) return;
			for (let i = 0; i < st.count; i++) {
				const lx = st.mats[i * 16 + 12]!;
				const lz = st.mats[i * 16 + 14]!;
				const d = Math.hypot(st.base.x + lx - x, st.base.z + lz - z);
				if (d > midTo) continue;
				const k = shapeOf(lx, lz);
				if (d < nearTo) lists[k]!.push(s, i);
				if (d > midFrom) lists[SHAPES + k]!.push(s, i);
			}
		});
		lists.forEach((list, k) => {
			const n = list.length / 2;
			const [im, shadow] = [this.meshes, this.shadows].map((of) => {
				const was = of[k]!;
				if (n <= was.total) return was;
				this.group.remove(was);
				was.dispose();
				return (of[k] = this.mesh(was.geometry, was.material as MeshStandardMaterial, Math.ceil(n * 1.4), of === this.shadows));
			}) as [CulledMesh, CulledMesh];
			for (let j = 0; j < n; j++) {
				const st = all[list[j * 2]!]!;
				const e = m4.fromArray(st.mats, list[j * 2 + 1]! * 16).elements;
				e[12] += st.base.x - this.corner.x;
				e[13] += st.base.y;
				e[14] += st.base.z - this.corner.z;
				im.setMatrixAt(j, m4);
				shadow.setMatrixAt(j, m4);
			}
			im.live = shadow.live = n;
			im.corner.x = shadow.corner.x = this.corner.x;
			im.corner.z = shadow.corner.z = this.corner.z;
		});
	}
}
