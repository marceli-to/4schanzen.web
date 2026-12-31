import { fbm, makeSimplex, ridged, smoothstep } from '../line/core/noise';
import type { Hill } from './Hill';

/**
 * The land the hill stands in, made up: woods on both sides, a mountain behind, a valley ahead with mountains round it.
 * x and y as in the profile, `side` across it. Only the prepared strip matters to the jump, and there it is Hill.height.
 */
const noise = makeSimplex(1953);

/** half the prepared width: narrow at the knoll, wide in the outrun */
export const halfWidth = (hill: Hill, x: number) => 12 + 14 * smoothstep(0, hill.K.x, x) + 14 * smoothstep(hill.K.x, hill.U.x + 20, x);

/** the normal hill beside ours (scenery): its take-off edge, and half its landing hill's width */
export const SECOND = { x: 34, side: -42, half: 8 };

/** m past the prepared snow, in any direction */
const beyond = (hill: Hill, x: number, out: number) => Math.hypot(out, Math.max(0, -100 - x), Math.max(0, x - hill.end - 20));

export function ground(hill: Hill, x: number, side: number) {
	const across = Math.abs(side);
	const out = Math.max(0, across - halfWidth(hill, x));
	// the profile, and far to the side a gentler slope in its place
	const own = hill.height(Math.max(-100, Math.min(hill.end, x)));
	const top = hill.height(0);
	const wide = top + (hill.U.y - top) * smoothstep(-80, 420, x);
	let y = own + (wide - own) * smoothstep(60, 600, out);
	y += (Math.min(out, 6) * 0.35 + Math.max(0, Math.min(out, 60) - 6) * 0.12) * (1 - smoothstep(hill.end, hill.end + 70, x));
	const d = beyond(hill, x, out);
	if (d < 12) return y;
	y += smoothstep(12, 140, d) * 9 * fbm(noise, side / 130, x / 130, 3);
	const flat = (1 - smoothstep(180, 2600, across)) * (1 - smoothstep(90, 2200, -x)) * (1 - smoothstep(2200, 5200, x));
	return y + (1 - flat) * (380 + 1500 * ridged(noise, side / 2300 + 4, x / 2300, 5));
}

/** where the village stands, in the valley */
export const inVillage = (hill: Hill, x: number, side: number) => x > hill.end + 110 && x < hill.end + 620 && Math.abs(side) < 330;

/** 0..1: how much of a wood it is here */
export function forest(hill: Hill, x: number, side: number, y: number) {
	const out = Math.abs(side) - halfWidth(hill, x);
	const valley = smoothstep(hill.K.x, hill.U.x + 30, x) * (1 - smoothstep(250, 700, Math.abs(side)));
	// the normal hill, from its start to the outrun
	if (side < 0 && side > SECOND.side - 16 && x > SECOND.x - 90 && x < hill.end) return 0;
	const clear = 16 + 40 * smoothstep(hill.K.x, hill.U.x, x) * (1 - smoothstep(hill.end + 60, hill.end + 100, x));
	if ((x > -125 && out < clear) || inVillage(hill, x, side)) return 0;
	const patch = fbm(noise, side / 210 + 9, x / 210, 3);
	const line = 1 - smoothstep(560, 760, y + 90 * patch);
	return smoothstep(-0.12, 0.12, patch + 0.55 - 0.75 * valley) * line;
}
