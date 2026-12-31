import {
	AdditiveBlending,
	BufferAttribute,
	BufferGeometry,
	Color,
	NormalBlending,
	Points,
	ShaderMaterial,
	Vector3,
	type Scene,
} from 'three';
import { atmo, ATMO_PARS } from './Atmosphere';
import type { Weights } from '../world/Biomes';
import { origin } from './Origin';
import { rooster as R } from '../config';

/**
 * Pooled CPU particles drawn as one Points object (spray, bursts), plus GPU-only ambient
 * particles in a box around the camera (falling snow, pollen, dust motes, blowing sand).
 */

const MAX = 10000;

// per-surface particle looks: colour, size, drag, gravity, life, alpha
interface Look {
	color: Color;
	size: number;
	drag: number;
	gravity: number;
	life: number;
	alpha: number;
	growth?: number; // size growth per second (default 0.3)
	soft?: number; // 0 = round grain, 1 = gaussian puff
}
const LOOKS: Look[] = [
	{ color: new Color(0.97, 0.98, 1.0), size: 0.075, drag: 2.0, gravity: 4.5, life: 0.9, alpha: 0.9 }, // powder
	{ color: new Color(0.93, 0.95, 0.98), size: 0.07, drag: 2.2, gravity: 4.5, life: 0.8, alpha: 0.85 }, // forest powder
	{ color: new Color(0.78, 0.82, 0.45), size: 0.07, drag: 3.5, gravity: 1.2, life: 1.6, alpha: 0.9 }, // seeds/grass
	{ color: new Color(0.86, 0.68, 0.5), size: 0.35, drag: 1.4, gravity: 0.6, life: 2.4, alpha: 0.35, growth: 1.2 }, // sand dust
];
// rooster tail: coarse snow that flies high on little drag, soft clumps, and a haze that hangs
const PLUME_GRAIN: Look = { color: new Color(0.97, 0.98, 1.0), size: 0.055, drag: 0.9, gravity: 7.5, life: 1.4, alpha: 0.9 };
const PLUME_CLUMP: Look = { color: new Color(0.95, 0.97, 1.0), size: 0.26, drag: 1.5, gravity: 5.0, life: 1.1, alpha: 0.42, growth: 1.1, soft: 1 };
const PLUME_HAZE: Look = { color: new Color(0.93, 0.95, 0.99), size: 0.7, drag: 2.8, gravity: 0.4, life: 2.0, alpha: 0.14, growth: 0.9, soft: 1 };

// the other people's (PeopleView): seen from 10–45 m, where a 7 cm grain is a pixel, so mostly soft puffs, kept low
const CLOUD_PUFF: Look = { color: new Color(0.97, 0.98, 1.0), size: 0.4, drag: 1.6, gravity: 4.5, life: 0.9, alpha: 0.7, growth: 1.1, soft: 1 };
const CLOUD_RATE = 320; // particles/s in a full turn (scaled by quality)

// spindrift: soft veils blown off ridges (and sand off dune crests), long-lived and faint
// (many faint, overlapping puffs: a few strong ones read as bokeh balls, not as a veil)
const DRIFT_SNOW: Look = { color: new Color(0.96, 0.97, 1.0), size: 2.2, drag: 0.25, gravity: 0.35, life: 2.4, alpha: 0.11, growth: 0.6, soft: 1 };
const DRIFT_SAND: Look = { color: new Color(0.9, 0.74, 0.56), size: 1.8, drag: 0.3, gravity: 0.4, life: 2.0, alpha: 0.07, growth: 0.55, soft: 1 };

