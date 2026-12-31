import { type AnimationClip, type Bone, Group, MathUtils, Matrix4, type Mesh, type MeshStandardMaterial, type Object3D, Quaternion, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Jump } from '../game/Jump';
import { patchAtmosphere } from '../line/render/Atmosphere';
import { type Pose, POSES } from './poses';

const RAD = Math.PI / 180;
const X = new Vector3(1, 0, 0);
const Z = new Vector3(0, 0, 1);
const q1 = new Quaternion();
const q2 = new Quaternion();
const m1 = new Matrix4();
const v1 = new Vector3();

/** light round the figure's edge, and a soft fill so it reads against bright snow (Line's Rider.ts, RigModel.ts) */
const RIM_GLSL = /* glsl */ `
{
	vec3 V = normalize(uCamPos - vAtmoWorld);
	float rim = pow(1.0 - max(dot(normal, normalize((viewMatrix * vec4(V, 0.0)).xyz)), 0.0), 3.0);
	float toSun = max(dot(-V, uSunDir), 0.0);
	totalEmissiveRadiance += uSunFogColor * diffuseColor.rgb * rim * (0.35 + 1.2 * toSun * toSun) + diffuseColor.rgb * 0.12;
}`;

interface Rest {
	bone: Bone;
	local: Quaternion;
	/** the parent's rest rotation in the character's frame */
	parentQ: Quaternion;
}

/** a rotation for every bone, and how far each ski's tip points out (rad) */
interface Key {
	turns: Map<string, Quaternion>;
	v: number;
}

const CLIPS = ['sit', 'inrun', 'takeoff', 'flight', 'flight_open', 'telemark', 'land', 'cheer'] as const;
type KeyName = (typeof CLIPS)[number] | keyof typeof POSES;

/** the boot's toe in the rest pose (left; resources/models/JUMPER.md) */
const TOE = new Vector3(0.152, 0, 0.204);
/** ° the line from the ankles to the head is above the skis, in `flight` and `flight_open` */
const LEAN = [26, 52] as const;
/** m the skis' base is over the snow */
const CLEAR = 0.015;
/** m the skis' toe pieces are over the snow: the poses' origin */
const BINDING = 0.028 + CLEAR;

/**
 * The jumper: the model's held key poses, blended. The poses' origin is the middle between the two toe pieces, with
 * the skis level; `stand` tilts all of it along the hill or the flight, and turns +Z to −Z, the way the jump goes.
 */
export class Jumper {
	readonly root = new Group();
	private readonly stand = new Group();
	private readonly feet: { foot: Bone; toe: Vector3; at: Vector3; ski: Group; out: 1 | -1 }[];
	private readonly rest = new Map<string, Rest>();
	private readonly hips: Bone;
	private readonly keys = {} as Record<KeyName, Key>;
	private readonly pose: Key;
	private readonly between: Key;
	/** rad, the skis' tips down against the way they go */
	private tilt = 0;

	static async load() {
		const loader = new GLTFLoader();
		const base = import.meta.env.BASE_URL + 'models/';
		const [figure, ski] = await Promise.all([loader.loadAsync(base + 'character-jumper.glb'), loader.loadAsync(base + 'prop-jump-ski.glb')]);
		return new Jumper(figure.scene, figure.animations, ski.scene);
	}

