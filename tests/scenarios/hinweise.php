<?php
require_once dirname(__DIR__) . '/cli_guard.php';
$variant = $GLOBALS['scenario_variant'];
if($variant === 'direct') {
	$GLOBALS['user_role_id'] = 1;
	$GLOBALS['logged_in_user_id'] = 1;
	$GLOBALS['submenu_id'] = 1;
	include($GLOBALS['scenario_root'].'/hinweise.php');
} else {
	require_once($GLOBALS['scenario_root'].'/functions.php');
	if($variant === 'allowed') {
		$GLOBALS['user_role_id'] = 1;
		$GLOBALS['logged_in_user_id'] = 1;
		$GLOBALS['memoize'] = array();
		$GLOBALS['user_role_cache'] = array();
		$GLOBALS['submenu_id'] = 1;
		unset($GLOBALS['this_page_number']);
		include($GLOBALS['scenario_root'].'/hinweise.php');
	} else if($variant === 'redirect_page') {
		$GLOBALS['user_role_id'] = 999999;
		$GLOBALS['logged_in_user_id'] = 1;
		$GLOBALS['memoize'] = array();
		$GLOBALS['user_role_cache'] = array();
		$_GET['page'] = 1;
		unset($GLOBALS['this_page_number'], $GLOBALS['submenu_id']);
		include($GLOBALS['scenario_root'].'/hinweise.php');
	} else if($variant === 'redirect_admin') {
		$GLOBALS['user_role_id'] = 999999;
		$GLOBALS['logged_in_user_id'] = 1;
		$GLOBALS['memoize'] = array();
		$GLOBALS['user_role_cache'] = array();
		$_GET['page'] = 'abc';
		unset($GLOBALS['this_page_number'], $GLOBALS['submenu_id']);
		include($GLOBALS['scenario_root'].'/hinweise.php');
	} else if($variant === 'admin_no_page') {
		$GLOBALS['user_role_id'] = 1;
		$GLOBALS['logged_in_user_id'] = 1;
		$GLOBALS['memoize'] = array();
		$GLOBALS['user_role_cache'] = array();
		$_SERVER['SCRIPT_NAME'] = '/admin.php';
		$_GET = array();
		unset($GLOBALS['this_page_number'], $GLOBALS['submenu_id']);
		include($GLOBALS['scenario_root'].'/hinweise.php');
	} else {
		$GLOBALS['user_role_id'] = 999999;
		$GLOBALS['logged_in_user_id'] = 1;
		$GLOBALS['memoize'] = array();
		$GLOBALS['user_role_cache'] = array();
		$_SERVER['SCRIPT_NAME'] = '/startseite.php';
		unset($GLOBALS['this_page_number'], $GLOBALS['submenu_id']);
		include($GLOBALS['scenario_root'].'/hinweise.php');
	}
}
