import { Color } from 'three';
import type { Weights } from '../world/Biomes';

/**
 * One palette per biome × time of day, blended continuously by the biome weights at the
 * player. A time-of-day preset gives the base; each biome tints it (plan 6.4).
 */

export interface Palette {
	zenith: Color;
	horizon: Color;
	fog: Color;
	sunGlow: Color; // fog/horizon colour toward the sun
	sun: Color;
	sunIntensity: number;
	skyAmbient: Color;
	groundAmbient: Color;
	ambient: number;
	sunElevation: number; // degrees
	sunAzimuth: number; // degrees, 0 = ahead (−z), positive = to the right
	fogDensity: number;
	heightFog: number;
	// grading
	lift: Color; // shadow tint
	gain: Color; // highlight tint
	saturation: number;
	contrast: number;
	/** the contrast below the middle: 0 the straight line (dark colours clip to black: dark timber in shade), 1 a
	 *  curve through black that keeps them (Post.ts). 1 in every preset since 2026-12-22 (Marcel) */
	toe: number;
	exposure: number;
	stars: number;
	/** a ski area's cumulus (Clouds.ts): the share of the sky they cover, how dark their shadows are. 0 in TIME: none
	 *  in the other modes, in falling snow, at night */
	clouds: number;
	cloudShade: number;
}

const c = (hex: number) => new Color(hex);

export type TimePreset = 'morning' | 'noon' | 'golden' | 'overcast' | 'night';
export const TIME_PRESETS: TimePreset[] = ['morning', 'noon', 'golden', 'overcast', 'night'];

const BASE_NOON = {
	zenith: c(0x3f78c8),
	horizon: c(0xd2e4f6),
	fog: c(0xc6d8ec),
	sunGlow: c(0xfafaf6),
	sun: c(0xfffcf4),
	sunIntensity: 3.1,
	sunElevation: 35, // (a day in early March, towards noon, from the south-south-east: 0° is north; higher, the groomed snow goes flat)
	sunAzimuth: 148,
};

const TIME: Record<TimePreset, Palette> = {
	morning: {
		zenith: c(0x5b86c9),
		horizon: c(0xd6e2f0),
		fog: c(0xc9d6e8),
		sunGlow: c(0xfff0d8),
		sun: c(0xfff4e2),
		sunIntensity: 2.6,
		skyAmbient: c(0x9fb8e0),
		groundAmbient: c(0x8a8fa8),
		ambient: 1.05,
		sunElevation: 26,
		sunAzimuth: 50,
		fogDensity: 0.00061,
		heightFog: 0.0015,
		lift: c(0x2a3550),
		gain: c(0xfff8f0),
		saturation: 1.0,
		contrast: 1.04,
		toe: 1,
		exposure: 1.0,
		stars: 0,
		clouds: 0,
		cloudShade: 0,
	},
	noon: {
		...BASE_NOON,
		skyAmbient: c(0xa4c0ea),
		groundAmbient: c(0x969cb0),
		ambient: 1.1,
		fogDensity: 0.0005,
		heightFog: 0.001,
		lift: c(0x2c3a56),
		gain: c(0xfdfdff),
		saturation: 1.06,
		contrast: 1.06,
		toe: 1,
		exposure: 1.0,
		stars: 0,
		clouds: 0,
		cloudShade: 0,
	},
	golden: {
		zenith: c(0x4a6fb0),
		horizon: c(0xf3c9a0),
		fog: c(0xd9c4c0),
		sunGlow: c(0xffb070),
		sun: c(0xffcf98),
		sunIntensity: 2.9,
		skyAmbient: c(0x8ea6d8),
		groundAmbient: c(0x9a8296),
		ambient: 0.95,
		sunElevation: 9,
		sunAzimuth: 28,
		fogDensity: 0.00072,
		heightFog: 0.002,
		lift: c(0x3a2f5c),
		gain: c(0xfff0dc),
		saturation: 1.08,
		contrast: 1.06,
		toe: 1,
		exposure: 1.0,
		stars: 0,
		clouds: 0,
		cloudShade: 0,
	},
	overcast: {
		zenith: c(0x9aa6b4),
		horizon: c(0xd2d6dc),
		fog: c(0xc8cdd4),
		sunGlow: c(0xe6e6e8),
		sun: c(0xe9ecf2),
		sunIntensity: 0.8,
		skyAmbient: c(0xc8d0dc),
		groundAmbient: c(0x9a9ca6),
		ambient: 1.7,
		sunElevation: 35,
		sunAzimuth: 20,
		fogDensity: 0.00143,
		heightFog: 0.003,
		lift: c(0x333a48),
		gain: c(0xf4f6fa),
		saturation: 0.82,
		contrast: 0.98,
		toe: 1,
		exposure: 1.0,
		stars: 0,
		clouds: 0,
		cloudShade: 0,
	},
	night: {
		zenith: c(0x060b1c),
		horizon: c(0x1d2a48),
		fog: c(0x18223a),
		sunGlow: c(0x5068a0),
		sun: c(0x9db4ff), // moon
		sunIntensity: 0.9,
		skyAmbient: c(0x2a3c6c),
		groundAmbient: c(0x141a2c),
		ambient: 0.9,
		sunElevation: 32,
		sunAzimuth: -35,
		fogDensity: 0.00094,
		heightFog: 0.002,
		lift: c(0x0c1430),
		gain: c(0xc8d6ff),
		saturation: 0.75,
		contrast: 1.05,
		toe: 1,
		exposure: 1.25,
		stars: 1,
		clouds: 0,
		cloudShade: 0,
	},
};

