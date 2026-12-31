/** the values Line's modules read, from its config.ts; those that differ here say so */
export const render = {
	spruces: 'boughs' as 'boughs' | 'cones',
	shadows: true,
	shadowSize: 2048,
	/** Line: 70 */
	shadowRange: 45,
	bloom: 0.35,
	grain: 0.035,
	/** Line: 0.45 */
	vignette: 0.35,
	fogDensity: 0.0018,
	heightFog: 0.012,
	heightFogFalloff: 0.03,
	exposure: 1,
};
export const rooster = {
	enabled: true,
	threshold: 0.55,
	full: 1.25,
	minSpeed: 8,
	rate: 1700,
	height: 8,
	outward: 2.6,
	carry: 0.45,
	release: 500,
	glow: 1.1,
};
export const terrain = { season: 'winter' as 'winter' | 'summer' };
export const world = { chunkSize: 128 };
