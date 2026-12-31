<?php

// runs on the server, sent there by tools/records.mjs: `list` the best jumps, or `remove <id>`
[, $file, $what] = $argv;
if (!is_file($file)) {
	echo '[]';
	exit;
}
$db = new PDO("sqlite:$file", options: [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC, PDO::ATTR_TIMEOUT => 5]);
if ($what === 'remove') {
	$gone = $db->prepare('DELETE FROM results WHERE id = ?');
	$gone->execute([(int) $argv[3]]);
	echo $gone->rowCount();
	exit;
}
echo json_encode($db->query('SELECT id, distance, seed, across, moves, rules, created_at FROM results ORDER BY distance DESC, id LIMIT 10')->fetchAll());
