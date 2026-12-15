<?php
/*
 * Execute functions.php's request dispatcher in an isolated process against a
 * disposable clone database. The dispatcher contains a large amount of
 * top-level POST handling that cannot be reached by simply calling functions.
 */

require_once(__DIR__ . '/cli_guard.php');

$clone_db = isset($argv[1]) ? $argv[1] : '';
$variant = isset($argv[2]) ? $argv[2] : 'baseline';
if ($clone_db === '') {
	fwrite(STDERR, "Missing clone database name\n");
	exit(2);
}

$suffix = preg_replace('/^db_vvz_/', '', $clone_db);
$_SERVER['REDIRECT_URL'] = '/v/' . $suffix . '/';
$_SERVER['SCRIPT_NAME'] = '/admin.php';
$_SERVER['PHP_SELF'] = '/admin.php';
$_SERVER['REQUEST_URI'] = '/admin.php';
$_SERVER['QUERY_STRING'] = '';
$_SERVER['HTTP_HOST'] = 'localhost';
$_SERVER['SERVER_NAME'] = 'localhost';
$_SERVER['REMOTE_ADDR'] = '127.0.0.1';
$_SERVER['REQUEST_METHOD'] = 'POST';

$GLOBALS['no_selftest'] = 1;
$GLOBALS['no_selftest_force'] = 1;

$_POST = array();
$_GET = array();
$_COOKIE = array();
$_FILES = array();

$session_id = 'reqtest-session';
$cookie_name = md5($clone_db) . '_session_id';
$_COOKIE[$cookie_name] = $session_id;

if (strpos($variant, 'auto:') === 0 || strpos($variant, 'auto_no_id:') === 0) {
	$no_id = strpos($variant, 'auto_no_id:') === 0;
	$key = substr($variant, strlen($no_id ? 'auto_no_id:' : 'auto:'));
	if (!$no_id) {
		$_POST['id'] = 1;
	}
	$array_keys = array('language', 'praesenztyp', 'bezug', 'page', 'modules', 'checked_studiengaenge', 'editable_users', 'merge_from');
	if (in_array($key, $array_keys, true)) {
		$_POST[$key] = array(1);
	} else if (in_array($key, array('institut', 'dozent', 'role', 'titel_id', 'bereich', 'pruefungstyp', 'zeitraum', 'modul', 'studiengang_id', 'veranstaltung_id', 'pruefungstyp_id', 'gebaeude_id', 'raum', 'raumwunsch', 'gebaeudewunsch', 'semester_id', 'id'), true)) {
		$_POST[$key] = 1;
	} else if (in_array($key, array('delete', 'delete_for_sure', 'newpage', 'updatepage', 'new_user', 'dozent_wizard', 'create_gebaeude', 'create_language', 'create_faq', 'create_bereich', 'create_fach', 'create_titel', 'create_pruefung_zeitraum', 'create_pruefungsamt', 'new_function_right', 'neue_pruefungsnummer', 'update_text', 'update_hinweis', 'update_setting', 'reset_setting', 'import_bereiche_from_csv', 'import_gebaeude_from_csv', 'delete_logo', 'delete_semester_start_ids', 'setze_semester', 'merge_data', 'api_new', 'api_change'), true)) {
		$_POST[$key] = 1;
	} else {
		$_POST[$key] = 'Req';
	}
}

