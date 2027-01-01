<?php

/**
 * The record of everybody: hands out tickets and takes results. No names, no accounts, no addresses.
 *
 * POST {"do":"ticket", hill}                                    → {ticket, seed, record}
 * POST {"do":"result", ticket, distance, across, moves, rules}  → {record, isRecord}
 *
 * Every hill has a record of its own. The ticket says which hill it is for.
 *
 * A ticket is signed, valid once and for an hour, and only after the time the jump took. That stops made-up requests,
 * not a determined cheat: the moves are kept so a record can be jumped again and checked (tools/records.mjs).
 * The data lies beside the web root, where nobody can fetch it and a deploy doesn't touch it.
 */

declare(strict_types=1);

const HOUR = 3600;
const STEPS_PER_SECOND = 120;
/** steps on the inrun and in the air: no jump is shorter */
const MIN_STEPS = 600;
/** the hills (src/world/hills.ts), and m no jump there reaches; the physics gives a little over 145 and 255 with the best wind */
const MAX_DISTANCE = ['oberstdorf' => 155, 'vikersund' => 275];
/** of whoever doesn't say: there was only this one at first */
const FIRST_HILL = 'oberstdorf';
const MAX_BODY = 60_000;
/** results a minute, of everybody together */
const MAX_PER_MINUTE = 120;
/** so many of the best on each hill keep their moves */
const KEEP_MOVES = 50;

ini_set('display_errors', '0');
header('Content-Type: application/json');
header('Cache-Control: no-store');

function answer(int $status, array $body): never
{
	http_response_code($status);
	echo json_encode($body);
	exit;
}

function dataDir(): string
{
	$dir = getenv('SIMI_DATA') ?: dirname(__DIR__) . '/data';
	if (!is_dir($dir) && !mkdir($dir, 0700, true) && !is_dir($dir)) {
		throw new RuntimeException('no data folder');
	}
	return $dir;
}

/** made on the first request */
function secret(): string
{
	$file = dataDir() . '/secret';
	if (!is_file($file)) {
		$own = $file . '.' . bin2hex(random_bytes(6));
		file_put_contents($own, bin2hex(random_bytes(32)));
		chmod($own, 0600);
		// whoever is first wins, the others use theirs
		@link($own, $file);
		unlink($own);
	}
	$secret = (string) file_get_contents($file);
	if (strlen($secret) !== 64) {
		throw new RuntimeException('no secret');
	}
	return $secret;
}

function db(): PDO
{
	$db = new PDO('sqlite:' . dataDir() . '/results.sqlite', options: [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC, PDO::ATTR_TIMEOUT => 5]);
	$db->exec('CREATE TABLE IF NOT EXISTS results (
		id INTEGER PRIMARY KEY,
		ticket TEXT NOT NULL UNIQUE,
		distance REAL NOT NULL,
		seed INTEGER NOT NULL,
		across INTEGER NOT NULL,
		moves TEXT,
		rules TEXT NOT NULL,
		created_at INTEGER NOT NULL,
		hill TEXT NOT NULL DEFAULT \'oberstdorf\'
	)');
	addHill($db);
	$db->exec('CREATE INDEX IF NOT EXISTS results_hill ON results (hill, distance DESC, id)');
	$db->exec('CREATE INDEX IF NOT EXISTS results_created ON results (created_at)');
	return $db;
}

/** results from before there was a second hill are all the first one's; they stay */
function addHill(PDO $db): void
{
	$has = fn () => in_array('hill', array_column($db->query('PRAGMA table_info(results)')->fetchAll(), 'name'), true);
	if ($has()) {
		return;
	}
	// two requests at once: the second one waits, and looks again
	$db->exec('BEGIN IMMEDIATE');
	if (!$has()) {
		$db->exec("ALTER TABLE results ADD COLUMN hill TEXT NOT NULL DEFAULT 'oberstdorf'");
	}
	$db->exec('COMMIT');
}

function record(PDO $db, string $hill): ?float
{
	$query = $db->prepare('SELECT MAX(distance) FROM results WHERE hill = ?');
	$query->execute([$hill]);
	$best = $query->fetchColumn();
	return $best === null || $best === false ? null : (float) $best;
}

function sign(string $what): string
{
	return hash_hmac('sha256', $what, secret());
}

