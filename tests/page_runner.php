<?php
/*
 * Execute a single page file in an isolated PHP process.
 *
 * This is used by tests/run_page_tests.php to smoke-test the subpages and to
 * collect code coverage for them. Running each page in its own process means
 * a page that calls exit()/die() or emits headers cannot abort the whole test
 * run.
 */

require_once(__DIR__ . '/cli_guard.php');

$page = isset($argv[1]) ? $argv[1] : '';
if ($page === '' || !is_file($page)) {
	fwrite(STDERR, "Page not found: $page\n");
	exit(2);
}
$page = realpath($page);
$root = realpath(__DIR__ . '/..');

$GLOBALS['no_selftest'] = 1;
$GLOBALS['no_selftest_force'] = 1;
if(($argv[2] ?? '') === 'stage:cross_validate_tmpfail') {
	$vvz_ro_early = '/tmp/vvz-ro-cv-' . getmypid();
	@mkdir($vvz_ro_early, 0777, true);
	@chmod($vvz_ro_early, 0555);
	putenv('TMPDIR=' . $vvz_ro_early);
	register_shutdown_function(function () use ($vvz_ro_early) {
		@chmod($vvz_ro_early, 0755);
		@rmdir($vvz_ro_early);
	});
}

require_once($root . '/functions.php');

if (!isset($GLOBALS['dbh']) || !is_object($GLOBALS['dbh'])) {
	fwrite(STDERR, "No database connection\n");
	exit(3);
}

start_transaction();

$GLOBALS['logged_in_user_id'] = 1;
$GLOBALS['user_role_id'] = 1;
$GLOBALS['user_dozent_id'] = 1;
$GLOBALS['user_institut_id'] = 1;
$GLOBALS['adminpage'] = 1;
$GLOBALS['logged_in'] = 1;
$GLOBALS['logged_in_data'] = array(1, 'Admin', 1, 1, 1);
$GLOBALS['this_semester_id'] = get_and_create_this_semester();
$GLOBALS['pruefungen_already_done'] = array();
$GLOBALS['pruefungen_already_chosen'] = array();
$GLOBALS['deletion_db'] = null;
$GLOBALS['debug'] = array();
$GLOBALS['toc'] = array();
$GLOBALS['shown_help_ids'] = array('google_maps_icon' => 0, 'calendar' => 0);

$page_file = basename($page);
$page_id = get_single_row_from_query("select id from page where file = " . esc($page_file) . " limit 1");
if (!$page_id) {
	$page_id = get_single_row_from_query("select id from page where file = " . esc('pages/' . $page_file) . " limit 1");
}
if (!$page_id) {
	$page_id = get_single_row_from_query("select id from page where file = " . esc($page_file) . " limit 1");
}
if (!$page_id) {
	// Some page files are intentionally not in the page table (hidden tools).
	// Create a temporary row so check_page_rights() lets the page run.
	rquery('INSERT INTO `page` (`name`, `file`, `show_in_navigation`, `parent`, `show_in_startpage`) VALUES (' . esc('ReqTest ' . $page_file) . ', ' . esc($page_file) . ', "0", NULL, 0)');
	$page_id = mysqli_insert_id($GLOBALS['dbh']);
	$GLOBALS['memoize'] = array();
}
$GLOBALS['this_page_number'] = $page_id ? (int) $page_id : 1;
if ($page_id) {
	// Make every subpage reachable for the smoke test. The insert is rolled
	// back together with all other changes when the child process exits.
	rquery('INSERT IGNORE INTO `role_to_page` (`role_id`, `page_id`) VALUES (1, ' . esc($page_id) . ')');
}

$variant = isset($argv[2]) ? $argv[2] : 'default';
$_GET = $page_id ? array('page' => (int) $page_id) : array();
$_POST = array();

if ($variant === 'rich') {
	$vvz_semester = get_current_semester_id();
	$vvz_veranstaltung = get_single_row_from_query("select id from veranstaltung order by id limit 1");
	$_GET = array_merge($_GET, array(
		'semester' => $vvz_semester,
		'institut' => 1,
		'studiengang' => 1,
		'dozent' => 'alle',
		'dozent_id' => 1,
		'pruefungsamt' => 'alle',
		'bereich' => 'alle',
		'raum' => 'alle',
		'modul' => 'alle',
		'unreplied' => '0',
		'show_items' => 1,
		'show_ausgeschiedene_dozenten' => 1,
		'id' => $vvz_veranstaltung ? (int) $vvz_veranstaltung : 1,
	));
	$_POST = array(
		'from' => '2000-01-01',
		'to' => '2099-12-31',
		'show_bots' => 1,
		'soi_institut' => 1,
		'soi_studiengang_mode' => 'auto',
		'soi_extract_method' => 'auto',
	);
}

if (strpos($variant, 'param:') === 0) {
	$key = substr($variant, strlen('param:'));
	$value = '1';
	if ($key === 'unreplied') {
		$value = '0';
	} else if ($key === 'table') {
		$value = 'language';
	} else if ($key === 'studiengang') {
		$value = '1';
	} else if ($key === 'semester') {
		$value = (string) get_current_semester_id();
	} else if ($key === 'institut' || $key === 'dozent' || $key === 'pruefungsamt' || $key === 'bereich' || $key === 'raum' || $key === 'modul' || $key === 'id' || $key === 'dozent_id') {
		$value = '1';
	}
	$_GET[$key] = $value;
	$_POST[$key] = $value;
}

if (strpos($variant, 'table:') === 0) {
	$_GET['table'] = substr($variant, strlen('table:'));
}

