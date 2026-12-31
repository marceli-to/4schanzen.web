import { Color, DataTexture, MeshStandardMaterial, RGBAFormat, FloatType, Vector2, Vector4, type Texture } from 'three';
import { NOISE_GLSL, patchAtmosphere } from './Atmosphere';
import { MEADOW_GLSL, MEADOW_LOOK, SUMMER } from './Meadow';
import { ROCK, ROCK_GLSL, ROCK_NEAR_GLSL } from './RockLook';
import { WOOD_GLSL } from './WoodLook';

/**
 * Terrain: MeshStandardMaterial patched via onBeforeCompile (keeps three's lights and
 * shadows). Stylised procedural surfaces per biome, blended by a vec4 vertex attribute;
 * rock appears on steep slopes in every biome; trails come from the trail map.
 */

const blank = new DataTexture(new Float32Array([0, 0, 0, 0]), 1, 1, RGBAFormat, FloatType);
blank.needsUpdate = true;
/** an empty texture for a sampler with nothing to show (all channels 0) */
export const blankTexture: Texture = blank;

/**
 * The used snow on a real area's pistes (src/render/SnowSurface.ts, uSnowField; task 1B of
 * docs/superpowers/plans/2026-12-13-snow-rider-carving.md): how each of its channels shows. Mostly by how
 * the snow takes the light (roughness, small slopes), little by its colour. Tune after a look in the game.
 */
const SNOW_LOOK = {
	/** wear (scraped hardpack): its roughness (groomed snow 0.72; ±15 % across a patch), colour (multiplied:
	 *  a touch grey-blue, not dark), the sky's sheen in it at grazing angles, its broad waves (normal tilt,
	 *  over ~2.5 m) */
	wearRough: 0.4,
	wearTint: [0.89, 0.91, 0.955],
	wearSheen: 0.32,
	wearWave: 0.07,
	/** broken grooming (corduroy skied off): its chop (normal tilt, over ~0.7 and 1.6 m), roughness */
	brokenChop: 0.12,
	brokenRough: 0.8,
	/** how much of the corduroy broken grooming takes (wear takes all of it): the rest stays, interrupted */
	brokenCord: 0.6,
	/** how much of the corduroy wear takes */
	wearCord: 0.85,
	/** loose snow (margins, beside scraped patches): roughness, how far toward the powder's colour, its lumps
	 *  (normal tilt, over ~1.1 and 0.45 m), how far it glitters as powder does */
	looseRough: 0.95,
	looseBright: 1,
	/** loose snow: brighter than the groomed piste by this share (powder's colour alone is only ~5 % off) */
	looseLift: 0.06,
	looseLump: 0.18,
	looseSparkle: 0.6,
	/** old tracks: groove depth (m; a live track 0.07), colour, roughness (packed: a little smoother), and
	 *  from how far (m) their grooves show */
	oldDepth: 0.045,
	oldTint: [0.94, 0.95, 0.975],
	oldRough: 0.6,
	oldFar: 90,
	/** the window round the rider fades out over this many m at its edges */
	edgeFade: 35,
};
const gf = (v: number) => (Number.isInteger(v) ? v.toFixed(1) : String(v));
const gv = (v: number[]) => `vec3(${v.map(gf).join(', ')})`;

export const terrainUniforms = {
	uTrailMap: { value: blank as import('three').Texture },
	uTrailCenter: { value: new Vector2() },
	uTrailSize: { value: 128 },
	uTrailTexel: { value: 1 / 2048 },
	uTrailDepth: { value: 0.07 },
	uSnowCol: { value: new Color(0.93, 0.95, 1.0) },
	uSnowShadeCol: { value: new Color(0.66, 0.74, 0.95) },
	uForestCol: { value: new Color(0.86, 0.9, 0.95) },
	uForestFloorCol: { value: new Color(0.24, 0.27, 0.2) },
	uGrassCol: { value: new Color(0.36, 0.52, 0.2) },
	uGrassCol2: { value: new Color(0.6, 0.62, 0.26) },
	uSandCol: { value: new Color(0.88, 0.66, 0.46) },
	uSandCol2: { value: new Color(0.95, 0.76, 0.56) },
	uRockCol: { value: new Color(0.42, 0.4, 0.42) },
	uRockCol2: { value: new Color(0.6, 0.55, 0.52) },
	uSparkle: { value: 1 }, // 0: no sparkle
	uFreshSnow: { value: 0 }, // 1: a Powder Day (more sparkle)
	uBiomeDebug: { value: 0 },
	// Big Air course (src/world/BigAir.ts): 1 = draw the groomed course and the blue dye lines
	uCourse: { value: 0 },
	uFace: { value: 0 }, // Big Mountain: snow holds on the steep face, rock only on cliffs
	uCourseA: { value: new Vector4() }, // kickerStart, lip, knuckle, landingEnd (d = −z)
	uCourseB: { value: new Vector4() }, // kickerHalfWidth, courseHalfWidth, inrun guides from, to
	uDyeCol: { value: new Color(0.06, 0.28, 0.9) },
	uCourseSnow: { value: 1 }, // 1: the course is groomed snow; 0: the hill's own ground, raked smooth
	// real area (src/world/Area.ts): distance to the nearest piste (m, R8, 4 m cells) → groomed look
	uArea: { value: 0 },
	uAreaMap: { value: blank as Texture },
	uAreaBox: { value: new Vector4() }, // x0, z0 (north edge), width, depth (m)
	uPisteHalf: { value: 22 },
	/** how far from the camera the trees are drawn (m; Props: scatterDistance): past it the woods are the ground's colour */
	uTreesTo: { value: 384 },
	/** how strong the wind's ripples off the pistes are (0: none; WIND_LOOK) */
	uWindSnow: { value: 1 },
	/** 1: a ski area's cliffs in level bands, as the far mountains' (RockLook.ts); 0: the other modes' rock */
	uRockBands: { value: 1 },
	// the used snow (SnowSurface): its RGBA8 field (wear, broken grooming, loose snow, old tracks), where it
	// lies (x0, z0 north edge, width, depth: m, as uAreaBox), a texel in uv, each channel's share (?snow=notracks:
	// no old tracks) and whether it shows at all (0: the original snow, ?snow=old, Powder Day)
	uSnowField: { value: blank as Texture },
	uSnowBox: { value: new Vector4(0, 0, 1, 1) },
	uSnowTexel: { value: new Vector2(1, 1) },
	uSnowMix: { value: new Vector4(1, 1, 1, 1) },
	uSnowOn: { value: 0 },
	// a ski area in summer (config.terrain.season; src/render/SummerWorld.ts): 1 = the green world (meadow by
	// altitude, forest floor, rock and scree, no snow, no pistes). Winter: 0, and nothing below is touched
	uSummer: { value: 0 },
	// swisstopo's orthophoto as a colour guide (tools/area/summer.mjs): blurred, over the area's grid (near) and
	// over the backdrop (far); each box x0, z0 (south edge), width, depth (m). uOrthoOn 0: our own colours only
	uOrtho: { value: blank as Texture },
	uOrthoFar: { value: blank as Texture },
	uOrthoBox: { value: new Vector4(0, 0, 1, 1) },
	uOrthoFarBox: { value: new Vector4(0, 0, 1, 1) },
	uOrthoOn: { value: 0 },
};

