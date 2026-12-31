import { expect, test } from 'vitest';
import { follow, push, REACH } from '../src/input';

test('the stick does nothing near its middle, and everything at its reach', () => {
	expect(push(5, -5)).toEqual({ lean: 0, steer: 0 });
	expect(push(0, -REACH)).toEqual({ lean: 1, steer: 0 });
	expect(push(0, REACH)).toEqual({ lean: -1, steer: 0 });
	expect(push(-REACH, 0)).toEqual({ lean: 0, steer: -1 });
	expect(push(0, -24).lean).toBeGreaterThan(0.3);
	expect(push(0, -24).lean).toBeLessThan(0.6);
});

test('a thumb that goes up a little askew only leans; clearly aslant does both', () => {
	expect(push(12, -40).steer).toBe(0);
	const { lean, steer } = push(30, -30);
	expect(lean).toBeGreaterThan(0.5);
	expect(steer).toBeGreaterThan(0.5);
});

test('however far the thumb went, turning back works at once', () => {
	const far = follow({ x: 100, y: 500 }, 100, 300);
	expect(push(far.dx, far.dy).lean).toBe(1);
	// the middle came along: this far back is already the other way
	const back = follow(far, 100, 300 + 2 * REACH);
	expect(push(back.dx, back.dy).lean).toBe(-1);
});
