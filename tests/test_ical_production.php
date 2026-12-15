<?php
require_once __DIR__ . '/cli_guard.php';
	if(!isset($GLOBALS['dbname']) || !$GLOBALS['dbname'] || !isset($GLOBALS['dbh']) || !is_object($GLOBALS['dbh'])) {
		return;
	}

	require_once(dirname(__DIR__).'/ical_helpers.php');

	$saved_get = $_GET;
	$saved_post = $_POST;
	$saved_cookie = $_COOKIE;
	$saved_memoize = isset($GLOBALS['memoize']) ? $GLOBALS['memoize'] : array();
	$GLOBALS['memoize'] = array();
	$_GET = array();
	$_POST = array();
	$_COOKIE = array();

	start_transaction();

	$tag = 'IC'.substr(md5((string)getmypid().(string)mt_rand()), 0, 6);

	$institut_id = (int)get_single_row_from_query('select id from institut order by id limit 1');
	if(!$institut_id) {
		rquery('insert into institut (name, start_nr) values ('.esc($tag.' Institut').', 1)');
		$institut_id = (int)mysqli_insert_id($GLOBALS['dbh']);
	}

	rquery('insert into studiengang (name, institut_id, studienordnung, order_key) values ('.esc($tag.' Studiengang').', '.esc($institut_id).', "", 1)');
	$studiengang_id = (int)mysqli_insert_id($GLOBALS['dbh']);

	rquery('insert into modul (name, studiengang_id, beschreibung, abkuerzung) values ('.esc($tag.' Modul').', '.esc($studiengang_id).', "Testbeschreibung", '.esc($tag).')');
	$modul_id = (int)mysqli_insert_id($GLOBALS['dbh']);

	rquery('insert into pruefungstyp (name) values ('.esc($tag.' Klausur').')');
	$pruefungstyp_id = (int)mysqli_insert_id($GLOBALS['dbh']);

	$pn_value = $tag.'-PN';
	rquery('insert into pruefungsnummer (pruefungsnummer, modul_id, pruefungstyp_id, modulbezeichnung, disabled) values ('.esc($pn_value).', '.esc($modul_id).', '.esc($pruefungstyp_id).', '.esc($tag.' Modul').', "0")');
	$pn_id = (int)mysqli_insert_id($GLOBALS['dbh']);

	rquery('insert into veranstaltungstyp (abkuerzung, name) values ('.esc($tag).', '.esc($tag.' Vorlesung').')');
	$veranstaltungstyp_id = (int)mysqli_insert_id($GLOBALS['dbh']);

	rquery('insert into dozent (first_name, last_name, ausgeschieden) values ("Ada", '.esc($tag).', "0")');
	$dozent_id = (int)mysqli_insert_id($GLOBALS['dbh']);

	rquery('insert into gebaeude (abkuerzung, name, latitude, longitude) values ('.esc($tag).', '.esc($tag.' Bau').', 51.05, 13.73)');
	$gebaeude_id = (int)mysqli_insert_id($GLOBALS['dbh']);

	rquery('insert into raum (gebaeude_id, raumnummer) values ('.esc($gebaeude_id).', "A101")');
	$raum_id = (int)mysqli_insert_id($GLOBALS['dbh']);

	rquery('insert ignore into semester (jahr, typ, `default`) values (2099, "Sommersemester", "0")');
	$semester_id = (int)get_single_row_from_query('select id from semester where jahr = 2099 and typ = "Sommersemester" limit 1');

	$semester_start = new DateTimeImmutable('2099-04-01', new DateTimeZone('UTC'));
	$delta = (1 - (int)$semester_start->format('N') + 7) % 7;
	if($delta > 0) {
		$semester_start = $semester_start->modify('+'.$delta.' day');
	}
	$first_date = $semester_start->format('Y-m-d');

	rquery('insert into veranstaltung (veranstaltungstyp_id, name, dozent_id, institut_id, semester_id, gebaeude_id, raum_id) values ('.esc($veranstaltungstyp_id).', '.esc($tag.' Vorlesung').', '.esc($dozent_id).', '.esc($institut_id).', '.esc($semester_id).', '.esc($gebaeude_id).', '.esc($raum_id).')');
	$veranstaltung_id = (int)mysqli_insert_id($GLOBALS['dbh']);

	rquery('insert into veranstaltung_metadaten (veranstaltung_id, wochentag, stunde, woche, erster_termin, hinweis, opal_link) values ('.esc($veranstaltung_id).', "Mo", "1-2", "jede Woche", '.esc($first_date).', "Testhinweis", "https://example.org/opal")');

	rquery('insert into pruefung (veranstaltung_id, pruefungsnummer_id, date, raum_id) values ('.esc($veranstaltung_id).', '.esc($pn_id).', "2099-07-15", '.esc($raum_id).')');
	$pruefung_id = (int)mysqli_insert_id($GLOBALS['dbh']);

	/* Fetch functions */

	$course_rows = ical_fetch_course_rows(array($veranstaltung_id));
	is_equal('ical prod: fetch course row', count($course_rows), 1);
	is_equal('ical prod: course row name', $course_rows[0]['name'], $tag.' Vorlesung');
	is_equal('ical prod: course row geometry', $course_rows[0]['gebaeude_abkuerzung'], $tag);
	is_equal('ical prod: fetch course rows unknown id', ical_fetch_course_rows(array(999999999)), array());
	is_equal('ical prod: fetch course rows empty list', ical_fetch_course_rows(array()), array());
	is_equal('ical prod: fetch individual dates empty', ical_fetch_individual_dates(array($veranstaltung_id)), array());
	is_equal('ical prod: fetch individual dates empty list', ical_fetch_individual_dates(array()), array());
	$saved_dbname = $GLOBALS['dbname'];
	$GLOBALS['dbname'] = 'no_such_db_for_ical_test';
	is_equal('ical prod: fetch individual dates missing table', ical_fetch_individual_dates(array($veranstaltung_id)), array());
	$GLOBALS['dbname'] = $saved_dbname;

	/* Course row conversion with DB row */

	$course_events = ical_course_row_to_events($course_rows[0], array(), array('timezone' => 'Europe/Berlin', 'host' => 'example.org'));
	is_equal('ical prod: DB course generates events', count($course_events) > 5 ? 1 : 0, 1);
	is_equal('ical prod: DB course first date', $course_events[0]['start'], $first_date.' 07:30:00');
	regex_matches('ical prod: DB course summary contains type', $course_events[0]['summary'], '/'.$tag.'/');

	/* Exam fetching */

	$exam_rows = ical_fetch_exam_rows(array('veranstaltung_ids' => array($veranstaltung_id)));
	is_equal('ical prod: fetch exams by veranstaltung', count($exam_rows), 1);
	is_equal('ical prod: exam row pn', $exam_rows[0]['pruefungsnummer'], $pn_value);
	is_equal('ical prod: exam row module', $exam_rows[0]['modul_name'], $tag.' Modul');
	is_equal('ical prod: exam row room', $exam_rows[0]['raum_nummer'], 'A101');

	$exam_rows = ical_fetch_exam_rows(array('pruefungsnummer_ids' => array($pn_id)));
	is_equal('ical prod: fetch exams by pruefungsnummer id', count($exam_rows), 1);
	$exam_rows = ical_fetch_exam_rows(array('pruefungsnummer_values' => array($pn_value)));
	is_equal('ical prod: fetch exams by pruefungsnummer value', count($exam_rows), 1);
	$exam_rows = ical_fetch_exam_rows(array('studiengang_id' => $studiengang_id, 'semester_id' => $semester_id));
	is_equal('ical prod: fetch exams by studiengang and semester', count($exam_rows), 1);
	$exam_rows = ical_fetch_exam_rows(array('studiengang_id' => $studiengang_id, 'semester_id' => 999999999));
	is_equal('ical prod: fetch exams with wrong semester is empty', $exam_rows, array());
	is_equal('ical prod: fetch exams without criteria is empty', ical_fetch_exam_rows(array()), array());

	/* Response and event collection */

	$response_with_now = ical_response_for_params(array('veranstaltung' => array($veranstaltung_id)), array('timezone' => 'Europe/Berlin', 'host' => 'example.org', 'now' => 1767225600));
	regex_matches('ical prod: response supports explicit now option', $response_with_now['body'], '/DTSTAMP:20260101T000000Z/');

	$response = ical_response_for_params(array('veranstaltung' => array($veranstaltung_id)), array('timezone' => 'Europe/Berlin', 'host' => 'example.org'));
	is_equal('ical prod: timetable response calendar name', $response['calendar_name'], 'Stundenplan');
	is_equal('ical prod: timetable response download defaults false', $response['download'], false);
	regex_matches('ical prod: timetable response filename', $response['filename'], '/^stundenplan-\d{4}-\d{2}-\d{2}\.ics$/');
	regex_matches('ical prod: timetable response contains calendar', $response['body'], '/^BEGIN:VCALENDAR\r\n/');
	regex_matches('ical prod: timetable response contains course event', $response['body'], '/SUMMARY:.*'.$tag.' Vorlesung/');
	regex_matches('ical prod: timetable response contains linked exam', $response['body'], '/UID:pruefung-'.$pruefung_id.'@example\.org/');
	is_equal('ical prod: timetable response event count includes exam', $response['event_count'], count($course_events) + 1);

	$response_no_exams = ical_response_for_params(array('veranstaltung' => array($veranstaltung_id), 'exams' => '0'), array('timezone' => 'Europe/Berlin', 'host' => 'example.org'));
	regex_fails('ical prod: exams=0 omits linked exams', $response_no_exams['body'], '/UID:pruefung-/');
	is_equal('ical prod: exams=0 event count', $response_no_exams['event_count'], count($course_events));

	$response = ical_response_for_params(array('pruefungsnummer_id' => $pn_id, 'download' => '1'), array('timezone' => 'Europe/Berlin', 'host' => 'example.org'));
	is_equal('ical prod: exam response calendar name', $response['calendar_name'], 'Prüfungstermine');
	is_equal('ical prod: exam response download flag', $response['download'], true);
	regex_matches('ical prod: exam response filename', $response['filename'], '/^pruefungstermine-\d{4}-\d{2}-\d{2}\.ics$/');
	regex_matches('ical prod: exam response contains exam event', $response['body'], '/UID:pruefung-'.$pruefung_id.'@example\.org/');
	is_equal('ical prod: exam response event count', $response['event_count'], 1);

	$response = ical_response_for_params(array('pruefungsnummer' => $pn_value), array('timezone' => 'Europe/Berlin', 'host' => 'example.org'));
	is_equal('ical prod: response by pn string', $response['event_count'], 1);

	$response = ical_response_for_params(array('studiengang' => $studiengang_id, 'semester' => $semester_id), array('timezone' => 'Europe/Berlin', 'host' => 'example.org'));
	is_equal('ical prod: response by studiengang', $response['event_count'], 1);

	$response = ical_response_for_params(array('veranstaltung' => array($veranstaltung_id), 'studiengang' => $studiengang_id), array('timezone' => 'Europe/Berlin', 'host' => 'example.org'));
	is_equal('ical prod: combined calendar name', $response['calendar_name'], 'Stundenplan und Prüfungstermine');
	is_equal('ical prod: combined response includes exam', strpos($response['body'], 'UID:pruefung-'.$pruefung_id.'@') !== false ? 1 : 0, 1);

	$empty_response = ical_response_for_params(array(), array('timezone' => 'Europe/Berlin', 'host' => 'example.org'));
	is_equal('ical prod: empty response calendar name', $empty_response['calendar_name'], 'Vorlesungsverzeichnis');
	is_equal('ical prod: empty response has no events', $empty_response['event_count'], 0);
	regex_matches('ical prod: empty response is valid calendar', $empty_response['body'], '/^BEGIN:VCALENDAR\r\n.*END:VCALENDAR\r\n$/s');

	/* Individual dates */

	rquery('insert into einzelne_termine (veranstaltung_id, start, end, raum_id) values ('.esc($veranstaltung_id).', "2099-05-11 09:20:00", "2099-05-11 10:50:00", '.esc($raum_id).')');
	rquery('insert into einzelne_termine (veranstaltung_id, start, end, raum_id) values ('.esc($veranstaltung_id).', "2099-05-18 09:20:00", "2099-05-18 10:50:00", '.esc($raum_id).')');
	$individual_dates = ical_fetch_individual_dates(array($veranstaltung_id));
	is_equal('ical prod: fetch individual dates groups by course', isset($individual_dates[$veranstaltung_id]) ? count($individual_dates[$veranstaltung_id]) : 0, 2);
	$response = ical_response_for_params(array('veranstaltung' => array($veranstaltung_id)), array('timezone' => 'Europe/Berlin', 'host' => 'example.org'));
	is_equal('ical prod: individual dates replace weekly series', $response['event_count'], 3);
	regex_matches('ical prod: individual date event present', $response['body'], '/DTSTART:20990511T072000Z/');

	/* Compatibility wrapper */

	$event_file_output = create_event_file(array($veranstaltung_id), array('timezone' => 'Europe/Berlin', 'host' => 'example.org'));
	regex_matches('ical prod: create_event_file produces VEVENT', $event_file_output, '/BEGIN:VEVENT/');
	regex_matches('ical prod: create_event_file includes exam by default', $event_file_output, '/UID:pruefung-'.$pruefung_id.'@/');
	$event_file_no_exams = create_event_file(array($veranstaltung_id), array('timezone' => 'Europe/Berlin', 'host' => 'example.org', 'include_exams' => false));
	regex_fails('ical prod: create_event_file can omit exams', $event_file_no_exams, '/UID:pruefung-/');

	/* Share integration in generated timetable */
	$GLOBALS['pruefungen_already_chosen'] = array();
	$_GET = array('studiengang' => $studiengang_id, 'semester' => $semester_id);
	$stundenplan_result = create_stundenplan(array($veranstaltung_id), 0, 0, null, 0, $studiengang_id, null, $semester_id);
	$_GET = array();
	is_equal('share prod: stundenplan contains share panel', strpos($stundenplan_result[0], 'class="share_panel"') !== false ? 1 : 0, 1);
	is_equal('share prod: stundenplan contains qr code', strpos($stundenplan_result[0], '<div class="share_qr"><svg ') !== false ? 1 : 0, 1);
	regex_matches('share prod: stundenplan share link contains selection', $stundenplan_result[0], '/ical\.php\?veranstaltung%5B0%5D=|\/startseite\?.*veranstaltung%5B0%5D='.$veranstaltung_id.'/');
	regex_matches('share prod: stundenplan share link contains studiengang', $stundenplan_result[0], '/studiengang='.$studiengang_id.'/');

	/* Mein Tag production integration */
	$mein_state = array(
		'mein_tag' => isset($_COOKIE['additiver_stundenplan']) ? $_COOKIE['additiver_stundenplan'] : null,
	);
	$mein_now = (new DateTimeImmutable('2099-05-11 08:00:00', new DateTimeZone('Europe/Berlin')))->getTimestamp();
	$mein_events = mein_tag_events_for_ids(array($veranstaltung_id), $mein_now, array('timezone' => 'Europe/Berlin', 'host' => 'example.org'));
	is_equal('mein tag prod: events for saved timetable id', count($mein_events), 2);
	is_equal('mein tag prod: next event summary from db', $mein_events[0]['summary'], $tag.', '.$tag.' Vorlesung');
	is_equal('mein tag prod: next event location from db', $mein_events[0]['location'], $tag.', A101');
	is_equal('mein tag prod: next event countdown from db', $mein_events[0]['countdown'], 'in 1 Std. 20 Min.');
	is_equal('mein tag prod: next event normal status', $mein_events[0]['status'], '');
	rquery('UPDATE `veranstaltung_metadaten` SET `hinweis` = "Fällt aus" WHERE `veranstaltung_id` = '.esc($veranstaltung_id));
	$mein_events_cancelled = mein_tag_events_for_ids(array($veranstaltung_id), $mein_now, array('timezone' => 'Europe/Berlin', 'host' => 'example.org'));
	is_equal('mein tag prod: cancellation from db hinweis', $mein_events_cancelled[0]['status'], 'cancelled');
	is_equal('mein tag prod: cancellation label from db', $mein_events_cancelled[0]['status_label'], 'Fällt aus');
	rquery('UPDATE `veranstaltung_metadaten` SET `hinweis` = "Testhinweis" WHERE `veranstaltung_id` = '.esc($veranstaltung_id));
	$_COOKIE['additiver_stundenplan'] = $veranstaltung_id.',bad,999999999';
	is_equal('mein tag prod: saved cookie ids parsed', mein_tag_load_saved_ids(), array($veranstaltung_id, 999999999));
	$mein_panel = mein_tag_render_panel($mein_events, array('now' => $mein_now, 'timezone' => 'Europe/Berlin'));
	regex_matches('mein tag prod: panel contains event title', $mein_panel, '/'.preg_quote($tag, '/').' Vorlesung/');
	regex_matches('mein tag prod: panel contains room', $mein_panel, '/'.preg_quote($tag, '/').', A101/');
	regex_matches('mein tag prod: panel has countdown', $mein_panel, '/mein-tag-countdown/');
	if($mein_state['mein_tag'] === null) {
		unset($_COOKIE['additiver_stundenplan']);
	} else {
		$_COOKIE['additiver_stundenplan'] = $mein_state['mein_tag'];
	}
	is_equal('mein tag prod: timetable includes sync marker', strpos($stundenplan_result[0], 'data-mein-tag-ids="'.$veranstaltung_id.'"') !== false ? 1 : 0, 1);

	rollback();

	$_GET = $saved_get;
	$_POST = $saved_post;
	$_COOKIE = $saved_cookie;
	$GLOBALS['memoize'] = $saved_memoize;

?>

/* Coverage: ical_send_response headers/output paths */
$vvz_old_er = error_reporting();
error_reporting($vvz_old_er & ~E_WARNING);
ob_start();
ical_send_response(array('download' => true, 'filename' => 'test"file.ics', 'body' => 'BODY1'));
$vvz_resp_out = ob_get_clean();
is_equal('ical_prod: send_response prints body', $vvz_resp_out, 'BODY1');
ob_start();
ical_send_response(array('download' => false, 'filename' => 'inline.ics', 'body' => 'BODY2'));
$vvz_resp_out2 = ob_get_clean();
is_equal('ical_prod: send_response inline body', $vvz_resp_out2, 'BODY2');
error_reporting($vvz_old_er);
