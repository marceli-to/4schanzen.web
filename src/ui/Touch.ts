import { T, type Jump } from '../game/Jump';
import type { Input } from '../input';

const LABEL = { bar: 'Los', inrun: 'Absprung', air: 'Landen' };

/** what the thumbs hold on to: the stick on the left (it goes where the thumb lands and follows it), the button on the right */
export class Touch {
	private readonly on = matchMedia('(pointer: coarse)').matches;
	private readonly stick = document.querySelector<HTMLElement>('#stick')!;
	private readonly button = document.querySelector<HTMLButtonElement>('#action')!;

	constructor(private readonly input: Input) {
		document.documentElement.classList.toggle('touch', this.on);
		this.button.addEventListener('pointerdown', (e) => {
			e.preventDefault();
			input.press();
		});
	}

	/** teach: also shows which way the stick should go */
	update(j: Jump, teach: boolean) {
		if (!this.on) return;
		const { phase } = j;
		const air = phase === 'air' && j.landT < 0;
		this.stick.hidden = phase !== 'inrun' && phase !== 'air';
		const label = phase === 'bar' || (phase === 'inrun' && j.popT < 0) || air ? LABEL[phase as keyof typeof LABEL] : '';
		this.button.hidden = !label;
		if (this.button.textContent !== label) this.button.textContent = label;
		this.button.classList.toggle('now', j.landNow());

		const { style, dataset } = this.stick;
		const { stick } = this.input;
		this.stick.classList.toggle('held', !!stick);
		style.left = stick ? `${stick.x}px` : '';
		style.top = stick ? `${stick.y}px` : '';
		style.setProperty('--dx', `${stick?.dx ?? 0}px`);
		style.setProperty('--dy', `${stick?.dy ?? 0}px`);
		const side = j.sideAdvice && Math.abs(j.tilt) > Math.abs(j.attack - T.best);
		dataset.way = !teach || !air ? '' : j.advice && !side ? (j.advice > 0 ? 'up' : 'down') : j.sideAdvice ? (j.sideAdvice > 0 ? 'right' : 'left') : '';
	}
}
