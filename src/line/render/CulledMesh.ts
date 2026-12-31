import { DynamicDrawUsage, Frustum, InstancedMesh, Matrix4, Vector3, type BufferGeometry, type Material, type PerspectiveCamera } from 'three';

/**
 * What the next frame sees, in world metres (not render space: `origin` is taken out): the camera's
 * six planes (nx, ny, nz, c; inside is ≥ 0) and the sun's shadow box, endless along the light.
 */
export class View {
	readonly planes = new Float64Array(24);
	/** the shadow box: its middle, the way to the sun (unit), its two sides across it (as three turns the light's camera),
	 *  half its width (m; below 0: no shadows) */
	private readonly at = new Vector3();
	private readonly sun = new Vector3(0, 1, 0);
	private readonly right = new Vector3();
	private readonly up = new Vector3();
	private half = -1;

	/** the camera (render space) as it will be drawn, `origin` its shift to world metres */
	look(cam: PerspectiveCamera, origin: { x: number; y: number; z: number }) {
		cam.updateMatrixWorld();
		frustum.setFromProjectionMatrix(m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
		frustum.planes.forEach((p, i) => {
			const n = p.normal;
			this.planes.set([n.x, n.y, n.z, p.constant - (n.x * origin.x + n.y * origin.y + n.z * origin.z)], i * 4);
		});
	}

	/** the shadow box: `half` m each way round `at` (render space), looked at along `dir`; `on` false: no shadows */
	light(at: Vector3, dir: Vector3, half: number, on: boolean, origin: { x: number; y: number; z: number }) {
		this.at.copy(at).add(origin as Vector3);
		this.sun.copy(dir);
		this.right.set(dir.z, 0, -dir.x);
		if (this.right.lengthSq() < 1e-12) this.right.set(1, 0, 0);
		this.up.crossVectors(dir, this.right.normalize());
		this.half = on ? half : -1;
	}

	sees(x: number, y: number, z: number, r: number) {
		const P = this.planes;
		for (let i = 0; i < 24; i += 4) if (P[i]! * x + P[i + 1]! * y + P[i + 2]! * z + P[i + 3]! < -r) return false;
		return true;
	}

	/** does a ball far off reach into the picture: `far` m from the camera towards `dir` (unit), `r` m its radius? (By the
	 *  picture's four sides, which all go through the camera: however far, never cut off by the far plane) */
	reaches(dir: { x: number; y: number; z: number }, far: number, r: number) {
		const P = this.planes;
		for (let i = 0; i < 16; i += 4) if ((P[i]! * dir.x + P[i + 1]! * dir.y + P[i + 2]! * dir.z) * far < -r) return false;
		return true;
	}

	/** can a ball here throw a shadow that is seen? It's in the box (however far up the light), and its way on down the
	 *  light comes through the picture */
	shades(x: number, y: number, z: number, r: number) {
		if (this.half < 0) return false;
		const { at, right, up, sun, planes: P } = this;
		const ox = x - at.x;
		const oy = y - at.y;
		const oz = z - at.z;
		const reach = this.half + r;
		if (Math.abs(ox * right.x + oy * right.y + oz * right.z) > reach || Math.abs(ox * up.x + oy * up.y + oz * up.z) > reach) return false;
		for (let i = 0; i < 24; i += 4) {
			const n = P[i]! * x + P[i + 1]! * y + P[i + 2]! * z + P[i + 3]!;
			const down = (P[i]! * sun.x + P[i + 1]! * sun.y + P[i + 2]! * sun.z) * SHADOW_WAY;
			if (Math.max(n, n - down) < -r - SHADOW_SLACK) return false;
		}
		return true;
	}
}

/** m a shadow can fall (the light's camera sees no further), and how far beside its spot the ground looks itself up in the
 *  shadow map (Sky: normalBias 0.6, and the soft edge) */
const SHADOW_WAY = 600;
const SHADOW_SLACK = 1.5;
const frustum = new Frustum();
const m = new Matrix4();

/**
 * Many of one model, spread over kilometres (a ski area's towers, chairs, nets, huts): only those in
 * view are drawn, and only those by the rider go into the shadow map. Each keeps its number (`setMatrixAt`
 * as in any InstancedMesh), `total` of them; `cull` packs what the frame needs into the buffer: first
 * what can throw a shadow into the box, then the rest in view. So `count` is the frame's, not the total.
 * (What throws a shadow from out of view is in the picture's part too. Where that is many, the trees, there are two
 * meshes: one without shadows, and one `shadowOnly`.)
 */
export class CulledMesh extends InstancedMesh {
	readonly total: number;
	/** how many there are now, the first ones (at most `total`, the room there is) */
	live: number;
	/** where the matrices' own origin lies in the world (m) */
	readonly corner = { x: 0, y: 0, z: 0 };
	/** what is drawn in the coming frame: into the shadow map, and in all */
	near = 0;
	shown = 0;
	private readonly all: Float32Array;
	/** each one's ball: centre (world), radius (0: scaled to nothing, never drawn) */
	private readonly balls: Float64Array;
	private readonly ball: { x: number; y: number; z: number; r: number };
	private readonly shades: boolean;
	/** which are in the buffer, in order, and which will be */
	private order: Int32Array;
	private next: Int32Array;
	private far: Int32Array;
	private stale = true;

