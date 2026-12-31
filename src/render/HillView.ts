import { BoxGeometry, type BufferGeometry, CanvasTexture, DoubleSide, Group, Mesh, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace } from 'three';
import { patchAtmosphere } from '../line/render/Atmosphere';
import type { Hill } from '../world/Hill';
import { halfWidth } from '../world/Land';
import { grid, range } from './Land';

/** the hill itself: inrun, take-off, distance lines. Forward is −z: world z = −x of the profile */

const INRUN_HALF = 1.6;
const plain = (color: number, roughness = 0.9) => patchAtmosphere(new MeshStandardMaterial({ color, roughness, side: DoubleSide }), undefined, 'plain');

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
	const map = new CanvasTexture(cv);
	map.colorSpace = SRGBColorSpace;
	return new Mesh(new PlaneGeometry(4, 2), patchAtmosphere(new MeshStandardMaterial({ map, side: DoubleSide }), undefined, 'plain'));
}

export function buildHill(hill: Hill) {
	const group = new Group();
	const snow = plain(0xe9eef6);
	const ice = plain(0x9fc0dc, 0.25);
	const wall = plain(0xc3ccd6);
	const steel = plain(0x8a96a4, 0.6);

	const add = (g: BufferGeometry, m: MeshStandardMaterial) => {
		const mesh = new Mesh(g, m);
		mesh.castShadow = mesh.receiveShadow = true;
		group.add(mesh);
		return mesh;
	};
	// the inrun: a deck with its two tracks and side walls, on legs
	const ds = range(0, hill.top, 0.5);
	const deck = (from: number, to: number, up0: number, up1: number, m: MeshStandardMaterial) =>
		add(grid(ds, [0, 1], (d, u) => {
			const p = hill.inrun(d);
			return [from + (to - from) * u, p.y + up0 + (up1 - up0) * u, -p.x];
		}), m);
	deck(-INRUN_HALF, INRUN_HALF, -0.02, -0.02, snow);
	for (const s of [-1, 1]) {
		deck(s * 0.13 - 0.07, s * 0.13 + 0.07, 0, 0, ice);
		deck(s * INRUN_HALF, s * INRUN_HALF, -1.4, 0.7, wall);
	}
	deck(-INRUN_HALF, INRUN_HALF, -1.4, -1.4, steel);
	for (let d = 8; d < hill.top; d += 12) {
		const p = hill.inrun(d);
		const foot = hill.height(p.x) - 1;
		for (const s of [-1, 1]) {
			const h = p.y - 1.4 - foot;
			if (h < 0.5) continue;
			add(new BoxGeometry(0.5, h, 0.5), steel).position.set(s * 1.3, foot + h / 2, -p.x);
		}
	}
	const edge = add(new BoxGeometry(INRUN_HALF * 2 + 0.6, hill.spec.s + 1, 0.4), wall);
	edge.position.set(0, -(hill.spec.s + 1) / 2 - 0.04, 0.22);
	// the last metres before the edge, to time the take-off by
	const mark = plain(0xd8342a);
	for (const s of [-1, 1]) add(new BoxGeometry(0.12, 0.1, hill.spec.table), mark).position.set(s * (INRUN_HALF - 0.12), (Math.tan((hill.spec.alpha * Math.PI) / 180) * hill.spec.table) / 2 + 0.06, hill.spec.table / 2);
	for (const m of group.children.slice(-2)) m.rotation.x = -(hill.spec.alpha * Math.PI) / 180;
	const bar = hill.inrun(hill.spec.inrun);
	add(new BoxGeometry(INRUN_HALF * 2, 0.12, 0.2), mark).position.set(0, bar.y + 0.5, -bar.x + 0.3);

	// distance lines
	const blue = plain(0x3b6fae);
	const faint = plain(0x7f93ad);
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

	return group;
}
