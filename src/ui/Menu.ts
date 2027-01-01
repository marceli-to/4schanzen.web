import { type HillId, HILLS } from '../world/hills';
import type { Fullscreen } from './fullscreen';

export const LIGHTS = [['morning', 'Tag'], ['golden', 'Goldene Stunde'], ['night', 'Nacht']] as const;
export type Light = (typeof LIGHTS)[number][0];

interface Given {
	hill: HillId;
	light: string;
	fullscreen: Fullscreen;
	onLight: (light: Light) => void;
	onSound: () => void;
	/** while it's open the keys aren't the game's */
	onOpen: (open: boolean) => void;
}

/** the burger and what it opens: the hills, the light, sound and full screen */
export class Menu {
	private readonly button = document.querySelector<HTMLButtonElement>('#burger')!;
	private readonly dialog = document.querySelector<HTMLDialogElement>('#menu')!;
	private readonly sound = this.dialog.querySelector<HTMLButtonElement>('#sound')!;

	constructor({ hill, light, fullscreen, onLight, onSound, onOpen }: Given) {
		const { dialog, button } = this;
		const open = () => {
			if (dialog.open) return;
			dialog.showModal();
			onOpen(true);
		};
		button.addEventListener('click', open);
		// Enter also jumps: here it only opens the menu
		button.addEventListener('keydown', (e) => {
			if (e.code === 'Enter' || e.code === 'Space') e.stopPropagation();
		});
		dialog.addEventListener('close', () => {
			onOpen(false);
			// the next key belongs to the game
			button.blur();
		});
		dialog.addEventListener('click', (e) => {
			// beside the panel, or the cross
			if (e.target === dialog || (e.target as Element).closest('.close')) dialog.close();
		});

		const hills = dialog.querySelector('#hills')!;
		for (const { id, spec } of HILLS) {
			const a = document.createElement('a');
			const url = new URL(location.href);
			url.searchParams.set('hill', id);
			a.href = url.href;
			a.innerHTML = `${spec.name} <small>HS ${spec.hs}</small>`;
			if (id === hill) {
				a.setAttribute('aria-current', 'true');
				// it's here already
				a.addEventListener('click', (e) => {
					e.preventDefault();
					dialog.close();
				});
			}
			hills.append(a);
		}

		const lights = LIGHTS.map(([id, name]) => {
			const b = document.createElement('button');
			b.type = 'button';
			b.textContent = name;
			b.setAttribute('aria-pressed', String(id === light));
			b.addEventListener('click', () => {
				for (const other of lights) other.setAttribute('aria-pressed', String(other === b));
				onLight(id);
			});
			return b;
		});
		dialog.querySelector('#lights')!.append(...lights);

		this.sound.addEventListener('click', onSound);
		const full = dialog.querySelector<HTMLButtonElement>('#fullscreen')!;
		full.hidden = !fullscreen.able;
		full.addEventListener('click', () => fullscreen.toggle());
		fullscreen.onChange = (on) => full.setAttribute('aria-checked', String(on));
	}

	/** only between the jumps, or a tap for the landing could hit it */
	show(on: boolean) {
		this.button.hidden = !on;
	}

	setSound(on: boolean) {
		this.sound.setAttribute('aria-checked', String(on));
	}
}