/** Biome tints: multiplied onto the time palette (plan: snow cold blues, forest teal-green,
 * meadow yellow-green warm haze, dunes peach/ochre with purple shadows). */
interface Tint {
	horizon: Color;
	fog: Color;
	sunGlow: Color;
	sun: Color;
	skyAmbient: Color;
	groundAmbient: Color;
	lift: Color;
	gain: Color;
	saturation: number;
	fogMul: number;
	heightFogMul: number;
}
const t = (r: number, g: number, b: number) => new Color(r, g, b);
const BIOME_TINT: Tint[] = [
	// snow
	{
		horizon: t(0.96, 0.99, 1.06),
		fog: t(0.95, 0.99, 1.07),
		sunGlow: t(1.0, 0.98, 0.98),
		sun: t(1, 1, 1),
		skyAmbient: t(0.95, 1.0, 1.1),
		groundAmbient: t(1.0, 1.0, 1.1),
		lift: t(1.0, 1.0, 1.15),
		gain: t(1, 1, 1),
		saturation: 1,
		fogMul: 1,
		heightFogMul: 1,
	},
	// forest
	{
		horizon: t(0.88, 0.98, 0.96),
		fog: t(0.82, 0.95, 0.94),
		sunGlow: t(1.0, 0.95, 0.85),
		sun: t(1.0, 0.97, 0.9),
		skyAmbient: t(0.85, 1.0, 0.95),
		groundAmbient: t(0.75, 0.9, 0.8),
		lift: t(0.8, 1.15, 1.1),
		gain: t(0.98, 1.0, 0.96),
		saturation: 0.95,
		fogMul: 1.25,
		heightFogMul: 1.5,
	},
	// grass
	{
		horizon: t(1.0, 1.02, 0.9),
		fog: t(1.02, 1.03, 0.88),
		sunGlow: t(1.02, 1.0, 0.86),
		sun: t(1.03, 1.0, 0.9),
		skyAmbient: t(0.95, 1.02, 0.9),
		groundAmbient: t(0.95, 1.08, 0.75),
		lift: t(0.95, 1.08, 0.9),
		gain: t(1.03, 1.02, 0.94),
		saturation: 1.05,
		fogMul: 1.1,
		heightFogMul: 1.2,
	},
	// sand
	{
		horizon: t(1.1, 0.95, 0.85),
		fog: t(1.12, 0.94, 0.84),
		sunGlow: t(1.08, 0.9, 0.8),
		sun: t(1.06, 0.96, 0.85),
		skyAmbient: t(1.05, 0.92, 0.98),
		groundAmbient: t(1.15, 0.9, 0.85),
		lift: t(1.3, 0.75, 1.35),
		gain: t(1.05, 0.98, 0.9),
		saturation: 1.1,
		fogMul: 0.9,
		heightFogMul: 0.7,
	},
];

/**
 * A ski area in summer (config.terrain.season; docs/PLAN-SUMMER.md, phase 1): presets of its own, no biome tint.
 * The sun stands where it does over the Alps (0° is north here, 90° east): winter's stands in the north-east, which
 * nobody notices on snow, but it put every slope and mountain face the trails look at in shade. Clear air: haze
 * only far off, and blue; no height fog (it filled every valley below the camera).
 */
