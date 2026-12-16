<?php
require_once dirname(__DIR__) . '/cli_guard.php';
require_once($GLOBALS['scenario_root'].'/functions.php');
require_once($GLOBALS['scenario_root'].'/selftest.php');
$variant = $GLOBALS['scenario_variant'];
if($variant === 'insert_settings') {
	start_transaction();
	rquery('DELETE FROM config WHERE name = "show_empty_modules_in_veranstaltung"');
	$err = insert_settings();
	rollback();
} else if($variant === 'initialized') {
	start_transaction();
	$GLOBALS['memoize'] = array();
	already_initialized('cov_missing');
	initialized('cov_inserted');
	table_exists_and_has_entries('table_that_does_not_exist_cov');
	rollback();
} else if($variant === 'empty_settings') {
	start_transaction();
	rquery('DELETE FROM config');
	insert_settings();
	rollback();
} else if($variant === 'force_reinitialize') {
	$_GET['force_reinitialize'] = 1;
	already_initialized('cov_force');
} else if($variant === 'table_error') {
	$GLOBALS['databases'] = array('cov_missing_table_single' => 'INVALID SQL FOR COV');
	selftest();
}
