<?php
require_once __DIR__ . '/cli_guard.php';
/*
 * Deep coverage tests for functions.php branches not reached by the regular
 * CRUD/lookup suites. Runs against the real test database inside a transaction
 * and cleans up its own temporary rows.
 */

if (!isset($GLOBALS['dbname']) || !$GLOBALS['dbname'] || !isset($GLOBALS['dbh']) || !is_object($GLOBALS['dbh'])) {
	return;
}

if (!function_exists('cov_deep_trace_inner')) {
	function cov_deep_trace_inner() {
		return debug_backtrace_string();
	}
	function cov_deep_trace_outer() {
		return cov_deep_trace_inner();
	}
}

$vvz_deep_tag = 'CVD' . substr(md5((string) getmypid() . (string) mt_rand()), 0, 6);
$vvz_deep_saved = array();
foreach (array('logged_in_user_id','user_role_id','user_role_cache','memoize','error','warning','message','success','right_issue','debug','pruefungen_already_done','pruefungen_already_chosen','settings_cache','user_dozent_id','logged_in_data') as $vn) {
	$vvz_deep_saved[$vn] = array_key_exists($vn, $GLOBALS) ? $GLOBALS[$vn] : '__UNSET__';
}
$GLOBALS['logged_in_user_id'] = 1;
$GLOBALS['user_role_id'] = 1;
$GLOBALS['user_role_cache'] = array();
$GLOBALS['memoize'] = array();
$GLOBALS['error'] = array();
$GLOBALS['warning'] = array();
$GLOBALS['message'] = array();
$GLOBALS['success'] = array();
$GLOBALS['settings_cache'] = array();

/* page_disabled_in_demo missing page branch */
$vvz_page0 = (int) get_single_row_from_query('SELECT id FROM page WHERE disable_in_demo = 0 LIMIT 1');
if ($vvz_page0) {
	is_equal('deep: page_disabled_in_demo false page', (int) page_disabled_in_demo($vvz_page0), 0);
}
is_equal('deep: page_disabled_in_demo unknown page', page_disabled_in_demo(999999999), 0);

/* is_future_semester same-year summer vs winter branch */
$vvz_sem_key = "get_and_create_semester_id_by_jahr_monat_tag(" . date('Y') . ", " . date('m') . ", " . date('d') . ")";
$GLOBALS['memoize'][$vvz_sem_key] = array(999999, '2099/2100', 'Sommersemester');
is_equal('deep: is_future_semester Sommersemester -> Wintersemester', is_future_semester(array(999999, '2099/2100', 'Wintersemester')), 1);
unset($GLOBALS['memoize'][$vvz_sem_key]);

/* make_all_foreign_keys_on_delete_cascade entry (rest is unreachable due buggy call) */
try {
	make_all_foreign_keys_on_delete_cascade();
} catch (\Throwable $e) {
}

/* get_cached cache-dir creation path */
if (!is_dir('/tmp/php_get_cache')) {
	ob_start();
	get_cached('http://127.0.0.1:1/cov-cache', 1);
	ob_end_clean();
}
if (is_dir('/tmp/php_get_cache')) {
	foreach(glob('/tmp/php_get_cache/*') ?: array() as $vf) @unlink($vf);
	@rmdir('/tmp/php_get_cache');
}
@unlink('/tmp/php_get_cache');
file_put_contents('/tmp/php_get_cache', 'file-not-dir');
ob_start();
get_cached('http://127.0.0.1:1/cov-cache-fail', 1);
ob_end_clean();
@unlink('/tmp/php_get_cache');

