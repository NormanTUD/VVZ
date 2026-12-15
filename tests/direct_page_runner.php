<?php
require_once(__DIR__ . '/cli_guard.php');

$page = isset($argv[1]) ? $argv[1] : '';
if ($page === '' || !is_file($page)) {
	fwrite(STDERR, "Page not found: $page\n");
	exit(2);
}
$page = realpath($page);
$root = realpath(__DIR__ . '/..');

$GLOBALS['no_selftest'] = 1;
$GLOBALS['no_selftest_force'] = 1;

$_SERVER['HTTP_HOST'] = 'localhost';
$_SERVER['SERVER_NAME'] = 'localhost';
$_SERVER['REMOTE_ADDR'] = '127.0.0.1';
$_SERVER['REQUEST_METHOD'] = 'GET';
$_SERVER['REQUEST_URI'] = '/pages/' . basename($page);
$_SERVER['SCRIPT_NAME'] = '/pages/' . basename($page);
$_SERVER['PHP_SELF'] = '/pages/' . basename($page);
$_SERVER['QUERY_STRING'] = '';
$_GET = array();
$_POST = array();
$_COOKIE = array();
$_FILES = array();

chdir(dirname($page));

$status = 'OK';
try {
	include($page);
} catch (\Throwable $e) {
	$status = 'EXCEPTION: ' . get_class($e) . ': ' . $e->getMessage();
}
fwrite(STDOUT, "\nDIRECT_PAGE_STATUS: " . $status . "\n");
