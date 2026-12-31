import {
	BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, ConeGeometry, DoubleSide, Group, InstancedMesh, Matrix4, Mesh,
	MeshStandardMaterial, PlaneGeometry, Quaternion, Vector3,
} from 'three';
import type { Hill } from '../world/Hill';

/** the grey hill: only what's needed to judge the jump. Forward is −z: world z = −x of the profile */

const INRUN_HALF = 1.6;
const smooth = (a: number, b: number, v: number) => {
	const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
	return t * t * (3 - 2 * t);
};

/** half the prepared width: narrow at the knoll, wide in the outrun */
const halfWidth = (hill: Hill, x: number) => 12 + 14 * smooth(0, hill.K.x, x) + 14 * smooth(hill.K.x, hill.U.x + 20, x);

/** the ground beside the landing hill too */
export function ground(hill: Hill, x: number, side: number) {
	const out = Math.max(0, Math.abs(side) - halfWidth(hill, x));
	return hill.height(x) + Math.min(out, 6) * 0.35 + Math.max(0, out - 6) * 0.12;
}

function grid(xs: number[], sides: number[], at: (x: number, s: number) => [number, number, number]) {
	const pos: number[] = [];
	const index: number[] = [];
	for (const x of xs) for (const s of sides) pos.push(...at(x, s));
	const w = sides.length;
	for (let i = 0; i < xs.length - 1; i++)
		for (let j = 0; j < w - 1; j++) {
			const a = i * w + j;
			index.push(a, a + 1, a + w, a + 1, a + w + 1, a + w);
		}
	const g = new BufferGeometry();
	g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
	g.setIndex(index);
	g.computeVertexNormals();
	return g;
}

const range = (a: number, b: number, step: number) => Array.from({ length: Math.ceil((b - a) / step) + 1 }, (_, i) => Math.min(b, a + i * step));

function label(text: string, color: string) {
	const cv = document.createElement('canvas');
	cv.width = 256;
	cv.height = 128;
	const c = cv.getContext('2d')!;
	c.fillStyle = color;
	c.fillRect(0, 0, 256, 128);
	c.fillStyle = '#fff';
	c.font = '700 92px system-ui, sans-serif';
	c.textAlign = 'center';
	c.textBaseline = 'middle';
	c.fillText(text, 128, 70);
	return new Mesh(new PlaneGeometry(4, 2), new MeshStandardMaterial({ map: new CanvasTexture(cv), side: DoubleSide }));
}