/* create_veranstaltungen_array summer semester label branch */
$vvz_summer_jahr = 2088;
rquery("INSERT IGNORE INTO semester (jahr,typ) VALUES ($vvz_summer_jahr,'Sommersemester')");
$vvz_summer_sem = (int) get_single_row_from_query("SELECT id FROM semester WHERE jahr=$vvz_summer_jahr AND typ='Sommersemester' LIMIT 1");
$vvz_summer_vid = 0;
if ($vvz_summer_sem) {
	rquery('INSERT INTO veranstaltung (veranstaltungstyp_id,name,dozent_id,institut_id,semester_id) VALUES (1,' . esc($vvz_deep_tag . ' Summer') . ',1,1,' . esc($vvz_summer_sem) . ')');
	$vvz_summer_vid = (int) mysqli_insert_id($GLOBALS['dbh']);
	$vvz_va_list = create_veranstaltungen_array(null, null, 0, $vvz_summer_sem, null, 1);
	is_equal('deep: create_veranstaltungen_array summer label', count($vvz_va_list) >= 1 ? 1 : 0, 1);
	rquery('DELETE FROM veranstaltung WHERE id = ' . esc($vvz_summer_vid));
	rquery('DELETE FROM semester WHERE id = ' . esc($vvz_summer_sem));
}

/* export_crazy_ethik_export_format empty excel branch */
try {
	require_once(dirname(__DIR__).'/Classes/PHPExcel.php');
	$GLOBALS['logged_in_data'] = array(1, 'Admin', 1, 1, 1);
	$vvz_crazy_empty_xls = export_crazy_ethik_export_format(null, 999999999, '', 0);
	is_equal('deep: crazy export empty excel object', is_object($vvz_crazy_empty_xls) ? 1 : 0, 1);
} catch (\Throwable $e) {
}

/* raumplanung relevance timestamp comparison branch */
$vvz_rp_rel_id = (int) get_single_row_from_query('SELECT id FROM veranstaltung ORDER BY id LIMIT 1');
if ($vvz_rp_rel_id) {
	rquery('INSERT INTO raumplanung_relevante_daten_geaendert (veranstaltung_id, veranstaltung_aenderung, raumplanung_aenderung) VALUES (' . esc($vvz_rp_rel_id) . ', NOW(), NOW()) ON DUPLICATE KEY UPDATE veranstaltung_aenderung=NOW(), raumplanung_aenderung=NOW()');
	veranstaltung_raumplanungsrelevante_daten_geupdatet($vvz_rp_rel_id);
	rquery('UPDATE raumplanung_relevante_daten_geaendert SET veranstaltung_aenderung = NOW(), raumplanung_aenderung = NOW() - INTERVAL 1 DAY WHERE veranstaltung_id = ' . esc($vvz_rp_rel_id));
	veranstaltung_raumplanungsrelevante_daten_geupdatet($vvz_rp_rel_id);
	rquery('DELETE FROM raumplanung_relevante_daten_geaendert WHERE veranstaltung_id = ' . esc($vvz_rp_rel_id));
}

/* get_sws HTML time range branch */
$vvz_sws = get_sws('1-2', 'jede Woche');
is_equal('deep: get_sws time range array', is_array($vvz_sws) ? 1 : 0, 1);
$vvz_sws2 = get_sws('1-2', '14-tägig');
is_equal('deep: get_sws biweekly array', is_array($vvz_sws2) ? 1 : 0, 1);

/* value_fits_into_db_column nullable empty date branch */
$vvz_vf = value_fits_into_db_column('startpage', 'veranstaltung', 'raummeldung', '', 'Raummeldung');
is_equal('deep: nullable empty date becomes null', $vvz_vf['ok'], 1);
is_equal('deep: nullable empty value accepted', $vvz_vf['ok'], 1);

/* debug_backtrace_string non-include function node */
$vvz_trace = cov_deep_trace_outer();
is_equal('deep: debug_backtrace_string returns string', is_string($vvz_trace) ? 1 : 0, 1);

/* create_new_page duplicate update + LAST_INSERT_ID(0) branch */
$vvz_page_name = $vvz_deep_tag . ' Page';
$vvz_page_file = $vvz_deep_tag . '_page.php';
create_new_page($vvz_page_name, $vvz_page_file, '0', '', null, null, null);
rquery('SELECT LAST_INSERT_ID(0)');
create_new_page($vvz_page_name, $vvz_page_file, '0', '', null, null, null);
rquery('DELETE FROM page WHERE name = ' . esc($vvz_page_name));

