import type { Hill } from '../world/Hill';
import { DT, Jump, type JumpInput, T } from './Jump';
import { type Air, W, Wind } from './Wind';

/** steps, lean, steer, action (0 / 1): this input, held for so many steps */
export type Move = [number, number, number, 0 | 1];

/** what a jump needs to be jumped again exactly */
export interface Tape {
	seed: number;
	/** false: no wind from the side (the first jumps) */
	across: boolean;
	moves: Move[];
}

/** 0..1, the same row for the same seed (mulberry32) */
export function seeded(seed: number) {
	let s = seed | 0;
	return () => {
		s = (s + 0x6d2b79f5) | 0;
		let t = Math.imul(s ^ (s >>> 15), 1 | s);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/** one jump, and a tape of what the player did: everything by chance comes from the seed, so it can be checked (tools/records.mjs) */
export class Flight {
	readonly jump: Jump;
	readonly tape: Tape;

	constructor(hill: Hill, seed: number, across: boolean, fixed?: Air) {
		const random = seeded(seed);
		const wind = new Wind(random, fixed, across, hill.spec.k / 120);
		this.jump = new Jump(hill, random, wind);
		this.tape = { seed, across, moves: [] };
	}

	step(input: JumpInput) {
		const { phase } = this.jump;
		if (phase !== 'slide' && phase !== 'done') this.write(input);
		this.jump.step(input, DT);
	}

	private write({ lean, steer, action }: JumpInput) {
		const { moves } = this.tape;
		const last = moves[moves.length - 1];
		if (last && last[1] === lean && last[2] === steer && last[3] === +action) last[0]++;
		else moves.push([1, lean, steer, action ? 1 : 0]);
	}
}

/** jumps it again; the jump as it came down, or still under way if the tape is too short */
export function replay(hill: Hill, tape: Tape) {
	const { jump } = new Flight(hill, tape.seed, tape.across);
	for (const [steps, lean, steer, action] of tape.moves)
		for (let i = 0; i < steps && jump.phase !== 'slide' && jump.phase !== 'done'; i++) jump.step({ lean, steer, action: !!action }, DT);
	return jump;
}

/** changes when a number does that a jump depends on: an old tape then no longer gives the same distance */
export function rules(hill: Hill) {
	let h = 2166136261;
	for (const c of JSON.stringify([T, W, hill.spec])) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
	return (h >>> 0).toString(16).padStart(8, '0');
}
