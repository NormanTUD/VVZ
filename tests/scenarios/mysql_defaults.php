<?php
require_once dirname(__DIR__) . '/cli_guard.php';
require_once($GLOBALS['scenario_root'].'/functions.php');
unset($GLOBALS['no_selftest'], $GLOBALS['no_selftest_force']);
include($GLOBALS['scenario_root'].'/mysql.php');
