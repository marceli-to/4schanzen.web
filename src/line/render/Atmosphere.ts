import { Color, DataTexture, LinearFilter, RedFormat, RepeatWrapping, Vector3, type Material, type Texture, type WebGLProgramParametersWithUniforms } from 'three';
import { CLOUD_SHADE_GLSL, SEA_GLSL } from './Clouds';

/** the noise's cells: the texture repeats after so many each way */
export const NOISE_CELLS = 1024;
const fract = (v: number) => v - Math.floor(v);
/** NOISE_GLSL's hash12 */
const hash12 = (x: number, y: number) => {
	const a = fract(x * 0.1031);
	const b = fract(y * 0.1031);
	const d = a * (b + 33.33) + b * (a + 33.33) + a * (a + 33.33);
	return fract((a + d + b + d) * (a + d));
};
/** vnoise's random numbers, one per cell, 0..255: the hash's own for the cells −512..511, so over a ski area the big
 *  patterns (cells of 11 m and more) lie where the hash alone put them */
export function noiseCells(): Uint8Array {
	const N = NOISE_CELLS;
	const out = new Uint8Array(N * N);
	const at = (i: number) => (i < N / 2 ? i : i - N);
	for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) out[j * N + i] = Math.round(255 * hash12(at(i), at(j)));
	return out;
}
function noiseTexture(): Texture {
	const t = new DataTexture(noiseCells(), NOISE_CELLS, NOISE_CELLS, RedFormat);
	t.wrapS = t.wrapT = RepeatWrapping;
	t.magFilter = t.minFilter = LinearFilter;
	t.needsUpdate = true;
	return t;
}

/**
 * Shared atmosphere uniforms (height fog + distance haze) and a patch that injects them
 * into any built-in three.js material. Every lit object, the terrain and the sky use the
 * same fog so geometry melts into the horizon.
 */
export const atmo = {
	uNoiseTex: { value: noiseTexture() },
	uFogColor: { value: new Color(0.75, 0.8, 0.9) },
	uSunFogColor: { value: new Color(1.0, 0.8, 0.6) },
	uSunDir: { value: new Vector3(0.3, 0.4, -0.8).normalize() },
	uFogDensity: { value: 0.0018 },
	uHeightFog: { value: 0.012 },
	uHeightFalloff: { value: 0.035 },
	uFogBaseY: { value: 0 },
	uCamPos: { value: new Vector3() },
	uOrigin: { value: new Vector3() }, // render-space → world-space offset (floating origin)
	uTime: { value: 0 },
	uSunStrength: { value: 1 },
	// the light on lit snow, for what isn't lit by the scene's lights (the particles: spray, spindrift):
	// white by day, dimmer and bluer at night (Sky.apply)
	uParticleLight: { value: new Color(1, 1, 1) },
	// the ski areas' cumulus (Clouds.ts; the Sky makes the texture): the share of the sky they cover, how dark their
	// shadows are (0: none, as in every other mode)
	uCloudTex: { value: null as Texture | null },
	uCloudCover: { value: 0 },
	uCloudShade: { value: 0 },
	// winter's sea of fog (Clouds.ts, SEA): how much of it (0: none), its top (m), its light in the sun and out of it
	uSea: { value: 0 },
	uSeaTop: { value: 1000 },
	uSeaLit: { value: new Color(1, 1, 1) },
	uSeaShade: { value: new Color(0.6, 0.7, 0.85) },
};

/** the far mountains' haze: past `from` (m) the fog sees only `share` of the way (AreaBackdrop, the Sky's sea of fog) */
export const FAR_HAZE = { from: 1500, share: 0.2 };

