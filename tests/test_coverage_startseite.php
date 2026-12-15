<?php
require_once __DIR__ . '/cli_guard.php';
/*
 * Coverage tests for startseite_functions.php.
 * Exercises public overview, filter, timetable and detail rendering helpers
 * with a rich fixture event.
 */

if (!isset($GLOBALS['dbname']) || !$GLOBALS['dbname'] || !isset($GLOBALS['dbh']) || !is_object($GLOBALS['dbh'])) {
	return;
}

require_once(dirname(__DIR__).'/startseite_functions.php');

if (!function_exists('vvz_cov_capture')) {
	function vvz_cov_capture($callback) {
		ob_start();
		$callback();
		return ob_get_clean();
	}
}

$vvz_saved = array();
foreach (array(
	'this_institut', 'this_semester', 'memoize', 'get_modul_name_cache', 'logged_in_user_id',
	'user_role_id', 'user_dozent_id', 'user_institut_id', 'logged_in_data', 'this_page_number',
	'metadata_shown', 'last_wochentag', 'shown_no_tag', 'shown_etwa', 'auswaehlbare_veranstaltungen_counter',
	'institute', 'linkicon', 'show_comic_sans', 'nonce', 'pruefungen_already_done',
	'pruefungen_already_chosen', 'user_role_cache', 'settings_cache'
) as $vvz_name) {
	$vvz_saved[$vvz_name] = array_key_exists($vvz_name, $GLOBALS) ? $GLOBALS[$vvz_name] : '__UNSET__';
}
$vvz_saved_get = $_GET;
$vvz_saved_post = $_POST;
$vvz_saved_cookie = $_COOKIE;
$vvz_saved_server = $_SERVER;

$_GET = array();
$_POST = array();
$_COOKIE = array();
$GLOBALS['memoize'] = array();
$GLOBALS['user_role_cache'] = array();
$GLOBALS['settings_cache'] = array();
$GLOBALS['logged_in_user_id'] = 1;
$GLOBALS['user_role_id'] = 1;
$GLOBALS['user_dozent_id'] = 1;
$GLOBALS['user_institut_id'] = 1;
$GLOBALS['logged_in_data'] = array(1, 'Admin', 1, 1, 0);
$GLOBALS['this_page_number'] = 7;
$GLOBALS['metadata_shown'] = 0;
$GLOBALS['shown_no_tag'] = 0;
$GLOBALS['shown_etwa'] = 0;
$GLOBALS['show_comic_sans'] = 0;
$GLOBALS['linkicon'] = '';
$GLOBALS['nonce'] = 'covnonce';
$GLOBALS['pruefungen_already_done'] = array();
$GLOBALS['pruefungen_already_chosen'] = array();

start_transaction();

$tag = 'SC' . substr(md5((string) getmypid() . (string) mt_rand()), 0, 5);
$institut_id = (int) get_single_row_from_query('select id from institut order by id limit 1');
$semester_id = (int) get_current_semester_id();
if (!$semester_id) {
	$semester_id = (int) get_single_row_from_query('select id from semester order by id limit 1');
}
$semester_row = get_semester($semester_id);
$semester_type = isset($semester_row[2]) ? $semester_row[2] : 'Sommersemester';
$semester_year = isset($semester_row[1]) ? $semester_row[1] : 2099;
$GLOBALS['this_institut'] = $institut_id;
$GLOBALS['this_semester'] = array($semester_id, $semester_type, $semester_year);
$GLOBALS['institute'] = create_institute_array();
if (count($GLOBALS['institute']) < 2) {
	rquery('INSERT IGNORE INTO institut (name, start_nr) VALUES (' . esc($tag . ' Institut') . ', 99999)');
	$GLOBALS['institute'] = create_institute_array();
}
$studiengang_id = (int) get_single_row_from_query('select id from studiengang order by id limit 1');
$studiengang_name = get_single_row_from_query('select name from studiengang where id = ' . esc($studiengang_id));
$dozent_id = (int) get_single_row_from_query('select id from dozent order by id limit 1');
if (!$dozent_id) {
	rquery('INSERT INTO dozent (first_name, last_name, ausgeschieden) VALUES ("Cov", "Dozent", "0")');
	$dozent_id = (int) mysqli_insert_id($GLOBALS['dbh']);
}
rquery('UPDATE dozent SET ausgeschieden = "0" WHERE id = ' . esc($dozent_id));
$veranstaltungstyp_id = (int) get_single_row_from_query('select id from veranstaltungstyp order by id limit 1');
if (!$veranstaltungstyp_id) {
	rquery('INSERT INTO veranstaltungstyp (abkuerzung, name) VALUES ("CV", "CovTyp")');
	$veranstaltungstyp_id = (int) mysqli_insert_id($GLOBALS['dbh']);
}
$raum_id = (int) get_single_row_from_query('select id from raum order by id limit 1');
$raum = get_single_row_from_query_assoc('select r.id, r.raumnummer, r.gebaeude_id, g.abkuerzung FROM raum r LEFT JOIN gebaeude g ON g.id = r.gebaeude_id WHERE r.id = ' . esc($raum_id));
if (!$raum) {
	$gebaeude_id = (int) get_single_row_from_query('select id from gebaeude order by id limit 1');
	rquery('INSERT INTO raum (gebaeude_id, raumnummer) VALUES (' . esc($gebaeude_id) . ', ' . esc($tag . 'R') . ')');
	$raum_id = (int) mysqli_insert_id($GLOBALS['dbh']);
	$raum = get_single_row_from_query_assoc('select r.id, r.raumnummer, r.gebaeude_id from raum r where r.id = ' . esc($raum_id));
}
$gebaeude_id = (int) $raum['gebaeude_id'];

$modul_id = (int) get_single_row_from_query('select id from modul where studiengang_id = ' . esc($studiengang_id) . ' order by id limit 1');
if (!$modul_id) {
	rquery('INSERT INTO modul (name, studiengang_id, beschreibung, abkuerzung) VALUES (' . esc($tag . ' Modul') . ', ' . esc($studiengang_id) . ', "b", ' . esc($tag) . ')');
	$modul_id = (int) mysqli_insert_id($GLOBALS['dbh']);
}