/**
 * The summer look's numbers (the look spike, card 173): tune after a look at the stills.
 */
export const SUMMER_LOOK = {
	/** meadow: lush below `alp[0]` m, the paler, drier alpine turf from `alp[1]` m up (two colours each, in patches) */
	alp: [1450, 2100],
	alpCol: [0.33, 0.43, 0.17],
	alpCol2: [0.5, 0.5, 0.25],
	/** forest floor: needles and earth, moss in patches */
	moss: [0.2, 0.3, 0.12],
	/** rock shows from this steepness (1 − normal.y: 0.2 is ~37°, 0.34 ~49°), a little earlier high up */
	rockAt: [0.2, 0.34],
	/** the ground's small relief in the light (normal tilt): tussocks on the meadow, broken rock */
	tussock: 0.2,
	rockBump: 0.45,
	/** the orthophoto: how far the ground takes its colour (0..1), its brightness against our palette (the
	 *  photo is far darker than the game's colours), the range its brightness may take (its own shadows are
	 *  baked in: ours come from the sun, so they're lifted), and its saturation */
	orthoMix: 0.85,
	orthoGain: 2.6,
	orthoRange: [0.11, 0.7],
	orthoSat: 1.3,
};

/** a ski area's snow off the pistes, worked by the wind (winter): two sizes of waves across it, in patches */
const WIND_LOOK = {
	/** where it blows to (x east, z south): from the west-south-west */
	dir: [0.93, -0.37],
	/** the ripples and the drifts: m from crest to crest, how far they tilt the snow */
	ripple: [0.38, 0.075],
	drift: [3.1, 0.06],
	/** m past the groomed edge from which there are any, and all */
	off: [1.5, 9],
	/** m up: sheltered in the valley (`low` of it), all of it on the open heights */
	high: [900, 1900],
	low: 0.45,
};

/** the snow's sparkle: single crystals, each with its own tilt, that flash while they mirror the sun at the camera */
const SPARKLE_LOOK = {
	/** pixels from crystal to crystal (their grid follows the distance), and a glint's radius (px) */
	cell: 8,
	size: 0.75,
	/** how far from mirroring the sun a crystal still shows (radians, about): wider = longer, calmer flashes */
	width: 0.27,
	/** the share of the crystals that can flash: in powder, on a Powder Day, on the piste */
	powder: 0.4,
	fresh: 0.7,
	piste: 0.03,
	/** the brightest glint, in times the light on the snow there */
	bright: 14,
	/** m from the camera: all of it to here, none from there */
	far: [14, 45],
};

/** the orthophoto's colour at a spot, as the ground's own: `o` the photo's (linear), `detail` our small-scale
 *  light and dark (~1) laid over it. Shared by the terrain and the area's backdrop */
export const ORTHO_GLSL = /* glsl */ `
vec3 orthoGuide(vec3 col, vec3 o, float detail) {
	const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
	float ol = max(dot(o, LUMA), 1e-4);
	// its colour without its brightness, a little richer; in its deepest shadows the colour is noise: ours
	vec3 chroma = mix(vec3(1.0), o / ol, ${gf(SUMMER_LOOK.orthoSat)});
	float t = clamp(ol * ${gf(SUMMER_LOOK.orthoGain)}, ${gf(SUMMER_LOOK.orthoRange[0]!)}, ${gf(SUMMER_LOOK.orthoRange[1]!)});
	vec3 g = max(chroma, 0.0) * t * detail;
	return mix(col, g, ${gf(SUMMER_LOOK.orthoMix)} * smoothstep(0.004, 0.02, ol));
}
// the photo at a world spot: the near one inside its box (fading over its last 120 m), the far one past it
vec3 orthoAt(sampler2D near, sampler2D far, vec4 nb, vec4 fb, vec2 p) {
	vec2 nuv = vec2((p.x - nb.x) / nb.z, (nb.y - p.y) / nb.w);
	vec2 fuv = clamp(vec2((p.x - fb.x) / fb.z, (fb.y - p.y) / fb.w), 0.001, 0.999);
	float edge = min(min(nuv.x, 1.0 - nuv.x) * nb.z, min(nuv.y, 1.0 - nuv.y) * nb.w);
	return mix(texture2D(far, fuv).rgb, texture2D(near, clamp(nuv, 0.0, 1.0)).rgb, smoothstep(0.0, 120.0, edge));
}
`;

