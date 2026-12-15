<?php
require_once __DIR__ . '/cli_guard.php';
	if(!isset($GLOBALS['dbname']) || !$GLOBALS['dbname'] || !isset($GLOBALS['dbh']) || !is_object($GLOBALS['dbh'])) {
		return;
	}

	require_once(dirname(__DIR__).'/usability_helpers.php');
	include_once(dirname(__DIR__).'/startseite_functions.php');

	$saved_globals = array();
	foreach(array('this_institut', 'this_semester', 'memoize', 'get_modul_name_cache', 'logged_in_user_id', 'metadata_shown') as $global_name) {
		$saved_globals[$global_name] = array_key_exists($global_name, $GLOBALS) ? $GLOBALS[$global_name] : null;
	}
	$saved_get = $_GET;
	$saved_post = $_POST;

	$_GET = array();
	$_POST = array();
	$GLOBALS['memoize'] = array();

	start_transaction();

	$institut_id = get_single_row_from_query('select id from institut order by id limit 1');
	if(!$institut_id) {
		rquery('insert into institut (name, start_nr) values ("Usability Institut", 1)');
		$institut_id = mysqli_insert_id($GLOBALS['dbh']);
	}

	$semester_id = get_current_semester_id();
	if(!$semester_id) {
		rquery('insert into semester (jahr, typ, `default`) values (2099, "Sommersemester", "1")');
		$semester_id = mysqli_insert_id($GLOBALS['dbh']);
	}

	$GLOBALS['this_institut'] = $institut_id;
	$GLOBALS['this_semester'] = array($semester_id, 'Sommersemester', 2099);

	$_GET = array('studiengang' => 'alle', 'institut' => $institut_id, 'vltitel' => 'Logik', 'wochentag' => 'Mo');
	ob_start();
	show_filter();
	$filter_html = ob_get_clean();
	is_equal('usability: active filter panel is open', strpos($filter_html, 'class="filter_open"') !== false, true);
	is_equal('usability: filter has label for title', strpos($filter_html, '<label for="filter_vltitel">') !== false, true);
	is_equal('usability: filter input has id', strpos($filter_html, 'id="filter_vltitel"') !== false, true);
	is_equal('usability: filter has select labels', strpos($filter_html, '<label for="filter_wochentag">') !== false, true);
	is_equal('usability: active filter summary is shown', strpos($filter_html, 'class="filter_summary"') !== false, true);
	is_equal('usability: active filter summary contains reset link', strpos($filter_html, 'Filter zurücksetzen') !== false, true);
	is_equal('usability: filter form preserves institute context', strpos($filter_html, 'name="institut"') !== false, true);

	$_GET = array('studiengang' => 'alle');
	ob_start();
	show_filter();
	$closed_filter_html = ob_get_clean();
	is_equal('usability: inactive filter panel stays closed', strpos($closed_filter_html, 'filter_open') === false, true);
	is_equal('usability: inactive filter has no summary', strpos($closed_filter_html, 'filter_summary') === false, true);

	$_GET = array('studiengang' => 'alle', 'vltitel' => 'Nichts gefunden');
	ob_start();
	show_no_veranstaltungen_gefunden();
	$empty_html = ob_get_clean();
	is_equal('usability: empty state explains the result', strpos($empty_html, 'keine Veranstaltungen gefunden') !== false, true);
	is_equal('usability: empty state offers reset', strpos($empty_html, 'Filter zurücksetzen') !== false, true);
	is_equal('usability: empty state offers search removal', strpos($empty_html, 'entfernen') !== false, true);
	is_equal('usability: empty state offers all events', strpos($empty_html, 'Alle Veranstaltungen dieses Semesters anzeigen') !== false, true);

	$css = file_get_contents(dirname(__DIR__).'/data/style.css');
	regex_matches('usability: css opens active filters', $css, '/#filter\.filter_open\s*\{/');
	regex_matches('usability: css has responsive filter layout', $css, '/@media\s*\(max-width:\s*700px\)[\s\S]*#filter table/');
	regex_matches('usability: css styles skip link', $css, '/\.skip-link\s*\{/');

	$header_source = file_get_contents(dirname(__DIR__).'/header.php');
	regex_matches('usability: header contains skip link', $header_source, '/class="skip-link"/');

	rollback();

	$_GET = $saved_get;
	$_POST = $saved_post;
	foreach($saved_globals as $global_name => $global_value) {
		$GLOBALS[$global_name] = $global_value;
	}
?>