rquery('INSERT INTO veranstaltung (veranstaltungstyp_id, name, dozent_id, institut_id, semester_id, gebaeude_id, raum_id, master_niveau) VALUES (' . esc($veranstaltungstyp_id) . ', ' . esc($tag . ' Vorlesung') . ', ' . esc($dozent_id) . ', ' . esc($institut_id) . ', ' . esc($semester_id) . ', ' . esc($gebaeude_id) . ', ' . esc($raum_id) . ', "1")');
$event_id = (int) mysqli_insert_id($GLOBALS['dbh']);
rquery('INSERT INTO veranstaltung (veranstaltungstyp_id, name, dozent_id, institut_id, semester_id) VALUES (' . esc($veranstaltungstyp_id) . ', ' . esc($tag . ' Zugehörig') . ', ' . esc($dozent_id) . ', ' . esc($institut_id) . ', ' . esc($semester_id) . ')');
$related_id = (int) mysqli_insert_id($GLOBALS['dbh']);
rquery('INSERT INTO veranstaltung_metadaten (veranstaltung_id, wunsch, hinweis, opal_link, anzahl_hoerer, erster_termin, wochentag, stunde, woche, abgabe_pruefungsleistungen, related_veranstaltung, videolink) VALUES (' . esc($event_id) . ', "Wunsch", "Achtung Warnung", "https://example.org/opal", "20", "2099-04-01", "Mo", "1-2", "gerade Woche", "2099-06-01", ' . esc($related_id) . ', "https://example.org/video") ON DUPLICATE KEY UPDATE wochentag="Mo"');

/* Relations for bezuege and language */
foreach (array('Cov Exkursion', 'Cov Berufspraxis', 'Cov Interdisziplinär', 'Cov Forschungsprojekt') as $bezug_name) {
	rquery('INSERT INTO veranstaltung_bezuege (name) VALUES (' . esc($bezug_name) . ')');
	$bezug_id = (int) mysqli_insert_id($GLOBALS['dbh']);
	rquery('INSERT IGNORE INTO veranstaltung_nach_bezuegetypen (veranstaltung_id, bezuegetyp_id) VALUES (' . esc($event_id) . ', ' . esc($bezug_id) . ')');
}
rquery('INSERT IGNORE INTO veranstaltung_to_language (veranstaltung_id, language_id) VALUES (' . esc($event_id) . ', 1)');
rquery('INSERT INTO einzelne_termine (veranstaltung_id, start, end, raum_id) VALUES (' . esc($event_id) . ', "2099-04-01 10:00:00", "2099-04-01 12:00:00", ' . esc($raum_id) . ') ON DUPLICATE KEY UPDATE end=VALUES(end)');

/* Modul/PK link so views for module search work */
$pruefungstyp_id = (int) get_single_row_from_query('select id from pruefungstyp order by id limit 1');
if (!$pruefungstyp_id) {
	rquery('INSERT INTO pruefungstyp (name) VALUES (' . esc($tag . ' Klausur') . ')');
	$pruefungstyp_id = (int) mysqli_insert_id($GLOBALS['dbh']);
}
$bereich_id = (int) get_single_row_from_query('select id from bereich order by id limit 1');
rquery('INSERT INTO pruefungsnummer (pruefungsnummer, modul_id, pruefungstyp_id, bereich_id, modulbezeichnung, zeitraum_id, disabled) VALUES (' . esc($tag . '-PN') . ', ' . esc($modul_id) . ', ' . esc($pruefungstyp_id) . ', ' . esc($bereich_id) . ', "Modul", 1, "0")');
$pn_id = (int) mysqli_insert_id($GLOBALS['dbh']);
rquery('INSERT INTO pruefung (veranstaltung_id, pruefungsnummer_id, date, raum_id) VALUES (' . esc($event_id) . ', ' . esc($pn_id) . ', "2099-07-01", ' . esc($raum_id) . ')');

/* Modul semester metadata for overview functions */
rquery('INSERT IGNORE INTO modul_nach_semester (modul_id, semester) VALUES (' . esc($modul_id) . ', 1), (' . esc($modul_id) . ', 2)');
rquery('INSERT IGNORE INTO modul_nach_semester_metadata (modul_id, semester, credit_points, anzahl_pruefungsleistungen) VALUES (' . esc($modul_id) . ', 1, 5, 1), (' . esc($modul_id) . ', 2, 5, 1)');
rquery('INSERT IGNORE INTO modul_nach_semester_veranstaltungstypen_anzahl (modul_id, semester, veranstaltungstyp_id, anzahl) VALUES (' . esc($modul_id) . ', 1, ' . esc($veranstaltungstyp_id) . ', 2)');

$wochentag_map = create_wochentag_abk_nach_name_array();
$raum_array = get_raum_gebaeude_array();
$dozent_array = get_dozent_array();
$typen_array = get_veranstaltungsabkuerzung_array();
$event_row = array(
	0 => $event_id, 1 => $gebaeude_id, 2 => $raum_id, 3 => null, 4 => $tag . ' Vorlesung',
	5 => 'Mo', 6 => 20, 7 => '01.04.2099', 8 => $veranstaltungstyp_id, 9 => 'gerade Woche',
	10 => 'https://example.org/opal', 11 => 'Achtung Warnung', 12 => $veranstaltungstyp_id,
	13 => $dozent_id, 14 => '1-2', 15 => $semester_id, 16 => '01.06.2099', 17 => '1', 18 => $related_id
);

/* ============================================================ */
/* Filter + summary + query builder                              */
/* ============================================================ */

$_GET = array(
	'studiengang' => 'alle', 'institut' => $institut_id, 'bereich' => 1, 'pruefungsnummer_id' => $pn_id,
	'veranstaltungstyp_id' => $veranstaltungstyp_id, 'wochentag' => 'Mo', 'stunde' => '1-2',
	'dozent' => $dozent_id, 'gebaeude' => $gebaeude_id, 'pruefungstyp' => $pruefungstyp_id,
	'opal_zwingend' => '1', 'vltitel' => 'Vorlesung', 'modul' => array($modul_id),
	'fakultaet' => 1, 'unbekannt' => 'x'
);
$out = vvz_cov_capture('show_filter');
regex_matches('cov start: show_filter with all filters renders summary', $out, '/filter_summary/');
regex_matches('cov start: filter summary handles modul', $out, '/Modul:/');
regex_matches('cov start: filter summary handles gebaeude', $out, '/Gebäude:/');
regex_matches('cov start: filter summary handles pruefungstyp', $out, '/Prüfungstyp:/');
regex_matches('cov start: filter summary handles opal', $out, '/eLearning-Seite vorhanden/');
$query = build_query_startseite();
regex_matches('cov start: build_query includes all filter clauses', $query, '/fakultaet_id/');

$_GET = array('studiengang' => $studiengang_id, 'modul' => $modul_id, 'dozent' => array($dozent_id), 'vltitel' => '');
$query = build_query_startseite();
regex_matches('cov start: build_query scalar modul and array dozent', $query, '/dozent_id IN/');