export class Particles {
	private geo = new BufferGeometry();
	private pos = new Float32Array(MAX * 3); // render space
	private vel = new Float32Array(MAX * 3);
	private col = new Float32Array(MAX * 4); // rgb + alpha
	private size = new Float32Array(MAX);
	private life = new Float32Array(MAX);
	private maxLife = new Float32Array(MAX);
	private drag = new Float32Array(MAX);
	private grav = new Float32Array(MAX);
	private baseAlpha = new Float32Array(MAX);
	private growth = new Float32Array(MAX);
	private soft = new Float32Array(MAX);
	private head = 0;
	readonly points: Points;
	readonly ambient: Points;
	private ambientMat: ShaderMaterial;
	/** m the wind has carried the snowflakes so far (this game's: a wind that changes) */
	readonly carried = new Vector3();
	/** a ski area: fine ice dust hanging near the camera, so the eye has something close to see go by at any speed */
	readonly dust: Points;
	private dustMat: ShaderMaterial;
	private emitAcc = 0;
	private plumeAcc = 0;
	private load = 0; // smoothed turn load (g)
	private peak = 0; // hardest load in the current turn
	quality = 1;

	constructor(scene: Scene) {
		this.geo.setAttribute('position', new BufferAttribute(this.pos, 3));
		this.geo.setAttribute('color', new BufferAttribute(this.col, 4));
		this.geo.setAttribute('size', new BufferAttribute(this.size, 1));
		this.geo.setAttribute('soft', new BufferAttribute(this.soft, 1));
		this.geo.setDrawRange(0, MAX);
		const mat = new ShaderMaterial({
			uniforms: { ...atmo, uScale: { value: innerHeight / 2 }, uGlow: { value: R.glow } },
			vertexShader: /* glsl */ `
				attribute vec4 color; attribute float size; attribute float soft;
				varying vec4 vColor; varying vec3 vWP; varying float vSoft;
				uniform float uScale;
				void main() {
					vColor = color;
					vWP = position;
					vSoft = soft;
					vec4 mv = modelViewMatrix * vec4(position, 1.0);
					gl_PointSize = min(size * uScale / max(-mv.z, 0.1), 48.0);
					vColor.a *= smoothstep(0.8, 3.0, -mv.z); // never blob into the lens
					if (vColor.a <= 0.001) gl_PointSize = 0.0;
					gl_Position = projectionMatrix * mv;
				}`,
			fragmentShader: /* glsl */ `
				varying vec4 vColor; varying vec3 vWP; varying float vSoft;
				uniform float uGlow;
				uniform vec3 uParticleLight;
				${ATMO_PARS}
				void main() {
					vec2 d = gl_PointCoord - 0.5;
					float r = length(d);
					float a = mix(smoothstep(0.5, 0.15, r), exp(-r * r * 18.0) * step(r, 0.5), vSoft);
					if (a <= 0.003) discard;
					// backlight: snow between the eye and a low sun lights up (forward scattering)
					vec3 c = vColor.rgb * uParticleLight; // dimmer at night, as the snow they come off
					float fwd = pow(max(dot(normalize(vWP - uCamPos), uSunDir), 0.0), 5.0);
					float lit = fwd * uGlow * clamp(uSunDir.y * 4.0 + 0.4, 0.0, 1.0); // none with the sun down
					c *= 1.0 + lit * 1.6;
					c += uSunFogColor * lit * 0.35;
					c = atmoApply(c, vWP);
					gl_FragColor = vec4(c, min(1.0, vColor.a * (1.0 + lit * 0.5)) * a);
				}`,
			transparent: true,
			depthWrite: false,
			blending: NormalBlending,
		});
		this.points = new Points(this.geo, mat);
		this.points.frustumCulled = false;
		scene.add(this.points);

		// ambient: GPU wrap-around in a box around the camera
		const AMB = 7000;
		const ag = new BufferGeometry();
		const ap = new Float32Array(AMB * 3);
		const seed = new Float32Array(AMB);
		for (let i = 0; i < AMB; i++) {
			ap[i * 3] = Math.random();
			ap[i * 3 + 1] = Math.random();
			ap[i * 3 + 2] = Math.random();
			seed[i] = Math.random();
		}
		ag.setAttribute('position', new BufferAttribute(ap, 3));
		ag.setAttribute('seed', new BufferAttribute(seed, 1));
		this.ambientMat = new ShaderMaterial({
			uniforms: {
				...atmo,
				uScale: { value: innerHeight / 2 },
				uBox: { value: new Vector3(44, 26, 44) },
				uWind: { value: new Vector3(0.6, -1.2, 0.3) },
				uT: { value: 0 },
				uSnow: { value: 0 },
				uPollen: { value: 0 },
				uSand: { value: 0 },
				uMotes: { value: 0 },
				uWorldOff: { value: new Vector3() },
				uSunCol: { value: new Color(1, 0.9, 0.8) },
			},
			vertexShader: /* glsl */ `
				attribute float seed;
				uniform vec3 uBox; uniform vec3 uWind; uniform float uT; uniform float uScale;
				uniform float uSnow, uPollen, uSand, uMotes;
				uniform vec3 uWorldOff;
				uniform vec3 uCamPos;
				varying vec4 vCol; varying vec3 vWP;
				void main() {
					// which kind is this particle? split the pool by seed
					float kind = seed;
					vec3 wind = uWind;
					float sz = 0.05; vec4 col = vec4(1.0);
					float on = 0.0;
					vec3 wob = vec3(0.0);
					if (kind < 0.55) { // snow flakes
						on = uSnow; sz = 0.085; col = vec4(1.0, 1.0, 1.0, 0.9);
						wob = vec3(sin(uT * 1.3 + seed * 40.0), 0.0, cos(uT * 1.1 + seed * 30.0)) * 0.4;
					} else if (kind < 0.75) { // pollen / insects
						on = uPollen; sz = 0.035; col = vec4(1.0, 0.95, 0.6, 0.9);
						wind = vec3(0.25, 0.05, 0.1);
						wob = vec3(sin(uT * 2.1 + seed * 70.0), sin(uT * 1.7 + seed * 50.0) * 0.6, cos(uT * 1.9 + seed * 60.0)) * 0.9;
					} else if (kind < 0.9) { // blowing sand
						on = uSand; sz = 0.05; col = vec4(0.95, 0.78, 0.58, 0.6);
						wind = vec3(3.5, -0.2, -1.2);
						wob = vec3(0.0, sin(uT * 3.0 + seed * 90.0) * 0.3, 0.0);
					} else { // sun motes (forest)
						on = uMotes; sz = 0.03; col = vec4(1.0, 0.92, 0.75, 0.7);
						wind = vec3(0.05, 0.03, 0.02);
						wob = vec3(sin(uT * 0.7 + seed * 20.0), sin(uT * 0.5 + seed * 10.0), cos(uT * 0.6 + seed * 15.0)) * 0.6;
					}
					// speed variation per particle
					vec3 p = position * uBox + wind * uT * (0.7 + seed * 0.6) + wob - uCamPos - uWorldOff;
					p = mod(p, uBox) - uBox * 0.5;
					vec3 wp = uCamPos + p;
					vWP = wp;
					// fade at the box edges
					vec3 e = abs(p) / (uBox * 0.5);
					float edge = 1.0 - smoothstep(0.75, 1.0, max(max(e.x, e.y), e.z));
					vec4 mv = modelViewMatrix * vec4(wp, 1.0);
					vCol = vec4(col.rgb, col.a * on * edge * smoothstep(1.5, 5.0, -mv.z));
					gl_PointSize = vCol.a > 0.002 ? min(sz * uScale / max(-mv.z, 0.1), 10.0) : 0.0;
					gl_Position = projectionMatrix * mv;
				}`,
			fragmentShader: /* glsl */ `
				varying vec4 vCol; varying vec3 vWP;
				${ATMO_PARS}
				void main() {
					vec2 d = gl_PointCoord - 0.5;
					float a = smoothstep(0.5, 0.1, length(d));
					if (a <= 0.0) discard;
					gl_FragColor = vec4(atmoApply(vCol.rgb, vWP), vCol.a * a);
				}`,
			transparent: true,
			depthWrite: false,
			blending: AdditiveBlending,
		});
		this.ambientMat.blending = NormalBlending;
		this.ambient = new Points(ag, this.ambientMat);
		this.ambient.frustumCulled = false;
		scene.add(this.ambient);

		// dust: tiny glinting ice crystals all but still in the air, in a small box round the camera
		const DUST = 2200;
		const dg = new BufferGeometry();
		const dp = new Float32Array(DUST * 3);
		const ds = new Float32Array(DUST);
		for (let i = 0; i < DUST; i++) {
			dp[i * 3] = Math.random();
			dp[i * 3 + 1] = Math.random();
			dp[i * 3 + 2] = Math.random();
			ds[i] = Math.random();
		}
		dg.setAttribute('position', new BufferAttribute(dp, 3));
		dg.setAttribute('seed', new BufferAttribute(ds, 1));
		this.dustMat = new ShaderMaterial({
			uniforms: {
				...atmo,
				uScale: { value: innerHeight / 2 },
				uBox: { value: new Vector3(24, 8, 24) },
				uT: { value: 0 },
				uOn: { value: 0 },
				uWorldOff: { value: new Vector3() },
			},
			vertexShader: /* glsl */ `
				attribute float seed;
				uniform vec3 uBox; uniform float uT; uniform float uScale; uniform float uOn;
				uniform vec3 uWorldOff; uniform vec3 uCamPos;
				varying float vA; varying vec3 vWP;
				void main() {
					// a slow drift, so it stays put against the rider's speed
					vec3 drift = vec3(0.15, -0.06, 0.08) * uT * (0.6 + seed * 0.8)
						+ vec3(sin(uT * 0.5 + seed * 40.0), sin(uT * 0.4 + seed * 25.0) * 0.5, cos(uT * 0.45 + seed * 30.0)) * 0.3;
					vec3 p = position * uBox + drift - uCamPos - uWorldOff;
					p = mod(p, uBox) - uBox * 0.5;
					// the box sits a little low: most of it between the camera and the snow
					p.y -= uBox.y * 0.15;
					vec3 wp = uCamPos + p;
					vWP = wp;
					vec3 e = abs(p) / (uBox * 0.5);
					float edge = 1.0 - smoothstep(0.7, 1.0, max(max(e.x, e.z), e.y * 0.8));
					vec4 mv = modelViewMatrix * vec4(wp, 1.0);
					// a glint now and then: the crystal catching the sun
					float tw = pow(0.5 + 0.5 * sin(uT * (1.5 + seed * 4.0) + seed * 60.0), 8.0);
					vA = uOn * edge * smoothstep(0.8, 2.5, -mv.z) * (0.35 + 0.65 * tw);
					gl_PointSize = vA > 0.002 ? clamp(0.022 * uScale / max(-mv.z, 0.1), 1.0, 4.0) : 0.0;
					gl_Position = projectionMatrix * mv;
				}`,
			fragmentShader: /* glsl */ `
				varying float vA; varying vec3 vWP;
				uniform vec3 uParticleLight;
				${ATMO_PARS}
				void main() {
					vec2 d = gl_PointCoord - 0.5;
					float a = smoothstep(0.5, 0.15, length(d));
					if (a <= 0.0) discard;
					gl_FragColor = vec4(atmoApply(vec3(1.0, 0.98, 0.94) * uParticleLight, vWP), vA * a);
				}`,
			transparent: true,
			depthWrite: false,
		});
		this.dust = new Points(dg, this.dustMat);
		this.dust.frustumCulled = false;
		scene.add(this.dust);
	}

