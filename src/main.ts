import { Color, DirectionalLight, Fog, HemisphereLight, PCFSoftShadowMap, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three';
import { Wind } from './audio/wind';
import { advanceLoop } from './core/loop';
import { autopilot } from './game/autopilot';
import { DT, Jump } from './game/Jump';
import { scoreJump } from './game/score';
import { Input } from './input';
import { Jumper } from './player/Jumper';
import { buildHill } from './render/HillView';
import { Hud } from './ui/Hud';
import { Hill, OBERSTDORF } from './world/Hill';

const params = new URLSearchParams(location.search);
/** ?auto: jumps by itself; ?side: seen from the side, to judge the poses */
const AUTO = params.has('auto');
const SIDE = params.has('side');
const BEST = `4schanzen.best.${OBERSTDORF.name}`;

const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
const renderer = new WebGLRenderer({ canvas, antialias: true });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFSoftShadowMap;
const scene = new Scene();
scene.background = new Color(0xaeb8c4);
scene.fog = new Fog(0xaeb8c4, 140, 520);
const camera = new PerspectiveCamera(55, 1, 0.1, 900);
scene.add(new HemisphereLight(0xe6eefa, 0x8d949c, 1.9));
const sun = new DirectionalLight(0xfff3e0, 2.2);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 160 });
sun.shadow.normalBias = 0.05;
scene.add(sun, sun.target);

const hill = new Hill(OBERSTDORF);
scene.add(buildHill(hill));
const jumper = await Jumper.load();
scene.add(jumper.root);

const input = new Input(canvas);
const hud = new Hud();
const wind = new Wind();
input.onGesture = () => wind.start();
input.onMute = () => (wind.muted = !wind.muted);

let best = Number(localStorage.getItem(BEST)) || 0;
let jump = new Jump(hill);
let shown = false;
const prev = new Vector3();
const pos = new Vector3();
const look = new Vector3();
const eye = new Vector3();
const to = new Vector3();
let cut = true;

function restart() {
	jump = new Jump(hill);
	jumper.reset();
	hud.result(null);
	shown = false;
	cut = true;
	prev.set(0, jump.y, -jump.x);
}

function finish() {
	shown = true;
	if (!AUTO && jump.landing !== 'fall' && jump.distance > best) {
		best = jump.distance;
		localStorage.setItem(BEST, String(best));
	}
	hud.result(jump, scoreJump(jump), best);
}

function follow(dt: number) {
	const air = jump.phase === 'air';
	const down = jump.phase === 'slide' || jump.phase === 'done';
	// behind the jumper: low on the inrun, higher in the air (the landing hill in view), aside on the snow
	if (down) to.set(5, 3.2, 7.5);
	else if (air) to.set(1.6, 2.6, 6.2);
	else to.set(0.9, 1.9, 4.2);
	if (SIDE) {
		camera.position.set(-6, 1.2, 0).add(pos);
		camera.lookAt(look.set(0, 0.9, 0).add(pos));
		return;
	}
	const slope = air ? jump.descent * 0.55 : down ? hill.slope(jump.x) : hill.inrun(jump.toEdge).angle;
	to.y += Math.tan(slope) * to.z;
	to.add(pos);
	const k = cut ? 1 : 1 - Math.exp(-(air ? 7 : 9) * dt);
	// it keeps up with the jumper; only its place around them is eased
	eye.add(pos).sub(last);
	eye.lerp(to, k);
	last.copy(pos);
	camera.position.copy(eye);
	look.set(0, 1 - Math.tan(slope) * 7, -7).add(pos);
	target.add(pos).sub(lastLook);
	target.lerp(look, k);
	lastLook.copy(pos);
	camera.lookAt(target);
	const fov = 55 + Math.min(1, jump.speed / 28) * 13;
	camera.fov += (fov - camera.fov) * Math.min(1, dt * 3);
	camera.updateProjectionMatrix();
	cut = false;
}
const last = new Vector3();
const lastLook = new Vector3();
const target = new Vector3();

function resize() {
	renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
	renderer.setSize(innerWidth, innerHeight, false);
	camera.aspect = innerWidth / innerHeight;
	camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();
restart();

const loop = { accumulator: 0 };
let time = performance.now();

function frame(now: number) {
	const dt = Math.min(0.1, (now - time) / 1000);
	time = now;
	const keys = input.read();
	if (jump.phase === 'done' && keys.action) {
		restart();
		keys.action = false;
	}
	const { steps, alpha } = advanceLoop(loop, dt, DT);
	// a press in a frame without a step waits for the next one
	if (!steps && keys.action) input.again();
	for (let i = 0; i < steps; i++) {
		prev.set(0, jump.y, -jump.x);
		jump.step(AUTO ? autopilot(jump) : keys, DT);
		keys.action = false;
	}
	if (jump.phase === 'done' && !shown) finish();
	pos.set(0, jump.y, -jump.x).sub(prev).multiplyScalar(alpha).add(prev);
	const slope = jump.phase === 'air' ? jump.descent : jump.phase === 'bar' || jump.phase === 'inrun' ? hill.inrun(jump.toEdge).angle : hill.slope(jump.x);
	jumper.update(dt, jump, pos, slope);
	follow(dt);
	sun.target.position.copy(pos);
	sun.position.copy(pos).add(to.set(-38, 62, 30));
	hud.update(jump);
	wind.update(jump.speed, jump.phase === 'air');
	renderer.render(scene, camera);
	requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

if (import.meta.env.DEV) Object.assign(window, { game: { get jump() { return jump; } } });