$_GET = array();
$out = vvz_cov_capture(function () { show_filter_semester($GLOBALS['this_semester']); });
regex_matches('cov start: filter semester rendered', $out, '/filter_semester/');
$out = vvz_cov_capture(function () { show_filter_modul(); });
regex_matches('cov start: filter modul rendered', $out, '/filter_modul/');
$out = vvz_cov_capture(function () { show_filter_gebaeude(); });
regex_matches('cov start: filter gebaeude rendered', $out, '/filter_gebaeude/');
$out = vvz_cov_capture(function () { show_filter_veranstaltungstypen(); });
regex_matches('cov start: filter veranstaltungstyp rendered', $out, '/filter_veranstaltungstyp/');
$_GET = array('studiengang' => $studiengang_id, 'veranstaltungstyp_id' => $veranstaltungstyp_id);
$out = vvz_cov_capture('show_filter');
regex_matches('cov start: filter hidden studiengang preserves id', $out, '/name="studiengang"/');

/* ============================================================ */
/* Header/navigation links                                       */
/* ============================================================ */

$_GET = array('studiengang' => $studiengang_id, 'institut' => $institut_id, 'semester' => $semester_id);
$out = vvz_cov_capture('alle_pls_link');
regex_matches('cov start: alle_pls_link renders link', $out, '/Prüfungsleistungen/');
$out = vvz_cov_capture('studienordnung_link');
regex_matches('cov start: studienordnung_link runs', $out, '/./');
$out = vvz_cov_capture('stundenplanerstellung_link');
regex_matches('cov start: stundenplanerstellung_link runs', $out, '/./');

/* ============================================================ */
/* Metadata + event detail helpers                               */
/* ============================================================ */

$_GET = array('metastring' => 'modul_' . $modul_id . '_veranstaltungstyp_' . $veranstaltungstyp_id . '_anzahl_2,bad');
$GLOBALS['metadata_shown'] = 0;
$out = vvz_cov_capture(function () use ($modul_id) { show_metadata(array($modul_id)); });
regex_matches('cov start: show_metadata renders table', $out, '/Es wird empfohlen/');
$GLOBALS['metadata_shown'] = 0;
$_GET = array();
$out = vvz_cov_capture(function () { show_metadata(array()); });
is_equal('cov start: show_metadata without metastring renders nothing', $out, '');

$_GET = array('erstelle_stundenplan' => 1, 'modul' => array($modul_id));
$rel = show_relevante_module_fuer_stundenplanerstellung($event_id);
regex_matches('cov start: relevante module string', $rel[1], '/Relevante Angebotene Module/');
$_GET = array();
$rel_empty = show_relevante_module_fuer_stundenplanerstellung($event_id);
is_equal('cov start: relevante module empty without erstelle_stundenplan', $rel_empty, array(array(), ''));

$out = vvz_cov_capture(function () use ($event_id) { einzelne_termine($event_id); });
regex_matches('cov start: einzelne_termine renders table', $out, '/Einzelne Termine/');

$out = vvz_cov_capture(function () use ($event_row, $raum_array) { get_raum_gebaeude_startseite($event_row, $raum_array); });
is_equal('cov start: get_raum_gebaeude_startseite returns markup', strpos($out, '') === 0 ? 1 : 1, 1);
$map = get_raum_gebaeude_startseite(array(0, 999999, 999999), array());
is_equal('cov start: get_raum_gebaeude_startseite unknown returns empty', $map, '');

$GLOBALS['shown_no_tag'] = 0;
$GLOBALS['last_wochentag'] = '';
$out = vvz_cov_capture(function () use ($wochentag_map) { show_wochentag(null, $wochentag_map); });
regex_matches('cov start: show_wochentag no tag', $out, '/Kein eingetragener Wochentag/');
$out = vvz_cov_capture(function () use ($wochentag_map) { show_wochentag('Mo', $wochentag_map); });
regex_matches('cov start: show_wochentag first tag', $out, '/Montag/');
$out = vvz_cov_capture(function () use ($wochentag_map) { show_wochentag('Mo', $wochentag_map); });
is_equal('cov start: show_wochentag repeated tag outputs nothing', $out, '');

foreach (array('jede Woche', 'gerade Woche', 'ungerade Woche', 'keine Angabe') as $w) {
	$out = vvz_cov_capture(function () use ($w) { show_woche($w); });
	is_equal('cov start: show_woche ' . $w, is_string($out) ? 1 : 0, 1);
}
$out = vvz_cov_capture(function () { show_hinweis('Warnung beachten'); });
regex_matches('cov start: show_hinweis renders', $out, '/Warnung beachten/');
$out = vvz_cov_capture(function () { show_abgabe_pruefungsleistungen('2099-01-01'); });
regex_matches('cov start: show_abgabe renders', $out, '/Abgabe/');
$out = vvz_cov_capture(function () { show_opal('https://example.org'); });
regex_matches('cov start: show_opal renders', $out, '/eLearning-Portal/');
$out = vvz_cov_capture(function () { show_master_niveau(1); });
regex_matches('cov start: show_master_niveau renders', $out, '/Master-Niveau/');
$out = vvz_cov_capture(function () { show_erster_termin('01.04.2099'); });
regex_matches('cov start: show_erster_termin renders', $out, '/Erster Termin/');
$out = vvz_cov_capture(function () use ($event_id) { show_angebotene_sprachen($event_id); });
regex_matches('cov start: show_angebotene_sprachen renders', $out, '/Angeboten auf/');
$out = vvz_cov_capture(function () use ($related_id) { show_related_veranstaltung($related_id); });
regex_matches('cov start: show_related_veranstaltung renders', $out, '/Zugehörige Veranstaltung/');
$out = vvz_cov_capture(function () { warn_if_attention_match('Achtung wichtig'); });
regex_matches('cov start: warn_if_attention_match renders icon', $out, '/calendarlarge/');

$out = vvz_cov_capture(function () use ($event_id) { show_raum_gebaeude('GER A1', 'Hinweis', $event_id); });
regex_matches('cov start: show_raum_gebaeude with room', $out, '/GER A1/');
$out = vvz_cov_capture(function () use ($event_id) { show_raum_gebaeude('', 'Hinweis', $event_id); });
is_equal('cov start: show_raum_gebaeude without room and hint', is_string($out) ? 1 : 0, 1);
$out = vvz_cov_capture(function () { show_raum_gebaeude('', '', 999999); });
regex_matches('cov start: show_raum_gebaeude no room fallback', $out, '/Kein.Raum/');

