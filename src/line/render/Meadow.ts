import { terrain } from '../config';

/**
 * The summer meadow's patches (docs/PLAN-SUMMER.md, phase 2): where the grass is grazed short or stands long, where
 * it's dry. One function of the spot, read by the ground (TerrainMaterial), the blades (Grass) and the flowers
 * (Flowers), so a patch looks the same near and far. The page's season is fixed: winter's shaders have none of it.
 */
export const SUMMER = terrain.season === 'summer';

/** a colour each, multiplied onto the ground's (the orthophoto's where it's on) */
export const MEADOW_LOOK = {
	short: [1.05, 1.03, 0.92],
	long: [0.74, 0.93, 0.62],
	dry: [1.2, 1.05, 0.8],
	/** the blades' height: grazed, long (× their own) */
	height: [0.6, 1.75],
	/** the ground's patches fade out from – to (m): far off they'd be smaller than a pixel */
	far: [500, 1500],
};
const gf = (v: number) => (Number.isInteger(v) ? v.toFixed(1) : String(v));
const gv = (v: number[]) => `vec3(${v.map(gf).join(', ')})`;

/** needs NOISE_GLSL's vnoise */
export const MEADOW_GLSL = /* glsl */ `
// x: how long the grass stands (0 grazed .. 1), y: how dry it is
vec2 meadowAt(vec2 p) {
	float l = vnoise(p * 0.06 + 3.0) * 0.65 + vnoise(p * 0.21 + 31.0) * 0.35;
	float d = vnoise(p * 0.034 + 17.0) * 0.6 + vnoise(p * 0.15 + 8.0) * 0.4;
	return vec2(smoothstep(0.38, 0.66, l), smoothstep(0.52, 0.76, d));
}
vec3 meadowTone(vec2 m) {
	return mix(mix(${gv(MEADOW_LOOK.short)}, ${gv(MEADOW_LOOK.long)}, m.x), ${gv(MEADOW_LOOK.dry)}, m.y * 0.8);
}
float meadowHeight(vec2 m) {
	return mix(${gf(MEADOW_LOOK.height[0]!)}, ${gf(MEADOW_LOOK.height[1]!)}, m.x) * (1.0 - 0.2 * m.y);
}
`;
