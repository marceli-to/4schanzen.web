import type { Hill } from '../world/Hill';
import { type Air, Wind } from './Wind';

/** the physics step (s) */
export const DT = 1 / 120;

/** every number that makes the jump feel the way it does; angles in degrees, SI units */
export const T = {
	gravity: 9.81,
	/** inrun: friction, and air drag in the crouch (1/m) */
	friction: 0.03,
	crouchDrag: 0.0021,
	/** take-off: best pressed this long before the edge (s), how forgiving, the speed it gives off the table (m/s; more than real, about 2.5, or the flight looks flat) */
	popLead: 0.08,
	popWidth: 0.08,
	popMin: 1.4,
	popMax: 3.1,
	/** pressed longer than this before the edge (s) it does nothing: nobody means the take-off there */
	popFrom: 1,
	/** still counts this long after the edge (s) */
	popGrace: 0.06,
	/** air density / 2 / mass: times an area (m²), the drag or lift per v² */
	air: 0.0088,
	/** the attack angle (body against the airflow): the best one, where it stalls, where the jumper tips over */
	best: 36,
	stall: 82,
	tip: 6,
	liftMax: 0.805,
	dragMin: 0.45,
	dragRise: 0.3,
	/** just off the edge the body is still upright and comes forward at this rate (°, °/s) */
	startAttack: 62,
	startRate: -34,
	/** the balance: it runs away from the best angle, the player holds it (°/s² per °, 1/s, °/s²); less damping, and it tips on long after the key is let go */
	unstable: 2.8,
	damping: 3,
	control: 120,
	gust: 25,
	/** a change of the wind along the hill tips the body (°/s per m/s) */
	kick: 13,
	/** the same balance to the side: tilt 0 is best (°/s² per °, 1/s, °/s²), and what the side wind does (°/s² per m/s) */
	tiltUnstable: 2.2,
	tiltDamping: 3.5,
	steer: 160,
	sideGust: 17,
	/** tilted this far the jumper tips over (°) */
	tiltOver: 48,
	/** a landing tilted more than this isn't a telemark, or is a fall (°) */
	tiltTelemark: 10,
	tiltFall: 22,
	/** m² the side wind gets hold of */
	sideArea: 0.6,
	/** m beside the middle, at most */
	sideMax: 8,
	/** pressed longer than this before the snow (s) the landing does nothing either */
	landFrom: 1.5,
	/** landing: s the telemark needs, and a landing on two feet; every metre past the hill size needs more */
	telemark: 0.34,
	twoFeet: 0.12,
	pastHs: 0.03,
	landLift: 0.35,
	landDrag: 0.9,
	/** on the flat (m/s²): harder than real, so the result comes soon */
	brake: 12,
	/** fallen, on the slope (m/s²): this much, or more until it's over within `fallTime` s */
	fallGrip: 5.5,
	fallTime: 5.3,
};

export type Phase = 'bar' | 'inrun' | 'air' | 'slide' | 'done';
export type Landing = 'telemark' | 'two-feet' | 'fall';
/** tipped over in the air, or the landing pressed too late or not at all */
export type FallKind = 'forward' | 'late';

export interface JumpInput {
	/** −1 lean back … 1 lean forward */
	lean: number;
	/** −1 to the left … 1 to the right */
	steer: number;
	/** pressed in this step */
	action: boolean;
}

const RAD = Math.PI / 180;
/** the wind follows the landing hill */
const WIND_X = Math.cos(34 * RAD);
const WIND_Y = Math.sin(34 * RAD);

