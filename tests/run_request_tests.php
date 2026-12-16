<?php
/*
 * Exercise the request dispatcher in functions.php.
 *
 * The dispatcher is top-level code that only runs while functions.php is
 * included. To test it without touching the real database we create a
 * disposable clone (db_vvz_reqtest), run each scenario in its own PHP process,
 * and drop the clone afterwards.
 */

require_once(__DIR__ . '/cli_guard.php');

$GLOBALS['no_selftest'] = 1;
$GLOBALS['no_selftest_force'] = 1;
require_once(dirname(__DIR__) . '/functions.php');

if (!isset($GLOBALS['dbh']) || !is_object($GLOBALS['dbh'])) {
	fwrite(STDERR, "No database connection\n");
	exit(3);
}

$source_db = $GLOBALS['dbname'];
$dbh = $GLOBALS['dbh'];
$clone_db = 'db_vvz_reqtest';

function req_query($dbh, $sql)
{
	try {
		return $dbh->query($sql);
	} catch (\Throwable $e) {
		if (getenv('VVZ_REQUEST_DEBUG') === '1') {
			fwrite(STDERR, "DEBUG query failed: " . $e->getMessage() . "\nSQL: " . substr($sql, 0, 300) . "\n");
		}
		return false;
	}
}

$dbh->query('SET FOREIGN_KEY_CHECKS=0');
req_query($dbh, 'DROP DATABASE IF EXISTS `' . $clone_db . '`');
if (!req_query($dbh, 'CREATE DATABASE `' . $clone_db . '` CHARACTER SET utf8mb3 COLLATE utf8mb3_general_ci')) {
	fwrite(STDERR, "Could not create clone database\n");
	exit(3);
}

$tables = array();
$res = $dbh->query("SELECT TABLE_NAME, TABLE_TYPE FROM information_schema.TABLES WHERE TABLE_SCHEMA = '" . $dbh->real_escape_string($source_db) . "'");
while ($res && $row = $res->fetch_row()) {
	$tables[$row[0]] = $row[1];
}

$dbh->select_db($clone_db);
foreach ($tables as $table => $type) {
	if (!in_array($type, array('BASE TABLE', 'SYSTEM VERSIONED'), true)) {
		continue;
	}
	$res = req_query($dbh, 'SHOW CREATE TABLE `' . $source_db . '`.`' . $table . '`');
	$row = $res ? $res->fetch_row() : null;
	if ($row) {
		req_query($dbh, $row[1]);
	}
}