switch ($variant) {
	case 'login_post':
		$_COOKIE = array();
		$_POST['try_login'] = 1;
		$_POST['username'] = 'Admin';
		$_POST['password'] = 'test';
		break;
	case 'auto_login':
		$_COOKIE = array();
		$GLOBALS['auto_login_id'] = 1;
		break;
	case 'sdsg':
		$_GET['sdsg_einverstanden'] = 1;
		break;
	case 'pages_direct':
		$_SERVER['REQUEST_URI'] = '/pages/accounts.php';
		$_SERVER['SCRIPT_NAME'] = '/pages/accounts.php';
		break;
	case 'pages_die':
		$_SERVER['REQUEST_URI'] = '/pages/unknown_reqtest.php';
		$_SERVER['SCRIPT_NAME'] = '/pages/unknown_reqtest.php';
		break;
	case 'updates':
		$_POST = array(
			'id' => 1,
			'update_language' => 1, 'name' => 'ReqSprache', 'abkuerzung' => 'rs',
			'update_semester' => 1, 'erster_termin' => '2099-01-01',
			'update_dozent_titel' => 1, 'titel_id' => 1,
			'update_titel' => 1, 'titel_abkuerzung' => 'RT',
			'frage' => 'ReqFrage', 'antwort' => 'ReqAntwort', 'faq_update' => 1, 'wie_oft_gestellt' => 1,
			'update_pruefung_zeitraum' => 1,
			'update_pruefungsamt' => 1,
			'update_bereich' => 1,
			'update_pruefungsnummer_fach' => 1,
			'pruefungstyp_name' => 'ReqPT',
			'funktion_name' => 'ReqFR',
			'institut_id' => 1, 'studiengang' => 'ReqStg', 'studienordnung' => 'x', 'order_key' => 1,
			'gebaeude_id' => 1, 'raum_name' => 'ReqRaum',
			'dozent_first_name' => 'Req', 'dozent_last_name' => 'Doz', 'ausgeschieden' => 'nein',
			'gebaeude_name' => 'ReqGeb', 'abkuerzung' => 'RG',
			'faculty_name' => 'ReqInstitut', 'start_nr' => 1,
			'studiengang_id' => 1, 'module' => 'ReqModul', 'beschreibung' => 'b',
			'veranstaltungstyp_name' => 'ReqVT', 'veranstaltungstyp_abkuerzung' => 'RVT',
			'update_page_info' => 1, 'info' => 'ReqInfo',
		);
		break;
	case 'pages':
		$_POST = array(
			'id' => 1,
			'newpage' => 1, 'titel' => 'ReqPage', 'datei' => 'reqpage.php',
			'show_in_navigation' => 1, 'eltern' => '', 'role_to_page' => array(1),
			'beschreibung' => 'ReqBeschreibung', 'hinweis' => 'ReqHinweis',
			'updatepage' => 1, 'titel' => 'ReqPage2', 'datei' => 'reqpage2.php',
		);
		break;
	case 'roles':
		$_POST = array(
			'id' => 1,
			'neue_rolle' => 'ReqRolle', 'page' => array(1), 'beschreibung' => 'ReqRolleBeschreibung',
		);
		break;
	case 'users':
		$_POST = array(
			'id' => 1,
			'name' => 'Admin', 'role' => 1, 'password' => 'newpass', 'dozent' => 1,
			'institut' => 1, 'barrierefrei' => 1, 'accepted_public_data' => 1,
			'new_user' => 1,
			'update_barrierefrei' => 1,
			'change_own_data' => 1, 'password_repeat' => 'newpass',
		);
		break;
	case 'rights':
		$_POST = array(
			'update_right_to_user_role' => 1,
			'checkbox_1_1' => 1, 'checkbox_2_1' => 1,
			'update_right_to_page' => 1,
			'checkbox_1_2' => 1, 'checkbox_2_2' => 1,
			'editable_users' => array(1), 'dozent_id' => 1,
			'update_modul_semester_data' => 1, 'semester' => 1, 'studiengang' => 1,
			'credit_points' => 5, 'pruefungsleistung_anzahl' => 2, 'modul' => 1,
			'veranstaltungstyp_1' => 3,
			'pruefungsamt_nach_studiengang_zuordnung' => 1, 'pruefungsamt_id' => 1,
			'checked_studiengaenge' => array(1),
		);
		break;
	case 'creates':
		$_POST = array(
			'create_pruefungsamt' => 1, 'new_name' => 'ReqPA',
			'create_titel' => 1, 'new_titel_abkuerzung' => 'RT2',
			'create_pruefung_zeitraum' => 1,
			'setze_semester' => 1,
			'new_function_right' => 1, 'funktion_name' => 'ReqFR2',
			'create_fach' => 1,
			'create_bereich' => 1,
			'neue_pruefungsnummer' => 1, 'modul' => 1, 'pruefungsnummer' => 'ReqPN',
			'pruefungstyp' => 1, 'bereich' => 1, 'modulbezeichnung' => 'ReqM', 'zeitraum' => 1,
			'api_new' => 1, 'ansprechpartner' => 'ReqA', 'email' => 'req@example.org', 'grund' => 'ReqGrund',
			'update_text' => 1, 'page_id' => 1, 'text' => 'ReqText',
			'update_hinweis' => 1, 'hinweis' => 'ReqHinweis2',
			'neue_veranstaltung' => 1, 'dozent' => 1, 'veranstaltungstyp' => 1,
			'institut' => 1, 'name' => 'ReqVeranstaltung', 'semester' => 1,
			'language' => array(1), 'praesenztyp' => array(1),
		);
		break;
	case 'veranstaltung_update':
		$_POST = array(
			'id' => 1, 'update_veranstaltung' => 1,
			'name' => 'ReqVeranstaltungNeu', 'dozent' => 1, 'veranstaltungstyp' => 1,
			'institut' => 1, 'semester' => 1, 'master_niveau' => 1,
			'fester_bbb_raum' => 0, 'speichern_metainfos' => 1,
		);
		break;
	case 'veranstaltung_meta':
		$_POST = array(
			'id' => 1, 'update_einzelne_veranstaltung' => 1,
			'tag' => 'Mo', 'stunde' => '1', 'woche' => 'jede Woche',
			'erster_termin' => '2099-01-01', 'anzahl_hoerer' => 10,
			'wunsch' => 'w', 'hinweis' => 'h', 'opal_link' => 'https://example.org',
			'abgabe_pruefungsleistungen' => '2099-02-01',
			'gebaeudewunsch' => 1, 'raumwunsch' => 'R1', 'master_niveau' => 1,
			'language' => array(1), 'praesenztyp' => array(1),
			'pruefungsnummer' => array(1), 'fester_bbb_raum' => 0,
			'videolink' => '', 'bezug' => array(1),
		);
		break;
	case 'customize':
		$_POST = array('id' => 1, 'customize_value' => 1, 'value' => 'ReqCSS');
		break;
	case 'creates2':
		$_POST = array(
			'dozent_wizard' => 1, 'first_name' => 'Req', 'last_name' => 'Wizard',
			'password' => 'pw', 'titel_id' => 1, 'institut' => 1, 'barrierefrei' => 1,
			'reset_sperrvermerk_semester_id_1' => 1,
			'sperrvermerk_semester_id_1' => 1,
			'delete_semester_start_ids' => 1, 'semester_id' => 1,
			'new_faculty_name' => 'ReqFakultaet', 'new_start_nr' => 1,
			'create_gebaeude' => 1, 'new_gebaeude_name' => 'ReqGeb', 'new_abkuerzung' => 'RG3',
			'create_language' => 1, 'new_name' => 'ReqSprache', 'new_abkuerzung' => 'rs',
			'new_dozent_first_name' => 'Req', 'new_dozent_last_name' => 'Doz3',
			'new_pruefungstyp_name' => 'ReqPT2',
			'institut_id' => 1, 'new_studiengang' => 'ReqStudiengang2',
			'studienordnung' => 'x', 'bereich' => 1,
			'studiengang_id' => 1, 'new_module' => 'ReqModul2',
			'beschreibung' => 'b', 'abkuerzung' => 'RM2',
			'new_veranstaltungstyp_name' => 'ReqVT2', 'new_veranstaltungstyp_abkuerzung' => 'RVT2',
			'neue_pruefung' => 1,
			'create_faq' => 1, 'frage' => 'ReqFAQ', 'antwort' => 'ReqAntwort', 'wie_oft_gestellt' => 1,
			'import_bereiche_from_csv' => 1, 'csv' => "bereich_name\nReqCSV\n",
			'import_gebaeude_from_csv' => 1, 'csv' => "gebaeude_name,gebaeude_abkuerzung\nReqCSVG,RCG\n",
			'update_setting' => 1, 'name' => 'x11_debugging_mode', 'value' => '0', 'description' => 'x',
		);
		break;
	case 'cookies_json':
		$_COOKIE['absolviertepruefungsleistungen'] = json_encode(array('PN1'));
		$_COOKIE['geplante_pruefungsleistungen'] = json_encode(array('PN2'));
		$_COOKIE['additiver_stundenplan'] = '2,3';
		$_GET['stundenplan_addieren'] = 1;
		$_GET['veranstaltung'] = array(1);
		break;
	case 'comic_sans':
		$_GET['show_comic_sans'] = 1;
		break;
	case 'get_id_update':
		$_GET['id'] = 1;
		$_POST = array('update_language' => 1, 'name' => 'ReqSprache2', 'abkuerzung' => 'rs2');
		break;
	case 'faq_delete':
		$_POST = array('id' => 1, 'delete_for_sure' => 1, 'delete' => 1, 'frage' => 'ReqFrage', 'antwort' => 'ReqAntwort', 'faq_update' => 1, 'wie_oft_gestellt' => 1);
		break;
	case 'kopiere_pruefungen':
		$_POST = array('id' => 1, 'pruefungen_kopieren' => 1, 'kopieren_von' => 1, 'delete_old_data' => 0);
		break;
	case 'veranstaltung_semester_change':
		$_POST = array('id' => 1, 'update_veranstaltung' => 1, 'name' => 'ReqNeu', 'dozent' => 1, 'veranstaltungstyp' => 1, 'institut' => 1, 'semester' => 2, 'master_niveau' => 0, 'fester_bbb_raum' => 0, 'speichern_metainfos' => 1);
		break;
	case 'update_pruefung_by_id':
		$_POST = array('id' => 1, 'pruefungstyp_id' => 1, 'veranstaltung_id' => 1, 'pruefungsnummer' => 'x', 'pruefungsname' => 'y', 'datum' => '2099-01-01', 'stunde' => '1', 'raum' => 1);
		break;
	case 'update_nachpruefung_by_id':
		$_POST = array('id' => 1, 'datum' => '2099-01-01', 'raum' => 1, 'stunde' => '1', 'pruefung' => 1, 'update_nachpruefung' => 1);
		break;
	case 'update_pn_by_id':
		$_POST = array('id' => 1, 'update_pruefungsnummer' => 1, 'pruefungstyp' => 1, 'modul_id' => 1, 'pruefungsnummer' => 'ReqPNX', 'bereich' => 1, 'modulbezeichnung' => 'M', 'zeitraum' => 1, 'pndisabled' => 'Ja');
		break;
	case 'users_toggle':
		$_POST = array('id' => 1, 'name' => 'Admin', 'role' => 1, 'disable_account' => 1, 'enable_account' => 1, 'dozent' => 1, 'institut' => 1, 'password' => 'test', 'barrierefrei' => 1, 'accepted_public_data' => 1);
		break;
	case 'veranstaltung_meta_no_master':
		$_POST = array('id' => 1, 'update_einzelne_veranstaltung' => 1, 'tag' => 'Mo', 'stunde' => '1', 'woche' => 'jede Woche');
		break;
	case 'veranstaltung_new_with_id':
		$_POST = array('id' => 0, 'neue_veranstaltung' => 1, 'name' => 'ReqVeranstaltungNeu2', 'dozent' => 1, 'veranstaltungstyp' => 1, 'institut' => 1, 'semester' => 1, 'language' => array(1), 'praesenztyp' => array(1), 'speichern_und_bearbeiten' => 1);
		break;
	case 'sperrvermerk_set':
		$_POST = array('reset_sperrvermerk_semester_id_1' => 1, 'sperrvermerk_semester_id_1' => 1);
		break;
	case 'sperrvermerk_reset_invalid':
		$_POST = array('reset_sperrvermerk_semester_id_999999' => 1, 'sperrvermerk_semester_id_999999' => 1);
		break;
	case 'delete_semester_lv_nr':
		$_POST = array('delete_semester_start_ids' => 1, 'semester_id' => 1);
		break;
	case 'dozent_wizard':
		$_POST = array('dozent_wizard' => 1, 'first_name' => 'Wiz', 'last_name' => 'Ard', 'password' => 'secret', 'titel_id' => 1, 'institut' => 1, 'barrierefrei' => 1);
		break;
	case 'rights_page_only':
		$_POST = array('update_right_to_page' => 1, 'checkbox_1_1' => 1);
		break;
	case 'superdozent_only':
		$_POST = array('editable_users' => array(1), 'dozent_id' => 1);
		break;
	case 'modul_semester_data':
		$_POST = array('update_modul_semester_data' => 1, 'semester' => 1, 'studiengang' => 1, 'modul' => 1, 'credit_points' => 5, 'pruefungsleistung_anzahl' => 2, 'veranstaltungstyp_1' => 3);
		break;
	case 'pruefungsamt_zuordnung':
		$_POST = array('pruefungsamt_nach_studiengang_zuordnung' => 1, 'pruefungsamt_id' => 1, 'checked_studiengaenge' => array(1));
		break;
	case 'merge_data_ok':
		$_GET['table'] = 'language';
		$_POST = array('merge_data' => 1, 'merge_from' => array(1), 'merge_to' => 1);
		break;
	case 'import_db_file':
		$vvz_sql_tmp = tempnam(sys_get_temp_dir(), 'vvz-req-sql-');
		file_put_contents($vvz_sql_tmp, "SELECT 1;\n");
		$_FILES['sql_file'] = array('tmp_name' => $vvz_sql_tmp);
		$_POST = array('import_datenbank' => 1);
		break;
	case 'datenbankvergleich_file':
		$_FILES['sql_file'] = array('tmp_name' => '/nonexistent/vvz-compare.sql');
		$_POST = array('datenbankvergleich' => 1);
		break;
	case 'modul_nach_semester':
		$_POST = array('modul_nach_semester' => 1, 'modul' => 1, 'semester' => 1);
		break;
	case 'update_barrierefrei':
		$_POST = array('update_barrierefrei' => 1, 'barrierefrei' => 1);
		break;
	case 'change_own_data':
		$_POST = array('change_own_data' => 1, 'password' => 'newpass', 'password_repeat' => 'newpass', 'barrierefrei' => 1);
		break;
	case 'change_own_data_mismatch':
		$_POST = array('change_own_data' => 1, 'password' => 'newpass', 'password_repeat' => 'otherpass');
		break;
	case 'api_change_delete':
		$_POST = array('api_change' => 1, 'auth_code' => 'reqtestcode', 'delete' => 1);
		break;
	case 'new_user_only':
		$_POST = array('new_user' => 1, 'name' => 'ReqUser2', 'password' => 'pw', 'role' => 1, 'dozent' => 1, 'institut' => 1, 'barrierefrei' => 1);
		break;
	case 'roles_no_id':
		$_POST = array('neue_rolle' => 'ReqRolleX', 'page' => array(1), 'beschreibung' => 'b');
		break;
	case 'institut_no_name':
		$_POST = array('new_faculty_name' => '');
		break;
	case 'gebaeude_both':
		$_POST = array('create_gebaeude' => 1, 'new_gebaeude_name' => 'ReqGB', 'new_abkuerzung' => 'RGB');
		break;
	case 'gebaeude_name_only':
		$_POST = array('create_gebaeude' => 1, 'new_gebaeude_name' => 'ReqGN');
		break;
	case 'gebaeude_abk_only':
		$_POST = array('create_gebaeude' => 1, 'new_abkuerzung' => 'RGA');
		break;
	case 'new_dozent':
		$_POST = array('new_dozent_first_name' => 'New', 'new_dozent_last_name' => 'Doz');
		break;
	case 'new_studiengang':
		$_POST = array('institut_id' => 1, 'new_studiengang' => 'ReqStgNew', 'studienordnung' => 'x', 'bereich' => 1);
		break;
	case 'new_module':
		$_POST = array('studiengang_id' => 1, 'new_module' => 'ReqModNew', 'beschreibung' => 'b', 'abkuerzung' => 'RMNew');
		break;
	case 'new_veranstaltungstyp':
		$_POST = array('new_veranstaltungstyp_name' => 'ReqVTNew', 'new_veranstaltungstyp_abkuerzung' => 'RVTN');
		break;
	case 'neue_pruefung_empty':
		$_POST = array('neue_pruefung' => 1);
		break;
	case 'pruefung_create':
		$_POST = array('pruefungstyp_id' => 1, 'veranstaltung_id' => 1, 'pruefungsnummer' => 'ReqPN2', 'pruefungsname' => 'Neu', 'datum' => '2099-01-01', 'stunde' => '1', 'raum' => 1);
		break;
	case 'faq_create':
		$_POST = array('create_faq' => 1, 'frage' => 'ReqFrage2', 'antwort' => 'ReqAntwort2', 'wie_oft_gestellt' => 1);
		break;
	case 'csv_bereiche':
		$_POST = array('import_bereiche_from_csv' => 1, 'csv' => "bereich_name\nReqBereichCSV\n");
		break;
	case 'csv_bereiche_empty':
		$_POST = array('import_bereiche_from_csv' => 1, 'csv' => '');
		break;
	case 'csv_gebaeude':
		$_POST = array('import_gebaeude_from_csv' => 1, 'csv' => "gebaeude_name,gebaeude_abkuerzung\nReqCSVG,RCG\nReqOnlyName\n");
		break;
	case 'logo_upload':
		$_FILES['neues_logo'] = array('tmp_name' => dirname(__DIR__) . '/pwa-icon-192.png');
		break;
	case 'logo_upload_invalid':
		$_FILES['neues_logo'] = array('tmp_name' => '/nonexistent/image.png');
		break;
	case 'delete_logo_no_id':
		$_POST = array('delete_logo' => 1);
		break;
	case 'update_setting_save':
		$_POST = array('update_setting' => 1, 'name' => 'coverage_setting_req', 'value' => '1', 'description' => 'd');
		break;
	case 'update_setting_reset':
		$_POST = array('update_setting' => 1, 'reset_setting' => 1, 'name' => 'x11_debugging_mode');
		break;
	case 'csv_bereiche_forbidden':
		$_COOKIE[$cookie_name] = 'reqtest-session-role2';
		$_POST = array('import_bereiche_from_csv' => 1, 'csv' => "bereich_name\nReqCSV\n");
		break;
	case 'csv_gebaeude_forbidden':
		$_COOKIE[$cookie_name] = 'reqtest-session-role2';
		$_POST = array('import_gebaeude_from_csv' => 1, 'csv' => "gebaeude_name,gebaeude_abkuerzung\nReqCSVG,RCG\n");
		break;
	case 'csv_gebaeude_empty':
		$_POST = array('import_gebaeude_from_csv' => 1, 'csv' => '');
		break;
	case 'csv_gebaeude_abk_only':
		$_POST = array('import_gebaeude_from_csv' => 1, 'csv' => "gebaeude_name,gebaeude_abkuerzung\n,ReqAbkOnly\n");
		break;
	case 'dozent_wizard_duplicate':
		$_POST = array('dozent_wizard' => 1, 'first_name' => 'Admin', 'last_name' => 'Istrator', 'password' => 'secret', 'titel_id' => 1, 'institut' => 1, 'barrierefrei' => 1);
		break;
	case 'product_update':
		$_GET['product'] = 'pro_faculty';
		break;
	case 'delete_confirm':
		$_POST = array(
			'id' => 1, 'delete' => 1,
			'update_language' => 1, 'update_pruefungsamt' => 1,
			'update_pruefung_zeitraum' => 1, 'update_titel' => 1,
			'faculty_name' => 'x', 'update_veranstaltung' => 1,
			'studiengang' => 'x', 'institut_id' => 1,
			'gebaeude_id' => 1, 'raum_name' => 'x',
			'gebaeude_name' => 'x', 'abkuerzung' => 'x',
			'updatepage' => 1, 'dozent_first_name' => 'x', 'dozent_last_name' => 'x',
			'studiengang_id' => 1, 'module' => 'x',
			'veranstaltungstyp_name' => 'x', 'veranstaltungstyp_abkuerzung' => 'x',
			'pruefungstyp_id' => 1, 'veranstaltung_id' => 1, 'pruefungsnummer' => 'x',
			'neue_rolle' => 'x', 'page' => array(1),
			'faq_update' => 1, 'datum' => '2099-01-01', 'raum' => 1, 'stunde' => '1', 'pruefung' => 1,
			'update_nachpruefung' => 1, 'update_pruefungsnummer' => 1, 'pruefungstyp' => 1,
			'name' => 'x', 'password' => 'x', 'role' => 1,
			'update_bereich' => 1, 'update_fach' => 1,
			'update_veranstaltungstyp' => 1, 'create_institut' => 1,
		);
		break;
	case 'deletes':
		$_POST = array(
			'delete' => 1, 'delete_for_sure' => 1, 'id' => 1,
			'update_language' => 1,
			'update_titel' => 1,
			'update_pruefung_zeitraum' => 1,
			'update_pruefungsamt' => 1,
			'update_bereich' => 1,
			'update_pruefungsnummer_fach' => 1,
			'pruefungstyp_name' => 'ReqPT',
			'funktion_name' => 'ReqFR',
			'institut_id' => 1, 'studiengang' => 'ReqStg',
			'gebaeude_id' => 1, 'raum_name' => 'ReqRaum',
			'dozent_first_name' => 'Req', 'dozent_last_name' => 'Doz',
			'gebaeude_name' => 'ReqGeb', 'abkuerzung' => 'RG',
			'faculty_name' => 'ReqInstitut',
			'studiengang_id' => 1, 'module' => 'ReqModul',
			'veranstaltungstyp_name' => 'ReqVT',
			'updatepage' => 1,
			'neue_rolle' => 'ReqRolle', 'page' => array(1),
			'update_veranstaltung' => 1,
			'update_pruefungsnummer' => 1, 'pruefungstyp' => 1,
			'name' => 'Admin', 'role' => 1,
			'api_change' => 1, 'auth_code' => 'reqtestcode',
			'delete_semester' => 1,
			'update_nachpruefung' => 1, 'datum' => '2099-01-01', 'raum' => 1, 'stunde' => '1', 'pruefung' => 1,
			'pruefungstyp_id' => 1, 'veranstaltung_id' => 1, 'pruefungsnummer' => 'ReqPN',
		);
		break;
}

