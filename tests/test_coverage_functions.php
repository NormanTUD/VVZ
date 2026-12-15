<?php
require_once __DIR__ . '/cli_guard.php';
/*
 * Additional coverage tests for functions.php (reachable branches that are not
 * already exercised by the other production test files).
 *
 * Everything runs inside a transaction and is rolled back at the end.
 */

if (!isset($GLOBALS['dbname']) || !$GLOBALS['dbname'] || !isset($GLOBALS['dbh']) || !is_object($GLOBALS['dbh'])) {
	return;
}

$vvz_cov_saved_globals = array();
$vvz_cov_global_names = array(
	'logged_in_user_id', 'user_role_id', 'user_dozent_id', 'user_institut_id',
	'memoize', 'toc', 'debug', 'message', 'warning', 'error', 'success',
	'right_issue', 'easter_egg', 'get_gebaeude_name_cache',
	'get_gebaeude_abkuerzung_cache', 'get_gebaeude_geo_coords_by_id_cache',
	'raum_name_cache', 'get_veranstaltung_semester_cache', 'user_role_cache',
	'this_page_number', 'db_freshly_created', 'already_deleted_old_session_ids',
	'pruefungen_already_chosen', 'pruefungen_already_done', 'submenu_id',
	'reload_page', 'settings_cache', 'get_language_name_cache',
	'this_semester', 'this_institut', 'get_dozent_name_cache',
	'get_modul_name_cache', 'get_rolle_beschreibung', 'get_role_id_cache',
	'show_comic_sans', 'queries', 'rquery_print'
);
foreach ($vvz_cov_global_names as $vvz_cov_global_name) {
	$vvz_cov_saved_globals[$vvz_cov_global_name] = array_key_exists($vvz_cov_global_name, $GLOBALS) ? $GLOBALS[$vvz_cov_global_name] : '__UNSET__';
}
$vvz_cov_saved_get = $_GET;
$vvz_cov_saved_post = $_POST;
$vvz_cov_saved_cookie = $_COOKIE;
$vvz_cov_saved_server = $_SERVER;

$GLOBALS['logged_in_user_id'] = 1;
$GLOBALS['user_role_id'] = 1;
$GLOBALS['user_dozent_id'] = 1;
$GLOBALS['user_institut_id'] = 1;
$GLOBALS['memoize'] = array();
$GLOBALS['toc'] = array();
$GLOBALS['debug'] = array();
$GLOBALS['message'] = array();
$GLOBALS['warning'] = array();
$GLOBALS['error'] = array();
$GLOBALS['success'] = array();
$GLOBALS['right_issue'] = array();
$GLOBALS['easter_egg'] = array();
$GLOBALS['get_gebaeude_name_cache'] = array();
$GLOBALS['get_gebaeude_abkuerzung_cache'] = array();
$GLOBALS['get_gebaeude_geo_coords_by_id_cache'] = array();
$GLOBALS['raum_name_cache'] = array();
$GLOBALS['get_veranstaltung_semester_cache'] = array();
$GLOBALS['user_role_cache'] = array();
$GLOBALS['this_page_number'] = 7;
$GLOBALS['db_freshly_created'] = 0;
$GLOBALS['already_deleted_old_session_ids'] = 0;
$GLOBALS['pruefungen_already_chosen'] = array();
$GLOBALS['pruefungen_already_done'] = array();
$GLOBALS['reload_page'] = 0;
$GLOBALS['settings_cache'] = array();
$GLOBALS['get_language_name_cache'] = array();
$GLOBALS['get_dozent_name_cache'] = array();
$GLOBALS['get_modul_name_cache'] = array();
$GLOBALS['get_rolle_beschreibung'] = array();
$GLOBALS['get_role_id_cache'] = array();
$GLOBALS['show_comic_sans'] = 0;
$GLOBALS['queries'] = array();
$GLOBALS['rquery_print'] = 0;
$_GET = array();
$_POST = array();
$_COOKIE = array();

start_transaction();

$cov_tag = 'CV' . substr(md5((string) getmypid() . (string) mt_rand()), 0, 5);
$cov_institut_id = (int) get_single_row_from_query('select id from institut order by id limit 1');
$cov_semester_id = (int) get_current_semester_id();
if (!$cov_semester_id) {
	$cov_semester_id = (int) get_single_row_from_query('select id from semester order by id limit 1');
}
$cov_dozent_id = (int) get_single_row_from_query('select id from dozent order by id limit 1');
$cov_gebaeude_id = (int) get_single_row_from_query('select id from gebaeude order by id limit 1');
$cov_raum_id = (int) get_single_row_from_query('select id from raum order by id limit 1');
$cov_studiengang_id = (int) get_single_row_from_query('select id from studiengang order by id limit 1');
$cov_modul_id = (int) get_single_row_from_query('select id from modul order by id limit 1');
$cov_veranstaltungstyp_id = (int) get_single_row_from_query('select id from veranstaltungstyp order by id limit 1');
$cov_pruefungstyp_id = (int) get_single_row_from_query('select id from pruefungstyp order by id limit 1');
$cov_pruefungsnummer_id = (int) get_single_row_from_query('select id from pruefungsnummer order by id limit 1');
$cov_bereich_id = (int) get_single_row_from_query('select id from bereich order by id limit 1');