/* Minimal seed so login/session/page navigation works inside the clone. */
$salt = 'reqtestsalt';
$password_hash = hash('sha256', 'test' . $salt);
$seed_queries = array(
	"INSERT IGNORE INTO `institut` (`id`, `name`, `start_nr`) VALUES (1, 'ReqTest-Institut', 1)",
	"INSERT IGNORE INTO `dozent` (`id`, `first_name`, `last_name`, `ausgeschieden`) VALUES (1, 'Admin', 'Istrator', '0')",
	"INSERT IGNORE INTO `role` (`id`, `name`, `beschreibung`) VALUES (1, 'Administrator', 'ReqTest')",
	"INSERT IGNORE INTO `users` (`id`, `username`, `password_sha256`, `salt`, `dozent_id`, `institut_id`, `accepted_public_data`) VALUES (1, 'Admin', '" . $dbh->real_escape_string($password_hash) . "', '" . $dbh->real_escape_string($salt) . "', 1, 1, '0')",
	"INSERT IGNORE INTO `role_to_user` (`role_id`, `user_id`) VALUES (1, 1)",
	"INSERT IGNORE INTO `page` (`id`, `name`, `file`, `show_in_navigation`, `parent`, `show_in_startpage`) VALUES (1, 'Accounts', 'accounts.php', '1', NULL, 1)",
	"INSERT IGNORE INTO `role_to_user` (`role_id`, `user_id`) VALUES (1, 1)",
	"INSERT IGNORE INTO `role` (`id`, `name`, `beschreibung`) VALUES (2, 'Dozent', 'ReqTest')",
	"INSERT IGNORE INTO `users` (`id`, `username`, `password_sha256`, `salt`, `dozent_id`, `institut_id`, `accepted_public_data`) VALUES (2, 'ReqDoz', '" . $dbh->real_escape_string($password_hash) . "', '" . $dbh->real_escape_string($salt) . "', NULL, 1, '1')",
	"INSERT IGNORE INTO `role_to_user` (`role_id`, `user_id`) VALUES (2, 2)",
	"INSERT IGNORE INTO `session_ids` (`id`, `session_id`, `user_id`) VALUES (2, 'reqtest-session-role2', 2)",
	"INSERT IGNORE INTO `role_to_page` (`role_id`, `page_id`) VALUES (1, 1)",
	"INSERT IGNORE INTO `page` (`id`, `name`, `file`, `show_in_navigation`, `parent`, `show_in_startpage`) VALUES (2, 'Bereiche', 'bereiche.php', '1', NULL, 1)",
	"INSERT IGNORE INTO `page` (`id`, `name`, `file`, `show_in_navigation`, `parent`, `show_in_startpage`) VALUES (3, 'Gebaeude', 'gebaeude.php', '1', NULL, 1)",
	"INSERT IGNORE INTO `page` (`id`, `name`, `file`, `show_in_navigation`, `parent`, `show_in_startpage`) VALUES (4, 'Veranstaltung', 'veranstaltung.php', '1', NULL, 1)",
	"INSERT IGNORE INTO `role_to_page` (`role_id`, `page_id`) VALUES (1, 2), (1, 3), (1, 4)",
	"INSERT IGNORE INTO `semester` (`id`, `jahr`, `typ`, `default`) VALUES (1, 2099, 'Sommersemester', '1')",
	"INSERT IGNORE INTO `semester` (`id`, `jahr`, `typ`, `default`) VALUES (2, 2100, 'Wintersemester', '0')",
	"INSERT IGNORE INTO `session_ids` (`id`, `session_id`, `user_id`) VALUES (1, 'reqtest-session', 1)",
	"INSERT IGNORE INTO `language` (`id`, `abkuerzung`, `name`) VALUES (1, 'deu', 'deutsch')",
	"INSERT IGNORE INTO `titel` (`id`, `name`, `abkuerzung`) VALUES (1, 'Doktor', 'Dr.')",
	"INSERT IGNORE INTO `veranstaltungstyp` (`id`, `name`, `abkuerzung`) VALUES (1, 'Vorlesung', 'VL')",
	"INSERT IGNORE INTO `pruefungstyp` (`id`, `name`) VALUES (1, 'Klausur')",
	"INSERT IGNORE INTO `pruefung_zeitraum` (`id`, `name`) VALUES (1, 'Kein Zeitraum')",
	"INSERT IGNORE INTO `bereich` (`id`, `name`) VALUES (1, 'ReqBereich')",
	"INSERT IGNORE INTO `pruefungsnummer_fach` (`id`, `name`) VALUES (1, 'ReqFach')",
	"INSERT IGNORE INTO `pruefungsamt` (`id`, `name`) VALUES (1, 'ReqPruefungsamt')",
	"INSERT IGNORE INTO `gebaeude` (`id`, `abkuerzung`, `name`) VALUES (1, 'REQ', 'ReqGebaeude')",
	"INSERT IGNORE INTO `raum` (`id`, `gebaeude_id`, `raumnummer`) VALUES (1, 1, 'R1')",
	"INSERT IGNORE INTO `studiengang` (`id`, `name`, `institut_id`, `studienordnung`, `order_key`) VALUES (1, 'ReqStudiengang', 1, 'x', 1)",
	"INSERT IGNORE INTO `modul` (`id`, `name`, `studiengang_id`, `beschreibung`, `abkuerzung`) VALUES (1, 'ReqModul', 1, 'b', 'RM')",
	"INSERT IGNORE INTO `veranstaltung` (`id`, `veranstaltungstyp_id`, `name`, `dozent_id`, `institut_id`, `semester_id`) VALUES (1, 1, 'ReqVeranstaltung', 1, 1, 1)",
	"INSERT IGNORE INTO `veranstaltung_metadaten` (`veranstaltung_id`, `wochentag`, `stunde`, `woche`) VALUES (1, 'Mo', '1', 'jede Woche')",
	"INSERT IGNORE INTO `pruefungsnummer` (`id`, `pruefungsnummer`, `modul_id`, `pruefungstyp_id`, `bereich_id`, `modulbezeichnung`, `zeitraum_id`) VALUES (1, 'ReqPN', 1, 1, 1, 'ReqModul', 1)",
	"INSERT IGNORE INTO `faq` (`id`, `frage`, `antwort`, `wie_oft_gestellt`) VALUES (1, 'ReqFrage', 'ReqAntwort', 1)",
	"INSERT IGNORE INTO `function_right` (`id`, `function_name`) VALUES (1, 'ReqFunction')",
	"INSERT IGNORE INTO `api_auth_codes` (`id`, `auth_code`, `email`, `ansprechpartner`, `grund`, `user_id`) VALUES (1, 'reqtestcode', 'req@example.org', 'Req', 'ReqGrund', 1)",
	"INSERT IGNORE INTO `page_info` (`page_id`, `info`) VALUES (1, 'ReqInfo')",
	"INSERT IGNORE INTO `hinweise` (`page_id`, `hinweis`) VALUES (1, 'ReqHinweis')",
);
foreach ($seed_queries as $sql) {
	req_query($dbh, $sql);
}

