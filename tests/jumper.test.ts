import { type SkinnedMesh, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { beforeAll, describe, expect, test } from 'vitest';
import figureFile from '../resources/models/character-jumper.glb?inline';
import skiFile from '../resources/models/prop-jump-ski.glb?inline';
import { autopilot, type Pilot } from '../src/game/autopilot';
import { DT, Jump } from '../src/game/Jump';
import { Jumper } from '../src/player/Jumper';
import { BAR } from '../src/render/Inrun';
import { Hill, OBERSTDORF } from '../src/world/Hill';

const hill = new Hill(OBERSTDORF);

/** a model without its material: Node can't decode the picture */
function model(url: string) {
	const file = Uint8Array.from(atob(url.split(',')[1]!), (c) => c.charCodeAt(0));
	const size = new DataView(file.buffer).getUint32(12, true);
	const json = JSON.parse(new TextDecoder().decode(file.subarray(20, 20 + size)));
	delete json.images;
	delete json.textures;
	delete json.materials;
	for (const m of json.meshes) for (const p of m.primitives) delete p.material;
	// spaces keep the chunk's length
	file.set(new TextEncoder().encode(JSON.stringify(json).padEnd(size)), 20);
	return new GLTFLoader().parseAsync(file.buffer, '');
}

let jumper: Jumper;
beforeAll(async () => {
	const [figure, ski] = await Promise.all([model(figureFile), model(skiFile)]);
	jumper = new Jumper(figure.scene, figure.animations, ski.scene);
});

/** the worst gap between a boot's toe and its ski's toe piece, by phase (m) */
function gaps(pilot: Pilot) {
	const j = new Jump(hill, () => 0.3);
	jumper.reset();
	const worst: Record<string, number> = {};
	const pos = new Vector3();
	for (let i = 0; i < 120 * 60 && j.phase !== 'done'; i++) {
		j.step(autopilot(j, pilot), DT);
		const slope = j.phase === 'air' ? j.descent : j.phase === 'slide' ? hill.slope(j.x) : hill.inrun(j.toEdge).angle;
		jumper.update(DT, j, pos.set(0, j.y, -j.x), slope);
		// fallen, the boots are off the skis
		if (j.landing === 'fall') continue;
		worst[j.phase] = Math.max(worst[j.phase] ?? 0, ...jumper.gaps());
	}
	return { worst, landing: j.landing };
}

describe('the jumper', () => {
	test('stands on the skis through a whole jump', () => {
		const landings = [];
		for (const pilot of [{}, { land: 0.7 }, { land: 0 }]) {
			const { worst, landing } = gaps(pilot);
			landings.push(landing);
			for (const gap of Object.values(worst)) expect(gap).toBeLessThan(0.03);
		}
		expect(landings).toEqual(['two-feet', 'telemark', 'fall']);
	});

	/** the lowest point of the figure where `part` holds */
	function lowest(part: (v: Vector3) => boolean) {
		jumper.root.updateMatrixWorld(true);
		let low = Infinity;
		const v = new Vector3();
		jumper.root.traverse((o) => {
			const skin = o as SkinnedMesh;
			if (!skin.isSkinnedMesh) return;
			for (let i = 0; i < skin.geometry.getAttribute('position').count; i++) {
				skin.getVertexPosition(i, v).applyMatrix4(skin.matrixWorld);
				if (part(v)) low = Math.min(low, v.y);
			}
		});
		return low;
	}

	test('sits on the bar', () => {
		jumper.reset();
		jumper.update(DT, new Jump(hill), new Vector3(), 0);
		const seat = lowest((v) => Math.abs(v.x) < 0.22 && Math.abs(v.z - BAR.back) < 0.05);
		expect(Math.abs(seat - BAR.up)).toBeLessThan(0.02);
	});

	test('lies on the snow after a fall, and gets back on the skis', () => {
		const j = new Jump(hill);
		j.phase = 'slide';
		j.landing = 'fall';
		jumper.update(DT, j, new Vector3(), 0);
		expect(Math.abs(lowest(() => true))).toBeLessThan(0.02);
		// where JUMPER.md says the left ski's toe piece lands; the jumper looks to −Z
		const toe = jumper.root.getObjectByName('toe')!.getWorldPosition(new Vector3());
		expect(toe.distanceTo(new Vector3(-0.3251, 0.8051 + 0.028, 0.0305))).toBeLessThan(0.002);
		jumper.reset();
		jumper.update(DT, new Jump(hill), new Vector3(), 0);
		expect(Math.max(...jumper.gaps())).toBeLessThan(0.001);
	});
});
