import type { Jump } from './Jump';

export interface Score {
	distance: number;
	distancePoints: number;
	/** five judges, 0..20 in halves; the best and the worst don't count */
	marks: number[];
	stylePoints: number;
	total: number;
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function scoreJump(jump: Jump, random: () => number = Math.random): Score {
	const { k, meterPoints, kPoints = 60 } = jump.hill.spec;
	const distancePoints = round1(kPoints + (jump.distance - k) * meterPoints);
	const flight = clamp((jump.wobble - 2.5) * 0.35 + Math.max(0, jump.slant - 3) * 0.2 + Math.max(0, Math.abs(jump.side) - 2) * 0.25, 0, 5);
	const landing = jump.landing === 'telemark' ? 0.5 : jump.landing === 'two-feet' ? 3 : 10;
	const marks = Array.from({ length: 5 }, () => clamp(Math.round((20 - flight - landing + (random() - 0.5)) * 2) / 2, 0, 20));
	const sorted = [...marks].sort((a, b) => a - b);
	const stylePoints = sorted[1]! + sorted[2]! + sorted[3]!;
	return { distance: jump.distance, distancePoints, marks, stylePoints, total: Math.max(0, round1(distancePoints + stylePoints)) };
}

const round1 = (v: number) => Math.round(v * 10) / 10;
