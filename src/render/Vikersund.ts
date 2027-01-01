import { IcosahedronGeometry, type MeshStandardMaterial } from 'three';
import type { Hill } from '../world/Hill';
import { ground, halfWidth } from '../world/Land';
import { wayRound } from '../world/stands';
import { type At, Builder, round, sheet } from './build';
import { range } from './Land';
import { floodlight, lettering } from './Schattenberg';
import { surface } from './surfaces';

/**
 * What stands at the Vikersundbakken, after photos (notes in art/VIKERSUND.md). Sizes are estimates. Sides as the jumper
 * sees them: + right, − left. In the photos from below it's the other way round.
 */
export function buildVikersund(hill: Hill) {
	const b = new Builder();
	const name = startHouse(b, hill);
	walls(b, hill);
	arena(b, hill);
	nets(b, hill);
	cabins(b, hill);
	for (const x of [-40, 20, 85, 150]) floodlight(b, hill, x, -(halfWidth(hill, x) + 17));
	for (const x of [150, hill.L.x + 10]) floodlight(b, hill, x, halfWidth(hill, x) + 32);
	for (const side of [-1, 1]) floodlight(b, hill, hill.end + 12, side * 80);
	const group = b.build();
	group.add(name);
	return group;
}

/** over the inrun's end: a long glazed room on two legs, its roof rising to both sides like wings */
function startHouse(b: Builder, hill: Hill) {
	const concrete = surface('concrete', 0xb9b8b2);
	const steel = surface('plain', 0x6d7780, 0.5);
	const glass = surface('glass', 0x3f7390, 0.12);
	const pale = surface('sheet', 0xd5d9dc, 0.5);
	const snow = surface('plain', 0xeef2f8);
	const p = hill.inrun(hill.top);
	const x0 = p.x - 7;
	const x1 = p.x + 1.5;
	const floor = p.y + 4.2;
	const wide = 10;
	const roof = (s: number) => floor + 3 + 0.14 * Math.abs(s);

	for (const s of [-5.6, 5.6]) b.prism(concrete, round(s, p.x - 2.8, 2, 5, 0.2), ground(hill, p.x - 2.8, s) - 2, floor);
	b.prism(concrete, round(0, p.x - 2.8, wide * 2, 8.5, 0.5), floor - 0.7, floor);
	// the room: glass up to the roof, all the way round
	const inside = 0.7;
	const corners: [number, number][] = [[-wide + inside, x1 - inside], [0, x1 - inside], [wide - inside, x1 - inside], [wide - inside, x0 + inside], [0, x0 + inside], [-wide + inside, x0 + inside], [-wide + inside, x1 - inside]];
	b.add(glass, sheet(range(0, corners.length - 1, 1), [0, 1], (i, v) => {
		const [s, x] = corners[i]!;
		return [s, floor + v * (roof(s) - floor), -x];
	}));
	const wings = (m: MeshStandardMaterial, up: number, out: number) =>
		b.add(m, sheet([-wide - out, 0, wide + out], [x0 - out, x1 + out], (s, x) => [s, roof(s) + up, -x]));
	wings(pale, 0, 1.2);
	wings(pale, 0.45, 1.2);
	wings(snow, 0.6, 0.9);
	for (const x of [x0 - 1.2, x1 + 1.2])
		b.add(pale, sheet([-wide - 1.2, 0, wide + 1.2], [0, 0.45], (s, v) => [s, roof(s) + v, -x]));
	for (const s of [-wide - 1.2, wide + 1.2]) b.box(pale, [0.1, 0.45, x1 - x0 + 2.4], [s, roof(s) + 0.22, (x0 + x1) / 2]);
	b.railing(steel, [[-wide + 0.1, floor, x1 - 0.1], [wide - 0.1, floor, x1 - 0.1]]);

	// the rock the snow doesn't hold on, beside the inrun
	const rock = surface('plain', 0x6f6a66);
	for (const side of [-1, 1])
		range(-112, -22, 7.5).forEach((x, i) => {
			const h = 3.4 + 1.6 * Math.sin(i * 2.3 + side);
			const s = side * (16.5 + 1.2 * Math.sin(i * 1.7 + side * 2));
			b.add(rock, boulder(i * 2 + side).scale(2.3, h * 0.75, 4.6).translate(s, ground(hill, x, s), -x));
		});

	const sign = lettering('VIKERSUND');
	sign.scale.setScalar(0.42);
	sign.position.set(0, floor - 0.36, -(x1 + 0.08));
	sign.rotation.set(0, Math.PI, 0);
	return sign;
}

