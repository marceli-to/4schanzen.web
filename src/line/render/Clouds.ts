import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGFormat, UnsignedByteType, type Texture } from 'three';

/**
 * The ski areas' cumulus, summer and winter (docs/PLAN-SUMMER.md, phase 1): one tiling noise texture, read by the sky
 * (Sky.ts: the clouds themselves) and by every lit surface (Atmosphere.ts: their shadows), in world metres, so a shadow
 * on the ground lies under its own cloud. The same noise makes the sea of fog's billows (SEA).
 */
export const CLOUDS = {
	/** the texture covers this much ground (m) and repeats */
	tile: 9000,
	/** the clouds' flat undersides (m above sea level) and how tall the biggest are (m) */
	base: 3000,
	tall: 420,
	/** how far the noise rises over the cover's threshold until a cloud is dense */
	soft: 0.16,
	/** drift (m/s, x and z) */
	wind: [9, -4],
};
/** winter's sea of fog (Settings → Weather, in a ski area): cold air's fog fills the valleys up to a level top */
export const SEA = {
	/** its top (m above sea level): this, or this far over the area's lowest ground where that lies higher */
	top: 1000,
	over: 220,
	/** how high its billows are (m), how deep under the top it is at its thickest (m), and how thick (1/m) */
	wave: 70,
	soft: 45,
	dense: 0.014,
};
/** the fog's top for an area whose lowest ground is at `low` (m) */
export const seaTop = (low: number) => Math.max(SEA.top, low + SEA.over);
const SIZE = 512;

/** periodic value noise: `cells` lattice cells across the tile */
function lattice(seed: number, cells: number) {
	const v = new Float32Array(cells * cells);
	let s = seed >>> 0;
	for (let i = 0; i < v.length; i++) {
		s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0;
		v[i] = ((s ^ (s >>> 13)) >>> 0) / 0xffffffff;
	}
	return (x: number, y: number) => {
		const u = x * cells;
		const w = y * cells;
		const i = Math.floor(u);
		const j = Math.floor(w);
		const f = u - i;
		const g = w - j;
		const a = f * f * (3 - 2 * f);
		const b = g * g * (3 - 2 * g);
		const i0 = i % cells;
		const i1 = (i + 1) % cells;
		const j0 = (j % cells) * cells;
		const j1 = ((j + 1) % cells) * cells;
		return (v[j0 + i0]! * (1 - a) + v[j0 + i1]! * a) * (1 - b) + (v[j1 + i0]! * (1 - a) + v[j1 + i1]! * a) * b;
	};
}

/** r: the clouds' shapes, its values spread evenly over 0..1 (a cover of 0.3 is then 30 % of the sky);
 *  g: finer noise for their edges */
export function cloudNoise(size = SIZE): Uint8Array {
	const oct = (seed: number, first: number, n: number) => {
		const o = Array.from({ length: n }, (_, k) => lattice(seed + k * 101, first << k));
		return (x: number, y: number) => o.reduce((s, f, k) => s + f(x, y) / (1 << k), 0);
	};
	const shape = oct(11, 6, 5);
	const edge = oct(977, 32, 3);
	const n = size * size;
	const r = new Float32Array(n);
	const g = new Float32Array(n);
	for (let j = 0; j < size; j++)
		for (let i = 0; i < size; i++) {
			r[j * size + i] = shape(i / size, j / size) / 2;
			g[j * size + i] = edge(i / size, j / size) / 1.75;
		}
	const BINS = 4096;
	const hist = new Float32Array(BINS + 1);
	for (const v of r) hist[Math.min(BINS - 1, Math.floor(v * BINS)) + 1]! += 1 / n;
	for (let i = 1; i <= BINS; i++) hist[i]! += hist[i - 1]!;
	const out = new Uint8Array(n * 2);
	for (let i = 0; i < n; i++) {
		out[i * 2] = Math.round(255 * hist[Math.min(BINS - 1, Math.floor(r[i]! * BINS))]!);
		out[i * 2 + 1] = Math.round(255 * Math.min(1, g[i]!));
	}
	return out;
}

export function cloudTexture(): Texture {
	const t = new DataTexture(cloudNoise(), SIZE, SIZE, RGFormat, UnsignedByteType);
	t.wrapS = t.wrapT = RepeatWrapping;
	t.magFilter = LinearFilter;
	t.minFilter = LinearMipmapLinearFilter;
	t.generateMipmaps = true;
	t.needsUpdate = true;
	return t;
}

const f = (v: number) => v.toFixed(4);

/** needs uCloudTex, uCloudCover, uTime. cloudAt: the noise over the cover's threshold at world x, z (> 0: cloud) */
export const CLOUD_PARS = /* glsl */ `
uniform sampler2D uCloudTex;
uniform float uCloudCover;
vec2 cloudUv(vec2 p) { return (p - vec2(${f(CLOUDS.wind[0]!)}, ${f(CLOUDS.wind[1]!)}) * uTime) / ${f(CLOUDS.tile)}; }
`;

/** the cumulus along a view ray: rgb the light (premultiplied), a the cover. Twelve slices through the layer: flat
 *  undersides, tops that narrow, lit from the sun's side */