const VERT_PARS = /* glsl */ `
attribute vec4 biome;
varying vec4 vBiome;
varying vec3 vTerrWorld; // world space (origin restored) for patterns
varying vec3 vTerrN;
uniform sampler2D uTrailMap;
uniform vec2 uTrailCenter;
uniform float uTrailSize;
uniform vec3 uOrigin;
`;

const VERT_BODY = /* glsl */ `
{
	vec4 twp = modelMatrix * vec4(transformed, 1.0);
	vTerrWorld = twp.xyz + uOrigin;
	vTerrN = normalize(mat3(modelMatrix) * objectNormal);
	vBiome = biome;
}
`;

const FRAG_PARS = /* glsl */ `
varying vec4 vBiome;
varying vec3 vTerrWorld;
varying vec3 vTerrN;
uniform sampler2D uTrailMap;
uniform vec2 uTrailCenter;
uniform float uTrailSize;
uniform float uTrailTexel;
uniform float uTrailDepth;
uniform vec3 uSnowCol, uSnowShadeCol, uForestCol, uForestFloorCol, uGrassCol, uGrassCol2;
uniform vec3 uSandCol, uSandCol2, uRockCol, uRockCol2;
uniform float uSparkle;
uniform float uFreshSnow;
uniform float uBiomeDebug;
uniform float uCourse;
uniform float uFace;
uniform float uArea;
uniform sampler2D uAreaMap;
uniform vec4 uAreaBox;
uniform float uPisteHalf;
uniform float uTreesTo;
uniform float uWindSnow;
uniform float uRockBands;
uniform vec4 uCourseA, uCourseB;
uniform float uCourseSnow;
uniform vec3 uDyeCol;
uniform sampler2D uSnowField;
uniform vec4 uSnowBox;
uniform vec2 uSnowTexel;
uniform vec4 uSnowMix;
uniform float uSnowOn;
uniform float uSummer;
uniform sampler2D uOrtho, uOrthoFar;
uniform vec4 uOrthoBox, uOrthoFarBox;
uniform float uOrthoOn;
float terrDetail; // summer: the ground's small light and dark (~1), for the orthophoto's colour
${NOISE_GLSL}
${ORTHO_GLSL}
${SUMMER ? MEADOW_GLSL : WOOD_GLSL + ROCK_GLSL + ROCK_NEAR_GLSL}
vec2 terrRockTilt; // a near cliff's beds in the light (normal tilt in x, z)
vec4 terrSnow; // the used snow here (SnowSurface): wear, broken grooming, loose snow, old tracks; 0 off its field
vec2 terrOldGrad; // the old tracks' slope in x, z (per m)
// value noise's slope at scale sc (m), faded out before its cells get under ~3 pixels (no shimmer); px: metres
// per pixel here (fwidth, taken outside any branch)
vec2 snowGrad(vec2 p, float sc, float px) {
	vec2 q = p / sc;
	float fade = 1.0 - smoothstep(0.2, 0.4, px / sc);
	const float e = 0.2;
	return vec2(vnoise(q + vec2(e, 0.0)) - vnoise(q - vec2(e, 0.0)), vnoise(q + vec2(0.0, e)) - vnoise(q - vec2(0.0, e))) / (2.0 * e) * fade;
}
float terrCourse; // 0..1, on the groomed Big Air course / a real area's piste
float terrPisteD; // real area: distance to the piste's centre line (m)
float terrCord; // real area: corduroy weight (0 at junctions)
vec2 terrPisteGrad; // its gradient in x, z (points away from the centre line)
// a sprayed dye line: soft edges, a little wobble
float dyeLine(float v, float c, float w, vec2 p) {
	float j = (vnoise(p * 0.9) - 0.5) * 0.08;
	return 1.0 - smoothstep(w * 0.5, w * 0.5 + 0.07, abs(v - c + j));
}
float terrWind; // a ski area's wind-worked snow, 0..1: 0 on the pistes, in the woods, on rock
float terrRock;
float terrTrail;
vec2 terrTrailGrad;
float terrSparkle; // the share of the snow's crystals that can flash
vec3 hash32(vec2 p) {
	vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
	p3 += dot(p3, p3.yxz + 33.33);
	return fract((p3.xxy + p3.yzz) * p3.zyx);
}
// one grid of crystals, size m apart (a power of two): p render space (the origin moves in steps of 64 m, so
// the grid stays put), toPx metres to pixels, h the sun-camera half vector along the snow
vec3 glints(vec2 p, float size, mat2 toPx, vec2 h) {
	vec2 cell = floor(p / size);
	vec2 id = mod(cell, 64.0 / size) + 0.5 / size;
	vec3 a = hash32(id);
	float there = 1.0 - smoothstep(terrSparkle * 0.8, terrSparkle, a.z);
	if (there <= 0.0) return vec3(0.0);
	// round on the screen at any slope and distance, and soft: it slides between pixels without blinking
	vec2 d = toPx * (p - (cell + 0.2 + 0.6 * a.xy) * size);
	float dot2 = exp(-dot(d, d) / ${gf(SPARKLE_LOOK.size ** 2)});
	if (dot2 < 0.01) return vec3(0.0);
	vec3 b = hash32(id + 517.0);
	float turn = b.x * 6.2831;
	vec2 off = (h - vec2(cos(turn), sin(turn)) * sqrt(b.y)) / ${gf(SPARKLE_LOOK.width)};
	// a few bright ones among many faint, some a touch warm, some blue
	return mix(vec3(1.0, 0.93, 0.82), vec3(0.84, 0.93, 1.0), fract(b.x * 7.0)) * dot2 * exp(-dot(off, off)) * there * (0.15 + 0.85 * b.z * b.z * b.z);
}
float terrSand;
`;

