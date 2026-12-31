import type { JumpInput } from './game/Jump';

/** Space / Enter, the arrows or W A S D; touch: the left half leans by dragging (up, down and to the sides), a tap on the right half is the action */
export class Input {
	private readonly held = new Set<string>();
	private pressed = false;
	private drag: { id: number; x: number; y: number; lean: number; steer: number } | null = null;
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
		addEventListener('blur', () => this.held.clear());
		el.addEventListener('pointerdown', (e) => {
			this.onGesture();
			if (e.pointerType !== 'mouse' && e.clientX < innerWidth / 2) this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, lean: 0, steer: 0 };
			else this.pressed = true;
		});
		el.addEventListener('pointermove', (e) => {
			if (this.drag?.id !== e.pointerId) return;
			// in steps of 0.05: a jump's moves are sent along with a record
			const part = (px: number) => Math.round(Math.max(-1, Math.min(1, px / 60)) * 20) / 20;
			this.drag.lean = part(this.drag.y - e.clientY);
			this.drag.steer = part(e.clientX - this.drag.x);
		});
		const end = (e: PointerEvent) => {
			if (this.drag?.id === e.pointerId) this.drag = null;
		};
		el.addEventListener('pointerup', end);
		el.addEventListener('pointercancel', end);
	}

	/** the last press wasn't used: hand it out again */
	again() {
		this.pressed = true;
	}

	/** a press is handed out once */
	read(): JumpInput {
		const on = (...codes: string[]) => (codes.some((c) => this.held.has(c)) ? 1 : 0);
		const lean = this.drag ? this.drag.lean : on('ArrowUp', 'KeyW') - on('ArrowDown', 'KeyS');
		const steer = this.drag ? this.drag.steer : on('ArrowRight', 'KeyD') - on('ArrowLeft', 'KeyA');
		const action = this.pressed;
		this.pressed = false;
		return { lean, steer, action };
	}
}