export const ATMO_PARS = /* glsl */ `
uniform vec3 uFogColor;
uniform vec3 uSunFogColor;
uniform vec3 uSunDir;
uniform float uFogDensity;
uniform float uHeightFog;
uniform float uHeightFalloff;
uniform float uFogBaseY;
uniform vec3 uCamPos;
uniform vec3 uOrigin;
uniform float uTime;

vec3 atmoFogColor(vec3 dir) {
	float s = max(dot(dir, uSunDir), 0.0);
	return mix(uFogColor, uSunFogColor, pow(s, 6.0) * 0.85);
}

// distance haze + analytic exponential height fog along the view ray
float atmoFogAmount(vec3 wp) {
	vec3 d = wp - uCamPos;
	float dist = length(d);
	vec3 rd = d / max(dist, 1e-3);
	float b = uHeightFalloff;
	float camH = uCamPos.y - uFogBaseY;
	float ry = rd.y;
	float hf;
	if (abs(ry) < 1e-3) hf = uHeightFog * exp(-camH * b) * dist;
	else hf = uHeightFog * exp(-camH * b) * (1.0 - exp(-dist * ry * b)) / (ry * b);
	float t = uFogDensity * dist + max(hf, 0.0);
	return 1.0 - exp(-t);
}

${CLOUD_SHADE_GLSL}
${SEA_GLSL}
vec3 atmoHaze(vec3 col, vec3 wp) {
	float f = atmoFogAmount(wp);
	vec3 rd = normalize(wp - uCamPos);
	return mix(col, atmoFogColor(rd), f);
}
// a lit point as the camera sees it: under the clouds' shadows, through the haze, behind the sea of fog (itself hazed only
// as far as it begins). w: where the point is in the world; wp: where the haze takes it to be
vec3 atmoThrough(vec3 col, vec3 w, vec3 wp) {
	col = atmoHaze(col * cloudShade(w), wp);
	float at;
	vec4 sea = seaAt(w, at);
	if (sea.a <= 0.0) return col;
	vec3 d = w - uCamPos - uOrigin;
	float L = length(d) * at;
	float e = min(L, ${FAR_HAZE.from.toFixed(1)}) + max(L - ${FAR_HAZE.from.toFixed(1)}, 0.0) * ${FAR_HAZE.share.toFixed(3)};
	return mix(col, atmoHaze(sea.rgb, uCamPos + normalize(d) * e), sea.a);
}
vec3 atmoApply(vec3 col, vec3 wp) { return atmoThrough(col, wp + uOrigin, wp); }
`;

export const NOISE_GLSL = /* glsl */ `
float hash12(vec2 p) {
	vec3 p3 = fract(vec3(p.xyx) * 0.1031);
	p3 += dot(p3, p3.yzx + 33.33);
	return fract((p3.x + p3.y) * p3.z);
}
// value noise: a random number per cell, smoothly from one to the next. One look into a texture of them (the filter mixes
// the four) in place of four hashes: the ground computes 9 to 25 of these per pixel, 1 ms of a 17 ms frame
uniform sampler2D uNoiseTex;
float vnoise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = p - i;
	return textureLod(uNoiseTex, (i + f * f * (3.0 - 2.0 * f) + 0.5) / ${NOISE_CELLS.toFixed(1)}, 0.0).r;
}
// the same without the texture, exact between the cells: for lines drawn along it (the filter goes in steps of 1/256)
float vnoiseFine(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	vec2 u = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm2(vec2 p) {
	float s = 0.0;
	float a = 0.5;
	for (int i = 0; i < 4; i++) {
		s += a * vnoise(p);
		p = p * 2.03 + vec2(17.1, 9.7);
		a *= 0.5;
	}
	return s;
}
`;

const ATMO_VERT_PARS = /* glsl */ `
varying vec3 vAtmoWorld;
`;
const ATMO_VERT = /* glsl */ `
{
	vec4 atmoWP = vec4(transformed, 1.0);
	#ifdef USE_INSTANCING
		atmoWP = instanceMatrix * atmoWP;
	#endif
	vAtmoWorld = (modelMatrix * atmoWP).xyz;
}
`;

export type ShaderHook = (shader: WebGLProgramParametersWithUniforms) => void;

/**
 * Adds the atmosphere fog to a built-in material. `extra` runs first so callers can do
 * their own replacements on the same compile.
 */
export function patchAtmosphere<M extends Material>(m: M, extra?: ShaderHook, cacheKey = ''): M {
	m.onBeforeCompile = (shader) => {
		Object.assign(shader.uniforms, atmo);
		extra?.(shader);
		shader.vertexShader = shader.vertexShader
			.replace('#include <common>', `#include <common>\n${ATMO_VERT_PARS}`)
			.replace('#include <project_vertex>', `#include <project_vertex>\n${ATMO_VERT}`);
		shader.fragmentShader = shader.fragmentShader
			.replace('#include <common>', `#include <common>\n${ATMO_VERT_PARS}\n${ATMO_PARS}`)
			.replace('#include <fog_fragment>', 'gl_FragColor.rgb = atmoApply(gl_FragColor.rgb, vAtmoWorld);');
	};
	m.customProgramCacheKey = () => 'atmo' + cacheKey;
	return m;
}