// albedo + roughness
const FRAG_COLOR = /* glsl */ `
{
	vec4 bw = vBiome / max(vBiome.x + vBiome.y + vBiome.z + vBiome.w, 1e-3);
	vec2 p = vTerrWorld.xz;
	float macroN = fbm2(p * 0.012);
	float midN = fbm2(p * 0.09 + 3.0);
	float fineN = vnoise(p * 1.3);

	terrSnow = vec4(0.0);
	terrOldGrad = vec2(0.0);
	// snow: almost white, slight macro variation (hides tiling, there is no tiling)
	vec3 snow = uSnowCol * (0.95 + 0.07 * macroN + 0.02 * fineN);
	// Each noise below is computed only where its surface shows: a skipped value is multiplied by
	// exactly zero afterwards (bw from a normalised Uint8, terrRock from a smoothstep, only reduced
	// later), so the result is the same to the bit. Real ifs: a ternary computes both sides.
	// alpine forest floor: snow with needles / earth showing through in patches
	float patchy = 0.0;
	if (bw.y > 0.0) patchy = smoothstep(0.55, 0.75, fbm2(p * 0.07 + 11.0) + 0.15 * fineN);
	vec3 forest = mix(uForestCol * (0.93 + 0.08 * midN), uForestFloorCol * (0.8 + 0.4 * fineN), patchy * 0.75);
	// grass: two greens, dry patches
	vec3 grass = uGrassCol;
	if (bw.z > 0.0) grass = mix(uGrassCol, uGrassCol2, smoothstep(0.35, 0.75, fbm2(p * 0.025 + 5.0)));
	grass *= 0.85 + 0.25 * midN + 0.1 * fineN;
	// sand: warm, with lighter crests
	vec3 sand = mix(uSandCol, uSandCol2, smoothstep(0.3, 0.8, macroN + 0.2 * midN));
	vec3 col = snow * bw.x + forest * bw.y + grass * bw.z + sand * bw.w;

	// rock on steep slopes (triplanar-ish: strata along y)
	float steep = 1.0 - vTerrN.y;
	// Big Mountain: the face is 35–45° of snow; rock from ~58° (cliff faces, the sides of rocks)
	vec2 rockAt = uFace > 0.5 ? vec2(0.44, 0.56) : vec2(0.16, 0.27);
	terrRock = smoothstep(rockAt.x, rockAt.y, steep + (midN - 0.5) * 0.12);
	vec3 rock = uRockCol;
	terrRockTilt = vec2(0.0);
${
	SUMMER
		? ''
		: /* glsl */ `  if (uArea * uRockBands > 0.5) {
		// a ski area's cliffs: the far mountains' level bands, finer beds inside them, snow on the ledges
		terrRock = 0.0;
		float px = length(fwidth(vTerrWorld)); // m per pixel
		float faceAt = steep + (macroN - 0.47) * 0.12 - bw.y * ${gf(ROCK.wood)};
		// (n1 adds 0.05 at most: the snow on the gentler slopes skips all of it)
		float n1 = faceAt > ${gf(ROCK.nearAt[0]! - 0.05)} ? fbm2(p / 520.0 + 3.0) : 0.0;
		float face = smoothstep(${gf(ROCK.nearAt[0]!)}, ${gf(ROCK.nearAt[1]!)}, faceAt + (n1 - 0.47) * 0.08);
		if (face > 0.05) {
			float y = vTerrWorld.y;
			// along the face: whichever of x and z runs along it more (both where it turns)
			vec2 out2 = vTerrN.xz / max(length(vTerrN.xz), 1e-3);
			float side = smoothstep(0.44, 0.56, out2.x * out2.x);
			float along = p.x * 0.8 + p.y * 0.6;
			float fine = rockFine(along, y);
			vec2 beds = side < 1.0 ? rockBeds(p.x, y, px) : vec2(0.0);
			if (side > 0.0) beds = mix(beds, rockBeds(p.y + 31.0, y, px), side);
			terrRock = rockShare(rockBands(along, y, n1, macroN, fine) + beds.x * 0.6, face, 0.025) * (1.0 - beds.y);
			if (terrRock > 0.0) {
				// broken along the face, by the height and the line along it (never x and z alone: stripes)
				float at = mix(p.x, p.y, side);
				vec2 q = vec2(at / 1.9 + y * 0.21, y / 0.9 - at * 0.13); // (askew: level cells show as blocks)
				float aa = 1.0 - smoothstep(0.2, 0.5, px);
				float grain = aa > 0.0 ? (vnoise(q) * 0.65 + vnoise(q * 2.3 + 4.0) * 0.35 - 0.5) * aa : 0.0;
				rock = rockColour(fine + beds.x) * (1.0 + 0.4 * grain);
				terrRockTilt = vec2(-out2.y, out2.x) * grain * ${gf(ROCK.relief)} * terrRock;
			}
			// the ledges look up, into the light
			terrRockTilt -= vTerrN.xz * 0.5 * beds.y * smoothstep(0.05, 0.35, face);
		}
	} else `
}
	if (terrRock > 0.0) {
		float strata = vnoise(vec2(vTerrWorld.y * 0.7, (p.x + p.y) * 0.05)) * 0.6 + vnoise(vec2(p.x * 0.4, vTerrWorld.y * 1.9)) * 0.4;
		rock = mix(uRockCol, uRockCol2, strata) * (0.8 + 0.35 * fineN);
		// snow catches on rock ledges in the snow biome
		rock = mix(rock, uSnowCol * 0.9, bw.x * smoothstep(0.55, 0.8, vnoise(p * 0.5) + vTerrN.y * 0.6) * 0.7);
	}
	// Big Air: a groomed course (smooth, bright, no rock on the steep shaped faces) + blue dye
	terrDetail = 1.0;
	if (uSummer > 0.5) {
		// the green world: meadow (lush low down, paler alpine turf high up), forest floor under the trees,
		// rock on steep ground and scree high up; no snow anywhere
		float high = smoothstep(${gf(SUMMER_LOOK.alp[0]!)}, ${gf(SUMMER_LOOK.alp[1]!)}, vTerrWorld.y + (macroN - 0.5) * 260.0);
		vec3 lush = mix(uGrassCol, uGrassCol2, smoothstep(0.4, 0.8, fbm2(p * 0.025 + 5.0)) * 0.5);
		vec3 alp = mix(${gv(SUMMER_LOOK.alpCol)}, ${gv(SUMMER_LOOK.alpCol2)}, smoothstep(0.3, 0.75, fbm2(p * 0.02 + 9.0)));
		float gd = 0.8 + 0.26 * midN + 0.14 * fineN;
		vec3 meadow = mix(lush, alp, high) * gd;
		float fd = 0.8 + 0.4 * fineN;
		vec3 floorCol = mix(uForestFloorCol, ${gv(SUMMER_LOOK.moss)}, smoothstep(0.4, 0.7, fbm2(p * 0.11 + 11.0))) * fd;
		col = meadow * bw.z + floorCol * bw.y + snow * bw.x + sand * bw.w;
		terrRock = smoothstep(${gf(SUMMER_LOOK.rockAt[0]!)}, ${gf(SUMMER_LOOK.rockAt[1]!)}, steep + (midN - 0.5) * 0.16 + high * 0.03);
		float rd = 1.0;
		if (terrRock > 0.0) {
			float strata = vnoise(vec2(vTerrWorld.y * 0.7, (p.x + p.y) * 0.05)) * 0.6 + vnoise(vec2(p.x * 0.4, vTerrWorld.y * 1.9)) * 0.4;
			rd = 0.8 + 0.35 * fineN;
			rock = mix(uRockCol, uRockCol2, strata) * rd;
			// grass holds on the ledges
			rock = mix(rock, meadow * 0.85, smoothstep(0.6, 0.85, vnoise(p * 0.45) + vTerrN.y * 0.55) * 0.6);
		}
		terrDetail = mix((gd * bw.z + fd * bw.y) / 1.0, rd / 0.975, terrRock);
	}
	terrCourse = 0.0;
	terrPisteD = 0.0;
	terrCord = 0.0;
	terrPisteGrad = vec2(0.0);
	if (uArea > 0.5 && uSummer < 0.5) {
		// groomed pistes: smooth, even snow, no rock showing
		vec2 auv = vec2((vTerrWorld.x - uAreaBox.x) / uAreaBox.z, (uAreaBox.y - vTerrWorld.z) / uAreaBox.w);
		vec4 am = texture2D(uAreaMap, auv);
		float pd = am.r;
		terrCord = am.g;
		vec2 e = 1.0 / uAreaBox.zw; // 1 m in uv
		terrPisteGrad = vec2(
			texture2D(uAreaMap, auv + vec2(e.x, 0.0)).r - texture2D(uAreaMap, auv - vec2(e.x, 0.0)).r,
			texture2D(uAreaMap, auv - vec2(0.0, e.y)).r - texture2D(uAreaMap, auv + vec2(0.0, e.y)).r) * 0.5;
		terrPisteD = pd;
		terrCourse = 1.0 - smoothstep(uPisteHalf - 0.3, uPisteHalf + 1.2, pd);
		terrRock *= 1.0 - terrCourse * 0.9;
		// groomed: packed, matte, a touch greyer; powder: bright, fresh (and it sparkles more)
		vec3 groomedCol = uSnowCol * vec3(0.95, 0.955, 0.965) * (0.99 + 0.012 * fineN);
		vec3 powderCol = col * (1.0 + 0.03 * midN);
		col = mix(powderCol, groomedCol, terrCourse);
		if (uSnowOn > 0.0) {
			// the used snow: sampled everywhere (mipmaps need it outside branches that vary per pixel), kept to its box
			vec2 suv = vec2((vTerrWorld.x - uSnowBox.x) / uSnowBox.z, (uSnowBox.y - vTerrWorld.z) / uSnowBox.w);
			// the window round the rider (SnowWindow) fades out over its last ${gf(SNOW_LOOK.edgeFade)} m: its border never shows
			float edgeM = min(min(suv.x, 1.0 - suv.x) * uSnowBox.z, min(suv.y, 1.0 - suv.y) * uSnowBox.w);
			float inBox = smoothstep(0.0, ${gf(SNOW_LOOK.edgeFade)}, edgeM) * uSnowOn;
			vec2 se = 1.5 * uSnowTexel;
			terrSnow = texture2D(uSnowField, suv) * uSnowMix * inBox;
			// the old tracks' slope over a 3-texel stencil (a 1-texel difference aliases), in world metres
			float gx = texture2D(uSnowField, suv + vec2(se.x, 0.0)).a - texture2D(uSnowField, suv - vec2(se.x, 0.0)).a;
			float gz = texture2D(uSnowField, suv - vec2(0.0, se.y)).a - texture2D(uSnowField, suv + vec2(0.0, se.y)).a;
			terrOldGrad = vec2(gx / (2.0 * se.x * uSnowBox.z), gz / (2.0 * se.y * uSnowBox.w)) * uSnowMix.a * inBox;
			// wear, broken grooming and old tracks are the groomed piste's; loose snow reaches past its edge
			terrSnow.rga *= terrCourse;
			terrOldGrad *= terrCourse;
			col *= mix(vec3(1.0), ${gv(SNOW_LOOK.wearTint)}, terrSnow.r);
			col = mix(col, powderCol, terrSnow.b * ${gf(SNOW_LOOK.looseBright)});
			col *= 1.0 + ${gf(SNOW_LOOK.looseLift)} * terrSnow.b;
			col *= mix(vec3(1.0), ${gv(SNOW_LOOK.oldTint)}, terrSnow.a);
		}
	}
	if (uCourse > 0.5) {
		float d = -vTerrWorld.z;
		float ax = abs(vTerrWorld.x);
		terrCourse = (1.0 - smoothstep(uCourseB.y - 2.0, uCourseB.y + 1.0, ax)) * smoothstep(-2.0, 0.0, d);
		terrRock *= 1.0 - terrCourse;
		vec3 groomed = mix(col * (1.03 + 0.02 * fineN), uSnowCol * (0.985 + 0.015 * fineN), uCourseSnow);
		col = mix(col, groomed, terrCourse * 0.8);
	}
	col = mix(col, rock, terrRock);
	if (uSummer > 0.5 && uOrthoOn > 0.5) col = orthoGuide(col, orthoAt(uOrtho, uOrthoFar, uOrthoBox, uOrthoFarBox, p), terrDetail);
${
	SUMMER
		? /* glsl */ `  {
		// the meadow's patches: grazed, long, dry (the blades have the same)
		float mw = bw.z * (1.0 - terrRock) * (1.0 - smoothstep(${gf(MEADOW_LOOK.far[0]!)}, ${gf(MEADOW_LOOK.far[1]!)}, distance(vAtmoWorld, uCamPos)));
		if (mw > 0.0) col *= mix(vec3(1.0), meadowTone(meadowAt(p)), mw);
	}`
		: /* glsl */ `  if (uArea > 0.5) {
		// a ski area's woods past the last trees drawn: dark from afar, not bare snow
		float wf = smoothstep(uTreesTo * 0.85, uTreesTo * 1.2, distance(vAtmoWorld.xz, uCamPos.xz));
		if (wf > 0.0) col = mix(col, farWood(vTerrWorld), wf * smoothstep(0.2, 0.6, bw.y + (midN - 0.5) * 0.3) * smoothstep(18.0, 28.0, terrPisteD));
	}`
}
	if (uCourse > 0.5) {
		float d = -vTerrWorld.z;
		float ax = abs(vTerrWorld.x);
		float kw = uCourseB.x;
		float dye = 0.0;
		// the lip: a band across the kicker's edge
		dye = max(dye, dyeLine(d, uCourseA.y - 0.3, 0.45, p) * step(ax, kw - 0.2));
		// the kicker's sides, up from its foot to the lip
		dye = max(dye, dyeLine(ax, kw - 0.3, 0.3, p) * step(uCourseA.x - 4.0, d) * step(d, uCourseA.y));
		// the knuckle: land past this
		dye = max(dye, dyeLine(d, uCourseA.z, 0.45, p) * step(ax, uCourseB.y - 1.5));
		// landing sides: dashes down to the end of the landing
		float dash = step(0.45, fract(d / 3.0));
		dye = max(dye, dyeLine(ax, uCourseB.y - 2.0, 0.3, p) * dash * step(uCourseA.z, d) * step(d, uCourseA.w));
		// inrun guides toward the kicker: dashes
		float dash2 = step(0.5, fract(d / 4.0));
		dye = max(dye, dyeLine(ax, kw + 0.6, 0.22, p) * dash2 * step(uCourseB.z, d) * step(d, uCourseB.w));
		// dye soaks in unevenly
		dye *= 0.65 + 0.35 * vnoise(p * 3.1 + 7.0);
		col = mix(col, uDyeCol, dye * 0.85);
	}

	// trails
	vec2 tuv = (vTerrWorld.xz - uOrigin.xz - uTrailCenter) / uTrailSize + 0.5;
	terrTrail = 0.0;
	terrTrailGrad = vec2(0.0);
	if (tuv.x > 0.0 && tuv.x < 1.0 && tuv.y > 0.0 && tuv.y < 1.0) {
		// groove slope in world units over a 3-texel stencil (a 1-texel difference aliases)
		float e = 1.5 * uTrailTexel;
		terrTrail = texture2D(uTrailMap, tuv).r;
		float tx = texture2D(uTrailMap, tuv + vec2(e, 0.0)).r - texture2D(uTrailMap, tuv - vec2(e, 0.0)).r;
		float tz = texture2D(uTrailMap, tuv + vec2(0.0, e)).r - texture2D(uTrailMap, tuv - vec2(0.0, e)).r;
		terrTrailGrad = vec2(tx, tz) / (2.0 * e * uTrailSize) * uTrailDepth;
		float edgeFade = smoothstep(0.0, 0.08, min(min(tuv.x, tuv.y), min(1.0 - tuv.x, 1.0 - tuv.y)));
		terrTrail *= edgeFade;
		terrTrailGrad *= edgeFade;
	}
	float tr = clamp(terrTrail, 0.0, 1.0);
	// snow: compressed = slightly darker/bluer; grass: flattened = lighter; sand: darker
	vec3 trailTint = vec3(0.9, 0.93, 1.0) * bw.x + vec3(0.9, 0.93, 1.0) * bw.y + vec3(1.15, 1.12, 0.95) * bw.z + vec3(0.84, 0.8, 0.78) * bw.w;
	col *= mix(vec3(1.0), trailTint, tr * (1.0 - terrRock));

${
	SUMMER
		? ''
		: /* glsl */ `  terrWind = 0.0;
	if (uArea > 0.5) terrWind = uWindSnow * smoothstep(${gf(WIND_LOOK.off[0]!)}, ${gf(WIND_LOOK.off[1]!)}, terrPisteD - uPisteHalf) * (1.0 - smoothstep(0.02, 0.3, bw.y)) * (1.0 - terrRock) * (1.0 - tr)
		* mix(${gf(WIND_LOOK.low)}, 1.0, smoothstep(${gf(WIND_LOOK.high[0]!)}, ${gf(WIND_LOOK.high[1]!)}, vTerrWorld.y)) * mix(0.12, 1.0, smoothstep(0.4, 0.6, macroN * 0.4 + midN * 0.6));
