import { type Object3D, Quaternion, Vector3 } from 'three';
import type { FallKind } from '../game/Jump';
import type { Hill } from '../world/Hill';

/** the fall's movement, no model in here: how the body turns and hops, and the skis once they're off */

const TAU = Math.PI * 2;
const X = new Vector3(1, 0, 0);
const Z = new Vector3(0, 0, 1);
const Y = new Vector3(0, 1, 0);
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (a: number, b: number, v: number) => {
	const t = clamp01((v - a) / (b - a));
	return t * t * (3 - 2 * t);
};

/** s a hop of this height takes */
const long = (high: number) => Math.sqrt((8 * high) / 9.81);
/** the rolling is fast at first: 1 would be even */
const EASE = 1.8;

/** every number of the tumble (s, m, rad) */
export const F = {
	/** it rolls for this part of the slide, and at most this long: the rest it lies and slides */
	part: 0.66,
	longest: 4.6,
	/** s a whole turn takes, on average */
	turn: 1.25,
	/** the first moment: the tips dig in / the legs give way */
	start: { forward: 0, late: 0.22 },
	/** how high it's thrown, hop after hop */
	hops: { forward: [0.95, 0.4, 0.12], late: [0.5, 0.24, 0.08] },
	/** the skis come off (first, second) */
	off: { forward: [0.05, 0.2], late: [0.18, 0.36] },
	/** how far it lies across the hill */
	across: { forward: 0.8, late: Math.PI / 2 },
	/** how far it sits back as the legs give way */
	back: 0.65,
};

export class Tumble {
	/** against the snow: the hill's slope is added outside */
	readonly turn = new Quaternion();
	/** rad, rolled so far; ends on whole turns, lying as the pose has it */
	roll = 0;
	/** m, the body's lowest point over the snow */
	hop = 0;
	/** 0..1, how hard it hits the snow just now; 0: it doesn't */
	hit = 0;
	/** 0..1 of the rolling */
	u = 0;
	/** 0..1, how wildly the arms and legs go */
	flail = 0;
	/** which ski comes off first, and the side it turns to */
	readonly side: 1 | -1;
	private readonly time: number;
	private readonly turns: number;
	private readonly hard: number;
	private readonly hits: { at: number; hard: number }[] = [];
	private last = -1;
	private readonly q = new Quaternion();

	constructor(
		readonly kind: FallKind,
		/** s until it comes to rest */
		lasts: number,
		/** m/s */
		speed: number,
		/** rad, the body's tilt against the snow as it touches down */
		private readonly from: number,
		/** rad, tilted to the side as it touches down */
		private readonly tilt: number,
		random: () => number,
	) {
		// tilted, it goes over to that side
		this.side = (tilt ? tilt < 0 : random() < 0.5) ? 1 : -1;
		this.time = Math.min(F.longest, lasts * F.part);
		this.turns = Math.max(1, Math.round(this.time / F.turn));
		this.hard = Math.min(1.1, speed / 26) * (0.85 + random() * 0.3);
		// the touchdown, the end of every hop, then a softer one for every half turn
		const start = F.start[kind];
		if (start) this.hits.push({ at: 0, hard: 0.45 });
		const [first] = F.hops[kind] as [number, number, number];
		let at = start;
		let hard = 1;
		for (const h of F.hops[kind]) {
			this.hits.push({ at, hard: Math.min(1, hard * this.hard) });
			at += long(h * this.hard);
			hard = 0.8 * Math.sqrt(h / first);
		}
		this.hits.push({ at, hard: hard * this.hard });
		for (let i = 1; i <= this.turns * 2; i++) {
			const u = 1 - (1 - i / (this.turns * 2)) ** (1 / EASE);
			const t = start + u * (this.time - start);
			if (t > at + 0.25) this.hits.push({ at: t, hard: 0.15 + 0.3 * (1 - u) });
		}
	}

	/** `t`: s since the touchdown */
	at(t: number) {
		const { kind, side } = this;
		const start = F.start[kind];
		this.hit = 0;
		for (const h of this.hits) if (h.at > this.last && h.at <= t) this.hit = Math.max(this.hit, h.hard);
		this.last = t;
		this.u = clamp01((t - start) / (this.time - start));
		// fast at first, slower and slower
		const late = kind === 'late';
		const back = late ? -F.back * smooth(0, 0.25, t) * (1 - smooth(0.25, 0.7, t)) : 0;
		const from = this.from * (1 - smooth(0, 0.6, t));
		this.roll = from + back + this.turns * TAU * (1 - (1 - this.u) ** EASE);
		const yaw = side * F.across[kind] * (late ? smooth(0.12, 0.6, t) : smooth(0.35, 1, this.u));
		this.turn.setFromAxisAngle(X, this.roll).multiply(this.q.setFromAxisAngle(Y, yaw)).multiply(this.q.setFromAxisAngle(Z, this.tilt * (1 - smooth(0, 0.6, t))));
		this.flail = smooth(0, 0.3, t) * (1 - this.u) ** 0.7;
		this.hop = 0;
		let s = t - start;
		for (const h of F.hops[kind]) {
			const high = h * this.hard;
			const l = long(high);
			if (s >= 0 && s < l) this.hop = 4 * high * (s / l) * (1 - s / l);
			s -= l;
		}
	}
}

