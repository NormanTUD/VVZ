<?php
require_once __DIR__ . '/cli_guard.php';
/*
 * Additional coverage tests for functions.php: lookup/cache, HTML helpers,
 * export branches and small validation paths.
 */

if (!isset($GLOBALS['dbname']) || !$GLOBALS['dbname'] || !isset($GLOBALS['dbh']) || !is_object($GLOBALS['dbh'])) {
	return;
}

$vvz_saved_globals = array();
foreach (array('logged_in_user_id', 'user_role_id', 'user_dozent_id', 'user_institut_id', 'memoize', 'toc', 'debug', 'message', 'warning', 'error', 'success', 'right_issue', 'easter_egg', 'this_page_number', 'already_deleted_old_session_ids', 'db_freshly_created', 'get_gebaeude_name_cache', 'get_gebaeude_abkuerzung_cache', 'get_gebaeude_geo_coords_by_id_cache', 'raum_name_cache', 'get_veranstaltung_semester_cache', 'user_role_cache', 'settings_cache', 'pruefungen_already_chosen', 'pruefungen_already_done', 'get_language_name_cache', 'get_dozent_name_cache', 'get_modul_name_cache', 'show_comic_sans', 'rquery_print', 'default_name') as $vvz_global_name) {
	$vvz_saved_globals[$vvz_global_name] = array_key_exists($vvz_global_name, $GLOBALS) ? $GLOBALS[$vvz_global_name] : '__UNSET__';
}
$vvz_saved_get = $_GET;
$vvz_saved_post = $_POST;
$vvz_saved_cookie = $_COOKIE;
$vvz_saved_server = $_SERVER;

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
$GLOBALS['this_page_number'] = 7;
$GLOBALS['already_deleted_old_session_ids'] = 0;
$GLOBALS['db_freshly_created'] = 0;
$GLOBALS['get_gebaeude_name_cache'] = array();
$GLOBALS['get_gebaeude_abkuerzung_cache'] = array();
$GLOBALS['get_gebaeude_geo_coords_by_id_cache'] = array();
$GLOBALS['raum_name_cache'] = array();
$GLOBALS['get_veranstaltung_semester_cache'] = array();
$GLOBALS['user_role_cache'] = array();
$GLOBALS['settings_cache'] = array();
$GLOBALS['pruefungen_already_chosen'] = array();
$GLOBALS['pruefungen_already_done'] = array();
$GLOBALS['get_language_name_cache'] = array();
$GLOBALS['get_dozent_name_cache'] = array();
$GLOBALS['get_modul_name_cache'] = array();
$GLOBALS['show_comic_sans'] = 0;
$GLOBALS['rquery_print'] = 0;
$_GET = array();
$_POST = array();
$_COOKIE = array();

start_transaction();

$tag = 'FX' . substr(md5((string) getmypid() . (string) mt_rand()), 0, 5);
$institut_id = (int) get_single_row_from_query('select id from institut order by id limit 1');
$semester_id = (int) get_current_semester_id();
if (!$semester_id) {
	$semester_id = (int) get_single_row_from_query('select id from semester order by id limit 1');
}
$dozent_id = (int) get_single_row_from_query('select id from dozent order by id limit 1');
$gebaeude_id = (int) get_single_row_from_query('select id from gebaeude order by id limit 1');
$raum_id = (int) get_single_row_from_query('select id from raum order by id limit 1');
$studiengang_id = (int) get_single_row_from_query('select id from studiengang order by id limit 1');
$modul_id = (int) get_single_row_from_query('select id from modul order by id limit 1');
$veranstaltung_id = (int) get_single_row_from_query('select id from veranstaltung order by id limit 1');
$kunde_id = (int) get_kunde_id_by_db_name($GLOBALS['dbname']);

/* ============================================================ */
/* Small lookups / caches                                        */
/* ============================================================ */

