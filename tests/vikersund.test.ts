import { describe, expect, test } from 'vitest';
import { autopilot, type Pilot } from '../src/game/autopilot';
import { Flight, replay, seeded } from '../src/game/Flight';
import { DT, Jump, type JumpInput, T } from '../src/game/Jump';
import { scoreJump } from '../src/game/score';
import { Wind } from '../src/game/Wind';
import { Hill } from '../src/world/Hill';
import { HILLS, pick } from '../src/world/hills';
import { forest, ground, halfWidth } from '../src/world/Land';

const { spec, site } = pick('vikersund');
const hill = new Hill(spec, site);

function fly(along: number, pilot: Pilot = {}) {
	const j = new Jump(hill, () => 0.5, new Wind(() => 0.5, { along, side: 0 }));
	while (j.phase !== 'done') j.step(autopilot(j, pilot), DT);
	return j;
}

test('the hill from the address, the last one, or the first', () => {
	expect(pick('vikersund', 'oberstdorf').id).toBe('vikersund');
	expect(pick(null, 'vikersund').id).toBe('vikersund');
	expect(pick('nowhere', null)).toBe(HILLS[0]);
});

describe('Vikersund', () => {
	test('has the published measures, without steps or kinks', () => {
		expect(hill.distanceAt(hill.K.x)).toBeCloseTo(200, 1);
		expect(hill.distanceAt(hill.L.x)).toBeCloseTo(240, 1);
		expect(hill.height(0)).toBeCloseTo(-3.65, 2);
		for (const p of [hill.P, hill.L, hill.U]) {
			expect(hill.height(p.x - 1e-4)).toBeCloseTo(hill.height(p.x + 1e-4), 2);
			expect(Math.abs(hill.slope(p.x - 0.2) - hill.slope(p.x + 0.2))).toBeLessThan(0.03);
		}
	});
	test('is as fast and as far as the real one', () => {
		const still = fly(0);
		expect(still.takeoffSpeed * 3.6).toBeGreaterThan(103);
		expect(still.takeoffSpeed * 3.6).toBeLessThan(107);
		expect(still.distance).toBeGreaterThan(210);
		expect(still.distance).toBeLessThan(235);
		// the record there is 253.5 m
		expect(fly(1.9).distance).toBeGreaterThan(240);
		expect(fly(1.9).distance).toBeLessThan(260);
	});
	test('comes to an end soon, standing or fallen', () => {
		for (const pilot of [{ land: 0.7 }, { land: 0.7, popOff: 0.2 }, { land: 0 }, { land: 0, tip: true }]) expect(fly(0, pilot).slideT, JSON.stringify(pilot)).toBeLessThan(7.5);
	});
	test('the K-point is worth 120 points, as in ski flying', () => {
		const j = fly(0);
		j.distance = 200;
		expect(scoreJump(j, () => 0.5).distancePoints).toBe(120);
	});
	test('a jump can be jumped again from its tape', () => {
		for (let seed = 1; seed < 15; seed++) {
			const f = new Flight(hill, seed * 7919, true);
			while (f.jump.phase !== 'slide') f.step(autopilot(f.jump));
			expect(replay(hill, JSON.parse(JSON.stringify(f.tape))).distance).toBe(f.jump.distance);
		}
	});
	/** corrects one thing at a time, `late` s late: falls and telemarks, as shares */
	const play = (on: Hill, late: number) => {
		const n = 200;
		let falls = 0;
		let telemarks = 0;
		for (let seed = 1; seed <= n; seed++) {
			const j = new Flight(on, seed * 7919, true).jump;
			const told: JumpInput[] = [];
			while (j.phase !== 'slide') {
				if (j.phase !== 'air') {
					j.step(autopilot(j), DT);
					continue;
				}
				const tilted = Math.abs(j.tilt) > Math.abs(j.attack - T.best);
				const both = j.advice && j.sideAdvice;
				told.push({ lean: both && tilted ? 0 : j.advice, steer: both && !tilted ? 0 : j.sideAdvice, action: j.landNow() });
				j.step(told.length > late / DT ? told.shift()! : { lean: 0, steer: 0, action: false }, DT);
			}
			if (j.landing === 'fall') falls++;
			if (j.landing === 'telemark') telemarks++;
			expect(j.distance).toBeLessThan(275);
		}
		return { falls: falls / n, telemarks: telemarks / n };
	};
	test('its wind is harder than Oberstdorf\'s, but a quick player stays up', () => {
		const first = HILLS[0]!;
		const easy = play(new Hill(first.spec, first.site), 0.45);
		const slow = play(hill, 0.45);
		expect(slow.falls).toBeGreaterThan(easy.falls + 0.08);
		expect(slow.falls).toBeLessThan(0.3);
		const usual = play(hill, 0.35);
		expect(usual.falls).toBeLessThan(0.12);
		expect(usual.telemarks).toBeLessThan(0.85);
		expect(play(hill, 0.25).falls).toBeLessThan(0.03);
	});
	test('has a gust in every part of the flight, and none comes at once', () => {
		for (let seed = 1; seed < 40; seed++) {
			const wind = new Wind(seeded(seed * 101), undefined, true, spec.wind);
			for (const [a, b] of spec.wind!.gusts) expect(Math.max(...Array.from({ length: b - a + 1 }, (_, i) => wind.gust(a + i)))).toBeGreaterThan(0.9);
			let was = wind.at(0, 0);
			for (let x = 0; x < 240; x += 0.2) {
				const air = wind.at(x, x / 28);
				expect(Math.abs(air.side - was.side)).toBeLessThan(0.2);
				was = air;
			}
		}
	});
	test('lies on the hillside: the land close under the inrun, no tree on it or beside it', () => {
		for (let d = 3; d < hill.top; d++) {
			const p = hill.inrun(d);
			for (const side of [-1.6, 0, 1.6]) {
				expect(ground(hill, p.x, side)).toBeLessThan(p.y);
				expect(ground(hill, p.x, side)).toBeGreaterThan(p.y - 4.2);
			}
		}
		for (let x = -130; x <= hill.end + 20; x += 2)
			for (let side = -halfWidth(hill, x) - 8; side <= halfWidth(hill, x) + 8; side += 2) expect(forest(hill, x, side, ground(hill, x, side))).toBe(0);
	});
});
