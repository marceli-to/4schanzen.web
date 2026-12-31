/**
 * Checks the records: fetches the ten best jumps from the server and jumps them again with the game's own code.
 *   npm run records                  the ten best, real or not
 *   npm run records -- remove 12     removes jump 12; the next best is the record then
 * With `--local`, the ones on this Mac (npm run api).
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { runnerImport } from 'vite';

const HOST = 'pumutuxu@pumutuxu.myhostpoint.ch';
const PHP = '/usr/local/php84/bin/php';
const FILE = '/home/pumutuxu/www/flieg-simi-flieg.kimiyu.ch/data/results.sqlite';
/** m: another browser's sine may differ in the last digit */
const NEAR = 0.5;

const args = process.argv.slice(2).filter((a) => a !== '--local');
const local = process.argv.includes('--local');
const remove = args[0] === 'remove';
if (args.length && !(remove && /^\d+$/.test(args[1] ?? ''))) {
	console.error('Usage: npm run records [-- remove <id>] [--local]');
	process.exit(1);
}

function ask(...what) {
	const input = readFileSync(new URL('./records.php', import.meta.url));
	const [cmd, argv] = local ? ['php', ['--', 'data/results.sqlite', ...what]] : ['ssh', [HOST, PHP, '--', FILE, ...what]];
	const out = spawnSync(cmd, argv, { input, encoding: 'utf8', maxBuffer: 1e8 });
	if (out.status !== 0) throw new Error(out.stderr || out.stdout || `${cmd} failed`);
	return JSON.parse(out.stdout);
}

if (remove) {
	console.log(ask('remove', args[1]) ? `Jump ${args[1]} is removed.` : `There is no jump ${args[1]}.`);
	process.exit(0);
}

const { module: flight } = await runnerImport('/src/game/Flight.ts');
const { module: world } = await runnerImport('/src/world/Hill.ts');
const hill = new world.Hill(world.OBERSTDORF);
const now = flight.rules(hill);
const rows = ask('list');
if (!rows.length) console.log('No jumps yet.');
for (const r of rows) {
	let says;
	if (r.rules !== now) says = '?     jumped with other numbers (T, W or the hill have changed since)';
	else {
		const j = flight.replay(hill, { seed: r.seed, across: !!r.across, moves: JSON.parse(r.moves) });
		const same = j.landing && j.landing !== 'fall' && Math.abs(j.distance - r.distance) <= NEAR;
		says = same ? 'real' : `FAKE  jumped again: ${j.landing ? `${j.distance} m, ${j.landing}` : 'never lands'}`;
	}
	const when = new Date(r.created_at * 1000).toLocaleString('de-CH', { dateStyle: 'short', timeStyle: 'short' });
	console.log(`${String(r.id).padStart(5)}  ${r.distance.toFixed(1).padStart(5)} m  ${when}  ${says}`);
}