export const CUMULUS_GLSL = /* glsl */ `
${CLOUD_PARS}
vec4 cumulus(vec3 d, vec3 cam, vec3 sunDir, vec3 lit, vec3 shade, vec3 haze) {
	float b = ${f(CLOUDS.base)} - cam.y;
	if (b < 40.0 || d.y < 0.015 || uCloudCover < 0.005) return vec4(0.0);
	float px = b / d.y * 0.0011 / max(d.y, 0.12); // a pixel's reach on the layer (m), for the mip level
	float lod = max(log2(px / ${f(CLOUDS.tile / SIZE)}), 0.0);
	// (the slices lie this far apart along the ray: nothing finer than that, or their edges comb)
	float stepLod = max(log2(${f(CLOUDS.tall / 12)} / d.y / ${f(CLOUDS.tile / SIZE)}), 0.0);
	float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
	vec2 toSun = sunDir.xz / max(length(sunDir.xz), 0.001) * 190.0;
	vec3 sum = vec3(0.0);
	float left = 1.0;
	for (int i = 0; i < 12; i++) {
		float k = (float(i) + jit) / 12.0;
		vec2 p = cam.xz + d.xz / d.y * (b + ${f(CLOUDS.tall)} * k);
		vec2 uv = cloudUv(p);
		float n = textureLod(uCloudTex, uv, max(lod, stepLod * 0.6)).r - (1.0 - uCloudCover);
		if (n < -0.1) continue;
		// the taller the denser the noise: domes; their edges broken up, differently at every height
		n += (textureLod(uCloudTex, uv * 2.0 + 0.37, max(lod, stepLod) + 1.0).g - 0.5) * 0.3 - k * 0.2;
		float a = smoothstep(0.0, 0.09, n) * 0.42;
		if (a < 0.002) continue;
		float toward = textureLod(uCloudTex, cloudUv(p + toSun), lod).r - (1.0 - uCloudCover);
		float l = clamp(0.35 + k * 0.9 - toward * 1.0, 0.0, 1.0);
		sum += mix(shade, lit, l) * a * left;
		left *= 1.0 - a;
		if (left < 0.03) break;
	}
	float cover = 1.0 - left;
	// far clouds sink into the haze over the horizon
	float far = exp(-b / d.y / 21000.0);
	return vec4(mix(haze * cover, sum, far), cover) * smoothstep(0.015, 0.07, d.y);
}
`;

/** what a cloud's shadow leaves of the light at a world point (1: none) */
export const CLOUD_SHADE_GLSL = /* glsl */ `
${CLOUD_PARS}
uniform float uCloudShade;
vec3 cloudShade(vec3 w) {
	if (uCloudShade <= 0.0 || w.y > ${f(CLOUDS.base)}) return vec3(1.0);
	vec2 p = w.xz + uSunDir.xz * ((${f(CLOUDS.base)} - w.y) / max(uSunDir.y, 0.1));
	float n = textureLod(uCloudTex, cloudUv(p), 0.0).r - (1.0 - uCloudCover);
	return mix(vec3(1.0), vec3(0.42, 0.47, 0.58), smoothstep(-0.02, ${f(CLOUDS.soft + 0.04)}, n) * uCloudShade);
}
`;

/** needs CLOUD_PARS, uCamPos, uOrigin, uSunDir. seaAt: the sea of fog between the camera and a world point: rgb its light,
 *  a how much of it; `at`: how far along the way the fog begins (0..1) */
export const SEA_GLSL = /* glsl */ `
uniform float uSea;
uniform float uSeaTop;
uniform vec3 uSeaLit;
uniform vec3 uSeaShade;
// the fog over a point h m under the top, summed up (m of full thickness)
float seaSum(float h) { h = max(h, 0.0); return h < ${f(SEA.soft)} ? h * h / ${f(2 * SEA.soft)} : h - ${f(SEA.soft / 2)}; }
float seaNoise(vec2 uv, float lod) { return textureLod(uCloudTex, uv * 2.0, lod + 1.0).r * 0.8 + textureLod(uCloudTex, uv * 3.0 + 0.61, lod + 2.6).g * 0.2; }
vec4 seaAt(vec3 w, out float at) {
	at = 1.0;
	vec3 cam = uCamPos + uOrigin;
	float hi = uSeaTop + ${f(SEA.wave / 2)};
	if (uSea <= 0.0 || min(cam.y, w.y) > hi) return vec4(0.0);
	vec3 d = w - cam;
	float dist = max(length(d), 0.001);
	// where the way goes in
	at = cam.y > uSeaTop ? clamp((cam.y - uSeaTop) / max(cam.y - w.y, 0.001), 0.0, 1.0) : 0.0;
	vec3 p = cam + d * at;
	// (no finer than a pixel there, seen as flat as it is)
	float lod = max(log2(dist * at * 0.0011 / max(abs(d.y) / dist, 0.08) / ${f(CLOUDS.tile / SIZE)}), 0.0);
	vec2 uv = cloudUv(p.xz);
	float n = seaNoise(uv, lod);
	float top = uSeaTop + (n - 0.5) * ${f(SEA.wave)};
	float hc = top - cam.y;
	float hw = top - w.y;
	float mean = abs(hw - hc) < 0.5 ? clamp(0.5 * (hw + hc) / ${f(SEA.soft)}, 0.0, 1.0) : (seaSum(hw) - seaSum(hc)) / (hw - hc);
	float a = (1.0 - exp(-mean * dist * ${f(SEA.dense)})) * uSea;
	if (a < 0.002) return vec4(0.0);
	// the billows: bright on the sun's side; inside the fog: even, darker the deeper
	float toward = seaNoise(uv + uSunDir.xz / max(length(uSunDir.xz), 0.001) * ${f(110 / CLOUDS.tile)}, lod);
	vec3 c = mix(uSeaShade, uSeaLit, clamp(0.62 + (n - toward) * 2.6 + (n - 0.5) * 0.35, 0.0, 1.0));
	vec3 inside = mix(uSeaLit, uSeaShade, 0.3 + 0.55 * smoothstep(0.0, 260.0, hc)) * (1.0 + 0.12 * d.y / dist);
	return vec4(mix(c, inside, smoothstep(-8.0, 50.0, hc)), a);
}
`;
