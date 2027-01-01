import { CanvasTexture, Mesh, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace } from 'three';
import { patchAtmosphere } from '../line/render/Atmosphere';
import type { Hill } from '../world/Hill';
import { ground, halfWidth } from '../world/Land';
import { AISLE, wayRound } from '../world/stands';
import { type At, Builder, round, sheet } from './build';
import { range } from './Land';
import { surface } from './surfaces';

/**
 * What stands at the Schattenbergschanze, after photos (notes in art/SCHATTENBERG.md). Sizes are estimates against the
 * inrun. Sides as the jumper sees them: + right, − left.
 */
export function buildSchattenberg(hill: Hill) {
	const b = new Builder();
	const land = (x: number, side: number) => ground(hill, x, side);
	const concrete = surface('concrete', 0xc9c7bf);
	const steel = surface('plain', 0x87929d, 0.45);
	const dark = surface('plain', 0x3a424c, 0.6);
	const glass = surface('glass', 0x2f6f9e, 0.12);
	const panel = surface('mesh', 0xa9b3bd, 0.5);
	const planks = surface('planks', 0x5a4637);
	const snow = surface('plain', 0xeef2f8);
	/** a railing round a rectangle */
	const rim = (side: number, x: number, w: number, l: number, y: number) =>
		b.railing(steel, ([[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]] as const).map(([a, c]): At => [side + (a * w) / 2, y, x + (c * l) / 2]), panel);

	// the lift tower: a shaft with a strip of glass up its front, two galleries on brackets, the glazed room, the lift's head
	const t = { x: hill.inrun(78).x, side: 10 };
	const head = hill.inrun(hill.top).y;
	const foot = land(t.x, t.side) - 1.5;
	const front = t.x + 2.7;
	b.prism(concrete, round(t.side, t.x, 6, 5.4, 0.35), foot, head);
	b.prism(glass, round(t.side + 1.5, front, 2.4, 0.7, 0.15), foot + 2, head - 6.4);
	for (const s of [t.side + 0.25, t.side + 2.75]) b.box(steel, [0.12, head - foot - 8.4, 0.5], [s, (head + foot) / 2 - 2.2, front + 0.2]);
	for (const [y, w, l] of [[head - 5.6, 9, 8.2], [head, 10.2, 9]] as const) {
		b.prism(concrete, round(t.side, t.x, w - 0.6, l - 0.6, 0.6), y - 0.9, y, 0.7);
		b.prism(concrete, round(t.side, t.x, w, l, 0.7), y, y + 0.3);
		b.prism(snow, round(t.side, t.x, w - 0.3, l - 0.3, 0.7), y + 0.28, y + 0.38);
		rim(t.side, t.x, w - 0.3, l - 0.3, y + 0.3);
	}
	b.prism(glass, round(t.side, t.x, 8, 6.8, 0.9), head + 0.3, head + 3.45);
	b.prism(dark, round(t.side, t.x, 8.15, 6.95, 0.95), head + 0.3, head + 0.55);
	b.prism(dark, round(t.side, t.x, 8.15, 6.95, 0.95), head + 3.25, head + 3.5);
	b.prism(concrete, round(t.side, t.x, 9.2, 8, 0.9), head + 3.5, head + 3.85);
	b.prism(snow, round(t.side, t.x, 8.9, 7.7, 0.9), head + 3.83, head + 4);
	rim(t.side, t.x, 8.8, 7.6, head + 3.85);
	// the head's roof leans; a door of glass under it, two aerials
	const hx = t.x - 0.8;
	b.slab(concrete, [[hx - 1.8, head + 3.8], [hx + 1.8, head + 3.8], [hx + 1.8, head + 10.4], [hx - 1.8, head + 8.8]], t.side - 0.4, t.side + 3, 0.1);
	b.slab(snow, [[hx - 1.9, head + 8.8], [hx + 1.9, head + 10.45], [hx + 1.8, head + 10.62], [hx - 1.8, head + 9]], t.side - 0.5, t.side + 3.1, 0.04);
	b.prism(glass, round(t.side + 1.3, hx + 1.75, 2.4, 0.3, 0.1), head + 3.9, head + 6.6);
	for (const [s, h] of [[t.side + 2.7, 3.4], [t.side + 2.2, 2.2]] as const) b.bar(steel, 0.05, [s, head + 9, hx - 1.6], [s, head + 9 + h, hx - 1.6]);
	// outside stairs from gallery to gallery, floor by floor
	for (let y = head - 5.3, dir = 1; y < head - 0.3; y += 2.65, dir = -dir) {
		const s = t.side + 5.2;
		for (const o of [-0.45, 0.45]) b.bar(steel, 0.07, [s + o, y, t.x - dir * 2.4], [s + o, y + 2.65, t.x + dir * 2.4]);
		for (const u of range(0, 1, 0.09)) b.box(panel, [0.9, 0.04, 0.3], [s, y + 2.65 * u, t.x + dir * (4.8 * u - 2.4)], 0, 0, 0.01);
	}
	// over to the inrun
	const gate = hill.inrun(78);
	b.prism(steel, round(5.4, t.x, 4, 2, 0.1), gate.y - 0.3, gate.y - 0.05);
	for (const o of [-0.95, 0.95]) b.railing(steel, [[3.7, gate.y - 0.05, t.x + o], [7.1, gate.y - 0.05, t.x + o]], panel);
	const name = lettering('OBERSTDORF');
	name.position.set(t.side - 1.3, (head + foot) / 2 + 1, -(front + 0.06));
	name.rotation.set(0, Math.PI, Math.PI / 2);

	// the low building at the inrun's foot: a glass front between slabs, snow on its terrace
	const lx = -21;
	const ly = land(lx, -8) - 1;
	b.prism(concrete, round(-8.5, lx, 13, 9, 1.6), ly, ly + 1.4);
	b.prism(glass, round(-8.5, lx, 12.4, 8.4, 1.4), ly + 1.4, ly + 4.2);
	b.prism(concrete, round(-8.5, lx, 14, 10, 2), ly + 4.2, ly + 4.6);
	b.prism(snow, round(-8.5, lx, 13.6, 9.6, 1.9), ly + 4.58, ly + 4.85, 1, 0.12);
	rim(-8.5, lx, 13.2, 9.2, ly + 4.6);

	// the judges' tower: bay windows in dark planks, a terrace on top, a gangway behind
	const jx = hill.K.x - 8;
	const js = -halfWidth(hill, jx) - 15;
	const jy = land(jx, js) - 2;
	/** corners cut off towards the hill */
	const bay = (w: number, l: number): [number, number][] => {
		const [a, c] = [w / 2, l / 2];
		return [[-a, -c], [a - 1.8, -c], [a, -c + 1.8], [a, c - 1.8], [a - 1.8, c], [-a, c]].map(([p, q]) => [js + p!, jx + q!]);
	};
	for (const [a, c] of [[-2.2, -3], [-2.2, 3], [1.8, -2.4], [1.8, 2.4]] as const) b.box(concrete, [0.7, 7, 0.7], [js + a, jy + 2.6, jx + c], 0, 0, 0.12);
	b.prism(concrete, round(js - 1, jx, 3.4, 4, 0.2), jy - 1, jy + 6);
	for (const f of [0, 1, 2]) {
		const y = jy + 5.4 + f * 3.1;
		b.prism(planks, bay(7.2 + f * 0.25, 9.4 + f * 0.25), y, y + 1.6);
		b.prism(glass, bay(6.9 + f * 0.25, 9.1 + f * 0.25), y + 1.58, y + 3.12);
	}
	const jt = jy + 5.4 + 9.3;
	b.prism(steel, bay(8.4, 10.6), jt, jt + 0.3);
	b.prism(snow, bay(8.1, 10.3), jt + 0.28, jt + 0.45);
	rim(js - 0.2, jx, 7.4, 9.6, jt + 0.3);
	b.prism(concrete, round(js - 1.5, jx, 2.6, 2.6, 0.2), jt + 0.3, jt + 2.4);
	b.bar(steel, 0.05, [js - 1.5, jt + 2.4, jx], [js - 1.5, jt + 5.6, jx]);
	b.prism(planks, round(js - 5.4, jx + 1, 3.8, 5, 0.1), jy, jy + 8.6);
	b.slab(snow, [[jx - 1.8, jy + 8.6], [jx + 3.8, jy + 8.6], [jx + 3.7, jy + 9.1], [jx - 1.7, jy + 8.8]], js - 7.5, js - 3.3);

	// the inclined lift up the right side: a trestle, and its cabin
	const rail = (x: number): At => {
		const side = halfWidth(hill, x) + 10;
		return [side, land(x, side) + 1.6, x];
	};
	const steps = range(-12, hill.L.x + 6, 4);
	for (const o of [-0.8, 0.8]) {
		b.tube(steel, 0.12, steps.map((x) => { const [s, y] = rail(x); return [s + o, y, x]; }), 6);
		b.tube(steel, 0.07, steps.map((x) => { const [s, y] = rail(x); return [s + o, y - 0.8, x]; }), 5);
	}
	steps.slice(1).forEach((x, i) => {
		const [s0, y0, x0] = rail(steps[i]!);
		const [s1, y1] = rail(x);
		for (const o of [-0.8, 0.8]) {
			b.bar(steel, 0.05, [s0 + o, y0 - 0.8, x0], [s1 + o, y1, x], 4);
			b.bar(steel, 0.09, [s1 + o, y1, x], [s1 + o * 1.5, y1 - 3, x], 5);
		}
		b.bar(steel, 0.05, [s1 - 0.8, y1 - 0.4, x], [s1 + 0.8, y1 - 0.4, x], 4);
	});
	const [cs, cy, cx] = rail(58);
	b.prism(dark, round(cs, cx, 2.4, 3.6, 0.5), cy + 0.3, cy + 1.2);
	b.prism(glass, round(cs, cx, 2.3, 3.5, 0.5), cy + 1.2, cy + 2.7);
	b.prism(dark, round(cs, cx, 2.5, 3.7, 0.55), cy + 2.7, cy + 3);

	// the lattice masts for the wind nets, and the floodlights
	for (const x of [4, 40]) {
		const side = halfWidth(hill, x) + 5.5;
		const y = land(x, side) - 0.5;
		const c = [[-0.7, -0.7], [0.7, -0.7], [0.7, 0.7], [-0.7, 0.7]] as const;
		c.forEach(([a, d], i) => {
			const [a2, d2] = c[(i + 1) % 4]!;
			b.bar(steel, 0.09, [side + a, y, x + d], [side + a, y + 18, x + d]);
			for (const h of range(0, 16, 2)) {
				b.bar(steel, 0.04, [side + a, y + h, x + d], [side + a2, y + h + 2, x + d2], 4);
				b.bar(steel, 0.04, [side + a, y + h, x + d], [side + a2, y + h, x + d2], 4);
			}
		});
	}
	const light = (x: number, side: number) => floodlight(b, hill, x, side);
	for (const side of [-1, 1]) {
		light(30, side * (halfWidth(hill, 30) + 20));
		light(hill.L.x, side * (halfWidth(hill, hill.L.x) + 24));
		light(hill.end + 10, side * 78);
	}

	stadium(b, hill);
	const group = b.build();
	group.add(name);
	return group;
}