$vvz_import_fake_tools = null;
$vvz_import_fake_mode = '';
$vvz_import_variant_setup = function(string $variant, string $page_file) use (&$vvz_import_fake_tools, &$vvz_import_fake_mode) {
	if ($page_file !== 'studienordnung_import.php') return;
	if (strpos($variant, 'stage:') !== 0) return;
	$raw_stage = substr($variant, strlen('stage:'));
	$upload_variants = array('upload','upload_preview','upload_empty','upload_invalid','upload_noajax_empty','upload_noajax_invalid','upload_error_ajax','upload_error_noajax','upload_auto_noajax','upload_preview_noajax','upload_existing_noajax','upload_no_institut','upload_no_studiengang','upload_invalid_method','upload_long_filename_ajax','upload_long_filename_noajax');
	if (in_array($raw_stage, $upload_variants, true)) {
		$_GET['stage'] = 'upload';
	}
	$is_ajax = in_array($raw_stage, array('upload','upload_preview','upload_empty','upload_invalid','upload_error_ajax','upload_long_filename_ajax'), true);
	if ($raw_stage === 'upload' || strpos($raw_stage, 'upload_') === 0) {
		if ($is_ajax) $_GET['ajax'] = '1';
		else unset($_GET['ajax']);
		$fixture = __DIR__ . '/fixtures/12_06soBA1228.08.2023.pdf';
		if (!is_file($fixture)) $fixture = __DIR__ . '/fixtures/03_06soBA128.08.2023.pdf';
		if ($raw_stage === 'upload_empty' || $raw_stage === 'upload_noajax_empty') {
			$_FILES = array();
		} else if ($raw_stage === 'upload_invalid' || $raw_stage === 'upload_noajax_invalid') {
			$invalid = tempnam(sys_get_temp_dir(), 'vvz-invalid-pdf-');
			file_put_contents($invalid, 'not a pdf');
			$_FILES['pdf'] = array('error' => UPLOAD_ERR_OK, 'tmp_name' => $invalid, 'name' => 'invalid.txt');
		} else {
			$fname = (strpos($raw_stage, 'upload_long_filename') === 0) ? str_repeat('a', 600) . '.pdf' : 'reqtest.pdf';
			$_FILES['pdf'] = array('error' => UPLOAD_ERR_OK, 'tmp_name' => $fixture, 'name' => $fname);
		}
		$_POST['soi_extract_method'] = ($raw_stage === 'upload_invalid_method' ? 'bogus' : (strpos($raw_stage, 'upload_error') === 0 ? 'xml' : 'auto'));
		$_POST['soi_institut'] = ($raw_stage === 'upload_no_institut' ? '' : 1);
		$_POST['soi_studiengang_mode'] = ($raw_stage === 'upload_existing_noajax' ? 'existing' : (in_array($raw_stage, array('upload_preview_noajax','upload_no_institut'), true) ? 'auto' : 'new'));
		$_POST['new_studiengang_name'] = 'ReqSoiStudiengang';
		if ($raw_stage === 'upload_existing_noajax') $_POST['soi_studiengang_id'] = 1;
		if ($raw_stage === 'upload_no_studiengang') {
			$_POST['soi_studiengang_mode'] = 'existing';
			$_POST['soi_studiengang_id'] = '';
		}
		$auto_commit = !in_array($raw_stage, array('upload_preview','upload_preview_noajax','upload_existing_noajax','upload_no_institut','upload_no_studiengang'), true);
		if ($auto_commit) $_POST['auto_commit'] = 1;
		else unset($_POST['auto_commit']);
		$_POST['create_pruefungsnummern'] = 1;
		$vvz_import_fake_mode = (strpos($raw_stage, 'upload_error') === 0 ? 'xml_single' : 'normal');
	}
	$existing_stages = array('detail','detail_bad','download','download_bad','download_legacy','analyze','analyze_bad','analyze_cached','analyze_cached_nocount','debug_text','cross_validate','cross_validate_bad','cross_validate_tmpfail','preview','preview_nosession','commit','commit_bad','commit_v2','commit_v2_array','commit_v2_newstg','commit_v2_nostg','commit_v2_bad','commit_v2_bare','commit_v2_badmodules','page_image','page_image_small','page_image_large','page_image_missing','page_image_fail');
	if (in_array($raw_stage, $existing_stages, true)) {
		$real_stage = $raw_stage;
		if (strpos($raw_stage, 'download_') === 0) $real_stage = 'download';
		if (strpos($raw_stage, 'analyze_') === 0) $real_stage = 'analyze';
		if (strpos($raw_stage, 'cross_validate_') === 0) $real_stage = 'cross_validate';
		if (strpos($raw_stage, 'commit_v2') === 0) $real_stage = 'commit_v2';
		if (strpos($raw_stage, 'page_image_') === 0) $real_stage = 'page_image';
		if ($raw_stage === 'commit_bad') $real_stage = 'commit';
		if ($raw_stage === 'detail_bad') $real_stage = 'detail';
		if ($raw_stage === 'preview_nosession') $real_stage = 'preview';
		$_GET['stage'] = $real_stage;
		$bad_id = in_array($raw_stage, array('detail_bad','download_bad','analyze_bad','cross_validate_bad','commit_bad','commit_v2_bad','page_image_missing'), true);
		$import_id = 0;
		if (!$bad_id) {
			$import_id = get_single_row_from_query("select id from studienordnung_import where filename = 'page-test.pdf' limit 1");
		}
		if (!$bad_id && !$import_id) {
			$fixture = __DIR__ . '/fixtures/12_06soBA1228.08.2023.pdf';
			if (!is_file($fixture)) $fixture = __DIR__ . '/fixtures/03_06soBA128.08.2023.pdf';
			$pdf_bin = is_file($fixture) ? file_get_contents($fixture) : '%PDF-1.4';
			$pdf_b64 = base64_encode($pdf_bin);
			$import_notes = null;
			if (in_array($raw_stage, array('preview','commit','commit_v2','commit_v2_array','commit_v2_newstg','commit_v2_nostg'), true)) {
				$import_notes = json_encode(array('modules' => array(), 'anlage2' => array(array('modulnummer' => 'REQ-M0', 'name' => 'Alt Modul', 'lp' => 5, 'semester' => array())), 'cover' => array('degree' => 'Bachelor', 'program' => 'Teststudiengang'), 'method' => 'auto', 'page_count' => 1));
			} else if (in_array($raw_stage, array('analyze_cached'), true)) {
				$import_notes = json_encode(array('modules' => array(array('modulnummer' => 'CACHE-1', 'name' => 'Cached', 'lp' => 5, 'semester' => array())), 'anlage2' => array(), 'cover' => array('degree' => 'Bachelor', 'program' => 'Test'), 'method' => 'auto', 'page_count' => 3));
			} else if (in_array($raw_stage, array('analyze_cached_nocount'), true)) {
				$import_notes = json_encode(array('modules' => array(array('modulnummer' => 'CACHE-2', 'name' => 'Cached2', 'lp' => 5, 'semester' => array())), 'anlage2' => array(), 'cover' => array('degree' => 'Bachelor', 'program' => 'Test'), 'method' => 'auto'));
			}
			rquery('INSERT INTO `studienordnung_import` (`studiengang_id`, `filename`, `pdf_sha256`, `pdf_size`, `pdf_data`, `degree`, `program_name`, `modules_found`, `imported_by_user_id`, `notes`, `raw_text`) VALUES (1, "page-test.pdf", ' . esc(hash('sha256', $pdf_bin)) . ', ' . strlen($pdf_bin) . ', ' . esc($pdf_b64) . ', "Bachelor", "Teststudiengang", 0, 1, ' . ($import_notes === null ? 'NULL' : esc($import_notes)) . ', ' . ($raw_stage === 'analyze_cached_nocount' ? esc("Page1\fPage2") : 'NULL') . ')');
			$import_id = mysqli_insert_id($GLOBALS['dbh']);
		}
		if ($raw_stage === 'download_legacy') {
			rquery('INSERT INTO `studienordnung_import` (`studiengang_id`, `filename`, `pdf_sha256`, `pdf_size`, `pdf_data`, `degree`, `program_name`, `modules_found`, `imported_by_user_id`) VALUES (1, "legacy.pdf", "legacyhash", 4, "legacy-pdf-data", "Bachelor", "Legacy", 0, 1)');
			$import_id = mysqli_insert_id($GLOBALS['dbh']);
		}
		$_GET['id'] = $bad_id ? 999999 : (int)$import_id;
		if ($raw_stage === 'commit' || $raw_stage === 'commit_bad' || strpos($raw_stage, 'commit_v2') === 0) {
			$_POST['import_id'] = (int)$import_id;
			$_POST['soi_import_id'] = (int)$import_id;
			$_POST['create_pruefungsnummern'] = 1;
			$_POST['soi_create_pruefungsnummern'] = 1;
			$commit_modules = array(
				array('include' => 1, 'modulnummer' => 'REQ-M1', 'name' => 'Req Modul 1', 'lp' => 5, 'sws' => '2', 'sws_total' => 2, 'dauer_semester' => 1, 'pruefungstypen' => array('Klausur')),
				array('include' => 1, 'modulnummer' => 'REQ-M2', 'name' => 'Req Modul 2', 'lp' => 5, 'sws' => '2', 'sws_total' => 2, 'dauer_semester' => 1, 'pruefungstypen_str' => 'Klausur, Referat'),
				array('include' => 1, 'modulnummer' => 'TEST-BA-F-1B', 'name' => 'Basismodul Germanistik', 'lp' => 5, 'sws' => '2', 'sws_total' => 2, 'dauer_semester' => 1, 'pruefungstypen' => array('Klausur')),
				array('include' => 1, 'modulnummer' => 'TEST-BA-F-2A', 'name' => 'Aufbaumodul Germanistik', 'lp' => 5, 'sws' => '2', 'sws_total' => 2, 'dauer_semester' => 1, 'pruefungstypen' => array('Klausur'))
			);
			if ($raw_stage === 'commit') {
				$_POST['modules'] = $commit_modules;
			}
			if (strpos($raw_stage, 'commit_v2') === 0) {
				if ($raw_stage === 'commit_v2_array') {
					$_POST['soi_modules_v2'] = $commit_modules;
					$_POST['soi_anlage2_v2'] = array(array('include' => 1, 'modulnummer' => 'REQ-M1', 'name' => 'Req Modul 1', 'lp' => 5, 'semester' => array()));
				} else {
					$v2_modules = $commit_modules;
					$v2_modules[] = array('include' => 1, 'modulnummer' => 'BAD-NO-NAME', 'name' => '', 'lp' => 5);
					$_POST['soi_modules_v2'] = json_encode($v2_modules);
					$_POST['soi_anlage2_v2'] = json_encode(array(array('include' => 1, 'modulnummer' => 'REQ-M2', 'name' => 'Req Modul 2', 'lp' => 5, 'semester' => array(array('semester' => 1, 'sws' => array('2'), 'pl_count' => 1)))));
				}
				if ($raw_stage === 'commit_v2_badmodules') {
					$_POST['soi_modules_v2'] = 123;
				}
				if ($raw_stage === 'commit_v2_newstg') {
					rquery('UPDATE `studienordnung_import` SET `studiengang_id` = NULL WHERE `id` = ' . esc($import_id));
					$_POST['soi_new_studiengang_name'] = 'NeuSoiStg';
				}
				if ($raw_stage === 'commit_v2_nostg') {
					rquery('UPDATE `studienordnung_import` SET `studiengang_id` = NULL WHERE `id` = ' . esc($import_id));
				}
			}
		}
		if ($raw_stage === 'preview') {
			$_SESSION['soi_preview'] = array(
				'import_id' => (int)$import_id,
				'filename' => 'page-test.pdf',
				'program' => 'Teststudiengang',
				'degree' => 'Bachelor',
				'studiengang_id' => 1,
				'create_pruefungsnummern' => 1,
				'reuse' => 0,
				'modules' => array(array('include' => 1, 'modulnummer' => 'REQ-M1', 'name' => 'Req Modul 1', 'lp' => 5, 'sws_total' => 2, 'dauer_semester' => 1, 'pruefungstypen' => array('Klausur'))),
				'anlage2' => array(array('modulnummer' => 'REQ-M1', 'name' => 'Req Modul 1', 'lp' => 5, 'semester' => array(array('semester' => 1, 'sws' => array('2'), 'pl_count' => 1)))),
				'raw_text_excerpt' => 'Test',
			);
		}
		if (in_array($raw_stage, array('page_image','page_image_small','page_image_large','page_image_fail'), true)) {
			$_GET['pdf_page'] = 1;
			if ($raw_stage === 'page_image_small') $_GET['size'] = 'small';
			else if ($raw_stage === 'page_image_large') $_GET['size'] = 'large';
			else $_GET['size'] = 'medium';
			$vvz_import_fake_mode = ($raw_stage === 'page_image_fail' ? 'no_png' : 'normal');
		}
		if (in_array($raw_stage, array('upload','upload_preview','upload_auto_noajax','upload_preview_noajax','upload_existing_noajax','upload_no_institut','upload_no_studiengang','upload_invalid_method','upload_error_ajax','upload_error_noajax','analyze','cross_validate','debug_text'), true)) {
			if ($vvz_import_fake_mode === '') $vvz_import_fake_mode = 'normal';
		}
	}
	if ($raw_stage === 'bogus') {
		$_GET['stage'] = 'bogus';
	}
	if ($raw_stage === 'list_rows') {
		$_GET['stage'] = 'list';
		$fixture = __DIR__ . '/fixtures/12_06soBA1228.08.2023.pdf';
		if (!is_file($fixture)) $fixture = __DIR__ . '/fixtures/03_06soBA128.08.2023.pdf';
		$pdf_bin = is_file($fixture) ? file_get_contents($fixture) : '%PDF-1.4';
		rquery('INSERT INTO `studienordnung_import` (`studiengang_id`, `filename`, `pdf_sha256`, `pdf_size`, `pdf_data`, `degree`, `program_name`, `modules_found`, `modules_imported`, `pruefungsnummern_imported`, `imported_by_user_id`) VALUES (1, "list-test.pdf", ' . esc(hash('sha256', $pdf_bin)) . ', ' . strlen($pdf_bin) . ', ' . esc(base64_encode($pdf_bin)) . ', "Bachelor", "Listenstudiengang", 2, 1, 1, 1)');
	}
};

