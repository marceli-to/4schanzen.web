import { type HillId, HILLS } from '../world/hills';

/** the links to the hills: each loads the page anew; the rest of the address (?time= …) stays */
export class HillChoice {
	private readonly nav = document.querySelector<HTMLElement>('#hills')!;

	constructor(now: HillId) {
		for (const { id, spec } of HILLS) {
			const a = document.createElement('a');
			const url = new URL(location.href);
			url.searchParams.set('hill', id);
			a.href = url.href;
			a.innerHTML = `${spec.name} <small>HS ${spec.hs}</small>`;
			if (id === now) a.setAttribute('aria-current', 'true');
			this.nav.append(a);
		}
		// Enter also jumps: here it only follows the link
		this.nav.addEventListener('keydown', (e) => {
			if (e.code === 'Enter') e.stopPropagation();
		});
	}

	/** only between the jumps, as the full screen's button */
	show(on: boolean) {
		this.nav.hidden = !on;
	}
}
