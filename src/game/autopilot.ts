import { T, type Jump, type JumpInput } from './Jump';

export interface Pilot {
	/** s its take-off is off the best moment */
	popOff?: number;
	/** how well it holds the angle: 1 well, 0 not at all */
	skill?: number;
	/** ° it aims beside the best angle */
	aim?: number;
	/** s before the touchdown it goes for the landing; 0: never */
	land?: number;
}

/** flies by itself: for the tests, the tuning and stills (?auto) */
export function autopilot(j: Jump, { popOff = 0, skill = 1, aim = 0, land = 0.42 }: Pilot = {}): JumpInput {
	const out: JumpInput = { lean: 0, action: false };
	if (j.phase === 'bar') out.action = true;
	if (j.phase === 'inrun') out.action = j.popT < 0 && j.toEdge / Math.max(1, j.speed) <= T.popLead - popOff;
	if (j.phase === 'air') {
		const e = j.attack - (T.best + aim);
		out.lean = Math.max(-1, Math.min(1, skill * (e * 0.12 + j.attackRate * 0.06)));
		if (land > 0 && j.landT < 0) {
			const x = j.x + j.vx * land;
			const y = j.y + j.vy * land - (T.gravity * 0.4 * land * land) / 2;
			out.action = y <= j.hill.height(x);
		}
	}
	return out;
}