rquery('UPDATE users SET barrierefrei = "1" WHERE id = 1');
$GLOBALS['memoize'] = array();
$bf = user_braucht_barrierefreien_zugang($dozent_id);
is_equal('cov extra: user_braucht_barrierefreien_zugang scalar row', $bf, 1);
$GLOBALS['memoize'] = array();

$backup = backup_tables(array('bad-name'));
regex_fails('cov extra: backup_tables skips invalid table name', $backup, '/bad-name/');

$html_fk = get_foreign_key_deleted_data_html($GLOBALS['dbname'], 'users', array('id' => 1));
regex_matches('cov extra: fk deleted data hides password columns', $html_fk, '/Sicherheitsgründen/');
$html_fk_null = get_foreign_key_deleted_data_html($GLOBALS['dbname'], 'dozent', array('id' => $dozent_id));
regex_matches('cov extra: fk deleted data html table', $html_fk_null, '/<table>/');
$many_ids = array('id' => array($gebaeude_id, 999999));
$html_fk_multi = get_foreign_key_deleted_data_html($GLOBALS['dbname'], 'gebaeude', $many_ids);
regex_matches('cov extra: fk deleted data multiple rows', $html_fk_multi, '/Zeilen|Zeile/');

$GLOBALS['error'] = array();
get_data_that_would_be_deleted($GLOBALS['dbname'], 'language', array('id' => 1), 0);
is_equal('cov extra: get_data_that_would_be_deleted recursion error', count($GLOBALS['error']) > 0 ? 1 : 0, 1);

rquery('INSERT INTO page (name, file, show_in_navigation, parent, disable_in_demo, show_in_startpage) VALUES (' . esc($tag . ' Page 0') . ', ' . esc($tag . '.php') . ', "0", NULL, 0, 0)');
$page0 = (int) mysqli_insert_id($GLOBALS['dbh']);
rquery('INSERT INTO page (name, file, show_in_navigation, parent, disable_in_demo, show_in_startpage) VALUES (' . esc($tag . ' Page 1') . ', ' . esc($tag . '1.php') . ', "0", NULL, 1, 0)');
$page1 = (int) mysqli_insert_id($GLOBALS['dbh']);
is_equal('cov extra: page_disabled_in_demo false', page_disabled_in_demo($page0), 0);
is_equal('cov extra: page_disabled_in_demo true', (string) page_disabled_in_demo($page1), '1');

rquery('INSERT INTO page (name, file, show_in_navigation, parent, disable_in_demo, show_in_startpage) VALUES (' . esc($tag . ' Parent') . ', NULL, "0", NULL, 0, 0)');
$parent_page = (int) mysqli_insert_id($GLOBALS['dbh']);
rquery('INSERT INTO page (name, file, show_in_navigation, parent, disable_in_demo, show_in_startpage) VALUES (' . esc($tag . ' Child') . ', ' . esc($tag . '_child.php') . ', "0", ' . esc($parent_page) . ', 0, 0)');
$child_page = (int) mysqli_insert_id($GLOBALS['dbh']);
$saved_role = $GLOBALS['user_role_id'];
$GLOBALS['user_role_id'] = 999999;
$GLOBALS['logged_in_user_id'] = 1;
$GLOBALS['user_role_cache'] = array();
check_page_rights_role_id($child_page, 999999, 0);
$GLOBALS['user_role_id'] = $saved_role;
$GLOBALS['user_role_cache'] = array();

/* ============================================================ */
/* update helpers / duplicate warnings                           */
/* ============================================================ */

$existing_stg = get_single_row_from_query_assoc('select name, institut_id, order_key from studiengang where id = ' . esc($studiengang_id));
$GLOBALS['warning'] = array();
update_studiengang($studiengang_id, $existing_stg['name'], $existing_stg['institut_id'], null, $existing_stg['order_key']);
is_equal('cov extra: update_studiengang no duplicate warning', count($GLOBALS['warning']), 0);