	constructor(geo: BufferGeometry, mat: Material | Material[], total: number, shades = true, private readonly shadowOnly = false) {
		super(geo, mat, total);
		if (!geo.boundingSphere) geo.computeBoundingSphere();
		const { center, radius } = geo.boundingSphere!;
		this.ball = { x: center.x, y: center.y, z: center.z, r: radius };
		this.total = this.live = total;
		this.shades = shades;
		this.all = new Float32Array(total * 16);
		this.balls = new Float64Array(total * 4);
		this.order = new Int32Array(total);
		this.next = new Int32Array(total);
		this.far = new Int32Array(total);
		this.instanceMatrix.setUsage(DynamicDrawUsage);
		this.frustumCulled = false; // its own culling, one by one
		this.castShadow = shades;
		this.count = 0;
	}

	override setMatrixAt(i: number, mat: Matrix4) {
		if (!this.all) return super.setMatrixAt(i, mat); // (InstancedMesh's constructor)
		const e = mat.elements;
		this.all.set(e, i * 16);
		const { x, y, z, r } = this.ball;
		const b = i * 4;
		this.balls[b] = e[0]! * x + e[4]! * y + e[8]! * z + e[12]!;
		this.balls[b + 1] = e[1]! * x + e[5]! * y + e[9]! * z + e[13]!;
		this.balls[b + 2] = e[2]! * x + e[6]! * y + e[10]! * z + e[14]!;
		this.balls[b + 3] = r * stretch(e);
		this.stale = true;
		return this;
	}

	override getMatrixAt(i: number, mat: Matrix4) {
		return mat.fromArray(this.all, i * 16);
	}

	/** pack what this frame needs; the buffer is sent only when that has changed */
	cull(v: View) {
		const { balls, order, next, far } = this;
		const c = this.corner;
		let near = 0;
		let rest = 0;
		for (let i = 0; i < this.live; i++) {
			const b = i * 4;
			const r = balls[b + 3]!;
			if (r === 0) continue;
			const x = balls[b]! + c.x;
			const y = balls[b + 1]! + c.y;
			const z = balls[b + 2]! + c.z;
			if (this.shades && v.shades(x, y, z, r)) next[near++] = i;
			else if (!this.shadowOnly && v.sees(x, y, z, r)) far[rest++] = i;
		}
		const shown = near + rest;
		for (let k = 0; k < rest; k++) next[near + k] = far[k]!;
		let same = !this.stale && shown === this.shown;
		for (let k = 0; same && k < shown; k++) same = next[k] === order[k];
		this.near = near;
		this.shown = this.count = shown;
		this.visible = shown > 0;
		this.castShadow = near > 0;
		if (same) return;
		this.order = next;
		this.next = order;
		this.stale = false;
		if (!shown) return;
		const to = this.instanceMatrix.array as Float32Array;
		for (let k = 0; k < shown; k++) {
			const from = next[k]! * 16;
			for (let j = 0; j < 16; j++) to[k * 16 + j] = this.all[from + j]!;
		}
		this.instanceMatrix.clearUpdateRanges();
		this.instanceMatrix.addUpdateRange(0, shown * 16);
		this.instanceMatrix.needsUpdate = true;
	}

	// three draws the shadow map first, then the picture, from the same buffer
	override onBeforeShadow() {
		this.count = this.near;
	}

	override onBeforeRender() {
		this.count = this.shadowOnly ? 0 : this.shown;
	}
}

/** how far a matrix can stretch a length at most (exact for a turn and a scale; a sheared net's a little over) */
function stretch(e: ArrayLike<number>) {
	const dot = (a: number, b: number) => e[a]! * e[b]! + e[a + 1]! * e[b + 1]! + e[a + 2]! * e[b + 2]!;
	const xy = Math.abs(dot(0, 4));
	const xz = Math.abs(dot(0, 8));
	const yz = Math.abs(dot(4, 8));
	return Math.sqrt(Math.max(dot(0, 0) + xy + xz, dot(4, 4) + xy + yz, dot(8, 8) + xz + yz));
}