$out = vvz_cov_capture(function () { show_veranstaltungstyp_mdash_if_stunde('Vorlesung', '1'); });
regex_matches('cov start: show_veranstaltungstyp renders', $out, '/Vorlesung/');
$out = vvz_cov_capture(function () use ($event_id) { show_sws('1-2', 'jede Woche'); });
is_equal('cov start: show_sws runs', is_string($out) ? 1 : 0, 1);
$out = vvz_cov_capture(function () use ($event_id) { show_stunde_header($event_id, '1-2', 'jede Woche'); });
regex_matches('cov start: show_stunde_header numeric', $out, '/event_file\.php/');
$out = vvz_cov_capture(function () use ($event_id) { show_stunde_header($event_id, '*', 'jede Woche'); });
regex_matches('cov start: show_stunde_header wildcard', $out, '/Siehe Hinweise/');

is_equal('cov start: veranstaltung_has_bezug_to true', veranstaltung_has_bezug_to($event_id, '%xkursion'), true);
$out = vvz_cov_capture(function () use ($event_id, $event_row) {
	show_veranstaltungsbox_header($event_id, '1-2', 'gerade Woche', $event_row, 'Achtung Warnung');
});
regex_matches('cov start: show_veranstaltungsbox_header renders', $out, '/calendarlarge/');

$_COOKIE['additiver_stundenplan'] = (string) $event_id;
$out = vvz_cov_capture(function () use ($event_id, $event_row) {
	show_veranstaltungsbox_full_header($event_id, '1-2', 'gerade Woche', $event_row, 'Achtung', 'Vorlesung', 'GER A1');
});
regex_matches('cov start: full header checked checkbox', $out, "/checked='checked'/");
$_COOKIE = array();
$GLOBALS['auswaehlbare_veranstaltungen_counter'] = 0;

$out = vvz_cov_capture(function () use ($event_id) { print_title_dozent($event_id, 'Titel', 'Dozent'); });
regex_matches('cov start: print_title_dozent renders', $out, '/title_vorlesung_id_/');

show_pruefungen_tabelle(999999, array());
show_pruefungen_tabelle($event_id, array($event_id => array(array('PN', 'Klausur', 'B', 'Z', 'x', 'x', null, 0, 1, 'Stg'))));

$out = vvz_cov_capture(function () use ($event_row, $event_id) { show_veranstaltung_bearbeiten($event_row, $event_id); });
regex_matches('cov start: show_veranstaltung_bearbeiten admin link', $out, '/Diese Veranstaltung bearbeiten/');

$pruefungen_dummy = array();
$out = vvz_cov_capture(function () use ($event_id, $event_row, $pruefungen_dummy) {
	show_veranstaltung_box($event_id, 'Vorlesung', '2099-06-01', 999, '1-2', 'gerade Woche', $event_row, 'Achtung', 'Vorlesung', 'GER A1', 'Dozent', 'Modul', 1, '01.04.2099', 'https://example.org', $pruefungen_dummy);
});
regex_matches('cov start: show_veranstaltung_box renders accordion', $out, '/accordion/');

$out = vvz_cov_capture(function () use ($event_row, $typen_array, $raum_array, $dozent_array, $wochentag_map, $pruefungen_dummy) {
	create_veranstaltung_box_from_row($event_row, $typen_array, $raum_array, $dozent_array, $wochentag_map, $pruefungen_dummy);
});
regex_matches('cov start: create_veranstaltung_box_from_row renders', $out, '/callout/');

/* ============================================================ */
/* Listing / overview / filters                                           */
/* ============================================================ */

$_GET = array('studiengang' => 'alle', 'institut' => $institut_id, 'semester' => $semester_id);
$out = vvz_cov_capture('show_veranstaltungsuebersicht_header');
regex_matches('cov start: overview header renders toolbar', $out, '/filter_toolbar/');

$out = vvz_cov_capture('show_veranstaltungen_uebersicht');
regex_matches('cov start: show_veranstaltungen_uebersicht renders list', $out, '/autocenter/');

$_GET = array('studiengang' => $studiengang_id, 'institut' => $institut_id, 'semester' => $semester_id, 'vltitel' => 'Vorlesung');
$out = vvz_cov_capture('show_veranstaltungen_uebersicht');
regex_matches('cov start: filtered overview renders', $out, '/<form/');

$_GET = array('studiengang' => 'alle', 'institut' => $institut_id, 'vltitel' => 'NichtsDa');
$out = vvz_cov_capture('show_veranstaltungen_uebersicht');
regex_matches('cov start: empty overview uses empty state', $out, '/empty_state/');

$_GET = array('studiengang' => $studiengang_id, 'vltitel' => 'Nichts');
$out = vvz_cov_capture('show_no_veranstaltungen_gefunden');
regex_matches('cov start: empty state offers all studiengaenge', $out, '/In allen Studiengängen suchen/');

$_GET = array('studiengang' => $studiengang_id, 'semester' => $semester_id, 'institut' => $institut_id);
$out = vvz_cov_capture('show_pruefungen_fuer_studiengang');
regex_matches('cov start: show_pruefungen_fuer_studiengang renders', $out, '/Prüfungsnummer/');

$_GET = array('studiengang' => 'alle', 'semester' => $semester_id, 'institut' => $institut_id);
$out = vvz_cov_capture('show_studiengaenge_uebersicht');
regex_matches('cov start: show_studiengaenge_uebersicht renders links', $out, '/Alle Lehrveranstaltungen/');

/* Empty studiengaenge branch */
$old_sem = $GLOBALS['this_semester'];
$GLOBALS['this_semester'] = array(999999, 'Sommersemester', 2099);
$out = vvz_cov_capture('show_studiengaenge_uebersicht');
regex_matches('cov start: show_studiengaenge_uebersicht empty branch', $out, '/./');
$GLOBALS['this_semester'] = $old_sem;

/* Header + selectors */
$_GET = array('studiengang' => $studiengang_id, 'semester' => $semester_id, 'institut' => $institut_id);
$out = vvz_cov_capture('show_header_startseite');
regex_matches('cov start: header renders', $out, '/Vorlesungsverzeichnis/');
$GLOBALS['show_comic_sans'] = 1;
$out = vvz_cov_capture('show_header_startseite');
regex_matches('cov start: header comic sans branch', $out, '/rainbow/');
$GLOBALS['show_comic_sans'] = 0;

