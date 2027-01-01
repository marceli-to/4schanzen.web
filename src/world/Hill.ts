/**
 * A jumping hill's longitudinal profile, after the FIS construction norm 2018.
 * x runs forward and y up from the take-off edge (0, 0); angles are downhill-positive.
 */

import type { Windy } from '../game/Wind';

const RAD = Math.PI / 180;
const STEP = 0.25;

export interface HillSpec {
	name: string;
	/** K-point and hill size (m) */
	k: number;
	hs: number;
	/** inrun: length to the start bar (m), its angle, the table's angle and length, the radius between */
	inrun: number;
	gamma: number;
	alpha: number;
	table: number;
	r1: number;
	/** height of the take-off edge over the knoll (m) */
	s: number;
	/** height / distance of the K-point */
	hn: number;
	/** landing slope at its steepest (P) and at K */
	betaP: number;
	betaK: number;
	/** radius of the landing area, and of the transition at its bottom */
	rL: number;
	r2: number;
	outrun: number;
	/** of the take-off edge, about (m): the light on the trees' snow and the clouds go by it */
	altitude: number;
	/** what a metre is worth */
	meterPoints: number;
	/** for a jump to the K-point; 60 if it's not said */
	kPoints?: number;
	/** its own wind, if W (Wind.ts) isn't right here */
	wind?: Windy;
}

/** where the hill stands: nothing here changes a jump. It's kept out of HillSpec, or moving a tree would change the rules (Flight.ts) */
export interface Site {
	/** the inrun lies on the hillside, otherwise it's a tower over level ground */
	onGround: boolean;
	/** m behind the edge, where the land stops following the hill */
	back: number;
	/** m, the mountains round it: how high at least, and how much more */
	mountains: [number, number];
	/** nets, flags and people along the landing hill */
	lined: boolean;
	/** the crowd's rows round the outrun: m deep, m from one to the next, the first one's height, m from the snow; how many at the U's ends, on the right, on the left */
	stands: { deep: number; rise: number; first: number; gap: number; low: number; high: number; left: number };
}

/**
 * Published (Wikipedia, skisprungschanzen.com): k, hs, alpha, table, s, betaK; inrun is given as 99 or 108, gamma as
 * 35 or 35.5. Not published where I looked, so chosen within the norm: r1, hn, betaP, rL, r2, outrun.
 */
export const OBERSTDORF: HillSpec = {
	name: 'Oberstdorf',
	k: 120,
	hs: 137,
	inrun: 99,
	gamma: 35,
	alpha: 11,
	table: 6.5,
	r1: 105,
	s: 3.38,
	hn: 0.575,
	betaP: 37,
	betaK: 35.5,
	rL: 320,
	r2: 92,
	outrun: 110,
	altitude: 930,
	meterPoints: 1.8,
};

/**
 * Published (Wikipedia): k, hs, inrun, gamma, alpha, table, s, hn, betaK, outrun. Chosen within the norm: r1, betaP, rL, r2.
 * The published take-off speed (105 km/h) comes out by itself.
 */
export const VIKERSUND: HillSpec = {
	name: 'Vikersund',
	k: 200,
	hs: 240,
	inrun: 134,
	gamma: 36,
	alpha: 11,
	table: 8,
	r1: 130,
	s: 3.65,
	hn: 0.6065,
	betaP: 36.5,
	betaK: 34.34,
	rL: 480,
	r2: 125,
	outrun: 90,
	altitude: 250,
	meterPoints: 1.2,
	kPoints: 120,
	// a flight twice as long, and more time to correct: five gusts, and much stronger from the side (Marcel: it was too easy)
	wind: {
		along: [-1.8, 0.6],
		side: 1.6,
		gusts: [[24, 52], [62, 90], [100, 128], [138, 166], [174, 202]],
		reach: [11, 18],
		gustAlong: [1, 2.8],
		gustSide: [2.6, 4.4],
		slow: 0.3,
	},
};

export const SCHATTENBERG: Site = {
	onGround: false,
	back: 100,
	mountains: [380, 1500],
	lined: true,
	stands: { deep: 0.8, rise: 0.46, first: 1.1, gap: 2.2, low: 8, high: 26, left: 18 },
};

/** cut into a wooded hillside; the crowd stands on a bank behind a wall of boards */
export const HEGGENAASEN: Site = {
	onGround: true,
	back: 135,
	mountains: [60, 260],
	lined: false,
	stands: { deep: 1, rise: 0.24, first: 0.6, gap: 2.2, low: 8, high: 22, left: 15 },
};

export interface TrackPoint {
	x: number;
	y: number;
	/** rad, downhill-positive */
	angle: number;
	/** 1/m, positive where it presses the jumper into the track */
	curve: number;
}

