<?php
require_once dirname(__DIR__) . '/cli_guard.php';
require_once($GLOBALS['scenario_root'].'/functions.php');
$vvz_kunde = get_kunde_id_by_db_name($GLOBALS['dbname']);
rquery('UPDATE vvz_global.kundendaten SET urlname = "covstart" WHERE id = ' . esc($vvz_kunde));
$_SERVER['REDIRECT_URL'] = '/v/covstart/';
unset($GLOBALS['no_selftest'], $GLOBALS['no_selftest_force']);
include($GLOBALS['scenario_root'].'/mysql.php');
rquery('UPDATE vvz_global.kundendaten SET urlname = NULL WHERE id = ' . esc($vvz_kunde));
