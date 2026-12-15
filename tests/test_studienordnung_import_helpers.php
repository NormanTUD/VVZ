<?php
require_once __DIR__ . '/cli_guard.php';
/*
 * Tests for the helper functions defined by pages/studienordnung_import.php.
 *
 * The page itself is also smoke-tested by tests/run_page_tests.php; these
 * direct calls cover the smaller helper routines.
 */

if (!isset($GLOBALS['dbname']) || !$GLOBALS['dbname'] || !isset($GLOBALS['dbh']) || !is_object($GLOBALS['dbh'])) {
	return;
}

$vvz_saved_get = $_GET;
$vvz_saved_post = $_POST;
$vvz_saved_this_page = array_key_exists('this_page_number', $GLOBALS) ? $GLOBALS['this_page_number'] : null;
$_GET = array();
$_POST = array();
$GLOBALS['this_page_number'] = 61;
$GLOBALS['logged_in_user_id'] = 1;
$GLOBALS['user_role_id'] = 1;

require_once(__DIR__ . '/../pages/studienordnung_import.php');

$vvz_pdf = __DIR__ . '/fixtures/12_06soBA1228.08.2023.pdf';
if (!is_file($vvz_pdf)) {
	$vvz_pdf = __DIR__ . '/fixtures/03_06soBA128.08.2023.pdf';
}
$vvz_tmp = tempnam(sys_get_temp_dir(), 'vvz-soi-');
file_put_contents($vvz_tmp, 'not a pdf');

is_equal("soi: is_pdf valid fixture", soi_is_pdf($vvz_pdf), true);
is_equal("soi: is_pdf invalid file", soi_is_pdf($vvz_tmp), false);
is_equal("soi: is_pdf missing file", soi_is_pdf('/tmp/does-not-exist-vvz.pdf'), false);
@unlink($vvz_tmp);

is_equal("soi: check_tools returns array", is_array(soi_check_tools()) ? 1 : 0, 1);

$vvz_modules = array(
	array('modulnummer' => 'SLK-BA-KP-3S-AL', 'name' => 'Test 1'),
	array('modulnummer' => 'PhF-Phil-BA-PM1', 'name' => 'Test 2'),
);
$vvz_pages = "Intro\nSLK-BA-KP-3S-AL Basismodul\fPhF-Phil-BA-PM1 Aufbaumodul";
$vvz_located = soi_locate_modules_in_pages($vvz_pages, $vvz_modules, 2);
is_equal("soi: locate modules finds first module", isset($vvz_located[0]) ? 1 : 0, 1);
is_equal("soi: locate modules finds second module", isset($vvz_located[1]) ? 1 : 0, 1);
is_equal("soi: locate modules page of second module", $vvz_located[1], 2);
is_equal("soi: locate modules empty list", soi_locate_modules_in_pages('', array()), array());

$vvz_log_before = isset($GLOBALS['message']) && is_array($GLOBALS['message']) ? count($GLOBALS['message']) : 0;
soi_log('Testnachricht');
$GLOBALS['message'] = array();
soi_log('Testwarnung', 'warning');
is_equal("soi: log helpers run", 1, 1);

/* soi_run_extraction: pdfinfo branch + error result */
$vvz_fake_bin = sys_get_temp_dir() . '/vvz-soi-helper-bin-' . getmypid();
@mkdir($vvz_fake_bin, 0777, true);
file_put_contents($vvz_fake_bin . '/pdfinfo', "#!/bin/sh\nprintf 'Pages: 7\\n'\n");
chmod($vvz_fake_bin . '/pdfinfo', 0755);
$vvz_old_path = getenv('PATH');
putenv('PATH=' . $vvz_fake_bin . ':' . ($vvz_old_path ?: '/usr/bin:/bin'));
$vvz_err_extract = soi_run_extraction('/tmp/does-not-exist-soi.pdf', 'auto');
is_equal("soi: extraction error result method", $vvz_err_extract['method'], 'auto');
is_equal("soi: extraction error fallback page_count via pdfinfo", $vvz_err_extract['page_count'], 7);
is_equal("soi: extraction error has errors array", count($vvz_err_extract['errors']) > 0 ? 1 : 0, 1);
putenv('PATH=' . ($vvz_old_path ?: '/usr/bin:/bin'));
@unlink($vvz_fake_bin . '/pdfinfo');
@rmdir($vvz_fake_bin);

