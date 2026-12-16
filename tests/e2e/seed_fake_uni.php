<?php
require_once __DIR__ . '/../cli_guard.php';

$root = dirname(__DIR__, 2);
$GLOBALS['no_selftest'] = 1;
$GLOBALS['no_selftest_force'] = 1;
function e2e_sql($sql) {
	try {
		return rquery($sql);
	} catch (\Throwable $e) {
		fwrite(STDERR, "E2E SQL failed: " . $e->getMessage() . "\nSQL: " . substr($sql, 0, 400) . "\n");
		throw $e;
	}
}

require_once $root . '/functions.php';

$fakeDb = 'db_vvz_fakeuni';
e2e_sql("CREATE DATABASE IF NOT EXISTS `" . $fakeDb . "`");
$GLOBALS['dbname'] = $fakeDb;
e2e_sql("USE `" . $fakeDb . "`");
require_once __DIR__ . '/../setup_db.php';
e2e_sql("INSERT INTO vvz_global.kundendaten (anrede, universitaet, name, strasse, plz, ort, dbname, urlname, plan_id, personalized, email) VALUES ('Hallo','Fake Universitaet Musterstadt','Fake Uni','Teststrasse 1','12345','Musterstadt'," . esc($fakeDb) . ",'fakeuni',1,1,'e2e@example.org') ON DUPLICATE KEY UPDATE universitaet='Fake Universitaet Musterstadt', name='Fake Uni', urlname='fakeuni', plan_id=1, personalized=1, email='e2e@example.org'");

$dbname = $GLOBALS['dbname'];
e2e_sql("UPDATE vvz_global.kundendaten SET plan_id = 1, universitaet = 'Fake Universitaet Musterstadt', anrede = 'Hallo', name = 'Fake Uni', strasse = 'Teststrasse 1', plz = '12345', ort = 'Musterstadt', email = 'e2e@example.org', personalized = 1 WHERE dbname = " . esc($dbname));
e2e_sql("DELETE FROM `raum` WHERE `gebaeude_id` IN (SELECT `id` FROM `gebaeude` WHERE `abkuerzung` = 'GER' AND `id` <> 122)");
e2e_sql("DELETE FROM `gebaeude` WHERE `abkuerzung` = 'GER' AND `id` <> 122");
$GLOBALS['logged_in_user_id'] = 1;
$GLOBALS['user_role_id'] = 1;
include $root . '/initialdatensatz.php';

$salt = 'e2esalt';
$hash = hash('sha256', 'test' . $salt);
foreach (array('`users`', '`vvz_global`.`users`') as $table) {
	$exists = get_single_row_from_query('SELECT id FROM ' . $table . ' WHERE id = 1');
	if ($exists) {
		e2e_sql("UPDATE " . $table . " SET `username` = 'Admin', `password_sha256` = " . esc($hash) . ", `salt` = " . esc($salt) . ", `enabled` = '1', `barrierefrei` = '1', `accepted_public_data` = '1' WHERE `id` = 1");
	} else {
		e2e_sql("INSERT INTO " . $table . " (`id`,`username`,`password_sha256`,`salt`,`dozent_id`,`institut_id`,`enabled`,`barrierefrei`,`accepted_public_data`) VALUES (1,'Admin'," . esc($hash) . ',' . esc($salt) . ",1,1,'1','1','1')");
	}
}
$roleAdmin = get_role_id('Administrator');
if (!$roleAdmin) {
	e2e_sql("INSERT IGNORE INTO role (id,name,beschreibung) VALUES (1,'Administrator','Darf alles')");
	$roleAdmin = 1;
}
e2e_sql("DELETE FROM role_to_user WHERE user_id = 1");
e2e_sql("INSERT INTO role_to_user (role_id,user_id) VALUES (" . esc($roleAdmin) . ",1)");

$instituteName = 'E2E Fakultaet';
e2e_sql("INSERT IGNORE INTO institut (name,start_nr) VALUES (" . esc($instituteName) . ",900)");
$instituteId = (int) get_single_row_from_query("SELECT id FROM institut WHERE name = " . esc($instituteName));
if (!$instituteId) {
	$instituteId = 1;
}
$instituteExisting = get_single_row_from_query("SELECT name FROM institut WHERE id = " . esc($instituteId));

