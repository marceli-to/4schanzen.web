import { type BufferGeometry, CatmullRomCurve3, CylinderGeometry, Euler, ExtrudeGeometry, Group, Matrix4, Mesh, type MeshStandardMaterial, Quaternion, Shape, TubeGeometry, Vector2, Vector3 } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { grid } from './Land';

/** a point as side (+ right), height, x along the profile */
export type At = [number, number, number];
const world = ([side, y, x]: At) => new Vector3(side, y, -x);
const Y = new Vector3(0, 1, 0);
const ONE = new Vector3(1, 1, 1);

/** collects parts, uv in metres, and gives one mesh per material */
export class Builder {
	private readonly parts = new Map<MeshStandardMaterial, BufferGeometry[]>();

	add(m: MeshStandardMaterial, g: BufferGeometry) {
		const part = g.index ? g.toNonIndexed() : g;
		const list = this.parts.get(m);
		if (list) list.push(part);
		else this.parts.set(m, [part]);
	}

	/** `size`: across, up, along; `at`: its middle; `pitch`: rad, downhill; `r`: how round its edges are (m) */
	box(m: MeshStandardMaterial, size: [number, number, number], at: At, pitch = 0, yaw = 0, r = 0.04) {
		const [w, h, l] = size;
		const g = new RoundedBoxGeometry(w, h, l, 1, Math.min(r, w / 2.1, h / 2.1, l / 2.1));
		const uv = g.getAttribute('uv');
		const face = uv.count / 6;
		for (let i = 0; i < uv.count; i++) {
			const f = Math.floor(i / face);
			uv.setXY(i, uv.getX(i) * (f < 2 ? l : w), uv.getY(i) * (f === 2 || f === 3 ? l : h));
		}
		this.add(m, g.applyMatrix4(new Matrix4().compose(world(at), new Quaternion().setFromEuler(new Euler(-pitch, yaw, 0, 'YXZ')), ONE)));
	}

	/** a round bar between two points */
	bar(m: MeshStandardMaterial, r: number, a: At, b: At, sides = 6) {
		const from = world(a);
		const way = world(b).sub(from);
		const len = way.length();
		const g = new CylinderGeometry(r, r, len, sides);
		const uv = g.getAttribute('uv');
		for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * r * 6.28, uv.getY(i) * len);
		this.add(m, g.applyMatrix4(new Matrix4().compose(from.addScaledVector(way, 0.5), new Quaternion().setFromUnitVectors(Y, way.normalize()), ONE)));
	}

	/** a tube through points */
	tube(m: MeshStandardMaterial, r: number, points: At[], sides = 10) {
		this.add(m, new TubeGeometry(new CatmullRomCurve3(points.map(world)), points.length * 2, r, sides));
	}

	/** an outline seen from the side (x, y), `from`..`to` across */
	slab(m: MeshStandardMaterial, outline: [number, number][], from: number, to: number, bevel = 0.06) {
		this.add(m, extrude(outline, to - from, bevel).translate(0, 0, from).rotateY(Math.PI / 2));
	}

	/** an outline seen from above (side, x along the profile), from y0 to y1; `taper`: its size at the bottom against the top's */
	prism(m: MeshStandardMaterial, outline: [number, number][], y0: number, y1: number, taper = 1, bevel = 0.05) {
		const h = y1 - y0;
		const g = extrude(outline, h, bevel);
		if (taper !== 1) {
			const mid = outline.reduce((s, [a, b]) => [s[0]! + a / outline.length, s[1]! + b / outline.length], [0, 0]) as [number, number];
			const p = g.getAttribute('position');
			for (let i = 0; i < p.count; i++) {
				const k = taper + ((1 - taper) * p.getZ(i)) / h;
				p.setXY(i, mid[0] + (p.getX(i) - mid[0]) * k, mid[1] + (p.getY(i) - mid[1]) * k);
			}
			g.computeVertexNormals();
		}
		this.add(m, g.rotateX(-Math.PI / 2).translate(0, y0, 0));
	}

	/** a railing along points: posts, a round handrail, panels of mesh */
	railing(m: MeshStandardMaterial, points: At[], panel?: MeshStandardMaterial, high = 1.1) {
		for (let i = 0; i < points.length - 1; i++) {
			const [a, b] = [points[i]!, points[i + 1]!];
			const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
			const n = Math.max(1, Math.round(len / 1.5));
			const on = (t: number, h: number): At => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + h, a[2] + (b[2] - a[2]) * t];
			this.bar(m, 0.045, on(0, high), on(1, high));
			this.bar(m, 0.025, on(0, 0.12), on(1, 0.12), 4);
			for (let k = 0; k <= n; k++) this.bar(m, 0.03, on(k / n, 0), on(k / n, high), 4);
			if (!panel) continue;
			for (let k = 0; k < n; k++)
				this.add(panel, sheet([k / n + 0.05 / len, (k + 1) / n - 0.05 / len], [0.15, high - 0.08], (t, h) => {
					const [s, y, x] = on(t, h);
					return [s, y, -x];
				}));
		}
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

function extrude(outline: [number, number][], depth: number, bevel: number) {
	const shape = new Shape(outline.map(([a, b]) => new Vector2(a, b)));
	return new ExtrudeGeometry(shape, { depth: depth - bevel * 2, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 1 }).translate(0, 0, bevel);
}

/** rows × columns of points, uv in metres measured along both */
export function sheet(rows: number[], cols: number[], at: (row: number, col: number) => [number, number, number]) {
	const g = grid(rows, cols, at);
	const p = g.getAttribute('position');
	const w = cols.length;
	const uv = g.getAttribute('uv');
	const d = (a: number, b: number) => Math.hypot(p.getX(a) - p.getX(b), p.getY(a) - p.getY(b), p.getZ(a) - p.getZ(b));
	for (let i = 0; i < rows.length; i++)
		for (let j = 0; j < w; j++) {
			const k = i * w + j;
			uv.setXY(k, i ? uv.getX(k - w) + d(k, k - w) : 0, j ? uv.getY(k - 1) + d(k, k - 1) : 0);
		}
	return g;
}

/** a rectangle with round corners, middle at (a, b) */
export function round(a: number, b: number, w: number, l: number, r: number, steps = 4): [number, number][] {
	const out: [number, number][] = [];
	for (const [i, [sa, sb]] of ([[1, 1], [-1, 1], [-1, -1], [1, -1]] as const).entries())
		for (let k = 0; k <= steps; k++) {
			const t = ((i + k / steps) * Math.PI) / 2;
			out.push([a + sa * (w / 2 - r) + Math.cos(t) * r, b + sb * (l / 2 - r) + Math.sin(t) * r]);
		}
	return out;
}