export class Hill {
	readonly K: { x: number; y: number };
	readonly L: { x: number; y: number };
	readonly P: { x: number; y: number };
	readonly U: { x: number; y: number };
	readonly end: number;
	/** the inrun is drawn and defined this far above the bar */
	readonly top: number;
	private readonly track: TrackPoint[] = [];
	private readonly center: { x: number; y: number };
	private readonly knoll: [number, number, number];

	constructor(readonly spec: HillSpec, readonly site: Site = SCHATTENBERG) {
		const { k, hs, hn, rL, r2 } = spec;
		const bK = spec.betaK * RAD;
		const bP = spec.betaP * RAD;
		const n = k / 1.005 / Math.hypot(1, hn);
		this.K = { x: n, y: -n * hn };
		// the landing area: an arc round a centre above it
		this.center = { x: n + rL * Math.sin(bK), y: this.K.y + rL * Math.cos(bK) };
		const onArc = (b: number) => ({ x: this.center.x - rL * Math.sin(b), y: this.center.y - rL * Math.cos(b) });
		this.P = onArc(bP);
		// L: where the distance from the edge is the hill size
		let bL = bK;
		while (distance(onArc(bL)) < hs) bL -= 0.0001;
		this.L = onArc(bL);
		this.U = { x: this.L.x + r2 * Math.tan(bL), y: this.L.y - (r2 * Math.tan(bL) ** 2) / 2 };
		this.end = this.U.x + spec.outrun;
		// the knoll: a cubic from under the edge to P, meeting the slopes at both ends
		const s0 = -Math.tan(bP / 6);
		const d = (this.P.y + spec.s) / this.P.x;
		const s1 = -Math.tan(bP);
		this.knoll = [s0, (3 * d - 2 * s0 - s1) / this.P.x, (s0 + s1 - 2 * d) / this.P.x ** 2];
		this.top = spec.inrun + 12;
		this.buildInrun();
	}

	private buildInrun() {
		const { alpha, gamma, table, r1 } = this.spec;
		const arc = (gamma - alpha) * RAD * r1;
		const angleAt = (d: number) => (alpha + (gamma - alpha) * Math.min(1, Math.max(0, (d - table) / arc))) * RAD;
		let x = 0;
		let y = 0;
		for (let d = 0; d <= this.top + STEP; d += STEP) {
			this.track.push({ x, y, angle: angleAt(d), curve: d > table && d < table + arc ? 1 / r1 : 0 });
			const a = angleAt(d + STEP / 2);
			x -= Math.cos(a) * STEP;
			y += Math.sin(a) * STEP;
		}
	}

	/** the inrun `d` m before the take-off edge */
	inrun(d: number): TrackPoint {
		const f = Math.min(this.track.length - 1.001, Math.max(0, d / STEP));
		const i = Math.floor(f);
		const t = f - i;
		const a = this.track[i]!;
		const b = this.track[i + 1]!;
		const mix = (p: number, q: number) => p + (q - p) * t;
		return { x: mix(a.x, b.x), y: mix(a.y, b.y), angle: mix(a.angle, b.angle), curve: a.curve };
	}

	/** the land behind the edge: level, or close under the inrun */
	private behind(x: number) {
		const { s } = this.spec;
		if (!this.site.onGround) return -s - x * 0.06;
		let a = 0;
		let b = this.track.length - 1;
		while (b - a > 1) {
			const m = (a + b) >> 1;
			if (this.track[m]!.x > x) a = m;
			else b = m;
		}
		const p = this.track[a]!;
		const q = this.track[b]!;
		const u = Math.min(1, (x - p.x) / (q.x - p.x));
		const f = Math.min(1, -x / 30);
		return p.y + (q.y - p.y) * u - s + (s - 1.15) * f * f * (3 - 2 * f);
	}

	/** the snow under the flight (x >= 0) */
	height(x: number): number {
		if (x < 0) return this.behind(x);
		if (x < this.P.x) return -this.spec.s + x * (this.knoll[0] + x * (this.knoll[1] + x * this.knoll[2]));
		if (x < this.L.x) return this.center.y - Math.sqrt(this.spec.rL ** 2 - (this.center.x - x) ** 2);
		if (x < this.U.x) return this.U.y + (this.U.x - x) ** 2 / (2 * this.spec.r2);
		return this.U.y + (x - this.U.x) * 0.02;
	}

	/** rad, downhill-positive */
	slope(x: number): number {
		const e = 0.05;
		return Math.atan((this.height(Math.max(0, x - e)) - this.height(x + e)) / (x + e - Math.max(0, x - e)));
	}

	/** the measured distance of a landing at x */
	distanceAt(x: number): number {
		return distance({ x, y: this.height(x) });
	}

	xAt(dist: number): number {
		let a = 0;
		let b = this.end;
		for (let i = 0; i < 40; i++) {
			const m = (a + b) / 2;
			if (this.distanceAt(m) < dist) a = m;
			else b = m;
		}
		return a;
	}
}

/** the norm's approximation of the length along the hill */
function distance(p: { x: number; y: number }) {
	return 1.005 * Math.hypot(p.x, p.y);
}