$emptyInstituteName = 'E2E Leere Fakultaet';
if (!get_single_row_from_query("SELECT id FROM institut WHERE name = " . esc($emptyInstituteName) . " LIMIT 1")) {
	e2e_sql("INSERT INTO institut (name,start_nr) VALUES (" . esc($emptyInstituteName) . ", 999)");
}
$emptyInstituteId = (int) get_single_row_from_query("SELECT id FROM institut WHERE name = " . esc($emptyInstituteName) . " LIMIT 1");

$dozFirst = 'E2E';
$dozLast = 'Dozent';
e2e_sql("INSERT IGNORE INTO dozent (first_name,last_name,ausgeschieden) VALUES (" . esc($dozFirst) . ',' . esc($dozLast) . ",'0')");
$dozentId = (int) get_single_row_from_query("SELECT id FROM dozent WHERE first_name = " . esc($dozFirst) . " AND last_name = " . esc($dozLast) . " LIMIT 1");

$gebAbk = 'E2EG';
$gebName = 'E2E Gebaeude';
if (!get_single_row_from_query("SELECT id FROM gebaeude WHERE name = " . esc($gebName) . " LIMIT 1")) {
	e2e_sql("INSERT INTO gebaeude (abkuerzung,name) VALUES (" . esc($gebAbk) . ',' . esc($gebName) . ")");
}
$gebaeudeId = (int) get_single_row_from_query("SELECT id FROM gebaeude WHERE name = " . esc($gebName) . " LIMIT 1");
if (!get_single_row_from_query("SELECT id FROM raum WHERE gebaeude_id = " . esc($gebaeudeId) . " AND raumnummer = 'E2E-101' LIMIT 1")) {
	e2e_sql("INSERT INTO raum (gebaeude_id,raumnummer) VALUES (" . esc($gebaeudeId) . ",'E2E-101')");
}
$raumId = (int) get_single_row_from_query("SELECT id FROM raum WHERE gebaeude_id = " . esc($gebaeudeId) . " AND raumnummer = 'E2E-101' LIMIT 1");

$semesterId = (int) get_current_semester_id();
if (!$semesterId) {
	$ts = get_this_semester();
	$semesterId = is_array($ts) ? (int)$ts[0] : (int)$ts;
}
if (!$semesterId) {
	$semesterId = (int) get_single_row_from_query("SELECT id FROM semester ORDER BY id LIMIT 1");
}
if (!$semesterId) {
	e2e_sql("INSERT INTO semester (jahr,typ,`default`) VALUES (2026,'Wintersemester','1')");
	$semesterId = (int) mysqli_insert_id($GLOBALS['dbh']);
}

$studiengangName = 'E2E Studiengang';
if (!get_single_row_from_query("SELECT id FROM studiengang WHERE name = " . esc($studiengangName) . " LIMIT 1")) {
	e2e_sql("INSERT INTO studiengang (name,institut_id,studienordnung,order_key) VALUES (" . esc($studiengangName) . ',' . esc($instituteId) . ",'https://example.org/e2e', 999)");
}
$studiengangId = (int) get_single_row_from_query("SELECT id FROM studiengang WHERE name = " . esc($studiengangName) . " LIMIT 1");

// Sicherstellen, dass auch das Institut des Admin-Benutzers (Demo-Institut)
// mindestens einen Studiengang hat, damit beim Seitenaufruf keine
// "noch keine Studiengänge"-Meldung erscheint.
$adminInstitutId = (int) get_single_row_from_query("SELECT institut_id FROM users WHERE id = 1");
if (!$adminInstitutId) $adminInstitutId = (int) get_single_row_from_query("SELECT id FROM institut ORDER BY id LIMIT 1");
$demoStudiengangName = 'E2E Demo Studiengang';
if (!$adminInstitutId || !get_single_row_from_query("SELECT id FROM studiengang WHERE institut_id = " . esc($adminInstitutId) . " LIMIT 1")) {
	if ($adminInstitutId) {
		e2e_sql("INSERT INTO studiengang (name,institut_id,studienordnung,order_key) VALUES (" . esc($demoStudiengangName) . ',' . esc($adminInstitutId) . ",'https://example.org/e2e-demo', 998)");
	}
}
$demoStudiengangId = $adminInstitutId ? (int) get_single_row_from_query("SELECT id FROM studiengang WHERE institut_id = " . esc($adminInstitutId) . " ORDER BY id LIMIT 1") : $studiengangId;

