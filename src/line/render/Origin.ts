import { Vector3 } from 'three';
import { atmo } from './Atmosphere';

/**
 * Floating origin. Physics runs in float64 world metres; everything rendered is placed at
 * (world − origin) so the GPU (float32) only ever sees small numbers.
 */
export const origin = new Vector3();

const listeners: ((dx: number, dy: number, dz: number) => void)[] = [];

export function onRebase(fn: (dx: number, dy: number, dz: number) => void) {
	listeners.push(fn);
}

/** Shift when the player is far from the origin. Returns true if it shifted. */
export function maybeRebase(px: number, py: number, pz: number, limit: number): boolean {
	if (Math.abs(px - origin.x) < limit && Math.abs(pz - origin.z) < limit && Math.abs(py - origin.y) < limit) return false;
	const nx = Math.round(px / 64) * 64;
	const ny = Math.round(py / 64) * 64;
	const nz = Math.round(pz / 64) * 64;
	const dx = nx - origin.x;
	const dy = ny - origin.y;
	const dz = nz - origin.z;
	origin.set(nx, ny, nz);
	atmo.uOrigin.value.copy(origin);
	for (const l of listeners) l(dx, dy, dz);
	return true;
}
