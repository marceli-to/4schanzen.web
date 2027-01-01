import type { MeshStandardMaterial } from 'three';
import type { Hill } from '../world/Hill';
import { smoothstep } from '../line/core/noise';
import { type At, type Builder, round, sheet } from './build';
import { range } from './Land';
import { surface } from './surfaces';

/** half the width of the snow; the stairs are on the jumper's right */
export const HALF = 1.6;
const STAIRS = 1.7;
/** the seat's top: m up the track from the jumper's toes, and over the snow */
export const BAR = { back: 0.635, up: 0.455 };
/** how far the side walls stand out from what's between them, and the whole's edges */
const LEFT = -HALF - 0.35;
const RIGHT = HALF + STAIRS + 0.2;
/** m before the edge where the stairs begin, and where the big pier stands */
const FOOT = 9;
export const PIER = 86;

/** the inrun: a trough with a thick tube along each wall, planks outside, a belly of slats that grows deep over the pier */
export function buildInrun(b: Builder, hill: Hill) {
	const snow = surface('plain', 0xeef2f8);
	const ice = surface('plain', 0x9cc3e2, 0.2);
	const tube = surface('plain', 0xb4bdc6, 0.35);
	const planks = surface('planks', 0x9a8d7e);
	const inner = surface('planks', 0xb9b4aa);
	const slats = surface('planks', 0xb07e42);
	const under = surface('planks', 0x57504b);
	const steel = surface('plain', 0x6d7780, 0.5);
	const grating = surface('mesh', 0x59636d, 0.6);
	const metal = surface('sheet', 0x5b6670, 0.45);
	const top = hill.top;
	const ds = range(0, top, 0.5);
	const on = (d: number, side: number, up: number): At => {
		const p = hill.inrun(d);
		// up is square to the track
		return [side, p.y + up * Math.cos(p.angle), p.x + up * Math.sin(p.angle)];
	};
	/** a strip along the track through points of its cross-section */
	const run = (m: MeshStandardMaterial, section: (d: number) => [number, number][], d0 = 0, d1 = top) => {
		const pts = section(d0).length;
		b.add(m, sheet(ds.filter((d) => d >= d0 && d <= d1), range(0, pts - 1, 1), (d, i) => {
			const [side, up] = section(d)[i]!;
			const [s, y, x] = on(d, side, up);
			return [s, y, -x];
		}));
	};
	/** the walls rise from the edge */
	const wall = (d: number) => 0.12 + 0.85 * smoothstep(0.5, 16, d);
	const { onGround } = hill.site;
	const deep = (d: number) => onGround ? 0.5 + 0.7 * smoothstep(2, 26, d) : 0.5 + 0.9 * smoothstep(2, 26, d) + 1.1 * Math.exp(-(((d - PIER) / 13) ** 2));

	// the snow, a little hollow, higher at its sides; the two grooves
	run(snow, () => [[-HALF, 0.1], [-1.2, 0.02], [-0.45, 0], [-0.24, 0], [0.24, 0], [0.45, 0], [1.2, 0.02], [HALF, 0.1]]);
	for (const s of [-1, 1]) {
		run(ice, () => [[s * 0.13 - 0.07, 0.012], [s * 0.13 + 0.07, 0.012]]);
		for (const o of [-0.085, 0.085]) run(snow, () => [[s * 0.13 + o - 0.02, 0], [s * 0.13 + o, 0.045], [s * 0.13 + o + 0.02, 0]]);
	}
	// left wall, and the low one towards the stairs
	run(inner, (d) => [[-HALF, 0.05], [LEFT + 0.14, wall(d)]]);
	run(inner, (d) => [[HALF, 0.05], [HALF + 0.06, 0.1 + wall(d) * 0.4], [HALF + 0.12, -0.2]]);
	// outside: planks leaning in below, a light band, and the tube on top
	for (const [side, dir, from] of [[LEFT, 1, 0], [RIGHT, -1, FOOT]] as const) {
		run(planks, (d) => [[side, wall(d)], [side - dir * 0.05, -0.35], [side + dir * 0.25, -deep(d)]], from);
		run(steel, () => [[side - dir * 0.07, -0.28], [side - dir * 0.07, -0.42]], from);
		if (side > 0) run(inner, (d) => [[side - 0.14, -0.25], [side - 0.14, wall(d)]], from);
		b.tube(tube, 0.17, range(from, top - 1, 2).map((d) => on(d, side + dir * 0.07, wall(d) + 0.06)));
		// it bends down to the ground at the front
		const [s, y, x] = on(from, side + dir * 0.07, wall(from) + 0.06);
		b.tube(tube, 0.17, from ? [[s, y, x], [s, y - 0.25, x + 0.7], [s, y - 1.1, x + 1], [s, y - 2.4, x + 1.05]] : [[s, y, x], [s, y - 0.12, x + 0.28], [s, y - 0.6, x + 0.38], [s, y - 1.5, x + 0.2]]);
	}
	// the belly, its joists, and the lighter soffit near the top
	const bottom = (d: number): [number, number][] => [[LEFT + 0.25, -deep(d)], [(LEFT + (d < FOOT ? HALF : RIGHT)) / 2, -deep(d) - 0.18], [(d < FOOT ? HALF : RIGHT) - 0.25, -deep(d)]];
	run(under, bottom, 0, 62);
	run(slats, bottom, 62);
	for (let d = 10; d < top - 1; d += 1.6) b.bar(steel, 0.07, on(d, LEFT + 0.2, -deep(d) - 0.14), on(d, RIGHT - 0.2, -deep(d) - 0.14), 5);
	run(under, () => [[HALF + 0.1, 0], [HALF + 0.1, -0.9]], 0, FOOT);

	// the stairs: open treads between two stringers, a handrail in the middle
	const mid = HALF + 0.12 + STAIRS / 2;
	run(steel, () => [[HALF + 0.12, -0.05], [HALF + 0.12, -0.3]], FOOT);
	for (let d = FOOT + 0.4; d < top - 3; d += 0.42) b.box(grating, [STAIRS - 0.1, 0.05, 0.32], on(d, mid, -0.12), 0, 0, 0.01);
	for (let d = FOOT + 1; d < top - 3; d += 2.5) b.bar(steel, 0.03, on(d, HALF + 0.22, -0.1), on(d, HALF + 0.22, 0.85), 5);
	b.tube(steel, 0.035, range(FOOT + 1, top - 4, 2.5).map((d) => on(d, HALF + 0.22, 0.85)), 6);

	// lamps on the wall towards the edge, to see the take-off by: they are further apart than they are long
	for (let d = 1.2; d < 7; d += 1.4) for (const s of [LEFT + 0.12, HALF + 0.05]) b.box(surface('plain', 0xd8342a), [0.1, 0.1, 0.9], on(d, s, wall(d) * (s > 0 ? 0.4 : 1) + 0.16), hill.inrun(d).angle);

	// the bar on its rail, with the seat's pad under the jumper's `jump_sit` (tests/jumper.test.ts)
	const at = hill.spec.inrun + BAR.back;
	const lean = hill.inrun(at).angle;
	b.box(surface('plain', 0xd8342a), [HALF * 2 + 0.3, 0.09, 0.16], on(at, 0, BAR.up - 0.095), lean, 0, 0.04);
	b.box(surface('planks', 0xc79a5e), [0.7, 0.05, 0.2], on(at, 0, BAR.up - 0.025), lean, 0, 0.02);
	for (const s of [-1, 1]) {
		b.bar(steel, 0.05, on(at, s * 1.45, BAR.up - 0.1), on(at + 0.2, s * 1.45, 0));
		b.bar(steel, 0.05, on(hill.spec.inrun - 3, s * 1.5, 0.12), on(top - 1, s * 1.5, 0.12));
	}

	table(b, hill);
	// on a hillside there's no tower: what stands at the top is the hill's own (Vikersund.ts)
	if (onGround) return;
	pier(b, hill, deep);

	// the start house: a shell of sheet metal over the end, open to the front, its roof leaning like the track
	const house = (d: number, up: number): [number, number] => {
		const [, y, x] = on(d, 0, up);
		return [x, y];
	};
	const shell: [number, number][] = [house(top - 7, 3.1), house(top - 1, 3.6), house(top + 1.2, 3), house(top + 1.2, -2.6), house(top - 4, -2.4), house(top - 2.5, 0.9)];
	for (const [s, w] of [[LEFT - 0.5, 0.3], [RIGHT + 0.2, 0.3]] as const) b.slab(metal, shell, s, s + w, 0.05);
	const skin = (m: MeshStandardMaterial, pts: [number, number][], out = 0) =>
		b.add(m, sheet([LEFT - 0.5 - out, RIGHT + 0.5 + out], range(0, pts.length - 1, 1), (s, i) => [s, pts[i]![1], -pts[i]![0]]));
	skin(metal, [house(top - 7.2, 3.1), house(top - 1, 3.6), house(top + 0.6, 3.45), house(top + 1.2, 2.8), house(top + 1.2, -2.6), house(top - 4, -2.4)], 0.1);
	skin(snow, [house(top - 7.4, 3.05), house(top - 7.2, 3.35), house(top - 4, 3.75), house(top - 1, 3.9), house(top + 0.5, 3.6)], 0.15);
	skin(surface('planks', 0x7b6d60), [house(top - 7, 2.95), house(top - 1, 3.35)], -0.2);

	// a wooden gallery round the pier's head, and the two flags
	const [, gy, gx] = on(PIER + 4, 0, -deep(PIER + 4) - 0.5);
	b.prism(slats, round((LEFT + RIGHT) / 2, gx, 8.4, 5, 0.4), gy - 0.3, gy);
	const rim = [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]].map(([a, c]) => [(LEFT + RIGHT) / 2 + a! * 4.1, gy, gx + c! * 2.4] as At);
	b.railing(steel, rim, slats);
	for (const [s, c] of [[LEFT + 0.6, 0xf2f2ee], [RIGHT - 0.6, 0xd8342a]] as const) {
		const [, y, x] = on(top - 5, 0, 3.4);
		b.bar(tube, 0.055, [s, y, x], [s, y + 8, x], 8);
		b.add(surface('plain', c), sheet(range(0, 1, 0.1), range(0, 1, 0.1), (u, v) => [s + 0.12 * Math.sin(u * 5 + v * 2) * u, y + 7.8 - v * 3.2 - u * u * 0.4, -(x + u * 1.2 * (1 - 0.25 * v))]));
	}
}