$emptyStudiengangName = 'E2E Leerer Studiengang';
if (!get_single_row_from_query("SELECT id FROM studiengang WHERE name = " . esc($emptyStudiengangName) . " LIMIT 1")) {
	$emptyInstitutId = $adminInstitutId ?: $instituteId;
	e2e_sql("INSERT INTO studiengang (name,institut_id,studienordnung,order_key) VALUES (" . esc($emptyStudiengangName) . ',' . esc($emptyInstitutId) . ",'', 997)");
}
$emptyStudiengangId = (int) get_single_row_from_query("SELECT id FROM studiengang WHERE name = " . esc($emptyStudiengangName) . " LIMIT 1");

$modulName = 'E2E Modul';
if (!get_single_row_from_query("SELECT id FROM modul WHERE name = " . esc($modulName) . " AND studiengang_id = " . esc($studiengangId) . " LIMIT 1")) {
	e2e_sql("INSERT INTO modul (name,studiengang_id,beschreibung,abkuerzung) VALUES (" . esc($modulName) . ',' . esc($studiengangId) . ",'Fake Modul fuer E2E','E2EM')");
}
$modulId = (int) get_single_row_from_query("SELECT id FROM modul WHERE name = " . esc($modulName) . " AND studiengang_id = " . esc($studiengangId) . " LIMIT 1");
if ($demoStudiengangId && !get_single_row_from_query("SELECT id FROM modul WHERE studiengang_id = " . esc($demoStudiengangId) . " LIMIT 1")) {
	e2e_sql("INSERT INTO modul (name,studiengang_id,beschreibung,abkuerzung) VALUES ('E2E Demo Modul'," . esc($demoStudiengangId) . ",'Demo Modul fuer den Admin-Institutsbereich','E2EDM')");
}

$fachName = 'E2E Fach';
e2e_sql("INSERT IGNORE INTO pruefungsnummer_fach (name) VALUES (" . esc($fachName) . ")");
$fachId = (int) get_single_row_from_query("SELECT id FROM pruefungsnummer_fach WHERE name = " . esc($fachName) . " LIMIT 1");

$pruefungsTypName = 'Klausur';
$ptypeId = get_pruefungstyp_id($pruefungsTypName);
if (!$ptypeId) {
	$ptypeId = get_and_create_pruefungstyp($pruefungsTypName);
}
$bereichId = (int) get_single_row_from_query("SELECT id FROM bereich ORDER BY id LIMIT 1");
if (!$bereichId) {
	e2e_sql("INSERT INTO bereich (name) VALUES ('E2E Bereich')");
	$bereichId = (int) mysqli_insert_id($GLOBALS['dbh']);
}
$veranstaltungstypId = (int) get_single_row_from_query("SELECT id FROM veranstaltungstyp ORDER BY id LIMIT 1");
if (!$veranstaltungstypId) {
	e2e_sql("INSERT INTO veranstaltungstyp (name, abkuerzung) VALUES ('E2E Veranstaltungstyp','EVT')");
	$veranstaltungstypId = (int) mysqli_insert_id($GLOBALS['dbh']);
}
$zeitraumId = (int) get_single_row_from_query("SELECT id FROM pruefung_zeitraum ORDER BY id LIMIT 1");
if (!$zeitraumId) {
	e2e_sql("INSERT INTO pruefung_zeitraum (name) VALUES ('E2E Zeitraum')");
	$zeitraumId = (int) mysqli_insert_id($GLOBALS['dbh']);
}
if (!get_single_row_from_query("SELECT id FROM pruefungstyp WHERE name = 'Klausur' LIMIT 1")) {
	e2e_sql("INSERT INTO pruefungstyp (name) VALUES ('Klausur')");
	$ptypeId = (int) mysqli_insert_id($GLOBALS['dbh']);
}

$pnCode = 'E2E-PN-1';
if (!get_single_row_from_query("SELECT id FROM pruefungsnummer WHERE pruefungsnummer = " . esc($pnCode) . " LIMIT 1")) {
	e2e_sql("INSERT INTO pruefungsnummer (pruefungsnummer,modul_id,pruefungstyp_id,bereich_id,pruefungsnummer_fach_id,modulbezeichnung,zeitraum_id) VALUES (" . esc($pnCode) . ',' . esc($modulId) . ',' . esc($ptypeId) . ',' . esc($bereichId) . ',' . esc($fachId) . ",'E2E Modul'," . esc($zeitraumId) . ")");
}
$pnId = (int) get_single_row_from_query("SELECT id FROM pruefungsnummer WHERE pruefungsnummer = " . esc($pnCode) . " LIMIT 1");