$vvz_import_setup_fake_tools = function(string $mode) use (&$vvz_import_fake_tools) {
	if ($vvz_import_fake_tools !== null) return;
	$dir = sys_get_temp_dir() . '/vvz-page-fake-' . getmypid() . '-' . mt_rand();
	@mkdir($dir, 0777, true);
	$vvz_import_fake_tools = $dir;
	$layout_text = "Studienordnung für den Bachelorstudiengang Testfach\n"
		. "Allgemeine Bestimmungen zur Prüfungsordnung und zum Studienverlauf. " . str_repeat("Hinweis zum Studium und zu Leistungspunkten. ", 30) . "\n"
		. "Anlage 1:\nModulbeschreibungen\n"
		. "1. Module des Kernbereichs\n"
		. "TEST-BA-F-1B          Basismodul Germanistik               Prof. Dr. A\n"
		. " Leistungspunkte und Noten   5 Leistungspunkte\n"
		. " Dauer des Moduls  2 Semester\n"
		. " Lehr- und Lernformen  2 SWS\n"
		. " Voraussetzungen für die Vergabe von Leistungspunkten  Klausur\n"
		. " Verwendbarkeit  Pflichtmodul\n"
		. "TEST-BA-F-2A          Aufbaumodul Germanistik              Prof. Dr. B\n"
		. " Leistungspunkte und Noten   5 Leistungspunkte\n"
		. " Verwendbarkeit  Pflichtmodul\n"
		. "Anlage 2:\nStudienablaufplan\n"
		. "Modulnummer Modulname\n"
		. "TEST-BA-F-1B  Basismodul Germanistik  1/0/0/2  2 PL  5\n"
		. "TEST-BA-F-2A  Aufbaumodul Germanistik  1/0/0/2  1 PL  5\n"
		. str_repeat("Kommentar zum Studienablaufplan und zu Modulen. ", 20) . "\n";
	$layout_esc = var_export($layout_text, true);
	file_put_contents($dir . '/pdfinfo', "#!/bin/sh\nprintf 'Pages: 2\\n'\n");
	file_put_contents($dir . '/pdftotext', "#!/bin/sh\ncase \"\$*\" in\n  *-bbox-layout*) printf '<page width=\"600\" height=\"800\"></page>\\n' ;;\n  *) printf %s " . escapeshellarg($layout_esc) . " | php -r 'echo " . var_export($layout_text, true) . ";' ;;\nesac\n");
	file_put_contents($dir . '/pdftotext', "#!/bin/sh\nif [ \"\$1\" = \"-bbox-layout\" ]; then\n  printf '<page width=\"600\" height=\"800\"></page>\\n'\nelse\n  cat <<'VVZEOF'\n" . $layout_text . "VVZEOF\nfi\n");
	if ($mode === 'xml_single') {
		file_put_contents($dir . '/pdftohtml', "#!/bin/sh\nfor last in \"\$@\"; do :; done\nprintf '<page number=\"1\"><text top=\"1\" left=\"2\" width=\"3\" height=\"4\" font=\"A\">Text</text></page>' > \"\$last\"\n");
	} else {
		file_put_contents($dir . '/pdftohtml', "#!/bin/sh\nexit 0\n");
	}
	if ($mode === 'no_png') {
		file_put_contents($dir . '/pdftoppm', "#!/bin/sh\nexit 0\n");
	} else {
		file_put_contents($dir . '/pdftoppm', "#!/bin/sh\nfor last in \"\$@\"; do :; done\nprintf '\\211PNG\\r\\n\\032\\nFAKEPNG' > \"\${last}-001.png\"\n");
	}
	chmod($dir . '/pdfinfo', 0755);
	chmod($dir . '/pdftotext', 0755);
	chmod($dir . '/pdftohtml', 0755);
	chmod($dir . '/pdftoppm', 0755);
	putenv('PATH=' . $dir . ':' . getenv('PATH'));
	register_shutdown_function(function () use ($dir) {
		foreach (array('pdfinfo','pdftotext','pdftohtml','pdftoppm') as $f) @unlink($dir . '/' . $f);
		@rmdir($dir);
	});
};

