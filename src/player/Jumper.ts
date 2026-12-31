import { type Bone, Group, Matrix4, type Mesh, type MeshStandardMaterial, type Object3D, Quaternion, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Jump } from '../game/Jump';
import { patchAtmosphere } from '../line/render/Atmosphere';
import { ease, POSES, type Pose } from './poses';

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

/** jumping skis are far longer than the stand-in's alpine ones: 1.70 m drawn as 2.50 */
const SKI_SCALE = new Vector3(2.5 / 1.7, 1, 1.35);
/** m the ankle is over the sole; the boot's middle ahead of the ankle */
const ANKLE = 0.13;
const BOOT_FWD = 0.079;

/**
 * Line's skier as a stand-in: posed from numbers, without poles. The rig handling (rest pose, rotations about the
 * character's axes) is Line's RigModel. The character faces +Z with its left at +X; `body` turns it to −Z, the way
 * the jump goes.
 */
export class Jumper {
	readonly root = new Group();
	private readonly body = new Group();
	private readonly skis: Record<'l' | 'r', Group>;
	private readonly rest = new Map<string, Rest>();
	private readonly hips: Rest;
	private readonly pose: Pose = { ...POSES.bar };

	static async load() {
		const loader = new GLTFLoader();
		const base = import.meta.env.BASE_URL + 'models/';
		const [figure, ski] = await Promise.all([loader.loadAsync(base + 'character-skier.glb'), loader.loadAsync(base + 'prop-ski.glb')]);
		return new Jumper(figure.scene, ski.scene);
	}

	private constructor(char: Object3D, ski: Object3D) {
		this.body.add(char);
		this.body.rotation.y = Math.PI;
		char.updateMatrixWorld(true);
		const inv = new Matrix4().copy(char.matrixWorld).invert();
		char.traverse((o) => {
			const bone = o as Bone;
			if (!bone.isBone) return;
			const parentQ = new Quaternion();
			m1.multiplyMatrices(inv, bone.parent!.matrixWorld).decompose(new Vector3(), parentQ, new Vector3());
			this.rest.set(norm(bone.name), { bone, local: bone.quaternion.clone(), parentQ });
		});
		this.hips = this.bone('hips');
		const holder = () => {
			const g = new Group();
			const model = ski.clone();
			model.rotation.y = Math.PI / 2;
			model.scale.copy(SKI_SCALE);
			// the boot a little behind the middle
			model.position.z = -0.2;
			g.add(model);
			return g;
		};
		this.skis = { l: holder(), r: holder() };
		this.root.add(this.body, this.skis.l, this.skis.r);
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
		Object.assign(this.pose, POSES.bar);
	}

	/** `slope`: rad, downhill, of what's under the skis (in the air: of the flight) */
	update(dt: number, j: Jump, pos: Vector3, slope: number) {
		const [to, rate] = this.target(j);
		ease(this.pose, to, rate, dt);
		this.apply();
		this.root.position.copy(pos);
		// the ground tilts the figure; in the air the pitches are against the horizon
		const tilt = j.phase === 'air' ? 0 : j.landing === 'fall' ? slope : slope * (j.phase === 'slide' || j.phase === 'done' ? 0.5 : 1);
		this.body.rotation.set(0, Math.PI, 0);
		this.body.rotateX(tilt + this.pose.pitch * RAD);
		this.placeFeet(j.phase === 'air' ? 0 : slope, j.phase !== 'air' && j.landing !== 'fall');
	}

