import type { JumpInput } from './game/Jump';

/** Space / Enter, ↑ ↓ or W S; touch: the left half leans by dragging, a tap on the right half is the action */
export class Input {
	private readonly held = new Set<string>();
	private pressed = false;
	private drag: { id: number; y: number; lean: number } | null = null;
	onGesture: () => void = () => {};
	onMute: () => void = () => {};

	constructor(el: HTMLElement) {
		addEventListener('keydown', (e) => {
			if (e.metaKey || e.ctrlKey || e.altKey) return;
			if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
			if (e.repeat) return;
			this.onGesture();
			this.held.add(e.code);
			if (e.code === 'Space' || e.code === 'Enter') this.pressed = true;
			if (e.code === 'KeyM') this.onMute();
		});
		addEventListener('keyup', (e) => this.held.delete(e.code));
		addEventListener('blur', () => this.held.clear());
		el.addEventListener('pointerdown', (e) => {
			this.onGesture();
			if (e.pointerType !== 'mouse' && e.clientX < innerWidth / 2) this.drag = { id: e.pointerId, y: e.clientY, lean: 0 };
			else this.pressed = true;
		});
		el.addEventListener('pointermove', (e) => {
			if (this.drag?.id === e.pointerId) this.drag.lean = Math.max(-1, Math.min(1, (this.drag.y - e.clientY) / 60));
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
		const action = this.pressed;
		this.pressed = false;
		return { lean, action };
	}
}