$vvz_import_variant_setup($variant, $page_file);
if ($vvz_import_fake_mode !== '') {
	$vvz_import_setup_fake_tools($vvz_import_fake_mode);
}

$_COOKIE = array(
	'absolviertepruefungsleistungen' => '[]',
	'geplante_pruefungsleistungen' => '[]',
);
$_SERVER['SCRIPT_NAME'] = '/admin';
$_SERVER['PHP_SELF'] = '/admin';
$_SERVER['REQUEST_URI'] = '/admin?page=' . (int) $GLOBALS['this_page_number'];
$_SERVER['QUERY_STRING'] = 'page=' . (int) $GLOBALS['this_page_number'];
$_SERVER['HTTP_HOST'] = 'localhost';
$_SERVER['SERVER_NAME'] = 'localhost';
$_SERVER['REMOTE_ADDR'] = '127.0.0.1';
$_SERVER['REQUEST_METHOD'] = 'GET';

if ($page_file === 'useragents.php') {
	rquery('CREATE TEMPORARY TABLE IF NOT EXISTS `ua_overview` (`browser_name` varchar(100), `browser_version` varchar(50), `os_name` varchar(100), `os_version` varchar(50), `c` int, `year` int, `month` int, `day` int)');
	rquery('INSERT INTO `ua_overview` (`browser_name`, `browser_version`, `os_name`, `os_version`, `c`, `year`, `month`, `day`) VALUES ("Firefox", "120", "Linux", "6", 5, 2026, 10, 31)');
}
if ($page_file === 'api.php') {
	rquery('INSERT IGNORE INTO `api_auth_codes` (`id`, `auth_code`, `email`, `ansprechpartner`, `grund`, `user_id`) VALUES (1, "reqtestcode", "req@example.org", "Req", "ReqGrund", 1)');
	rquery('INSERT IGNORE INTO `api_log` (`auth_code_id`, `time`, `parameter`, `ip`, `api_error_code_id`) VALUES (1, now(), "req=1", "127.0.0.1", NULL)');
	$_GET['id'] = 'reqtestcode';
}
if ($page_file === 'neuerdozent.php') {
	rquery('INSERT IGNORE INTO `institut` (`name`, `start_nr`) VALUES ("ReqTest-Institut-2", 2)');
}
if ($page_file === 'right_issues.php') {
	rquery('INSERT IGNORE INTO `right_issues` (`function`, `user_id`, `date`) VALUES ("ReqTestFunction", 1, now())');
	rquery('INSERT IGNORE INTO `right_issues_pages` (`user_id`, `page_id`, `date`) VALUES (1, 1, now())');
}
if ($page_file === 'pruefungsaemter.php') {
	rquery('INSERT IGNORE INTO `pruefungsamt` (`id`, `name`) VALUES (1, "ReqTest-Pruefungsamt")');
	rquery('INSERT IGNORE INTO `pruefungsamt_nach_studiengang` (`pruefungsamt_id`, `studiengang_id`) VALUES (1, 1)');
}
if ($page_file === 'superdozent.php') {
	rquery('INSERT IGNORE INTO `role` (`id`, `name`, `beschreibung`) VALUES (4, "Superdozent", "ReqTest")');
	rquery('INSERT IGNORE INTO `users` (`id`, `username`, `password_sha256`, `salt`, `dozent_id`, `institut_id`, `accepted_public_data`) VALUES (2, "ReqSuper", "", "req", 1, 1, "0")');
	rquery('INSERT IGNORE INTO `role_to_user` (`role_id`, `user_id`) VALUES (4, 2)');
	rquery('INSERT IGNORE INTO `superdozent` (`user_id`, `dozent_id`) VALUES (2, 1)');
}
if ($page_file === 'rechnungen.php') {
	$vvz_kunde_id = get_kunde_id_by_db_name($GLOBALS['dbname']);
	if ($vvz_kunde_id) {
		rquery('INSERT IGNORE INTO vvz_global.rechnungen (`kunde_id`, `plan_id`, `monat`, `jahr`, `rabatt`, `spezialpreis`) VALUES (' . esc($vvz_kunde_id) . ', 1, 1, 2099, 0, 0)');
	}
}

