import { describe, expect, test } from 'vitest';
import { autopilot, type Pilot } from '../src/game/autopilot';
import { DT, Jump, T } from '../src/game/Jump';
import { scoreJump } from '../src/game/score';
import { Hill, OBERSTDORF } from '../src/world/Hill';

const hill = new Hill(OBERSTDORF);

/** a repeatable Math.random */
function seeded(seed: number) {
	return () => {
		seed = (seed * 16807) % 2147483647;
		return seed / 2147483647;
	};
}

function fly(pilot: Pilot = {}, seed = 7) {
	const j = new Jump(hill, seeded(seed));
	let top = 0;
	for (let i = 0; i < 120 * 60 && j.phase !== 'done'; i++) {
		j.step(autopilot(j, pilot), DT);
		if (j.phase === 'air') top = Math.max(top, j.y - hill.height(j.x));
	}
	return { j, top };
}

const mean = (pilot: Pilot) => [1, 2, 3, 4, 5].reduce((s, n) => s + fly(pilot, n * 101).j.distance, 0) / 5;

describe('the hill', () => {
	test('K-point and hill size are where they should be', () => {
		expect(hill.distanceAt(hill.K.x)).toBeCloseTo(120, 1);
		expect(hill.distanceAt(hill.L.x)).toBeCloseTo(137, 1);
		expect(hill.xAt(120)).toBeCloseTo(hill.K.x, 1);
	});

	test('the profile has no steps or kinks', () => {
		for (const p of [hill.P, hill.L, hill.U]) {
			expect(hill.height(p.x - 1e-4)).toBeCloseTo(hill.height(p.x + 1e-4), 2);
			expect(Math.abs(hill.slope(p.x - 0.2) - hill.slope(p.x + 0.2))).toBeLessThan(0.03);
		}
	});

	test('keeps to the FIS norm', () => {
		expect(hill.height(0)).toBeCloseTo(-3.38, 2);
		expect(hill.U.y).toBeGreaterThan(-88);
		let steepest = 0;
		for (let x = 0; x < hill.U.x; x += 0.5) steepest = Math.max(steepest, hill.slope(x));
		expect((steepest * 180) / Math.PI).toBeLessThanOrEqual(37.5);
	});
});

describe('the jump', () => {
	test('take-off speed is close to the published 93.2 km/h', () => {
		expect(fly().j.takeoffSpeed * 3.6).toBeGreaterThan(91);
		expect(fly().j.takeoffSpeed * 3.6).toBeLessThan(95);
	});

	test('a very good jump lands between the K-point and the hill record', () => {
		const d = mean({});
		expect(d).toBeGreaterThan(130);
		expect(d).toBeLessThan(143);
	});

	test('the flight stays at a believable height over the snow', () => {
		const { top } = fly();
		expect(top).toBeGreaterThan(3);
		expect(top).toBeLessThan(8);
	});

	test('every mistake costs metres', () => {
		const best = mean({});
		expect(mean({ popOff: -0.1 })).toBeLessThan(best - 5);
		expect(mean({ aim: 14 })).toBeLessThan(best - 5);
		expect(mean({ aim: -14 })).toBeLessThan(best - 4);
		expect(mean({ land: 0.9 })).toBeLessThan(best - 2);
	});

	test('hands off is a poor jump, not a good one', () => {
		expect(mean({ skill: 0 })).toBeLessThan(mean({}) - 15);
	});

	test('the landing depends on when it is pressed', () => {
		expect(fly({ land: 0.45 }).j.landing).toBe('telemark');
		expect(fly({ land: 0.22 }).j.landing).toBe('two-feet');
		expect(fly({ land: 0 }).j.landing).toBe('fall');
	});

	test('it always comes to an end', () => {
		for (const land of [0, 0.2, 0.45]) expect(fly({ land }).j.phase).toBe('done');
	});

	test('the same input gives the same jump', () => {
		expect(fly().j.x).toBe(fly().j.x);
	});

	test('tipping over forward ends in a fall', () => {
		const j = new Jump(hill, seeded(3));
		while (j.phase !== 'done') j.step({ ...autopilot(j), ...(j.phase === 'air' ? { lean: 1 } : {}) }, DT);
		expect(j.lost).toBe(true);
		expect(j.landing).toBe('fall');
	});
});

describe('the score', () => {
	test('60 points at the K-point, plus three of the five marks', () => {
		const { j } = fly();
		j.distance = 120;
		const s = scoreJump(j, () => 0.5);
		expect(s.distancePoints).toBe(60);
		expect(s.marks).toHaveLength(5);
		expect(s.total).toBeCloseTo(60 + s.stylePoints, 5);
	});

	test('a fall costs style', () => {
		const good = scoreJump(fly().j, () => 0.5);
		const bad = scoreJump(fly({ land: 0 }).j, () => 0.5);
		expect(bad.stylePoints).toBeLessThan(good.stylePoints - 15);
	});

	test('T.best is reachable: a well flown jump has high marks', () => {
		expect(Math.min(...scoreJump(fly().j, () => 0.5).marks)).toBeGreaterThanOrEqual(18);
		expect(T.best).toBeGreaterThan(T.tip);
	});
});

describe('the help in the air', () => {
	/** does what the hints say, a moment later */
	const obey = (late: number, seed: number) => {
		const j = new Jump(hill, seeded(seed));
		let since = 0;
		const told: number[] = [];
		for (let i = 0; i < 120 * 60 && j.phase !== 'done'; i++) {
			const input = autopilot(j, { land: 0 });
			if (j.phase === 'air') {
				told.push(j.advice);
				input.lean = told[Math.max(0, told.length - 1 - Math.round(late / DT))]!;
				if (j.landNow()) since += DT;
				input.action = since >= late && j.landT < 0;
			}
			j.step(input, DT);
		}
		return j;
	};
	test('whoever follows it flies far and lands a telemark', () => {
		for (const late of [0.1, 0.25, 0.4])
			for (const seed of [3, 77, 901, 4242]) {
				const j = obey(late, seed);
				expect(j.landing, `${late} ${seed}`).toBe('telemark');
				expect(j.distance).toBeGreaterThan(115);
			}
	});
});

test('the run-out is short, whatever the landing', () => {
	for (const pilot of [{ land: 0.7 }, { land: 0.7, popOff: 0.2 }, { land: 0 }, { land: 0, popOff: 0.2 }]) {
		const j = new Jump(hill, () => 0.3);
		while (j.phase !== 'done') j.step(autopilot(j, pilot), DT);
		expect(j.slideT).toBeLessThan(6);
	}
});

test('a fall is over soon, however short the jump', () => {
	for (const pilot of [{ land: 0 }, { land: 0, popOff: 0.2 }, { land: 0, skill: 0 }, { land: 0, tip: true }, { land: 0, tip: true, popOff: 0.2 }]) {
		const j = new Jump(hill, () => 0.3);
		while (j.phase !== 'done') j.step(autopilot(j, pilot), DT);
		expect(j.landing).toBe('fall');
		expect(j.slideT).toBeGreaterThan(3.5);
		expect(j.slideT).toBeLessThan(5.5);
	}
});
