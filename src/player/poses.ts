/**
 * The two poses the model has no clip for, in numbers. Degrees, from the rest pose; bends are positive forward.
 */
export interface Pose {
	/** the whole body about the feet: 0 upright, 90 flat, head first */
	pitch: number;
	spine: number;
	chest: number;
	/** the head back */
	head: number;
	/** thigh forward, knee bend, heel up off the ski: left, right */
	legs: [thigh: number, knee: number, heel: number][];
	/** the legs apart, each */
	spread: number;
	/** the arms: 0 hanging down, + forward, − back; and out to the sides (90: level) */
	armFwd: number;
	armOut: number;
}

export const POSES = {
	ride: { pitch: 0, spine: 12, chest: 0, head: 0, legs: [[28, 45, 0], [28, 45, 0]], spread: 0, armFwd: 15, armOut: 35 },
	fall: { pitch: 80, spine: 4, chest: 0, head: 25, legs: [[24, 26, 55], [20, 15, 55]], spread: 12, armFwd: 80, armOut: 50 },
} satisfies Record<string, Pose>;