/* Additional targeted data variants for coverage of empty/edge branches. */
if($variant !== '' && strpos($variant, 'cov') === 0) {
	$vvz_cov_institute_id = function($name) {
		rquery('INSERT IGNORE INTO `institut` (`name`, `start_nr`) VALUES ('.esc($name).', '.(900000 + (crc32($name) % 9999)).')');
		return (int) get_single_row_from_query('SELECT id FROM `institut` WHERE `name` = '.esc($name).' LIMIT 1');
	};
	$vvz_cov_no_fk = function($sql) {
		rquery('SET FOREIGN_KEY_CHECKS = 0');
		rquery($sql);
		rquery('SET FOREIGN_KEY_CHECKS = 1');
	};
	if($page_file === 'accounts.php' && $variant === 'cov') {
		$vvz_cov_institute_id('CovInstitut2');
		rquery('UPDATE `users` SET `enabled` = "0" WHERE `id` = 1');
	} else if(in_array($page_file, array('aktuelles_semester_setzen.php','delete_old_data.php'), true) && $variant === 'cov') {
		rquery("INSERT IGNORE INTO `semester` (`jahr`,`typ`) VALUES (2099,'Sommersemester')");
		rquery("INSERT IGNORE INTO `semester` (`jahr`,`typ`) VALUES (2000,'Sommersemester')");
		$future_id = (int) get_single_row_from_query("SELECT id FROM semester WHERE jahr=2099 AND typ='Sommersemester' LIMIT 1");
		$past_id = (int) get_single_row_from_query("SELECT id FROM semester WHERE jahr=2000 AND typ='Sommersemester' LIMIT 1");
		$doz_id = (int) get_single_row_from_query('SELECT id FROM dozent ORDER BY id LIMIT 1');
		rquery('INSERT INTO `veranstaltung` (`veranstaltungstyp_id`,`name`,`dozent_id`,`semester_id`,`institut_id`) VALUES (1,"CovFuture",'.esc($doz_id).','.esc($future_id).',1)');
		rquery('INSERT INTO `veranstaltung` (`veranstaltungstyp_id`,`name`,`dozent_id`,`semester_id`,`institut_id`) VALUES (1,"CovPast",'.esc($doz_id).','.esc($past_id).',1)');
	} else if(in_array($page_file, array('aktuelles_semester_setzen.php','delete_old_data.php'), true) && $variant === 'cov_empty') {
		$vvz_cov_no_fk('DELETE FROM `veranstaltung`');
	} else if($page_file === 'apache_restarts.php' && $variant === 'cov') {
		rquery("INSERT INTO `apache_restarts` (`t`,`reason`,`stdout`,`stderr`,`exit_code`,`success`) VALUES (NOW(),'cov reason','out','err',0,'1'),(NOW(),'cov2','out2','err2',1,'0')");
	} else if($page_file === 'api.php' && $variant === 'cov') {
		rquery('DELETE FROM `api_log`');
		rquery('DELETE FROM `api_auth_codes`');
		rquery('INSERT INTO `api_auth_codes` (`id`,`auth_code`,`email`,`ansprechpartner`,`grund`,`user_id`,`last_access`) VALUES (1,"covcode","cov@example.org","Cov","CovGrund",1,NOW())');
		rquery('INSERT IGNORE INTO `api_error_code` (`id`,`name`) VALUES (1,"CovErr")');
		rquery("INSERT INTO `api_log` (`auth_code_id`,`time`,`parameter`,`ip`,`api_error_code_id`) VALUES (1,NOW(),'covparam',UNHEX('00000000000000000000000000000000'),1)");
		$_GET['id'] = 'covcode';
	} else if($page_file === 'dozenten.php' && $variant === 'cov') {
		$sem = (int)($GLOBALS['this_semester_id'][0] ?? get_current_semester_id());
		$doz_id = (int) get_single_row_from_query('SELECT id FROM dozent ORDER BY id LIMIT 1');
		$pn_id = (int) get_single_row_from_query('SELECT id FROM pruefungsnummer ORDER BY id LIMIT 1');
		rquery('INSERT INTO `veranstaltung` (`veranstaltungstyp_id`,`name`,`dozent_id`,`semester_id`,`institut_id`) VALUES (1,"CovDozVer",'.esc($doz_id).','.esc($sem).',1)');
		$ver_id = (int) mysqli_insert_id($GLOBALS['dbh']);
		rquery('INSERT INTO `pruefung` (`veranstaltung_id`,`pruefungsnummer_id`,`date`,`raum_id`) VALUES ('.esc($ver_id).','.esc($pn_id).',CURDATE(),NULL)');
	} else if(in_array($page_file, array('export_dozent_pruefungsnummern.php','export_pruefungsnummern_dozent.php','pruefungsleistungen_export.php','pruefungsleistungen_export_2.php','pruefungsaemter.php'), true) && $variant === 'cov_no_institute') {
		$vvz_cov_no_fk('DELETE FROM `institut`');
		set_error_handler(function($severity, $message, $file, $line) {
			if(stripos($message, 'array offset') !== false || stripos($message, 'Undefined array key') !== false || stripos($message, 'Undefined variable') !== false) {
				throw new \ErrorException($message, 0, $severity, $file, $line);
			}
			return false;
		});
	} else if($page_file === 'import.php' && $variant === 'cov') {
		$GLOBALS['import_table'] = '<b>CovImportTable</b>';
	} else if($page_file === 'import.php' && $variant === 'cov_x11') {
		rquery('INSERT INTO `config` (`name`,`setting`,`default_value`,`description`,`category`) VALUES ("x11_debugging_mode","1","0","Cov","Debug") ON DUPLICATE KEY UPDATE setting="1"');
		$GLOBALS['settings_cache'] = array();
	} else if($page_file === 'mails.php' && $variant === 'cov') {
		rquery('CREATE TEMPORARY TABLE IF NOT EXISTS `emails` (`id` int unsigned NOT NULL AUTO_INCREMENT PRIMARY KEY, `predecessor_id` int unsigned DEFAULT NULL, `name` varchar(200), `time` datetime, `subject` varchar(255), `message` text, `sent` int DEFAULT 0)');
		rquery("INSERT INTO `emails` (`predecessor_id`,`name`,`time`,`subject`,`message`,`sent`) VALUES (NULL,'CovMail',NOW(),'Sub','Msg',0)");
		$_GET['unreplied'] = '1';
	} else if($page_file === 'modul.php' && $variant === 'cov_empty') {
		$vvz_cov_no_fk('DELETE FROM `studiengang`');
	} else if($page_file === 'modul_nach_semester.php' && $variant === 'cov') {
		$studiengaenge = array(1);
		$stg_id = (int) get_single_row_from_query('SELECT id FROM studiengang ORDER BY id LIMIT 1');
		$mod_id = (int) get_single_row_from_query('SELECT id FROM modul WHERE studiengang_id = '.esc($stg_id).' LIMIT 1');
		if(!$mod_id) $mod_id = (int) get_single_row_from_query('SELECT id FROM modul ORDER BY id LIMIT 1');
		rquery('INSERT IGNORE INTO `modul_nach_semester` (`modul_id`,`semester`) VALUES ('.esc($mod_id).',40)');
		$_GET['studiengang'] = $stg_id;
	} else if($page_file === 'modul_nach_semester.php' && $variant === 'cov_empty') {
		rquery('INSERT INTO `studiengang` (`name`,`institut_id`,`studienordnung`,`order_key`) VALUES ("CovEmptyStg",1,"",999998)');
		$stg_id = (int) mysqli_insert_id($GLOBALS['dbh']);
		$_GET['studiengang'] = $stg_id;
	} else if($page_file === 'module_ohne_pls.php' && $variant === 'cov_empty') {
		$vvz_cov_no_fk('DELETE FROM `modul`');
	} else if($page_file === 'neuerdozent.php' && $variant === 'cov') {
		rquery('DELETE FROM `institut` WHERE `name` = "ReqTest-Institut-2"');
		$institute = array(1 => array(0 => 1));
	} else if($page_file === 'newpage.php' && $variant === 'cov_empty_pages') {
		$key = 'get_page_id_by_filename(newpage.php)';
		$GLOBALS['memoize'][$key] = (int)$GLOBALS['this_page_number'];
		$vvz_cov_no_fk('DELETE FROM `page`');
	} else if($page_file === 'pl_pro_semester.php' && $variant === 'cov_empty') {
		$vvz_cov_no_fk('DELETE FROM `pruefungsnummer`');
		$vvz_cov_no_fk('DELETE FROM `modul`');
	} else if($page_file === 'pruefungsaemter.php' && $variant === 'cov_no_pa') {
		$vvz_cov_no_fk('DELETE FROM `pruefungsamt`');
	} else if($page_file === 'pruefungsnummern.php' && $variant === 'cov') {
		unset($GLOBALS['user_institut_id']);
		unset($_GET['institut']);
	} else if($page_file === 'pruefungsnummern.php' && $variant === 'cov2') {
		$vvz_cov_institute_id('CovInstitut2');
		$_GET['institut'] = 1;
	} else if($page_file === 'pruefungsnummern.php' && $variant === 'cov_no_modules') {
		$vvz_cov_no_fk('DELETE FROM `modul`');
		$_GET['institut'] = 1;
	} else if($page_file === 'pruefungsnummern.php' && $variant === 'cov_no_stg') {
		$id2 = $vvz_cov_institute_id('CovInstitut3');
		$_GET['institut'] = $id2;
	} else if($page_file === 'pruefungsnummern.php' && $variant === 'cov_no_institute') {
		$vvz_cov_no_fk('DELETE FROM `institut`');
		unset($GLOBALS['user_institut_id']);
		unset($_GET['institut']);
	} else if($page_file === 'raumplanung.php' && $variant === 'cov') {
		$_GET['institut'] = 'abc';
	} else if($page_file === 'raumplanung.php' && $variant === 'cov2') {
		$vvz_cov_institute_id('CovInstitut2');
	} else if($page_file === 'raumplanung.php' && $variant === 'cov_nonadmin') {
		$GLOBALS['user_role_id'] = 2;
		$GLOBALS['user_role_cache'] = array();
		$pid = (int) get_page_id_by_filename('raumplanung.php');
		rquery('INSERT IGNORE INTO `role_to_page` (`role_id`,`page_id`) VALUES (2,'.esc($pid).')');
	} else if($page_file === 'raumplanung.php' && $variant === 'cov_empty') {
		$vvz_cov_no_fk('DELETE FROM `veranstaltung`');
	} else if($page_file === 'right_issues.php' && $variant === 'cov_empty') {
		$vvz_cov_no_fk('DELETE FROM `right_issues`');
		$vvz_cov_no_fk('DELETE FROM `right_issues_pages`');
		$_POST['id'] = 1;
	} else if($page_file === 'settings.php' && $variant === 'cov') {
		rquery('INSERT INTO `config` (`name`,`setting`,`default_value`,`description`,`category`) VALUES ("cov_color","1","0","Cov Farbe","CovCat") ON DUPLICATE KEY UPDATE setting="1"');
		$GLOBALS['settings_cache'] = array();
	} else if($page_file === 'settings.php' && $variant === 'cov_x11') {
		rquery('INSERT INTO `config` (`name`,`setting`,`default_value`,`description`,`category`) VALUES ("x11_debugging_mode","1","0","Cov","Debug") ON DUPLICATE KEY UPDATE setting="1"');
		$GLOBALS['settings_cache'] = array();
	} else if($page_file === 'studiengang.php' && $variant === 'cov2') {
		$vvz_cov_institute_id('CovInstitut2');
	} else if($page_file === 'studiengang.php' && $variant === 'cov_no_institute') {
		$vvz_cov_no_fk('DELETE FROM `institut`');
	} else if($page_file === 'superdozent.php' && $variant === 'cov') {
		$vvz_cov_no_fk('DELETE FROM `superdozent`');
		$vvz_cov_no_fk('DELETE FROM `role_to_user` WHERE `role_id` = 4');
	} else if($page_file === 'veranstaltungen_nach_sperrvermerk.php' && $variant === 'cov_empty') {
		$vvz_cov_no_fk('DELETE FROM `sperrvermerk`');
	} else if($page_file === 'veranstaltungen.php' && strpos($variant, 'cov') === 0) {
		$vvz_cov_set_role = function($role_name) {
			$rid = (int) get_single_row_from_query('SELECT id FROM role WHERE name = '.esc($role_name).' LIMIT 1');
			if(!$rid) return;
			rquery('DELETE FROM role_to_user WHERE user_id = 1');
			rquery('INSERT INTO role_to_user (role_id,user_id) VALUES ('.esc($rid).',1)');
			$GLOBALS['user_role_id'] = $rid;
			$GLOBALS['user_role_cache'] = array();
			$GLOBALS['get_role_id_cache'] = array();
			rquery('INSERT IGNORE INTO role_to_page (role_id,page_id) VALUES ('.esc($rid).','.esc((int)$GLOBALS['this_page_number']).')');
		};
		$sem = (int)($GLOBALS['this_semester_id'][0] ?? get_current_semester_id());
		if($variant === 'cov_no_vt') {
			$vvz_cov_no_fk('DELETE FROM veranstaltungstyp');
		} else if($variant === 'cov_no_institut') {
			unset($GLOBALS['user_institut_id']);
		} else if($variant === 'cov_teacher') {
			$vvz_cov_set_role('Dozent, Raumplanung');
			rquery('INSERT INTO veranstaltung (veranstaltungstyp_id,name,dozent_id,semester_id,institut_id) VALUES (1,"CovTeacherVer",'.esc((int)($GLOBALS['user_dozent_id'] ?? 1)).','.esc($sem).',1)');
		} else if($variant === 'cov_verwalter') {
			$vvz_cov_set_role('Verwalter');
		} else if($variant === 'cov_raumplanung') {
			$vvz_cov_set_role('Raumplanungsverwalter');
			rquery('INSERT IGNORE INTO superdozent (user_id,dozent_id) VALUES (1,1)');
		} else if($variant === 'cov_institut' || $variant === 'cov') {
			$id2 = $vvz_cov_institute_id('CovInstitut2');
			if($variant === 'cov_institut') $_GET['institut'] = 1;
			$doz_id = (int) get_single_row_from_query('SELECT id FROM dozent ORDER BY id LIMIT 1');
			$pn_id = (int) get_single_row_from_query('SELECT id FROM pruefungsnummer ORDER BY id LIMIT 1');
			rquery('INSERT INTO veranstaltung (veranstaltungstyp_id,name,dozent_id,semester_id,institut_id) VALUES (1,"CovNoMeta",'.esc($doz_id).','.esc($sem).',1)');
			$vnew = (int)mysqli_insert_id($GLOBALS['dbh']);
			if($variant === 'cov') {
				rquery('INSERT IGNORE INTO pruefung (veranstaltung_id,pruefungsnummer_id,date,raum_id) VALUES (1,'.esc($pn_id).',CURDATE(),NULL)');
			}
		}
	} else if($page_file === 'veranstaltung.php' && strpos($variant, 'cov') === 0) {
		$vvz_cov_set_role = function($role_name) {
			$rid = (int) get_single_row_from_query('SELECT id FROM role WHERE name = '.esc($role_name).' LIMIT 1');
			if(!$rid) return;
			rquery('DELETE FROM role_to_user WHERE user_id = 1');
			rquery('INSERT INTO role_to_user (role_id,user_id) VALUES ('.esc($rid).',1)');
			$GLOBALS['user_role_id'] = $rid;
			$GLOBALS['user_role_cache'] = array();
			$GLOBALS['get_role_id_cache'] = array();
			rquery('INSERT IGNORE INTO role_to_page (role_id,page_id) VALUES ('.esc($rid).','.esc((int)$GLOBALS['this_page_number']).')');
		};
		$sem = (int)($GLOBALS['this_semester_id'][0] ?? get_current_semester_id());
		$inst_id = (int) get_single_row_from_query('SELECT id FROM institut ORDER BY id LIMIT 1');
		$doz_id = (int) get_single_row_from_query('SELECT id FROM dozent ORDER BY id LIMIT 1');
		if($variant === 'cov_id_invalid') {
			$_GET['id'] = 999999;
		} else if($variant === 'cov_verwalter') {
			$vvz_cov_set_role('Verwalter');
			$other_doz = (int) get_single_row_from_query('SELECT id FROM dozent WHERE id <> 1 ORDER BY id LIMIT 1');
			if($other_doz) rquery('UPDATE veranstaltung SET dozent_id = '.esc($other_doz).' WHERE id = 1');
			$_GET['id'] = 1;
		} else if($variant === 'cov_other_semester') {
			rquery("INSERT IGNORE INTO semester (jahr,typ) VALUES (2099,'Sommersemester')");
			$sem2 = (int) get_single_row_from_query("SELECT id FROM semester WHERE jahr=2099 AND typ='Sommersemester' LIMIT 1");
			rquery('INSERT INTO veranstaltung (veranstaltungstyp_id,name,dozent_id,semester_id,institut_id) VALUES (1,"CovOtherSem",'.esc($doz_id).','.esc($sem2).','.esc($inst_id).')');
			$_GET['id'] = (int)mysqli_insert_id($GLOBALS['dbh']);
		} else if($variant === 'cov_relations') {
			$_GET['id'] = 1;
			$other_doz = (int) get_single_row_from_query('SELECT id FROM dozent WHERE id <> 1 ORDER BY id LIMIT 1');
			if($other_doz) rquery('UPDATE veranstaltung SET dozent_id = '.esc($other_doz).' WHERE id = 1');
			rquery('INSERT IGNORE INTO veranstaltung_bezuege (id,name) VALUES (1,"CovBezug")');
			rquery('INSERT IGNORE INTO veranstaltung_nach_bezuegetypen (veranstaltung_id,bezuegetyp_id) VALUES (1,1)');
			rquery('INSERT IGNORE INTO praesenztyp (id,name) VALUES (1,"CovPraesenz")');
			rquery('INSERT IGNORE INTO veranstaltung_to_praesenztyp (veranstaltung_id,praesenztyp_id) VALUES (1,1)');
			rquery('INSERT INTO modul (name,studiengang_id,beschreibung,abkuerzung) VALUES ("CovRelModul",1,"b","COVREL")');
			$mid = (int)mysqli_insert_id($GLOBALS['dbh']);
			$pt_id = (int) get_single_row_from_query('SELECT id FROM pruefungstyp ORDER BY id LIMIT 1');
			$ber_id = (int) get_single_row_from_query('SELECT id FROM bereich ORDER BY id LIMIT 1');
			rquery('INSERT IGNORE INTO pruefungsnummer_fach (id,name) VALUES (1,"CovFach")');
			$fach_id = (int) get_single_row_from_query('SELECT id FROM pruefungsnummer_fach ORDER BY id LIMIT 1');
			rquery('INSERT INTO pruefungsnummer (pruefungsnummer,modul_id,pruefungstyp_id,bereich_id,pruefungsnummer_fach_id,modulbezeichnung,zeitraum_id) VALUES ("CovPN",'.esc($mid).','.esc($pt_id).','.esc($ber_id).','.esc($fach_id).',"CovM",NULL)');
			$pn1 = (int)mysqli_insert_id($GLOBALS['dbh']);
			rquery('INSERT IGNORE INTO pruefung (veranstaltung_id,pruefungsnummer_id,date,raum_id) VALUES (1,'.esc($pn1).',CURDATE(),NULL)');
			rquery('INSERT IGNORE INTO pruefungstyp (id,name) VALUES (999001,"-")');
			rquery('INSERT INTO pruefungsnummer (pruefungsnummer,modul_id,pruefungstyp_id,bereich_id,pruefungsnummer_fach_id,modulbezeichnung,zeitraum_id) VALUES ("",'.esc($mid).',999001,NULL,'.esc($fach_id).',NULL,NULL)');
			$pn_str = (int)mysqli_insert_id($GLOBALS['dbh']);
			rquery('INSERT IGNORE INTO pruefung (veranstaltung_id,pruefungsnummer_id,date,raum_id) VALUES (1,'.esc($pn_str).',CURDATE(),NULL)');
			rquery('INSERT INTO pruefungsnummer (pruefungsnummer,modul_id,pruefungstyp_id,bereich_id,pruefungsnummer_fach_id,modulbezeichnung,zeitraum_id) VALUES ("",'.esc($mid).',999001,NULL,NULL,NULL,NULL)');
			$pn_empty = (int)mysqli_insert_id($GLOBALS['dbh']);
			rquery('INSERT IGNORE INTO pruefung (veranstaltung_id,pruefungsnummer_id,date,raum_id) VALUES (1,'.esc($pn_empty).',CURDATE(),NULL)');
			rquery('INSERT INTO modul (name,studiengang_id,beschreibung,abkuerzung) VALUES ("CovEmptyModul",1,"b","COVEMPTY")');
			rquery('INSERT INTO config (name,setting,default_value,description,category) VALUES ("show_empty_modules_in_veranstaltung","1","0","Cov","Cov") ON DUPLICATE KEY UPDATE setting="1"');
			$GLOBALS['settings_cache'] = array();
			rquery('INSERT INTO veranstaltung (veranstaltungstyp_id,name,dozent_id,semester_id,institut_id) VALUES (1,"CovSecond",'.esc($doz_id).','.esc($sem).','.esc($inst_id).')');
		} else if($variant === 'cov_no_stg') {
			$newinst = $vvz_cov_institute_id('CovEmptyInstitut');
			rquery('INSERT INTO veranstaltung (veranstaltungstyp_id,name,dozent_id,semester_id,institut_id) VALUES (1,"CovNoStg",'.esc($doz_id).','.esc($sem).','.esc($newinst).')');
			$_GET['id'] = (int)mysqli_insert_id($GLOBALS['dbh']);
		} else if($variant === 'cov_no_module') {
			$vvz_cov_no_fk('DELETE FROM modul');
			$_GET['id'] = 1;
		}
	} else if($page_file === 'welcome.php' && strpos($variant, 'cov') === 0) {
		$vvz_cov_welcome_role = function($role_name) {
			$rid = (int) get_single_row_from_query('SELECT id FROM role WHERE name = '.esc($role_name).' LIMIT 1');
			if(!$rid) return;
			rquery('DELETE FROM role_to_user WHERE user_id = 1');
			rquery('INSERT INTO role_to_user (role_id,user_id) VALUES ('.esc($rid).',1)');
			$GLOBALS['user_role_id'] = $rid;
			$GLOBALS['user_role_cache'] = array();
			$GLOBALS['get_role_id_cache'] = array();
			rquery('INSERT IGNORE INTO role_to_page (role_id,page_id) VALUES ('.esc($rid).','.esc((int)$GLOBALS['this_page_number']).')');
		};
		$sem = (int)($GLOBALS['this_semester_id'][0] ?? get_current_semester_id());
		if($variant === 'cov_tasks') {
			$doz_id = (int)($GLOBALS['user_dozent_id'] ?? 1);
			rquery('INSERT INTO veranstaltung (veranstaltungstyp_id,name,dozent_id,semester_id,institut_id) VALUES (1,"CovWelcomeTask",'.esc($doz_id).','.esc($sem).',1)');
			$vnew = (int)mysqli_insert_id($GLOBALS['dbh']);
			rquery('INSERT INTO users (username,password_sha256,salt,dozent_id,institut_id,enabled,accepted_public_data) VALUES ("covnorole","x","x",NULL,1,"1","1")');
			rquery('UPDATE veranstaltung SET last_change = NOW() - INTERVAL 30 DAY WHERE id = 1');
			rquery('INSERT IGNORE INTO page (name,file,show_in_navigation,parent,show_in_startpage) VALUES ("CovRaumplanung","raumplanung.php","0",NULL,0)');
			$rp = (int) get_single_row_from_query('SELECT id FROM page WHERE file = "raumplanung.php" LIMIT 1');
			if($rp) rquery('INSERT IGNORE INTO role_to_page (role_id,page_id) VALUES (1,'.esc($rp).')');
		} else if($variant === 'cov_teacher') {
			$vvz_cov_welcome_role('Dozent, Raumplanung');
			$doz_id = (int)($GLOBALS['user_dozent_id'] ?? 1);
			rquery('INSERT INTO veranstaltung (veranstaltungstyp_id,name,dozent_id,semester_id,institut_id) VALUES (1,"CovWelcomeTeacher",'.esc($doz_id).','.esc($sem).',1)');
		} else if($variant === 'cov_no_va_page') {
			rquery('UPDATE veranstaltung SET last_change = NOW() WHERE id = 1');
			rquery('DELETE FROM page WHERE file = "veranstaltung.php"');
		}
	}
}