$eventName = 'E2E Veranstaltung';
if (!get_single_row_from_query("SELECT id FROM veranstaltung WHERE name = " . esc($eventName) . " LIMIT 1")) {
	e2e_sql("INSERT INTO veranstaltung (veranstaltungstyp_id,name,dozent_id,gebaeudewunsch_id,raumwunsch_id,institut_id,raum_id,semester_id) VALUES (" . esc($veranstaltungstypId) . ',' . esc($eventName) . ',' . esc($dozentId) . ',' . esc($gebaeudeId) . ',' . esc($raumId) . ',' . esc($instituteId) . ',' . esc($raumId) . ',' . esc($semesterId) . ")");
}
$eventId = (int) get_single_row_from_query("SELECT id FROM veranstaltung WHERE name = " . esc($eventName) . " LIMIT 1");
e2e_sql("UPDATE veranstaltung SET semester_id = " . esc($semesterId) . " WHERE id = " . esc($eventId));
e2e_sql("INSERT INTO veranstaltung_metadaten (veranstaltung_id,wochentag,stunde,woche,erster_termin,anzahl_hoerer,wunsch,hinweis,opal_link,abgabe_pruefungsleistungen,fester_bbb_raum,videolink) VALUES (" . esc($eventId) . ",'Mo','1','jede Woche','2099-04-01',42,'E2E Wunsch','E2E Hinweis','https://example.org/e2e','2099-05-01',0,'') ON DUPLICATE KEY UPDATE wochentag=VALUES(wochentag), stunde=VALUES(stunde), woche=VALUES(woche)");
if ($pnId) {
	e2e_sql("INSERT IGNORE INTO pruefung (veranstaltung_id,pruefungsnummer_id,date,raum_id) VALUES (" . esc($eventId) . ',' . esc($pnId) . ",'2099-05-01'," . esc($raumId) . ")");
}