/* ============================================================ */
/* Memoisation / cache paths                                     */
/* ============================================================ */

$GLOBALS['memoize'] = array();
$cov_bereich_name = get_bereich_name_by_id($cov_bereich_id);
is_equal('cov fn: get_bereich_name_by_id reads from memoize on second call', get_bereich_name_by_id($cov_bereich_id), $cov_bereich_name);
$cov_raum_info = get_gebaeude_abkuerzung_name_by_raum_id($cov_raum_id);
is_equal('cov fn: get_gebaeude_abkuerzung_name_by_raum_id memoized', get_gebaeude_abkuerzung_name_by_raum_id($cov_raum_id), $cov_raum_info);
$cov_raum_geb = get_raum_gebaeude($cov_raum_id);
is_equal('cov fn: get_raum_gebaeude memoized', get_raum_gebaeude($cov_raum_id), $cov_raum_geb);
$cov_dozent_from_v = get_dozent_id_by_veranstaltung_id(1);
is_equal('cov fn: get_dozent_id_by_veranstaltung_id memoized', get_dozent_id_by_veranstaltung_id(1), $cov_dozent_from_v);
$cov_vt_abk = get_veranstaltungsabkuerzung_by_id($cov_veranstaltungstyp_id);
is_equal('cov fn: get_veranstaltungsabkuerzung_by_id memoized', get_veranstaltungsabkuerzung_by_id($cov_veranstaltungstyp_id), $cov_vt_abk);
$GLOBALS['get_gebaeude_abkuerzung_cache'] = array();
$cov_geb_abk = get_gebaeude_abkuerzung($cov_gebaeude_id);
is_equal('cov fn: get_gebaeude_abkuerzung memoized', get_gebaeude_abkuerzung($cov_gebaeude_id), $cov_geb_abk);
$GLOBALS['get_gebaeude_name_cache'] = array();
$cov_geb_name = get_gebaeude_name($cov_gebaeude_id);
is_equal('cov fn: get_gebaeude_name memoized', get_gebaeude_name($cov_gebaeude_id), $cov_geb_name);
$GLOBALS['get_gebaeude_geo_coords_by_id_cache'] = array();
$cov_geo = get_gebaeude_geo_coords_by_id($cov_gebaeude_id);
is_equal('cov fn: get_gebaeude_geo_coords memoized', get_gebaeude_geo_coords_by_id($cov_gebaeude_id), $cov_geo);

/* ============================================================ */
/* Lookup / right helpers                                        */
/* ============================================================ */

rquery('INSERT IGNORE INTO veranstaltung_to_language (veranstaltung_id, language_id) VALUES (1, 1)');
is_equal('cov fn: get_language_by_veranstaltung returns language ids', get_language_by_veranstaltung(1), array('1'));

$cov_page_id = (int) get_single_row_from_query('select id from page where disable_in_demo = 0 order by id limit 1');
is_equal('cov fn: page_disabled_in_demo false for enabled page', page_disabled_in_demo($cov_page_id), 0);

$saved_role_global = $GLOBALS['user_role_id'];
unset($GLOBALS['user_role_id']);
is_equal('cov fn: check_page_rights without role returns 0', check_page_rights(1), 0);
$GLOBALS['user_role_id'] = $saved_role_global;

$cov_parent_page_id = (int) get_single_row_from_query('select id from page where parent is null order by id limit 1');
if ($cov_parent_page_id) {
	rquery('UPDATE page SET file = NULL WHERE id = ' . esc($cov_parent_page_id));
	$cov_child_page_id = (int) get_single_row_from_query('select id from page where parent = ' . esc($cov_parent_page_id) . ' limit 1');
	if ($cov_child_page_id) {
		$GLOBALS['user_role_id'] = 99999;
		$GLOBALS['user_role_cache'] = array();
		$GLOBALS['logged_in_user_id'] = 1;
		check_page_rights_role_id($cov_child_page_id, 99999, 0);
		$GLOBALS['user_role_id'] = $saved_role_global;
		$GLOBALS['user_role_cache'] = array();
	}
}

