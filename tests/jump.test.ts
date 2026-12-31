import { describe, expect, test } from 'vitest';
import { autopilot, type Pilot } from '../src/game/autopilot';
import { DT, Jump, type JumpInput, T } from '../src/game/Jump';
import { scoreJump } from '../src/game/score';
import { type Air, CALM, W, Wind } from '../src/game/Wind';
import { Hill, OBERSTDORF } from '../src/world/Hill';

const hill = new Hill(OBERSTDORF);
/** always the same wind, no gusts */
const steady = (air: Partial<Air>) => new Wind(() => 0.5, { ...CALM, ...air });
const calm = steady({});

/** a repeatable Math.random */
function seeded(seed: number) {
	return () => {
		seed = (seed * 16807) % 2147483647;
		return seed / 2147483647;
	};
}

function fly(pilot: Pilot = {}, seed = 7, wind = calm) {
	const j = new Jump(hill, seeded(seed), wind);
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
		const j = new Jump(hill, seeded(3), calm);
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

test('a good take-off carries up from the hill, a missed one stays low', () => {
	const highest = (popOff: number) => {
		const j = new Jump(hill, seeded(7), calm);
		let max = 0;
		while (j.phase !== 'slide') {
			j.step(autopilot(j, { land: 0.6, popOff }), DT);
			if (j.phase === 'air') max = Math.max(max, j.y - hill.height(j.x));
		}
		return max;
	};
	expect(highest(0)).toBeGreaterThan(5.8);
	expect(highest(0.2)).toBeLessThan(5);
});

test('the time left until the landing runs down to its moment', () => {
	const j = new Jump(hill, seeded(7), calm);
	let was = 1;
	let steps = 0;
	while (!j.landNow()) {
		j.step(autopilot(j, { land: 0 }), DT);
		const left = j.landIn(1);
		if (was < 1) {
			// evenly, never back out by more than a hair
			expect(left).toBeLessThan(was + 0.01);
			steps++;
		}
		was = left;
	}
	expect(was).toBe(0);
	expect(steps * DT).toBeGreaterThan(0.6);
	expect(steps * DT).toBeLessThan(1.4);
});

test('blown over by the side wind, holding the key brings the jumper back', () => {
	const j = new Jump(hill, () => 0.5, steady({ side: 2 }));
	while (j.phase !== 'air' || j.airTime < 1.2) j.step(autopilot(j), DT);
	[j.tilt, j.tiltRate] = [20, 10];
	let t = 0;
	for (; j.tilt > 6 && t < 2; t += DT) j.step({ lean: autopilot(j).lean, steer: -1, action: false }, DT);
	expect(t).toBeLessThan(1.1);
	// let go, it doesn't swing over to the other side
	for (let u = 0; u < 0.4; u += DT) j.step({ lean: 0, steer: 0, action: false }, DT);
	expect(Math.abs(j.tilt)).toBeLessThan(6);
});

test('pressed much too early, the key does nothing', () => {
	const jumped = (early: boolean) => {
		const j = new Jump(hill, seeded(7), calm);
		let pressed = 0;
		while (j.phase !== 'slide') {
			const input = autopilot(j, { land: 0.6 });
			// again and again, just off the bar and just off the table
			const off = (j.phase === 'inrun' && j.toEdge > 1.05 * j.speed) || (j.phase === 'air' && j.airTime > 0.1 && !j.landsWithin(1.6));
			if (early && off) {
				input.action = true;
				pressed++;
			}
			j.step(input, DT);
			if (off) expect(j.landT).toBe(-1);
			if (off && j.phase === 'inrun') expect(j.popT).toBe(-1);
		}
		return { d: j.distance, pop: j.popError, landing: j.landing, pressed };
	};
	const { pressed, ...early } = jumped(true);
	expect(pressed).toBeGreaterThan(600);
	const { pressed: none, ...clean } = jumped(false);
	expect(none).toBe(0);
	expect(early).toEqual(clean);
});

test('a little too early it still counts, as a bad take-off', () => {
	const j = new Jump(hill, seeded(7), calm);
	while (j.phase !== 'air') j.step(autopilot(j, { popOff: -0.5 }), DT);
	expect(j.popError).toBeLessThan(-0.4);
	expect(j.popQuality).toBeLessThan(0.01);
});

test('leaning too far forward is caught with a short press back', () => {
	const j = new Jump(hill, () => 0.5, calm);
	while (j.phase !== 'air' || j.airTime < 0.8) j.step(autopilot(j), DT);
	[j.attack, j.attackRate] = [50, 0];
	const lean = (way: number) => j.step({ lean: way, steer: 0, action: false }, DT);
	// out of the green
	while (j.attack > T.best - 6) lean(1);
	let held = 0;
	for (; j.attackRate < 0; held += DT) lean(-1);
	expect(held).toBeLessThan(0.35);
	expect(j.attack).toBeGreaterThan(T.tip + 12);
});

describe('the help in the air', () => {
	/** does what the hints say, a moment later */
	const obey = (late: number, seed: number, wind = calm) => {
		const j = new Jump(hill, seeded(seed), wind);
		let since = 0;
		const told: [number, number][] = [];
		for (let i = 0; i < 120 * 60 && j.phase !== 'done'; i++) {
			const input = autopilot(j, { land: 0 });
			if (j.phase === 'air') {
				told.push([j.advice, j.sideAdvice]);
				[input.lean, input.steer] = told[Math.max(0, told.length - 1 - Math.round(late / DT))]!;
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
	test('in the wind it keeps the jumper up, though it no longer makes every jump a good one', () => {
		const all: number[] = [];
		for (let seed = 1; seed <= 40; seed++) {
			const j = obey(0.3, seed * 7919, new Wind(seeded(seed * 7919)));
			expect(j.lost, String(seed)).toBe(false);
			all.push(j.distance);
		}
		const mean = all.reduce((a, b) => a + b) / all.length;
		expect(mean).toBeGreaterThan(110);
		expect(mean).toBeLessThan(135);
		// 140 m is rare
		expect(all.filter((d) => d >= 140).length).toBeLessThan(6);
		expect(Math.max(...all) - Math.min(...all)).toBeGreaterThan(17);
	});
});

test('the run-out is short, whatever the landing', () => {
	for (const pilot of [{ land: 0.7 }, { land: 0.7, popOff: 0.2 }, { land: 0 }, { land: 0, popOff: 0.2 }]) {
		const j = new Jump(hill, () => 0.3, calm);
		while (j.phase !== 'done') j.step(autopilot(j, pilot), DT);
		expect(j.slideT).toBeLessThan(6);
	}
});

test('a fall is over soon, however short the jump', () => {
	for (const pilot of [{ land: 0 }, { land: 0, popOff: 0.2 }, { land: 0, skill: 0 }, { land: 0, tip: true }, { land: 0, tip: true, popOff: 0.2 }]) {
		const j = new Jump(hill, () => 0.3, calm);
		while (j.phase !== 'done') j.step(autopilot(j, pilot), DT);
		expect(j.landing).toBe('fall');
		expect(j.slideT).toBeGreaterThan(3.5);
		expect(j.slideT).toBeLessThan(5.5);
	}
});

describe('the wind', () => {
	const at = (air: Partial<Air>, pilot: Pilot = { land: 0.6 }) => fly(pilot, 7, steady(air)).j;
	test('from the front it carries, from behind it presses down', () => {
		const still = at({}).distance;
		expect(at({ along: 1 }).distance).toBeGreaterThan(still + 5);
		expect(at({ along: -1 }).distance).toBeLessThan(still - 6);
	});
	test('from the side it tips the jumper over who does nothing', () => {
		const fall = (side: number) => {
			const j = new Jump(hill, seeded(7), steady({ side }));
			while (j.phase !== 'done') j.step({ ...autopilot(j, { land: 0.6 }), steer: 0 }, DT);
			return j;
		};
		for (const side of [-2, 2]) {
			const j = fall(side);
			expect(j.landing).toBe('fall');
			expect(Math.sign(j.tilt || side)).toBe(side / 2);
			expect(Math.sign(j.side)).toBe(side / 2);
		}
	});
	test('held against, it costs little', () => {
		const j = at({ side: 2 });
		expect(j.landing).toBe('telemark');
		expect(Math.abs(j.side)).toBeLessThan(6);
		expect(j.distance).toBeGreaterThan(at({}).distance - 5);
	});
	test('a landing on a slant is no telemark, or a fall', () => {
		const land = (tilt: number) => {
			const j = new Jump(hill, seeded(7), calm);
			while (j.phase !== 'done') {
				j.step(autopilot(j, { land: 0.6 }), DT);
				if (j.phase === 'air') [j.tilt, j.tiltRate] = [tilt, 0];
			}
			return j.landing;
		};
		expect([0, 15, -15, 30, -30].map(land)).toEqual(['telemark', 'two-feet', 'two-feet', 'fall', 'fall']);
	});
	test('of the first jumps only blows along the hill, otherwise the same', () => {
		const [all, along] = [new Wind(seeded(5)), new Wind(seeded(5), undefined, false)];
		for (let x = 0; x < 140; x += 5) {
			expect(along.at(x, x / 26)).toEqual({ along: all.at(x, x / 26).along, side: 0 });
		}
		expect(along.mean(0).side).toBe(0);
	});
	test('leaves a player up who only corrects one thing at a time', () => {
		let falls = 0;
		for (let seed = 1; seed <= 200; seed++) {
			const j = new Jump(hill, seeded(seed * 7919), new Wind(seeded(seed * 7919)));
			const told: JumpInput[] = [];
			while (j.phase !== 'slide') {
				if (j.phase !== 'air') {
					j.step(autopilot(j), DT);
					continue;
				}
				const tilted = Math.abs(j.tilt) > Math.abs(j.attack - T.best);
				const both = j.advice && j.sideAdvice;
				told.push({ lean: both && tilted ? 0 : j.advice, steer: both && !tilted ? 0 : j.sideAdvice, action: j.landNow() });
				// 0.35 s late
				j.step(told.length > 42 ? told.shift()! : { lean: 0, steer: 0, action: false }, DT);
			}
			if (j.landing === 'fall') falls++;
		}
		// nearly every second jump with twice the wind from the side
		expect(falls / 200).toBeLessThan(0.28);
	});
	test('is never a jump in the air, and stays believable', () => {
		for (let seed = 1; seed < 60; seed++) {
			const wind = new Wind(seeded(seed * 101));
			let was = wind.at(0, 0);
			for (let x = 0; x < 160; x += 0.2) {
				const air = wind.at(x, x / 26);
				expect(Math.abs(air.along - was.along) + Math.abs(air.side - was.side)).toBeLessThan(0.3);
				expect(Math.abs(air.along)).toBeLessThan(-W.along[0] + W.gustAlong[1] * 2 + W.slow);
				expect(Math.abs(air.side)).toBeLessThan(W.side + W.gustSide[1] * 2 + W.slow);
				was = air;
			}
		}
	});
});