export function buildHill(hill: Hill) {
	const group = new Group();
	const snow = new MeshStandardMaterial({ color: 0xd4d8de, roughness: 1, side: DoubleSide });
	const land = new MeshStandardMaterial({ color: 0xb4bac2, roughness: 1, side: DoubleSide });
	const wood = new MeshStandardMaterial({ color: 0x747c86, roughness: 1, side: DoubleSide });

	const xs = range(-150, hill.end + 90, 1.5);
	const add = (g: BufferGeometry, m: MeshStandardMaterial) => {
		const mesh = new Mesh(g, m);
		mesh.castShadow = mesh.receiveShadow = true;
		group.add(mesh);
		return mesh;
	};
	const at = (x: number, s: number): [number, number, number] => [s, ground(hill, x, s), -x];
	add(grid(xs, range(-1, 1, 0.125), (x, u) => at(x, u * halfWidth(hill, x))), snow);
	for (const side of [-1, 1]) {
		const cols = [0, 3, 6, 20, 50, 100, 180];
		add(grid(xs, side < 0 ? [...cols].reverse() : cols, (x, o) => at(x, side * (halfWidth(hill, x) + o))), land);
	}

	// the inrun: a deck with its two tracks and side walls, on legs
	const ds = range(0, hill.top, 0.5);
	const deck = (from: number, to: number, up0: number, up1: number, m: MeshStandardMaterial) =>
		add(grid(ds, [0, 1], (d, u) => {
			const p = hill.inrun(d);
			return [from + (to - from) * u, p.y + up0 + (up1 - up0) * u, -p.x];
		}), m);
	deck(-INRUN_HALF, INRUN_HALF, -0.02, -0.02, snow);
	for (const s of [-1, 1]) {
		deck(s * 0.13 - 0.07, s * 0.13 + 0.07, 0, 0, wood);
		deck(s * INRUN_HALF, s * INRUN_HALF, -1.4, 0.7, wood);
	}
	deck(-INRUN_HALF, INRUN_HALF, -1.4, -1.4, wood);
	for (let d = 8; d < hill.top; d += 12) {
		const p = hill.inrun(d);
		const foot = hill.height(p.x) - 1;
		for (const s of [-1, 1]) {
			const h = p.y - 1.4 - foot;
			if (h < 0.5) continue;
			add(new BoxGeometry(0.5, h, 0.5), wood).position.set(s * 1.3, foot + h / 2, -p.x);
		}
	}
	const edge = add(new BoxGeometry(INRUN_HALF * 2 + 0.6, hill.spec.s + 1, 0.4), wood);
	edge.position.set(0, -(hill.spec.s + 1) / 2 - 0.04, 0.22);
	// the last metres before the edge, to time the take-off by
	const mark = new MeshStandardMaterial({ color: 0xd8342a, roughness: 1 });
	for (const s of [-1, 1]) add(new BoxGeometry(0.12, 0.1, hill.spec.table), mark).position.set(s * (INRUN_HALF - 0.12), (Math.tan((hill.spec.alpha * Math.PI) / 180) * hill.spec.table) / 2 + 0.06, hill.spec.table / 2);
	for (const m of group.children.slice(-2)) m.rotation.x = -(hill.spec.alpha * Math.PI) / 180;
	const bar = hill.inrun(hill.spec.inrun);
	add(new BoxGeometry(INRUN_HALF * 2, 0.12, 0.2), mark).position.set(0, bar.y + 0.5, -bar.x + 0.3);

	// distance lines
	const blue = new MeshStandardMaterial({ color: 0x3b6fae, roughness: 1 });
	const faint = new MeshStandardMaterial({ color: 0x8c96a2, roughness: 1 });
	const { k, hs } = hill.spec;
	const lines = [...range(60, 150, 5).filter((d) => d !== k), k, hs];
	for (const dist of lines) {
		const x = hill.xAt(dist);
		const main = dist === k || dist === hs;
		const line = add(new BoxGeometry(halfWidth(hill, x) * 2, 0.05, main ? 0.45 : 0.18), main ? mark : dist % 10 ? faint : blue);
		line.castShadow = false;
		line.position.set(0, hill.height(x) + 0.02, -x);
		line.rotation.x = -hill.slope(x);
		if (!main && (dist % 10 || dist === 140)) continue;
		for (const s of [-1, 1]) {
			const l = label(String(dist), main ? '#d8342a' : '#3b6fae');
			l.position.set(s * (halfWidth(hill, x) + 2.4), hill.height(x) + 2.4, -x);
			group.add(l);
		}
	}

	group.add(trees(hill));
	return group;
}

function trees(hill: Hill) {
	const n = 700;
	const g = new ConeGeometry(2.1, 9, 6);
	g.translate(0, 4.2, 0);
	const mesh = new InstancedMesh(g, new MeshStandardMaterial({ color: 0x69747c, roughness: 1, flatShading: true }), n);
	let seed = 11;
	const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
	const m = new Matrix4();
	for (let i = 0; i < n; i++) {
		const x = -140 + rnd() * (hill.end + 200);
		const side = (rnd() < 0.5 ? -1 : 1) * (halfWidth(hill, x) + 10 + rnd() ** 1.6 * 130);
		const size = 0.7 + rnd() * 0.9;
		m.compose(new Vector3(side, ground(hill, x, side) - 0.3, -x), new Quaternion(), new Vector3(size, size, size));
		mesh.setMatrixAt(i, m);
	}
	mesh.castShadow = true;
	mesh.frustumCulled = false;
	return mesh;
}
