import { BufferAttribute, type BufferGeometry, type Mesh, type MeshStandardMaterial, ShaderChunk } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { patchAtmosphere } from './Atmosphere';

/**
 * The spectators (resources/static/assets/models/pistes/spectator-*.glb, notes in PISTES-3.md): four people,
 * each as two static posed meshes (idle, cheer) with the same origin between the feet, facing +Z.
 * Jacket and beanie sit in one palette cell (48, pure white); the material multiplies only that
 * cell by the instance colour, so one model shows up in any jacket colour.
 */

export const SPECTATOR_KINDS = ['a', 'b', 'c', 'kid'] as const;

export interface SpectatorKind {
	idle: BufferGeometry;
	cheer: BufferGeometry;
}

export interface SpectatorModels {
	kinds: SpectatorKind[];
	mat: MeshStandardMaterial;
}

/** palette cell 48 (row 6, column 0 of 8 × 8): the jacket/hat mask, as glTF UV (origin top left) */
const TINT_UV = [0.0625, 0.8125];

/** per-vertex 1 on the jacket/hat cell, 0 elsewhere */
function markTint(geo: BufferGeometry) {
	const uv = geo.attributes.uv!;
	const t = new Float32Array(uv.count);
	// GLTFLoader keeps glTF's UV convention (flipY false), so compare as stored
	for (let i = 0; i < uv.count; i++) t[i] = Math.abs(uv.getX(i) - TINT_UV[0]!) < 1e-3 && Math.abs(uv.getY(i) - TINT_UV[1]!) < 1e-3 ? 1 : 0;
	geo.setAttribute('aTint', new BufferAttribute(t, 1));
	return geo;
}

let load: Promise<SpectatorModels | null> | null = null;

export function loadSpectators(base: string): Promise<SpectatorModels | null> {
	return (load ??= (async () => {
		const loader = new GLTFLoader();
		let mat: MeshStandardMaterial | null = null;
		const one = async (name: string) => {
			const gltf = await loader.loadAsync(`${base}spectator-${name}.glb`);
			gltf.scene.updateMatrixWorld(true);
			let geo: BufferGeometry | null = null;
			gltf.scene.traverse((o) => {
				const m = o as Mesh;
				if (m.isMesh && !geo) {
					geo = m.geometry.clone().applyMatrix4(m.matrixWorld);
					mat ??= (m.material as MeshStandardMaterial).clone();
				}
			});
			if (!geo) throw new Error(`spectator-${name}: no mesh`);
			return markTint(geo);
		};
		const kinds = await Promise.all(SPECTATOR_KINDS.map(async (k) => ({ idle: await one(`${k}-idle`), cheer: await one(`${k}-cheer`) })));
		const m = mat as MeshStandardMaterial | null;
		if (!m) throw new Error('spectators: no material');
		patchAtmosphere(
			m,
			(shader) => {
				shader.vertexShader = shader.vertexShader
					.replace('#include <common>', '#include <common>\nattribute float aTint;')
					// includes are expanded after this hook: put the chunk in, with the instance colour masked
					.replace('#include <color_vertex>', ShaderChunk.color_vertex.replace('vColor.rgb *= instanceColor.rgb;', 'vColor.rgb *= mix(vec3(1.0), instanceColor.rgb, aTint);'));
			},
			'spectator',
		);
		return { kinds, mat: m };
	})().catch((e) => (console.warn('spectators', e), null)));
}
