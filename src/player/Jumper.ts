import { type AnimationClip, type Bone, Group, MathUtils, type Mesh, type MeshStandardMaterial, type Object3D, Quaternion, type SkinnedMesh, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Jump } from '../game/Jump';
import { patchAtmosphere } from '../line/render/Atmosphere';
import { halfWidth } from '../world/Land';
import { F, LooseSki, Tumble } from './Tumble';

const RAD = Math.PI / 180;
const X = new Vector3(1, 0, 0);
const v1 = new Vector3();
const v2 = new Vector3();
const q1 = new Quaternion();

/** light round the figure's edge, and a soft fill so it reads against bright snow (Line's Rider.ts, RigModel.ts) */
const RIM_GLSL = /* glsl */ `
{
	vec3 V = normalize(uCamPos - vAtmoWorld);
	float rim = pow(1.0 - max(dot(normal, normalize((viewMatrix * vec4(V, 0.0)).xyz)), 0.0), 3.0);
	float toSun = max(dot(-V, uSunDir), 0.0);
	totalEmissiveRadiance += uSunFogColor * diffuseColor.rgb * rim * (0.35 + 1.2 * toSun * toSun) + diffuseColor.rgb * 0.12;
}`;

/** a rotation for every bone, and how far each ski's tip points out (rad) */
interface Key {
	turns: Map<Object3D, Quaternion>;
	v: number;
}

const CLIPS = ['sit', 'inrun', 'takeoff', 'flight', 'flight_open', 'telemark', 'land', 'ride', 'cheer', 'fall'] as const;

