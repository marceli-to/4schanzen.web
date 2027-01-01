import { DefaultLoadingManager, NoToneMapping, PCFSoftShadowMap, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three';
import { Wind as WindSound } from './audio/wind';
import { advanceLoop } from './core/loop';
import { autopilot } from './game/autopilot';
import { Flight, rules } from './game/Flight';
import { DT } from './game/Jump';
import { scoreJump } from './game/score';
import { Input } from './input';
import { Jumper } from './player/Jumper';
import { type Ticket, Records } from './records';
import { World } from './render/World';
import { Fullscreen } from './ui/fullscreen';
import { Hud } from './ui/Hud';
import { Loading } from './ui/Loading';
import { Menu } from './ui/Menu';
import { Touch } from './ui/Touch';
import { Hill } from './world/Hill';
import { pick } from './world/hills';

const params = new URLSearchParams(location.search);
/** ?hill=oberstdorf|vikersund: this hill; ?auto: jumps by itself; ?fall=forward|late: and falls; ?side: seen from the side, to judge the poses; ?look=x,y,z,x,y,z: from there to there, to judge what's built; ?time=morning|noon|golden|overcast|night; ?wind=along,side: this wind, without gusts (m/s; + from the front, + to the right) */
const FALL = params.get('fall');
const AUTO = params.has('auto') || !!FALL;
const SIDE = params.has('side');
const LOOK = params.get('look')?.split(',').map(Number);
const WIND = params.get('wind')?.split(',').map(Number);
const PHONE = matchMedia('(pointer: coarse)').matches;
const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches;
/** the hill from the address, or the last one */
const HILL = '4schanzen.hill';
const chosen = pick(params.get('hill'), localStorage.getItem(HILL));
localStorage.setItem(HILL, chosen.id);
/** a new name when the jumping changes so much that old distances don't compare (2: the wind) */
const BEST = `4schanzen.best2.${chosen.spec.name}`;
/** jumps made; the first few say which way to lean, and have no wind from the side */
const JUMPS = '4schanzen.jumps';
const TEACH = 3;
/** the menu's choices */
const LIGHT = '4schanzen.light';
const SOUND = '4schanzen.sound';
const light = params.get('time') ?? localStorage.getItem(LIGHT) ?? 'morning';

/** the camera after a good take-off: s it lasts, m the eye and what it looks at stay below */
const RISE = { time: 1.6, eye: 0.8, look: 0.7 };

const loading = new Loading();
/** the crowd and the nets too, or they'd pop up; but not for ever */
const everything = Promise.race([new Promise<void>((done) => (DefaultLoadingManager.onLoad = done)), new Promise<void>((done) => setTimeout(done, 8000))]);

const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
const renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFSoftShadowMap;
// the picture's last passes do it
renderer.toneMapping = NoToneMapping;
const scene = new Scene();
const camera = new PerspectiveCamera(55, 1, 0.3, 12000);

const hill = new Hill(chosen.spec, chosen.site);
canvas.setAttribute('aria-label', `Skispringen, Schanze ${hill.spec.name}`);
const world = new World(renderer, scene, camera, hill, PHONE, light);
const record = new Records(chosen.id);
// the first ticket while the model loads; the game doesn't wait for a slow server
const [jumper] = await Promise.all([Jumper.load(), Promise.race([record.fetchTicket(), new Promise((done) => setTimeout(done, 1500))])]);
scene.add(jumper.root);
await everything;

const input = new Input(canvas);
const hud = new Hud();
const fullscreen = new Fullscreen();
const touch = new Touch(input);
const wind = new WindSound();
input.onGesture = () => wind.start();
const sound = (on: boolean) => {
	wind.muted = !on;
	menu.setSound(on);
	localStorage.setItem(SOUND, on ? 'on' : 'off');
};
const menu = new Menu({
	hill: chosen.id,
	light,
	fullscreen,
	onLight: (to) => {
		localStorage.setItem(LIGHT, to);
		world.setTime(to);
	},
	onSound: () => sound(wind.muted),
	onOpen: (open) => (input.paused = open),
});
sound(localStorage.getItem(SOUND) !== 'off');
input.onMute = () => sound(wind.muted);
input.onRestart = () => restart();
input.onFullscreen = () => fullscreen.toggle();
// as if the key was pressed: Enter on the button does both, and must count once
hud.onAgain = () => input.again();

let jumps = Number(localStorage.getItem(JUMPS)) || 0;
let best = Number(localStorage.getItem(BEST)) || 0;
let ticket: Ticket | null = null;
/** the first jumps: no wind from the side, and not for the record */
let practice = false;
/** the wind comes from the server with the ticket; without one the jump counts only here */
function newFlight() {
	practice = !AUTO && !WIND && jumps < TEACH;
	ticket = AUTO || WIND || practice ? null : record.take();
	const seed = ticket?.seed ?? Math.floor(Math.random() * 2 ** 32);
	return new Flight(hill, seed, !practice, WIND && { along: WIND[0] || 0, side: WIND[1] || 0 });
}
let flight!: Flight;
let jump!: Flight['jump'];
let shown = false;
const prev = new Vector3();
const pos = new Vector3();
const look = new Vector3();
const eye = new Vector3();
const to = new Vector3();
let cut = true;
/** how much the camera shakes: a hit adds to it, it dies away */
let shake = 0;
let shakeT = 0;

function restart() {
	flight = newFlight();
	({ jump } = flight);
	jumper.reset();
	world.reset();
	hud.result(null);
	hud.teach = jumps < TEACH;
	hud.round = practice ? `Probesprung ${jumps + 1} von ${TEACH}` : !AUTO && !WIND && jumps === TEACH ? 'Ab jetzt zählt’s, mit Seitenwind' : '';
	shown = false;
	cut = true;
	shake = 0;
	prev.set(jump.side, jump.y, -jump.x);
}

function finish() {
	shown = true;
	if (!AUTO) localStorage.setItem(JUMPS, String(++jumps));
	const counts = !AUTO && jump.landing !== 'fall';
	const own = counts && jump.distance > best;
	if (own) {
		best = jump.distance;
		localStorage.setItem(BEST, String(best));
	}
	hud.result(jump, scoreJump(jump), best, own, practice);
	hud.record(record.best);
	if (!counts || !ticket) return;
	const { jump: sent } = flight;
	void record.send(ticket, jump.distance, flight.tape, rules(hill)).then((isRecord) => {
		// still the same jump's card
		if (jump === sent) hud.record(record.best, isRecord);
	});
}

function follow(dt: number) {
	if (LOOK) {
		camera.position.fromArray(LOOK);
		camera.lookAt(look.fromArray(LOOK, 3));
		return;
	}
	const air = jump.phase === 'air';
	const down = jump.phase === 'slide' || jump.phase === 'done';
	// behind the jumper: low on the inrun, higher in the air (the landing hill in view), aside on the snow
	const back = jump.phase === 'done';
	// at the end it turns round: the jumper, and the hill they came down
	const tall = camera.aspect < 0.8;
	if (back) to.set(tall ? 0.6 : 3.4, tall ? 1.6 : 1.1, tall ? -9 : -7);
	else if (down) to.set(tall ? 2 : 5, 3.2, 7.5);
	else if (air) to.set(1.6, 2.6, 6.2);
	else to.set(0.9, 1.9, 4.2);
	if (SIDE) {
		camera.position.set(-6, 1.2, 0).add(pos);
		camera.lookAt(look.set(0, 0.9, 0).add(pos));
		return;
	}
	const slope = air ? jump.descent * 0.55 : down ? hill.slope(jump.x) : hill.inrun(jump.toEdge).angle;
	to.y += Math.tan(slope) * to.z;
	// off the table the camera stays below for a moment, or it would rise with the jumper and nobody saw them climb
	const u = jump.airTime / RISE.time;
	const below = air && !CALM && u < 1 ? jump.popQuality * Math.sin(Math.PI * Math.sqrt(u)) ** 2 : 0;
	to.y -= RISE.eye * below;
	to.add(pos);
	const k = cut || (back && CALM) ? 1 : 1 - Math.exp(-(back ? 1.8 : air ? 7 : 9) * dt);
	// it keeps up with the jumper; only its place around them is eased
	eye.add(pos).sub(last);
	eye.lerp(to, k);
	last.copy(pos);
	camera.position.copy(eye);
	// on a tall screen the jumper stands (or, fallen, lies) over the result, not behind it
	if (back) look.set(tall ? 0 : -1, tall ? (jump.landing === 'fall' ? -0.9 : -0.15) : 7, tall ? 0 : 30).add(pos);
	else look.set(0, 1 - Math.tan(slope) * 7 - RISE.look * below, -7).add(pos);
	target.add(pos).sub(lastLook);
	target.lerp(look, k);
	lastLook.copy(pos);
	camera.lookAt(target);
	shake *= Math.exp(-6 * dt);
	shakeT += dt;
	if (shake > 0.01) {
		camera.rotateX(shake * 0.016 * Math.sin(shakeT * 61));
		camera.rotateY(shake * 0.01 * Math.sin(shakeT * 47 + 1));
		camera.rotateZ(shake * 0.014 * Math.sin(shakeT * 38 + 2));
	}
	const fov = 55 + Math.min(1, jump.speed / 28) * 13;
	camera.fov += (fov - camera.fov) * Math.min(1, dt * 3);
	camera.updateProjectionMatrix();
	cut = false;
}
const last = new Vector3();
const lastLook = new Vector3();
const target = new Vector3();

function resize() {
	world.resize(innerWidth, innerHeight);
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
	// the first pictures take long (the shaders): behind the start screen, and nothing moves yet
	const { steps, alpha } = loading.done ? advanceLoop(loop, dt, DT) : { steps: 0, alpha: 0 };
	// a press in a frame without a step waits for the next one
	if (!steps && keys.action && loading.done) input.again();
	for (let i = 0; i < steps; i++) {
		prev.set(jump.side, jump.y, -jump.x);
		flight.step(AUTO ? autopilot(jump, FALL ? { land: 0, tip: FALL === 'forward' } : {}) : keys);
		keys.action = false;
	}
	if (jump.phase === 'done' && !shown) finish();
	pos.set(jump.side, jump.y, -jump.x).sub(prev).multiplyScalar(alpha).add(prev);
	const slope = jump.phase === 'air' ? jump.descent : jump.phase === 'bar' || jump.phase === 'inrun' ? hill.inrun(jump.toEdge).angle : hill.slope(jump.x);
	jumper.update(dt, jump, pos, slope);
	const hit = jumper.tumble?.hit;
	if (hit) {
		wind.thud(hit);
		if (!CALM) shake = Math.min(1.2, shake + hit);
	}
	follow(dt);
	camera.updateMatrixWorld();
	// the body as it's seen, not the boots
	if (jump.phase === 'air') jumper.center(look).y -= 0.1;
	else look.set(0, 0.8, 0).add(pos);
	const reach = (1.35 * innerHeight) / (2 * Math.tan((camera.fov * Math.PI) / 360) * look.distanceTo(camera.position));
	look.project(camera);
	hud.place(((look.x + 1) / 2) * innerWidth, ((1 - look.y) / 2) * innerHeight, reach);
	hud.update(jump);
	touch.update(jump, hud.teach);
	menu.show(jump.phase === 'bar' || jump.phase === 'done');
	wind.update(jump.speed, jump.phase === 'air', jump.phase === 'air' ? jump.wind.gust(jump.x + jump.vx * 0.5) : 0);
	world.render(dt, jump, pos, slope, jumper.tumble);
	loading.drawn();
	requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

if (import.meta.env.DEV) Object.assign(window, { game: { get jump() { return jump; } } });
