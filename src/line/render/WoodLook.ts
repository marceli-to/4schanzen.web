/**
 * A ski area's woods in winter from afar, where no trees are drawn: on the ground past the last chunks with trees
 * (TerrainMaterial) and on the backdrop (AreaBackdrop). One look, so a wood doesn't change where one takes over.
 */
const WOOD = {
	/** needles, and the snow on them */
	needles: [0.014, 0.034, 0.028],
	snow: [0.3, 0.36, 0.44],
};
const g3 = (v: number[]) => `vec3(${v.map((n) => n.toFixed(4)).join(', ')})`;

/** needs NOISE_GLSL. `P`: the world spot; more snow on the trees high up (as Props' TREE_SNOW) */
export const WOOD_GLSL = /* glsl */ `
vec3 farWood(vec3 P) {
	float crowns = vnoise(P.xz / 14.0) * 0.6 + vnoise(P.xz / 45.0 + 11.0) * 0.4;
	return mix(${g3(WOOD.needles)}, ${g3(WOOD.snow)}, smoothstep(0.4, 0.85, crowns) * mix(0.25, 0.6, smoothstep(1100.0, 1900.0, P.y)));
}
`;