/* Create views. The cloned definitions point at the source DB; this is fine
 * for read-only views, but login/navigation must see the clone data, so those
 * two are replaced afterwards. */
for ($pass = 0; $pass < 3; $pass++) {
	foreach ($tables as $table => $type) {
		if ($type !== 'VIEW') {
			continue;
		}
		$res = req_query($dbh, 'SHOW CREATE VIEW `' . $source_db . '`.`' . $table . '`');
		$row = $res ? $res->fetch_row() : null;
		if ($row) {
			req_query($dbh, $row[1]);
		}
	}
}
req_query($dbh, 'CREATE OR REPLACE VIEW `view_user_session_id` AS SELECT `s`.`id` AS `session_id_id`, `u`.`id` AS `user_id`, `s`.`session_id` AS `session_id`, `s`.`creation_time` AS `creation_time`, `u`.`username` AS `username`, `u`.`dozent_id` AS `dozent_id`, `u`.`institut_id` AS `institut_id`, `u`.`enabled` AS `enabled`, `u`.`accepted_public_data` AS `accepted_public_data` FROM `users` `u` LEFT JOIN `session_ids` `s` ON `s`.`user_id` = `u`.`id`');
req_query($dbh, 'CREATE OR REPLACE VIEW `view_account_to_role_pages` AS SELECT `p`.`id` AS `page_id`, `p`.`name` AS `name`, `p`.`file` AS `file`, `ru`.`user_id` AS `user_id`, `p`.`show_in_navigation` AS `show_in_navigation`, `p`.`parent` AS `parent` FROM `role_to_user` `ru` JOIN `role_to_page` `rp` ON `rp`.`role_id` = `ru`.`role_id` JOIN `page` `p` ON `p`.`id` = `rp`.`page_id`');
req_query($dbh, "INSERT INTO vvz_global.kundendaten (anrede, universitaet, name, ort, plz, strasse, dbname, urlname, plan_id, personalized) VALUES ('Hallo','ReqUni','Req','Ort','1','Str','".$dbh->real_escape_string($clone_db)."','reqtest',1,1) ON DUPLICATE KEY UPDATE personalized=1, plan_id=1");
$dbh->query('SET FOREIGN_KEY_CHECKS=1');
if (getenv('VVZ_REQUEST_DEBUG') === '1') {
	$r = req_query($dbh, "SELECT COUNT(*) FROM view_user_session_id WHERE session_id = 'reqtest-session'");
	$row = $r ? $r->fetch_row() : null;
	print "DEBUG view_user_session_id rows: " . ($row ? $row[0] : 'query failed') . "\n";
	$r = req_query($dbh, "SHOW TABLES LIKE 'view_user_session_id'");
	print "DEBUG view exists: " . ($r && $r->num_rows ? 'yes' : 'no') . "\n";
}