export class Jump {
	phase: Phase = 'bar';
	x = 0;
	y = 0;
	vx = 0;
	vy = 0;
	/** m before the edge, on the inrun */
	toEdge = 0;
	/** m/s, along the track or through the air */
	speed = 0;
	takeoffSpeed = 0;
	/** s, pressed too late (+) or too early (−) against the best moment; null: not pressed */
	popError: number | null = null;
	/** 0..1 */
	popQuality = 0;
	/** s since the take-off was pressed; −1: not yet */
	popT = -1;
	airTime = 0;
	/** ° between the body and the airflow, and how fast it changes */
	attack = T.startAttack;
	attackRate = 0;
	/** tipped over forward: this ends in a fall */
	lost = false;
	/** ° tilted to the right (+) or the left (−), and how fast it changes */
	tilt = 0;
	tiltRate = 0;
	/** m to the right of the hill's middle, and m/s */
	side = 0;
	vSide = 0;
	/** the wind where the jumper is */
	air: Air;
	/** s since the jumper sat on the bar */
	time = 0;
	/** s since the landing was pressed; −1: not yet */
	landT = -1;
	landing: Landing | null = null;
	fallKind: FallKind | null = null;
	/** s from the touchdown until a fall comes to rest */
	fallLasts = 0;
	private fallGrip = T.fallGrip;
	distance = 0;
	/** s since the touchdown */
	slideT = 0;
	/** mean distance from the best attack angle over the flight (°) */
	wobble = 0;
	private wobbleSum = 0;
	/** mean tilt over the flight (°) */
	slant = 0;
	private slantSum = 0;
	private readonly phases: number[];

	constructor(
		readonly hill: Hill,
		/** 0..1, repeatable: the gusts of this jump */
		random: () => number = Math.random,
		readonly wind = new Wind(random, undefined, true, hill.spec.k / 120),
	) {
		this.phases = [random(), random(), random()].map((r) => r * Math.PI * 2);
		this.air = wind.at(0, 0);
		this.toEdge = hill.spec.inrun;
		this.onTrack();
	}

	step(input: JumpInput, dt = DT) {
		this.time += dt;
		if (this.phase === 'bar') {
			if (input.action) this.phase = 'inrun';
		} else if (this.phase === 'inrun') this.stepInrun(input, dt);
		else if (this.phase === 'air') this.stepAir(input, dt);
		else if (this.phase === 'slide') this.stepSlide(dt);
	}

	/** rad below the horizon the jumper is moving */
	get descent() {
		return Math.atan2(-this.vy, this.vx);
	}

	private onTrack() {
		const p = this.hill.inrun(this.toEdge);
		this.x = p.x;
		this.y = p.y;
		this.vx = Math.cos(p.angle) * this.speed;
		this.vy = -Math.sin(p.angle) * this.speed;
		return p;
	}

	private stepInrun(input: JumpInput, dt: number) {
		const p = this.hill.inrun(this.toEdge);
		const v = this.speed;
		if (input.action && this.popT < 0 && this.toEdge < T.popFrom * v) {
			this.popT = 0;
			this.setPop(T.popLead - this.toEdge / Math.max(v, 1));
		} else if (this.popT >= 0) this.popT += dt;
		const press = T.gravity * Math.cos(p.angle) + v * v * p.curve;
		this.speed += (T.gravity * Math.sin(p.angle) - T.friction * press - T.crouchDrag * v * v) * dt;
		this.toEdge -= this.speed * dt;
		if (this.toEdge > 0) {
			this.onTrack();
			return;
		}
		this.toEdge = 0;
		this.onTrack();
		this.takeoffSpeed = this.speed;
		this.phase = 'air';
		this.attackRate = T.startRate * (0.65 + 0.35 * this.popQuality);
		this.pop(T.popMin + (T.popMax - T.popMin) * this.popQuality);
	}

	/** the wind a moment (s) ahead on the way; not off yet: of the whole hill */
	ahead(s: number): Air {
		return this.phase === 'air' ? this.wind.at(this.x + this.vx * s, this.time + s) : this.wind.mean(this.time);
	}

	private setPop(error: number) {
		this.popError = error;
		this.popQuality = Math.exp(-((error / T.popWidth) ** 2));
	}

	/** push off, square to the table */
	private pop(v: number) {
		const a = this.hill.spec.alpha * RAD;
		this.vx += Math.sin(a) * v;
		this.vy += Math.cos(a) * v;
	}