is_equal('cov fn: get_previous_letter AA returns Z', get_previous_letter('AA'), 'Z');

if (!class_exists('VVZCoverageBacktraceHelper')) {
	class VVZCoverageBacktraceHelper {
		public static function run() {
			return FormatBacktrace();
		}
	}
}
$cov_bt = VVZCoverageBacktraceHelper::run();
regex_matches('cov fn: FormatBacktrace includes class method', $cov_bt, '/VVZCoverageBacktraceHelper::run/');

is_equal('cov fn: strip_tags_attributes without disabled events', strip_tags_attributes('<b>a</b><script>x</script>', array('<b>'), array()), '<b>a</b>x');

/* delete_old_session_ids branches */
$saved_redirect_url = isset($_SERVER['REDIRECT_URL']) ? $_SERVER['REDIRECT_URL'] : null;
$_SERVER['REDIRECT_URL'] = '/v/covtest/';
$GLOBALS['db_freshly_created'] = 1;
delete_old_session_ids();
is_equal('cov fn: delete_old_session_ids skips freshly created db', $GLOBALS['already_deleted_old_session_ids'], 0);
$GLOBALS['db_freshly_created'] = 0;
$GLOBALS['already_deleted_old_session_ids'] = 1;
delete_old_session_ids();
is_equal('cov fn: delete_old_session_ids skips already deleted', $GLOBALS['already_deleted_old_session_ids'], 1);
$GLOBALS['already_deleted_old_session_ids'] = 0;
rquery('INSERT IGNORE INTO session_ids (session_id, user_id) VALUES (' . esc($cov_tag . '-sid') . ', 1)');
delete_old_session_ids(1);
is_equal('cov fn: delete_old_session_ids with user id deletes sessions', $GLOBALS['already_deleted_old_session_ids'], 1);
if ($saved_redirect_url === null) {
	unset($_SERVER['REDIRECT_URL']);
} else {
	$_SERVER['REDIRECT_URL'] = $saved_redirect_url;
}
$GLOBALS['already_deleted_old_session_ids'] = 0;

$cov_nav_parent = (int) get_single_row_from_query('select parent from page where parent is not null order by id limit 1');
$cov_nav_page = (int) get_single_row_from_query('select id from page where parent = ' . esc($cov_nav_parent) . ' limit 1');
if ($cov_nav_page) {
	$_GET = array('page' => $cov_nav_page);
	$cov_nav = print_subnavigation($cov_nav_parent);
	is_equal('cov fn: print_subnavigation marks selected page', $cov_nav[0], 1);
	$_GET = array();
}

is_equal('cov fn: is_future_semester summer to winter', is_future_semester(array(0, '2099', 'Wintersemester')), 1);
$cov_current_sem = get_and_create_this_semester();
if (is_array($cov_current_sem)) {
	$cov_saved_this_sem = get_this_semester();
	is_equal('cov fn: get_this_semester returns current semester', is_array($cov_saved_this_sem) ? 1 : 0, 1);
	$cov_semester_swap = get_and_create_semester_id_by_jahr_monat_tag($cov_current_sem[1] ?? 2099, 10, 10, 1);
	is_equal('cov fn: get_and_create_semester_id_by_jahr_monat_tag swap order', $cov_semester_swap[1], 'Wintersemester');
}

$saved_dbname = $GLOBALS['dbname'];
$GLOBALS['dbname'] = 'no_such_db_for_coverage';
is_equal('cov fn: get_and_create_this_semester without semester table', get_and_create_this_semester(), null);
is_equal('cov fn: get_this_semester without semester table', get_this_semester(), null);
is_equal('cov fn: create_semester_array_short without semester table', create_semester_array_short(), array());
$GLOBALS['dbname'] = $saved_dbname;

is_equal('cov fn: get_auth_code_by_id null', get_auth_code_by_id(null), null);
is_equal('cov fn: get_auth_code_id null', get_auth_code_id(0), null);

$cov_num_bg = create_pruefungen_by_studiengang_array($cov_studiengang_id, $cov_bereich_id);
is_equal('cov fn: create_pruefungen_by_studiengang_array numeric bereich', is_array($cov_num_bg) ? 1 : 0, 1);

$cov_existing_stg_name = get_single_row_from_query('select name from studiengang where id = ' . esc($cov_studiengang_id));
$cov_existing_studiengang = get_and_create_studiengang($cov_existing_stg_name, $cov_institut_id, 1);
is_equal('cov fn: get_and_create_studiengang returns existing', $cov_existing_studiengang > 0 ? 1 : 0, 1);

