<?php
require_once __DIR__ . '/../cli_guard.php';
$root = dirname(__DIR__, 2);
$GLOBALS['no_selftest'] = 1;
$GLOBALS['no_selftest_force'] = 1;
require_once $root . '/functions.php';
mysqli_report(MYSQLI_REPORT_OFF);
$dbname = getenv('E2E_DB_NAME') ?: 'db_vvz_fakeuni';
mysqli_select_db($GLOBALS['dbh'], $dbname);
$raw = isset($argv[1]) ? base64_decode($argv[1]) : '';
$payload = json_decode($raw, true);
if (!is_array($payload)) {
	echo json_encode(array('error' => 'invalid payload'));
	exit(1);
}
function e2e_db_out($rows) {
	echo json_encode($rows, JSON_UNESCAPED_UNICODE);
	exit(0);
}
if (isset($payload['lookup'])) {
	$l = $payload['lookup'];
	$table = isset($l['table']) ? (string)$l['table'] : '';
	if (!preg_match('/^[A-Za-z0-9_]+$/', $table)) {
		echo json_encode(array('error' => 'invalid table'));
		exit(1);
	}
	$where = isset($l['where']) && is_array($l['where']) ? $l['where'] : array();
	$parts = array();
	foreach ($where as $col => $val) {
		if (!preg_match('/^[A-Za-z0-9_]+$/', $col)) {
			echo json_encode(array('error' => 'invalid column'));
			exit(1);
		}
		$parts[] = '`' . $col . '` = ' . esc($val);
	}
	$sql = 'SELECT * FROM `' . $table . '`' . ($parts ? ' WHERE ' . implode(' AND ', $parts) : '') . ' LIMIT 20';
	$res = mysqli_query($GLOBALS['dbh'], $sql);
	if (!$res) {
		echo json_encode(array('error' => mysqli_error($GLOBALS['dbh'])));
		exit(1);
	}
	$rows = array();
	while ($row = mysqli_fetch_assoc($res)) $rows[] = $row;
	e2e_db_out($rows);
}
if (isset($payload['sql'])) {
	$sql = (string)$payload['sql'];
	$res = mysqli_query($GLOBALS['dbh'], $sql);
	if (!$res) {
		echo json_encode(array('error' => mysqli_error($GLOBALS['dbh'])));
		exit(1);
	}
	if ($res === true) e2e_db_out(array());
	$rows = array();
	while ($row = mysqli_fetch_assoc($res)) $rows[] = $row;
	e2e_db_out($rows);
}
echo json_encode(array('error' => 'unknown action'));
exit(1);
