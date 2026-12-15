<?php
/*
 * Smoke-test all administration subpages.
 *
 * Each page is executed in its own PHP process by tests/page_runner.php.
 * This exercises the real page code (and lets Xdebug collect line coverage)
 * without one page being able to abort the whole run via exit()/die().
 *
 * Usage:
 *   php tests/run_page_tests.php
 *   XDEBUG_MODE=coverage VVZ_COVERAGE_DIR=/tmp/cov \
 *     php -d auto_prepend_file=tests/coverage/bootstrap.php tests/run_page_tests.php
 */

require_once(__DIR__ . '/cli_guard.php');

$root = realpath(__DIR__ . '/..');
$files = glob($root . '/pages/*.php');
sort($files);

$timeout_seconds = (int) (getenv('VVZ_PAGE_TEST_TIMEOUT') ?: 60);
$ok = 0;
$exceptions = 0;
$failures = 0;

print "Running " . count($files) . " page smoke tests\n";
foreach ($files as $file) {
	$relative = substr($file, strlen($root) + 1);
	$variants = array('default', 'rich');
	$source = file_get_contents($file);
	if ($source !== false && preg_match_all('/get_(?:get|post)\s*\(\s*[\'"]([a-zA-Z0-9_]+)[\'"]/', $source, $matches)) {
		foreach (array_unique($matches[1]) as $key) {
			$variants[] = 'param:' . $key;
		}
	}
	$page_cov_variants = array(
		'accounts.php' => array('cov'),
		'aktuelles_semester_setzen.php' => array('cov', 'cov_empty'),
		'apache_restarts.php' => array('cov'),
		'api.php' => array('cov'),
		'delete_old_data.php' => array('cov', 'cov_empty'),
		'dozenten.php' => array('cov'),
		'export_dozent_pruefungsnummern.php' => array('cov_no_institute'),
		'export_pruefungsnummern_dozent.php' => array('cov_no_institute'),
		'import.php' => array('cov', 'cov_x11'),
		'mails.php' => array('cov'),
		'merges.php' => array('table:page_info', 'table:no_such_table_cov', 'table:---'),
		'modul.php' => array('cov_empty'),
		'modul_nach_semester.php' => array('cov', 'cov_empty'),
		'module_ohne_pls.php' => array('cov_empty'),
		'neuerdozent.php' => array('cov'),
		'newpage.php' => array('cov_empty_pages'),
		'pl_pro_semester.php' => array('cov_empty'),
		'pruefungsaemter.php' => array('cov_no_institute', 'cov_no_pa'),
		'pruefungsleistungen_export.php' => array('cov_no_institute'),
		'pruefungsleistungen_export_2.php' => array('cov_no_institute'),
		'pruefungsnummern.php' => array('cov', 'cov2', 'cov_no_modules', 'cov_no_stg', 'cov_no_institute'),
		'raumplanung.php' => array('cov', 'cov2', 'cov_nonadmin', 'cov_empty'),
		'right_issues.php' => array('cov_empty'),
		'settings.php' => array('cov', 'cov_x11'),
		'studiengang.php' => array('cov2', 'cov_no_institute'),
		'superdozent.php' => array('cov'),
		'veranstaltungen_nach_sperrvermerk.php' => array('cov_empty'),
		'veranstaltungen.php' => array('cov', 'cov_institut', 'cov_no_vt', 'cov_teacher', 'cov_verwalter', 'cov_raumplanung', 'cov_no_institut'),
		'veranstaltung.php' => array('cov_id_invalid', 'cov_verwalter', 'cov_other_semester', 'cov_relations', 'cov_no_stg', 'cov_no_module'),
		'welcome.php' => array('cov_tasks', 'cov_teacher', 'cov_no_va_page'),
	);
	if (isset($page_cov_variants[basename($file)])) {
		$variants = array_merge($variants, $page_cov_variants[basename($file)]);
	}
	if (basename($file) === 'studienordnung_import.php') {
		$variants = array('default', 'rich', 'stage:detail', 'stage:detail_bad', 'stage:download', 'stage:download_bad', 'stage:download_legacy', 'stage:analyze', 'stage:analyze_bad', 'stage:analyze_cached', 'stage:analyze_cached_nocount', 'stage:debug_text', 'stage:cross_validate', 'stage:cross_validate_bad', 'stage:preview', 'stage:preview_nosession', 'stage:commit', 'stage:commit_bad', 'stage:commit_v2', 'stage:commit_v2_array', 'stage:commit_v2_newstg', 'stage:commit_v2_nostg', 'stage:commit_v2_bad', 'stage:commit_v2_bare', 'stage:commit_v2_badmodules', 'stage:bogus', 'stage:upload', 'stage:upload_preview', 'stage:upload_empty', 'stage:upload_invalid', 'stage:upload_noajax_empty', 'stage:upload_noajax_invalid', 'stage:upload_error_ajax', 'stage:upload_error_noajax', 'stage:upload_auto_noajax', 'stage:upload_preview_noajax', 'stage:upload_existing_noajax', 'stage:upload_no_institut', 'stage:upload_no_studiengang', 'stage:upload_invalid_method', 'stage:upload_long_filename_ajax', 'stage:upload_long_filename_noajax', 'stage:cross_validate_tmpfail', 'stage:page_image', 'stage:page_image_small', 'stage:page_image_large', 'stage:page_image_missing', 'stage:page_image_fail', 'stage:list_rows');
	}
	if (basename($file) === 'merges.php') {
		$variants[] = 'table:language';
	}
	foreach ($variants as $variant) {
		$command = 'timeout ' . $timeout_seconds . ' ' . escapeshellarg(PHP_BINARY)
			. ' -d auto_prepend_file=' . escapeshellarg(__DIR__ . '/coverage/bootstrap.php')
			. ' ' . escapeshellarg(__DIR__ . '/page_runner.php')
			. ' ' . escapeshellarg($file) . ' ' . escapeshellarg($variant) . ' 2>&1';
		$lines = array();
		$exit_code = 0;
		exec($command, $lines, $exit_code);

		$status = null;
		foreach ($lines as $line) {
			if (strpos($line, 'PAGE_STATUS: ') === 0) {
				$status = substr($line, strlen('PAGE_STATUS: '));
			}
		}

		$label = $relative . ' [' . $variant . ']';
		if ($exit_code === 124) {
			$failures++;
			print "TIMEOUT  $label\n";
		} else if ($exit_code === 2 || $exit_code === 3 || $exit_code === 255) {
			$failures++;
			$last = count($lines) ? end($lines) : 'no output';
			print "FAILED   $label (exit $exit_code, " . trim($last) . ")\n";
		} else if ($status === 'OK') {
			$ok++;
			print "OK       $label\n";
		} else if ($status !== null && strpos($status, 'EXCEPTION: ') === 0) {
			$exceptions++;
			print "EXCEPTION $label (" . $status . ")\n";
		} else {
			$ok++;
			print "OK       $label (page exited)\n";
		}
	}
}