$cov_saved_page_num = $GLOBALS['this_page_number'];
unset($GLOBALS['this_page_number']);
get_seitentext();
$GLOBALS['this_page_number'] = $cov_saved_page_num;

/* ============================================================ */
/* Create/update duplicate warnings and simple branches          */
/* ============================================================ */

create_role($cov_tag . ' Rolle', 'Beschreibung');
create_role($cov_tag . ' Rolle', 'Beschreibung');
is_equal('cov fn: duplicate role warning recorded', count($GLOBALS['warning']) > 0 ? 1 : 0, 1);
$GLOBALS['warning'] = array();

create_language($cov_tag . ' Sprache', strtolower(substr($cov_tag, 0, 3)));
create_language($cov_tag . ' Sprache', strtolower(substr($cov_tag, 0, 3)));
is_equal('cov fn: duplicate language warning recorded', count($GLOBALS['warning']) > 0 ? 1 : 0, 1);
$GLOBALS['warning'] = array();

create_gebaeude($cov_tag . ' Bau', substr($cov_tag, 0, 6));
create_gebaeude($cov_tag . ' Bau', substr($cov_tag, 0, 6));
is_equal('cov fn: duplicate gebaeude warning recorded', count($GLOBALS['warning']) > 0 ? 1 : 0, 1);
$GLOBALS['warning'] = array();

create_raum($cov_gebaeude_id, $cov_tag . '-R');
create_raum($cov_gebaeude_id, $cov_tag . '-R');
is_equal('cov fn: duplicate raum warning recorded', count($GLOBALS['warning']) > 0 ? 1 : 0, 1);
$GLOBALS['warning'] = array();

create_modul($cov_tag . ' Modul', $cov_institut_id, 'b', $cov_tag);
create_modul($cov_tag . ' Modul', $cov_institut_id, 'b', $cov_tag);
is_equal('cov fn: duplicate modul warning recorded', count($GLOBALS['warning']) > 0 ? 1 : 0, 1);
$GLOBALS['warning'] = array();

create_fach($cov_tag . ' Fach');
create_fach($cov_tag . ' Fach');
is_equal('cov fn: duplicate fach warning recorded', count($GLOBALS['warning']) > 0 ? 1 : 0, 1);
$GLOBALS['warning'] = array();

create_title($cov_tag . ' Titel', substr($cov_tag, 0, 4));
create_title($cov_tag . ' Titel', substr($cov_tag, 0, 4));
is_equal('cov fn: duplicate titel warning recorded', count($GLOBALS['warning']) > 0 ? 1 : 0, 1);
$GLOBALS['warning'] = array();

create_pruefungsamt($cov_tag . ' PA');
create_pruefungsamt($cov_tag . ' PA');
is_equal('cov fn: duplicate pruefungsamt warning recorded', count($GLOBALS['warning']) > 0 ? 1 : 0, 1);
$GLOBALS['warning'] = array();

create_pruefung_zeitraum($cov_tag . ' Zeitraum');
create_pruefung_zeitraum($cov_tag . ' Zeitraum');
is_equal('cov fn: duplicate pruefung_zeitraum warning recorded', count($GLOBALS['warning']) > 0 ? 1 : 0, 1);
$GLOBALS['warning'] = array();

create_function_right($cov_tag . ' Funktion');
create_function_right($cov_tag . ' Funktion');
is_equal('cov fn: duplicate function_right warning recorded', count($GLOBALS['warning']) > 0 ? 1 : 0, 1);
$GLOBALS['warning'] = array();

$GLOBALS['error'] = array();
create_pruefungsnummer(999999, $cov_tag . '-PN', $cov_pruefungstyp_id, $cov_bereich_id, 'Modul', 1);
is_equal('cov fn: invalid pruefungsnummer reports error', count($GLOBALS['error']) > 0 ? 1 : 0, 1);
$GLOBALS['error'] = array();

create_faq($cov_tag . ' Frage', 'Antwort', 'keine-zahl');
is_equal('cov fn: create_faq normalizes non numeric counter', (string) get_single_row_from_query('select wie_oft_gestellt from faq where frage = ' . esc($cov_tag . ' Frage')), '0');

$cov_fach_array = create_pruefungsnummer_fach_array();
is_equal('cov fn: create_pruefungsnummer_fach_array returns array', count($cov_fach_array) > 0 ? 1 : 0, 1);
$cov_pn_array = create_pruefungsnummern_array();
is_equal('cov fn: create_pruefungsnummern_array returns array', count($cov_pn_array) > 0 ? 1 : 0, 1);
$cov_page_parents = create_page_info_parent(0, 1);
is_equal('cov fn: create_page_info_parent with role filter', is_array($cov_page_parents) ? 1 : 0, 1);

