import { expect, test } from 'vitest';
import { autopilot } from '../src/game/autopilot';
import { Flight, replay, rules, seeded } from '../src/game/Flight';
import { T } from '../src/game/Jump';
import { Hill, OBERSTDORF } from '../src/world/Hill';

const hill = new Hill(OBERSTDORF);

/** a player with keys only, now and then on something in between, as with a finger */
function jumped(seed: number, across = true) {
	const flight = new Flight(hill, seed, across);
	const { jump } = flight;
	const hand = seeded(seed + 1);
	for (let i = 0; jump.phase !== 'slide'; i++) {
		const input = autopilot(jump);
		if (jump.phase === 'bar') input.action = i > 200;
		if (jump.phase === 'air') [input.lean, input.steer] = hand() < 0.3 ? [Math.round(input.lean * 20) / 20, 0] : [jump.advice, jump.sideAdvice];
		flight.step(input);
	}
	return flight;
}

test('a jump can be jumped again from its tape, sent as JSON', () => {
	for (let seed = 1; seed < 40; seed++) {
		const { jump, tape } = jumped(seed * 7919, seed % 2 === 0);
		const again = replay(hill, JSON.parse(JSON.stringify(tape)));
		expect(again.distance).toBe(jump.distance);
		expect(again.landing).toBe(jump.landing);
	}
});

test('another wind or other moves give another jump', () => {
	const { jump, tape } = jumped(7);
	expect(replay(hill, { ...tape, seed: 8 }).distance).not.toBe(jump.distance);
	expect(replay(hill, { ...tape, moves: tape.moves.slice(0, 2) }).landing).toBe(null);
});

test('the rules change with the numbers', () => {
	const was = rules(hill);
	const { liftMax } = T;
	T.liftMax += 0.01;
	expect(rules(hill)).not.toBe(was);
	T.liftMax = liftMax;
	expect(rules(hill)).toBe(was);
});

test('the records so far can still be checked: on Oberstdorf nothing has changed', () => {
	// if this is changed on purpose, `npm run records` can't check the older jumps any more
	expect(rules(hill)).toBe('eb640e7a');
});