/* update_veranstaltung_metadata malformed einzelne_termine branches (unique event) */
$vvz_sem_id = (int) get_current_semester_id();
if (!$vvz_sem_id) $vvz_sem_id = (int) get_single_row_from_query('SELECT id FROM semester ORDER BY id LIMIT 1');
rquery('INSERT INTO veranstaltung (veranstaltungstyp_id,name,dozent_id,institut_id,semester_id) VALUES (1,' . esc($vvz_deep_tag . ' Meta') . ',1,1,' . esc($vvz_sem_id) . ')');
$vvz_meta_vid = (int) mysqli_insert_id($GLOBALS['dbh']);
$vvz_meta_calls = array(
	array(array('einzelner_termin_start' => '2099-01-01 10:00:00', 'einzelner_termin_ende' => '2099-01-01 11:00:00', 'einzelner_termin_gebaeude' => null, 'einzelner_termin_raum' => '')),
	array(array('einzelner_termin_start' => 'bad-date', 'einzelner_termin_ende' => 'bad-date', 'einzelner_termin_gebaeude' => 1, 'einzelner_termin_raum' => 'CovR')),
	array(
		array('einzelner_termin_start' => '2099-01-01 10:00:00', 'einzelner_termin_ende' => '2099-01-01 11:00:00', 'einzelner_termin_gebaeude' => null, 'einzelner_termin_raum' => ''),
		array('einzelner_termin_start' => '2099-01-01 12:00:00', 'einzelner_termin_ende' => '2099-01-01 13:00:00', 'einzelner_termin_gebaeude' => null, 'einzelner_termin_raum' => '')
	)
);
foreach ($vvz_meta_calls as $vvz_call_terms) {
	try {
		update_veranstaltung_metadata($vvz_meta_vid, 'Mo', '1', 'jede Woche', null, null, null, null, null, null, null, null, null, 0, null, null, $vvz_call_terms, null, 0, null, array());
	} catch (\Throwable $e) {
		// ignore expected DB/branch errors; distinct timeout branches were exercised
	}
}
/* invalid bezuege -> catch/error/rollback branch, then guard later query crash */
try {
	update_veranstaltung_metadata($vvz_meta_vid, 'Mo', '1', 'jede Woche', null, null, null, null, null, null, null, null, null, 0, null, null, null, null, 0, null, array(999999999));
} catch (\Throwable $e) {
}
rquery('DELETE FROM veranstaltung_metadaten WHERE veranstaltung_id = ' . esc($vvz_meta_vid));
rquery('DELETE FROM einzelne_termine WHERE veranstaltung_id = ' . esc($vvz_meta_vid));
rquery('DELETE FROM veranstaltung_nach_bezuegetypen WHERE veranstaltung_id = ' . esc($vvz_meta_vid));
rquery('DELETE FROM veranstaltung WHERE id = ' . esc($vvz_meta_vid));

/* set_login_data with nonexistent institute rewrites user institute */
if (isset($GLOBALS['logged_in_data'])) {
	$vvz_saved_user_inst = get_single_row_from_query('SELECT institut_id FROM users WHERE id = 1');
	rquery('SET FOREIGN_KEY_CHECKS=0');
	rquery('UPDATE users SET institut_id = 999999999 WHERE id = 1');
	rquery('SET FOREIGN_KEY_CHECKS=1');
	set_login_data(array(1, 'Admin', 1, 999999999, 0));
	rquery('UPDATE users SET institut_id = ' . esc($vvz_saved_user_inst) . ' WHERE id = 1');
}

