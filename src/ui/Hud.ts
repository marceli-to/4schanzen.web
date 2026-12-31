import { T, type Jump } from '../game/Jump';
import type { Score } from '../game/score';

const $ = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as E;
const num = (v: number) => v.toFixed(1).replace('.', ',');

/** ° shown on the bar: the top is leaning forward, so the needle goes the way of the key */
const SHOW = [0, 76] as const;
const at = (deg: number) => Math.min(100, Math.max(0, ((deg - SHOW[0]) / (SHOW[1] - SHOW[0])) * 100));

const LANDINGS = { telemark: 'Telemark', 'two-feet': 'Beidbeinig gelandet', fall: 'Sturz' };

export class Hud {
	private touch = matchMedia('(pointer: coarse)').matches;

	constructor() {
		const good = document.querySelector<HTMLElement>('.bar .good')!;
		good.style.top = `${at(T.best - 6)}%`;
		good.style.height = `${at(T.best + 6) - at(T.best - 6)}%`;
	}

	update(j: Jump) {
		$('speed').textContent = String(Math.round(j.speed * 3.6));
		const air = j.phase === 'air';
		$('distance-line').hidden = !j.landing;
		$('distance').textContent = num(j.distance);
		$('angle').hidden = $('flown').hidden = !air;
		if (air) $('flown').textContent = `${Math.round(Math.max(0, j.hill.distanceAt(j.x)))} m`;
		$('hint').classList.toggle('air', air);
		$('needle').style.top = `${at(j.attack)}%`;
		// written only when it changes: it's read out
		const hint = this.hint(j);
		if ($('hint').textContent !== hint) $('hint').textContent = hint;
		$('hint').classList.toggle('now', j.landNow());
	}

	/** where the jumper is on the screen, and how far they reach (px) */
	place(x: number, y: number, reach: number) {
		const r = Math.max(48, Math.min(reach, 150));
		const { style } = $('hud');
		style.setProperty('--x', `${x.toFixed(1)}px`);
		style.setProperty('--y', `${y.toFixed(1)}px`);
		style.setProperty('--r', `${r.toFixed(1)}px`);
	}

	private hint(j: Jump) {
		const press = this.touch ? 'Rechts tippen' : 'Leertaste';
		if (j.phase === 'bar') return `${press}: los`;
		if (j.phase === 'inrun') return j.popT < 0 ? `${press}: Absprung, kurz vor der Kante` : '';
		if (j.phase === 'air' && j.landT < 0) {
			if (j.landNow()) return `${press}: landen!`;
			if (j.advice > 0) return this.touch ? 'Links nach oben ziehen: nach vorne' : '↑ nach vorne lehnen';
			if (j.advice < 0) return this.touch ? 'Links nach unten ziehen: zurück' : '↓ zurücklehnen';
			return 'Gut so, Lage halten';
		}
		return '';
	}

	result(j: Jump | null, score?: Score, best = 0) {
		const el = $('result');
		el.hidden = !j;
		if (!j || !score) return;
		const sorted = [...score.marks].sort((a, b) => a - b);
		const out = [score.marks.indexOf(sorted[0]!), score.marks.lastIndexOf(sorted[4]!)];
		const marks = score.marks.map((m, i) => (out.includes(i) ? `<s>${num(m)}</s>` : num(m))).join(' &nbsp;');
		el.innerHTML = `
			<h1>${num(score.distance)} m</h1>
			<dl>
				<dt>Landung</dt><dd>${LANDINGS[j.landing!]}</dd>
				<dt>Absprung</dt><dd>${popText(j)}</dd>
				<dt>Weite</dt><dd>${num(score.distancePoints)}</dd>
				<dt>Haltung</dt><dd>${num(score.stylePoints)}</dd>
			</dl>
			<p>${marks}</p>
			<dl class="total"><dt>Punkte</dt><dd>${num(score.total)}</dd></dl>
			<p>${best ? `Bestweite ${num(best)} m. ` : ''}${this.touch ? 'Rechts tippen' : 'Leertaste'}: nochmals</p>`;
	}
}

function popText(j: Jump) {
	if (j.popError === null) return 'verpasst';
	const ms = Math.round(j.popError * 1000);
	if (Math.abs(ms) <= 20) return 'perfekt';
	return `${Math.abs(ms)} ms zu ${ms < 0 ? 'früh' : 'spät'}`;
}
