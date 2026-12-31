import { smoothstep } from '../line/core/noise';
import type { Hill } from './Hill';
import { halfWidth } from './Land';

/**
 * The stadium: a U round the outrun, open towards the hill, in two tiers, highest on the jumper's right as in
 * Oberstdorf. A row is a line along the way round: up the right side, round the end, back on the left.
 */
export const ROW = { deep: 0.8, rise: 0.46, first: 1.1, gap: 2.2 };
export const LOW = 8;
export const HIGH = 26;
export const LEFT = 18;
/** m along the way from one stair to the next, and its width */
export const AISLE = { every: 15, wide: 1.5 };

export interface Place {
	x: number;
	side: number;
	y: number;
	/** the way out from the snow */
	out: [number, number];
}

export function wayRound(hill: Hill) {
	const from = hill.L.x + 14;
	const straight = hill.end - from;
	const r = halfWidth(hill, hill.end) + ROW.gap;
	const length = straight * 2 + Math.PI * r;
	/** `s` m along the way (measured at the front row), `o` m out from the front row */
	const at = (s: number, o: number): Place => {
		if (s < straight) {
			const x = from + s;
			return { x, side: halfWidth(hill, x) + ROW.gap + o, y: hill.height(x), out: [0, 1] };
		}
		if (s > length - straight) {
			const x = from + (length - s);
			return { x, side: -halfWidth(hill, x) - ROW.gap - o, y: hill.height(x), out: [0, -1] };
		}
		const a = (s - straight) / r;
		return { x: hill.end + Math.sin(a) * (r + o), side: Math.cos(a) * (r + o), y: hill.height(hill.end), out: [Math.sin(a), Math.cos(a)] };
	};
	const seat = (s: number, row: number) => {
		const p = at(s, (row + 0.5) * ROW.deep);
		p.y += ROW.first + row * ROW.rise;
		return p;
	};
	/** rows here: highest on the right, lower round the end and on the left, stepping down at the U's two ends */
	const rows = (s: number) => {
		const top = HIGH - (HIGH - LEFT) * smoothstep(straight, straight + Math.PI * r, s);
		return LOW + Math.round((top - LOW) * smoothstep(0, 14, s) * (1 - smoothstep(length - 14, length, s)));
	};
	return { length, at, seat, rows };;
}
