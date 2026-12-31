import { smoothstep } from '../line/core/noise';
import type { Hill } from './Hill';
import { halfWidth } from './Land';

/**
 * The stadium as in Oberstdorf, seen by the jumper: a low stand all round the outrun, and the big one behind it on the
 * right. A row is a line along the way round: up the right side, round the end, back on the left.
 */
export const ROW = { deep: 0.8, rise: 0.42, first: 1.1, gap: 2.2 };
export const LOW = 8;
export const HIGH = 24;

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
	/** the big stand's stretch */
	const high: [number, number] = [18, straight + r * 1.1];
	const seat = (s: number, row: number) => {
		const p = at(s, (row + 0.5) * ROW.deep);
		p.y += ROW.first + row * ROW.rise;
		return p;
	};
	/** rows of the big stand here: it grows in from its ends */
	const rows = (s: number) => (s < high[0] || s > high[1] ? LOW : LOW + Math.round((HIGH - LOW) * smoothstep(high[0] - 6, high[0] + 14, s) * (1 - smoothstep(high[1] - 14, high[1] + 6, s))));
	return { length, at, seat, high, rows };
}
