import { BoxGeometry, type BufferGeometry, CylinderGeometry, DoubleSide, Euler, Group, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { patchAtmosphere } from '../line/render/Atmosphere';

export const plain = (color: number, roughness = 0.9) => patchAtmosphere(new MeshStandardMaterial({ color, roughness, side: DoubleSide }), undefined, 'plain');

/** collects parts and gives one mesh per material */
export class Builder {
	private readonly parts = new Map<MeshStandardMaterial, BufferGeometry[]>();

	add(m: MeshStandardMaterial, g: BufferGeometry) {
		g.deleteAttribute('uv');
		const list = this.parts.get(m);
		if (list) list.push(g);
		else this.parts.set(m, [g]);
	}

	/** `side`, `y`, `x`: the middle, x along the profile; `pitch`: rad, downhill */
	box(m: MeshStandardMaterial, [w, h, l]: [number, number, number], [side, y, x]: [number, number, number], pitch = 0, yaw = 0) {
		this.add(m, new BoxGeometry(w, h, l).applyMatrix4(new Matrix4().compose(new Vector3(side, y, -x), new Quaternion().setFromEuler(new Euler(-pitch, yaw, 0, 'YXZ')), new Vector3(1, 1, 1))));
	}

	/** a bar between two points (side, y, x) */
	bar(m: MeshStandardMaterial, r: number, a: [number, number, number], b: [number, number, number]) {
		const from = new Vector3(a[0], a[1], -a[2]);
		const way = new Vector3(b[0], b[1], -b[2]).sub(from);
		const len = way.length();
		this.add(m, new CylinderGeometry(r, r, len, 5).applyMatrix4(new Matrix4().compose(from.addScaledVector(way, 0.5), new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), way.normalize()), new Vector3(1, 1, 1))));
	}

	build(shadows = true) {
		const group = new Group();
		for (const [m, list] of this.parts) {
			const mesh = new Mesh(mergeGeometries(list), m);
			mesh.castShadow = shadows;
			mesh.receiveShadow = true;
			group.add(mesh);
		}
		return group;
	}
}
