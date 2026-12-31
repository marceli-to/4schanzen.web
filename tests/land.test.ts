import { describe, expect, it } from 'vitest';
import { Hill, OBERSTDORF } from '../src/world/Hill';
import { forest, ground, halfWidth } from '../src/world/Land';
import { ROW, wayRound } from '../src/world/stands';

const hill = new Hill(OBERSTDORF);

describe('the land round the hill', () => {
	it('leaves the prepared snow as the jump knows it', () => {
		for (let x = 0; x <= hill.end; x += 0.5)
			for (const u of [-1, -0.5, 0, 0.5, 1]) expect(ground(hill, x, u * halfWidth(hill, x))).toBeCloseTo(hill.height(x), 6);
	});
	it('stays below the inrun', () => {
		for (let d = 3; d < hill.spec.inrun; d++) {
			const p = hill.inrun(d);
			for (const side of [-1.6, 0, 1.6]) expect(ground(hill, p.x, side)).toBeLessThan(p.y);
		}
	});
	it('has no tree on the hill or in the stadium', () => {
		for (let x = -100; x <= hill.end + 20; x += 2)
			for (let side = -halfWidth(hill, x) - 8; side <= halfWidth(hill, x) + 8; side += 2) expect(forest(hill, x, side, ground(hill, x, side))).toBe(0);
	});
	it('has a stadium in a U: both sides and round the end, clear of trees', () => {
		const way = wayRound(hill);
		const mid = way.at(way.length / 2, 0);
		expect(mid.x).toBeGreaterThan(hill.end + 30);
		expect(mid.side).toBeCloseTo(0, 6);
		expect(way.at(0, 0).side).toBeCloseTo(-way.at(way.length, 0).side, 6);
		for (let s = 16; s < way.length - 16; s += 2) {
			expect(way.rows(s)).toBeGreaterThan(16);
			const p = way.at(s, way.rows(s) * ROW.deep);
			expect(forest(hill, p.x, p.side, ground(hill, p.x, p.side))).toBe(0);
			// the top row stands above the land behind it
			expect(way.seat(s, way.rows(s) - 1).y).toBeGreaterThan(ground(hill, p.x, p.side) + 1);
		}
	});
	it('has woods in the valley ahead', () => {
		let sum = 0;
		let n = 0;
		for (let x = hill.end + 90; x < hill.end + 480; x += 10) for (let side = -300; side <= 300; side += 10, n++) sum += forest(hill, x, side, ground(hill, x, side));
		expect(sum / n).toBeGreaterThan(0.8);
	});
});