	resize() {
		const s = innerHeight / 2;
		(this.points.material as ShaderMaterial).uniforms.uScale!.value = s;
		this.ambientMat.uniforms.uScale!.value = s;
		this.dustMat.uniforms.uScale!.value = s;
	}

	private spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, look: Look, sizeMul = 1, lifeMul = 1) {
		const i = this.head;
		this.head = (this.head + 1) % MAX;
		this.pos[i * 3] = x;
		this.pos[i * 3 + 1] = y;
		this.pos[i * 3 + 2] = z;
		this.vel[i * 3] = vx;
		this.vel[i * 3 + 1] = vy;
		this.vel[i * 3 + 2] = vz;
		const l = look.life * lifeMul * (0.7 + Math.random() * 0.6);
		this.life[i] = l;
		this.maxLife[i] = l;
		this.drag[i] = look.drag;
		this.grav[i] = look.gravity;
		this.size[i] = look.size * sizeMul * (0.6 + Math.random() * 0.8);
		this.growth[i] = look.growth ?? 0.3;
		this.soft[i] = look.soft ?? 0;
		this.baseAlpha[i] = look.alpha;
		const v = 0.92 + Math.random() * 0.08;
		this.col[i * 4] = look.color.r * v;
		this.col[i * 4 + 1] = look.color.g * v;
		this.col[i * 4 + 2] = look.color.b * v;
		this.col[i * 4 + 3] = look.alpha;
	}

	private pickLook(w: Weights): Look {
		// random by weight → mixes looks naturally across borders
		let r = Math.random();
		for (let k = 0; k < 4; k++) {
			r -= w[k]!;
			if (r <= 0) return LOOKS[k]!;
		}
		return LOOKS[0]!;
	}

	/**
	 * Carve spray: thrown sideways from the edge toward the outside of the turn.
	 * p: render-space board position; right: board right vector; vel: board velocity.
	 */
	carve(dt: number, p: Vector3, vel: Vector3, right: Vector3, edge: number, vLat: number, speed: number, brake: number, w: Weights, more = 1) {
		const intensity = (speed * (Math.abs(edge) * 0.8 + 0.15) * (0.25 + Math.min(Math.abs(vLat), 6) * 0.35) + brake * speed * 2) * more;
		let rate = intensity * 22 * this.quality; // particles per second
		if (speed < 2) rate = 0;
		this.emitAcc += rate * dt;
		// outside of the turn: away from the edge the rider leans on
		const side = edge !== 0 ? -Math.sign(edge) : vLat > 0 ? 1 : -1;
		while (this.emitAcc >= 1) {
			this.emitAcc -= 1;
			const look = this.pickLook(w);
			const along = (Math.random() - 0.5) * 1.2;
			const fx = vel.x / Math.max(speed, 0.1);
			const fz = vel.z / Math.max(speed, 0.1);
			const out = (1.5 + Math.random() * 3.5) * (0.4 + Math.min(speed, 25) / 25);
			const sideX = right.x * side;
			const sideZ = right.z * side;
			this.spawn(
				p.x + fx * along + sideX * 0.15,
				p.y + 0.05,
				p.z + fz * along + sideZ * 0.15,
				vel.x * 0.55 + sideX * out + (Math.random() - 0.5),
				1.2 + Math.random() * 2.6 * (0.5 + Math.abs(edge)),
				vel.z * 0.55 + sideZ * out + (Math.random() - 0.5),
				look,
				Math.random() < 0.12 ? 2.6 : 1, // a few soft puffs among the fine spray
			);
		}
	}

	/**
	 * Rooster tail. Call every frame while riding (also with load 0, so the turn state resets).
	 * p: render-space board position; vel: board velocity; right: board right vector (heading × n);
	 * latAccel: signed lateral acceleration (sign = turn direction); powder: snow share of the biome.
	 */
	rooster(dt: number, p: Vector3, vel: Vector3, right: Vector3, latAccel: number, speed: number, powder: number) {
		const u = (this.points.material as ShaderMaterial).uniforms;
		u.uGlow!.value = R.glow;
		const target = R.enabled && speed > R.minSpeed && powder > 0.05 ? Math.abs(latAccel) / 9.81 : 0;
		this.load += (target - this.load) * (1 - Math.exp(-8 * dt));
		const amt = Math.min(1, Math.max(0, (this.load - R.threshold) / Math.max(R.full - R.threshold, 1e-3))) * powder;
		// the outside of the turn: centripetal acceleration points inside, i.e. right · −sign(latAccel)
		const out = Math.sign(latAccel) || 1;
		const ox = right.x * out;
		const oz = right.z * out;
		const fx = vel.x / Math.max(speed, 0.1);
		const fz = vel.z / Math.max(speed, 0.1);

		const emit = (n: number, boost: number) => {
			for (let k = 0; k < n; k++) {
				// from the tail half of the carving (inside) edge
				const back = 0.15 + Math.random() * 0.75;
				const x = p.x - fx * back - ox * 0.22;
				const z = p.z - fz * back - oz * 0.22;
				const r = Math.random();
				const look = r < 0.74 ? PLUME_GRAIN : r < 0.92 ? PLUME_CLUMP : PLUME_HAZE;
				// one launch value drives height and throw together, so the spray forms a sheet
				// (a fan from low and short to high and far) instead of a random cloud
				const e = Math.random();
				const up = R.height * boost * (0.35 + e * 0.75) * (look === PLUME_HAZE ? 0.3 : 1);
				const side = R.outward * (0.5 + e * 0.8);
				const carry = R.carry * (0.85 + Math.random() * 0.3);
				this.spawn(
					x,
					p.y + 0.08,
					z,
					vel.x * carry + ox * side + (Math.random() - 0.5) * 0.7,
					up,
					vel.z * carry + oz * side + (Math.random() - 0.5) * 0.7,
					look,
					1,
					0.8 + boost * 0.4,
				);
			}
		};

		if (amt > 0) {
			this.plumeAcc += R.rate * amt * this.quality * dt;
			const n = Math.floor(this.plumeAcc);
			this.plumeAcc -= n;
			emit(n, 0.55 + amt * 0.45);
		} else this.plumeAcc = 0;

		// flare on the turn exit: the edge lets go after a hard turn and dumps what it was holding
		this.peak = Math.max(this.peak, this.load);
		if (this.peak > R.full * 0.8 && this.load < this.peak * 0.6) {
			const f = Math.min(1, this.peak / R.full) * powder;
			emit(Math.floor(R.release * f * this.quality), 1.1);
			this.peak = 0;
		} else if (this.load < R.threshold * 0.5) this.peak = 0;
	}

	/**
	 * Someone else's turn: a low cloud off the tail to the outside of it. p, vel, right, latAccel as in rooster(); amount 0..1;
	 * who: what is left of a particle since their last frame.
	 */
	cloud(dt: number, p: Vector3, vel: Vector3, right: Vector3, latAccel: number, amount: number, who: { acc: number }) {
		const out = Math.sign(latAccel) || 1;
		for (who.acc += CLOUD_RATE * amount * this.quality * dt; who.acc >= 1; who.acc--) {
			const back = (0.2 + Math.random() * 0.8) / Math.max(Math.hypot(vel.x, vel.z), 0.1);
			const side = out * (0.8 + Math.random() * 2.2);
			this.spawn(
				p.x - vel.x * back + right.x * out * 0.2,
				p.y + 0.08,
				p.z - vel.z * back + right.z * out * 0.2,
				vel.x * 0.4 + right.x * side + (Math.random() - 0.5) * 0.6,
				1 + Math.random() * 3.4 * (0.4 + amount * 0.6),
				vel.z * 0.4 + right.z * side + (Math.random() - 0.5) * 0.6,
				Math.random() < 0.4 ? LOOKS[0]! : CLOUD_PUFF,
			);
		}
	}

	/** one spindrift puff (render space), snow or sand */
	drift(x: number, y: number, z: number, vx: number, vy: number, vz: number, sand: boolean) {
		this.spawn(x, y, z, vx, vy, vz, sand ? DRIFT_SAND : DRIFT_SNOW);
	}

	/** landing / wipeout burst */
	burst(p: Vector3, vel: Vector3, strength: number, w: Weights) {
		const n = Math.floor(Math.min(220, 30 + strength * 22) * this.quality);
		for (let i = 0; i < n; i++) {
			const look = this.pickLook(w);
			const a = Math.random() * Math.PI * 2;
			const r = (1 + Math.random() * 3) * (0.5 + strength * 0.1);
			this.spawn(
				p.x + Math.cos(a) * 0.4,
				p.y + 0.05,
				p.z + Math.sin(a) * 0.4,
				vel.x * 0.4 + Math.cos(a) * r,
				1 + Math.random() * (1.5 + strength * 0.35),
				vel.z * 0.4 + Math.sin(a) * r,
				look,
				1.3,
				1.3,
			);
		}
	}

	/**
	 * A falling body hits the snow: a sheet thrown on the way it goes, wide to both sides, with clumps and a haze that
	 * hangs. p: where the body hits (render space); fall: the way it's thrown (unit); strength, powder 0..1.
	 */
	slam(p: Vector3, vel: Vector3, fall: Vector3, strength: number, powder: number, w: Weights) {
		const n = Math.floor((50 + 330 * strength) * (1 + powder * 0.6) * this.quality);
		const snow = w[0] + w[1];
		for (let i = 0; i < n; i++) {
			const r = Math.random();
			const look = Math.random() > snow ? this.pickLook(w) : r < 0.6 ? PLUME_GRAIN : r < 0.92 - powder * 0.06 ? PLUME_CLUMP : PLUME_HAZE;
			// a fan about the way it's thrown, thinning out toward the back
			const a = (Math.random() + Math.random() - 1) * 2.2;
			const c = Math.cos(a);
			const s = Math.sin(a);
			const dx = fall.x * c - fall.z * s;
			const dz = fall.x * s + fall.z * c;
			const e = Math.random();
			const out = (0.8 + e * 3.2) * (0.5 + strength * 0.9);
			this.spawn(
				p.x + dx * 0.45 + (Math.random() - 0.5) * 0.5,
				p.y + 0.08,
				p.z + dz * 0.45 + (Math.random() - 0.5) * 0.5,
				vel.x * 0.95 + dx * out,
				(0.7 + e * 3.6) * (0.45 + strength * 0.8) * (1 + powder * 0.25) * (look === PLUME_HAZE ? 0.35 : 1),
				vel.z * 0.95 + dz * out,
				look,
				1 + powder * 0.25,
			);
		}
	}

	/** ambient amounts from biome weights; weather adds snowfall */
	setAmbient(w: Weights, snowfall: number, sandstorm: number) {
		const u = this.ambientMat.uniforms;
		u.uSnow!.value = Math.max(w[0] * 0.25, snowfall);
		u.uPollen!.value = w[2];
		u.uSand!.value = Math.max(w[3] * 0.35, sandstorm);
		u.uMotes!.value = w[1];
		u.uWind!.value.set(0.6 + sandstorm * 6, -1.1 - snowfall * 0.4, 0.3 + snowfall * 1.5);
	}

	/** the ice dust's strength (0 off): a ski area only */
	setDust(on: number) {
		this.dustMat.uniforms.uOn!.value = on;
		this.dust.visible = on > 0.001;
	}

	update(dt: number) {
		this.ambientMat.uniforms.uT!.value += dt;
		// keep the ambient field anchored to the world, not the camera
		this.ambientMat.uniforms.uWorldOff!.value.copy(origin).sub(this.carried);
		this.dustMat.uniforms.uT!.value += dt;
		this.dustMat.uniforms.uWorldOff!.value.copy(origin);
		const P = this.pos;
		const V = this.vel;
		for (let i = 0; i < MAX; i++) {
			if (this.life[i]! <= 0) continue;
			const l = (this.life[i]! -= dt);
			if (l <= 0) {
				this.col[i * 4 + 3] = 0;
				continue;
			}
			const d = Math.exp(-this.drag[i]! * dt);
			V[i * 3]! *= d;
			V[i * 3 + 1] = V[i * 3 + 1]! * d - this.grav[i]! * dt;
			V[i * 3 + 2]! *= d;
			P[i * 3]! += V[i * 3]! * dt;
			P[i * 3 + 1]! += V[i * 3 + 1]! * dt;
			P[i * 3 + 2]! += V[i * 3 + 2]! * dt;
			const t = 1 - l / this.maxLife[i]!;
			this.size[i]! *= 1 + this.growth[i]! * dt;
			this.col[i * 4 + 3] = this.baseAlpha[i]! * (1 - t * t) * Math.min(1, t * 12);
		}
		(this.geo.getAttribute('position') as BufferAttribute).needsUpdate = true;
		(this.geo.getAttribute('color') as BufferAttribute).needsUpdate = true;
		(this.geo.getAttribute('size') as BufferAttribute).needsUpdate = true;
		(this.geo.getAttribute('soft') as BufferAttribute).needsUpdate = true;
	}

	rebase(dx: number, dy: number, dz: number) {
		for (let i = 0; i < MAX; i++) {
			this.pos[i * 3]! -= dx;
			this.pos[i * 3 + 1]! -= dy;
			this.pos[i * 3 + 2]! -= dz;
		}
	}
}
