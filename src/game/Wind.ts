/** the wind of one jump: how it blows along the hill and across it, with gusts and holes that lie in the way */

/** m/s; along: from the front and up the hill (+, carries) or from behind (−, presses down); side: to the right (+) or the left (−) */
export interface Air {
	along: number;
	side: number;
}

/** how windy it is; m/s and m */
export const W = {
	along: [-1.8, 0.6],
	side: 0.55,
	/** the gusts: one in each of these stretches (m from the edge) */
	gusts: [[24, 52], [58, 86], [92, 122]],
	reach: [11, 18],
	gustAlong: [0.4, 1.3],
	gustSide: [0.6, 1.6],
	/** it also changes while time goes by */
	slow: 0.3,
} as const;

export class Wind {
	private readonly along: number;
	private readonly side: number;
	private readonly phase: number;
	private readonly slow: number;
	private readonly gusts: { x: number; reach: number; along: number; side: number }[];

	/** `fixed`: this wind and no other, without gusts; `across` false: only along the hill, for the first jumps; `stretch`: of the gusts' places, 1 on a hill with K 120 */
	constructor(random: () => number = Math.random, fixed?: Air, private readonly across = true, private readonly stretch = 1) {
		const between = ([a, b]: readonly [number, number]) => a + (b - a) * random();
		const sign = () => (random() < 0.5 ? -1 : 1);
		this.along = fixed ? fixed.along : between(W.along);
		this.side = fixed ? fixed.side : W.side * (random() * 2 - 1);
		this.phase = random() * Math.PI * 2;
		this.slow = fixed ? 0 : W.slow;
		this.gusts = fixed ? [] : W.gusts.map((at) => ({ x: between(at) * stretch, reach: between(W.reach), along: sign() * between(W.gustAlong), side: sign() * between(W.gustSide) }));
	}

	/** x: m from the edge, t: s */
	at(x: number, t: number): Air {
		const slow = this.slow * Math.sin(t * 0.5 + this.phase);
		const air = { along: this.along + slow, side: this.side + slow };
		for (const g of this.gusts) {
			const d = Math.abs(x - g.x) / g.reach;
			if (d >= 1) continue;
			const f = Math.cos((d * Math.PI) / 2) ** 2;
			air.along += g.along * f;
			air.side += g.side * f;
		}
		if (!this.across) air.side = 0;
		return air;
	}

	/** 0..1, how much of a gust or a hole is here: to be heard */
	gust(x: number) {
		return Math.max(0, ...this.gusts.map((g) => 1 - Math.abs(x - g.x) / g.reach));
	}

	/** over the whole hill, as the boards beside it show it */
	mean(t: number): Air {
		const at = [20, 45, 70, 95, 120].map((x) => this.at(x * this.stretch, t));
		const mean = (of: (a: Air) => number) => at.reduce((s, a) => s + of(a), 0) / at.length;
		return { along: mean((a) => a.along), side: mean((a) => a.side) };
	}
}

export const CALM = { along: 0, side: 0 };