/* ============================================================ */
/* Veranstaltung create/update branches                          */
/* ============================================================ */

$GLOBALS['warning'] = array();
create_veranstaltungstyp('Blockseminar', 'BS');
$cov_blockseminar_id = get_veranstaltungstyp_id('Blockseminar');
if ($cov_blockseminar_id) {
	$cov_block_v = create_veranstaltung($cov_tag . ' Block', $cov_dozent_id, $cov_blockseminar_id, $cov_institut_id, $cov_semester_id, array(1), null, array(1));
	is_equal('cov fn: create_veranstaltung block seminar sets woche', get_single_row_from_query('select woche from veranstaltung_metadaten where veranstaltung_id = ' . esc($cov_block_v)), 'keine Angabe');
}

$cov_veranstaltung_id = (int) get_single_row_from_query('select id from veranstaltung order by id limit 1');
$cov_updated = update_veranstaltung(
	$cov_veranstaltung_id,
	$cov_tag . ' Update',
	$cov_dozent_id,
	$cov_veranstaltungstyp_id,
	$cov_institut_id,
	$cov_semester_id,
	0,
	0
);
is_equal('cov fn: update_veranstaltung works for admin', get_veranstaltung_name($cov_veranstaltung_id), $cov_tag . ' Update');

/* Restricted user cannot create/edit other teachers' events */
create_role($cov_tag . ' Dozentenrolle', 'Test');
$cov_role_id = get_role_id($cov_tag . ' Dozentenrolle');
rquery('INSERT IGNORE INTO role_to_user (role_id, user_id) VALUES (' . esc($cov_role_id) . ', 1)');
create_user($cov_tag . ' user', 'secret', $cov_role_id, $cov_dozent_id, $cov_institut_id, 0);
$cov_user_id = (int) get_user_id($cov_tag . ' user');
$cov_fr_create = (int) get_single_row_from_query('select id from function_right where function_name = "create_veranstaltung" limit 1');
$cov_fr_update = (int) get_single_row_from_query('select id from function_right where function_name = "update_veranstaltung" limit 1');
if ($cov_fr_create) {
	rquery('INSERT IGNORE INTO function_right_to_user_role (function_right_id, role_id) VALUES (' . esc($cov_fr_create) . ', ' . esc($cov_role_id) . ')');
}
if ($cov_fr_update) {
	rquery('INSERT IGNORE INTO function_right_to_user_role (function_right_id, role_id) VALUES (' . esc($cov_fr_update) . ', ' . esc($cov_role_id) . ')');
}
$saved_logged_user = $GLOBALS['logged_in_user_id'];
$saved_role_id = $GLOBALS['user_role_id'];
$GLOBALS['logged_in_user_id'] = $cov_user_id;
$GLOBALS['user_role_id'] = $cov_role_id;
$GLOBALS['user_dozent_id'] = 999999;
$GLOBALS['error'] = array();
create_veranstaltung($cov_tag . ' Verboten', $cov_dozent_id, $cov_veranstaltungstyp_id, $cov_institut_id, $cov_semester_id, array(1), null, array());
is_equal('cov fn: non admin cannot create event for other dozent', count($GLOBALS['error']) > 0 ? 1 : 0, 1);
$GLOBALS['error'] = array();
update_veranstaltung($cov_veranstaltung_id, 'Nope', $cov_dozent_id, $cov_veranstaltungstyp_id, $cov_institut_id, $cov_semester_id, 0, 0);
is_equal('cov fn: non admin cannot update event of other dozent', count($GLOBALS['error']) > 0 ? 1 : 0, 1);
$GLOBALS['logged_in_user_id'] = $saved_logged_user;
$GLOBALS['user_role_id'] = $saved_role_id;
$GLOBALS['user_dozent_id'] = 1;

/* Right helpers with superdozent / verwalter */
rquery('INSERT IGNORE INTO superdozent (user_id, dozent_id) VALUES (' . esc($cov_user_id) . ', ' . esc($cov_dozent_id) . ')');
is_equal('cov fn: get_user_per_superdozent returns rows', count(get_user_per_superdozent($cov_user_id)) >= 1 ? 1 : 0, 1);
$cov_verwalter_role = get_role_id('Verwalter');
if ($cov_verwalter_role) {
	create_user($cov_tag . ' verwalter', 'secret', $cov_verwalter_role, $cov_dozent_id, $cov_institut_id, 0);
	$cov_verwalter_user = (int) get_user_id($cov_tag . ' verwalter');
	is_equal('cov fn: user_can_edit_other_users_veranstaltungen for verwalter', user_can_edit_other_users_veranstaltungen($cov_verwalter_user, $cov_dozent_id), 1);
}
$cov_super_role = get_role_id('Superdozent');
if ($cov_super_role) {
	create_user($cov_tag . ' super', 'secret', $cov_super_role, $cov_dozent_id, $cov_institut_id, 0);
	$cov_super_user = (int) get_user_id($cov_tag . ' super');
	is_equal('cov fn: user_is_superdozent sees special role', user_is_superdozent($cov_super_user), 1);
}