`
}
	terrSand = bw.w * (1.0 - terrRock) * (1.0 - terrCourse * 0.85); // raked smooth on a course
	// fresh powder glitters, the piste hardly; loose snow on it does, scraped hardpack and tracks don't
	terrSparkle = mix(${gf(SPARKLE_LOOK.powder)}, ${gf(SPARKLE_LOOK.fresh)}, uFreshSnow * uArea);
	terrSparkle = mix(terrSparkle, ${gf(SPARKLE_LOOK.piste)}, terrCourse * (1.0 - ${gf(SNOW_LOOK.looseSparkle)} * terrSnow.b));
	terrSparkle *= (bw.x + bw.y * 0.7) * (1.0 - terrRock) * (1.0 - tr * 0.7) * (1.0 - 0.8 * terrSnow.r);
	if (uSummer > 0.5) terrSparkle = 0.0;

	if (uBiomeDebug > 0.5) col = vec3(bw.x + bw.w, bw.y + bw.x, bw.z + bw.x) * 0.8 + terrRock * vec3(0.2, 0.0, 0.0);
	diffuseColor.rgb = col;
}
`;

const FRAG_ROUGH = /* glsl */ `
roughnessFactor = mix(0.72, 0.95, clamp(vBiome.z + vBiome.w * 0.5 + terrRock, 0.0, 1.0));
if (uSummer > 0.5) roughnessFactor = 0.95;
if (uSnowOn > 0.0) {
	// the used snow: scraped patches polished (some of a patch more), skied-off and loose snow rougher, old
	// tracks packed a little smoother
	float sk = 1.0 - terrRock;
	float glaze = 0.85 + 0.3 * vnoise(vTerrWorld.xz * 0.35 + 5.0);
	roughnessFactor = mix(roughnessFactor, ${gf(SNOW_LOOK.brokenRough)}, terrSnow.g * (1.0 - terrSnow.r) * sk);
	roughnessFactor = mix(roughnessFactor, ${gf(SNOW_LOOK.wearRough)} * glaze, terrSnow.r * sk);
	roughnessFactor = mix(roughnessFactor, ${gf(SNOW_LOOK.oldRough)}, terrSnow.a * 0.7 * sk);
	roughnessFactor = mix(roughnessFactor, ${gf(SNOW_LOOK.looseRough)}, terrSnow.b * sk);
}
`;