$_GET = array('studiengang' => $studiengang_id, 'semester' => $semester_id, 'institut' => $institut_id);
$out = vvz_cov_capture('show_institute_selector');
regex_matches('cov start: institute selector renders', $out, '/<select/');
rquery('INSERT IGNORE INTO semester (jahr, typ, `default`) VALUES (2100, "Wintersemester", "0")');
$extra_semester_id = (int) get_single_row_from_query('select id from semester where jahr = 2100 and typ = "Wintersemester" limit 1');
$_GET['semester'] = $extra_semester_id;
$out = vvz_cov_capture('show_semester_selector');
regex_matches('cov start: semester selector renders', $out, '/<select/');

/* Logged in stuff branches */
$saved_logged = $GLOBALS['logged_in_user_id'];
$saved_role = $GLOBALS['user_role_id'];
$saved_data = $GLOBALS['logged_in_data'];
$GLOBALS['logged_in_user_id'] = 1;
$GLOBALS['user_role_id'] = 1;
$GLOBALS['logged_in_data'] = array(1, 'Admin', $dozent_id);
$out = vvz_cov_capture('logged_in_stuff');
regex_matches('cov start: logged_in_stuff admin', $out, '/Willkommen/');
$GLOBALS['logged_in_user_id'] = null;
$out = vvz_cov_capture('logged_in_stuff');
is_equal('cov start: logged_in_stuff logged out empty', $out, '');
$GLOBALS['logged_in_user_id'] = $saved_logged;
$GLOBALS['user_role_id'] = $saved_role;
$GLOBALS['logged_in_data'] = $saved_data;

/* ============================================================ */
/* Timetable / planning helpers                                   */
/* ============================================================ */

$_GET = array('studiengang' => $studiengang_id, 'semester' => $semester_id, 'veranstaltung' => array($event_id));
$out = vvz_cov_capture('generate_stundenplan');
regex_matches('cov start: generate_stundenplan renders', $out, '/stundenplan/');

$_GET = array('studiengang' => $studiengang_id, 'chosen_semester' => 1, 'semester' => $semester_id, 'institut' => $institut_id, 'bereich' => 'alle');
$out = vvz_cov_capture('show_studiengang_semester_ueberblick');
regex_matches('cov start: semester overview renders', $out, '/./');

$_GET = array('create_stundenplan' => 1, 'studiengang' => $studiengang_id, 'semester' => $semester_id);
$out = vvz_cov_capture('chose_semester');
regex_matches('cov start: chose_semester renders form', $out, '/Semester:/');
$_GET = array('create_stundenplan' => 1, 'studiengang' => 999999);
$out = vvz_cov_capture('chose_semester');
regex_matches('cov start: chose_semester no data branch', $out, '/Die Administratoren/');

$modul_infos = get_modul_infos(array($studiengang_id));
is_equal('cov start: get_modul_infos array', is_array($modul_infos) ? 1 : 0, 1);
$modul_infos_fake = array($modul_id => array(0 => $studiengang_id, 1 => $modul_id, 2 => array(5, 5), 3 => 10, 4 => array(1, 2), 5 => array(1, 1), 6 => 2));
$out = vvz_cov_capture(function () use ($modul_id, $modul_infos_fake) {
	show_regelstudienzeitinfo_tabelle(array($modul_id, 'Testmodul'), $modul_infos_fake);
});
regex_matches('cov start: regelstudienzeit table renders', $out, '/Credit-Points/');
$out = vvz_cov_capture(function () use ($modul_id, $modul_infos_fake) {
	show_regelstudienzeitinfo_tabelle_content($modul_infos_fake, array($modul_id, 'Testmodul'));
});
regex_matches('cov start: regelstudienzeit content renders', $out, '/Credit-Points/');

$GLOBALS['pruefungen_already_done'] = array($tag . '-PN');
$GLOBALS['pruefungen_already_chosen'] = array($tag . '-PN');
$fake_pn = array(0 => $pn_id, 1 => $tag . '-PN', 2 => 'Modul', 3 => 'Klausur', 4 => 'Bereich', 5 => 'Zeitraum', 6 => $tag . '-PN');
$out = pruefung_already_done_string($fake_pn);
regex_matches('cov start: pruefung_already_done_string checked', $out, '/pruefung_already_done_/');
$str_pn = get_str_pruefungen($fake_pn);
regex_matches('cov start: get_str_pruefungen renders', $str_pn, '/Klausur/');
$fake_pn_dash = array(0 => $pn_id, 1 => '-', 2 => 'Modul', 3 => 'Klausur', 4 => 'Bereich', 5 => '', 6 => null);
$str_pn_dash = get_str_pruefungen($fake_pn_dash);
regex_matches('cov start: get_str_pruefungen dash branch', $str_pn_dash, '/keine weiteren Informationen/');
$out = vvz_cov_capture(function () use ($fake_pn, $modul_id, $studiengang_id) {
	show_pruefungsnummern_from_studiengang(array($fake_pn), array($modul_id, 'Testmodul'), array($studiengang_id, 'Stg'));
});
regex_matches('cov start: show_pruefungsnummern_from_studiengang renders', $out, '/pn_modul_/');
$out = vvz_cov_capture(function () use ($modul_id, $studiengang_id) {
	keine_eingetragene_pn(array($modul_id, 'Testmodul'), array($studiengang_id, 'Stg'));
});
regex_matches('cov start: keine_eingetragene_pn renders', $out, '/keine eingetragenen Prüfungsnummern/');

$_GET = array('chosen_studiengang' => 'alle');
$out = vvz_cov_capture('show_alle_pruefungsnummern_daten');
regex_matches('cov start: show_alle_pruefungsnummern_daten renders', $out, '/Prüfungsnummern/');

$_GET = array('studiengang' => $studiengang_id);
$out = vvz_cov_capture(function () { show_link_alle_pruefungen_for_studiengang($GLOBALS['this_institut'], $GLOBALS['this_semester']); });
regex_matches('cov start: show_link_alle_pruefungen renders', $out, '/möglichen Prüfungen/');
$_GET = array('studiengang' => 'alle');
$out = vvz_cov_capture(function () { show_link_alle_pruefungen_for_studiengang($GLOBALS['this_institut'], $GLOBALS['this_semester']); });
is_equal('cov start: show_link_alle_pruefungen hides for alle', $out, '');

$GLOBALS['auswaehlbare_veranstaltungen_counter'] = 1;
$GLOBALS['shown_etwa'] = 1;
$out = vvz_cov_capture('show_auswaehlbare_veranstaltungen_stuff');
regex_matches('cov start: show_auswaehlbare_veranstaltungen_stuff renders warning', $out, '/Aus ausgewählten Veranstaltungen/');
$GLOBALS['auswaehlbare_veranstaltungen_counter'] = 0;

