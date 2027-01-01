import { type PerspectiveCamera, type Scene, Vector2, Vector3, type WebGLRenderer } from 'three';
import { render as R } from '../line/config';
import { atmo } from '../line/render/Atmosphere';
import { View } from '../line/render/CulledMesh';
import { blendPalette, createPalette, TIME_PRESETS, type TimePreset } from '../line/render/Grading';
import { origin } from '../line/render/Origin';
import { Particles } from '../line/render/Particles';
import { Post } from '../line/render/Post';
import { Sky } from '../line/render/Sky';
import { TrailMap } from '../line/render/TrailMap';
import type { Weights } from '../line/world/Biomes';
import type { Jump } from '../game/Jump';
import type { Tumble } from '../player/Tumble';
import type { Hill } from '../world/Hill';
import { Crowd } from './Crowd';
import { Floodlights } from './Floodlights';
import { Forest } from './Forest';
import { buildHill } from './HillView';
import { buildLand } from './Land';
import { buildNets } from './Nets';
import { buildSchattenberg } from './Schattenberg';
import { buildVikersund } from './Vikersund';

const SNOW: Weights = [1, 0, 0, 0];
const RIGHT = new Vector3(1, 0, 0);
const v = new Vector2();
const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches;

/** everything round the jumper: Line's sky, light, snow, trees, people and picture, on our hill */
export class World {
	private readonly palette = createPalette();
	private readonly view = new View();
	private readonly sky: Sky;
	private readonly forest: Forest;
	private readonly crowd: Crowd;
	private readonly particles: Particles;
	private readonly floodlights: Floodlights;
	private readonly trails: TrailMap;
	private readonly post: Post;
	private readonly vel = new Vector3();
	private readonly stamped = new Vector3();
	private readonly air = new Vector2();
	private landed = false;

	constructor(private readonly renderer: WebGLRenderer, scene: Scene, private readonly camera: PerspectiveCamera, private readonly hill: Hill, phone: boolean, time: string | null) {
		origin.set(0, hill.spec.altitude, 0);
		atmo.uOrigin.value.copy(origin);
		if (phone) R.shadowSize = 1024;
		this.sky = new Sky(scene);
		this.floodlights = new Floodlights(hill, phone);
		scene.add(this.floodlights.group);
		this.setTime(time);
		this.forest = new Forest(hill, phone ? 'medium' : 'high');
		this.crowd = new Crowd(hill, phone ? 0.5 : 1);
		if (hill.site.lined) void buildNets(hill).then((g) => scene.add(g));
		scene.add(buildLand(hill), buildHill(hill), hill.site.onGround ? buildVikersund(hill) : buildSchattenberg(hill), this.forest.group, this.crowd.group);
		this.particles = new Particles(scene);
		this.particles.quality = phone ? 0.6 : 1;
		// enough flakes to see the wind by
		this.particles.setAmbient(SNOW, 0.6, 0);
		this.particles.setDust(0.6);
		this.trails = new TrailMap(renderer);
		this.post = new Post(renderer, scene, camera);
		this.post.composer.multisampling = phone ? 2 : 4;
	}

	/** the light: one of Line's; anything else is the morning's */
	setTime(time: string | null) {
		const at = TIME_PRESETS.includes(time as TimePreset) ? (time as TimePreset) : 'morning';
		blendPalette(this.palette, at, at, 0, SNOW, false, true);
		// the landing hill mostly in the sun
		this.palette.clouds *= 0.7;
		this.palette.cloudShade *= 0.35;
		const night = at === 'night';
		if (night) {
			// Line's night has fog in the low places: here it would hide the landing. As thin as in the other lights
			this.palette.heightFog = 0;
			this.palette.fogDensity *= 0.35;
		}
		this.sky.apply(this.palette);
		this.floodlights.on = night;
	}

	resize(w: number, h: number) {
		this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
		this.post.setSize(w, h);
		this.particles.resize();
	}

	reset() {
		this.landed = false;
		this.trails.clear();
	}