create_role($tag . ' Rolle', 'b');
$role_id = get_role_id($tag . ' Rolle');
$GLOBALS['error'] = array();
update_or_create_role_to_page($page0, array(999999, $role_id));
is_equal('cov extra: update_or_create_role_to_page unknown role error', count($GLOBALS['error']) > 0 ? 1 : 0, 1);

/* create_new_page duplicate where LAST_INSERT_ID() returns 0 */
$GLOBALS['error'] = array();
$GLOBALS['success'] = array();
create_new_page($tag . ' DupPage', $tag . '_dup.php', 0, null, array($role_id), 'info', 'hinweis');
create_new_page($tag . ' DupPage', $tag . '_dup.php', 0, null, array($role_id), 'info', 'hinweis');
is_equal('cov extra: create_new_page duplicate reports error or success', (count($GLOBALS['error']) + count($GLOBALS['success'])) > 0 ? 1 : 0, 1);

/* ============================================================ */
/* simple_edit branches                                          */
/* ============================================================ */

rquery('UPDATE dozent SET ausgeschieden = "1" WHERE id = ' . esc($dozent_id));
$saved_logged_data = isset($GLOBALS['logged_in_data']) ? $GLOBALS['logged_in_data'] : null;
$GLOBALS['logged_in_data'] = array($dozent_id, 'Dozent', $dozent_id);
ob_start();
simple_edit(
	array('ausgeschieden', 'first_name', 'last_name'),
	'dozent',
	array('Ausgeschieden', 'Vorname', 'Nachname'),
	7,
	array('id', 'ausgeschieden', 'first_name', 'last_name'),
	1,
	1,
	array(2 => '<b>special</b>'),
	null,
	0,
	0,
	null,
	0
);
$simple_edit_html = ob_get_clean();
regex_matches('cov extra: simple_edit ausgeschieden row and special input', $simple_edit_html, '/red_background/');
regex_matches('cov extra: simple_edit disabled delete for own row', $simple_edit_html, '/disabled>Löschen/');
if ($saved_logged_data === null) {
	unset($GLOBALS['logged_in_data']);
} else {
	$GLOBALS['logged_in_data'] = $saved_logged_data;
}

/* ============================================================ */
/* update_veranstaltung_metadata malformed dates                 */
/* ============================================================ */

rquery('UPDATE veranstaltung SET last_change = last_change WHERE id = ' . esc($veranstaltung_id));
rquery('INSERT INTO veranstaltung_metadaten (veranstaltung_id, wochentag, stunde, woche) VALUES (' . esc($veranstaltung_id) . ', "Mo", "1", "jede Woche") ON DUPLICATE KEY UPDATE wochentag="Mo"');
$GLOBALS['warning'] = array();
$GLOBALS['error'] = array();
update_veranstaltung_metadata(
	$veranstaltung_id, 'Mo', '1', 'jede Woche', null, null, null, null, null, null,
	null, null, array(), 0, array(), null,
	array(
		array('einzelner_termin_start' => 'bad', 'einzelner_termin_ende' => 'bad', 'einzelner_termin_gebaeude' => $gebaeude_id, 'einzelner_termin_raum' => ''),
		array('einzelner_termin_start' => '2099-01-01 10:00:00', 'einzelner_termin_ende' => '2099-01-01 11:00:00', 'einzelner_termin_gebaeude' => 0, 'einzelner_termin_raum' => '')
	),
	array(), 0, '', array()
);
is_equal('cov extra: update metadata malformed termin warns', count($GLOBALS['warning']) > 0 ? 1 : 0, 1);

/* ============================================================ */
/* Angebot / Termin helper branches                              */
/* ============================================================ */

$_GET = array('modul' => $modul_id);
ob_start();
create_veranstaltung_pruefung_tabelle(array(
	array('PN', 'Klausur', 'B', 'Z', 'x', 'x', $modul_id, 0, 1, 'Stg')
));
$tbl = ob_get_clean();
regex_matches('cov extra: create_veranstaltung_pruefung_tabelle highlights module', $tbl, '/background_color_ffa500/');
$_GET = array();