// perturb normals: trail groove edges and wind ripples on sand
const FRAG_NORMAL = /* glsl */ `
{
	vec3 bump = vec3(0.0);
	float snowPx = length(fwidth(vTerrWorld.xz)); // m per pixel (the used snow's detail fades with it)
	bump.xz += terrTrailGrad + terrRockTilt;
	if (terrCourse > 0.01 && uArea > 0.5) {
		// real piste: corduroy along the piste (the groomers drive along it): lines of equal
		// distance from the centre line, so they follow every bend
		{
			float cdist = length(uCamPos - (vTerrWorld - uOrigin));
			float ph = terrPisteD * 6.2831 / 0.32;
			// fade before the stripes get finer than ~4 pixels (else they shimmer as moiré)
			float aa = 1.0 - smoothstep(0.8, 1.6, fwidth(ph));
			// where two pistes' lines meet the distance field creases (the filtered gradient shrinks
			// there): fade the stripes out instead of drawing chevrons
			float seam = smoothstep(0.7, 0.95, length(terrPisteGrad)) * terrCord;
			// (skied off where the used snow is worn or broken)
			vec2 b = terrPisteGrad * cos(ph) * 0.06 * terrCourse * aa * seam * smoothstep(22.0, 5.0, cdist) * (1.0 - terrTrail) * (1.0 - max(terrSnow.r * ${gf(SNOW_LOOK.wearCord)}, terrSnow.g * ${gf(SNOW_LOOK.brokenCord)}));
			bump.xz += b;
		}
	}
	if (terrCourse > 0.01 && uArea < 0.5) {
		// groomer corduroy: fine ridges along the fall line, fading out with distance
		float cdist = length(uCamPos - (vTerrWorld - uOrigin));
		float cord = sin(vTerrWorld.x * 6.2831 / 0.32);
		bump.x += cord * 0.035 * terrCourse * smoothstep(22.0, 5.0, cdist) * (1.0 - terrTrail);
	}
	if (terrSnow.r + terrSnow.g + terrSnow.b + terrSnow.a > 0.002) {
		// the used snow: scraped patches in broad waves, skied-off snow choppy, loose snow lumpy, old tracks'
		// grooves (shallower than a live track's, and under it)
		vec2 p = vTerrWorld.xz;
		float cdist = length(uCamPos - (vTerrWorld - uOrigin));
		bump.xz += snowGrad(p + 3.1, 2.5, snowPx) * ${gf(SNOW_LOOK.wearWave)} * terrSnow.r;
		float chop = terrSnow.g * (1.0 - terrSnow.r);
		if (chop > 0.0) bump.xz += (snowGrad(p, 0.7, snowPx) * 0.6 + snowGrad(p + 9.7, 1.6, snowPx) * 0.4) * ${gf(SNOW_LOOK.brokenChop)} * chop;
		if (terrSnow.b > 0.0) bump.xz += (snowGrad(p + 21.3, 1.1, snowPx) * 0.65 + snowGrad(p - 4.2, 0.45, snowPx) * 0.35) * ${gf(SNOW_LOOK.looseLump)} * terrSnow.b;
		bump.xz += terrOldGrad * ${gf(SNOW_LOOK.oldDepth)} * (1.0 - clamp(terrTrail, 0.0, 1.0)) * (1.0 - smoothstep(${gf(SNOW_LOOK.oldFar * 0.4)}, ${gf(SNOW_LOOK.oldFar)}, cdist));
	}
	if (uSummer > 0.5) {
		// summer: the meadow's tussocks and the rock's breaks in the light (the 2 m ground alone is too smooth)
		vec2 p = vTerrWorld.xz;
		bump.xz += (snowGrad(p + 5.3, 0.9, snowPx) * 0.55 + snowGrad(p - 7.1, 3.4, snowPx) * 0.45) * ${gf(SUMMER_LOOK.tussock)} * (1.0 - terrRock);
		if (terrRock > 0.0) bump.xz += (snowGrad(p + 13.0, 0.55, snowPx) * 0.6 + snowGrad(p - 2.9, 2.2, snowPx) * 0.4) * ${gf(SUMMER_LOOK.rockBump)} * terrRock;
	}
${
	SUMMER
		? ''
		: /* glsl */ `  if (terrWind > 0.01) {
		// across the wind: steep to the lee, long to windward (the second wave), the crests wander and break off
		vec2 p = vTerrWorld.xz;
		const vec2 w = vec2(${WIND_LOOK.dir.map(gf).join(', ')});
		vec2 q = vec2(dot(p, w), dot(p, vec2(-w.y, w.x))); // along the wind, across it
		float bend = vnoiseFine(q * vec2(0.14, 0.12)) * 3.0 + vnoiseFine(q * vec2(0.6, 0.9) + 7.0) * 0.45; // m (more, and it's a desert)
		vec2 k = 6.2831 / vec2(${gf(WIND_LOOK.ripple[0]!)}, ${gf(WIND_LOOK.drift[0]!)});
		// gone before a wave gets finer than ~4 pixels
		vec2 aa = 1.0 - smoothstep(0.7, 1.5, k * snowPx);
		float slope = 0.0;
		if (aa.x > 0.0) {
			float ph = (q.x + bend * 0.5) * k.x;
			slope += (cos(ph) + 0.4 * cos(2.0 * ph + 0.9)) * ${gf(WIND_LOOK.ripple[1]!)} * aa.x * smoothstep(0.35, 0.75, vnoise(q * vec2(0.8, 0.7) + 3.0));
		}
		if (aa.y > 0.0) {
			float ph = (q.x + bend) * k.y;
			slope += (cos(ph) + 0.4 * cos(2.0 * ph + 0.9)) * ${gf(WIND_LOOK.drift[1]!)} * aa.y * smoothstep(0.35, 0.8, vnoise(q * vec2(0.35, 0.3) + 13.0));
		}
		bump.xz += w * slope * terrWind;
	}