$variants = array(
	'baseline', 'login_post', 'sdsg', 'pages_direct', 'pages_die', 'auto_login',
	'updates', 'pages', 'roles', 'users', 'rights', 'creates',
	'veranstaltung_update', 'veranstaltung_meta', 'customize', 'creates2', 'delete_confirm',
);
$functions_source = file_get_contents(dirname(__DIR__) . '/functions.php');
$dispatch_start = strpos($functions_source, '/* Parameter verarbeiten */');
$dispatch_end = strpos($functions_source, 'function htmle', $dispatch_start ?: 0);
if ($dispatch_start !== false && $dispatch_end !== false) {
	$dispatch_source = substr($functions_source, $dispatch_start, $dispatch_end - $dispatch_start);
	preg_match_all('/get_post\(\s*[\'"]([a-zA-Z0-9_]+)[\'"]/', $dispatch_source, $matches);
	foreach (array_unique($matches[1]) as $key) {
		$variants[] = 'auto:' . $key;
		$variants[] = 'auto_no_id:' . $key;
	}
	preg_match_all('/get_post_multiple_check\(\s*array\(([^)]*)\)/', $dispatch_source, $multi_matches);
	foreach ($multi_matches[1] as $list) {
		preg_match_all('/[\'"]([a-zA-Z0-9_]+)[\'"]/', $list, $keys);
		foreach ($keys[1] as $key) {
			$variants[] = 'auto:' . $key;
			$variants[] = 'auto_no_id:' . $key;
		}
	}
	$variants = array_values(array_unique($variants));
}
$extra_variants = array(
	'cookies_json', 'comic_sans', 'get_id_update', 'faq_delete', 'kopiere_pruefungen',
	'veranstaltung_semester_change', 'update_pruefung_by_id', 'update_nachpruefung_by_id',
	'update_pn_by_id', 'users_toggle', 'veranstaltung_meta_no_master',
	'veranstaltung_new_with_id', 'sperrvermerk_set', 'sperrvermerk_reset_invalid',
	'delete_semester_lv_nr', 'dozent_wizard', 'rights_page_only', 'superdozent_only',
	'modul_semester_data', 'pruefungsamt_zuordnung', 'merge_data_ok',
	'import_db_file', 'datenbankvergleich_file', 'modul_nach_semester',
	'update_barrierefrei', 'change_own_data', 'change_own_data_mismatch',
	'api_change_delete', 'new_user_only', 'roles_no_id', 'institut_no_name',
	'gebaeude_both', 'gebaeude_name_only', 'gebaeude_abk_only',
	'new_dozent', 'new_studiengang', 'new_module', 'new_veranstaltungstyp',
	'neue_pruefung_empty', 'pruefung_create', 'faq_create',
	'csv_bereiche', 'csv_bereiche_empty', 'csv_gebaeude',
	'logo_upload', 'logo_upload_invalid', 'delete_logo_no_id',
	'update_setting_save', 'update_setting_reset',
	'csv_bereiche_forbidden', 'csv_gebaeude_forbidden', 'csv_gebaeude_empty', 'csv_gebaeude_abk_only', 'dozent_wizard_duplicate', 'product_update'
);
$variants = array_values(array_unique(array_merge($variants, $extra_variants)));
if(getenv('VVZ_REQUEST_ONLY')) {
	$only = array_map('trim', explode(',', getenv('VVZ_REQUEST_ONLY')));
	$variants = array_values(array_intersect($variants, $only));
}
// Run destructive scenarios last so they cannot remove the login session
// needed by the auto-generated dispatcher scenarios.
$variants[] = 'deletes';
$failures = 0;
foreach ($variants as $variant) {
	/* Restore core auth/page seed rows before every variant; earlier variants
	 * may legitimately delete/update them while testing destructive paths. */
	$restore_queries = array(
		"UPDATE `role` SET `name` = 'Administrator', `beschreibung` = 'ReqTest' WHERE `id` = 1",
		"UPDATE `role` SET `name` = 'Dozent', `beschreibung` = 'ReqTest' WHERE `id` = 2",
		"UPDATE `users` SET `username` = 'Admin', `enabled` = '1', `dozent_id` = 1, `institut_id` = 1, `accepted_public_data` = '0' WHERE `id` = 1",
		"UPDATE `dozent` SET `first_name` = 'Admin', `last_name` = 'Istrator', `ausgeschieden` = '0' WHERE `id` = 1",
		"DELETE FROM `role_to_user` WHERE `user_id` = 1",
		"INSERT IGNORE INTO `role_to_user` (`role_id`, `user_id`) VALUES (1, 1)",
		"UPDATE `page` SET `name` = 'Accounts', `file` = 'accounts.php', `show_in_navigation` = '1', `parent` = NULL, `show_in_startpage` = 1 WHERE `id` = 1",
		"UPDATE `page` SET `name` = 'Bereiche', `file` = 'bereiche.php', `show_in_navigation` = '1', `parent` = NULL, `show_in_startpage` = 1 WHERE `id` = 2",
		"UPDATE `page` SET `name` = 'Gebaeude', `file` = 'gebaeude.php', `show_in_navigation` = '1', `parent` = NULL, `show_in_startpage` = 1 WHERE `id` = 3",
		"UPDATE `page` SET `name` = 'Veranstaltung', `file` = 'veranstaltung.php', `show_in_navigation` = '1', `parent` = NULL, `show_in_startpage` = 1 WHERE `id` = 4",
		"INSERT IGNORE INTO `session_ids` (`id`, `session_id`, `user_id`) VALUES (1, 'reqtest-session', 1)",
		"INSERT IGNORE INTO `session_ids` (`id`, `session_id`, `user_id`) VALUES (2, 'reqtest-session-role2', 2)",
	);
	foreach ($seed_queries as $seed_sql) {
		req_query($dbh, $seed_sql);
	}
	foreach ($restore_queries as $restore_sql) {
		req_query($dbh, $restore_sql);
	}
	$command = 'timeout 90 ' . escapeshellarg(PHP_BINARY)
		. ' -d auto_prepend_file=' . escapeshellarg(__DIR__ . '/coverage/bootstrap.php')
		. ' ' . escapeshellarg(__DIR__ . '/request_runner.php')
		. ' ' . escapeshellarg($clone_db) . ' ' . escapeshellarg($variant) . ' 2>&1';
	$lines = array();
	$exit_code = 0;
	exec($command, $lines, $exit_code);
	$status = 'no status';
	foreach ($lines as $line) {
		if (strpos($line, 'REQUEST_STATUS: ') === 0) {
			$status = substr($line, strlen('REQUEST_STATUS: '));
		}
	}
	if ($exit_code === 124 || $exit_code === 2 || $exit_code === 3) {
		$failures++;
		print "FAILED   $variant (exit $exit_code)\n";
	} else {
		print "OK       $variant ($status)\n";
	}
}

if(getenv('VVZ_REQUEST_KEEP') !== '1') {
	req_query($dbh, 'DROP DATABASE IF EXISTS `' . $clone_db . '`');
	req_query($dbh, "DELETE FROM vvz_global.kundendaten WHERE dbname = '" . $dbh->real_escape_string($clone_db) . "'");
	$dbh->select_db($source_db);
}

print "\n--- Request dispatcher summary ---\n";
print 'Scenarios: ' . count($variants) . "\n";
print "Failures:  $failures\n";
if ($failures > 0) {
	exit(1);
}
exit(0);
