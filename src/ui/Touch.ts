import { T, type Jump } from '../game/Jump';
import type { Input } from '../input';

const LABEL = { bar: 'Los', inrun: 'Absprung', air: 'Landen' };

/** what the thumbs hold on to: four arrows on the left (after line.web's pad), the button on the right */
export class Touch {
	private readonly on = matchMedia('(pointer: coarse)').matches;
	private readonly pad = document.querySelector<HTMLElement>('#pad')!;
	private readonly arrows = [...this.pad.querySelectorAll<HTMLElement>('[data-way]')];
	private readonly button = document.querySelector<HTMLButtonElement>('#action')!;

	constructor(private readonly input: Input) {
		document.documentElement.classList.toggle('touch', this.on);
		input.padAt = () => {
			const r = this.pad.getBoundingClientRect();
			return r.width ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null;
		};
		this.button.addEventListener('pointerdown', (e) => {
			e.preventDefault();
			input.press();
		});
	}

	/** teach: also shows which arrow to press */
	update(j: Jump, teach: boolean) {
		if (!this.on) return;
		const { phase } = j;
		const air = phase === 'air' && j.landT < 0;
		this.pad.hidden = phase !== 'inrun' && phase !== 'air';
		const label = phase === 'bar' || (phase === 'inrun' && j.popT < 0) || air ? LABEL[phase as keyof typeof LABEL] : '';
		this.button.hidden = !label;
		if (this.button.textContent !== label) this.button.textContent = label;
		this.button.classList.toggle('now', j.landNow());

		const side = j.sideAdvice && Math.abs(j.tilt) > Math.abs(j.attack - T.best);
		const want = !teach || !air ? '' : j.advice && !side ? (j.advice > 0 ? 'up' : 'down') : j.sideAdvice ? (j.sideAdvice > 0 ? 'right' : 'left') : '';
		const { lean, steer } = this.input.pad();
		const down = [lean > 0 ? 'up' : lean < 0 ? 'down' : '', steer > 0 ? 'right' : steer < 0 ? 'left' : ''];
		for (const el of this.arrows) {
			el.classList.toggle('want', el.dataset.way === want);
			el.classList.toggle('down', down.includes(el.dataset.way!));
		}
	}
}
