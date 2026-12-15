<?php
require_once dirname(__DIR__) . '/cli_guard.php';
require_once($GLOBALS['scenario_root'].'/functions.php');
$GLOBALS['no_selftest'] = 0;
rquery('DROP VIEW IF EXISTS vvz_global.view_rechnung');
$_SERVER['HTTP_COOKIE'] = 'a=b; c=d';
selftest_startpage();
