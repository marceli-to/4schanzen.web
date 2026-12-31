import { T, type Jump } from '../game/Jump';
import type { Score } from '../game/score';

const $ = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as E;
const num = (v: number) => v.toFixed(1).replace('.', ',');

/** ° shown on the bar: the top is leaning forward, so the needle goes the way of the key */
const SHOW = [0, 76] as const;
const at = (deg: number) => Math.min(100, Math.max(0, ((deg - SHOW[0]) / (SHOW[1] - SHOW[0])) * 100));

/** ° to each side shown on the tilt's bar */
const TILT = 40;
const across = (deg: number) => Math.min(100, Math.max(0, 50 + (deg / TILT) * 50));

const LANDINGS = { telemark: 'Telemark', 'two-feet': 'beidbeinig', fall: 'Sturz' };
/** ° round the best angle that count as good */
const GOOD = 6;
/** both gauges lie on one circle round the jumper; its radius in #ring's units */
const RING = 104;
/** s before the landing is to be pressed its ring starts to close */
const CLOSING = 0.9;

/** a curved bar with a green zone and a marker, drawn round 0,0 (the jumper's middle, in #ring) */
class Gauge {
	private marker: SVGGElement;

	/** r: radius; mid: the direction of its middle (°); way: +1 when 0 to 100 % goes clockwise; span: ° from 0 to 100 % */
	constructor(private el: Element, private r: number, private mid: number, private way: 1 | -1, private span: number, from: number, to: number) {
		const end = span / 2 + 9;
		const track = this.arc(mid - end, mid + end);
		const [a, b] = [this.angle(from), this.angle(to)].sort((p, q) => p - q) as [number, number];
		const chevron = (deg: number, flip: 1 | -1) =>
			`<path class="chevron" transform="rotate(${deg}) translate(${r} 0) scale(1 ${flip})" d="M-3.5-1.5 0 2 3.5-1.5" />`;
		el.innerHTML = `<path class="rim" d="${track}" /><path class="track" d="${track}" /><path class="zone" d="${this.arc(a, b)}" />
			${chevron(mid - end + 2, -1)}${chevron(mid + end - 2, 1)}<g class="marker"><path d="M${r - 9} 0H${r + 9}" /></g>`;
		this.marker = el.querySelector<SVGGElement>('.marker')!;
	}

	set(percent: number, good: boolean) {
		this.marker.setAttribute('transform', `rotate(${this.angle(percent).toFixed(2)})`);
		this.el.classList.toggle('good', good);
	}

	private angle(percent: number) {
		return this.mid + this.way * (percent / 100 - 0.5) * this.span;
	}

	private arc(from: number, to: number) {
		const p = (deg: number) => `${(this.r * Math.cos((deg * Math.PI) / 180)).toFixed(2)} ${(this.r * Math.sin((deg * Math.PI) / 180)).toFixed(2)}`;
		return `M${p(from)}A${this.r} ${this.r} 0 0 1 ${p(to)}`;
	}
}

export class Hud {
	private touch = matchMedia('(pointer: coarse)').matches;
	/** says which way to lean: only in the first jumps */
	teach = true;
	/** said on the bar: which jump this is */
	round = '';
	/** the result's button */
	onAgain: () => void = () => {};
	private lean = new Gauge($('lean'), RING, 0, 1, 66, at(T.best - GOOD), at(T.best + GOOD));
	private tilt = new Gauge($('tilt'), RING, 90, -1, 48, across(-GOOD), across(GOOD));
	private said = '';

	constructor() {
		$('result').addEventListener('click', (e) => {
			if ((e.target as Element).closest('button')) this.onAgain();
		});
	}

	update(j: Jump) {
		const air = j.phase === 'air';
		// after the landing the distance takes the speed's place, until the result has it
		$('speed-line').hidden = j.phase === 'done';
		$('speed').textContent = j.landing ? num(j.distance) : String(Math.round(j.speed * 3.6));
		$('unit').textContent = j.landing ? 'm' : 'km/h';
		$('ring').toggleAttribute('hidden', !air);
		$('flown').hidden = !air;
		if (air) {
			$('metres').textContent = String(Math.round(Math.max(0, j.hill.distanceAt(j.x))));
			this.lean.set(at(j.attack), Math.abs(j.attack - T.best) <= GOOD);
			this.tilt.set(across(j.tilt), Math.abs(j.tilt) <= GOOD);
		}
		// the landing: a ring closes round the jumper, where the eyes are, and is green when it's time
		const left = air ? j.landIn(CLOSING) / CLOSING : 1;
		const { classList, style } = $('ring');
		classList.toggle('closing', left > 0 && left < 1);
		classList.toggle('now', left === 0);
		classList.toggle('pressed', j.landT >= 0);
		style.setProperty('--left', left.toFixed(3));
		this.wind(j);
		$('round').hidden = j.phase !== 'bar' || !this.round;
		if ($('round').textContent !== this.round) $('round').textContent = this.round;
		$('hint').classList.toggle('air', air);
		$('hint').classList.toggle('now', j.landNow());
		// written only when it changes: it's read out
		const { key, text } = hintFor(j, this.touch, this.teach);
		if (this.said !== key + text) {
			this.said = key + text;
			$('hint').innerHTML = `${key ? `<kbd>${key}</kbd> ` : ''}${text}`;
		}
	}