/* Also execute each page once WITHOUT preloading functions.php, so the
 * page's own include_once('../functions.php') branch is covered. */
foreach($files as $file) {
	$relative = substr($file, strlen($root) + 1);
	$command = 'timeout ' . $timeout_seconds . ' ' . escapeshellarg(PHP_BINARY)
		. ' -d auto_prepend_file=' . escapeshellarg(__DIR__ . '/coverage/bootstrap.php')
		. ' ' . escapeshellarg(__DIR__ . '/direct_page_runner.php')
		. ' ' . escapeshellarg($file) . ' 2>&1';
	$lines = array();
	$exit_code = 0;
	exec($command, $lines, $exit_code);
	$status = null;
	foreach($lines as $line) {
		if(strpos($line, 'DIRECT_PAGE_STATUS: ') === 0) {
			$status = substr($line, strlen('DIRECT_PAGE_STATUS: '));
		}
	}
	$label = $relative . ' [direct]';
	if($exit_code === 124) {
		$failures++;
		print "TIMEOUT  $label\n";
	} else if($exit_code === 2 || $exit_code === 3) {
		$failures++;
		$last = count($lines) ? end($lines) : 'no output';
		print "FAILED   $label (exit $exit_code, " . trim($last) . ")\n";
	} else if($status === 'OK') {
		$ok++;
		print "OK       $label\n";
	} else if($status !== null && strpos($status, 'EXCEPTION: ') === 0) {
		$exceptions++;
		print "EXCEPTION $label ($status)\n";
	} else {
		$ok++;
		print "OK       $label (page exited)\n";
	}
}