`
}  if (terrSand > 0.01) {
		// ripples perpendicular to the wind, slightly wavy
		vec2 p = vTerrWorld.xz;
		float a = 0.35;
		vec2 wdir = vec2(sin(a), cos(a));
		float ph = dot(p, wdir) * 5.5 + vnoiseFine(p * 0.35) * 5.0;
		float r = cos(ph) * (0.6 + 0.4 * vnoise(p * 0.8));
		bump.xz += wdir * r * 0.22 * terrSand;
	}
	if (length(bump) > 0.0) {
		vec3 nW = normalize(vTerrN + vec3(bump.x, 0.0, bump.z));
		vec3 nV = normalize((viewMatrix * vec4(nW, 0.0)).xyz);
		normal = normalize(mix(normal, nV, 0.85));
	}
}
`;

// sheen (sand, scraped snow) as emissive, view dependent
const FRAG_EMISSIVE = /* glsl */ `
{
	vec3 V = normalize(uCamPos - (vTerrWorld - uOrigin));
	// sand: warm sheen at grazing angles
	float fres = pow(1.0 - max(dot(V, vTerrN), 0.0), 4.0);
	totalEmissiveRadiance += uSunFogColor * fres * terrSand * 0.12;
	// scraped hardpack: the sky in it at grazing angles (the sun's glint comes from its lower roughness)
	if (terrSnow.r > 0.0) totalEmissiveRadiance += uFogColor * pow(1.0 - max(dot(V, vTerrN), 0.0), 5.0) * terrSnow.r * (1.0 - terrRock) * ${gf(SNOW_LOOK.wearSheen)};
}
`;

