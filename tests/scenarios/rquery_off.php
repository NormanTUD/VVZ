<?php
require_once dirname(__DIR__) . '/cli_guard.php';
require_once($GLOBALS['scenario_root'].'/functions.php');
mysqli_report(MYSQLI_REPORT_OFF);
$variant = $GLOBALS['scenario_variant'];
if($variant === 'rquery_throw_dbh') {
	rquery('THIS IS INVALID SQL', 1);
} else if($variant === 'rquery_throw_nodbh') {
	$GLOBALS['dbh'] = null;
	rquery('SELECT 1', 1);
} else if($variant === 'rquery_return_false') {
	rquery('THIS IS INVALID SQL', 0);
} else if($variant === 'simple_query_message') {
	simple_query_success_fail_message('THIS IS INVALID SQL', 'ok', null, 'message fallback');
} else if($variant === 'simple_query_error') {
	simple_query_success_fail_message('THIS IS INVALID SQL', 'ok', 'fail fallback', null);
} else if($variant === 'settings_fail') {
	$GLOBALS['dbname'] = 'no_such_db_for_settings';
	$GLOBALS['settings_cache'] = array();
	set_setting('x', '1', 'd');
	reset_setting('x');
} else if($variant === 'rquery_print') {
	$GLOBALS['rquery_print'] = 1;
	rquery('SELECT 1', 0);
}