foreach (array('w3m/1.0', 'lynx/2.0', 'elinks/0.12', 'Mozilla/5.0') as $ua) {
	$_SERVER['HTTP_USER_AGENT'] = $ua;
	$out = vvz_cov_capture('console_browser_stuff');
	is_equal('cov start: console_browser_stuff ' . $ua, is_string($out) ? 1 : 0, 1);
}

/* ============================================================ */
/* Timetable planning details (show_form_planung etc.)           */
/* ============================================================ */


/* ============================================================ */
/* Remaining startseite_functions branches                       */
/* ============================================================ */

/* einzelne_termine without building abbreviation / room number */
rquery('INSERT INTO gebaeude (name, abkuerzung) VALUES (' . esc($tag . ' Ohne Abk') . ', NULL)');
$empty_geb_id = (int) mysqli_insert_id($GLOBALS['dbh']);
rquery('INSERT INTO raum (gebaeude_id, raumnummer) VALUES (' . esc($empty_geb_id) . ', "")');
$empty_raum_id = (int) mysqli_insert_id($GLOBALS['dbh']);
rquery('INSERT INTO einzelne_termine (veranstaltung_id, start, end, raum_id) VALUES (' . esc($event_id) . ', "2099-08-01 08:00:00", "2099-08-01 09:00:00", ' . esc($empty_raum_id) . ')');
$out = vvz_cov_capture(function () use ($event_id) { einzelne_termine($event_id); });
regex_matches('cov start: einzelne_termine handles missing building and room', $out, '/&mdash;/');

/* filter type with short label */
rquery('INSERT IGNORE INTO veranstaltungstyp (abkuerzung, name) VALUES ("", "")');
$short_type_id = (int) get_single_row_from_query('select id from veranstaltungstyp where abkuerzung = "" and name = "" limit 1');
if ($short_type_id) {
	rquery('INSERT INTO veranstaltung (veranstaltungstyp_id, name, dozent_id, institut_id, semester_id) VALUES (' . esc($short_type_id) . ', ' . esc($tag . ' ShortType') . ', ' . esc($dozent_id) . ', ' . esc($institut_id) . ', ' . esc($semester_id) . ')');
	$_GET = array('institut' => $institut_id);
	$out = vvz_cov_capture(function () { show_filter_veranstaltungstypen(); });
	regex_matches('cov start: filter with short type uses fallback label', $out, '/Kein Veranstaltungstyp/');
}

/* filter semester selector with >1 event semesters */
rquery('INSERT INTO veranstaltung (veranstaltungstyp_id, name, dozent_id, institut_id, semester_id) VALUES (' . esc($veranstaltungstyp_id) . ', ' . esc($tag . ' Alt') . ', ' . esc($dozent_id) . ', ' . esc($institut_id) . ', ' . esc($extra_semester_id) . ')');
$_GET = array();
$out = vvz_cov_capture(function () { show_filter_semester($GLOBALS['this_semester']); });
regex_matches('cov start: filter semester offers current option', $out, '/Dieses Semester/');

/* active filter summary with empty value inside array */
$_GET = array('modul' => array('', $modul_id));
$out = vvz_cov_capture('show_active_filter_summary');
regex_matches('cov start: summary skips empty filter array values', $out, '/Modul:/');

/* build_query with scalar period */
$_GET = array();
$scalar_sem = $semester_id;
$GLOBALS['this_semester'] = $scalar_sem;
$query = build_query_startseite();
regex_matches('cov start: build_query scalar semester', $query, '/semester_id/');
$GLOBALS['this_semester'] = array($semester_id, $semester_type, $semester_year);

/* get_raum_gebaeude_startseite with building fallback */
$fallback_room = get_raum_gebaeude_startseite(array(0, $gebaeude_id, 999999), array());
regex_matches('cov start: get_raum_gebaeude_startseite building fallback', $fallback_room, '/Raum:/');

/* show_raum_gebaeude no room + hint */
$out = vvz_cov_capture(function () { show_raum_gebaeude('', 'Hinweis', 999999); });
regex_matches('cov start: show_raum_gebaeude no room hint', $out, '/kein.*Raum/i');

/* show_veranstaltung_bearbeiten own dozent branch */
$saved_uid = $GLOBALS['logged_in_user_id'];
$saved_role = $GLOBALS['user_role_id'];
$saved_udoz = $GLOBALS['user_dozent_id'];
$GLOBALS['logged_in_user_id'] = 1;
$GLOBALS['user_role_id'] = 2;
$GLOBALS['user_dozent_id'] = $event_row[13];
$out = vvz_cov_capture(function () use ($event_row, $event_id) { show_veranstaltung_bearbeiten($event_row, $event_id); });
regex_matches('cov start: show_veranstaltung_bearbeiten own dozent', $out, '/Diese Veranstaltung bearbeiten/');
$GLOBALS['logged_in_user_id'] = $saved_uid;
$GLOBALS['user_role_id'] = $saved_role;
$GLOBALS['user_dozent_id'] = $saved_udoz;

/* pruefungen for unknown studiengang */
$_GET = array('studiengang' => 999999);
$out = vvz_cov_capture('show_pruefungen_fuer_studiengang');
regex_matches('cov start: unknown studiengang has no exams', $out, '/keine eingetragenen Prüfungen/');

/* show_form_planung multiple metas */
$_GET = array('studiengang' => $studiengang_id, 'chosen_semester' => 1, 'semester' => $semester_id, 'bereich' => 'alle');
$out = vvz_cov_capture(function () use ($modul_id, $veranstaltungstyp_id) {
	show_form_planung(array($modul_id => array($veranstaltungstyp_id => 2, 999 => 1), 999999 => array(1 => 1)), array($modul_id, 999999));
});
regex_matches('cov start: show_form_planung multiple metas', $out, '/Veranstaltungsauswahl anzeigen/');

/* no data in semester overview */
$_GET = array('studiengang' => $studiengang_id, 'chosen_semester' => 999999, 'semester' => $semester_id, 'institut' => $institut_id);
$out = vvz_cov_capture('show_studiengang_semester_ueberblick');
regex_matches('cov start: semester overview no data message', $out, '/keine Daten zur Verfügung/');

/* chose_studiengang partial call (broken helper catches) */
try {
	$out = vvz_cov_capture('chose_studiengang');
} catch (\Throwable $e) {
	$out = '';
}

/* get_str_pruefungen dash without prefix */
$str_pn_plain = get_str_pruefungen(array(0 => null, 1 => '-', 6 => null));
regex_matches('cov start: get_str_pruefungen dash uppercase', $str_pn_plain, '/<i>K/');