// the snow's sparkle, after the lights: as bright as the sun is on the snow there (none in the shade)
const FRAG_SPARKLE = /* glsl */ `
{
	// (derivatives outside the branch)
	vec2 p = vAtmoWorld.xz;
	vec2 dx = dFdx(p), dy = dFdy(p);
	vec3 toCam = uCamPos - vAtmoWorld;
	float dist = length(toCam);
	float det = dx.x * dy.y - dx.y * dy.x;
	float k = terrSparkle * uSparkle * (1.0 - smoothstep(${gf(SPARKLE_LOOK.far[0]!)}, ${gf(SPARKLE_LOOK.far[1]!)}, dist));
	if (k > 0.001 && abs(det) > 1e-12) {
		vec3 H = normalize(toCam / dist + uSunDir);
		vec2 h = (H - vTerrN * dot(H, vTerrN)).xz;
		mat2 toPx = mat2(dy.y, -dx.y, -dy.x, dx.x) / det;
		// two grids, crossfaded as the snow comes nearer: nothing pops
		float size = max(${gf(SPARKLE_LOOK.cell)} * sqrt(abs(det)), ${gf(SPARKLE_LOOK.cell / 2)} * max(length(dx), length(dy)));
		float level = clamp(log2(size), -8.0, 0.0);
		float lo = min(floor(level), -1.0);
		float f = level - lo;
		vec3 g = glints(p, exp2(lo), toPx, h) * (1.0 - f) + glints(p, exp2(lo + 1.0), toPx, h) * f;
		float lit = dot(reflectedLight.directDiffuse, vec3(0.2126, 0.7152, 0.0722));
		totalEmissiveRadiance += g * lit * (k / terrSparkle) * ${gf(SPARKLE_LOOK.bright)};
	}
}
`;

export function createTerrainMaterial() {
	const m = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0 });
	patchAtmosphere(
		m,
		(shader) => {
			Object.assign(shader.uniforms, terrainUniforms);
			shader.vertexShader = shader.vertexShader
				.replace('#include <common>', `#include <common>\n${VERT_PARS}`)
				.replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERT_BODY}`);
			shader.fragmentShader = shader.fragmentShader
				.replace('#include <common>', `#include <common>\n${FRAG_PARS}`)
				.replace('#include <color_fragment>', `#include <color_fragment>\n${FRAG_COLOR}`)
				.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${FRAG_ROUGH}`)
				.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${FRAG_NORMAL}`)
				.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${FRAG_EMISSIVE}`)
				.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${FRAG_SPARKLE}`);
		},
		'terrain',
	);
	return m;
}
