import { type BufferGeometry, Group } from 'three';
import type { Hill } from '../world/Hill';
import { ground, halfWidth, SECOND } from '../world/Land';
import { LOW, ROW, wayRound } from '../world/stands';
import { Builder, plain } from './build';
import { grid, range } from './Land';

/**
 * What stands at the Schattenbergschanze, after photos (Wikimedia Commons; notes in art/SCHATTENBERG.md). Sizes are
 * estimates against the inrun. Sides as the jumper sees them: + right, − left.
 */
export function buildSchattenberg(hill: Hill) {
	const b = new Builder();
	const concrete = plain(0xb9b8b1);
	const steel = plain(0x7d8894, 0.6);
	const dark = plain(0x3a424c, 0.7);
	const glass = plain(0x2e6a94, 0.15);
	const timber = plain(0x4a3a2e);
	const snow = plain(0xe9eef6);
	const red = plain(0xc8352c);
	const land = (x: number, side: number) => ground(hill, x, side);

	const rails = (y: number, x0: number, x1: number, s0: number, s1: number) => {
		for (const h of [0.55, 1.1]) {
			for (const x of [x0, x1]) b.bar(steel, 0.04, [s0, y + h, x], [s1, y + h, x]);
			for (const s of [s0, s1]) b.bar(steel, 0.04, [s, y + h, x0], [s, y + h, x1]);
		}
		for (const x of range(x0, x1, 1.5)) for (const s of [s0, s1]) b.bar(steel, 0.04, [s, y, x], [s, y + 1.1, x]);
		for (const s of range(s0, s1, 1.5)) for (const x of [x0, x1]) b.bar(steel, 0.04, [s, y, x], [s, y + 1.1, x]);
	};

	// the two concrete piers under the top of the inrun
	const pier = hill.inrun(88);
	for (const s of [-1.5, 1.7]) {
		const foot = land(pier.x, s) - 1;
		const top = pier.y - 2.4;
		b.box(concrete, [1.3, top - foot, 4], [s, (top + foot) / 2, pier.x]);
	}

	// the lift tower on the right: glass up its front, two galleries, the glazed room, the lift's head over it
	const t = { x: hill.inrun(78).x, side: 9.5 };
	const head = hill.inrun(hill.top).y;
	const foot = land(t.x, t.side) - 1;
	b.box(concrete, [6, head - foot, 5.4], [t.side, (head + foot) / 2, t.x]);
	b.box(glass, [2, head - foot - 8, 0.2], [t.side + 1.5, (head + foot) / 2 - 2, t.x + 2.75]);
	for (const y of range(foot + 3, head - 7, 3)) b.box(dark, [2.1, 0.15, 0.26], [t.side + 1.5, y, t.x + 2.76]);
	for (const [y, w] of [[head - 5.5, 8.4], [head, 9.6]] as const) {
		b.box(concrete, [w, 0.5, 8.4], [t.side, y, t.x]);
		rails(y + 0.25, t.x - 4.1, t.x + 4.1, t.side - w / 2 + 0.1, t.side + w / 2 - 0.1);
	}
	b.box(glass, [8, 3.1, 6.8], [t.side, head + 1.8, t.x]);
	for (const s of range(t.side - 4, t.side + 4, 2)) b.box(dark, [0.14, 3.1, 7], [s, head + 1.8, t.x]);
	b.box(concrete, [8.8, 0.5, 7.6], [t.side, head + 3.6, t.x]);
	rails(head + 3.85, t.x - 3.7, t.x + 3.7, t.side - 4.3, t.side + 4.3);
	b.box(concrete, [3.4, 6.5, 3.4], [t.side + 0.8, head + 7, t.x - 0.6]);
	b.box(snow, [3.6, 0.25, 3.6], [t.side + 0.8, head + 10.4, t.x - 0.6]);
	// from the tower over to the inrun
	const gate = hill.inrun(78);
	b.box(steel, [5, 0.3, 2], [t.side - 5, gate.y - 0.4, t.x]);

	// the building at the foot of the inrun, half under it, and the glass hall on its left
	const low = -6;
	b.box(concrete, [18, 4, 10], [-7, land(low - 8, 0) + 1.4, low - 10]);
	b.box(snow, [18.4, 0.4, 10.4], [-7, land(low - 8, 0) + 3.6, low - 10]);
	b.box(glass, [16, 1.6, 0.2], [-7, land(low - 8, 0) + 2, low - 4.95]);

	// the judges' tower on the left: dark timber, a band of windows on each floor
	const j = { x: hill.K.x - 8, side: 0 };
	j.side = -halfWidth(hill, j.x) - 15;
	const jy = land(j.x, j.side) - 2;
	b.box(concrete, [6, 5, 7], [j.side, jy + 2.5, j.x]);
	for (const f of [0, 1, 2]) {
		b.box(timber, [7, 1.7, 9], [j.side, jy + 5.8 + f * 3.1, j.x]);
		b.box(glass, [6.8, 1.4, 8.8], [j.side, jy + 7.35 + f * 3.1, j.x]);
		for (const x of range(j.x - 4.4, j.x + 4.4, 1.76)) b.box(timber, [7, 1.4, 0.16], [j.side, jy + 7.35 + f * 3.1, x]);
	}
	b.box(snow, [7.6, 0.4, 9.6], [j.side, jy + 14.5, j.x]);
	rails(jy + 14.7, j.x - 4.6, j.x + 4.6, j.side - 3.6, j.side + 3.6);
	b.box(timber, [4, 7, 5], [j.side - 5.4, jy + 5, j.x + 1]);

	// the inclined lift up the right side
	const rail = (x: number): [number, number, number] => {
		const side = halfWidth(hill, x) + 10;
		return [side, land(x, side) + 1.6, x];
	};
	const steps = range(-12, hill.L.x + 6, 6);
	steps.slice(1).forEach((x, i) => {
		const [s0, y0, x0] = rail(steps[i]!);
		const [s1, y1] = rail(x);
		for (const o of [-0.8, 0.8]) {
			b.bar(steel, 0.13, [s0 + o, y0, x0], [s1 + o, y1, x]);
			b.bar(steel, 0.08, [s1 + o, y1, x], [s1 + o, y1 - 3, x]);
		}
		b.bar(steel, 0.06, [s0 - 0.8, y0, x0], [s1 + 0.8, y1, x]);
	});
	const [cs, cy, cx] = rail(58);
	b.box(dark, [2.4, 2.8, 3.4], [cs, cy + 1.9, cx]);
	b.box(glass, [2.5, 1.2, 3], [cs, cy + 2.4, cx]);

	// the lattice masts for the wind nets, and the floodlights
	const mast = (x: number, side: number, tall: number) => {
		const y = land(x, side) - 0.5;
		const c = [[-0.7, -0.7], [0.7, -0.7], [0.7, 0.7], [-0.7, 0.7]] as const;
		c.forEach(([a, d], i) => {
			const [a2, d2] = c[(i + 1) % 4]!;
			b.bar(steel, 0.1, [side + a, y, x + d], [side + a, y + tall, x + d]);
			for (const h of range(0, tall - 2, 2)) b.bar(steel, 0.05, [side + a, y + h, x + d], [side + a2, y + h + 2, x + d2]);
		});
	};
	for (const x of [4, 40]) mast(x, halfWidth(hill, x) + 5.5, 18);
	const light = (x: number, side: number) => {
		const y = land(x, side) - 1;
		b.bar(steel, 0.32, [side, y, x], [side, y + 34, x]);
		const yaw = Math.sign(side) * -0.9;
		for (const r of [0, 1, 2]) b.box(dark, [5, 0.9, 0.5], [side, y + 32.5 + r * 1.2, x], 0, yaw);
	};
	for (const side of [-1, 1]) {
		light(30, side * (halfWidth(hill, 30) + 20));
		light(hill.L.x, side * (halfWidth(hill, hill.L.x) + 24));
		light(hill.end + 10, side * 78);
	}

	// the stands: steps all round, the big one's back on struts, a red and a white board in front
	const way = wayRound(hill);
	const all = [...range(0, way.length, 3)];
	const tiers = (ss: number[], from: number, to: (s: number) => number): BufferGeometry => {
		const rows = Math.max(...ss.map(to)) - from;
		// front, then a riser and a tread for every row, then down at the back
		return grid(ss, range(0, rows * 2 + 1, 1), (s, c) => {
			const row = Math.min(from + Math.ceil(c / 2), to(s));
			const p = way.at(s, row * ROW.deep);
			const back = c === rows * 2 + 1;
			const up = Math.min(from + Math.floor((c - 1) / 2), to(s) - 1);
			return [p.side, back || c === 0 ? land(p.x, p.side) - 0.3 : p.y + ROW.first + up * ROW.rise, -p.x];
		});
	};
	b.add(plain(0xc4c8cc), flat(tiers(all, 0, () => LOW)));
	const big = all.filter((s) => s >= way.high[0] && s <= way.high[1]);
	b.add(plain(0x8b949f), flat(tiers(big, LOW, way.rows)));
	const board = (from: number, to: number, h0: number, h1: number, o: number) =>
		grid(range(from, to, 3), [h0, h1], (s, h) => {
			const p = way.at(s, o);
			return [p.side, p.y + h, -p.x];
		});
	b.add(red, board(0, way.length, 0, 1, -0.5));
	b.add(snow, board(0, way.length, 1, 1.25, -0.5));
	b.add(red, board(way.high[0], way.high[1], ROW.first + LOW * ROW.rise - 0.3, ROW.first + LOW * ROW.rise + 0.8, LOW * ROW.deep - 0.05));

	const group = new Group();
	group.add(b.build());
	return group;
}

/** the steps' edges sharp: no shared normals */
function flat(g: BufferGeometry) {
	const f = g.toNonIndexed();
	f.computeVertexNormals();
	// merged with nothing indexed: give it a plain index
	f.setIndex(Array.from({ length: f.getAttribute('position').count }, (_, i) => i));
	return f;
}

/** the normal hill's inrun beside ours: scenery only */
export const secondInrun = (hill: Hill) => ({ x: SECOND.x, side: SECOND.side, y: ground(hill, SECOND.x, SECOND.side) + 2.6, top: 84 });
