import { type AnimationClip, type Bone, Group, MathUtils, Matrix4, type Mesh, type MeshStandardMaterial, type Object3D, Quaternion, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Jump } from '../game/Jump';
import { patchAtmosphere } from '../line/render/Atmosphere';

const RAD = Math.PI / 180;
const v1 = new Vector3();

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
/** where the skis lie in `fall`: the ski model's position and rotation (JUMPER.md) */
const FALLEN = [
	[new Vector3(0.4472, 0.9132, -0.086), new Quaternion(-0.8788, -0.1815, 0.3124, 0.3118)],
	[new Vector3(-0.4135, 1.0721, -0.044), new Quaternion(-0.4764, -0.433, 0.7475, 0.1639)],
] as const;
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
	private readonly feet: { foot: Bone; toe: Vector3; at: Vector3; ski: Group; fallen: Matrix4; out: 1 | -1 }[];
	private readonly hips: Object3D;
	/** the hips' place in `fall` */
	private readonly lying: Vector3;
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

	constructor(char: Object3D, clips: AnimationClip[], ski: Object3D) {
		char.updateMatrixWorld(true);
		this.hips = char.getObjectByName('hips')!;
		this.feet = ([['l', 1], ['r', -1]] as const).map(([side, out], i) => {
			const foot = char.getObjectByName(`foot${side}`) as Bone;
			const model = ski.clone();
			model.rotation.y = -Math.PI / 2;
			model.updateMatrixWorld(true);
			model.position.sub(model.getObjectByName('toe')!.getWorldPosition(new Vector3()));
			model.updateMatrix();
			const fallen = new Matrix4().compose(...FALLEN[i]!, new Vector3(1, 1, 1)).multiply(model.matrix.clone().invert());
			const holder = new Group().add(model);
			return { foot, toe: foot.worldToLocal(TOE.clone().setX(TOE.x * out)), at: new Vector3(), ski: holder, fallen, out };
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
		this.lying = new Vector3().fromArray(clip('fall').tracks.find((t) => t.name === 'hips.position')!.values);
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
		const fall = j.landing === 'fall';
		const [to, rate, tilt] = this.target(j);
		// the fall is a cut: the skis turn over on the way
		blend(this.pose, to, fall ? 1 : 1 - Math.exp(-rate * dt));
		// on the snow the skis are flat at once
		this.tilt += (tilt - this.tilt) * (1 - Math.exp(-(j.phase === 'air' ? rate : 25) * dt));
		for (const [bone, q] of this.pose.turns) bone.quaternion.copy(q);
		this.root.position.copy(pos);
		const a = slope + this.tilt;
		this.stand.rotation.x = a;
		this.stand.position.set(0, Math.cos(a), -Math.sin(a)).multiplyScalar(fall ? BINDING - CLEAR : BINDING);
		if (fall) {
			this.hips.position.copy(this.lying);
			for (const f of this.feet) f.fallen.decompose(f.ski.position, f.ski.quaternion, f.ski.scale);
			return;
		}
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
