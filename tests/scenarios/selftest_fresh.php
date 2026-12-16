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
// Save global admin rows and test the empty-global-users bootstrap branch.
$vvz_saved_users = array();
$rr = rquery('SELECT id,username,password_sha256,salt,dozent_id,institut_id,enabled,barrierefrei,accepted_public_data FROM vvz_global.users');
while($rw = mysqli_fetch_assoc($rr)) $vvz_saved_users[] = $rw;
$vvz_saved_r2u = array();
$rr = rquery('SELECT role_id,user_id FROM vvz_global.role_to_user');
while($rw = mysqli_fetch_assoc($rr)) $vvz_saved_r2u[] = $rw;
rquery('DELETE FROM vvz_global.role_to_user');
rquery('DELETE FROM vvz_global.users');
// Ensure the fresh install has an admin user/session compatible path.
$_SERVER['HTTP_HOST'] = 'localhost';
$_SERVER['REQUEST_URI'] = '/';
selftest();
// Restore saved global users/role mappings.
foreach($vvz_saved_users as $u) {
	rquery('UPDATE vvz_global.users SET `username` = '.esc($u['username']).', `password_sha256` = '.esc($u['password_sha256']).', `salt` = '.esc($u['salt']).', `dozent_id` = '.esc($u['dozent_id']).', `institut_id` = '.esc($u['institut_id']).', `enabled` = '.esc($u['enabled']).', `barrierefrei` = '.esc($u['barrierefrei']).', `accepted_public_data` = '.esc($u['accepted_public_data']).' WHERE `id` = '.esc($u['id']));
}
foreach($vvz_saved_r2u as $ru) {
	rquery('INSERT IGNORE INTO vvz_global.role_to_user (role_id,user_id) VALUES ('.esc($ru['role_id']).','.esc($ru['user_id']).')');
}
// Recreate modul_voraussetzung branch by dropping it and running selftest again.
rquery('DROP TABLE IF EXISTS `'.$fresh.'`.`modul_voraussetzung`');
$GLOBALS['dbname'] = $fresh;
$GLOBALS['no_selftest'] = 0;
$GLOBALS['no_selftest_force'] = 0;
selftest();
$GLOBALS['dbname'] = $fresh;
add_system_versioning();
rquery('DROP DATABASE IF EXISTS `'.$fresh.'`');
