<?php

// runs on the server, sent there by tools/records.mjs: `list` the ten best jumps of each hill, or `remove <id>`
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
// before the server knows of a second hill there's no such column
$hill = in_array('hill', array_column($db->query('PRAGMA table_info(results)')->fetchAll(), 'name'), true) ? 'hill' : "'oberstdorf'";
echo json_encode($db->query("SELECT * FROM (SELECT id, distance, seed, across, moves, rules, created_at, $hill AS hill, ROW_NUMBER() OVER (PARTITION BY $hill ORDER BY distance DESC, id) AS place FROM results) WHERE place <= 10 ORDER BY hill, place")->fetchAll());