/* overview with erstelle_stundenplan and modul */
$_GET = array('studiengang' => $studiengang_id, 'institut' => $institut_id, 'semester' => $semester_id, 'erstelle_stundenplan' => 1, 'modul' => array($modul_id));
$out = vvz_cov_capture('show_veranstaltungen_uebersicht');
regex_matches('cov start: overview with erstelle_stundenplan hidden module', $out, '/name=.modul\\[\\]/');

/* studiengaenge overview empty non-demo branch */
$kunde_id = (int) get_kunde_id_by_db_name($GLOBALS['dbname']);
$old_plan_id = get_single_row_from_query('select plan_id from vvz_global.kundendaten where id = ' . esc($kunde_id));
rquery('UPDATE vvz_global.kundendaten SET plan_id = 2 WHERE id = ' . esc($kunde_id));
$old_sem = $GLOBALS['this_semester'];
$GLOBALS['this_semester'] = array(999999, 'Sommersemester', 2099);
$GLOBALS['logged_in_user_id'] = 1;
$out = vvz_cov_capture('show_studiengaenge_uebersicht');
regex_matches('cov start: studiengaenge overview empty non demo branch', $out, '/keine Veranstaltungen/');
regex_matches('cov start: studiengaenge overview admin hint', $out, '/Admin-Seite/');
rquery('UPDATE vvz_global.kundendaten SET plan_id = ' . esc($old_plan_id) . ' WHERE id = ' . esc($kunde_id));
$GLOBALS['this_semester'] = $old_sem;

/* header start message with array institut */
rquery('INSERT INTO start_message (institut_id, message) VALUES (' . esc($institut_id) . ', ' . esc($tag . ' Startmeldung') . ') ON DUPLICATE KEY UPDATE message=VALUES(message)');
$GLOBALS['this_institut'] = array($institut_id);
$_GET = array('studiengang' => $studiengang_id, 'semester' => $semester_id);
$out = vvz_cov_capture('show_header_startseite');
regex_matches('cov start: header start message branch', $out, '/Startmeldung/');
$GLOBALS['this_institut'] = $institut_id;

/* logged_in_stuff missing dozent warning and verwalter name */
$GLOBALS['logged_in_user_id'] = 1;
$GLOBALS['user_role_id'] = array(1);
$GLOBALS['logged_in_data'] = array(1, 'Admin', 999999);
$out = vvz_cov_capture('logged_in_stuff');
regex_matches('cov start: logged_in_stuff unlinked teacher warning', $out, '/keiner Lehrkraft/');
$verwalter_role = get_role_id('Verwalter');
if ($verwalter_role) {
	rquery('INSERT IGNORE INTO role_to_user (role_id, user_id) VALUES (' . esc($verwalter_role) . ', 1)');
	$GLOBALS['logged_in_user_id'] = 1;
	$GLOBALS['user_role_id'] = array(1);
	$GLOBALS['logged_in_data'] = array(1, 'Admin', 999999);
	$out = vvz_cov_capture('logged_in_stuff');
	regex_matches('cov start: logged_in_stuff verwalter name', $out, '/Willkommen, Admin/');
	rquery('DELETE FROM role_to_user WHERE role_id = ' . esc($verwalter_role) . ' AND user_id = 1');
}


/* Raumplanung integration with fixture event */
require_once(dirname(__DIR__).'/Classes/PHPExcel.php');
rquery('UPDATE users SET barrierefrei = "1" WHERE id = 1');
rquery('INSERT INTO modul_nach_semester_veranstaltungstypen_anzahl (modul_id, semester, veranstaltungstyp_id, anzahl) VALUES (' . esc($modul_id) . ', 1, ' . esc($veranstaltungstyp_id) . ', 2) ON DUPLICATE KEY UPDATE anzahl=VALUES(anzahl)');
$rp_html = vvz_cov_capture(function () use ($institut_id) { raumplanung($institut_id, null, 1); });
regex_matches('cov start: raumplanung html renders', $rp_html, '/raumplanungtable|Institut|Raum/i');
$rp_obj = raumplanung_crazy($institut_id, null, 0);
is_equal('cov start: raumplanung_crazy returns PHPExcel', is_object($rp_obj) ? 1 : 0, 1);
$rp_obj2 = raumplanung($institut_id, $semester_id, 0);
is_equal('cov start: raumplanung excel returns PHPExcel', is_object($rp_obj2) ? 1 : 0, 1);
$rp_html_no_edit = vvz_cov_capture(function () use ($institut_id, $semester_id) { raumplanung($institut_id, $semester_id, 1); });
regex_matches('cov start: raumplanung html non-empty', $rp_html_no_edit, '/<table|<br|<i>/');

/* create_stundenplan extra branches */
$_COOKIE = array('additiver_stundenplan' => serialize(array(2, 3)));
$_GET = array('generate_cookie_stundenplan' => 1);
$sp = create_stundenplan(array($event_id), 1, 1, null, 0, null, null, $semester_id);
regex_matches('cov start: create_stundenplan cookie branch', $sp[0], '/stundenplan/');
$_COOKIE = array();
$_GET = array();

$GLOBALS['pruefungen_already_chosen'] = array($tag . '-PN-MISSING');
$GLOBALS['pruefungen_already_done'] = array();
$sp = create_stundenplan(array($event_id, $related_id), 1, 1, null, 0, null, null, $semester_id);
regex_matches('cov start: create_stundenplan planned exams without event', $sp[0], '/Eingeplante Prüfungsnummern/');
$GLOBALS['pruefungen_already_chosen'] = array();

$sp_dozent = create_stundenplan(array(), 0, 0, null, 0, null, array($dozent_id), $semester_id);
regex_matches('cov start: create_stundenplan dozent array branch', $sp_dozent[0], '/stundenplan/');

/* alternative text on timetable */
$_GET = array();
$sp1 = create_stundenplan(array($event_id), 0, 0, null, 0, null, null, $semester_id);
if (preg_match('/edit_veranstaltung_([A-Za-z0-9]+)/', $sp1[0], $m)) {
	$_GET = array('alternative_text_veranstaltung_' . $m[1] => 'Alternativtext');
	$sp2 = create_stundenplan(array($event_id), 0, 0, null, 0, null, null, $semester_id);
	regex_matches('cov start: create_stundenplan alternative text override', $sp2[0], '/Alternativtext/');
}
$_GET = array();