/** the boot's toe in the rest pose (left; resources/models/JUMPER.md) */
const TOE = new Vector3(0.152, 0, 0.204);
/** ° the line from the ankles to the head is above the skis, in `flight` and `flight_open` */
const LEAN = [26, 52] as const;
/** what flails in a fall: how far (rad), how fast (rad/s) */
const FLAIL = [
	['upperarml', 1, 8.3],
	['upperarmr', 1, 9.4],
	['lowerarml', 0.5, 11],
	['lowerarmr', 0.5, 10.1],
	['upperlegl', 0.45, 7.1],
	['upperlegr', 0.45, 8],
	['lowerlegl', 0.35, 9.2],
	['lowerlegr', 0.35, 7.7],
	['head', 0.25, 6.3],
] as const;
/** m the fallen body sinks into the snow */
const SINK = 0.02;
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
	private readonly feet: { foot: Bone; toe: Vector3; at: Vector3; ski: Group; loose: LooseSki | null; out: 1 | -1 }[];
	private readonly hips: Object3D;
	private readonly flails: { bone: Object3D; far: number; fast: number }[];
	private readonly skins: SkinnedMesh[] = [];
	/** the fall under way: what the snow, the sound and the camera go by */
	tumble: Tumble | null = null;
	/** the hips' place against the jump's point as the fall begins */
	private readonly thrown = new Vector3();
	private readonly keys = {} as Record<(typeof CLIPS)[number], Key>;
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

	constructor(
		char: Object3D,
		clips: AnimationClip[],
		ski: Object3D,
		private readonly random: () => number = Math.random,
	) {
		char.updateMatrixWorld(true);
		this.hips = char.getObjectByName('hips')!;
		this.feet = ([['l', 1], ['r', -1]] as const).map(([side, out]) => {
			const foot = char.getObjectByName(`foot${side}`) as Bone;
			const model = ski.clone();
			model.rotation.y = -Math.PI / 2;
			model.updateMatrixWorld(true);
			model.position.sub(model.getObjectByName('toe')!.getWorldPosition(new Vector3()));
			const holder = new Group().add(model);
			return { foot, toe: foot.worldToLocal(TOE.clone().setX(TOE.x * out)), at: new Vector3(), ski: holder, loose: null, out };
		});
		const clip = (name: string) => clips.find((c) => c.name === `jump_${name}`)!;
		for (const name of CLIPS) {
			const turns = new Map<Object3D, Quaternion>();
			for (const t of clip(name).tracks) {
				const [bone, what] = t.name.split('.') as [string, string];
				if (what === 'quaternion') turns.set(char.getObjectByName(bone)!, new Quaternion().fromArray(t.values));
			}
			this.keys[name] = { turns, v: name.startsWith('flight') ? 15 * RAD : 0 };
		}
		this.flails = FLAIL.map(([name, far, fast]) => ({ bone: char.getObjectByName(name)!, far, fast }));
		this.pose = copy(this.keys.sit);
		this.between = copy(this.keys.flight);

		this.stand.add(char, ...this.feet.map((f) => f.ski));
		this.stand.rotation.order = 'YXZ';
		this.stand.rotation.y = Math.PI;
		this.root.add(this.stand);
		this.root.traverse((o) => {
			const mesh = o as Mesh;
			if ((o as SkinnedMesh).isSkinnedMesh) this.skins.push(o as SkinnedMesh);
			if (!mesh.isMesh) return;
			mesh.castShadow = mesh.receiveShadow = true;
			patchAtmosphere(mesh.material as MeshStandardMaterial, (shader) => {
				shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${RIM_GLSL}`);
			}, 'jumper');
			mesh.frustumCulled = false;
		});
		this.legsDown();
	}

	/** the delivered `fall` holds its legs up for the skis on them: without skis they lie on the snow */
	private legsDown() {
		const { turns } = this.keys.fall;
		for (const [bone, q] of turns) bone.quaternion.copy(q);
		this.root.updateMatrixWorld(true);
		const floor = this.lowest(new Vector3(0, 1, 0)) + 0.1;
		for (const { foot } of this.feet) {
			const thigh = foot.parent!.parent!;
			const from = thigh.getWorldPosition(new Vector3());
			const leg = foot.getWorldPosition(new Vector3()).sub(from);
			const long = leg.length();
			const angle = Math.asin(MathUtils.clamp(leg.y / long, -1, 1)) - Math.asin(MathUtils.clamp((floor - from.y) / long, -1, 1));
			const axis = new Vector3(leg.z, 0, -leg.x).normalize();
			const parent = thigh.parent!.getWorldQuaternion(new Quaternion());
			const down = new Quaternion().setFromAxisAngle(axis, angle);
			turns.get(thigh)!.premultiply(parent.clone().invert().multiply(down).multiply(parent));
		}
	}

	reset() {
		blend(this.pose, this.keys.sit, 1);
		this.tilt = 0;
		this.tumble = null;
		for (const f of this.feet) {
			f.loose = null;
			this.stand.add(f.ski);
		}
	}

	/** `slope`: rad, downhill, of what's under the skis (in the air: of the flight) */
	update(dt: number, j: Jump, pos: Vector3, slope: number) {
		if (j.landing === 'fall') return this.fall(dt, j, pos, slope);
		const [to, rate, tilt] = this.target(j);
		blend(this.pose, to, 1 - Math.exp(-rate * dt));
		// on the snow the skis are flat at once
		this.tilt += (tilt - this.tilt) * (1 - Math.exp(-(j.phase === 'air' ? rate : 25) * dt));
		for (const [bone, q] of this.pose.turns) bone.quaternion.copy(q);
		this.root.position.copy(pos);
		const a = slope + this.tilt;
		this.stand.rotation.set(a, Math.PI, j.phase === 'air' || j.phase === 'slide' ? j.tilt * RAD : 0);
		this.stand.position.set(0, Math.cos(a), -Math.sin(a)).multiplyScalar(BINDING);
		this.root.updateMatrixWorld(true);
		this.step(j.phase === 'air');
	}

	/** a fall (Tumble.ts): the body turns about its hips and lies on its lowest point, or hops; the skis come off */
	private fall(dt: number, j: Jump, pos: Vector3, slope: number) {
		const kind = j.fallKind ?? 'late';
		if (!this.tumble) {
			this.root.updateMatrixWorld(true);
			this.hips.getWorldPosition(this.thrown).sub(this.root.position);
			this.tumble = new Tumble(kind, j.fallLasts, j.speed, this.stand.rotation.x - slope, this.stand.rotation.z, this.random);
		}
		const { tumble, keys: k } = this;
		const t = j.slideT;
		tumble.at(t);
		// head over heels: folded, thrown open once a turn; rolling: lying, after the legs gave way
		let to = k.fall;
		if (kind === 'forward' && tumble.u < 0.72) to = blend(blend(this.between, k.land, 1), k.cheer, 0.35 - 0.35 * Math.cos(tumble.roll));
		else if (kind === 'late' && t < 0.2) to = k.land;
		blend(this.pose, to, 1 - Math.exp(-(t < 0.2 ? 14 : 8) * dt));
		for (const [bone, q] of this.pose.turns) bone.quaternion.copy(q);
		this.flails.forEach(({ bone, far, fast }, i) => {
			const a = far * tumble.flail;
			v1.set(Math.sin(t * fast + i * 2.1), 0.4 * Math.sin(t * fast * 0.7 + i), Math.sin(t * fast * 0.83 + i * 1.3)).multiplyScalar(a);
			const angle = v1.length();
			if (angle > 1e-4) bone.quaternion.multiply(q1.setFromAxisAngle(v1.divideScalar(angle), angle));
		});

		// the jump goes to −Z
		this.root.position.copy(pos);
		this.stand.position.set(0, 0, 0);
		this.stand.quaternion.setFromAxisAngle(v1.set(0, 1, 0), Math.PI).multiply(q1.setFromAxisAngle(X, slope)).multiply(tumble.turn);
		this.root.updateMatrixWorld(true);
		const up = v2.set(0, Math.cos(slope), -Math.sin(slope));
		const lift = tumble.hop - SINK * tumble.u - (this.lowest(up) - pos.dot(up));
		// the hips come over the jump's point
		const { position } = this.stand;
		const hips = this.hips.getWorldPosition(position).sub(pos).dot(up);
		position.negate().addScaledVector(this.thrown, Math.exp(-5 * t));
		// tipped over, it comes down with the head in the snow: out of it quickly, not at once
		const rise = lift + (this.thrown.dot(up) - hips - lift) * Math.exp(-20 * t);
		position.addScaledVector(up, rise - position.dot(up));
		this.root.updateMatrixWorld(true);

		for (const f of this.feet) {
			if (!f.loose) {
				this.stand.worldToLocal(this.toe(f, f.at));
				f.ski.position.copy(f.at);
				f.ski.rotation.set(0, f.out * this.pose.v, 0);
				if (t < F.off[kind][f.out === tumble.side ? 0 : 1]!) continue;
				f.loose = this.release(f, j, slope);
			}
			// a loose ski is simulated in the world, and hangs in the root, which moves but doesn't turn
			f.loose.update(dt);
			f.ski.position.sub(pos);
		}
	}

	/** a ski comes off its boot: with the jumper's speed, thrown up and to its side */
	private release(f: Jumper['feet'][0], j: Jump, slope: number) {
		const { random } = this;
		f.ski.updateWorldMatrix(true, false);
		f.ski.matrixWorld.decompose(f.ski.position, f.ski.quaternion, f.ski.scale);
		this.root.add(f.ski);
		const first = f.out === this.tumble!.side;
		const speed = j.speed * (first ? 0.8 : 0.95);
		const up = (first ? 5 : 3.2) + random() * 1.5;
		// the jumper looks to −Z: their left is −X
		const v = new Vector3(-f.out * (1.8 + random() * 1.6), up * Math.cos(slope) - speed * Math.sin(slope), -up * Math.sin(slope) - speed * Math.cos(slope));
		const spin = new Vector3((first ? 7 : -5) - random() * 2, f.out * (2 + random() * 3), (random() - 0.5) * 3);
		// the first stays on the hill, the second slides on
		return new LooseSki(f.ski, j.hill, v, spin, first ? 1.1 : 0.62, (x) => halfWidth(j.hill, x));
	}

	/** how far the figure's lowest point is along `up`: every so many corners will do */
	private lowest(up: Vector3) {
		let low = Infinity;
		for (const skin of this.skins) {
			const n = skin.geometry.getAttribute('position').count;
			for (let i = 0; i < n; i += 19) low = Math.min(low, skin.getVertexPosition(i, v1).applyMatrix4(skin.matrixWorld).dot(up));
		}
		return low;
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
			f.ski.rotation.set(0, f.out * this.pose.v, 0);
		}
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

	/** the skis that came off */
	loose() {
		return this.feet.flatMap((f) => f.loose ?? []);
	}

	/** where the camera looks */
	center(out: Vector3) {
		return this.hips.getWorldPosition(out);
	}
}

const copy = (k: Key): Key => ({ turns: new Map([...k.turns].map(([n, q]) => [n, q.clone()])), v: k.v });

/** `cur` goes the part `t` of the way to `to` */
function blend(cur: Key, to: Key, t: number) {
	for (const [bone, q] of cur.turns) q.slerp(to.turns.get(bone)!, t);
	cur.v += (to.v - cur.v) * t;
	return cur;
}
