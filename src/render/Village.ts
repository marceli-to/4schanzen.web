import { Group, InstancedMesh, Matrix4, type Mesh, type MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { hash2 } from '../line/core/noise';
import { patchAtmosphere } from '../line/render/Atmosphere';
import type { Hill } from '../world/Hill';
import { ground, halfWidth, inVillage } from '../world/Land';

const HOUSES = ['hut-chalet-2', 'hut-chalet-3', 'hut-chalet-4', 'hut-hotel'];
const Y = new Vector3(0, 1, 0);

/** Line's chalets in the valley, and its nets along the prepared snow */
export async function buildVillage(hill: Hill) {
	const group = new Group();
	const loader = new GLTFLoader();
	const add = async (name: string, at: Matrix4[]) => {
		const gltf = await loader.loadAsync(`${import.meta.env.BASE_URL}models/${name}.glb`);
		gltf.scene.updateMatrixWorld(true);
		gltf.scene.traverse((o) => {
			const mesh = o as Mesh;
			if (!mesh.isMesh) return;
			const im = new InstancedMesh(mesh.geometry, patchAtmosphere(mesh.material as MeshStandardMaterial, undefined, 'plain'), at.length);
			at.forEach((m, i) => im.setMatrixAt(i, m.clone().multiply(mesh.matrixWorld)));
			im.receiveShadow = true;
			group.add(im);
		});
	};
	const houses: Matrix4[][] = HOUSES.map(() => []);
	for (let i = 0; i < 16; i++)
		for (let j = -9; j < 9; j++) {
			const x = hill.end + 120 + (i + hash2(i, j, 41) * 0.6) * 34;
			const side = (j + 0.5 + (hash2(i, j, 42) - 0.5) * 0.6) * 36;
			if (hash2(i, j, 43) > 0.42 || !inVillage(hill, x, side)) continue;
			const pick = hash2(i, j, 44);
			houses[pick > 0.93 ? 3 : Math.floor(pick * 3.2)]!.push(new Matrix4().compose(
				new Vector3(side, ground(hill, x, side) - 0.4, -x),
				new Quaternion().setFromAxisAngle(Y, Math.round(hash2(i, j, 45) * 4) * (Math.PI / 2) + (hash2(i, j, 46) - 0.5) * 0.5),
				new Vector3(1, 1, 1),
			));
		}
	// 10 m pieces, each along the ground from one end to the other
	const nets: Matrix4[] = [];
	const a = new Vector3();
	const b = new Vector3();
	for (const s of [-1, 1])
		for (let x = 24; x < hill.L.x + 8; x += 9.6) {
			const end = (v: Vector3, at: number) => v.set(s * (halfWidth(hill, at) + 0.8), hill.height(at) + 0.15, -at);
			end(a, x);
			end(b, x + 9.6);
			const mid = a.clone().add(b).multiplyScalar(0.5);
			nets.push(new Matrix4().compose(mid, new Quaternion().setFromUnitVectors(new Vector3(1, 0, 0), b.sub(a).normalize()), new Vector3(1, 0.6, 1)));
		}
	await Promise.all([...HOUSES.map((h, i) => add(h, houses[i]!)), add('net-a', nets)]);
	return group;
}