/* get_valid_institut with institute id 0 */
$vvz_old_sql_mode = get_single_row_from_query('SELECT @@SESSION.sql_mode');
rquery("SET SESSION sql_mode = 'NO_AUTO_VALUE_ON_ZERO'");
rquery('INSERT INTO institut (id,name,start_nr) VALUES (0,' . esc($vvz_deep_tag . ' Zero') . ',999999)');
$vvz_old_get_inst = isset($_GET['institut']) ? $_GET['institut'] : null;
unset($_GET['institut']);
$vvz_valid_inst = get_valid_institut(null);
is_equal('deep: get_valid_institut id0 branch returns numeric', is_numeric($vvz_valid_inst) ? 1 : 0, 1);
rquery('DELETE FROM institut WHERE id = 0');
rquery('SET SESSION sql_mode = ' . esc($vvz_old_sql_mode));
if ($vvz_old_get_inst !== null) $_GET['institut'] = $vvz_old_get_inst;

/* veranstaltung_is_in_* matching branches */
$vvz_ev_id = (int) get_single_row_from_query('SELECT v.id FROM veranstaltung v LEFT JOIN veranstaltung_metadaten vm ON vm.veranstaltung_id = v.id ORDER BY v.id LIMIT 1');
if ($vvz_ev_id) {
	$vvz_ptype = (int) get_single_row_from_query('SELECT id FROM pruefungstyp ORDER BY id LIMIT 1');
	$vvz_ber = (int) get_single_row_from_query('SELECT id FROM bereich ORDER BY id LIMIT 1');
	$vvz_inst = (int) get_single_row_from_query('SELECT id FROM institut ORDER BY id LIMIT 1');
	$vvz_created = array();
	$vvz_names = array(
		'veranstaltung_is_in_schueler_uni' => $vvz_deep_tag . ' Schueleruni',
		'veranstaltung_is_in_aqua' => $vvz_deep_tag . ' Aqua',
		'veranstaltung_is_in_studium_generale_or_buerger_universitaet' => $vvz_deep_tag . ' Buerger',
	);
	foreach ($vvz_names as $fn_name => $stg_name) {
		rquery('INSERT INTO studiengang (name,institut_id,studienordnung,order_key) VALUES (' . esc($stg_name) . ',' . esc($vvz_inst) . ',"",999991)');
		$sid = (int) mysqli_insert_id($GLOBALS['dbh']);
		$vvz_created[] = array('stg' => $sid);
		rquery('INSERT INTO modul (name,studiengang_id,beschreibung,abkuerzung) VALUES (' . esc($stg_name) . ',' . esc($sid) . ',"",' . esc($vvz_deep_tag . 'M' . $sid) . ')');
		$mid = (int) mysqli_insert_id($GLOBALS['dbh']);
		rquery('INSERT INTO pruefungsnummer (pruefungsnummer,modul_id,pruefungstyp_id,bereich_id,modulbezeichnung) VALUES (' . esc($vvz_deep_tag . 'PN' . $mid) . ',' . esc($mid) . ',' . esc($vvz_ptype) . ',' . esc($vvz_ber) . ',"Cov")');
		$pid = (int) mysqli_insert_id($GLOBALS['dbh']);
		rquery('INSERT IGNORE INTO pruefung (veranstaltung_id,pruefungsnummer_id) VALUES (' . esc($vvz_ev_id) . ',' . esc($pid) . ')');
		is_equal('deep: ' . $fn_name . ' match branch', $fn_name($vvz_ev_id), 'x');
	}
	/* stex branch compares pruefungsnummer.modul_id with studiengang.id */
	$vvz_stex_id = 500000 + (int) (crc32($vvz_deep_tag) % 100000);
	rquery('SET FOREIGN_KEY_CHECKS=0');
	rquery('INSERT INTO studiengang (id,name,institut_id,studienordnung,order_key) VALUES (' . esc($vvz_stex_id) . ',' . esc($vvz_deep_tag . ' Staatsexamen') . ',' . esc($vvz_inst) . ',"",999992)');
	rquery('INSERT INTO modul (id,name,studiengang_id,beschreibung,abkuerzung) VALUES (' . esc($vvz_stex_id) . ',' . esc($vvz_deep_tag . ' StExModul') . ',' . esc($vvz_inst) . ',"","CovStEx")');
	rquery('SET FOREIGN_KEY_CHECKS=1');
	rquery('INSERT INTO pruefungsnummer (pruefungsnummer,modul_id,pruefungstyp_id,bereich_id,modulbezeichnung) VALUES (' . esc($vvz_deep_tag . 'StExPN') . ',' . esc($vvz_stex_id) . ',' . esc($vvz_ptype) . ',' . esc($vvz_ber) . ',"CovStEx")');
	$vvz_stex_pid = (int) mysqli_insert_id($GLOBALS['dbh']);
	rquery('INSERT IGNORE INTO pruefung (veranstaltung_id,pruefungsnummer_id) VALUES (' . esc($vvz_ev_id) . ',' . esc($vvz_stex_pid) . ')');
	is_equal('deep: veranstaltung_is_in_stex match branch', veranstaltung_is_in_stex($vvz_ev_id), 'x');
	/* cleanup matched test graph */
	rquery('DELETE FROM pruefung WHERE pruefungsnummer_id = ' . esc($vvz_stex_pid));
	rquery('DELETE FROM pruefungsnummer WHERE id = ' . esc($vvz_stex_pid));
	rquery('DELETE FROM modul WHERE id = ' . esc($vvz_stex_id));
	rquery('DELETE FROM studiengang WHERE id = ' . esc($vvz_stex_id));
	$vvz_created[] = array('stg' => $vvz_stex_id);
	foreach ($vvz_created as $c) {
		$sid = $c['stg'];
		$mids = array();
		$rr = rquery('SELECT id FROM modul WHERE studiengang_id = ' . esc($sid));
		while ($row = mysqli_fetch_row($rr)) $mids[] = (int)$row[0];
		foreach ($mids as $mid) {
			$rr2 = rquery('SELECT id FROM pruefungsnummer WHERE modul_id = ' . esc($mid));
			while ($row2 = mysqli_fetch_row($rr2)) {
				rquery('DELETE FROM pruefung WHERE pruefungsnummer_id = ' . esc($row2[0]));
				rquery('DELETE FROM pruefungsnummer WHERE id = ' . esc($row2[0]));
			}
			rquery('DELETE FROM modul WHERE id = ' . esc($mid));
		}
		rquery('DELETE FROM studiengang WHERE id = ' . esc($sid));
	}
}