ob_start();
export_crazy_ethik_export_format(null, 999999, '', 1, null);
$cov_exp = ob_get_clean();
is_equal('cov extra: export crazy empty handles missing data', is_string($cov_exp) ? 1 : 0, 1);
$cov_exp2 = export_crazy_ethik_export_format_2(null, $semester_id, '', 0, null);
is_equal('cov extra: export crazy 2 html off no pn returns null', $cov_exp2, null);
is_equal('cov extra: export crazy 2 html on no pn returns empty', export_crazy_ethik_export_format_2(null, $semester_id, '', 1, null), '');
$cov_exp3 = export_crazy_ethik_export_format_2(999999, 999999, '', 0, null);
is_equal('cov extra: export crazy 2 empty data returns excel', is_object($cov_exp3) ? 1 : 0, 1);

$got_long = get_output_class('message');
is_equal('cov extra: get_output_class message', $got_long, 'blue_background');

$GLOBALS['default_name'] = 'Definitely-Different-Default-' . $tag;
rquery('UPDATE vvz_global.kundendaten SET name = ' . esc($tag . ' Kundenname') . ' WHERE id = ' . esc($kunde_id));
is_equal('cov extra: get_current_value returns non-default value', get_current_value('name'), $tag . ' Kundenname');

$saved_dbname = $GLOBALS['dbname'];
$GLOBALS['dbname'] = 'no_such_db_for_extra';
$logo_default = get_logo_filename(1);
is_equal('cov extra: get_logo_filename fallback default logo', $logo_default, 'default_logo.png');
$GLOBALS['dbname'] = $saved_dbname;

rquery('INSERT INTO superdozent (user_id, dozent_id) VALUES (1, ' . esc($dozent_id) . ') ON DUPLICATE KEY UPDATE dozent_id=VALUES(dozent_id)');
$saved_uid = $GLOBALS['logged_in_user_id'];
$results_search = search_veranstaltung($tag);
is_equal('cov extra: search_veranstaltung returns string', is_string($results_search) ? 1 : 0, 1);
$GLOBALS['logged_in_user_id'] = $saved_uid;

rquery('INSERT INTO sperrvermerk (semester_id, enabled, last_update) VALUES (' . esc($semester_id) . ', 1, NOW()) ON DUPLICATE KEY UPDATE enabled=1, last_update=NOW()');
rquery('UPDATE veranstaltung SET last_change = NOW() - INTERVAL 1 DAY WHERE semester_id = ' . esc($semester_id));
ob_start();
$sv_res = sperrvermerk_table(array(array($semester_id)), 'Header', 1);
$sv_html = ob_get_clean();
is_equal('cov extra: sperrvermerk_table no changes returns 0', $sv_res, 0);
regex_matches('cov extra: sperrvermerk_table no changes message', $sv_html, '/Keine Veranstaltungsänderungen/');

/* ============================================================ */
/* Modul semester mixed validation                                */
/* ============================================================ */

create_modul($tag . ' ModulX', $studiengang_id, 'b', $tag);
$cov_modul_id = get_modul_id($tag . ' ModulX', $studiengang_id);
if ($cov_modul_id) {
	$GLOBALS['error'] = array();
	update_modul_semester($cov_modul_id, '1,0');
	is_equal('cov extra: update_modul_semester mixed values error', count($GLOBALS['error']) > 0 ? 1 : 0, 1);
}

rollback();

$_GET = $vvz_saved_get;
$_POST = $vvz_saved_post;
$_COOKIE = $vvz_saved_cookie;
$_SERVER = $vvz_saved_server;
foreach ($vvz_saved_globals as $vvz_global_name => $vvz_global_value) {
	if ($vvz_global_value === '__UNSET__') {
		unset($GLOBALS[$vvz_global_name]);
	} else {
		$GLOBALS[$vvz_global_name] = $vvz_global_value;
	}
}
?>