const SUMMER: Record<TimePreset, Palette> = {
	// about eleven in the morning
	morning: {
		zenith: c(0x1f5fc4),
		horizon: c(0xa9d0f5),
		fog: c(0x9cc3ee),
		sunGlow: c(0xe6eefa),
		sun: c(0xfff0d2),
		sunIntensity: 4.3,
		skyAmbient: c(0x9cc4f5),
		groundAmbient: c(0x8a9a5c),
		ambient: 1.2,
		sunElevation: 46,
		sunAzimuth: 125,
		fogDensity: 0.00015,
		heightFog: 0,
		lift: c(0x5c6474),
		gain: c(0xfffaf0),
		saturation: 1.42,
		contrast: 1.24,
		toe: 1,
		exposure: 0.92,
		stars: 0,
		clouds: 0.3,
		cloudShade: 0.75,
	},
	noon: {
		zenith: c(0x1a5ac4),
		horizon: c(0xa4cef6),
		fog: c(0x98c2f0),
		sunGlow: c(0xeef4fc),
		sun: c(0xfff8e6),
		sunIntensity: 4.6,
		skyAmbient: c(0x9cc6f8),
		groundAmbient: c(0x8a9a5c),
		ambient: 1.25,
		sunElevation: 62,
		sunAzimuth: 170,
		fogDensity: 0.00013,
		heightFog: 0,
		lift: c(0x5c6474),
		gain: c(0xfcfcf6),
		saturation: 1.42,
		contrast: 1.24,
		toe: 1,
		exposure: 0.92,
		stars: 0,
		clouds: 0.26,
		cloudShade: 0.75,
	},
	// the evening sun, low in the west-north-west
	golden: {
		zenith: c(0x2a62c0),
		horizon: c(0xf0d6b4),
		fog: c(0xc4c8da),
		sunGlow: c(0xffbe78),
		sun: c(0xffc27c),
		sunIntensity: 5.2,
		skyAmbient: c(0x9db4e4),
		groundAmbient: c(0x9a8a5c),
		ambient: 1.9,
		sunElevation: 20,
		sunAzimuth: 292,
		fogDensity: 0.0002,
		heightFog: 0,
		lift: c(0x6a6a74),
		gain: c(0xfff2de),
		saturation: 1.3,
		contrast: 1.12,
		toe: 1,
		exposure: 1.2,
		stars: 0,
		clouds: 0.26,
		cloudShade: 0.35,
	},
	// a closed, bright layer: soft light, the greens still green
	overcast: {
		zenith: c(0x93a5b8),
		horizon: c(0xd3dbe2),
		fog: c(0xb9c6d2),
		sunGlow: c(0xdde2e6),
		sun: c(0xf4f2ea),
		sunIntensity: 1.3,
		skyAmbient: c(0xcdd9e6),
		groundAmbient: c(0x8f9878),
		ambient: 2.3,
		sunElevation: 50,
		sunAzimuth: 160,
		fogDensity: 0.00032,
		heightFog: 0,
		lift: c(0x59616c),
		gain: c(0xf8faf8),
		saturation: 1.25,
		contrast: 1.12,
		toe: 1,
		exposure: 1.1,
		stars: 0,
		clouds: 0.86,
		cloudShade: 0,
	},
	// night stays winter's
	night: TIME.night,
};

/**
 * A ski area in winter, in clear weather: presets of its own, no biome tint. Clear mountain air (the far mountains stand
 * out), a deep sky, snow that is white in the sun and blue in the shade. The sun stands where TIME has it. Falling snow and
 * whiteout keep TIME's (they multiply its fog), as do the modes outside the ski areas. No height fog: it hides
 * everything from ~200 m below the rider down, the valley's woods and the Walensee.
 */
const WINTER: Record<TimePreset, Palette> = {
	morning: {
		...TIME.morning,
		zenith: c(0x1f5cb8),
		horizon: c(0xb2d2f2),
		fog: c(0xa9c8ea),
		sunGlow: c(0xf2f0ee),
		sun: c(0xfff6ea),
		sunIntensity: 3.9,
		skyAmbient: c(0x8fb6f2),
		groundAmbient: c(0x9aa8c8),
		ambient: 1.35,
		fogDensity: 0.0002,
		heightFog: 0,
		lift: c(0x59647c),
		gain: c(0xfcfdff),
		saturation: 1.15,
		contrast: 1.2,
		exposure: 1.15,
		clouds: 0.27,
		cloudShade: 0.9,
	},
	// the sun high, the light white, short shadows
	noon: {
		...TIME.noon,
		zenith: c(0x1656b8),
		horizon: c(0xaed2f6),
		fog: c(0xa6c8ee),
		sunGlow: c(0xf4f6f8),
		sunIntensity: 4.2,
		skyAmbient: c(0x8cb6f6),
		groundAmbient: c(0xa2b0ce),
		ambient: 1.4,
		fogDensity: 0.00017,
		heightFog: 0,
		lift: c(0x59647c),
		saturation: 1.2,
		contrast: 1.2,
		exposure: 1.13,
		clouds: 0.22,
		cloudShade: 0.9,
	},
	golden: {
		...TIME.golden,
		zenith: c(0x2c5fb4),
		horizon: c(0xf3cfa6),
		fog: c(0xc9c4d6),
		sunGlow: c(0xffb870),
		sun: c(0xffc688),
		sunIntensity: 5.4,
		skyAmbient: c(0x8fa8e4),
		groundAmbient: c(0xa08fa4),
		ambient: 1.5,
		fogDensity: 0.00026,
		heightFog: 0,
		lift: c(0x5c5c78),
		gain: c(0xfff4e4),
		saturation: 1.22,
		contrast: 1.12,
		exposure: 1.15,
		clouds: 0.24,
		cloudShade: 0.6,
	},
	// a closed, bright layer: soft light, the mountains still there
	overcast: {
		...TIME.overcast,
		zenith: c(0x93a3b6),
		horizon: c(0xd6dde5),
		fog: c(0xbfcad6),
		sunIntensity: 1.3,
		skyAmbient: c(0xc8d5e6),
		groundAmbient: c(0xa4abb8),
		ambient: 2.3,
		fogDensity: 0.00045,
		heightFog: 0,
		lift: c(0x525b6a),
		saturation: 1.05,
		contrast: 1.1,
		exposure: 1.15,
		clouds: 0.86,
	},
	// night stays as it is
	night: TIME.night,
};

