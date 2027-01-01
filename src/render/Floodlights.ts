import { Group, SpotLight } from 'three';
import type { Hill } from '../world/Hill';
import { halfWidth } from '../world/Land';
import { surface } from './surfaces';

/** the masts' lamps (Schattenberg.ts, floodlight): dark glass by day */
export const LAMP = surface('plain', 0xeef2f9);
LAMP.emissive.set(0xdfeaff);
LAMP.emissiveIntensity = 0;

/** W/m² or so on the snow, against the moon's 0.9 */
const BRIGHT = 2.6;

/** the light of the masts at night: a few wide lamps from both sides, without shadows, from the inrun to the run-out */
export class Floodlights {
	readonly group = new Group();

	constructor(hill: Hill, phone: boolean) {
		const all = phone ? 4 : 6;
		const from = -hill.spec.inrun * 0.6;
		const to = hill.U.x + 30;
		for (let i = 0; i < all; i++) {
			const x = from + ((to - from) * i) / (all - 1);
			const y = x < 0 ? hill.inrun(-x / 0.85).y : hill.height(x);
			const side = (i % 2 ? 1 : -1) * (halfWidth(hill, Math.max(0, x)) + 16);
			const up = phone ? 52 : 42;
			const light = new SpotLight(0xe6eeff, BRIGHT * (side * side + up * up), 0, 1.15, 0.9, 2);
			light.position.set(side, y + up, -x);
			light.target.position.set(0, y, -x);
			this.group.add(light, light.target);
		}
		this.on = false;
	}

	/** changes how many lights there are, so the shaders are made anew: not during a jump */
	set on(on: boolean) {
		this.group.visible = on;
		LAMP.emissiveIntensity = on ? 7 : 0;
	}
}
