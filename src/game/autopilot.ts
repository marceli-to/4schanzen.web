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
	/** leans forward until it tips over */
	tip?: boolean;
}

/** flies by itself: for the tests, the tuning and stills (?auto) */
export function autopilot(j: Jump, { popOff = 0, skill = 1, aim = 0, land = 0.42, tip = false }: Pilot = {}): JumpInput {
	const out: JumpInput = { lean: 0, steer: 0, action: false };
	if (j.phase === 'bar') out.action = true;
	if (j.phase === 'inrun') out.action = j.popT < 0 && j.toEdge / Math.max(1, j.speed) <= T.popLead - popOff;
	if (j.phase === 'air') {
		const e = j.attack - (T.best + aim);
		out.lean = tip ? 1 : Math.max(-1, Math.min(1, skill * (e * 0.12 + j.attackRate * 0.06)));
		// tilted a little against the way it's blown
		const lean = j.tilt + 2 * j.vSide + 0.8 * j.side;
		out.steer = Math.max(-1, Math.min(1, -skill * (lean * 0.12 + j.tiltRate * 0.06)));
		if (land > 0 && j.landT < 0) out.action = j.landsWithin(land);
	}
	return out;
}
