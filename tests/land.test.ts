import { describe, expect, it } from 'vitest';
import { Hill, OBERSTDORF } from '../src/world/Hill';
import { forest, ground, halfWidth } from '../src/world/Land';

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
});
