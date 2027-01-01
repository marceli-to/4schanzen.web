/** the wind of one jump: how it blows along the hill and across it, with gusts and holes that lie in the way */

/** m/s; along: from the front and up the hill (+, carries) or from behind (−, presses down); side: to the right (+) or the left (−) */
export interface Air {
	along: number;
	side: number;
}

type Range = readonly [number, number];

/** how windy it is on a hill; m/s and m */
export interface Windy {
	/** the steady wind along the hill, and the most there is from the side */
	along: Range;
	side: number;
	/** the gusts: one in each of these stretches (m from the edge) */
	gusts: readonly Range[];
	reach: Range;
	gustAlong: Range;
	gustSide: Range;
	/** it also changes while time goes by */
	slow: number;
}

/** wherever the hill has no wind of its own (HillSpec.wind) */
export const W = {
	along: [-1.8, 0.6],
	side: 0.55,
	gusts: [[24, 52], [58, 86], [92, 122]],
	reach: [11, 18],
	gustAlong: [0.4, 1.3],
	gustSide: [0.6, 1.6],
	slow: 0.3,
} as const satisfies Windy;

export class Wind {
	private readonly along: number;
	private readonly side: number;
	private readonly phase: number;
	private readonly slow: number;
	/** m from the edge, where it's measured for the display */
	private readonly boards: number[];
	private readonly gusts: { x: number; reach: number; along: number; side: number }[];

	/** `fixed`: this wind and no other, without gusts; `across` false: only along the hill, for the first jumps; `windy`: how much of it there is here */
	constructor(random: () => number = Math.random, fixed?: Air, private readonly across = true, windy: Windy = W) {
		const between = ([a, b]: readonly [number, number]) => a + (b - a) * random();
		const sign = () => (random() < 0.5 ? -1 : 1);
		this.along = fixed ? fixed.along : between(windy.along);
		this.side = fixed ? fixed.side : windy.side * (random() * 2 - 1);
		this.phase = random() * Math.PI * 2;
		this.slow = fixed ? 0 : windy.slow;
		this.gusts = fixed ? [] : windy.gusts.map((at) => ({ x: between(at), reach: between(windy.reach), along: sign() * between(windy.gustAlong), side: sign() * between(windy.gustSide) }));
		const end = windy.gusts.at(-1)![1];
		this.boards = [20, 45, 70, 95, 120].map((x) => (windy === W ? x : (x / 120) * end));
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
		const at = this.boards.map((x) => this.at(x, t));
		const mean = (of: (a: Air) => number) => at.reduce((s, a) => s + of(a), 0) / at.length;
		return { along: mean((a) => a.along), side: mean((a) => a.side) };
	}
}

export const CALM = { along: 0, side: 0 };
