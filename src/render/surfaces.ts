import { DoubleSide, MeshStandardMaterial } from 'three';
import { NOISE_GLSL, patchAtmosphere } from '../line/render/Atmosphere';

/**
 * What a part is made of, drawn in code. uv is in metres (Builder sees to it). Lines fade out before they get finer
 * than a few pixels.
 */
const LOOKS = {
	plain: '',
	/** boards along u, 18 cm wide, up to 4 m long, each weathered in its own way */
	planks: /* glsl */ `
		float v = vM.y / 0.18, row = floor(v), f = fract(v);
		float u = vM.x / 4.0 + hash12(vec2(row, 3.0)) * 7.0, one = floor(u), g = fract(u) * 4.0;
		float near = 1.0 - smoothstep(0.15, 0.5, px / 0.18);
		diffuseColor.rgb *= mix(1.0, 0.72 + 0.5 * hash12(vec2(row, one)), 0.35 + 0.65 * near);
		diffuseColor.rgb *= 1.0 + near * 0.22 * (vnoise(vec2(vM.x * 1.2 + row * 9.0, vM.y * 60.0)) - 0.5);
		float gap = max(1.0 - smoothstep(0.05, 0.12, min(f, 1.0 - f)), 1.0 - smoothstep(0.0, 0.03, min(g, 4.0 - g)));
		diffuseColor.rgb *= 1.0 - 0.6 * gap * near;`,
	/** formwork panels 2.5 × 1.25 m with their tie holes, stained by the weather */
	concrete: /* glsl */ `
		vec2 q = vM / vec2(2.5, 1.25), id = floor(q), f = fract(q) * vec2(2.5, 1.25);
		float near = 1.0 - smoothstep(0.02, 0.12, px);
		diffuseColor.rgb *= 0.95 + 0.09 * hash12(id + 5.0);
		diffuseColor.rgb *= 0.86 + 0.24 * fbm2(vM * vec2(0.9, 0.22) + 3.0);
		vec2 e = min(f, vec2(2.5, 1.25) - f);
		diffuseColor.rgb *= 1.0 - 0.3 * near * (1.0 - smoothstep(0.01, 0.035, min(e.x, e.y)));
		diffuseColor.rgb *= 1.0 - 0.45 * near * (1.0 - smoothstep(0.03, 0.05, length(e - vec2(0.45, 0.3))));`,
	/** sheet metal with standing seams every 45 cm */
	sheet: /* glsl */ `
		float f = abs(fract(vM.x / 0.45) - 0.5) * 0.45;
		float near = 1.0 - smoothstep(0.03, 0.2, px);
		diffuseColor.rgb *= 1.0 + near * (0.35 * smoothstep(0.19, 0.2, f) - 0.3 * smoothstep(0.205, 0.22, f));
		diffuseColor.rgb *= 0.92 + 0.14 * vnoise(vM * 0.8);`,
	/** panes 1.4 × 1.55 m in dark frames; they show the sky */
	glass: /* glsl */ `
		vec2 cell = vec2(1.4, 1.55), f = mod(vM, cell), e = min(f, cell - f);
		pane = smoothstep(0.045, 0.045 + max(px, 0.01), min(e.x, e.y));
		diffuseColor.rgb = mix(vec3(0.045, 0.06, 0.08), diffuseColor.rgb * (0.75 + 0.5 * hash12(floor(vM / cell) + 2.0)), pane);`,
	/** a grating or a mesh: mostly holes */
	mesh: /* glsl */ `
		vec2 f = abs(fract(vM / 0.12) - 0.5);
		float near = 1.0 - smoothstep(0.02, 0.06, px);
		if (near > 0.5 ? max(f.x, f.y) < 0.36 : hash12(floor(gl_FragCoord.xy)) > 0.45) discard;`,
};
export type Look = keyof typeof LOOKS;

const made = new Map<string, MeshStandardMaterial>();

export function surface(look: Look, color: number, roughness = 0.9) {
	const key = `${look} ${color} ${roughness}`;
	let m = made.get(key);
	if (m) return m;
	m = patchAtmosphere(
		new MeshStandardMaterial({ color, roughness, side: DoubleSide }),
		(shader) => {
			if (look === 'plain') return;
			shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vM;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvM = uv;');
			shader.fragmentShader = shader.fragmentShader
				.replace('#include <common>', `#include <common>\nvarying vec2 vM;\nfloat pane = 0.0;\n${NOISE_GLSL}`)
				.replace('#include <color_fragment>', `{\nfloat px = max(length(dFdx(vM)), length(dFdy(vM)));\n${LOOKS[look]}\n}`);
			if (look === 'glass')
				shader.fragmentShader = shader.fragmentShader.replace(
					'#include <emissivemap_fragment>',
					/* glsl */ `{
						vec3 V = normalize(vAtmoWorld - uCamPos);
						vec3 N = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
						vec3 R = reflect(V, N);
						vec3 sky = mix(uFogColor, uFogColor * vec3(0.35, 0.55, 0.85), smoothstep(0.0, 0.6, R.y));
						sky = mix(uFogColor * vec3(0.2, 0.25, 0.28), sky, smoothstep(-0.12, 0.04, R.y + 0.05 * vnoise(R.xz * 14.0)));
						totalEmissiveRadiance += sky * pane * (0.18 + 0.7 * pow(1.0 - abs(dot(V, N)), 3.0));
					}`,
				);
		},
		`surface-${look}`,
	);
	made.set(key, m);
	return m;
}