/** how many steps the moves last; 0: they aren't moves */
function steps(mixed $moves): int
{
	if (!is_array($moves) || !array_is_list($moves)) {
		return 0;
	}
	$steps = 0;
	foreach ($moves as $move) {
		if (!is_array($move) || !array_is_list($move) || count($move) !== 4) {
			return 0;
		}
		[$n, $lean, $steer, $action] = $move;
		if (!is_int($n) || $n < 1 || $n > HOUR * STEPS_PER_SECOND || !in_array($action, [0, 1], true)) {
			return 0;
		}
		foreach ([$lean, $steer] as $way) {
			if ((!is_int($way) && !is_float($way)) || abs($way) > 1) {
				return 0;
			}
		}
		$steps += $n;
	}
	return $steps;
}

function ticket(array $in): never
{
	$hill = $in['hill'] ?? FIRST_HILL;
	if (!is_string($hill) || !isset(MAX_DISTANCE[$hill])) {
		answer(400, ['error' => 'hill']);
	}
	$seed = random_int(0, 0xFFFFFFFF);
	$what = implode('.', [bin2hex(random_bytes(8)), $seed, time(), $hill]);
	answer(200, ['ticket' => $what . '.' . sign($what), 'seed' => $seed, 'record' => record(db(), $hill)]);
}

function result(array $in): never
{
	$ticket = $in['ticket'] ?? null;
	if (!is_string($ticket) || !preg_match('/^([0-9a-f]{16})\.(\d{1,10})\.(\d{1,12})(?:\.([a-z]+))?\.([0-9a-f]{64})$/D', $ticket, $part)) {
		answer(400, ['error' => 'ticket']);
	}
	[, $id, $seed, $since, $hill, $signature] = $part;
	// without a hill: handed out just before there was a second one
	if (!hash_equals(sign("$id.$seed.$since" . ($hill === '' ? '' : ".$hill")), $signature)) {
		answer(403, ['error' => 'ticket']);
	}
	$hill = $hill ?: FIRST_HILL;
	$age = time() - (int) $since;
	$steps = steps($in['moves'] ?? null);
	// 2 s: both clocks count whole seconds
	if ($age > HOUR || $steps < MIN_STEPS || $age + 2 < $steps / STEPS_PER_SECOND) {
		answer(422, ['error' => 'time']);
	}
	$distance = $in['distance'] ?? null;
	$half = is_int($distance) || is_float($distance) ? $distance * 2 : 0.1;
	if ($half != floor($half) || $distance <= 0 || $distance > MAX_DISTANCE[$hill]) {
		answer(422, ['error' => 'distance']);
	}
	$rules = $in['rules'] ?? null;
	if (!is_string($rules) || !preg_match('/^[0-9a-f]{8}$/D', $rules) || !is_bool($in['across'] ?? null)) {
		answer(400, ['error' => 'rules']);
	}
	// a practice jump, without wind from the side
	if (!$in['across']) {
		answer(422, ['error' => 'practice']);
	}

	$db = db();
	// one after the other, so two can't both be the record
	$db->exec('BEGIN IMMEDIATE');
	$lately = $db->prepare('SELECT COUNT(*) FROM results WHERE created_at > ?');
	$lately->execute([time() - 60]);
	if ($lately->fetchColumn() >= MAX_PER_MINUTE) {
		answer(429, ['error' => 'busy']);
	}
	$used = $db->prepare('SELECT 1 FROM results WHERE ticket = ?');
	$used->execute([$id]);
	if ($used->fetchColumn()) {
		answer(409, ['error' => 'used']);
	}
	$before = record($db, $hill);
	$db->prepare('INSERT INTO results (ticket, distance, seed, across, moves, rules, created_at, hill) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
		->execute([$id, $distance, (int) $seed, (int) $in['across'], json_encode($in['moves']), $rules, time(), $hill]);
	$db->prepare('UPDATE results SET moves = NULL WHERE hill = ? AND moves IS NOT NULL AND id NOT IN (SELECT id FROM results WHERE hill = ? ORDER BY distance DESC, id LIMIT ' . KEEP_MOVES . ')')
		->execute([$hill, $hill]);
	$db->exec('COMMIT');
	answer(200, ['record' => max($distance, $before ?? 0), 'isRecord' => $before === null || $distance > $before]);
}

try {
	if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
		answer(405, ['error' => 'POST']);
	}
	$body = (string) file_get_contents('php://input', length: MAX_BODY + 1);
	$in = strlen($body) > MAX_BODY ? null : json_decode($body, true, 6);
	match (is_array($in) ? $in['do'] ?? null : null) {
		'ticket' => ticket($in),
		'result' => result($in),
		default => answer(400, ['error' => 'do']),
	};
} catch (Throwable $e) {
	error_log('4schanzen api: ' . $e->getMessage());
	answer(500, ['error' => 'server']);
}
