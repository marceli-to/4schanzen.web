/**
 * A ski area's rock in winter: level bands, the snow on the ledges between them. One look for the far mountains
 * (AreaBackdrop, a 50 m grid) and the cliffs near the rider (TerrainMaterial), so a face doesn't change where one
 * takes over. Everything here goes by the height and by a line along the face: noise by x and z alone runs down a
 * wall as vertical stripes.
 */
export const ROCK = {
	dark: [0.1, 0.1, 0.105],
	pale: [0.36, 0.345, 0.33],
	/** below the tree line only the steepest is rock: the woods climb the rest */
	wood: 0.14,
	/** near: 1 − normal.y from which a face is rock (0.27: ~43°, 0.44: ~56°; the ground's 2 m keep the walls steep) */
	nearAt: [0.27, 0.44],
	/** near: the beds inside a band, m from one ledge to the next; how much of a bed its ledge's snow takes at most */
	beds: [8.5, 2.6],
	ledge: [0.34, 0.26],
	/** near: how far a bed's own tone is from the next one's, the big ones and the small */
	tone: [0.22, 0.2],
	/** near: broken rock in the light (normal tilt) */
	relief: 0.5,
};
const gf = (v: number) => v.toFixed(4);
export const rockVec = (v: number[]) => `vec3(${v.map(gf).join(', ')})`;

/** needs NOISE_GLSL. `n1`, `n2`: broad noise (fbm2 of xz / 520 + 3 and of xz / ~90), `along`: m along the face */
export const ROCK_GLSL = /* glsl */ `
float rockFine(float along, float y) { return fbm2(vec2(along / 38.0, y / 110.0)); }
// 0..1: low is rock, high a ledge with snow on it
float rockBands(float along, float y, float n1, float n2, float fine) {
	return vnoise(vec2(along / 420.0, (y + n1 * 260.0 + n2 * 50.0) / 62.0)) * 0.45 + vnoise(vec2(along / 120.0 + 7.0, (y + n1 * 200.0) / 26.0)) * 0.25 + fine * 0.3;
}
// what the bands are, against how much of a face it is (0..1): the steeper, the less snow holds
float rockShare(float bands, float face, float soft) {
	return smoothstep(0.05, 0.35, face) * (1.0 - smoothstep(-soft, soft, bands - mix(0.34, 0.56, face)));
}
vec3 rockColour(float fine) { return mix(${rockVec(ROCK.dark)}, ${rockVec(ROCK.pale)}, smoothstep(0.25, 0.65, fine)); }
`;

/** the near cliffs' beds, finer than the bands. `px`: m per pixel (each size is gone before it gets finer than a few) */
export const ROCK_NEAR_GLSL = /* glsl */ `
// one size of beds, size m high: x its tone (−0.5..0.5), y the snow on its ledge (0..1), broken along the face
vec2 rockBed(float along, float y, float size, float most, float px) {
	float aa = 1.0 - smoothstep(0.12, 0.35, px / size);
	if (aa <= 0.0) return vec2(0.0);
	float t = (y + (vnoise(vec2(along / (size * 7.0), y / (size * 9.0))) - 0.5) * size * 1.6) / size;
	float id = floor(t), f = t - id;
	float soft = clamp(px / size, 0.03, 0.3);
	float tone = mix(hash12(vec2(id, 3.0)), hash12(vec2(id + 1.0, 3.0)), smoothstep(1.0 - soft, 1.0, f)) - 0.5;
	float wide = most * smoothstep(0.42, 0.72, vnoise(vec2(along / (size * 2.2), id * 7.3)));
	float ledge = smoothstep(1.0 - wide - soft, 1.0 - wide + soft, f) * (1.0 - smoothstep(1.0 - soft, 1.0, f)) * smoothstep(0.02, 0.08, wide);
	return vec2(tone, ledge) * aa;
}
// both sizes: x the tone to add, y the snow
vec2 rockBeds(float along, float y, float px) {
	vec2 a = rockBed(along, y, ${gf(ROCK.beds[0]!)}, ${gf(ROCK.ledge[0]!)}, px);
	vec2 b = rockBed(along + 40.0, y, ${gf(ROCK.beds[1]!)}, ${gf(ROCK.ledge[1]!)}, px);
	return vec2(a.x * ${gf(ROCK.tone[0]!)} + b.x * ${gf(ROCK.tone[1]!)}, max(a.y, b.y * 0.85));
}
`;
