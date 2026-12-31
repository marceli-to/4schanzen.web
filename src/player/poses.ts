/**
 * The stand-in jumper's poses, in numbers: Line's skier has no jumping poses. The real jumper's `jump_*` clips
 * (art/GENERATOR-JUMPER.md) replace this file. Degrees; bends are positive forward.
 */
export interface Pose {
	/** the whole body about the feet: 0 upright, 90 flat, head first */
	pitch: number;
	spine: number;
	chest: number;
	/** the head back */
	head: number;
	/** thigh forward, knee bend: left, right */
	thighL: number;
	kneeL: number;
	thighR: number;
	kneeR: number;
	/** the legs apart, each */
	spread: number;
	/** the arms: 0 hanging down, + forward, − back; and out to the sides (90: level) */
	armFwd: number;
	armOut: number;
	/** each ski's tip out, the skis' tips up (against the direction of travel) */
	v: number;
	skiUp: number;
}

const base: Pose = { pitch: 0, spine: 0, chest: 0, head: 0, thighL: 10, kneeL: 20, thighR: 10, kneeR: 20, spread: 0, armFwd: 0, armOut: 12, v: 0, skiUp: 0 };
const pose = (p: Partial<Pose>): Pose => ({ ...base, ...p });

export const POSES = {
	bar: pose({ thighL: 80, kneeL: 75, thighR: 80, kneeR: 75, spine: 8, chest: 5, armFwd: -15, armOut: 25 }),
	inrun: pose({ thighL: 72, kneeL: 112, thighR: 72, kneeR: 112, spine: 28, chest: 18, head: 55, armFwd: -6, armOut: 8 }),
	takeoff: pose({ pitch: 28, thighL: 8, kneeL: 12, thighR: 8, kneeR: 12, spine: 5, head: 20, armFwd: -8 }),
	flight: pose({ thighL: 12, kneeL: 4, thighR: 12, kneeR: 4, spine: 4, chest: 4, head: 35, spread: 15, armFwd: -8, armOut: 16, v: 14 }),
	telemark: pose({ thighL: 48, kneeL: 55, thighR: -5, kneeR: 62, spine: 4, armOut: 82 }),
	twoFeet: pose({ thighL: 62, kneeL: 88, thighR: 62, kneeR: 88, spine: 22, chest: 8, head: 15, armFwd: 35, armOut: 45, spread: 3 }),
	ride: pose({ thighL: 28, kneeL: 45, thighR: 28, kneeR: 45, spine: 12, armFwd: 15, armOut: 35, spread: 3 }),
	fall: pose({ pitch: 88, thighL: 35, kneeL: 60, thighR: -5, kneeR: 40, spine: 10, spread: 14, armFwd: 60, armOut: 70, v: 25 }),
	cheer: pose({ thighL: 6, kneeL: 10, thighR: 6, kneeR: 10, spread: 4, armOut: 155 }),
} satisfies Record<string, Pose>;

/** `cur` moves toward `to`: `rate` 1/s */
export function ease(cur: Pose, to: Pose, rate: number, dt: number) {
	const k = 1 - Math.exp(-rate * dt);
	for (const key of Object.keys(cur) as (keyof Pose)[]) cur[key] += (to[key] - cur[key]) * k;
}
