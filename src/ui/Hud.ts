import { T, type Jump } from '../game/Jump';
import type { Score } from '../game/score';

const $ = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as E;
const num = (v: number) => v.toFixed(1).replace('.', ',');

/** ° shown on the bar, from the bottom (tipping over) to the top (upright) */
const SHOW = [0, 76] as const;
const at = (deg: number) => 100 - Math.min(100, Math.max(0, ((deg - SHOW[0]) / (SHOW[1] - SHOW[0])) * 100));

const LANDINGS = { telemark: 'Telemark', 'two-feet': 'Beidbeinig gelandet', fall: 'Sturz' };

export class Hud {
	private touch = matchMedia('(pointer: coarse)').matches;

	constructor() {
		const good = document.querySelector<HTMLElement>('.bar .good')!;
		good.style.top = `${at(T.best + 6)}%`;
		good.style.height = `${at(T.best - 6) - at(T.best + 6)}%`;
		// up is upright, as the jumper's body is
		const [top, bottom] = document.querySelectorAll<HTMLElement>('#angle span');
		top!.textContent = 'zu steil';
		bottom!.textContent = 'zu flach';
	}

	update(j: Jump) {
		$('speed').textContent = String(Math.round(j.speed * 3.6));
		$('distance-line').hidden = j.phase === 'bar' || j.phase === 'inrun';
		$('distance').textContent = num(j.landing ? j.distance : Math.max(0, j.hill.distanceAt(j.x)));
		$('angle').hidden = j.phase !== 'air';
		$('needle').style.top = `${at(j.attack)}%`;
		$('hint').textContent = this.hint(j);
	}

	private hint(j: Jump) {
		const press = this.touch ? 'Rechts tippen' : 'Leertaste';
		if (j.phase === 'bar') return `${press}: los`;
		if (j.phase === 'inrun') return j.popT < 0 ? `${press}: Absprung, kurz vor der Kante` : '';
		if (j.phase === 'air' && j.landT < 0) return this.touch ? 'Links ziehen: Lage halten. Rechts tippen: Landung' : '↑ Vorlage, ↓ Rücklage. Leertaste: Landung';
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