e2e_sql("INSERT IGNORE INTO faq (frage,antwort,wie_oft_gestellt) VALUES ('E2E Frage','E2E Antwort',1)");
e2e_sql("INSERT IGNORE INTO api_auth_codes (auth_code,email,ansprechpartner,grund,user_id,last_access) VALUES ('E2E-CODE','e2e@example.org','E2E Kontakt','E2E Test',1,NOW())");
e2e_sql("INSERT IGNORE INTO api_error_code (id,name) VALUES (1,'Kein Fehler'),(2,'Falscher Auth-Code'),(3,'Falsche Parameter'),(4,'Zu wenig Zeit vergangen')");
if (!get_single_row_from_query("SELECT id FROM api_error_code WHERE id = 1")) { e2e_sql("INSERT INTO api_error_code (id,name) VALUES (1,'Kein Fehler')"); }
e2e_sql("INSERT IGNORE INTO pruefungsamt (name) VALUES ('E2E Pruefungsamt')");
$paId = (int) get_single_row_from_query("SELECT id FROM pruefungsamt WHERE name = 'E2E Pruefungsamt' LIMIT 1");
if ($paId) {
	e2e_sql("INSERT IGNORE INTO pruefungsamt_nach_studiengang (pruefungsamt_id,studiengang_id) VALUES (" . esc($paId) . ',' . esc($studiengangId) . ")");
}
e2e_sql("INSERT INTO sperrvermerk (semester_id,enabled,last_update) VALUES (" . esc($semesterId) . ",'1',NOW()) ON DUPLICATE KEY UPDATE enabled='1', last_update=NOW()");
e2e_sql("INSERT IGNORE INTO modul_nach_semester (modul_id,semester) VALUES (" . esc($modulId) . ",1)");
e2e_sql("CREATE TABLE IF NOT EXISTS emails (id int unsigned NOT NULL AUTO_INCREMENT, predecessor_id int unsigned DEFAULT NULL, name varchar(200), time datetime, subject varchar(255), message text, sent int DEFAULT 0, PRIMARY KEY(id)) ENGINE=InnoDB DEFAULT CHARSET=utf8");
e2e_sql("INSERT INTO emails (predecessor_id,name,time,subject,message,sent) VALUES (NULL,'E2E Mail',NOW(),'E2E Betreff','E2E Nachricht',0)");
try { e2e_sql("INSERT INTO start_message (institut_id,message) VALUES (" . esc($instituteId) . ",'Willkommen an der Fake Universitaet') ON DUPLICATE KEY UPDATE message=VALUES(message)"); } catch (\Throwable $e) {}
e2e_sql("CREATE TABLE IF NOT EXISTS ua_overview (
  browser_name varchar(100) DEFAULT NULL,
  browser_version varchar(100) DEFAULT NULL,
  os_name varchar(100) DEFAULT NULL,
  os_version varchar(100) DEFAULT NULL,
  c int(10) unsigned DEFAULT 0,
  year int(11) DEFAULT NULL,
  month int(11) DEFAULT NULL,
  day int(11) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8");
if (!get_single_row_from_query("SELECT COUNT(*) FROM ua_overview")) {
	e2e_sql("INSERT INTO ua_overview (browser_name,browser_version,os_name,os_version,c,year,month,day) VALUES ('E2E Browser','1.0','Linux','Test',1,2026,12,16)");
}

$pageFiles = array();
foreach (glob($root . '/pages/*.php') as $file) {
	$base = basename($file);
	if (in_array($base, array('studienordnung_parser.php', 'studienordnung_persist.php'), true)) continue;
	$existing = get_single_row_from_query("SELECT id FROM page WHERE file = " . esc($base) . " LIMIT 1");
	if (!$existing) {
		e2e_sql("INSERT INTO page (name,file,show_in_navigation,parent,show_in_startpage) VALUES (" . esc('E2E ' . $base) . ',' . esc($base) . ",'0',NULL,0)");
		$existing = mysqli_insert_id($GLOBALS['dbh']);
	}
	$pageFiles[] = array('id' => (int)$existing, 'file' => $base);
}
$pageParentMap = array();
$pageNameMap = array();
$rr = e2e_sql("SELECT id,name,parent FROM page");
while ($row = mysqli_fetch_assoc($rr)) {
	$pageParentMap[(int)$row['id']] = $row['parent'] !== null ? (int)$row['parent'] : null;
	$pageNameMap[(int)$row['id']] = $row['name'];
}
$isSystemPage = function ($id) use ($pageParentMap) {
	$guard = 0;
	while ($id && $guard++ < 20) {
		if ($id === 25) return true;
		$id = isset($pageParentMap[$id]) ? $pageParentMap[$id] : null;
	}
	return false;
};
foreach ($pageFiles as &$pf) {
	$pf['name'] = $pageNameMap[$pf['id']] ?? $pf['file'];
	$pf['parent'] = $pageParentMap[$pf['id']] ?? null;
	$pf['isSystem'] = $isSystemPage($pf['id']);
	$pf['url'] = '/admin?page=' . $pf['id'];
}
unset($pf);
foreach ($pageFiles as $p) {
	e2e_sql("INSERT IGNORE INTO role_to_page (role_id,page_id) VALUES (" . esc($roleAdmin) . ',' . esc($p['id']) . ")");
}
usort($pageFiles, function ($a, $b) { return strcmp($a['file'], $b['file']); });

$generatedDir = __DIR__ . '/generated';
if (!is_dir($generatedDir)) mkdir($generatedDir, 0777, true);
file_put_contents($generatedDir . '/pages.json', json_encode($pageFiles, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
file_put_contents($generatedDir . '/meta.json', json_encode(array(
	'dbname' => $dbname,
	'baseURL' => getenv('E2E_BASE_URL') ?: 'http://127.0.0.1/v/fakeuni/',
	'credentials' => array('username' => 'Admin', 'password' => 'test'),
	'pagesByFile' => array_column($pageFiles, 'id', 'file'),
	'fake' => array(
		'instituteName' => $instituteName,
		'instituteId' => $instituteId,
		'emptyInstituteName' => $emptyInstituteName,
		'emptyInstituteId' => $emptyInstituteId,
		'dozentFirstName' => $dozFirst,
		'dozentLastName' => $dozLast,
		'dozentId' => $dozentId,
		'gebaeudeName' => $gebName,
		'gebaeudeAbkuerzung' => $gebAbk,
		'gebaeudeId' => $gebaeudeId,
		'raumId' => $raumId,
		'studiengangName' => $studiengangName,
		'studiengangId' => $studiengangId,
		'emptyStudiengangName' => $emptyStudiengangName,
		'emptyStudiengangId' => $emptyStudiengangId,
		'demoStudiengangId' => $demoStudiengangId,
		'modulName' => $modulName,
		'modulId' => $modulId,
		'pnCode' => $pnCode,
		'pnId' => $pnId,
		'veranstaltungName' => $eventName,
		'veranstaltungId' => $eventId,
		'semesterId' => $semesterId,
		'faqFrage' => 'E2E Frage',
		'apiCode' => 'E2E-CODE',
		'pruefungsamtName' => 'E2E Pruefungsamt'
	)
), JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
echo "E2E fake university seeded: $dbname (" . count($pageFiles) . " admin pages)\n";
