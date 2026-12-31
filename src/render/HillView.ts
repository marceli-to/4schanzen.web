import { CanvasTexture, Group, Mesh, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace } from 'three';
import { patchAtmosphere } from '../line/render/Atmosphere';
import type { Hill } from '../world/Hill';
import { halfWidth } from '../world/Land';
import { Builder, plain } from './build';
import { grid, range } from './Land';
import { secondInrun } from './Schattenberg';

/** the hill itself: inrun, take-off, distance lines. Forward is −z: world z = −x of the profile */

const INRUN_HALF = 1.6;
/** the stairs beside the track, on the jumper's right */
const STAIRS = 1.7;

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
	// two, back to back: from below it isn't mirrored
	const m = patchAtmosphere(new MeshStandardMaterial({ map }), undefined, 'plain');
	const group = new Group();
	for (const turn of [0, Math.PI]) {
		const face = new Mesh(new PlaneGeometry(4, 2), m);
		face.rotation.y = turn;
		group.add(face);
	}
	return group;
}

/** an inrun `top` m long with its edge at (x, y): the track, stairs, timber walls, dark beams under it, a roof over the start */
function inrun(b: Builder, hill: Hill, top: number, at: { side: number; x: number; y: number }) {
	const snow = plain(0xe9eef6);
	const ice = plain(0x9fc0dc, 0.25);
	const board = plain(0xb3a48f);
	const beam = plain(0x4d4a48);
	const timber = plain(0xb98a4e);
	const grating = plain(0x7d8894, 0.6);
	const metal = plain(0x59636e, 0.5);
	const R = INRUN_HALF + STAIRS;
	const deck = (from: number, to: number, up0: number, up1: number, m: MeshStandardMaterial, d0 = 0, d1 = top) =>
		b.add(m, grid(range(d0, d1, 0.5), [0, 1], (d, u) => {
			const p = hill.inrun(d);
			return [at.side + from + (to - from) * u, at.y + p.y + up0 + (up1 - up0) * u, -(at.x + p.x)];
		}));
	deck(-INRUN_HALF, INRUN_HALF, -0.02, -0.02, snow);
	for (const s of [-1, 1]) deck(s * 0.13 - 0.07, s * 0.13 + 0.07, 0, 0, ice);
	// the walls taper to the edge
	for (const s of [-INRUN_HALF, INRUN_HALF, R]) deck(s, s, -0.3, s === INRUN_HALF ? 0.55 : 0.9, board, s === R ? 6 : 0);
	deck(INRUN_HALF, R, -0.25, -0.25, grating, 6);
	for (const s of [-INRUN_HALF, R]) deck(s, s, -2.2, -0.3, beam, s === R ? 6 : 0);
	deck(-INRUN_HALF, R, -2.2, -2.2, beam, 6, top * 0.62);
	deck(-INRUN_HALF - 0.4, R + 0.4, -2.3, -2.3, timber, top * 0.62, top);
	for (let d = 7; d < top - 1; d += 0.5) {
		const p = hill.inrun(d);
		b.box(grating, [STAIRS, 0.06, 0.3], [at.side + INRUN_HALF + STAIRS / 2, at.y + p.y - 0.08, at.x + p.x]);
	}
	const end = hill.inrun(top);
	const mid = at.side + STAIRS / 2;
	const wide = R + INRUN_HALF + 1;
	b.box(metal, [wide, 0.35, 6.5], [mid, at.y + end.y + 3.6, at.x + end.x + 1.5], 0.15);
	b.box(snow, [wide, 0.2, 6.5], [mid, at.y + end.y + 3.88, at.x + end.x + 1.5], 0.15);
	b.box(metal, [wide, 5.6, 0.3], [mid, at.y + end.y + 1.2, at.x + end.x - 1.6]);
	for (const s of [-1, 1]) b.box(metal, [0.25, 5.4, 3], [mid + (s * wide) / 2, at.y + end.y + 1.1, at.x + end.x]);
	for (const s of [-1, 1]) {
		const y = at.y + end.y + 3.8;
		b.bar(metal, 0.06, [mid + s * 2, y, at.x + end.x], [mid + s * 2, y + 7, at.x + end.x]);
		b.box(plain(s < 0 ? 0xf2f2ee : 0xd8342a), [0.04, 3, 1.1], [mid + s * 2, y + 5.4, at.x + end.x + 0.6]);
	}
}

export function buildHill(hill: Hill) {
	const group = new Group();
	const b = new Builder();
	inrun(b, hill, hill.top, { side: 0, x: 0, y: 0 });

	const concrete = plain(0xb9b8b1);
	const { s, table, alpha } = hill.spec;
	b.box(concrete, [INRUN_HALF * 2 + 0.6, s + 1, 0.4], [0, -(s + 1) / 2 - 0.04, -0.22]);
	b.box(concrete, [INRUN_HALF * 2, s, 7], [0, -s / 2 - 0.9, -4]);
	// the last metres before the edge, to time the take-off by
	const mark = plain(0xd8342a);
	const a = (alpha * Math.PI) / 180;
	for (const e of [-1, 1]) b.box(mark, [0.12, 0.1, table], [e * (INRUN_HALF - 0.12), (Math.tan(a) * table) / 2 + 0.06, -table / 2], a);
	const bar = hill.inrun(hill.spec.inrun);
	b.box(mark, [INRUN_HALF * 2, 0.12, 0.2], [0, bar.y + 0.5, bar.x - 0.3]);

	// the normal hill beside it
	const n = secondInrun(hill);
	inrun(b, hill, n.top, n);
	b.box(concrete, [INRUN_HALF * 2 + 0.6, 4, 7], [n.side, n.y - 2.3, n.x - 3.6]);
	const np = hill.inrun(66);
	const high = n.y + np.y - 2.4;
	const foot = hill.height(n.x + np.x) - 3;
	b.box(concrete, [3.4, high - foot, 3.6], [n.side + 0.8, (high + foot) / 2, n.x + np.x]);
	group.add(b.build());

	// distance lines
	const l = new Builder();
	const blue = plain(0x3b6fae);
	const faint = plain(0x7f93ad);
	const { k, hs } = hill.spec;
	const lines = [...range(60, 150, 5).filter((d) => d !== k), k, hs];
	for (const dist of lines) {
		const x = hill.xAt(dist);
		const main = dist === k || dist === hs;
		l.box(main ? mark : dist % 10 ? faint : blue, [halfWidth(hill, x) * 2, 0.05, main ? 0.45 : 0.18], [0, hill.height(x) + 0.02, x], hill.slope(x));
		if (!main && (dist % 10 || dist === 140)) continue;
		for (const e of [-1, 1]) {
			const sign = label(String(dist), main ? '#d8342a' : '#3b6fae');
			sign.position.set(e * (halfWidth(hill, x) + 2.4), hill.height(x) + 2.4, -x);
			group.add(sign);
		}
	}
	group.add(l.build(false));
	return group;
}