	private target(j: Jump): [Pose, number] {
		if (j.phase === 'bar') return [POSES.bar, 8];
		if (j.phase === 'inrun') return j.popT >= 0 ? [POSES.takeoff, 11] : [POSES.inrun, 5];
		if (j.phase === 'air') {
			const descent = j.descent / RAD;
			// the body against the horizon: its angle to the airflow, less the flow's own
			const pitch = 90 - (j.attack - descent) - 10;
			if (j.landT >= 0) return [{ ...POSES.telemark, pitch: 12, skiUp: -descent * 0.75 }, 9];
			if (j.airTime < 0.12) return [{ ...POSES.takeoff, pitch: 90 - j.attack }, 12];
			return [{ ...POSES.flight, pitch, skiUp: Math.min(24, j.attack * 0.7) - descent, spine: 4 + Math.max(0, j.attack - 40) * 0.4 }, 9];
		}
		if (j.landing === 'fall') return [POSES.fall, 7];
		if (j.phase === 'done') return [POSES.cheer, 4];
		if (j.slideT < 1.3) return [j.landing === 'telemark' ? POSES.telemark : POSES.twoFeet, 14];
		return [POSES.ride, 4];
	}

	private apply() {
		const p = this.pose;
		this.turn('spine', p.spine);
		this.turn('chest', p.chest);
		this.turn('head', -p.head);
		for (const [side, s, thigh, knee] of [['l', 1, p.thighL, p.kneeL], ['r', -1, p.thighR, p.kneeR]] as const) {
			this.turn(`upperleg.${side}`, -thigh, s * p.spread);
			this.turn(`lowerleg.${side}`, knee);
			// from the T-pose: down, less how far out, then forward or back
			this.rotate(`upperarm.${side}`, q1.setFromAxisAngle(X, -p.armFwd * RAD).multiply(q2.setFromAxisAngle(Z, -s * (90 - p.armOut) * RAD)));
		}
	}

	/** the feet on the ground, a ski under each */
	private placeFeet(slope: number, grounded: boolean) {
		this.body.position.set(0, 0, 0);
		const p = this.pose;
		const feet = (['l', 'r'] as const).map((side) => {
			const foot = this.bone(`foot.${side}`);
			// flat on its ski when standing; in the air the heel comes up, the ankle bent forward
			const shin = (side === 'l' ? p.kneeL - p.thighL : p.kneeR - p.thighR) + p.pitch;
			this.turn(`foot.${side}`, grounded ? -Math.max(-20, Math.min(45, shin)) : -22);
			return foot;
		});
		this.root.updateMatrixWorld(true);
		const at = feet.map((f) => this.root.worldToLocal(f.bone.getWorldPosition(new Vector3())));
		const low = Math.min(at[0]!.y, at[1]!.y);
		const mid = (at[0]!.z + at[1]!.z) / 2;
		this.body.position.set(0, ANKLE + 0.04 - low, -mid);
		for (const [i, side] of (['l', 'r'] as const).entries()) {
			const ski = this.skis[side];
			const f = at[i]!;
			const z = f.z - mid;
			// on the snow the skis stay on it, along the slope; in the air they hang on the boots' toes
			ski.position.set(f.x, grounded ? z * Math.tan(slope) : f.y - low + 0.02, z - BOOT_FWD);
			ski.rotation.set(0, 0, 0);
			ski.rotateX(grounded ? -slope : p.skiUp * RAD);
			ski.rotateY((side === 'l' ? 1 : -1) * p.v * RAD);
		}
	}

	private bone(name: string) {
		const r = this.rest.get(norm(name));
		if (!r) throw new Error(`no bone ${name}`);
		return r;
	}

	/** about the character's right axis (+ forward), then out to the side */
	private turn(name: string, deg: number, side = 0) {
		q1.setFromAxisAngle(X, deg * RAD);
		if (side) q1.premultiply(q2.setFromAxisAngle(Z, side * RAD));
		this.rotate(name, q1);
	}

	/** rotates a bone by `d` (the character's axes) from its rest pose */
	private rotate(name: string, d: Quaternion) {
		const r = this.bone(name);
		r.bone.quaternion.copy(r.parentQ).invert().multiply(d).multiply(r.parentQ).multiply(r.local);
	}

	/** where the camera looks */
	center(out: Vector3) {
		return this.hips.bone.getWorldPosition(out ?? v1);
	}
}

const norm = (s: string) => s.replace(/[.\s_]/g, '').toLowerCase();