ob_start();
$status = 'OK';
try {
	require($root = dirname(__DIR__) . '/functions.php');
} catch (\Throwable $e) {
	$status = 'EXCEPTION: ' . get_class($e) . ': ' . $e->getMessage();
}
$output = ob_get_clean();
if (getenv('VVZ_REQUEST_DEBUG2')) {
	fwrite(STDERR, "DBG user_role_id=" . var_export($GLOBALS['user_role_id'] ?? null, true) . " logged_id=" . var_export($GLOBALS['logged_in_user_id'] ?? null, true) . " logged=" . var_export($GLOBALS['logged_in'] ?? null, true) . " pid=" . var_export(get_page_id_by_filename('bereiche.php'), true) . " rights=" . var_export(check_page_rights_role_id(get_page_id_by_filename('bereiche.php'), 1, 0), true) . "\n");
}
if ($variant === 'baseline') {
	fwrite(STDERR, "DEBUG logged_in=" . (isset($GLOBALS['logged_in']) ? $GLOBALS['logged_in'] : 'unset') . " dbname=" . (isset($GLOBALS['dbname']) ? $GLOBALS['dbname'] : 'unset') . "\n");
}
fwrite(STDOUT, "REQUEST_STATUS: " . $status . "\n");
fwrite(STDOUT, "REQUEST_OUTPUT_LENGTH: " . strlen($output) . "\n");
if ($status !== 'OK') {
	fwrite(STDERR, $status . "\n");
}