function clonePalette(p: Palette): Palette {
	const o = { ...p } as Palette;
	for (const k of Object.keys(p) as (keyof Palette)[]) {
		const v = p[k];
		if (v instanceof Color) (o[k] as Color) = v.clone();
	}
	return o;
}

export function createPalette(): Palette {
	return clonePalette(TIME.golden);
}

const tmp = new Color();
const COLOR_KEYS = ['horizon', 'fog', 'sunGlow', 'sun', 'skyAmbient', 'groundAmbient', 'lift', 'gain'] as const;

/** out = time palette (blended between two presets by f) tinted by biome weights. summer: a ski area's summer
 *  presets, winter: its winter presets (WINTER); both tinted only as far as it is night (TIME's preset) */
export function blendPalette(out: Palette, a: TimePreset, b: TimePreset, f: number, w: Weights, summer = false, winter = false) {
	const set = summer ? SUMMER : winter ? WINTER : TIME;
	const A = set[a];
	const B = set[b];
	const tint = summer || winter ? (a === 'night' ? 1 - f : 0) + (b === 'night' ? f : 0) : 1;
	for (const k of Object.keys(A) as (keyof Palette)[]) {
		const va = A[k];
		const vb = B[k];
		if (va instanceof Color) (out[k] as Color).copy(va).lerp(vb as Color, f);
		else (out[k] as number) = (va as number) + ((vb as number) - (va as number)) * f;
	}
	if (tint <= 0) return out;
	// biome tint, weighted
	for (const key of COLOR_KEYS) {
		tmp.setRGB(0, 0, 0);
		for (let i = 0; i < 4; i++) {
			const tn = BIOME_TINT[i]![key];
			tmp.r += tn.r * w[i]!;
			tmp.g += tn.g * w[i]!;
			tmp.b += tn.b * w[i]!;
		}
		if (tint < 1) tmp.setRGB(1 + (tmp.r - 1) * tint, 1 + (tmp.g - 1) * tint, 1 + (tmp.b - 1) * tint);
		(out[key] as Color).multiply(tmp);
	}
	let sat = 0;
	let fm = 0;
	let hm = 0;
	for (let i = 0; i < 4; i++) {
		sat += BIOME_TINT[i]!.saturation * w[i]!;
		fm += BIOME_TINT[i]!.fogMul * w[i]!;
		hm += BIOME_TINT[i]!.heightFogMul * w[i]!;
	}
	out.saturation *= tint < 1 ? 1 + (sat - 1) * tint : sat;
	out.fogDensity *= tint < 1 ? 1 + (fm - 1) * tint : fm;
	out.heightFog *= tint < 1 ? 1 + (hm - 1) * tint : hm;
	return out;
}

const DEEP = c(0x0040c4);
const DEEP_LOW = c(0x7fb8f8);

/** a bluebird day (Settings → Weather): no cloud at all, the sky a deeper blue, the air clearer, a little more sun. By day
 *  only, and not under Overcast's closed layer */
export function bluebird(p: Palette, a: TimePreset, b: TimePreset, f: number) {
	const on = (t: TimePreset) => (t === 'overcast' || t === 'night' ? 0 : 1);
	const k = on(a) * (1 - f) + on(b) * f;
	p.clouds *= 1 - k;
	p.cloudShade *= 1 - k;
	p.zenith.lerp(DEEP, 0.8 * k);
	p.horizon.lerp(DEEP_LOW, 0.6 * k);
	p.fogDensity *= 1 - 0.35 * k;
	p.sunIntensity *= 1 + 0.14 * k;
	p.exposure *= 1 + 0.05 * k;
	p.saturation *= 1 + 0.08 * k;
	return p;
}

/** a time preset's own palette (read only) */
export const timePalette = (t: TimePreset): Readonly<Palette> => TIME[t];
