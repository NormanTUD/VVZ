<?php
require_once dirname(__DIR__) . '/cli_guard.php';
require_once($GLOBALS['scenario_root'].'/functions.php');
require_once($GLOBALS['scenario_root'].'/startseite_functions.php');
$GLOBALS['logged_in_user_id'] = 1;
$GLOBALS['user_role_id'] = new stdClass();
$GLOBALS['logged_in_data'] = array(1, 'Admin', 1);
logged_in_stuff();