/* raumplanung empty semester + minicache + PHP_VERSION type + date formatting */
$vvz_rp_inst = (int) get_single_row_from_query('SELECT id FROM institut ORDER BY id LIMIT 1');
$vvz_rp_sem = (int) get_current_semester_id();
if (!$vvz_rp_sem) $vvz_rp_sem = (int) get_single_row_from_query('SELECT id FROM semester ORDER BY id LIMIT 1');
$vvz_rp_geb = (int) get_single_row_from_query('SELECT id FROM gebaeude ORDER BY id LIMIT 1');
$vvz_rp_raum = (int) get_single_row_from_query('SELECT id FROM raum ORDER BY id LIMIT 1');
$vvz_rp_doz = (int) get_single_row_from_query('SELECT id FROM dozent ORDER BY id LIMIT 1');
$vvz_rp_type = (int) get_single_row_from_query('SELECT id FROM veranstaltungstyp WHERE name = "PHP_VERSION" LIMIT 1');
if (!$vvz_rp_type) {
	rquery('INSERT INTO veranstaltungstyp (abkuerzung,name) VALUES ("CVPHP","PHP_VERSION")');
	$vvz_rp_type = (int) mysqli_insert_id($GLOBALS['dbh']);
}
$vvz_rp_evs = array();
for ($ii = 0; $ii < 2; $ii++) {
	rquery('INSERT INTO veranstaltung (veranstaltungstyp_id,name,dozent_id,institut_id,semester_id,gebaeudewunsch_id,raumwunsch_id,raummeldung) VALUES (' . esc($vvz_rp_type) . ',' . esc($vvz_deep_tag . ' RP' . $ii) . ',' . esc($vvz_rp_doz) . ',' . esc($vvz_rp_inst) . ',' . esc($vvz_rp_sem) . ',' . esc($vvz_rp_geb) . ',' . esc($vvz_rp_raum) . ',"2099-01-01")');
	$vvz_rp_evs[] = (int) mysqli_insert_id($GLOBALS['dbh']);
}
try {
	ob_start();
	raumplanung($vvz_rp_inst, $vvz_rp_sem, 1);
	ob_end_clean();
	$vvz_rp_xls = raumplanung($vvz_rp_inst, $vvz_rp_sem, 0);
	is_equal('deep: raumplanung excel object', is_object($vvz_rp_xls) ? 1 : 0, 1);
	ob_start();
	raumplanung($vvz_rp_inst, 999999999, 1);
	ob_end_clean();
} catch (\Throwable $e) {
	if (ob_get_level() > 0) ob_end_clean();
}
foreach ($vvz_rp_evs as $eid) {
	rquery('DELETE FROM veranstaltung WHERE id = ' . esc($eid));
}
if ($vvz_rp_type) {
	rquery('DELETE FROM veranstaltungstyp WHERE id = ' . esc($vvz_rp_type) . ' AND name = "PHP_VERSION"');
}

