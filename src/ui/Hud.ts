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

const LANDINGS = { telemark: 'Telemark', 'two-feet': 'Beidbeinig gelandet', fall: 'Sturz' };

export class Hud {
	private touch = matchMedia('(pointer: coarse)').matches;
	/** says which way to lean: only in the first jumps */
	teach = true;

	constructor() {
		const good = document.querySelector<HTMLElement>('.bar .good')!;
		good.style.top = `${at(T.best - 6)}%`;
		good.style.height = `${at(T.best + 6) - at(T.best - 6)}%`;
		const level = document.querySelector<HTMLElement>('#tilt .good')!;
		level.style.left = `${across(-6)}%`;
		level.style.right = `${across(-6)}%`;
	}

	update(j: Jump) {
		$('speed').textContent = String(Math.round(j.speed * 3.6));
		const air = j.phase === 'air';
		$('distance-line').hidden = !j.landing;
		$('distance').textContent = num(j.distance);
		$('angle').hidden = $('tilt').hidden = $('flown').hidden = !air;
		if (air) $('flown').textContent = `${Math.round(Math.max(0, j.hill.distanceAt(j.x)))} m`;
		$('hint').classList.toggle('air', air);
		$('needle').style.top = `${at(j.attack)}%`;
		$('tilt-needle').style.left = `${across(j.tilt)}%`;
		this.wind(j);
		// written only when it changes: it's read out
		const hint = this.hint(j);
		if ($('hint').textContent !== hint) $('hint').textContent = hint;
		$('hint').classList.toggle('now', j.landNow());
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

	private hint(j: Jump) {
		const press = this.touch ? 'Rechts tippen' : 'Leertaste';
		if (j.phase === 'bar') return `${press}: los`;
		if (j.phase === 'inrun') return j.popT < 0 ? `${press}: Absprung, kurz vor der Kante` : '';
		if (j.phase === 'air' && j.landT < 0) {
			if (j.landNow()) return `${press}: landen!`;
			if (!this.teach) return '';
			if (j.sideAdvice && Math.abs(j.tilt) > Math.abs(j.attack - T.best)) return this.sideHint(j.sideAdvice);
			if (j.advice > 0) return this.touch ? 'Links nach oben ziehen: nach vorne' : '↑ nach vorne lehnen';
			if (j.advice < 0) return this.touch ? 'Links nach unten ziehen: zurück' : '↓ zurücklehnen';
			if (j.sideAdvice) return this.sideHint(j.sideAdvice);
			return 'Gut so, Lage halten';
		}
		return '';
	}

	private sideHint(way: -1 | 1) {
		if (this.touch) return `Links ziehen: nach ${way > 0 ? 'rechts' : 'links'}`;
		return way > 0 ? '→ nach rechts lehnen' : '← nach links lehnen';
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
			<p>${best ? `Bestweite ${num(best)} m. ` : ''}${this.touch ? 'Rechts tippen: nochmals' : 'Leertaste: nochmals (R: jederzeit)'}</p>`;
	}
}

function popText(j: Jump) {
	if (j.popError === null) return 'verpasst';
	const ms = Math.round(j.popError * 1000);
	if (Math.abs(ms) <= 20) return 'perfekt';
	return `${Math.abs(ms)} ms zu ${ms < 0 ? 'früh' : 'spät'}`;
}