/** a floodlight mast, its lamps towards the hill */
export function floodlight(b: Builder, hill: Hill, x: number, side: number) {
	const steel = surface('plain', 0x87929d, 0.45);
	const dark = surface('plain', 0x3a424c, 0.6);
	const snow = surface('plain', 0xeef2f8);
	const y = ground(hill, x, side) - 1;
	for (const [r, y0, y1] of [[0.42, 0, 12], [0.32, 12, 23], [0.22, 23, 34]] as const) b.bar(steel, r, [side, y + y0, x], [side, y + y1, x], 10);
	const yaw = Math.sign(side) * -0.9;
	const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
	for (const r of [0, 1, 2]) {
		const h = y + 32.4 + r * 1.1;
		b.bar(steel, 0.07, [side - 2.4 * c, h, x + 2.4 * s], [side + 2.4 * c, h, x - 2.4 * s]);
		for (const k of [-2, -1, 0, 1, 2]) {
			const at: At = [side + k * c, h, x - k * s];
			b.box(dark, [0.8, 0.75, 0.35], at, 0.5, yaw, 0.12);
			b.box(snow, [0.62, 0.57, 0.08], [at[0] - s * 0.18, h - 0.08, at[2] + c * 0.18], 0.5, yaw, 0.03);
		}
	}
}