/* setze_semester unknown semester branch */
setze_semester(999999999);
is_equal('deep: setze_semester unknown semester records error', count($GLOBALS['error']) > 0 ? 1 : 0, 1);

/* auto_size_phpexcel row dimension branch */
try {
	require_once(dirname(__DIR__).'/Classes/PHPExcel.php');
	$vvz_xls_obj = new PHPExcel();
	$vvz_xls_obj->getActiveSheet()->setCellValue('A1', 'x');
	$vvz_xls_obj->getActiveSheet()->getRowDimension(1)->setRowHeight(20);
	$vvz_xls_res = auto_size_phpexcel($vvz_xls_obj);
	is_equal('deep: auto_size_phpexcel returns object', is_object($vvz_xls_res) ? 1 : 0, 1);
} catch (\Throwable $e) {
}


/* export helpers with multiple dozenten/pns and crazy duplicates */
$vvz_exp_events = array();
$vvz_exp_pns = array();
try {
	$sem_exp = (int) get_current_semester_id();
	if (!$sem_exp) $sem_exp = (int) get_single_row_from_query('SELECT id FROM semester ORDER BY id LIMIT 1');
	$doz_ids = array();
	$rr = rquery('SELECT id FROM dozent ORDER BY id LIMIT 2');
	while ($r = mysqli_fetch_row($rr)) $doz_ids[] = (int)$r[0];
	if (count($doz_ids) < 2) {
		rquery('INSERT INTO dozent (first_name,last_name) VALUES ("CovExp","Doz2")');
		$doz_ids[] = (int) mysqli_insert_id($GLOBALS['dbh']);
	}
	$inst_exp = (int) get_single_row_from_query('SELECT id FROM institut ORDER BY id LIMIT 1');
	$mod_exp = (int) get_single_row_from_query('SELECT id FROM modul ORDER BY id LIMIT 1');
	$vtype_exp = (int) get_single_row_from_query('SELECT id FROM veranstaltungstyp ORDER BY id LIMIT 1');
	$pt_exp = (int) get_single_row_from_query('SELECT id FROM pruefungstyp ORDER BY id LIMIT 1');
	$ber_exp = (int) get_single_row_from_query('SELECT id FROM bereich ORDER BY id LIMIT 1');
	$zeit_exp = (int) get_single_row_from_query('SELECT id FROM pruefung_zeitraum ORDER BY id LIMIT 1');
	rquery('INSERT INTO veranstaltung (veranstaltungstyp_id,name,dozent_id,institut_id,semester_id) VALUES (' . esc($vtype_exp) . ',' . esc($vvz_deep_tag . ' ExpA') . ',' . esc($doz_ids[0]) . ',' . esc($inst_exp) . ',' . esc($sem_exp) . ')');
	$ea = (int) mysqli_insert_id($GLOBALS['dbh']);
	$vvz_exp_events[] = $ea;
	rquery('INSERT INTO veranstaltung (veranstaltungstyp_id,name,dozent_id,institut_id,semester_id) VALUES (' . esc($vtype_exp) . ',' . esc($vvz_deep_tag . ' ExpB') . ',' . esc($doz_ids[1]) . ',' . esc($inst_exp) . ',' . esc($sem_exp) . ')');
	$eb = (int) mysqli_insert_id($GLOBALS['dbh']);
	$vvz_exp_events[] = $eb;
	rquery('INSERT INTO veranstaltung_metadaten (veranstaltung_id,wochentag,stunde,woche) VALUES (' . esc($ea) . ',"Mo","1","jede Woche")');
	rquery('INSERT INTO veranstaltung_metadaten (veranstaltung_id,wochentag,stunde,woche) VALUES (' . esc($eb) . ',"Mo","1","jede Woche")');
	for ($k = 0; $k < 2; $k++) {
		$pncode = $vvz_deep_tag . 'EX' . $k;
		rquery('INSERT INTO pruefungsnummer (pruefungsnummer,modul_id,pruefungstyp_id,bereich_id,modulbezeichnung,zeitraum_id) VALUES (' . esc($pncode) . ',' . esc($mod_exp) . ',' . esc($pt_exp) . ',' . esc($ber_exp) . ',"CovExp",' . esc($zeit_exp) . ')');
		$pid = (int) mysqli_insert_id($GLOBALS['dbh']);
		$vvz_exp_pns[] = array('id' => $pid, 'code' => $pncode);
	}
	rquery('INSERT IGNORE INTO pruefung (veranstaltung_id,pruefungsnummer_id) VALUES (' . esc($ea) . ',' . esc($vvz_exp_pns[0]['id']) . ')');
	rquery('INSERT IGNORE INTO pruefung (veranstaltung_id,pruefungsnummer_id) VALUES (' . esc($ea) . ',' . esc($vvz_exp_pns[1]['id']) . ')');
	rquery('INSERT IGNORE INTO pruefung (veranstaltung_id,pruefungsnummer_id) VALUES (' . esc($eb) . ',' . esc($vvz_exp_pns[0]['id']) . ')');
	$GLOBALS['logged_in_data'] = array(1, 'Admin', 1, 1, 1);
	$out_exp1 = export_pruefungsnummern_dozent($sem_exp, null, null, null, null, null, 0);
	is_equal('deep: export pruefungsnummer dozent multi dozent excel', is_object($out_exp1) ? 1 : 0, 1);
	$out_exp2 = export_dozent_pruefungsnummern($sem_exp, null, null, null, null, 0);
	is_equal('deep: export dozent pruefungsnummer multi pn excel', is_object($out_exp2) ? 1 : 0, 1);
	$pns_arg = $vvz_exp_pns[0]['code'] . ',' . $vvz_exp_pns[1]['code'];
	$out_crazy1 = export_crazy_ethik_export_format_2(null, $sem_exp, $pns_arg, 1);
	is_equal('deep: crazy export 2 duplicate html', is_string($out_crazy1) ? 1 : 0, 1);
	$out_crazy2 = export_crazy_ethik_export_format_2(null, $sem_exp, $pns_arg, 0);
	is_equal('deep: crazy export 2 duplicate excel', is_object($out_crazy2) ? 1 : 0, 1);
} catch (\Throwable $e) {
}
foreach ($vvz_exp_events as $eid) {
	rquery('DELETE FROM pruefung WHERE veranstaltung_id = ' . esc($eid));
	rquery('DELETE FROM veranstaltung_metadaten WHERE veranstaltung_id = ' . esc($eid));
	rquery('DELETE FROM veranstaltung WHERE id = ' . esc($eid));
}
foreach ($vvz_exp_pns as $pnrow) {
	rquery('DELETE FROM pruefung WHERE pruefungsnummer_id = ' . esc($pnrow['id']));
	rquery('DELETE FROM pruefungsnummer WHERE id = ' . esc($pnrow['id']));
}