/* Roll back any modifications when the page exits. The coverage bootstrap
 * writes its data in its own shutdown function; this one only protects the
 * test database. */
register_shutdown_function(function () {
	if (isset($GLOBALS['dbh']) && is_object($GLOBALS['dbh'])) {
		@rquery('rollback');
	}
});

chdir(dirname($page));
if($page_file === 'studienordnung_import.php' && $variant === 'stage:cross_validate_tmpfail') {
	chdir('/tmp/vvz-ro-cv-' . getmypid());
}
ob_start();
$status = 'OK';
try {
	include($page);
} catch (\Throwable $e) {
	$status = 'EXCEPTION: ' . get_class($e) . ': ' . $e->getMessage();
}
$output = ob_get_clean();
if (getenv('VVZ_PAGE_OUTPUT_FILE')) {
	@file_put_contents(getenv('VVZ_PAGE_OUTPUT_FILE'), $output);
}
if (getenv('VVZ_PAGE_DEBUG') === '1') {
	fwrite(STDERR, "PAGE_OUTPUT:\n" . substr($output, 0, 2000) . "\n");
}
fwrite(STDOUT, "PAGE_STATUS: " . $status . "\n");
fwrite(STDOUT, "PAGE_OUTPUT_LENGTH: " . strlen($output) . "\n");
if ($status !== 'OK') {
	fwrite(STDERR, $status . "\n");
}
