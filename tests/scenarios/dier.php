<?php
require_once dirname(__DIR__) . '/cli_guard.php';
require_once($GLOBALS['scenario_root'].'/functions.php');
$variant = $GLOBALS['scenario_variant'];
if($variant === 'logged_debug') {
	$GLOBALS['logged_in_user_id'] = 1;
	dier('Simple debug value', 0, 1);
} else if($variant === 'logged_array') {
	$GLOBALS['logged_in_user_id'] = 1;
	dier(array('key' => 'value'), 0, 1);
} else if($variant === 'logged_sql') {
	$GLOBALS['logged_in_user_id'] = 1;
	dier('SELECT * FROM language', 1, 1);
} else if($variant === 'submit_throw') {
	$GLOBALS['submit_php'] = 1;
	dier(new Exception('submit boom'));
} else if($variant === 'submit_array') {
	$GLOBALS['submit_php'] = 1;
	dier(array('a' => 1));
} else {
	unset($GLOBALS['logged_in_user_id']);
	$_SERVER['HTTP_HOST'] = 'localhost';
	$_SERVER['REQUEST_URI'] = '/startseite';
	$_POST['referer'] = 'http://example.org';
	dier('Mail error test');
}