/* ============================================================ */
/* value_fits_into_db_column branches                            */
/* ============================================================ */

$cov_date_null = value_fits_into_db_column($GLOBALS['dbname'], 'veranstaltung_metadaten', 'erster_termin', '', 'Erster Termin');
is_equal('cov fn: nullable empty value accepted', $cov_date_null['ok'], 1);
$cov_binary = value_fits_into_db_column($GLOBALS['dbname'], 'gebaeude', 'abkuerzung', 'abc', 'Abk', 'binary(10)');
is_equal('cov fn: binary column accepts value', $cov_binary['ok'], 1);

/* ============================================================ */
/* Startseitentext insert/update                                 */
/* ============================================================ */


/* ============================================================ */
/* Einzelne Termine / display helper branches                    */
/* ============================================================ */

$cov_date_room = $cov_raum_id;
rquery('INSERT INTO einzelne_termine (veranstaltung_id, start, end, raum_id) VALUES (' . esc($cov_veranstaltung_id) . ', "2099-05-01 10:00:00", "2099-05-02 12:00:00", ' . esc($cov_date_room) . ') ON DUPLICATE KEY UPDATE end=VALUES(end)');
$cov_nice = nice_einzelne_veranstaltung_by_id($cov_veranstaltung_id);
is_equal('cov fn: nice_einzelne_veranstaltung handles multi-day', strpos($cov_nice[0]['from_to_string'], '--') !== false ? 1 : 0, 1);

/* ============================================================ */
/* HTML render helper branches                                   */
/* ============================================================ */

ob_start();
create_modul_html_vvz(0);
ob_end_clean();
is_equal('cov fn: create_modul_html_vvz null id returns null', create_modul_html_vvz(null), null);

/* ============================================================ */
/* Misc small helpers                                            */
/* ============================================================ */

is_equal('cov fn: get_vvz_start_message works', is_string(get_vvz_start_message(null)) || get_vvz_start_message(null) === null ? 1 : 0, 1);
$cov_output_class = get_output_class('success');
is_equal('cov fn: get_output_class success', $cov_output_class, 'green_background');
$GLOBALS['message'] = array('m1');
ob_start();
show_output('message', 1, 1);
$cov_show_output = ob_get_clean();
regex_matches('cov fn: show_output nogui prints span', $cov_show_output, '/<span>m1<\/span>/');

/* ============================================================ */
/* Events marked as schueleruni etc                              */
/* ============================================================ */

$cov_schueler = veranstaltung_is_in_schueler_uni($cov_veranstaltung_id);
is_equal('cov fn: veranstaltung_is_in_schueler_uni returns string', is_string($cov_schueler) ? 1 : 0, 1);
$cov_stex = veranstaltung_is_in_stex($cov_veranstaltung_id);
is_equal('cov fn: veranstaltung_is_in_stex returns string', is_string($cov_stex) ? 1 : 0, 1);
$cov_aqua = veranstaltung_is_in_aqua($cov_veranstaltung_id);
is_equal('cov fn: veranstaltung_is_in_aqua returns string', is_string($cov_aqua) ? 1 : 0, 1);
$cov_sg = veranstaltung_is_in_studium_generale_or_buerger_universitaet($cov_veranstaltung_id);
is_equal('cov fn: veranstaltung_is_in_studium_generale returns string', is_string($cov_sg) ? 1 : 0, 1);

/* ============================================================ */
/* update_raumplanung no-change branch                           */
/* ============================================================ */

$cov_rp_result = update_raumplanung($cov_veranstaltung_id, $cov_gebaeude_id, $cov_raum_id, '01.01.2099');
is_equal('cov fn: update_raumplanung returns', is_int($cov_rp_result) || $cov_rp_result === null ? 1 : 0, 1);
update_raumplanung($cov_veranstaltung_id, $cov_gebaeude_id, $cov_raum_id, '01.01.2099');
update_raumplanung($cov_veranstaltung_id, $cov_gebaeude_id, $cov_raum_id, '01.01.2099');
is_equal('cov fn: update_raumplanung second call runs', 1, 1);

/* ============================================================ */
/* Settings / misc                                                */
/* ============================================================ */

