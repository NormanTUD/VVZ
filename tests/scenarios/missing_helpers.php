<?php
require_once dirname(__DIR__) . '/cli_guard.php';
if(!function_exists('get_startseitentext')) {
	function get_startseitentext() {
		return !empty($GLOBALS['cov_startseitentext']);
	}
}
require_once($GLOBALS['scenario_root'].'/functions.php');
$GLOBALS['logged_in_user_id'] = 1;
$GLOBALS['user_role_id'] = 1;
$GLOBALS['cov_startseitentext'] = 1;
update_startseitentext('CovStartText1');
$GLOBALS['cov_startseitentext'] = 0;
update_startseitentext('CovStartText2');
