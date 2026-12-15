<?php
/*
 * Execute a standalone scenario file in an isolated PHP process.
 * Used for coverage of code paths that call exit()/die() or mutate global
 * process state (headers, config, selftest on a fresh database, ...).
 */
require_once(__DIR__ . '/cli_guard.php');

$scenario = isset($argv[1]) ? $argv[1] : '';
$variant = isset($argv[2]) ? $argv[2] : 'default';
$root = realpath(__DIR__ . '/..');
$file = __DIR__ . '/scenarios/' . basename($scenario) . '.php';
if ($scenario === '' || !is_file($file)) {
	fwrite(STDERR, "Scenario not found: $scenario\n");
	exit(2);
}

$GLOBALS['no_selftest'] = 1;
$GLOBALS['no_selftest_force'] = 1;
$GLOBALS['scenario_variant'] = $variant;
$GLOBALS['scenario_root'] = $root;

$_SERVER['HTTP_HOST'] = 'localhost';
$_SERVER['SERVER_NAME'] = 'localhost';
$_SERVER['REMOTE_ADDR'] = '127.0.0.1';
$_SERVER['REQUEST_METHOD'] = 'GET';
$_SERVER['REQUEST_URI'] = '/startseite';
$_SERVER['SCRIPT_NAME'] = '/startseite.php';
$_SERVER['PHP_SELF'] = '/startseite.php';
$_SERVER['QUERY_STRING'] = '';
$_SERVER['HTTP_USER_AGENT'] = 'VVZ-Coverage';
$_GET = array();
$_POST = array();
$_COOKIE = array();
$_FILES = array();

chdir($root);

$status = 'OK';
try {
	require($file);
} catch (\Throwable $e) {
	$status = 'EXCEPTION: ' . get_class($e) . ': ' . $e->getMessage();
}
fwrite(STDOUT, "\nSCENARIO_STATUS: " . $status . "\n");