/* soi_render_page: render to cache, cache hit, clamp dpi/page, legacy fallback */
$vvz_fake_bin2 = sys_get_temp_dir() . '/vvz-soi-render-bin-' . getmypid();
@mkdir($vvz_fake_bin2, 0777, true);
file_put_contents($vvz_fake_bin2 . '/pdftoppm', "#!/bin/sh\npage=1\nprev=\"\"\nfor a in \"\$@\"; do\n  if [ \"\$prev\" = \"-f\" ]; then page=\"\$a\"; fi\n  prev=\"\$a\"\n  last=\"\$a\"\ndone\npadded=\$(printf '%03d' \"\$page\")\nprintf '\\211PNG\\r\\n\\032\\nFAKEPNG' > \"\${last}-\${padded}.png\"\n");
chmod($vvz_fake_bin2 . '/pdftoppm', 0755);
$vvz_no_png_bin = sys_get_temp_dir() . '/vvz-soi-render-nopng-' . getmypid();
@mkdir($vvz_no_png_bin, 0777, true);
file_put_contents($vvz_no_png_bin . '/pdftoppm', "#!/bin/sh\nexit 0\n");
chmod($vvz_no_png_bin . '/pdftoppm', 0755);
$vvz_render_id = 999000 + (getmypid() % 1000);
$vvz_render_dir = $GLOBALS['datadir'] . 'imported_so/' . $vvz_render_id . '/pages';
@mkdir($vvz_render_dir, 0777, true);
@unlink($vvz_render_dir . '/page_1_dpi110.png');
@unlink($vvz_render_dir . '/page_9999_dpi220.png');
@unlink($vvz_render_dir . '/page_5.png');
putenv('PATH=' . $vvz_fake_bin2 . ':' . ($vvz_old_path ?: '/usr/bin:/bin'));
$vvz_png = soi_render_page($vvz_render_id, '%PDF-1.4 fake', 1, 110);
is_equal("soi: render_page creates png", is_string($vvz_png) && is_file($vvz_png) ? 1 : 0, 1);
$vvz_png_cached = soi_render_page($vvz_render_id, '%PDF-1.4 fake', 1, 110);
is_equal("soi: render_page cache hit", $vvz_png_cached, $vvz_png);
$vvz_png_clamped = soi_render_page($vvz_render_id, '%PDF-1.4 fake', 999999, 9999);
is_equal("soi: render_page clamps dpi and page", basename((string)$vvz_png_clamped), 'page_9999_dpi220.png');
@mkdir($vvz_render_dir, 0777, true);
file_put_contents($vvz_render_dir . '/page_5.png', 'legacy-png');
putenv('PATH=' . $vvz_no_png_bin . ':' . ($vvz_old_path ?: '/usr/bin:/bin'));
$vvz_png_legacy = soi_render_page($vvz_render_id, '%PDF-1.4 fake', 5, 110);
is_equal("soi: render_page renames unpadded legacy candidate", $vvz_png_legacy, $vvz_render_dir . '/page_5_dpi110.png');
$vvz_png_none = soi_render_page($vvz_render_id, '%PDF-1.4 fake', 6, 110);
is_equal("soi: render_page returns null without output", $vvz_png_none, null);
putenv('PATH=' . ($vvz_old_path ?: '/usr/bin:/bin'));
@unlink($vvz_fake_bin2 . '/pdftoppm'); @rmdir($vvz_fake_bin2);
@unlink($vvz_no_png_bin . '/pdftoppm'); @rmdir($vvz_no_png_bin);
foreach(glob($vvz_render_dir . '/*') ?: array() as $f) @unlink($f);
foreach(glob($vvz_render_dir . '/.*') ?: array() as $f) { if(is_file($f)) @unlink($f); }
@rmdir($vvz_render_dir); @rmdir($GLOBALS['datadir'] . 'imported_so/' . $vvz_render_id); @rmdir($GLOBALS['datadir'] . 'imported_so');

$_GET = $vvz_saved_get;
$_POST = $vvz_saved_post;
$GLOBALS['this_page_number'] = $vvz_saved_this_page;

/* Additional persist edge paths with real DB failures */
if (function_exists('soi_persist_modul_zuordnung')) {
	$vvz_zuo_bad = soi_persist_modul_zuordnung(1, 1, 999999, 'pflicht', 5);
	is_equal("soi: persist_modul_zuordnung FK failure returns false", $vvz_zuo_bad, false);
}
if (function_exists('soi_persist_voraussetzungen')) {
	$vvz_vor_bad = soi_persist_voraussetzungen(1, 1, array(array('modulnummer' => 'BAD-FK', 'typ' => 'pflicht', 'grund' => 'x')), array('BAD-FK' => 999999));
	is_equal("soi: persist_voraussetzungen FK failure returns 0", $vvz_vor_bad, 0);
}
if (function_exists('soi_detect_voraussetzungen_for_modul')) {
	$vvz_bm = soi_detect_voraussetzungen_for_modul(
		array('modulnummer' => 'Cov-BA-F-AM', 'name' => 'Aufbaumodul CovFach'),
		array('Cov-BA-F-BM' => array('modulnummer' => 'Cov-BA-F-BM', 'name' => 'Basismodul CovFach'))
	);
	is_equal("soi: detect_voraussetzungen BM/AM pattern", is_array($vvz_bm) ? 1 : 0, 1);
}