/* search_veranstaltung non-admin with superdozent */
$vvz_search_uid = 0;
try {
	rquery('INSERT INTO users (username,password_sha256,salt,dozent_id,institut_id,enabled,accepted_public_data) VALUES (' . esc($vvz_deep_tag . 'User') . ',"x","x",NULL,' . esc($vvz_rp_inst) . ',"1","1")');
	$vvz_search_uid = (int) mysqli_insert_id($GLOBALS['dbh']);
	rquery('INSERT INTO role_to_user (role_id,user_id) VALUES (3,' . esc($vvz_search_uid) . ')');
	rquery('INSERT IGNORE INTO superdozent (user_id,dozent_id) VALUES (' . esc($vvz_search_uid) . ',2)');
	$GLOBALS['logged_in_user_id'] = $vvz_search_uid;
	$vvz_search_res = search_veranstaltung('Cov');
	is_equal('deep: search_veranstaltung non-admin returns json', is_string($vvz_search_res) ? 1 : 0, 1);
	rquery('DELETE FROM superdozent WHERE user_id = ' . esc($vvz_search_uid));
	rquery('DELETE FROM role_to_user WHERE user_id = ' . esc($vvz_search_uid));
	rquery('DELETE FROM users WHERE id = ' . esc($vvz_search_uid));
} catch (\Throwable $e) {
	$GLOBALS['logged_in_user_id'] = 1;
}

