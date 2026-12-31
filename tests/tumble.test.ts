import { expect, test } from 'vitest';
import { Tumble } from '../src/player/Tumble';

/** every hit of a fall, at this frame rate */
function hits(kind: 'forward' | 'late', lasts: number, dt: number) {
	const t = new Tumble(kind, lasts, 26, 0.3, 0, () => 0.5);
	const out: { at: number; hard: number; hop: number }[] = [];
	for (let s = 0; s <= lasts; s += dt) {
		t.at(s);
		if (t.hit) out.push({ at: s, hard: t.hit, hop: t.hop });
	}
	// it's over: no more hits, lying on whole turns
	t.at(lasts);
	t.at(lasts);
	return { out, end: t };
}

for (const kind of ['forward', 'late'] as const)
	test(`a fall (${kind}) hits the snow at the touchdown and after every hop, softer and softer`, () => {
		for (const lasts of [2.5, 4, 8]) {
			const { out, end } = hits(kind, lasts, 1 / 120);
			expect(out[0]!.at).toBe(0);
			expect(out.length).toBeGreaterThanOrEqual(4);
			for (const h of out) {
				expect(h.hard).toBeLessThanOrEqual(1);
				expect(h.hop).toBeLessThan(0.1);
			}
			const hardest = out.reduce((a, b) => (b.hard > a.hard ? b : a));
			expect(hardest.at).toBeLessThan(0.3);
			expect(out.at(-1)!.hard).toBeLessThan(0.4);
			expect(end.hit).toBe(0);
			expect(end.hop).toBe(0);
			expect(Math.cos(end.roll)).toBeCloseTo(1, 5);
			// a slow computer hears them too
			expect(hits(kind, lasts, 1 / 20).out.length).toBeGreaterThanOrEqual(out.length - 1);
		}
	});