	/** the arrow goes the way the air does, seen from above with the flight going up; a moment ahead, so there's time */
	private wind(j: Jump) {
		const el = $('wind');
		el.hidden = j.phase === 'slide' || j.phase === 'done';
		if (el.hidden) return;
		const { along, side } = j.ahead(0.5);
		$('wind-arrow').style.transform = `rotate(${Math.atan2(side, -along)}rad) scale(${0.55 + 0.45 * Math.min(1, Math.hypot(along, side) / 2.5)})`;
		el.classList.toggle('up', along > 0.3);
		el.classList.toggle('down', along < -0.3);
		$('wind-along').textContent = Math.abs(along) < 0.05 ? 'Windstill' : `${along > 0 ? 'Aufwind' : 'Rückenwind'} ${num(Math.abs(along))} m/s`;
		$('wind-side').textContent = Math.abs(side) < 0.3 ? 'keine Seite' : `von ${side > 0 ? 'links' : 'rechts'} ${num(Math.abs(side))}`;
	}

	/** where the jumper is on the screen, and how far they reach (px) */
	place(x: number, y: number, reach: number) {
		const r = Math.max(48, Math.min(reach, 150));
		const { style } = $('hud');
		style.setProperty('--x', `${x.toFixed(1)}px`);
		style.setProperty('--y', `${y.toFixed(1)}px`);
		style.setProperty('--r', `${r.toFixed(1)}px`);
	}

	/** the distance, how the jump went, the points as a sum; best: the player's own (m), 0 if there's none; own: this jump is it; practice: it doesn't count for the record */
	result(j: Jump | null, score?: Score, best = 0, own = false, practice = false) {
		const el = $('result');
		el.hidden = !j;
		if (!j || !score) return;
		const sorted = [...score.marks].sort((a, b) => a - b);
		const out = [score.marks.indexOf(sorted[0]!), score.marks.lastIndexOf(sorted[4]!)];
		const marks = score.marks.map((m, i) => (out.includes(i) ? `<s>${num(m)}</s>` : `<span>${num(m)}</span>`)).join(' ');
		const pop = popText(j);
		el.innerHTML = `
			<header><h1 class="big"><b>${num(score.distance)}</b> <span>m</span></h1><p id="news" class="${practice ? 'practice' : ''}">${practice ? 'Probesprung' : own ? 'Neue Bestweite' : ''}</p></header>
			<dl class="facts">
				<div><dt>Absprung</dt><dd class="${pop === 'perfekt' ? 'good' : ''}">${pop}</dd></div>
				<div><dt>Landung</dt><dd class="${j.landing === 'telemark' ? 'good' : j.landing === 'fall' ? 'bad' : ''}">${LANDINGS[j.landing!]}</dd></div>
				<div><dt>Deine Bestweite</dt><dd class="${own ? 'good' : ''}">${best ? `${num(best)} m` : '–'}</dd></div>
				<div id="record" hidden><dt>Rekord</dt><dd></dd></div>
			</dl>
			<dl class="sum">
				<div><dt>Weite</dt><dd>${num(score.distancePoints)}</dd></div>
				<div><dt>Haltung</dt><dd class="marks">${marks}</dd><dd>${num(score.stylePoints)}</dd></div>
				<div class="total"><dt>Punkte</dt><dd>${num(score.total)}</dd></div>
			</dl>
			<button type="button">Nochmals${this.touch ? '' : ' <kbd>Leertaste</kbd>'}</button>`;
	}

	/** the best of everybody (m; null: not known), on the result card */
	record(best: number | null, isNew = false) {
		const el = document.getElementById('record');
		if (!el) return;
		el.hidden = best === null;
		const value = el.querySelector('dd')!;
		value.textContent = best === null ? '' : `${num(best)} m`;
		value.classList.toggle('good', isNew);
		if (isNew) $('news').textContent = 'Neuer Rekord!';
	}
}

/** what to do now; key: the key to press, drawn as a cap (none on touch, there the words say it) */
export function hintFor(j: Jump, touch: boolean, teach: boolean): { key: string; text: string } {
	const say = (key: string, text: string, onTouch: string) => (touch ? { key: '', text: onTouch } : { key, text });
	const none = { key: '', text: '' };
	if (j.phase === 'bar') return say('Leertaste', 'Los', 'Rechts tippen: los');
	if (j.phase === 'inrun') return j.popT < 0 ? say('Leertaste', 'Absprung, kurz vor der Kante', 'Rechts tippen: Absprung, kurz vor der Kante') : none;
	if (j.phase !== 'air' || j.landT >= 0) return none;
	if (j.landNow()) return say('Leertaste', 'Landen!', 'Rechts tippen: landen!');
	if (!teach) return none;
	const side = () => {
		const way = j.sideAdvice > 0 ? 'rechts' : 'links';
		return say(j.sideAdvice > 0 ? '→' : '←', `nach ${way} lehnen`, `Links ziehen: nach ${way}`);
	};
	if (j.sideAdvice && Math.abs(j.tilt) > Math.abs(j.attack - T.best)) return side();
	if (j.advice > 0) return say('↑', 'nach vorne lehnen', 'Links nach oben ziehen: nach vorne');
	if (j.advice < 0) return say('↓', 'zurücklehnen', 'Links nach unten ziehen: zurück');
	if (j.sideAdvice) return side();
	return { key: '', text: 'Gut so, Lage halten' };
}

function popText(j: Jump) {
	if (j.popError === null) return 'verpasst';
	const ms = Math.round(j.popError * 1000);
	if (Math.abs(ms) <= 20) return 'perfekt';
	return `${Math.abs(ms)} ms zu ${ms < 0 ? 'früh' : 'spät'}`;
}