	private stepAir(input: JumpInput, dt: number) {
		this.airTime += dt;
		if (this.popT >= 0) this.popT += dt;
		if (input.action) {
			if (this.popT < 0 && this.airTime <= T.popGrace) {
				this.popT = 0;
				this.setPop(T.popLead + this.airTime);
				this.pop((T.popMax - T.popMin) * this.popQuality);
			} else if (this.landT < 0 && this.airTime > 0.5 && this.landsWithin(T.landFrom)) this.landT = 0;
		}
		if (this.landT >= 0) this.landT += dt;

		const [a, b, c] = this.phases as [number, number, number];
		const t = this.airTime;
		const gust = Math.sin(t * 2.3 + a) + 0.7 * Math.sin(t * 4.1 + b) + 0.4 * Math.sin(t * 7.3 + c);
		const before = this.air.along;
		this.air = this.wind.at(this.x, this.time);
		// not at the edge: the body only leaves the hill's shelter there
		if (t > dt * 1.5) this.attackRate += T.kick * (this.air.along - before);
		const acc = T.unstable * (this.attack - T.best) - T.damping * this.attackRate - T.control * input.lean + T.gust * gust * Math.min(1, t);
		this.attackRate += acc * dt;
		this.attack += this.attackRate * dt;
		if (this.attack > 80) {
			this.attack = 80;
			this.attackRate = Math.min(0, this.attackRate);
		}
		if (this.attack < T.tip) this.lost = true;
		this.stepTilt(input, dt);
		if (this.lost) this.attack = Math.max(-20, this.attack);
		if (t > 0.8) {
			this.wobbleSum += Math.abs(this.attack - T.best) * dt;
			this.slantSum += Math.abs(this.tilt) * dt;
		}

		// against the air, which itself moves up the hill or down it
		const { along } = this.air;
		const rx = this.vx + along * WIND_X;
		const ry = this.vy - along * WIND_Y;
		const v = Math.hypot(rx, ry);
		const { lift, drag } = this.areas();
		const k = T.air * v;
		// tilted, a part of the lift goes to the side
		const up = lift * Math.cos(this.tilt * RAD * 1.4);
		const ax = -k * drag * rx - k * up * ry;
		const ay = -k * drag * ry + k * up * rx - T.gravity;
		this.vSide += k * (lift * v * Math.sin(this.tilt * RAD) + T.sideArea * (this.air.side - this.vSide)) * dt;
		this.moveSide(dt);
		this.vx += ax * dt;
		this.vy += ay * dt;
		this.x += this.vx * dt;
		this.y += this.vy * dt;
		this.speed = Math.hypot(this.vx, this.vy);
		if (this.y <= this.hill.height(this.x)) this.touchDown();
	}

	/** the wind from the side rolls the jumper over, they hold against it */
	private stepTilt(input: JumpInput, dt: number) {
		const wind = T.sideGust * this.air.side * Math.min(1, this.airTime);
		this.tiltRate += (T.tiltUnstable * this.tilt - T.tiltDamping * this.tiltRate + T.steer * input.steer + wind) * dt;
		this.tilt += this.tiltRate * dt;
		if (Math.abs(this.tilt) < T.tiltOver) return;
		this.lost = true;
		this.tilt = Math.sign(this.tilt) * T.tiltOver;
		this.tiltRate = 0;
	}

	private moveSide(dt: number) {
		this.side += this.vSide * dt;
		if (Math.abs(this.side) < T.sideMax) return;
		this.side = Math.sign(this.side) * T.sideMax;
		this.vSide = 0;
	}

	/** touches the snow within `t` s if the landing is pressed now */
	landsWithin(t: number) {
		return this.y + this.vy * t - (T.gravity * 0.4 * t * t) / 2 <= this.hill.height(this.x + this.vx * t);
	}

	/** s before the snow the landing must be pressed for a telemark, if it comes down about here */
	private telemarkTime(distance: number) {
		return T.telemark + Math.max(0, distance - this.hill.spec.hs) * T.pastHs;
	}

	/** time to press the landing: enough for a telemark, `reaction` s included */
	landNow(reaction = 0.5) {
		if (this.phase !== 'air' || this.landT >= 0 || this.airTime <= 0.5) return false;
		const t = this.telemarkTime(this.hill.distanceAt(this.x + this.vx * 0.6)) + reaction;
		return this.landsWithin(t);
	}