/** a rough lump about 2 m across, its faces flat; another one for every seed */
function boulder(seed: number) {
	const g = new IcosahedronGeometry(1, 2);
	const p = g.getAttribute('position');
	for (let i = 0; i < p.count; i++) {
		const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
		// by the place, so the faces stay joined
		const k = 1 + 0.16 * Math.sin(x * 3.1 + seed * 1.7) * Math.cos(z * 2.7 + seed) + 0.1 * Math.sin(y * 6.3 + x * 4.9 + seed * 2.9) + 0.07 * Math.sin(z * 9.1 - y * 7.7 + seed);
		p.setXYZ(i, x * k, y * k, z * k);
	}
	g.computeVertexNormals();
	return g;
}

/** dark boards along both sides of the landing hill, from the knoll into the arena, with a light edge */
function walls(b: Builder, hill: Hill) {
	const boards = surface('planks', 0x4b3f36);
	const edge = surface('plain', 0xcdb98a);
	const xs = range(12, wayRound(hill).at(0, 0).x, 3);
	for (const side of [-1, 1]) {
		const at = (x: number): At => [side * (halfWidth(hill, x) + 1.7), hill.height(x), x];
		const high = (x: number) => 0.2 + 1.1 * Math.min(1, (x - 12) / 20);
		b.add(boards, sheet(xs, [-0.8, 1], (x, v) => {
			const [s, y] = at(x);
			return [s, y + (v > 0 ? high(x) : v), -x];
		}));
		b.tube(edge, 0.09, xs.map((x) => { const [s, y] = at(x); return [s, y + high(x), x]; }), 6);
		// what holds them up, outside
		for (let x = 20; x < xs[xs.length - 1]!; x += 4) {
			const [s, y] = at(x);
			b.bar(boards, 0.08, [s + side * 0.08, y + high(x), x], [s + side * 1, y - 0.3, x], 4);
		}
	}
}

/** the round wall of boards, and the trodden bank behind it where the crowd stands */
function arena(b: Builder, hill: Hill) {
	const way = wayRound(hill);
	const { deep, rise, first } = way.row;
	const all = range(0, Math.round(way.length / 1.5), 1).map((i, _, { length }) => (i / (length - 1)) * way.length);
	const trodden = surface('plain', 0xdfe4ea);
	b.add(trodden, sheet(all, [...range(0, way.row.high, 2), way.row.high + 4], (s, n) => {
		const rows = way.rows(s);
		// past the last row it goes down to the land
		const past = n > way.row.high;
		const p = way.at(s, Math.min(n, rows) * deep + (past ? 5 : 0));
		const y = past ? ground(hill, p.x, p.side) - 0.3 : p.y + first + (Math.min(n, rows) - 0.5) * rise;
		return [p.side, y, -p.x];
	}));
	const band = (m: MeshStandardMaterial, y0: number, y1: number, o: number) =>
		b.add(m, sheet(all, [y0, y1], (s, y) => {
			const p = way.at(s, o);
			return [p.side, p.y + y, -p.x];
		}));
	band(surface('planks', 0x6b4630), -0.4, 1.3, -0.5);
	// a plain band where the advertising would be
	band(surface('plain', 0x24508c), 0.45, 1.15, -0.54);
	b.tube(surface('plain', 0xf2f4f7), 0.07, all.map((s): At => {
		const p = way.at(s, -0.5);
		return [p.side, p.y + 1.3, p.x];
	}), 6);
}

