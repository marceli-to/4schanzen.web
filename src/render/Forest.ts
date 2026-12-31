import { Group, InstancedMesh, Matrix4, Quaternion, Vector3, type PerspectiveCamera } from 'three';
import { world as W } from '../line/config';
import { hash2 } from '../line/core/noise';
import type { View } from '../line/render/CulledMesh';
import { origin } from '../line/render/Origin';
import { RANGES, SpruceField, wideSpruce, type Stand } from '../line/render/Spruce';
import { terrainUniforms } from '../line/render/TerrainMaterial';
import type { Hill } from '../world/Hill';
import { forest, ground } from '../world/Land';

/** m between trees, and how far out they stand; past that the wood is the ground's colour */
const CELL = 7;
const OUT = 520;
const Y = new Vector3(0, 1, 0);

/** Line's spruces: in 128 m squares, those near the camera in more detail */
export class Forest {
	readonly group = new Group();
	private readonly field = new SpruceField();
	private readonly stands: Stand[] = [];

	constructor(hill: Hill, quality: keyof typeof RANGES) {
		const S = W.chunkSize;
		const squares = new Map<string, { base: Vector3; mats: Matrix4[] }>();
		for (let i = Math.floor(-450 / CELL); i < (hill.end + 480) / CELL; i++)
			for (let j = Math.floor(-OUT / CELL); j < OUT / CELL; j++) {
				const x = (i + hash2(i, j, 1)) * CELL;
				const side = (j + hash2(i, j, 2)) * CELL;
				const y = ground(hill, x, side);
				if (hash2(i, j, 3) > forest(hill, x, side, y) * 0.9) continue;
				const cx = Math.floor(side / S) * S;
				const cz = Math.floor(-x / S) * S;
				const key = `${cx} ${cz}`;
				let sq = squares.get(key);
				if (!sq) squares.set(key, (sq = { base: new Vector3(cx, origin.y, cz), mats: [] }));
				const tall = 1.2 + 1.1 * hash2(i, j, 4) ** 1.4;
				const wide = tall * (0.8 + 0.2 * hash2(i, j, 5));
				sq.mats.push(new Matrix4().compose(
					new Vector3(side - cx, y - 0.25, -x - cz),
					new Quaternion().setFromAxisAngle(Y, hash2(i, j, 6) * Math.PI * 2),
					new Vector3(wide, tall, wide),
				));
			}
		const { geo, mat } = wideSpruce();
		for (const { base, mats } of squares.values()) {
			const mesh = new InstancedMesh(geo, mat, mats.length);
			mats.forEach((m, i) => mesh.setMatrixAt(i, m));
			mesh.position.copy(base).sub(origin);
			mesh.receiveShadow = true;
			this.group.add(mesh);
			this.stands.push({ base, mats: mesh.instanceMatrix.array, count: mats.length });
		}
		this.field.setQuality(quality);
		this.group.add(this.field.group);
		terrainUniforms.uTreesTo.value = 480;
	}

	/** once the camera and the sun are in place */
	update(camera: PerspectiveCamera, view: View) {
		this.field.update(camera.position.x, camera.position.z, this.stands);
		this.field.cull(view);
	}
}
