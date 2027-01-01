import { spawn, spawnSync } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';

const PORT = 5193;
const php = spawnSync('php', ['-v']).status === 0;

// the real script on PHP's own server, with a database of its own
describe.skipIf(!php)('the record on the server', () => {
	let data;
	let server;
	const post = async (body, raw = false) => {
		const res = await fetch(`http://127.0.0.1:${PORT}/api.php`, { method: 'POST', body: raw ? body : JSON.stringify(body) });
		return { status: res.status, ...(await res.json()) };
	};
	const moves = [[1200, 0, 0, 0], [1, 0, 0, 1]];
	/** a ticket as the server gives it, handed out `ago` seconds ago */
	const ticket = (ago = 60, hill = '', id = Math.random().toString(16).slice(2, 18).padEnd(16, '0')) => {
		const what = `${id}.12345.${Math.floor(Date.now() / 1000) - ago}${hill && `.${hill}`}`;
		return `${what}.${createHmac('sha256', readFileSync(join(data, 'secret'), 'utf8')).update(what).digest('hex')}`;
	};
	const result = (over = {}) => post({ do: 'result', ticket: ticket(), distance: 120.5, across: true, moves, rules: '0123abcd', ...over });

	beforeAll(async () => {
		data = mkdtempSync(join(tmpdir(), 'simi-'));
		server = spawn('php', ['-S', `127.0.0.1:${PORT}`, '-t', 'public'], { env: { ...process.env, SIMI_DATA: data }, stdio: 'ignore' });
		for (let i = 0; i < 100; i++) {
			if (await fetch(`http://127.0.0.1:${PORT}/api.php`).then(() => true, () => false)) return;
			await new Promise((done) => setTimeout(done, 50));
		}
		throw new Error('php did not start');
	});
	afterAll(() => {
		server?.kill();
		if (data) rmSync(data, { recursive: true });
	});

	test('gives a ticket, takes a result, knows the record', async () => {
		const first = await post({ do: 'ticket' });
		expect(first).toMatchObject({ status: 200, record: null });
		expect(first.ticket.split('.')[1]).toBe(String(first.seed));
		expect(await result()).toEqual({ status: 200, record: 120.5, isRecord: true });
		expect(await result({ distance: 110 })).toEqual({ status: 200, record: 120.5, isRecord: false });
		expect(await result()).toMatchObject({ isRecord: false });
		expect(await result({ distance: 131 })).toEqual({ status: 200, record: 131, isRecord: true });
		expect((await post({ do: 'ticket' })).record).toBe(131);
	});
	test('every hill has its own record', async () => {
		const far = { ticket: ticket(60, 'vikersund'), distance: 231.5 };
		expect((await post({ do: 'ticket', hill: 'vikersund' })).record).toBe(null);
		expect(await result(far)).toEqual({ status: 200, record: 231.5, isRecord: true });
		expect((await post({ do: 'ticket', hill: 'vikersund' })).record).toBe(231.5);
		expect((await post({ do: 'ticket', hill: 'oberstdorf' })).record).toBe(131);
		// too far for the one, or for both; no such hill; the ticket is for another one
		expect((await result({ ticket: ticket(60, 'oberstdorf'), distance: 231.5 })).status).toBe(422);
		expect((await result({ ticket: ticket(60, 'vikersund'), distance: 280 })).status).toBe(422);
		expect((await post({ do: 'ticket', hill: 'planica' })).status).toBe(400);
		expect((await result({ ticket: ticket(60, 'oberstdorf').replace('oberstdorf', 'vikersund') })).status).toBe(403);
	});
	test('a ticket counts once', async () => {
		const once = ticket();
		expect((await result({ ticket: once })).status).toBe(200);
		expect((await result({ ticket: once, distance: 140 })).status).toBe(409);
	});
	test('turns away what is no jump', async () => {
		const real = ticket();
		const fresh = (await post({ do: 'ticket' })).ticket;
		for (const [bad, status] of [
			[{ ticket: undefined }, 400],
			[{ ticket: real.replace('.12345.', '.12346.') }, 403],
			[{ ticket: real.slice(0, -1) + (real.endsWith('0') ? '1' : '0') }, 403],
			// before the jump can be over, or long after
			[{ ticket: fresh }, 422],
			[{ ticket: ticket(4000) }, 422],
			[{ distance: 160 }, 422],
			[{ distance: 120.3 }, 422],
			[{ distance: '140' }, 422],
			[{ distance: -1 }, 422],
			[{ moves: [] }, 422],
			[{ moves: [[100, 0, 0, 0]] }, 422],
			[{ moves: [[1200, 5, 0, 0]] }, 422],
			[{ moves: 'x' }, 422],
			[{ rules: "' OR 1" }, 400],
			[{ across: 1 }, 400],
			// a practice jump
			[{ across: false }, 422],
		])
			expect((await result(bad)).status, JSON.stringify(bad)).toBe(status);
		expect((await post('{', true)).status).toBe(400);
		expect((await post('x'.repeat(70000), true)).status).toBe(400);
		expect((await post({ do: 'ticket' })).record).toBe(131);
	});
});

test.skipIf(!php)('results from before there was a second hill stay, as Oberstdorf\'s', async () => {
	const data = mkdtempSync(join(tmpdir(), 'simi-'));
	// the table as it was
	const old = `$db = new PDO('sqlite:' . $argv[1]);
		$db->exec('CREATE TABLE results (id INTEGER PRIMARY KEY, ticket TEXT NOT NULL UNIQUE, distance REAL NOT NULL, seed INTEGER NOT NULL, across INTEGER NOT NULL, moves TEXT, rules TEXT NOT NULL, created_at INTEGER NOT NULL)');
		$db->exec("INSERT INTO results (ticket, distance, seed, across, moves, rules, created_at) VALUES ('a', 141.5, 1, 1, '[]', '0123abcd', 1), ('b', 120, 2, 1, '[]', '0123abcd', 2)");`;
	expect(spawnSync('php', ['-r', old, join(data, 'results.sqlite')]).status).toBe(0);
	const list = () => JSON.parse(spawnSync('php', ['tools/records.php', join(data, 'results.sqlite'), 'list'], { encoding: 'utf8' }).stdout);
	const before = list();
	expect(before.map((r) => [r.distance, r.hill])).toEqual([[141.5, 'oberstdorf'], [120, 'oberstdorf']]);
	const server = spawn('php', ['-S', `127.0.0.1:${PORT + 1}`, '-t', 'public'], { env: { ...process.env, SIMI_DATA: data, PHP_CLI_SERVER_WORKERS: '4' }, stdio: 'ignore', detached: true });
	try {
		const ask = (hill) => fetch(`http://127.0.0.1:${PORT + 1}/api.php`, { method: 'POST', body: JSON.stringify({ do: 'ticket', hill }) }).then((r) => r.json());
		for (let i = 0; i < 100 && !(await fetch(`http://127.0.0.1:${PORT + 1}/favicon.svg`).then(() => true, () => false)); i++) await new Promise((done) => setTimeout(done, 50));
		// all at once: only one of them may change the table
		const all = await Promise.all(Array.from({ length: 12 }, (_, i) => ask(i % 2 ? 'vikersund' : 'oberstdorf')));
		expect(all.map((a) => a.record)).toEqual(all.map((_, i) => (i % 2 ? null : 141.5)));
		expect(list()).toEqual(before);
	} finally {
		// its workers too: they'd keep the port, and answer the next run
		process.kill(-server.pid);
		rmSync(data, { recursive: true });
	}
});