	/** once the jumper and the camera are in place; `pos`: the jumper's feet, `slope`: rad, downhill, of their way */
	render(dt: number, j: Jump, pos: Vector3, slope: number, tumble: Tumble | null) {
		const { camera } = this;
		this.sky.follow(camera.position, pos);
		this.view.look(camera, origin);
		this.view.light(this.sky.sun.target.position, this.sky.sunDir, R.shadowRange, true, origin);
		atmo.uCamPos.value.copy(camera.position);
		atmo.uFogBaseY.value = pos.y - 40;
		atmo.uTime.value += dt;
		this.forest.update(camera, this.view);
		this.snow(dt, j, pos, slope, tumble);
		// flags and snowflakes go with the wind on the jumper's way, not at once
		const { along, side } = j.ahead(0.5);
		this.air.lerp(v.set(side, along), 1 - Math.exp(-5 * dt));
		this.crowd.wind.value.copy(this.air);
		this.particles.carried.x += this.air.x * 2 * dt;
		this.particles.carried.y += this.air.y * 1.3 * dt;
		this.particles.carried.z += this.air.y * 2 * dt;
		this.crowd.update(dt);
		this.particles.update(dt);
		this.trails.update(dt, pos.x, pos.z);
		this.post.apply(this.palette, CALM ? 0 : Math.min(1, Math.max(0, (j.speed - 18) / 14)) * 0.5);
		this.post.render(dt);
	}

	/** what the skis do to the snow */
	private snow(dt: number, j: Jump, pos: Vector3, slope: number, tumble: Tumble | null) {
		this.vel.set(0, -Math.sin(slope), -Math.cos(slope)).multiplyScalar(j.speed);
		if (j.phase === 'inrun') this.particles.carve(dt, pos, this.vel, RIGHT, 0, 0.4, j.speed, 0, SNOW, 0.35);
		if (j.phase !== 'slide') return;
		const fall = j.landing === 'fall';
		if (!this.landed) {
			this.landed = true;
			this.stamped.copy(pos);
			if (!fall) this.particles.slam(pos, this.vel, this.vel.clone().normalize(), 0.35, 0.1, SNOW);
			this.crowd.cheer(pos.z, fall ? 0.15 : Math.min(1, Math.max(0.3, 0.5 + (j.distance - this.hill.spec.k) / 30)));
		}
		if (tumble) {
			this.tumbled(dt, j, pos, tumble);
			return;
		}
		// both skis' tracks, a piece for every step of the way
		const way = this.stamped.distanceTo(pos);
		if (way > 0.3) {
			const mid = (this.stamped.z + pos.z) / 2;
			for (const s of [-1, 1]) this.trails.stamp(pos.x + s * 0.16, mid, 0, 0.9, way / 2 + 0.15, 0.075);
			this.stamped.copy(pos);
		}
		const brake = pos.z < -this.hill.U.x ? 0.5 : 0.06;
		for (const side of [-1, 1]) this.particles.carve(dt / 2, pos, this.vel, RIGHT, side * 0.3, 0.5, j.speed, brake, SNOW);
	}

	/** a fall: a burst at every hit, spray and a ragged track only where the body is on the snow */
	private tumbled(dt: number, j: Jump, pos: Vector3, { hit, hop, roll, u }: Tumble) {
		if (hit) {
			this.particles.slam(pos, this.vel, this.vel.clone().normalize(), hit, 0.7, SNOW);
			this.trails.stamp(pos.x, pos.z, 0, 0.6 + 0.4 * hit, 0.7 + hit, 0.45 + 0.35 * hit);
		}
		if (hop > 0.12) {
			this.stamped.copy(pos);
			return;
		}
		const way = this.stamped.distanceTo(pos);
		if (way > 0.3) {
			// rolling, it lies now wide, now narrow, now more to one side
			const wild = 1 - u;
			this.trails.stamp(pos.x + 0.35 * wild * Math.sin(roll), (this.stamped.z + pos.z) / 2, 0, 0.75, way / 2 + 0.15, 0.55 - 0.25 * wild * Math.cos(roll * 2));
			this.stamped.copy(pos);
		}
		for (const side of [-1, 1]) this.particles.carve(dt / 2, pos, this.vel, RIGHT, side, 4, j.speed, 0.6, SNOW);
	}
}