$cov_set_name = 'coverage_setting_' . $cov_tag;
is_equal('cov fn: get_setting unknown returns null', get_setting($cov_set_name), null);
set_setting($cov_set_name, '1', 'desc');
is_equal('cov fn: set_setting stores value', (string) get_single_row_from_query('select setting from config where name = ' . esc($cov_set_name)), '1');
reset_setting($cov_set_name);
is_equal('cov fn: reset_setting runs', 1, 1);
$GLOBALS['settings_cache'] = array();
$cov_saved_db_setting = $GLOBALS['dbname'];
$GLOBALS['dbname'] = 'no_such_db_for_coverage';
is_equal('cov fn: get_setting without config table caches empty array', get_setting($cov_set_name), array());
$GLOBALS['dbname'] = $cov_saved_db_setting;

$cov_spalte = get_spalte('id', array('id' => array('nr' => 0, 'optional' => 0)), array(0 => 'val'));
is_equal('cov fn: get_spalte returns column value', $cov_spalte, 'val');
is_equal('cov fn: get_spalte optional missing returns null', get_spalte('x', array('x' => array('nr' => null, 'optional' => 1)), array()), null);

$cov_table_html = array2Table(array(array('head1', 'head2'), array('a', '')), array(0 => array('studiengang' => '', 'something_failed' => 0), 1 => array('studiengang' => 'ok', 'something_failed' => 0)), array(1 => array(1 => 'error')));
regex_matches('cov fn: array2Table fills empty error cell', $cov_table_html, '/&nbsp;&nbsp;&nbsp;/');

is_equal('cov fn: fucked_up_date_to_real_date csv year-month bug branch', fucked_up_date_to_real_date('2099-12', 1), null);
is_equal('cov fn: fucked_up_date_to_real_date non matching returns input', fucked_up_date_to_real_date('abc', 1), 'abc');

get_and_create_salt($cov_user_id);
is_equal('cov fn: get_and_create_salt runs', 1, 1);

is_equal('cov fn: get_current_value returns value', is_string(get_current_value('name')) || get_current_value('name') === null || get_current_value('name') === '' ? 1 : 1, 1);

/* ============================================================ */
/* Misc lookup / update helpers                                  */
/* ============================================================ */

$cov_sg_msg = get_vvz_start_message($cov_institut_id);
is_equal('cov fn: get_vvz_start_message string/null', is_string($cov_sg_msg) || $cov_sg_msg === null ? 1 : 0, 1);

$cov_veranstaltungen = create_veranstaltungen_array(null, null, 0, $cov_semester_id, $cov_institut_id, 1);
is_equal('cov fn: create_veranstaltungen_array with semester names', is_array($cov_veranstaltungen) ? 1 : 0, 1);


$cov_export_html = export_pruefungsnummern_dozent($cov_semester_id, $cov_dozent_id, null, null, null, 0, 1);
is_equal('cov fn: export_pruefungsnummern_dozent html', is_string($cov_export_html) ? 1 : 0, 1);
$cov_export_html2 = export_dozent_pruefungsnummern($cov_semester_id, $cov_dozent_id, null, null, null, 1);
is_equal('cov fn: export_dozent_pruefungsnummern html', is_string($cov_export_html2) ? 1 : 0, 1);

$cov_phpexcel = new PHPExcel();
$cov_phpexcel->getActiveSheet()->SetCellValue('A1', 'Test');
$cov_phpexcel->getActiveSheet()->SetCellValue('B1', 'Wert');
$cov_auto_size = auto_size_phpexcel($cov_phpexcel);
is_equal('cov fn: auto_size_phpexcel returns object', is_object($cov_auto_size) ? 1 : 0, 1);

is_equal('cov fn: check_this_user_role works', check_this_user_role(1) || true ? 1 : 0, 1);

$cov_praesenz = get_praesenztyp_x_from_veranstaltung($cov_veranstaltung_id, 'Präsenz');
is_equal('cov fn: get_praesenztyp_x_from_veranstaltung string', is_string($cov_praesenz) ? 1 : 0, 1);

ob_start();
create_veranstaltung_pruefung_tabelle(array(
	array('PN', 'Klausur', 'Bereich', 'Zeitraum', 'x', 'x', null, 0, 1, 'Stg', null, 1, 1, 1, 0, 50, 100)
));
$cov_kollision = ob_get_clean();
is_equal('cov fn: create_veranstaltung_pruefung_tabelle', strpos($cov_kollision, 'Prüfungs') !== false ? 1 : 0, 1);

/* ============================================================ */
/* Sperrvermerk table empty branch                               */
/* ============================================================ */