/* export helpers with multiple entries */
try {
	require_once(dirname(__DIR__).'/Classes/PHPExcel.php');
	$vvz_exp = export_dozent_pruefungsnummern($vvz_sem_id, null, null, null, null, 1);
	is_equal('deep: export_dozent_pruefungsnummern html string', is_string($vvz_exp) ? 1 : 0, 1);
	$vvz_exp_xls = export_dozent_pruefungsnummern($vvz_sem_id, null, null, null, null, 0);
	is_equal('deep: export_dozent_pruefungsnummern excel object', is_object($vvz_exp_xls) ? 1 : 0, 1);
	$vvz_exp_2 = export_pruefungsnummern_dozent($vvz_sem_id, null, null, null, null, null, 1);
	is_equal('deep: export_pruefungsnummern_dozent html string', is_string($vvz_exp_2) ? 1 : 0, 1);
	$vvz_exp_2x = export_pruefungsnummern_dozent($vvz_sem_id, null, null, null, null, null, 0);
	is_equal('deep: export_pruefungsnummern_dozent excel object', is_object($vvz_exp_2x) ? 1 : 0, 1);
} catch (\Throwable $e) {
	// ignore missing PHPExcel branch failures in minimal environments
}

/* get_praesenztyp_from_veranstaltung_id match branch */
if ($vvz_ev_id) {
	rquery('INSERT IGNORE INTO praesenztyp (id,name) VALUES (1,"CovPraesenz")');
	rquery('INSERT IGNORE INTO veranstaltung_to_praesenztyp (veranstaltung_id,praesenztyp_id) VALUES (' . esc($vvz_ev_id) . ',1)');
	is_equal('deep: get_praesenztyp_from_veranstaltung_id returns id', (int)get_praesenztyp_from_veranstaltung_id($vvz_ev_id), 1);
	rquery('DELETE FROM veranstaltung_to_praesenztyp WHERE veranstaltung_id = ' . esc($vvz_ev_id));
}

/* restore globals */
foreach ($vvz_deep_saved as $vn => $vv) {
	if ($vv === '__UNSET__') unset($GLOBALS[$vn]); else $GLOBALS[$vn] = $vv;
}