/** the stands: two tiers of steps all the way round, a board with a white edge in front of each, stairs, a rail on top */
function stadium(b: Builder, hill: Hill) {
	const way = wayRound(hill);
	const ROW = way.row;
	const LOW = ROW.low;
	const n = Math.round(way.length / 1.5);
	const all = range(0, n, 1).map((i) => (i / n) * way.length);
	const concrete = surface('concrete', 0xd2d3d2);
	const seats = surface('plain', 0x7d8b9c);
	const steel = surface('plain', 0x87929d, 0.45);
	const up = (row: number) => ROW.first + row * ROW.rise;
	const tier = (m: typeof seats, from: number, to: (s: number) => number) => {
		const rows = Math.max(...all.map(to)) - from;
		// front, then a riser and a tread for every row, then down at the back
		b.add(m, sharp(sheet(all, range(0, rows * 2 + 1, 1), (s, c) => {
			const p = way.at(s, Math.min(from + Math.ceil(c / 2), to(s)) * ROW.deep);
			const wall = c === rows * 2 + 1 || c === 0;
			return [p.side, wall ? ground(hill, p.x, p.side) - 0.3 : p.y + up(Math.min(from + Math.floor((c - 1) / 2), to(s) - 1)), -p.x];
		})));
		// closed at the U's two ends
		for (const s of [0, way.length])
			b.add(concrete, sheet(range(from, to(s), 1), [0, 1], (row, v) => {
				const p = way.at(s, row * ROW.deep);
				return [p.side, v ? p.y + up(Math.max(from, row - 1)) : ground(hill, p.x, p.side) - 0.3, -p.x];
			}));
	};
	tier(concrete, 0, () => LOW);
	tier(seats, LOW, way.rows);
	const board = (y: number, h: number, o: number) => {
		b.add(surface('plain', 0xc8352c), sheet(all, [0, h], (s, u) => {
			const p = way.at(s, o);
			return [p.side, p.y + y + u, -p.x];
		}));
		b.tube(surface('plain', 0xf2f4f7), 0.07, all.map((s): At => {
			const p = way.at(s, o);
			return [p.side, p.y + y + h, p.x];
		}), 6);
	};
	board(0, 1, -0.5);
	board(up(LOW) - 0.6, 1.2, LOW * ROW.deep - 0.05);
	// the stairs lie on the steps, light against the seats
	const stair = surface('plain', 0xe3e7ec);
	for (let s = AISLE.every; s < way.length - 5; s += AISLE.every)
		b.add(stair, sharp(sheet([s - AISLE.wide / 2, s + AISLE.wide / 2], range(0, way.rows(s) * 2 - 1, 1), (t, c) => {
			const p = way.at(t, Math.ceil(c / 2) * ROW.deep - 0.03);
			return [p.side, p.y + up(Math.floor(c / 2)) + 0.03, -p.x];
		})));
	b.railing(steel, all.map((s): At => {
		const p = way.at(s, way.rows(s) * ROW.deep - 0.1);
		return [p.side, p.y + up(way.rows(s) - 1), p.x];
	}));
}

/** no shared normals: the steps' edges stay sharp */
function sharp(g: ReturnType<typeof sheet>) {
	const f = g.toNonIndexed();
	f.computeVertexNormals();
	return f;
}

/** a name in letters, 18 m long */
export function lettering(text: string) {
	const cv = document.createElement('canvas');
	cv.width = 1024;
	cv.height = 128;
	const c = cv.getContext('2d')!;
	c.fillStyle = '#1d2733';
	c.font = '800 104px system-ui, sans-serif';
	c.textAlign = 'center';
	c.textBaseline = 'middle';
	c.letterSpacing = '14px';
	c.fillText(text, 512, 68);
	const map = new CanvasTexture(cv);
	map.colorSpace = SRGBColorSpace;
	map.anisotropy = 8;
	return new Mesh(new PlaneGeometry(18, 2.25), patchAtmosphere(new MeshStandardMaterial({ map, transparent: true }), undefined, 'plain'));
}
