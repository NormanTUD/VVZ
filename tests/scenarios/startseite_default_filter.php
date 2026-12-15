<?php
require_once dirname(__DIR__) . '/cli_guard.php';
if(!function_exists('vvz_filter_keys')) {
	function vvz_filter_keys() {
		return array('cov_custom_filter');
	}
}
require_once($GLOBALS['scenario_root'].'/startseite_functions.php');
$_GET = array('cov_custom_filter' => 'abc');
ob_start();
show_active_filter_summary();
ob_end_clean();
