import { Group, InstancedMesh, Matrix4, type Mesh, type MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { patchAtmosphere } from '../line/render/Atmosphere';
import type { Hill } from '../world/Hill';
import { halfWidth } from '../world/Land';

/** Line's nets along the prepared snow: 10 m pieces, each along the ground from one end to the other */
export async function buildNets(hill: Hill) {
	const at: Matrix4[] = [];
	const a = new Vector3();
	const b = new Vector3();
	for (const s of [-1, 1])
		for (let x = 24; x < hill.L.x + 8; x += 9.6) {
			const end = (v: Vector3, x: number) => v.set(s * (halfWidth(hill, x) + 0.8), hill.height(x) + 0.15, -x);
			end(a, x);
			end(b, x + 9.6);
			const mid = a.clone().add(b).multiplyScalar(0.5);
			at.push(new Matrix4().compose(mid, new Quaternion().setFromUnitVectors(new Vector3(1, 0, 0), b.sub(a).normalize()), new Vector3(1, 0.6, 1)));
		}
	const group = new Group();
	const gltf = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/net-a.glb`);
	gltf.scene.updateMatrixWorld(true);
	gltf.scene.traverse((o) => {
		const mesh = o as Mesh;
		if (!mesh.isMesh) return;
		const im = new InstancedMesh(mesh.geometry, patchAtmosphere(mesh.material as MeshStandardMaterial, undefined, 'plain'), at.length);
		at.forEach((m, i) => im.setMatrixAt(i, m.clone().multiply(mesh.matrixWorld)));
		im.receiveShadow = true;
		group.add(im);
	});
	return group;
}
