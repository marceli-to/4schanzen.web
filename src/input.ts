import type { JumpInput } from './game/Jump';

/** px: how far the stick goes, and how far the thumb may be off its middle without doing anything */
export const REACH = 44;
const DEAD = 9;
/** a push this much weaker than the one across it isn't meant */
const STRAY = 0.4;

/** the thumb is at x, y: past the stick's reach its middle comes along, so turning back works at once */
export function follow(stick: { x: number; y: number }, x: number, y: number) {
	const [dx, dy] = [x - stick.x, y - stick.y];
	const far = Math.hypot(dx, dy);
	const k = far > REACH ? REACH / far : 1;
	return { x: x - dx * k, y: y - dy * k, dx: dx * k, dy: dy * k };
}

/** −1..1 each way, in steps of 0.05: a jump's moves are sent along with a record */
export function push(dx: number, dy: number) {
	const far = Math.hypot(dx, dy);
	if (far <= DEAD) return { lean: 0, steer: 0 };
	const k = (far - DEAD) / (REACH - DEAD) / far;
	const part = (px: number, across: number) => (Math.abs(px) < Math.abs(across) * STRAY ? 0 : Math.max(-1, Math.min(1, Math.round(px * k * 20) / 20)) + 0);
	return { lean: part(-dy, dx), steer: part(dx, dy) };
}

/** Space / Enter, the arrows or W A S D; touch: a stick wherever the thumb lands on the left half, a tap on the right half (or the button there) is the action */
export class Input {
	private readonly held = new Set<string>();
	private pressed = false;
	/** the thumb on the stick: the stick's middle, and how far the thumb is off it (px) */
	stick: { id: number; x: number; y: number; dx: number; dy: number } | null = null;
	onGesture: () => void = () => {};
	onMute: () => void = () => {};
	onRestart: () => void = () => {};
	onFullscreen: () => void = () => {};

	constructor(el: HTMLElement) {
		addEventListener('keydown', (e) => {
			if (e.metaKey || e.ctrlKey || e.altKey) return;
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
			this.stick = null;
		});
		el.addEventListener('pointerdown', (e) => {
			this.onGesture();
			if (e.pointerType === 'mouse' || e.clientX >= innerWidth / 2) this.pressed = true;
			else this.stick ??= { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 };
		});
		el.addEventListener('pointermove', (e) => {
			const { stick } = this;
			if (stick?.id !== e.pointerId) return;
			Object.assign(stick, follow(stick, e.clientX, e.clientY));
		});
		const end = (e: PointerEvent) => {
			if (this.stick?.id === e.pointerId) this.stick = null;
		};
		el.addEventListener('pointerup', end);
		el.addEventListener('pointercancel', end);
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
		const thumb = this.stick && push(this.stick.dx, this.stick.dy);
		const lean = thumb ? thumb.lean : on('ArrowUp', 'KeyW') - on('ArrowDown', 'KeyS');
		const steer = thumb ? thumb.steer : on('ArrowRight', 'KeyD') - on('ArrowLeft', 'KeyA');
		const action = this.pressed;
		this.pressed = false;
		return { lean, steer, action };
	}
}