/** two slabs, spreading towards the ground, with a head that takes the inrun's slope */
function pier(b: Builder, hill: Hill, deep: (d: number) => number) {
	const concrete = surface('concrete', 0xc9c7bf);
	const p = hill.inrun(PIER);
	const under = (x: number) => p.y - (x - p.x) * Math.tan(p.angle) - deep(PIER) / Math.cos(p.angle) - 0.12;
	const foot = hill.height(p.x) - 1.5;
	const outline: [number, number][] = [
		[p.x - 2.6, foot], [p.x + 2.6, foot], [p.x + 1.7, foot + 9], [p.x + 1.5, under(p.x) - 5],
		[p.x + 3.4, under(p.x + 3.4)], [p.x - 3.4, under(p.x - 3.4)], [p.x - 1.5, under(p.x) - 4], [p.x - 1.7, foot + 9],
	];
	for (const s of [-1.7, 2]) b.slab(concrete, outline, s, s + 1.25, 0.14);
	for (const h of [0.3, 0.62]) b.box(concrete, [2.9, 0.9, 1.5], [0.9, foot + (under(p.x) - foot) * h, p.x], 0, 0, 0.12);
}

/** the take-off's own block: undercut at the front, round at its shoulders, the snow drawn up its sides */
function table(b: Builder, hill: Hill) {
	const s = hill.spec.s;
	const y = (x: number) => hill.inrun(-x).y - 0.1;
	b.slab(surface('concrete', 0xc9c7bf), [
		[-0.02, y(0) - 0.02], [-0.1, -0.5], [-0.45, -1.1], [-1.1, -1.8], [-1.5, -s - 1], [-15, -s - 1], [-15, y(-13) - 1.3], [-9, y(-9) - 0.4], [-5, y(-5)],
	], -HALF - 0.32, HALF + 0.32, 0.12);
	const snow = surface('plain', 0xe9eef6);
	for (const e of [-1, 1])
		b.add(snow, sheet(range(-15, -0.6, 0.6), range(0, 1, 0.125), (x, u) => {
			const h = (y(Math.max(x, -11)) + s + (hill.site.onGround ? -s - hill.height(x) : 0)) * 0.55 * smoothstep(0, 1, 1 - u) * smoothstep(-15, -11, x) * (1 - 0.6 * smoothstep(-5, -0.6, x));
			return [e * (HALF + 0.3 + u * 5), hill.height(x) - 0.12 + h * (1 + 0.1 * Math.sin(x * 1.7 + e)), -x];
		}));
}
