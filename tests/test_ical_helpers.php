<?php
require_once __DIR__ . '/cli_guard.php';
	require_once(dirname(__DIR__).'/ical_helpers.php');

	/* Escaping and folding */

	is_equal('ical: escape text handles comma/semicolon/backslash/newline', ical_escape_text("a,b;c\\d\ne"), 'a\\,b\\;c\\\\d\\ne');
	is_equal('ical: escape text strips control characters', ical_escape_text("a\x01b\x1fc"), 'abc');
	is_equal('ical: escape text normalizes CRLF', ical_escape_text("a\r\nb\rc"), 'a\\nb\\nc');

	$folded = ical_fold_line('SUMMARY:'.str_repeat('x', 200));
	$folded_lines = explode("\r\n", $folded);
	is_equal('ical: folding produces continuation lines', count($folded_lines) > 1 ? 1 : 0, 1);
	is_equal('ical: folding prefixes continuation lines with space', substr($folded_lines[1], 0, 1), ' ');
	$folded_max = 0;
	foreach($folded_lines as $line) {
		$folded_max = max($folded_max, strlen($line));
	}
	is_equal('ical: folding keeps physical lines under 75 octets', $folded_max <= 75 ? 1 : 0, 1);
	is_equal('ical: folding preserves content', str_replace("\r\n ", '', $folded), 'SUMMARY:'.str_repeat('x', 200));

	$unicode_folded = ical_fold_line('DESCRIPTION:'.str_repeat('ä', 80));
	regex_matches('ical: folding keeps UTF-8 valid', $unicode_folded, '//u');
	is_equal('ical: folding unicode preserves content', str_replace("\r\n ", '', $unicode_folded), 'DESCRIPTION:'.str_repeat('ä', 80));

	$short_folded = ical_fold_line('SUMMARY:kurz');
	is_equal('ical: short line is not folded', $short_folded, 'SUMMARY:kurz');

	/* Date and time helpers */

	is_equal('ical: summer local time converts to UTC', ical_datetime_to_utc('2026-07-01 07:30:00', 'Europe/Berlin'), '20260701T053000Z');
	is_equal('ical: winter local time converts to UTC', ical_datetime_to_utc('2026-01-15 07:30:00', 'Europe/Berlin'), '20260115T063000Z');
	is_equal('ical: empty datetime converts to null', ical_datetime_to_utc('', 'Europe/Berlin'), null);
	is_equal('ical: invalid datetime converts to null', ical_datetime_to_utc('not-a-date', 'Europe/Berlin'), null);
	is_equal('ical: invalid timezone converts to null', ical_datetime_to_utc('2026-01-15 07:30:00', 'No/Such_Zone'), null);

	is_equal('ical: date to ICS format', ical_date_to_ics('2026-04-06'), '20260406');
	is_equal('ical: invalid calendar date rejected', ical_date_to_ics('2026-02-30'), null);
	is_equal('ical: non-date rejected', ical_date_to_ics('20260406'), null);
	is_equal('ical: next date crosses year boundary', ical_next_date('2026-12-31'), '2027-01-01');
	is_equal('ical: next date with days argument', ical_next_date('2026-02-28', 2), '2026-03-02');
	is_equal('ical: next date invalid returns null', ical_next_date('bad'), null);
	is_equal('ical: fold line clamps tiny limit', ical_fold_line('abcdefghijklmno', 5), "abcdefghij\r\n klmno");
	is_equal('ical: fold line handles byte boundary fallback', strpos(ical_fold_line(str_repeat("\x80", 20), 10), "\r\n ") !== false ? 1 : 0, 1);

	is_equal('ical: timeslot range block', ical_timeslot_range('1-4'), array('07:30', '14:30'));
	is_equal('ical: timeslot range single', ical_timeslot_range('3'), array('11:10', '12:40'));
	is_equal('ical: timeslot wildcard rejected', ical_timeslot_range('*'), null);
	is_equal('ical: timeslot invalid rejected', ical_timeslot_range('1-99'), null);
	is_equal('ical: timeslot empty rejected', ical_timeslot_range(''), null);

	is_equal('ical: weekday Monday', ical_weekday_number('Mo'), 1);
	is_equal('ical: weekday Sunday', ical_weekday_number('So'), 7);
	is_equal('ical: weekday block seminar rejected', ical_weekday_number('BS'), null);
	is_equal('ical: weekday unknown rejected', ical_weekday_number('X'), null);

	/* Parameter parsing */

	is_equal('ical: parse id list from string', ical_parse_id_list('1,2, 2;3 4'), array(1, 2, 3, 4));
	is_equal('ical: parse id list from nested array', ical_parse_id_list(array(array(5, 6), '7,8')), array(5, 6, 7, 8));
	is_equal('ical: parse id list ignores invalid values', ical_parse_id_list(array('0', '-3', 'abc', '', null, array())), array());
	is_equal('ical: parse id list enforces maximum', ical_parse_id_list('1,2,3,4', 2), array(1, 2));
	is_equal('ical: parse id list with non-positive maximum is empty', ical_parse_id_list('1,2', 0), array());
	is_equal('ical: parse id list nested maximum returns early', ical_parse_id_list(array(array(1, 2), 3), 1), array(1));
	is_equal('ical: parse single id valid', ical_parse_single_id('42'), 42);
	is_equal('ical: parse single id invalid', ical_parse_single_id('0'), null);
	is_equal('ical: parse single id empty', ical_parse_single_id(''), null);
	is_equal('ical: parse single id non numeric', ical_parse_single_id('abc'), null);
	is_equal('ical: parse single id array rejected', ical_parse_single_id(array(1)), null);
	is_equal('ical: parse string list splits and deduplicates', ical_parse_string_list("214260, 214260; 214090\nkeine"), array('214260', '214090', 'keine'));
	is_equal('ical: parse string list keeps spaces without comma split', ical_parse_string_list('siehe ZLSB Katalog'), array('siehe ZLSB Katalog'));
	is_equal('ical: parse string list ignores long values', ical_parse_string_list(str_repeat('x', 201)), array());
	is_equal('ical: parse string list with non-positive maximum', ical_parse_string_list('a,b', 0), array());
	is_equal('ical: parse string list nested values', ical_parse_string_list(array(array('a', 'b'), 'b', 'a'), 2), array('a', 'b'));
	is_equal('ical: parse string list nested maximum returns early', ical_parse_string_list(array(array('a', 'b'), 'c'), 1), array('a'));
	is_equal('ical: parse string list ignores non-scalar values', ical_parse_string_list(array(null, 'a')), array('a'));
	is_equal('ical: parse string list enforces maximum', ical_parse_string_list('a,b,c', 2), array('a', 'b'));

	is_equal('ical: slug filename transliterates', ical_slug_filename('Stundenplan & Prüfungstermine', '2026-12-15'), 'stundenplan-pruefungstermine-2026-12-15.ics');
	is_equal('ical: slug filename fallback', ical_slug_filename('---', '2026-12-15'), 'kalender-2026-12-15.ics');

	/* Row conversion helpers */

	is_equal('ical: location building and room', ical_event_location_from_row(array('gebaeude_abkuerzung' => 'GER', 'raum_nummer' => 'A001')), 'GER, A001');
	is_equal('ical: location building only', ical_event_location_from_row(array('gebaeude_name' => 'Gerthsen', 'raum_nummer' => '')), 'Gerthsen');
	is_equal('ical: location room only', ical_event_location_from_row(array('raum_nummer' => 'A001')), 'A001');
	is_equal('ical: location empty', ical_event_location_from_row(array()), '');
	is_equal('ical: geo from row', ical_event_geo_from_row(array('latitude' => '51.0', 'longitude' => '13.7')), '51.0;13.7');
	is_equal('ical: geo missing returns null', ical_event_geo_from_row(array('latitude' => null, 'longitude' => null)), null);
	is_equal('ical: course description contains teacher and hint', strpos(ical_course_description(array('dozent_titel' => 'Dr.', 'dozent_vorname' => 'Ada', 'dozent_nachname' => 'Lovelace', 'typ_name' => 'Vorlesung', 'woche' => 'jede Woche', 'hinweis' => 'Raum beachten')), "Dozent: Dr. Ada Lovelace\nVeranstaltungstyp: Vorlesung\nRhythmus: jede Woche\nHinweis: Raum beachten") !== false ? 1 : 0, 1);

	/* Course events */

	$course_row = array(
		'id' => 7,
		'name' => 'Logik, I',
		'typ_abkuerzung' => 'VL',
		'typ_name' => 'Vorlesung',
		'dozent_titel' => 'Dr.',
		'dozent_vorname' => 'Ada',
		'dozent_nachname' => 'Lovelace',
		'wochentag' => 'Mo',
		'stunde' => '1-2',
		'woche' => 'jede Woche',
		'erster_termin' => '2026-04-06',
		'semester_jahr' => 2026,
		'semester_typ' => 'Sommersemester',
		'raum_nummer' => 'A001',
		'gebaeude_abkuerzung' => 'GER',
		'gebaeude_name' => 'Gerthsen-Bau',
		'latitude' => '51.0',
		'longitude' => '13.7',
		'hinweis' => 'Bitte pünktlich',
		'opal_link' => 'https://example.org/opal',
		'last_change' => '2026-03-01 10:00:00'
	);
	$course_events = ical_course_row_to_events($course_row, array(), array('timezone' => 'Europe/Berlin', 'host' => 'example.org'));
	is_equal('ical: course generates weekly events', count($course_events) > 10 ? 1 : 0, 1);
	is_equal('ical: course first event starts at first Monday', $course_events[0]['start'], '2026-04-06 07:30:00');
	is_equal('ical: course first event ends correctly', $course_events[0]['end'], '2026-04-06 10:50:00');
	is_equal('ical: course summary contains type and name', $course_events[0]['summary'], 'VL, Logik, I');
	is_equal('ical: course location', $course_events[0]['location'], 'GER, A001');
	is_equal('ical: course geo', $course_events[0]['geo'], '51.0;13.7');
	is_equal('ical: course url from opal', $course_events[0]['url'], 'https://example.org/opal');
	is_equal('ical: course uid stable', $course_events[0]['uid'], 'veranstaltung-7-20260406T053000@example.org');
	regex_matches('ical: course description includes escaped docent later', $course_events[0]['description'], '/Ada Lovelace/');
	is_equal('ical: weekly events are all Mondays', date('N', strtotime($course_events[5]['start'])) == 1 ? 1 : 0, 1);
	is_equal('ical: weekly events stay inside summer semester', substr(end($course_events)['start'], 0, 10) <= '2026-09-30' ? 1 : 0, 1);

	$even_row = $course_row;
	$even_row['woche'] = 'gerade Woche';
	$even_events = ical_course_row_to_events($even_row, array(), array('timezone' => 'Europe/Berlin', 'host' => 'example.org'));
	$even_ok = count($even_events) > 0 ? 1 : 0;
	foreach($even_events as $event) {
		if((int)date('W', strtotime($event['start'])) % 2 !== 0) {
			$even_ok = 0;
		}
	}
	is_equal('ical: even week events only use even calendar weeks', $even_ok, 1);

	$odd_row = $course_row;
	$odd_row['woche'] = 'ungerade Woche';
	$odd_events = ical_course_row_to_events($odd_row, array(), array('timezone' => 'Europe/Berlin', 'host' => 'example.org'));
	$odd_ok = count($odd_events) > 0 ? 1 : 0;
	foreach($odd_events as $event) {
		if((int)date('W', strtotime($event['start'])) % 2 !== 1) {
			$odd_ok = 0;
		}
	}
	is_equal('ical: odd week events only use odd calendar weeks', $odd_ok, 1);

	$late_row = $course_row;
	$late_row['erster_termin'] = '2026-05-04';
	$late_events = ical_course_row_to_events($late_row, array(), array('timezone' => 'Europe/Berlin', 'host' => 'example.org'));
	is_equal('ical: later first date shifts weekly series', $late_events[0]['start'], '2026-05-04 07:30:00');
	is_equal('ical: later first date reduces occurrence count', count($late_events) < count($course_events) ? 1 : 0, 1);

	$individual = array(
		array('start' => '2026-05-11 09:20:00', 'end' => '2026-05-11 10:50:00', 'raum_nummer' => 'B202', 'gebaeude_abkuerzung' => 'ABS', 'latitude' => '51.1', 'longitude' => '13.8'),
		array('start' => '2026-05-18 09:20:00', 'end' => '2026-05-18 10:50:00', 'raum_nummer' => 'B202', 'gebaeude_abkuerzung' => 'ABS', 'latitude' => '51.1', 'longitude' => '13.8')
	);
	$individual_events = ical_course_row_to_events($course_row, $individual, array('timezone' => 'Europe/Berlin', 'host' => 'example.org'));
	is_equal('ical: individual dates override weekly pattern', count($individual_events), 2);
	is_equal('ical: individual date keeps exact time', $individual_events[0]['start'], '2026-05-11 09:20:00');
	is_equal('ical: individual date overrides location', $individual_events[0]['location'], 'ABS, B202');
	is_equal('ical: individual date overrides geo', $individual_events[0]['geo'], '51.1;13.8');

	$block_row = $course_row;
	$block_row['woche'] = 'keine Angabe';
	$block_events = ical_course_row_to_events($block_row, array(), array('timezone' => 'Europe/Berlin', 'host' => 'example.org'));
	is_equal('ical: block event creates one event', count($block_events), 1);
	regex_matches('ical: block event description mentions block format', $block_events[0]['description'], '/Blockveranstaltung/');

	$all_day_row = $course_row;
	$all_day_row['stunde'] = 'Ganztägig';
	$all_day_row['woche'] = 'keine Angabe';
	$all_day_events = ical_course_row_to_events($all_day_row, array(), array('timezone' => 'Europe/Berlin', 'host' => 'example.org'));
	is_equal('ical: all-day block event uses date fields', !empty($all_day_events[0]['all_day']) ? 1 : 0, 1);
	is_equal('ical: all-day block event start date', $all_day_events[0]['start_date'], '2026-04-06');
	is_equal('ical: all-day block event end date', $all_day_events[0]['end_date'], '2026-04-07');

	$no_first_row = $course_row;
	$no_first_row['erster_termin'] = null;
	$no_first_row['semester_jahr'] = null;
	$no_first_row['semester_typ'] = null;
	is_equal('ical: course without dates yields no events', ical_course_row_to_events($no_first_row, array(), array('timezone' => 'Europe/Berlin')), array());
	is_equal('ical: invalid course row yields no events', ical_course_row_to_events(array(), array(), array()), array());
	$empty_host_events = ical_course_row_to_events($course_row, array(), array('timezone' => 'Europe/Berlin', 'host' => '', 'now' => 0));
	is_equal('ical: empty host falls back to localhost', strpos($empty_host_events[0]['uid'], '@localhost') !== false ? 1 : 0, 1);
	$bad_individual_events = ical_course_row_to_events($course_row, array(array('start' => '', 'end' => '2026-05-11 10:00:00'), array('start' => 'bad', 'end' => 'bad'), array('start' => '2026-05-11 10:00:00', 'end' => '2026-05-11 11:00:00')), array('timezone' => 'Europe/Berlin'));
	is_equal('ical: invalid individual dates are skipped', count($bad_individual_events), 1);
	$block_no_date_row = $course_row;
	$block_no_date_row['woche'] = 'keine Angabe';
	$block_no_date_row['erster_termin'] = null;
	$block_no_date_row['semester_jahr'] = null;
	$block_no_date_row['semester_typ'] = null;
	is_equal('ical: block without date yields no events', ical_course_row_to_events($block_no_date_row, array(), array('timezone' => 'Europe/Berlin')), array());
	$block_invalid_tz_row = $course_row;
	$block_invalid_tz_row['woche'] = 'keine Angabe';
	is_equal('ical: block with invalid timezone yields no events', ical_course_row_to_events($block_invalid_tz_row, array(), array('timezone' => 'Bad/Zone')), array());
	$fallback_sem_row = $course_row;
	$fallback_sem_row['semester_jahr'] = null;
	$fallback_sem_row['semester_typ'] = null;
	$fallback_sem_events = ical_course_row_to_events($fallback_sem_row, array(), array('timezone' => 'Europe/Berlin', 'host' => 'example.org'));
	is_equal('ical: fallback semester uses first date plus 180 days', count($fallback_sem_events) > 0 ? 1 : 0, 1);

	$winter_row = $course_row;
	$winter_row['semester_jahr'] = 2026;
	$winter_row['semester_typ'] = 'Wintersemester';
	$winter_row['erster_termin'] = '2026-10-05';
	$winter_events = ical_course_row_to_events($winter_row, array(), array('timezone' => 'Europe/Berlin', 'host' => 'example.org'));
	is_equal('ical: winter semester series starts in October', $winter_events[0]['start'], '2026-10-05 07:30:00');
	is_equal('ical: winter semester series ends in March', substr(end($winter_events)['start'], 0, 10) <= '2027-03-31' ? 1 : 0, 1);

	$after_end_row = $course_row;
	$after_end_row['erster_termin'] = '2027-01-01';
	$after_end_events = ical_course_row_to_events($after_end_row, array(), array('timezone' => 'Europe/Berlin'));
	is_equal('ical: first date after semester end falls back to series from first date', count($after_end_events) > 0 ? 1 : 0, 1);
	is_equal('ical: fallback series starts on first Monday after first date', $after_end_events[0]['start'], '2027-01-04 07:30:00');
	is_equal('ical: fallback series stays inside 180-day window', substr(end($after_end_events)['start'], 0, 10) <= '2027-06-30' ? 1 : 0, 1);

	/* Exam events */

	$exam_row = array(
		'id' => 42,
		'date' => '2026-07-15',
		'last_update' => '2026-04-01 12:00:00',
		'pruefungsnummer' => '214260',
		'typ_name' => 'Klausur',
		'modul_name' => 'Logik',
		'veranstaltung_name' => 'Logik I',
		'dozent_titel' => 'Dr.',
		'dozent_vorname' => 'Ada',
		'dozent_nachname' => 'Lovelace',
		'gebaeude_abkuerzung' => 'GER',
		'raum_nummer' => 'A001',
		'latitude' => '51.0',
		'longitude' => '13.7'
	);
	$exam_events = ical_exam_row_to_events($exam_row, array('timezone' => 'Europe/Berlin', 'host' => 'example.org'));
	is_equal('ical: exam creates all-day event', count($exam_events), 1);
	is_equal('ical: exam summary', $exam_events[0]['summary'], 'Prüfung 214260: Logik (Klausur)');
	is_equal('ical: exam start date', $exam_events[0]['start_date'], '2026-07-15');
	is_equal('ical: exam end date is next day', $exam_events[0]['end_date'], '2026-07-16');
	is_equal('ical: exam uid', $exam_events[0]['uid'], 'pruefung-42@example.org');
	is_equal('ical: exam location', $exam_events[0]['location'], 'GER, A001');
	is_equal('ical: exam invalid date returns none', ical_exam_row_to_events(array('date' => 'bad'), array()), array());
	is_equal('ical: exam missing date returns none', ical_exam_row_to_events(array(), array()), array());
	$exam_no_module = $exam_row;
	$exam_no_module['modul_name'] = '';
	$exam_no_module_events = ical_exam_row_to_events($exam_no_module, array('timezone' => 'Europe/Berlin', 'host' => ''));
	is_equal('ical: exam falls back to veranstaltung name and localhost', strpos($exam_no_module_events[0]['summary'], 'Logik I') !== false && strpos($exam_no_module_events[0]['uid'], '@localhost') !== false ? 1 : 0, 1);

	/* Calendar rendering */

	$calendar = ical_build_calendar(
		array(
			array(
				'uid' => 'event-one@example.org',
				'summary' => 'VL, Logik; I',
				'description' => "Zeile 1\nZeile 2",
				'location' => 'GER, A001',
				'geo' => '51.0;13.7',
				'url' => 'https://example.org/kurs',
				'start' => '2026-04-06 07:30:00',
				'end' => '2026-04-06 09:00:00',
				'timezone' => 'Europe/Berlin',
				'category' => 'Test',
				'categories' => 'Lehrveranstaltung',
				'last_modified' => '2026-03-01 10:00:00'
			),
			$exam_events[0],
			array('summary' => ''),
			array('summary' => 'Ohne Start'),
			'skip-me'
		),
		array(
			'calendar_name' => 'Mein, Kalender',
			'timezone' => 'Europe/Berlin',
			'prod_id' => '-//VVZ//Test//DE',
			'host' => 'example.org',
			'now' => 1767225600
		)
	);
	regex_matches('ical: calendar starts correctly', $calendar, '/^BEGIN:VCALENDAR\r\n/');
	regex_matches('ical: calendar ends correctly', $calendar, '/END:VCALENDAR\r\n$/');
	regex_matches('ical: calendar has CRLF line endings', $calendar, '/\r\n/');
	regex_fails('ical: calendar has no bare LF', str_replace("\r\n", '', $calendar), "/\n/");
	regex_matches('ical: calendar contains prodid', $calendar, '/PRODID:-\/\/VVZ\/\/Test\/\/DE/');
	regex_matches('ical: calendar name is escaped', $calendar, '/X-WR-CALNAME:Mein\\\\, Kalender/');
	regex_matches('ical: calendar contains fixed DTSTAMP', $calendar, '/DTSTAMP:20260101T000000Z/');
	regex_matches('ical: timed event DTSTART is UTC', $calendar, '/DTSTART:20260406T053000Z/');
	regex_matches('ical: timed event DTEND is UTC', $calendar, '/DTEND:20260406T070000Z/');
	regex_matches('ical: event summary is escaped', $calendar, '/SUMMARY:VL\\\\, Logik\\\\; I/');
	regex_matches('ical: event description newlines escaped', $calendar, '/DESCRIPTION:Zeile 1\\\\nZeile 2/');
	regex_matches('ical: event location present', $calendar, '/LOCATION:GER\\\\, A001/');
	regex_matches('ical: event geo present', $calendar, '/GEO:51\.0;13\.7/');
	regex_matches('ical: event url present', $calendar, '/URL:https:\/\/example\.org\/kurs/');
	regex_matches('ical: all-day event DTSTART uses DATE', $calendar, '/DTSTART;VALUE=DATE:20260715/');
	regex_matches('ical: all-day event DTEND uses DATE', $calendar, '/DTEND;VALUE=DATE:20260716/');
	is_equal('ical: invalid events are skipped', substr_count($calendar, 'BEGIN:VEVENT'), 2);
	regex_matches('ical: last-modified is UTC', $calendar, '/LAST-MODIFIED:20260301T090000Z/');
	$all_calendar_lines = explode("\r\n", trim($calendar));
	$max_line = 0;
	foreach($all_calendar_lines as $line) {
		$max_line = max($max_line, strlen($line));
	}
	is_equal('ical: every calendar line is folded to <=75 octets', $max_line <= 75 ? 1 : 0, 1);

	$all_day_bad_calendar = ical_build_calendar(array(
		array('all_day' => true, 'start_date' => 'bad', 'summary' => 'Skip'),
		array('all_day' => true, 'start_date' => '2026-12-15', 'end_date' => 'bad', 'summary' => 'Next day'),
		array('all_day' => true, 'start_date' => '2026-12-16', 'end_date' => '2026-12-16', 'summary' => 'Equal end'),
		array('start' => '2026-12-15 12:00:00', 'end' => '2026-12-15 13:00:00', 'timezone' => 'UTC', 'summary' => 'Mit RRULE', 'rrule' => 'FREQ=DAILY')
	), array('host' => '', 'now' => 1000));
	regex_matches('ical: all-day event missing end date gets next day', $all_day_bad_calendar, '/DTSTART;VALUE=DATE:20261215\r\nDTEND;VALUE=DATE:20261216/');
	regex_matches('ical: all-day event equal end date gets next day', $all_day_bad_calendar, '/DTSTART;VALUE=DATE:20261216\r\nDTEND;VALUE=DATE:20261217/');
	regex_matches('ical: rrule is emitted', $all_day_bad_calendar, '/RRULE:FREQ=DAILY/');
	$empty_calendar = ical_build_calendar(array(), array('calendar_name' => 'Leer', 'now' => 0, 'host' => 'example.org'));
	regex_matches('ical: empty calendar still valid', $empty_calendar, '/^BEGIN:VCALENDAR\r\n.*END:VCALENDAR\r\n$/s');
	is_equal('ical: empty calendar has no events', substr_count($empty_calendar, 'BEGIN:VEVENT'), 0);

	/* URL helpers */

	is_equal(
		'ical: absolute url for root install',
		vvz_ical_absolute_url(array('veranstaltung' => array(1, 2)), array('HTTP_HOST' => 'example.org', 'HTTPS' => 'on', 'REQUEST_URI' => '/startseite?x=1')),
		'https://example.org/ical.php?veranstaltung%5B0%5D=1&veranstaltung%5B1%5D=2'
	);
	is_equal(
		'ical: absolute url for subdirectory install',
		vvz_ical_absolute_url(array(), array('HTTP_HOST' => 'example.org', 'REQUEST_URI' => '/vvz/startseite')),
		'http://example.org/vvz/ical.php'
	);
	is_equal(
		'ical: absolute url for v/uni install',
		vvz_ical_absolute_url(array('studiengang' => 5), array('HTTP_HOST' => 'example.org', 'HTTP_X_FORWARDED_PROTO' => 'https', 'REQUEST_URI' => '/v/uni/startseite')),
		'https://example.org/v/uni/ical.php?studiengang=5'
	);
	is_equal(
		'ical: absolute url handles port 443',
		vvz_ical_absolute_url(array(), array('HTTP_HOST' => 'example.org:443', 'SERVER_PORT' => 443, 'REQUEST_URI' => '/')),
		'https://example.org:443/ical.php'
	);
	is_equal(
		'ical: absolute url handles unparsable request uri',
		vvz_ical_absolute_url(array(), array('HTTP_HOST' => 'example.org', 'REQUEST_URI' => 'http://')),
		'http://example.org/ical.php'
	);
	is_equal(
		'ical: absolute url handles trailing slash path',
		vvz_ical_absolute_url(array(), array('HTTP_HOST' => 'example.org', 'REQUEST_URI' => '/foo/')),
		'http://example.org/ical.php'
	);
	is_equal(
		'ical: absolute url strips empty params',
		vvz_ical_absolute_url(array('a' => '', 'b' => null, 'c' => '0'), array('HTTP_HOST' => 'example.org', 'REQUEST_URI' => '/')),
		'http://example.org/ical.php?c=0'
	);
	is_equal(
		'ical: webcal url replaces scheme',
		vvz_ical_webcal_url(array('veranstaltung' => 1), array('HTTP_HOST' => 'example.org', 'HTTPS' => 'on', 'REQUEST_URI' => '/startseite')),
		'webcal://example.org/ical.php?veranstaltung=1'
	);
	is_equal(
		'ical: relative url',
		vvz_ical_relative_url(array('pruefungsnummer_id' => 2, 'download' => 1)),
		'ical.php?pruefungsnummer_id=2&download=1'
	);

	$links_html = vvz_ical_links_html(array('veranstaltung' => array(1, 2)), 'Kalender');
	regex_matches('ical: links html has download link', $links_html, '/ical\.php\?veranstaltung%5B0%5D=1&amp;veranstaltung%5B1%5D=2&amp;download=1/');
	regex_matches('ical: links html has webcal link', $links_html, '/webcal:\/\/[^"]+ical\.php\?veranstaltung%5B0%5D=1&amp;veranstaltung%5B1%5D=2/');
	regex_matches('ical: links html shows label', $links_html, '/Kalender:/');
	regex_matches('ical: links html has download text', $links_html, '/ICS herunterladen/');
	regex_matches('ical: links html has subscribe text', $links_html, '/Kalender abonnieren/');
	regex_fails('ical: links html escapes dangerous label', vvz_ical_links_html(array(), '<script>'), '/<script>/');


	/* Coverage extras: nested lists */
	$nested = ical_parse_string_list(array(array('A', 'B'), 'C'), 10);
	is_equal('ical: parse_string_list nested arrays', $nested, array('A', 'B', 'C'));
