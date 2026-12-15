<?php
require_once dirname(__DIR__) . '/cli_guard.php';
require_once($GLOBALS['scenario_root'].'/functions.php');
start_transaction();
$GLOBALS['logged_in_user_id'] = 1;
$GLOBALS['user_role_id'] = 999999;
$GLOBALS['user_role_cache'] = array();
$GLOBALS['memoize'] = array();
$variant = $GLOBALS['scenario_variant'];
$_GET = array();
$_POST = array();
if($variant === 'ajax') {
	$_GET['ajax'] = '1';
}
chdir($GLOBALS['scenario_root'].'/pages');
include($GLOBALS['scenario_root'].'/pages/studienordnung_import.php');