/** against the wind: green nets along the knoll on the right, and hung from two cranes on the left */
function nets(b: Builder, hill: Hill) {
	const green = surface('mesh', 0x1f9c84);
	const steel = surface('plain', 0x87929d, 0.45);
	const xs = range(-16, 74, 6);
	const foot = (x: number): At => {
		const side = halfWidth(hill, x) + 8;
		return [side, ground(hill, x, side), x];
	};
	b.add(green, sheet(xs, range(0, 1, 0.25), (x, v) => {
		const [s, y] = foot(x);
		return [s + 0.5 * Math.sin(v * 3.1), y + 0.3 + v * 4.2, -x];
	}));
	for (const x of xs) {
		const [s, y] = foot(x);
		b.bar(steel, 0.07, [s, y - 0.5, x], [s, y + 4.7, x]);
	}
	b.tube(steel, 0.03, xs.map((x) => { const [s, y] = foot(x); return [s, y + 4.5, x]; }), 4);

	const tips = ([[62, 0xe0a81c], [98, 0x7fb52a]] as const).map(([x, color]): At => {
		const paint = surface('plain', color, 0.5);
		const side = -(halfWidth(hill, x) + 27);
		const y = ground(hill, x, side);
		const tip: At = [side + 11, y + 27, x];
		b.box(paint, [2.8, 2, 5.4], [side, y + 1.5, x], 0, 0, 0.2);
		b.box(surface('glass', 0x2f6f9e, 0.12), [1.3, 1.5, 1.6], [side - 0.9, y + 3.2, x + 1.4], 0, 0, 0.1);
		for (const s of [-1.3, 1.3]) b.box(steel, [0.6, 1, 6], [side + s, y + 0.4, x], 0, 0, 0.3);
		// the arm, thinner piece by piece
		const on = (u: number): At => [side + 11 * u, y + 2 + 25 * u, x];
		b.bar(paint, 0.42, on(0), on(0.45), 8);
		b.bar(paint, 0.3, on(0.42), on(0.75), 8);
		b.bar(paint, 0.18, on(0.72), tip, 8);
		return tip;
	}) as [At, At];
	const [a, c] = tips;
	// hung between the two tips: it sags, and narrows to the bottom
	b.add(green, sheet(range(0, 1, 0.1), range(0, 1, 0.1), (u, v) => {
		const w = 0.5 + (u - 0.5) * (1 - 0.25 * v);
		const sag = 3.5 * 4 * u * (1 - u);
		return [a[0] + (c[0] - a[0]) * w - 1.4 * Math.sin(v * 3), a[1] + (c[1] - a[1]) * w - sag - v * 13, -(a[2] + (c[2] - a[2]) * w)];
	}));
	b.tube(steel, 0.05, range(0, 1, 0.1).map((u): At => [a[0] + (c[0] - a[0]) * u, a[1] + (c[1] - a[1]) * u - 14 * u * (1 - u), a[2] + (c[2] - a[2]) * u]), 4);
}

/** the judges' grey block by the knoll, and the brown timber houses at the hill's foot */
function cabins(b: Builder, hill: Hill) {
	const concrete = surface('concrete', 0xb4b5b2);
	const glass = surface('glass', 0x2f6f9e, 0.12);
	const planks = surface('planks', 0x5d3f2b);
	const snow = surface('plain', 0xeef2f8);
	const jx = 118;
	const js = -(halfWidth(hill, jx) + 9);
	const y = ground(hill, jx, js) - 2;
	for (const f of [0, 1, 2]) {
		b.prism(concrete, round(js, jx, 6, 9, 0.2), y + f * 3.2, y + f * 3.2 + 1.7);
		b.prism(glass, round(js, jx, 5.6, 8.6, 0.2), y + f * 3.2 + 1.68, y + f * 3.2 + 3.22);
	}
	b.prism(concrete, round(js, jx, 6.8, 9.8, 0.2), y + 9.6, y + 10);
	b.prism(snow, round(js, jx, 6.5, 9.5, 0.3), y + 9.98, y + 10.3);

	for (const [x, out, w, l, h] of [[186, 27, 8, 10, 5.5], [212, 37, 7, 8, 4.2], [160, 29, 6, 7, 3.6]] as const) {
		const side = halfWidth(hill, x) + out;
		const g = ground(hill, x, side) - 2;
		b.prism(planks, round(side, x, w, l, 0.1), g, g + h + 2);
		b.prism(glass, round(side, x, w + 0.06, l * 0.7, 0.05), g + h * 0.45 + 2, g + h * 0.45 + 3.3);
		// a gable roof along the hill, with snow on it
		for (const [m, up, more] of [[planks, 0, 0.7], [snow, 0.28, 0.6]] as const)
			b.add(m, sheet([-w / 2 - more, 0, w / 2 + more], [-l / 2 - more, l / 2 + more], (s, d) => [side + s, g + h + 2 + up + (w / 2 - Math.abs(s)) * 0.55, -(x + d)]));
		for (const d of [-l / 2, l / 2])
			b.add(planks, sheet([-w / 2, 0, w / 2], [0, 1], (s, v) => [side + s, g + h + 2 + v * (w / 2 - Math.abs(s)) * 0.55, -(x + d)]));
	}
}