/** the ski's corners, from its middle (m; the tip along +Z), and its middle from the toe piece */
const CORNERS = [1.2, -1.24].flatMap((z) => [-0.065, 0.065].map((x) => new Vector3(x, z > 0 ? 0.03 : -0.01, z)));
const MIDDLE = new Vector3(0, -0.02, 0.17);
/** m², how hard it is to turn */
const INERTIA = 0.45;
const STEP = 1 / 120;

/** a ski that came off: thrown, it spins, bounces and slides until it lies still */
export class LooseSki {
	private readonly p = new Vector3();
	private readonly spin = new Vector3();
	private readonly n = new Vector3();
	private readonly r = new Vector3();
	private readonly at = new Vector3();
	private readonly way = new Vector3();
	private readonly push = new Vector3();
	private readonly dq = new Quaternion();
	private rest = 0;

	/** `ski`: in world space, its origin at the toe piece; `v`: m/s, it's taken over */
	constructor(
		readonly ski: Object3D,
		private readonly hill: Hill,
		readonly v: Vector3,
		spin: Vector3,
		/** how much the snow holds it back */
		private readonly grip: number,
		/** m, the prepared snow's half width here */
		private readonly wide: (x: number) => number,
	) {
		this.spin.copy(spin);
		this.p.copy(MIDDLE).applyQuaternion(ski.quaternion).add(ski.position);
	}

	get still() {
		return this.rest > 0.3;
	}

	update(dt: number) {
		for (let left = dt; left > 1e-6 && !this.still; left -= STEP) this.step(Math.min(left, STEP));
		this.ski.position.copy(MIDDLE).applyQuaternion(this.ski.quaternion).negate().add(this.p);
	}

	private step(dt: number) {
		const { p, v, spin, n, r, at, way, push, hill } = this;
		const q = this.ski.quaternion;
		v.y -= 9.81 * dt;
		p.addScaledVector(v, dt);
		const w = spin.length();
		if (w > 1e-5) q.premultiply(this.dq.setFromAxisAngle(way.copy(spin).divideScalar(w), w * dt)).normalize();
		const slope = hill.slope(-p.z);
		n.set(0, Math.cos(slope), -Math.sin(slope));
		let deepest = 0;
		let touching = 0;
		for (const c of CORNERS) {
			r.copy(c).applyQuaternion(q);
			at.addVectors(p, r);
			const deep = (hill.height(-at.z) - at.y) * n.y;
			if (deep <= 0) continue;
			touching++;
			deepest = Math.max(deepest, deep);
			way.crossVectors(spin, r).add(v);
			const down = way.dot(n);
			if (down >= 0) continue;
			const hit = (-down * (down < -1.5 ? 1.35 : 1)) / (1 + push.crossVectors(r, n).lengthSq() / INERTIA);
			// friction: against the way it slides, never more than stops it
			way.addScaledVector(n, -down);
			const slide = way.length();
			push.copy(n).multiplyScalar(hit);
			if (slide > 1e-4) push.addScaledVector(way, -Math.min(this.grip * hit, slide * 0.25) / slide);
			v.add(push);
			spin.addScaledVector(r.cross(push), 1 / INERTIA);
		}
		if (touching) {
			p.addScaledVector(n, Math.min(deepest, 3 * dt));
			// snow is soft: it takes the spin, and lays the ski flat on its top or its base
			spin.multiplyScalar(Math.exp(-2.5 * dt));
			way.copy(Y).applyQuaternion(q);
			if (way.dot(n) < 0) way.negate();
			spin.addScaledVector(way.cross(n), 14 * dt);
		}
		const edge = this.wide(-p.z) - 1.5;
		if (Math.abs(p.x) > edge) {
			p.x = Math.sign(p.x) * edge;
			v.x *= -0.2;
		}
		this.rest = touching && v.length() < 0.35 && spin.length() < 0.5 ? this.rest + dt : 0;
	}
}
