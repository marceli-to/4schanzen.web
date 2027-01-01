import { Color, CylinderGeometry, DoubleSide, Group, InstancedMesh, Matrix4, MeshStandardMaterial, PlaneGeometry, Quaternion, Vector2, Vector3 } from 'three';
import { mulberry32 } from '../line/core/noise';
import { patchAtmosphere } from '../line/render/Atmosphere';
import { loadSpectators, SPECTATOR_KINDS } from '../line/render/Spectators';
import type { Hill } from '../world/Hill';
import { ground, halfWidth } from '../world/Land';
import { AISLE, wayRound } from '../world/stands';

/** the crowd and the flags, after Line's Venue.ts: people in the stands and along the lower landing hill */

interface Fan {
	at: Vector3;
	yaw: number;
	phase: number;
	eager: number;
	kind: number;
	slot: number;
	size: number;
	jacket: Color;
	delay: number;
	cheer: number;
	hop: number;
	hopV: number;
}

const JACKETS = [0xd8442f, 0x2f6fb5, 0xf0b429, 0x2f8f6b, 0x7a4fa3, 0xe8e6e0, 0x2a2f3a, 0xe77c3c, 0x3fa7c4, 0xb83268];
const Y = new Vector3(0, 1, 0);
const HIDE = new Matrix4().makeScale(0, 0, 0);
const m = new Matrix4();
const q = new Quaternion();
const s = new Vector3();
const p = new Vector3();

export class Crowd {
	readonly group = new Group();
	private readonly fans: Fan[] = [];
	private idle: InstancedMesh[] = [];
	private cheering: InstancedMesh[] = [];
	private t = 0;
	private lasts = 0;

	/** `share` of the people: fewer on phones */
	constructor(hill: Hill, share: number) {
		const rnd = mulberry32(77);
		const counts = SPECTATOR_KINDS.map(() => 0);
		const add = (at: Vector3, yaw: number) => {
			const r = rnd();
			const kind = r < 0.31 ? 0 : r < 0.62 ? 1 : r < 0.9 ? 2 : 3;
			this.fans.push({
				at, yaw: yaw + (rnd() - 0.5) * 0.4, phase: rnd() * 100, eager: 0.4 + rnd() * 0.6, kind, slot: counts[kind]!++, size: 0.94 + rnd() * 0.12,
				jacket: new Color(JACKETS[Math.floor(rnd() * JACKETS.length)]!), delay: 0, cheer: 0, hop: 0, hopV: 0,
			});
		};
		// towards the hill, up to the jumper
		const facing = (x: number, side: number) => Math.atan2(-side, Math.max(12, x - hill.K.x + 30));
		const way = wayRound(hill);
		for (let s = 1; s < way.length - 1; s += 0.75) {
			if (s > AISLE.every / 2 && Math.abs(s - Math.round(s / AISLE.every) * AISLE.every) < AISLE.wide / 2 + 0.4) continue;
			for (let row = 0; row < way.rows(s); row++) {
				// in loose groups, with gaps
				if (rnd() > share * (0.55 + 0.3 * Math.sin(s * 0.31 + row * 0.5) * Math.sin(s * 0.083))) continue;
				const p = way.seat(s + rnd() * 0.3, row);
				add(new Vector3(p.side, p.y, -p.x), facing(p.x, p.side));
			}
		}
		// and some beside the landing hill
		if (hill.site.lined) for (const side of [-1, 1])
			for (let x = hill.K.x - 12; x < hill.L.x + 10; x += 0.85) {
				if (Math.sin(x * 0.23 + side) > 0.35) continue;
				for (let row = 0; row < 3; row++) {
					if (rnd() > share * 0.7) continue;
					const at = side * (halfWidth(hill, x) + 3.4 + row * 1.15 + rnd() * 0.4);
					add(new Vector3(at, ground(hill, x, at), -x), facing(x, at));
				}
			}
		this.flags(hill);
		void loadSpectators(import.meta.env.BASE_URL + 'models/').then((people) => {
			if (!people) return;
			const mesh = (kind: number, pose: 'idle' | 'cheer') => {
				const im = new InstancedMesh(people.kinds[kind]![pose], people.mat, counts[kind]!);
				for (const f of this.fans) if (f.kind === kind) im.setColorAt(f.slot, f.jacket);
				im.castShadow = im.receiveShadow = true;
				im.frustumCulled = false;
				this.group.add(im);
				return im;
			};
			this.idle = counts.map((_, k) => mesh(k, 'idle'));
			this.cheering = counts.map((_, k) => mesh(k, 'cheer'));
			this.place();
		});
	}

	/** the wind at the flags (m/s): across the hill and up it, in the world's x and z */
	readonly wind = { value: new Vector2() };