	/** s until `landNow`, at most `most` */
	landIn(most: number) {
		if (this.landNow()) return 0;
		if (this.phase !== 'air' || this.landT >= 0 || !this.landNow(0.5 + most)) return most;
		let [a, b] = [0, most];
		for (let i = 0; i < 10; i++) {
			const mid = (a + b) / 2;
			if (this.landNow(0.5 + mid)) b = mid;
			else a = mid;
		}
		return b;
	}

	/** which way to lean: 1 forward, −1 back, 0 it's good; looks a moment ahead */
	get advice(): -1 | 0 | 1 {
		const off = this.attack + this.attackRate * 0.25 - T.best;
		return off > 6 ? 1 : off < -6 ? -1 : 0;
	}

	/** the same to the side: 1 right, −1 left */
	get sideAdvice(): -1 | 0 | 1 {
		const off = this.tilt + this.tiltRate * 0.25;
		return off > 6 ? -1 : off < -6 ? 1 : 0;
	}

	/** lift and drag areas (m²) at this attack angle */
	areas() {
		const off = (this.attack - T.best) / (this.attack > T.best ? T.stall - T.best : T.best - T.tip);
		let lift = T.liftMax * Math.max(0.1, 1 - 0.75 * off * off);
		let drag = T.dragMin + T.dragRise * Math.max(0, Math.sin(this.attack * RAD)) ** 2;
		if (this.landT >= 0) {
			const u = Math.min(1, this.landT / 0.4);
			lift *= 1 - (1 - T.landLift) * u;
			drag += (T.landDrag - drag) * u;
		}
		return { lift, drag };
	}

	private touchDown() {
		const { hill } = this;
		this.y = hill.height(this.x);
		this.distance = Math.round(hill.distanceAt(this.x) * 2) / 2;
		this.wobble = this.wobbleSum / Math.max(0.1, this.airTime - 0.8);
		this.slant = this.slantSum / Math.max(0.1, this.airTime - 0.8);
		const need = this.telemarkTime(this.distance);
		const tilt = Math.abs(this.tilt);
		if (this.lost || tilt > T.tiltFall || this.landT < need - T.telemark + T.twoFeet) this.landing = 'fall';
		else this.landing = this.landT >= need && tilt <= T.tiltTelemark ? 'telemark' : 'two-feet';
		const s = hill.slope(this.x);
		this.speed = Math.max(0, this.vx * Math.cos(s) - this.vy * Math.sin(s));
		this.phase = 'slide';
		if (this.landing !== 'fall') return;
		this.fallKind = this.lost ? 'forward' : 'late';
		// a short jump has more of the hill ahead: it brakes harder
		while ((this.fallLasts = this.untilRest()) > T.fallTime && this.fallGrip < T.brake) this.fallGrip += 0.1;
	}

	/** m/s², sliding at x */
	private slideAcc(x: number, speed: number) {
		const flat = x > this.hill.U.x + 10;
		const grip = flat ? T.brake : this.landing === 'fall' ? this.fallGrip : 0.4;
		return T.gravity * Math.sin(this.hill.slope(x)) - grip - 0.004 * speed ** 2;
	}

	/** the slide ahead, gone through: s until it's over */
	private untilRest() {
		let { x, speed } = this;
		let t = 0;
		while (speed > 0 && x <= this.hill.end) {
			speed += this.slideAcc(x, speed) * DT;
			x += Math.cos(this.hill.slope(x)) * speed * DT;
			t += DT;
		}
		return t;
	}

	private stepSlide(dt: number) {
		this.slideT += dt;
		const s = this.hill.slope(this.x);
		this.speed += this.slideAcc(this.x, this.speed) * dt;
		if (this.speed <= 0 || this.x > this.hill.end) {
			this.speed = 0;
			this.vx = this.vy = 0;
			// a fall can come to rest on the slope only for a moment: it's over all the same
			this.phase = 'done';
			return;
		}
		this.vx = Math.cos(s) * this.speed;
		this.vy = -Math.sin(s) * this.speed;
		this.x += this.vx * dt;
		this.y = this.hill.height(this.x);
		this.tilt *= Math.exp(-6 * dt);
		this.vSide *= Math.exp(-1.2 * dt);
		this.moveSide(dt);
	}
}
