/** pictures drawn behind the start screen before it goes: the first ones are slow */
const FIRST = 3;

/** the start screen (index.html): goes away with the first pictures, or says that the game can't start */
export class Loading {
	done = false;
	private drew = 0;
	private readonly el = document.querySelector<HTMLElement>('#loading')!;
	private readonly failed = () => {
		this.el.classList.add('failed');
		document.querySelector('#loading-text')!.textContent = 'Das Spiel konnte nicht geladen werden. Bitte lade die Seite neu.';
	};

	constructor() {
		addEventListener('error', this.failed);
		addEventListener('unhandledrejection', this.failed);
	}

	/** a picture was drawn */
	drawn() {
		if (this.done || ++this.drew < FIRST) return;
		this.done = true;
		removeEventListener('error', this.failed);
		removeEventListener('unhandledrejection', this.failed);
		document.querySelector<HTMLElement>('#hud')!.hidden = false;
		this.el.classList.add('done');
		// faded out: nothing left to read out
		setTimeout(() => this.el.remove(), 600);
	}
}