	constructor(char: Object3D, clips: AnimationClip[], ski: Object3D) {
		char.updateMatrixWorld(true);
		const inv = new Matrix4().copy(char.matrixWorld).invert();
		char.traverse((o) => {
			const bone = o as Bone;
			if (!bone.isBone) return;
			const parentQ = new Quaternion();
			m1.multiplyMatrices(inv, bone.parent!.matrixWorld).decompose(new Vector3(), parentQ, new Vector3());
			this.rest.set(norm(bone.name), { bone, local: bone.quaternion.clone(), parentQ });
		});
		this.hips = this.bone('hips').bone;
		this.feet = ([['l', 1], ['r', -1]] as const).map(([side, out]) => {
			const { bone: foot } = this.bone(`foot.${side}`);
			const model = ski.clone();
			model.rotation.y = -Math.PI / 2;
			model.updateMatrixWorld(true);
			model.position.sub(model.getObjectByName('toe')!.getWorldPosition(new Vector3()));
			const holder = new Group().add(model);
			return { foot, toe: foot.worldToLocal(TOE.clone().setX(TOE.x * out)), at: new Vector3(), ski: holder, out };
		});
		for (const name of CLIPS) this.keys[name] = this.fromClip(clips.find((c) => c.name === `jump_${name}`)!, name.startsWith('flight') ? 15 : 0);
		this.keys.ride = this.fromNumbers(POSES.ride, 0);
		this.keys.fall = this.fromNumbers(POSES.fall, 25);
		this.pose = copy(this.keys.sit);
		this.between = copy(this.keys.flight);

		this.stand.add(char, ...this.feet.map((f) => f.ski));
		this.stand.rotation.order = 'YXZ';
		this.stand.rotation.y = Math.PI;
		this.root.add(this.stand);
		this.root.traverse((o) => {
			const mesh = o as Mesh;
			if (!mesh.isMesh) return;
			mesh.castShadow = mesh.receiveShadow = true;
			patchAtmosphere(mesh.material as MeshStandardMaterial, (shader) => {
				shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${RIM_GLSL}`);
			}, 'jumper');
			mesh.frustumCulled = false;
		});
	}

	reset() {
		blend(this.pose, this.keys.sit, 1);
		this.tilt = 0;
	}

	/** `slope`: rad, downhill, of what's under the skis (in the air: of the flight) */
	update(dt: number, j: Jump, pos: Vector3, slope: number) {
		const [to, rate, tilt] = this.target(j);
		blend(this.pose, to, 1 - Math.exp(-rate * dt));
		// on the snow the skis are flat at once
		this.tilt += (tilt - this.tilt) * (1 - Math.exp(-(j.phase === 'air' ? rate : 25) * dt));
		for (const [name, q] of this.pose.turns) this.rest.get(name)!.bone.quaternion.copy(q);
		this.root.position.copy(pos);
		const a = slope + this.tilt;
		this.stand.rotation.x = a;
		this.stand.position.set(0, Math.cos(a), -Math.sin(a)).multiplyScalar(BINDING);
		this.root.updateMatrixWorld(true);
		this.step(j.phase === 'air');
	}

	/** the pose to go to, how fast (1/s), and the skis' tips down against the way they go (rad) */
	private target(j: Jump): [Key, number, number] {
		const k = this.keys;
		if (j.phase === 'bar') return [k.sit, 8, 0];
		if (j.phase === 'inrun') return j.popT >= 0 ? [k.takeoff, 11, 0] : [k.inrun, 5, 0];
		if (j.phase === 'air') {
			if (j.landT >= 0) return [k.telemark, 9, -j.descent * 0.25];
			if (j.airTime < 0.12) return [k.takeoff, 12, 0];
			const open = MathUtils.clamp((j.attack - 40) / 30, 0, 1);
			blend(blend(this.between, k.flight, 1), k.flight_open, open);
			// the body shows the attack angle, 10° steeper so it reads from behind; the skis follow from the pose
			return [this.between, 9, (MathUtils.lerp(...LEAN, open) - j.attack - 10) * RAD];
		}
		if (j.landing === 'fall') return [k.fall, 7, 0];
		if (j.phase === 'done') return [k.cheer, 4, 0];
		if (j.slideT < 1.3) return [j.landing === 'telemark' ? k.telemark : k.land, 14, 0];
		return [k.ride, 4, 0];
	}

	/** a blend moves the boots: the hips go where the toes' middle is the origin again, and each ski under its boot */
	private step(air: boolean) {
		const [l, r] = this.feet as [Jumper['feet'][0], Jumper['feet'][0]];
		for (const f of this.feet) this.stand.worldToLocal(this.toe(f, f.at));
		const mid = v1.addVectors(l.at, r.at).multiplyScalar(0.5);
		// the hips' parents don't turn or scale
		this.hips.position.sub(mid);
		for (const f of this.feet) {
			f.at.sub(mid);
			// on the snow both skis lie on it; in the air each hangs on its boot
			f.ski.position.set(f.at.x, air ? f.at.y : 0, f.at.z);
			f.ski.rotation.y = f.out * this.pose.v;
		}
	}

	private fromClip(clip: AnimationClip, v: number): Key {
		const turns = new Map<string, Quaternion>();
		for (const t of clip.tracks) if (t.name.endsWith('.quaternion')) turns.set(norm(t.name.slice(0, -'.quaternion'.length)), new Quaternion().fromArray(t.values));
		return { turns, v: v * RAD };
	}

	private fromNumbers(p: Pose, v: number): Key {
		const turns = new Map([...this.rest].map(([name, r]) => [name, r.local.clone()]));
		/** rotates a bone by `d` (the character's axes) from its rest pose */
		const rotate = (name: string, d: Quaternion) => {
			const r = this.bone(name);
			turns.get(norm(name))!.copy(r.parentQ).invert().multiply(d).multiply(r.parentQ).multiply(r.local);
		};
		/** about the character's right axis (+ forward), then out to the side */
		const turn = (name: string, deg: number, side = 0) => rotate(name, q1.setFromAxisAngle(X, deg * RAD).premultiply(q2.setFromAxisAngle(Z, side * RAD)));
		turn('hips', p.pitch);
		turn('spine', p.spine);
		turn('chest', p.chest);
		turn('head', -p.head);
		for (const [i, side] of ['l', 'r'].entries()) {
			const s = i ? -1 : 1;
			const [thigh, knee, heel] = p.legs[i]!;
			turn(`upperleg.${side}`, -thigh, s * p.spread);
			turn(`lowerleg.${side}`, knee);
			turn(`foot.${side}`, heel - (p.pitch - thigh + knee));
			// from the T-pose: down, less how far out, then forward or back
			rotate(`upperarm.${side}`, q1.setFromAxisAngle(X, -p.armFwd * RAD).multiply(q2.setFromAxisAngle(Z, -s * (90 - p.armOut) * RAD)));
		}
		return { turns, v: v * RAD };
	}

	private bone(name: string) {
		const r = this.rest.get(norm(name));
		if (!r) throw new Error(`no bone ${name}`);
		return r;
	}

	/** where a boot's toe is in the world */
	private toe(f: Jumper['feet'][0], out: Vector3) {
		return f.foot.localToWorld(out.copy(f.toe));
	}

	/** m each boot's toe is off its ski's toe piece */
	gaps() {
		this.root.updateMatrixWorld(true);
		return this.feet.map((f) => this.toe(f, new Vector3()).distanceTo(f.ski.getWorldPosition(new Vector3())));
	}

	/** where the camera looks */
	center(out: Vector3) {
		return this.hips.getWorldPosition(out);
	}
}

const norm = (s: string) => s.replace(/[.\s_]/g, '').toLowerCase();

const copy = (k: Key): Key => ({ turns: new Map([...k.turns].map(([n, q]) => [n, q.clone()])), v: k.v });

/** `cur` goes the part `t` of the way to `to` */
function blend(cur: Key, to: Key, t: number) {
	for (const [name, q] of cur.turns) q.slerp(to.turns.get(name)!, t);
	cur.v += (to.v - cur.v) * t;
	return cur;
}
