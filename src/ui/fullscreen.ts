/** the full screen; the iPhone's browsers can't */
export class Fullscreen {
	readonly able = !!document.fullscreenEnabled;
	onChange: (on: boolean) => void = () => {};

	constructor() {
		document.addEventListener('fullscreenchange', () => this.onChange(!!document.fullscreenElement));
	}

	toggle() {
		if (!this.able) return;
		// refused by the browser: it stays as it is
		(document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
	}
}
