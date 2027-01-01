import type { Tape } from './game/Flight';
import type { HillId } from './world/hills';

/** lets one jump be sent, once; the seed (its wind) comes from the server too */
export interface Ticket {
	ticket: string;
	seed: number;
}

const API = '/api.php';

async function ask<R>(body: object): Promise<R | null> {
	try {
		const res = await fetch(API, { method: 'POST', body: JSON.stringify(body), signal: AbortSignal.timeout(8000) });
		return res.ok ? ((await res.json()) as R) : null;
	} catch {
		// no server, no network: the game goes on without the record
		return null;
	}
}

/** the best distance of everybody on a hill, and the tickets for it (public/api.php) */
export class Records {
	/** m; null: not known, or nobody jumped yet */
	best: number | null = null;
	private next: Ticket | null = null;

	constructor(private readonly hill: HillId) {}

	async fetchTicket() {
		const got = await ask<Ticket & { record: number | null }>({ do: 'ticket', hill: this.hill });
		if (!got) return;
		this.next = { ticket: got.ticket, seed: got.seed };
		this.best = got.record;
	}

	/** for the jump that starts now; null: it can't be sent. The next one is fetched */
	take() {
		const { next } = this;
		this.next = null;
		void this.fetchTicket();
		return next;
	}

	/** true: it's the new record */
	async send(ticket: Ticket, distance: number, tape: Tape, rules: string) {
		const got = await ask<{ record: number; isRecord: boolean }>({ do: 'result', ticket: ticket.ticket, distance, across: tape.across, moves: tape.moves, rules });
		if (got) this.best = got.record;
		return !!got?.isRecord;
	}
}
