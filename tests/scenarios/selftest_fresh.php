<?php
require_once dirname(__DIR__) . '/cli_guard.php';
require_once($GLOBALS['scenario_root'].'/functions.php');
require_once($GLOBALS['scenario_root'].'/selftest.php');
$fresh = 'db_vvz_covfresh';
rquery('DROP DATABASE IF EXISTS `' . $fresh . '`');
rquery('INSERT IGNORE INTO vvz_global.kundendaten (anrede, universitaet, name, ort, plz, strasse, email, dbname, urlname, plan_id) VALUES ("Hallo", "CovUni", "Cov", "Ort", "01067", "Str", "cov@example.org", "' . $fresh . '", "covfresh", 1)');
$GLOBALS['dbname'] = $fresh;
$GLOBALS['no_selftest'] = 0;
$GLOBALS['no_selftest_force'] = 0;
// Ensure the fresh install has an admin user/session compatible path.
$_SERVER['HTTP_HOST'] = 'localhost';
$_SERVER['REQUEST_URI'] = '/';
selftest();