/* Execute standalone scenarios (die/exit paths, fresh-db selftest, ...). */
$scenario_files = glob(__DIR__ . '/scenarios/*.php');
sort($scenario_files);
if($scenario_files) {
	print "Running " . count($scenario_files) . " scenario tests\n";
	foreach($scenario_files as $scenario_file) {
		$name = basename($scenario_file, '.php');
		$variants = array('default');
		$scenario_source = file_get_contents($scenario_file);
		if($scenario_source !== false && preg_match_all('/\$variant\s*===?\s*[\'"]([a-zA-Z0-9_]+)[\'"]/', $scenario_source, $vm)) {
			$variants = array_values(array_unique(array_merge($variants, $vm[1])));
		}
		if($scenario_source !== false && preg_match_all('/\$GLOBALS\[\'scenario_variant\'\]\s*===?\s*[\'"]([a-zA-Z0-9_]+)[\'"]/', $scenario_source, $vm2)) {
			$variants = array_values(array_unique(array_merge($variants, $vm2[1])));
		}
		if($scenario_source !== false && preg_match_all('/\bcase\s+[\'"]([a-zA-Z0-9_]+)[\'"]\s*:/', $scenario_source, $vm3)) {
			$variants = array_values(array_unique(array_merge($variants, $vm3[1])));
		}
		foreach($variants as $variant) {
			$command = 'timeout ' . $timeout_seconds . ' ' . escapeshellarg(PHP_BINARY)
				. ' -d auto_prepend_file=' . escapeshellarg(__DIR__ . '/coverage/bootstrap.php')
				. ' ' . escapeshellarg(__DIR__ . '/scenario_runner.php')
				. ' ' . escapeshellarg($name) . ' ' . escapeshellarg($variant) . ' 2>&1';
			$lines = array();
			$exit_code = 0;
			exec($command, $lines, $exit_code);
			$status = null;
			foreach($lines as $line) {
				if(strpos($line, 'SCENARIO_STATUS: ') === 0) {
					$status = substr($line, strlen('SCENARIO_STATUS: '));
				}
			}
			$label = 'scenario:' . $name . ' [' . $variant . ']';
			if($exit_code === 124) {
				$failures++;
				print "TIMEOUT  $label\n";
			} else if($exit_code === 2 || $exit_code === 3) {
				$failures++;
				$last = count($lines) ? end($lines) : 'no output';
				print "FAILED   $label (exit $exit_code, " . trim($last) . ")\n";
			} else if($status === 'OK') {
				$ok++;
				print "OK       $label\n";
			} else if($status !== null && strpos($status, 'EXCEPTION: ') === 0) {
				$exceptions++;
				print "EXCEPTION $label ($status)\n";
			} else {
				$ok++;
				print "OK       $label (exited)\n";
			}
		}
	}
}

print "\n--- Page smoke summary ---\n";
print "OK:         $ok\n";
print "Exceptions: $exceptions\n";
print "Failures:   $failures\n";

if ($failures > 0) {
	exit(1);
}
exit(0);
