const OPEN = '<path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5" />';
const CLOSE = '<path d="M4 9h5V4M20 9h-5V4M4 15h5v5M20 15h-5v5" />';

/** the button for the full screen; the iPhone's browsers can't, there it stays away */
export class Fullscreen {
	private readonly button = document.querySelector<HTMLButtonElement>('#fullscreen')!;
	private readonly able = !!document.fullscreenEnabled;

	constructor() {
		this.button.addEventListener('click', () => {
			this.toggle();
			// the next key belongs to the game
			this.button.blur();
		});
		// Enter also jumps: here it only presses the button
		this.button.addEventListener('keydown', (e) => {
			if (e.code === 'Enter') e.stopPropagation();
		});
		document.addEventListener('fullscreenchange', () => this.label());
		this.label();
	}

	/** only between the jumps, or a tap for the landing could hit it */
	show(on: boolean) {
		this.button.hidden = !on || !this.able;
	}

	toggle() {
		if (!this.able) return;
		// refused by the browser: it stays as it is
		(document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
	}

	private label() {
		const on = !!document.fullscreenElement;
		this.button.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">${on ? CLOSE : OPEN}</svg>${on ? 'Vollbild beenden' : 'Vollbild'}`;
	}
}