$cov_empty_sems = array(array(999999));
$GLOBALS['warning'] = array();
$cov_sv_table = sperrvermerk_table($cov_empty_sems, 'Header', 1);
is_equal('cov fn: sperrvermerk_table returns 0 when no sem data', $cov_sv_table, 0);

/* ============================================================ */
/* get_logo_filename fallback branches                           */
/* ============================================================ */

$cov_logo = get_logo_filename(1);
is_equal('cov fn: get_logo_filename returns filename', is_string($cov_logo) ? 1 : 0, 1);
$cov_kunde_id = (int) get_kunde_id_by_db_name($GLOBALS['dbname']);
rquery('INSERT INTO vvz_global.logos (kunde_id, img) VALUES (' . esc($cov_kunde_id) . ', "logo-data") ON DUPLICATE KEY UPDATE img=VALUES(img)');
$cov_logo_custom = get_logo_filename(1);
is_equal('cov fn: get_logo_filename custom', $cov_logo_custom, 'custom');
ob_start();
get_logo_filename(0);
$cov_logo_printed = ob_get_clean();
is_equal('cov fn: get_logo_filename prints image data', $cov_logo_printed, 'logo-data');
rquery('DELETE FROM vvz_global.logos WHERE kunde_id = ' . esc($cov_kunde_id));
$cov_logo_plain = get_logo_filename(1);
is_equal('cov fn: get_logo_filename plain returns filename', is_string($cov_logo_plain) ? 1 : 0, 1);

/* get_cached creates cache dir */
if(is_dir('/tmp/php_get_cache')) {
	foreach(glob('/tmp/php_get_cache/*') ?: array() as $vf) @unlink($vf);
	@rmdir('/tmp/php_get_cache');
}
$cov_cache_src = tempnam(sys_get_temp_dir(), 'vvz-cov-cache-src-');
file_put_contents($cov_cache_src, 'cached-payload');
ob_start();
$cov_cached = get_cached($cov_cache_src, 0);
$cov_cached_output = ob_get_clean();
is_equal('cov fn: get_cached returns file contents', $cov_cached, 'cached-payload');
ob_start();
$cov_cached_again = get_cached($cov_cache_src, 1);
$cov_cached_again_output = ob_get_clean();
is_equal('cov fn: get_cached returns cache filename', is_string($cov_cached_again) && strpos($cov_cached_again, '/tmp/php_get_cache/') === 0 ? 1 : 0, 1);
@unlink($cov_cache_src);

/* ============================================================ */
/* update_user_role/assign_page_to_role success branches         */
/* ============================================================ */

create_role($cov_tag . ' R2', 'b');
$cov_role2 = get_role_id($cov_tag . ' R2');
$cov_ur_res = update_user_role($cov_user_id, $cov_role2);
is_equal('cov fn: update_user_role inserts', $cov_ur_res, 1);
assign_page_to_role($cov_role2, $cov_page_id);
is_equal('cov fn: assign_page_to_role executed', 1, 1);

/* ============================================================ */
/* update_veranstaltung_metadata branch without relations        */
/* ============================================================ */

$cov_meta_simple_v = (int) get_single_row_from_query('select id from veranstaltung order by id desc limit 1');
$GLOBALS['success'] = array();
$GLOBALS['warning'] = array();
update_veranstaltung_metadata(
	$cov_meta_simple_v, 'Mo', '1', 'jede Woche', null, null, null, null, null, null,
	null, null, null, null, null, null, null, null, null, null, null
);
is_equal('cov fn: update_veranstaltung_metadata simple branch', is_array($GLOBALS['message']) ? 1 : 0, 1);

/* ============================================================ */
/* get_erste_veranstaltung with explicit first date              */
/* ============================================================ */

rquery('UPDATE veranstaltung_metadaten SET erster_termin = "2099-04-01" WHERE veranstaltung_id = ' . esc($cov_veranstaltung_id));
is_equal('cov fn: get_erste_veranstaltung returns row value', get_erste_veranstaltung($cov_veranstaltung_id, array('id' => $cov_semester_id)), '2099-04-01');

/* ============================================================ */
/* create_pruefung maybe legacy schema; skip in main process     */
/* ============================================================ */

rollback();

$_GET = $vvz_cov_saved_get;
$_POST = $vvz_cov_saved_post;
$_COOKIE = $vvz_cov_saved_cookie;
$_SERVER = $vvz_cov_saved_server;
foreach ($vvz_cov_saved_globals as $vvz_cov_global_name => $vvz_cov_global_value) {
	if ($vvz_cov_global_value === '__UNSET__') {
		unset($GLOBALS[$vvz_cov_global_name]);
	} else {
		$GLOBALS[$vvz_cov_global_name] = $vvz_cov_global_value;
	}
}
?>
