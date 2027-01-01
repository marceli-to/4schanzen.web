import type { JumpInput } from './game/Jump';

/** px: this near the pad's middle the thumb presses nothing */
const DEAD = 14;
/** degrees off an arrow's own way that still press it; over 45, so between two arrows both are pressed */
const WIDE = 60;

/** what a thumb this far off the middle of the arrow pad presses (px, y down); full strength, as with the keys */
export function arrows(dx: number, dy: number) {
	if (Math.hypot(dx, dy) < DEAD) return { lean: 0, steer: 0 };
	const off = (Math.atan2(Math.abs(dx), Math.abs(dy)) * 180) / Math.PI;
	return { lean: off < WIDE ? -Math.sign(dy) + 0 : 0, steer: 90 - off < WIDE ? Math.sign(dx) : 0 };
}

/** Space / Enter, the arrows or W A S D; touch: the left half is the arrow pad's, the thumb may slide on it; a tap on the right half (or the button there) is the action */
export class Input {
	private readonly held = new Set<string>();
	private pressed = false;
	/** the menu is open: the keys are its own */
	paused = false;
	/** the thumb on the left half */
	private thumb: { id: number; x: number; y: number } | null = null;
	/** the arrow pad's middle, null while it isn't there (Touch.ts) */
	padAt: () => { x: number; y: number } | null = () => null;
	onGesture: () => void = () => {};
	onMute: () => void = () => {};
	onRestart: () => void = () => {};
	onFullscreen: () => void = () => {};

	constructor(el: HTMLElement) {
		addEventListener('keydown', (e) => {
			if (this.paused || e.metaKey || e.ctrlKey || e.altKey) return;
			if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
			if (e.repeat) return;
			this.onGesture();
			this.held.add(e.code);
			if (e.code === 'Space' || e.code === 'Enter') this.pressed = true;
			if (e.code === 'KeyM') this.onMute();
			if (e.code === 'KeyF') this.onFullscreen();
			if (e.code === 'KeyR') {
				// a press just before belongs to the old jump
				this.pressed = false;
				this.onRestart();
			}
		});
		addEventListener('keyup', (e) => this.held.delete(e.code));
		addEventListener('blur', () => {
			this.held.clear();
			this.thumb = null;
		});
		el.addEventListener('pointerdown', (e) => {
			this.onGesture();
			if (e.pointerType === 'mouse' || e.clientX >= innerWidth / 2) this.pressed = true;
			else this.thumb ??= { id: e.pointerId, x: e.clientX, y: e.clientY };
		});
		el.addEventListener('pointermove', (e) => {
			if (this.thumb?.id === e.pointerId) this.thumb = { id: e.pointerId, x: e.clientX, y: e.clientY };
		});
		const end = (e: PointerEvent) => {
			if (this.thumb?.id === e.pointerId) this.thumb = null;
		};
		el.addEventListener('pointerup', end);
		el.addEventListener('pointercancel', end);
	}

	/** the arrows the thumb presses */
	pad() {
		const at = this.thumb && this.padAt();
		return at ? arrows(this.thumb!.x - at.x, this.thumb!.y - at.y) : { lean: 0, steer: 0 };
	}

	/** the action, from a button on the screen */
	press() {
		this.onGesture();
		this.pressed = true;
	}

	/** the last press wasn't used: hand it out again */
	again() {
		this.pressed = true;
	}

	/** a press is handed out once */
	read(): JumpInput {
		const on = (...codes: string[]) => (codes.some((c) => this.held.has(c)) ? 1 : 0);
		const pad = this.pad();
		const lean = pad.lean || on('ArrowUp', 'KeyW') - on('ArrowDown', 'KeyS');
		const steer = pad.steer || on('ArrowRight', 'KeyD') - on('ArrowLeft', 'KeyA');
		const action = this.pressed;
		this.pressed = false;
		return { lean, steer, action };
	}
}