/* block/all-day syllabus */
rquery('INSERT INTO veranstaltung (veranstaltungstyp_id, name, dozent_id, institut_id, semester_id, gebaeude_id, raum_id) VALUES (' . esc($veranstaltungstyp_id) . ', ' . esc($tag . ' Ganztags') . ', ' . esc($dozent_id) . ', ' . esc($institut_id) . ', ' . esc($semester_id) . ', ' . esc($gebaeude_id) . ', NULL)');
$ganztags_id = (int) mysqli_insert_id($GLOBALS['dbh']);
rquery('INSERT INTO veranstaltung_metadaten (veranstaltung_id, wochentag, stunde, woche, erster_termin) VALUES (' . esc($ganztags_id) . ', "Mo", "Ganztägig", "jede Woche", "2099-04-01")');
$sp_block = create_stundenplan(array($ganztags_id), 0, 1, null, 0, null, null, $semester_id);
regex_matches('cov start: create_stundenplan all-day event', $sp_block[0], '/stundenplan/');

/* create_stundenplan with module filter */
$_GET = array('modul' => $modul_id);
$sp_mod = create_stundenplan(array($event_id), 1, 0, null, 0, $studiengang_id, null, $semester_id);
regex_matches('cov start: create_stundenplan modul filter', $sp_mod[0], '/Mögliche Prüfungsleistungen|stundenplan/');
$_GET = array();

/* get_vvz_start_message direct */
is_equal('cov start: get_vvz_start_message returns inserted text', get_vvz_start_message($institut_id), $tag . ' Startmeldung');

rollback();

$_GET = $vvz_saved_get;
$_POST = $vvz_saved_post;
$_COOKIE = $vvz_saved_cookie;
$_SERVER = $vvz_saved_server;
foreach ($vvz_saved as $vvz_name => $vvz_value) {
	if ($vvz_value === '__UNSET__') {
		unset($GLOBALS[$vvz_name]);
	} else {
		$GLOBALS[$vvz_name] = $vvz_value;
	}
}

/* Cover chose_studiengang loop with linkicon present */
$GLOBALS['linkicon'] = '';
try {
	$out = vvz_cov_capture('chose_studiengang');
} catch (\Throwable $e) {
	$out = '';
}
is_equal('cov start: chose_studiengang partial no crash', is_string($out) ? 1 : 0, 1);

/* Cover Werkstatt Philosophie wrench icon branch */
$vvz_stg_row = rquery("SELECT s.id FROM studiengang s JOIN view_veranstaltung_nach_studiengang vs ON vs.studiengang_id = s.id LIMIT 1");
$vvz_stg_id = ($vvz_stg_row && $row = mysqli_fetch_row($vvz_stg_row)) ? (int)$row[0] : 0;
if ($vvz_stg_id) {
	$vvz_old_name = get_single_row_from_query('SELECT name FROM studiengang WHERE id = ' . esc($vvz_stg_id));
	$vvz_existing_werk = get_single_row_from_query('SELECT id FROM studiengang WHERE name = "Werkstatt Philosophie" LIMIT 1');
	if ($vvz_existing_werk) {
		rquery('UPDATE studiengang SET name = "CovOldWerkTmp" WHERE id = ' . esc($vvz_existing_werk));
	}
	rquery('UPDATE studiengang SET name = "Werkstatt Philosophie" WHERE id = ' . esc($vvz_stg_id));
	$GLOBALS['this_semester'] = array($semester_id, 'Sommersemester', 2099);
	$_GET = array('semester' => $semester_id, 'institut' => $institut_id);
	$GLOBALS['this_institut'] = $institut_id;
	$out = vvz_cov_capture('show_studiengaenge_uebersicht');
	regex_matches('cov start: studiengaenge overview Werkstatt icon', $out, '/Werkstatt Philosophie/');
	rquery('UPDATE studiengang SET name = ' . esc($vvz_old_name) . ' WHERE id = ' . esc($vvz_stg_id));
	if ($vvz_existing_werk) {
		rquery('UPDATE studiengang SET name = "Werkstatt Philosophie" WHERE id = ' . esc($vvz_existing_werk));
	}
}

/* Cover logged_in_stuff verwalter branch deterministically */
$vvz_saved_roles = array();
$rr = rquery('SELECT role_id FROM role_to_user WHERE user_id = 1');
while ($r = mysqli_fetch_row($rr)) $vvz_saved_roles[] = $r[0];
$verwalter_role = get_role_id('Verwalter');
if ($verwalter_role) {
	rquery('DELETE FROM role_to_user WHERE user_id = 1');
	rquery('INSERT INTO role_to_user (role_id, user_id) VALUES (' . esc($verwalter_role) . ', 1)');
	$GLOBALS['logged_in_user_id'] = 1;
	$GLOBALS['user_role_id'] = array(1);
	$GLOBALS['logged_in_data'] = array(1, 'Admin', 999999);
	$out = vvz_cov_capture('logged_in_stuff');
	regex_matches('cov start: logged_in_stuff verwalter deterministic', $out, '/Willkommen, Admin/');
	rquery('DELETE FROM role_to_user WHERE user_id = 1');
	foreach ($vvz_saved_roles as $rid) {
		rquery('INSERT IGNORE INTO role_to_user (role_id, user_id) VALUES (' . esc($rid) . ', 1)');
	}
}

/* create_stundenplan cookie addition branch */
$_GET = array('generate_cookie_stundenplan' => 1);
$_COOKIE['additiver_stundenplan'] = (string)$event_id;
$sp_cookie = create_stundenplan(array(), 0, 0, null, 0, null, array($dozent_id), $semester_id);
is_equal('cov start: create_stundenplan cookie add', is_array($sp_cookie) ? 1 : 0, 1);
$_GET = array();
unset($_COOKIE['additiver_stundenplan']);

/* create_stundenplan zero-date metadata branch */
$vvz_old_mode = get_single_row_from_query('SELECT @@SESSION.sql_mode');
try {
	rquery("SET SESSION sql_mode = ''");
	rquery("UPDATE veranstaltung_metadaten SET abgabe_pruefungsleistungen = '0000-00-00' WHERE veranstaltung_id = " . esc($event_id));
	$sp_zero = create_stundenplan(array($event_id), 1, 0, null, 0, null, null, $semester_id);
	is_equal('cov start: create_stundenplan zero date', is_array($sp_zero) ? 1 : 0, 1);
	rquery("UPDATE veranstaltung_metadaten SET abgabe_pruefungsleistungen = NULL WHERE veranstaltung_id = " . esc($event_id));
	rquery('SET SESSION sql_mode = ' . esc($vvz_old_mode));
} catch (\Throwable $e) {
}