	private flags(hill: Hill) {
		const spots: [number, number, number][] = [];
		if (hill.site.lined) for (const side of [-1, 1]) for (let x = hill.K.x - 40; x < hill.L.x + 10; x += 14) {
			const at = side * (halfWidth(hill, x) + 1.6);
			spots.push([x, at, ground(hill, x, at) - 0.1]);
		}
		// and all round the top of the stadium
		const way = wayRound(hill);
		for (let s = 4; s < way.length; s += 12) {
			const p = way.at(s, way.rows(s) * way.row.deep - 0.1);
			spots.push([p.x, p.side, p.y + way.row.first + (way.rows(s) - 1) * way.row.rise]);
		}
		const flag = new PlaneGeometry(0.62, 2.1, 5, 8).translate(0.31, 2.2, 0);
		const pole = new CylinderGeometry(0.025, 0.035, 3.4, 5).translate(0, 1.7, 0);
		const cloth = patchAtmosphere(new MeshStandardMaterial({ roughness: 0.8, side: DoubleSide, flatShading: true }), (shader) => {
			shader.uniforms.uFlagWind = this.wind;
			shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; uniform vec2 uFlagWind;').replace(
				'#include <begin_vertex>',
				/* glsl */ `#include <begin_vertex>
				{
					vec2 ip = instanceMatrix[3].xz;
					float fx = transformed.x / 0.62;
					float ph = uTime * 3.1 + ip.x * 0.37 + ip.y * 0.21 - transformed.x * 5.0 + transformed.y * 0.8;
					transformed.z += (sin(ph) * 0.11 + sin(ph * 2.3 + 1.7) * 0.04) * fx * (0.35 + 0.65 * min(1.0, length(uFlagWind) / 2.0));
					transformed.x -= abs(sin(ph)) * 0.04 * fx;
					// round the pole into the wind, a little restless; in no wind it hangs back to the pole
					float strong = length(uFlagWind);
					vec2 way = strong > 0.01 ? uFlagWind / strong : vec2(1.0, 0.0);
					float rest = 0.18 * sin(uTime * 0.9 + ip.x * 0.5 + ip.y * 0.3);
					way = vec2(way.x - way.y * rest, way.y + way.x * rest);
					transformed.x *= 0.45 + 0.55 * smoothstep(0.0, 1.2, strong);
					transformed.xz = vec2(way.x * transformed.x - way.y * transformed.z, way.y * transformed.x + way.x * transformed.z);
				}`,
			);
		}, 'flag');
		const flags = new InstancedMesh(flag, cloth, spots.length);
		const poles = new InstancedMesh(pole, patchAtmosphere(new MeshStandardMaterial({ color: 0x2b2d36, roughness: 0.6 }), undefined, 'plain'), spots.length);
		const colors = [0xf2f2ee, 0x3b6fae, 0xd8342a].map((c) => new Color(c));
		spots.forEach(([x, side, y], i) => {
			m.compose(p.set(side, y, -x), q.identity(), s.setScalar(1));
			flags.setMatrixAt(i, m);
			poles.setMatrixAt(i, m);
			flags.setColorAt(i, colors[i % 3]!);
		});
		for (const im of [flags, poles]) {
			// the cloth turns in the shader only: its shadow wouldn't
			im.castShadow = im === poles;
			im.frustumCulled = false;
			this.group.add(im);
		}
	}

	/** a landing at z: the nearer and the better (0..1), the more of them hop */
	cheer(z: number, strength: number) {
		for (const f of this.fans) {
			const v = strength * Math.exp(-Math.abs(f.at.z - z) / 90) * f.eager;
			if (v < 0.12) continue;
			f.delay = Math.random() * 0.5 * (1 - v);
			f.hopV = 1.6 + v * 1.8 + Math.random() * 0.6;
			f.cheer = 1.6 + 3.4 * v + Math.random();
		}
		this.lasts = 3.4 * strength;
	}

	update(dt: number) {
		this.t += dt;
		this.lasts = Math.max(0, this.lasts - dt);
		for (const f of this.fans) {
			if (f.delay > 0) {
				f.delay -= dt;
				continue;
			}
			f.cheer = Math.max(0, f.cheer - dt);
			if (f.hop <= 0 && f.hopV <= 0) continue;
			f.hopV -= 9.8 * dt;
			f.hop += f.hopV * dt;
			if (f.hop > 0) continue;
			f.hop = 0;
			f.hopV = this.lasts > 0.3 && Math.random() < 0.8 * f.eager ? 1.4 + Math.random() * 1.2 : 0;
		}
		this.place();
	}

	private place() {
		if (!this.idle.length) return;
		for (const f of this.fans) {
			q.setFromAxisAngle(Y, f.yaw + Math.sin(this.t * 0.4 + f.phase) * 0.25);
			m.compose(p.copy(f.at).setY(f.at.y + f.hop), q, s.setScalar(f.size));
			const up = f.cheer > 0 && f.delay <= 0;
			this.idle[f.kind]!.setMatrixAt(f.slot, up ? HIDE : m);
			this.cheering[f.kind]!.setMatrixAt(f.slot, up ? m : HIDE);
		}
		for (const im of [...this.idle, ...this.cheering]) im.instanceMatrix.needsUpdate = true;
	}
}
