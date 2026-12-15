<?php
require_once dirname(__DIR__) . '/cli_guard.php';
$variant = $GLOBALS['scenario_variant'];
if(!function_exists('stderrw')) {
	function stderrw($s) { }
}
if($variant === 'no_show_output') {
	$GLOBALS['submit_php'] = 1;
	$GLOBALS['error'] = array();
	require_once($GLOBALS['scenario_root'].'/config.php');
	dier('Minimal submit error');
} else if($variant === 'unwritable_logs') {
	require_once($GLOBALS['scenario_root'].'/functions.php');
	$tmp = sys_get_temp_dir() . '/vvz-dier-ro-' . getmypid();
	@mkdir($tmp . '/debuglogs', 0777, true);
	@chmod($tmp . '/debuglogs', 0555);
	chdir($tmp);
	$GLOBALS['logged_in_user_id'] = 1;
	dier('Unwritable log test');
} else if($variant === 'mail_catch') {
	require_once($GLOBALS['scenario_root'].'/functions.php');
	unset($GLOBALS['logged_in_user_id']);
	$GLOBALS['from_email'] = 'cov@example.org';
	$GLOBALS['admin_email'] = 'cov@example.org';
	$GLOBALS['dbname'] = 'startpage';
	$GLOBALS['dbh'] = null;
	$_SERVER['HTTP_HOST'] = 'localhost';
	$_SERVER['REQUEST_URI'] = '/startseite';
	set_error_handler(function($severity, $message, $file, $line) {
		if(stripos($message, 'fsockopen') !== false) {
			throw new \ErrorException($message, 0, $severity, $file, $line);
		}
		return false;
	});
	dier('Cov mail error');
} else if($variant === 'submit_bad_error_global') {
	require_once($GLOBALS['scenario_root'].'/functions.php');
	$GLOBALS['submit_php'] = 1;
	$GLOBALS['error'] = 'not-an-array';
	dier('Cov submit bad error global');
}
