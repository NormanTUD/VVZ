<?php
require_once __DIR__ . '/cli_guard.php';
	require_once(dirname(__DIR__).'/mein_tag_helpers.php');

	$berlin = new DateTimeZone('Europe/Berlin');
	$now = (new DateTimeImmutable('2026-12-15 10:00:00', $berlin))->getTimestamp();

	/* Status detection */

	$status = mein_tag_status_from_row(array('hinweis' => 'Die Veranstaltung fällt aus!'), $now);
	is_equal('mein tag: cancellation status', $status['status'], 'cancelled');
	is_equal('mein tag: cancellation label', $status['label'], 'Fällt aus');
	is_equal('mein tag: cancellation ae variant', mein_tag_status_from_row(array('hinweis' => 'faellt aus'))['status'], 'cancelled');
	is_equal('mein tag: cancelled by entfaellt', mein_tag_status_from_row(array('hinweis' => 'entfaellt'))['status'], 'cancelled');
	is_equal('mein tag: cancelled by abgesagt', mein_tag_status_from_row(array('hinweis' => 'ABGESAGT'))['status'], 'cancelled');
	is_equal('mein tag: changed by hinweis', mein_tag_status_from_row(array('hinweis' => 'Raum wurde geändert'), $now)['status'], 'changed');
	is_equal('mein tag: changed by verschoben', mein_tag_status_from_row(array('hinweis' => 'Termin verschoben'), $now)['status'], 'changed');
	is_equal('mein tag: changed by recent last_change', mein_tag_status_from_row(array('last_change' => date('Y-m-d H:i:s', $now - 3600)), $now)['status'], 'changed');
	is_equal('mein tag: old last_change is not changed', mein_tag_status_from_row(array('last_change' => date('Y-m-d H:i:s', $now - 30 * 86400)), $now)['status'], '');
	is_equal('mein tag: normal row has no status', mein_tag_status_from_row(array('hinweis' => 'Bitte pünktlich kommen'), $now), array('status' => '', 'label' => ''));
	is_equal('mein tag: empty row has no status', mein_tag_status_from_row(array(), $now)['status'], '');
	is_equal('mein tag: cancellation wins over change', mein_tag_status_from_row(array('hinweis' => 'Geändert und fällt aus'), $now)['status'], 'cancelled');

	/* Countdown and date helpers */

	is_equal('mein tag: countdown zero', mein_tag_format_countdown(1000, 1000), 'jetzt');
	is_equal('mein tag: countdown past', mein_tag_format_countdown(900, 1000), 'jetzt');
	is_equal('mein tag: countdown seconds rounds up', mein_tag_format_countdown(1030, 1000), 'in 1 Min.');
	is_equal('mein tag: countdown minutes rounds up', mein_tag_format_countdown(1090, 1000), 'in 2 Min.');
	is_equal('mein tag: countdown one hour', mein_tag_format_countdown(4600, 1000), 'in 1 Std.');
	is_equal('mein tag: countdown hour and minutes', mein_tag_format_countdown(6400, 1000), 'in 1 Std. 30 Min.');
	is_equal('mein tag: countdown one day', mein_tag_format_countdown(1000 + 86400, 1000), 'in 1 Tag');
	is_equal('mein tag: countdown one day and hour', mein_tag_format_countdown(1000 + 90000, 1000), 'in 1 Tag 1 Std.');
	is_equal('mein tag: countdown multiple days', mein_tag_format_countdown(1000 + 2 * 86400, 1000), 'in 2 Tagen');

	is_equal('mein tag: remaining ended', mein_tag_remaining_text(1000, 1000), 'beendet');
	is_equal('mein tag: remaining minutes', mein_tag_remaining_text(1030, 1000), 'läuft noch 1 Min.');
	is_equal('mein tag: remaining minutes rounds up', mein_tag_remaining_text(1090, 1000), 'läuft noch 2 Min.');
	is_equal('mein tag: remaining hour', mein_tag_remaining_text(4600, 1000), 'läuft noch 1 Std.');
	is_equal('mein tag: remaining hour and minutes', mein_tag_remaining_text(4900, 1000), 'läuft noch 1 Std. 5 Min.');

	is_equal('mein tag: date label today', mein_tag_date_label('2026-12-15', $now, 'Europe/Berlin'), 'Heute');
	is_equal('mein tag: date label tomorrow', mein_tag_date_label('2026-12-16', $now, 'Europe/Berlin'), 'Morgen');
	is_equal('mein tag: date label other day', mein_tag_date_label('2026-12-20', $now, 'Europe/Berlin'), '20.12.');
	is_equal('mein tag: date label invalid input', mein_tag_date_label('not-a-date', $now, 'Europe/Berlin'), 'not-a-date');

	is_equal('mein tag: today label', mein_tag_today_label($now, 'Europe/Berlin'), 'Dienstag, 15.12.2026');
	is_equal('mein tag: today label fallback for bad timezone', mein_tag_today_label($now, 'Bad/Zone'), date('d.m.Y', $now));
	is_equal(
		'mein tag: time range',
		mein_tag_time_range((new DateTimeImmutable('2026-12-15 07:30:00', new DateTimeZone('UTC')))->getTimestamp(), (new DateTimeImmutable('2026-12-15 09:00:00', new DateTimeZone('UTC')))->getTimestamp(), 'UTC'),
		'07:30–09:00'
	);
	is_equal('mein tag: time range invalid timezone', mein_tag_time_range(1000, 2000, 'Bad/Zone'), '');

	/* Event normalization */

	$raw_events = array(
		array('start' => '2026-12-15 09:00:00', 'end' => '2026-12-15 11:00:00', 'timezone' => 'Europe/Berlin', 'summary' => 'Laufend', 'location' => 'GER, A001', 'status' => 'changed', 'status_label' => 'Geändert', 'course_id' => 1),
		array('start' => '2026-12-15 12:00:00', 'end' => '2026-12-15 13:00:00', 'timezone' => 'Europe/Berlin', 'summary' => 'Später', 'location' => '', 'course_id' => 2),
		array('start' => '2026-12-15 08:00:00', 'end' => '2026-12-15 09:00:00', 'timezone' => 'Europe/Berlin', 'summary' => 'Vorbei'),
		array('start' => '2026-12-30 12:00:00', 'end' => '2026-12-30 13:00:00', 'timezone' => 'Europe/Berlin', 'summary' => 'Zu weit weg'),
		array('all_day' => true, 'start_date' => '2026-12-16', 'end_date' => '2026-12-17', 'summary' => 'Ganztägig', 'location' => 'HSZ, H001'),
		array('start' => 'bad', 'end' => 'bad', 'summary' => 'Ungültig'),
		array('start' => '', 'end' => '2026-12-15 13:00:00', 'summary' => 'Ohne Start'),
		array('start' => '2026-12-15 12:00:00', 'end' => '2026-12-15 13:00:00', 'timezone' => 'Bad/Zone', 'summary' => 'Zeitzone kaputt'),
		'skip me'
	);
	$normalized = mein_tag_normalize_events($raw_events, $now, 'Europe/Berlin');
	is_equal('mein tag: normalization keeps three relevant events', count($normalized), 3);
	is_equal('mein tag: normalization sorts by start', $normalized[0]['summary'], 'Laufend');
	is_equal('mein tag: running event flagged', $normalized[0]['is_running'], true);
	is_equal('mein tag: running event is next', $normalized[0]['is_next'], true);
	is_equal('mein tag: running countdown', $normalized[0]['countdown'], 'läuft noch 1 Std.');
	is_equal('mein tag: running time label', $normalized[0]['time_label'], '09:00–11:00');
	is_equal('mein tag: running date label', $normalized[0]['date_label'], 'Heute');
	is_equal('mein tag: status preserved', $normalized[0]['status'], 'changed');
	is_equal('mein tag: second event future', $normalized[1]['summary'], 'Später');
	is_equal('mein tag: second event countdown', $normalized[1]['countdown'], 'in 2 Std.');
	is_equal('mein tag: second event not next', $normalized[1]['is_next'], false);
	is_equal('mein tag: all day event kept', $normalized[2]['summary'], 'Ganztägig');
	is_equal('mein tag: all day flag', $normalized[2]['all_day'], true);
	is_equal('mein tag: all day time label', $normalized[2]['time_label'], 'Ganztägig');
	is_equal('mein tag: all day countdown', $normalized[2]['countdown'], 'Ganztägig');
	is_equal('mein tag: location preserved', $normalized[0]['location'], 'GER, A001');
	is_equal('mein tag: course id preserved', $normalized[0]['course_id'], 1);

	$many_events = array();
	for($i = 0; $i < 8; $i++) {
		$start = (new DateTimeImmutable('2026-12-15 12:00:00', $berlin))->modify('+'.$i.' hour');
		$end = $start->modify('+30 minutes');
		$many_events[] = array('start' => $start->format('Y-m-d H:i:s'), 'end' => $end->format('Y-m-d H:i:s'), 'timezone' => 'Europe/Berlin', 'summary' => 'Event '.$i);
	}
	is_equal('mein tag: normalization limits to six events', count(mein_tag_normalize_events($many_events, $now, 'Europe/Berlin')), 6);
	is_equal('mein tag: invalid timezone falls back', count(mein_tag_normalize_events(array(array('start' => '2026-12-15 12:00:00', 'end' => '2026-12-15 13:00:00', 'timezone' => 'Europe/Berlin', 'summary' => 'X')), $now, 'Bad/Zone')), 1);
	$tie_events = mein_tag_normalize_events(array(
		array('start' => '2026-12-15 12:00:00', 'end' => '2026-12-15 14:00:00', 'timezone' => 'Europe/Berlin', 'summary' => 'Länger'),
		array('start' => '2026-12-15 12:00:00', 'end' => '2026-12-15 13:00:00', 'timezone' => 'Europe/Berlin', 'summary' => 'Kürzer')
	), $now, 'Europe/Berlin');
	is_equal('mein tag: equal start times sort by end time', $tie_events[0]['summary'], 'Kürzer');
	is_equal('mein tag: events for empty ids returns empty', mein_tag_events_for_ids(array()), array());
	is_equal('mein tag: events for ids without fetcher returns empty', mein_tag_events_for_ids(array(1)), array());

	/* Course row conversion */

	$course_row = array(
		'id' => 7,
		'name' => 'Logik, I',
		'typ_abkuerzung' => 'VL',
		'typ_name' => 'Vorlesung',
		'wochentag' => 'Mo',
		'stunde' => '1-2',
		'woche' => 'jede Woche',
		'erster_termin' => '2026-04-06',
		'semester_jahr' => 2026,
		'semester_typ' => 'Sommersemester',
		'raum_nummer' => 'A001',
		'gebaeude_abkuerzung' => 'GER',
		'hinweis' => 'Fällt aus',
		'last_change' => '2026-03-01 10:00:00'
	);
	$course_now = (new DateTimeImmutable('2026-04-06 07:00:00', $berlin))->getTimestamp();
	$course_events = mein_tag_events_from_course_rows(array($course_row), array(), $course_now, array('timezone' => 'Europe/Berlin', 'host' => 'example.org'));
	is_equal('mein tag: course row produces upcoming events', count($course_events) > 0 ? 1 : 0, 1);
	is_equal('mein tag: course row next event summary', $course_events[0]['summary'], 'VL, Logik, I');
	is_equal('mein tag: course row next event location', $course_events[0]['location'], 'GER, A001');
	is_equal('mein tag: course row next event date label', $course_events[0]['date_label'], 'Heute');
	is_equal('mein tag: course row next event countdown', $course_events[0]['countdown'], 'in 30 Min.');
	is_equal('mein tag: course row cancelled status', $course_events[0]['status'], 'cancelled');
	is_equal('mein tag: course row cancelled label', $course_events[0]['status_label'], 'Fällt aus');
	is_equal('mein tag: course row id annotation', $course_events[0]['course_id'], 7);
	is_equal('mein tag: invalid course rows skipped', mein_tag_events_from_course_rows(array(array(), 'x'), array(), $course_now, array('timezone' => 'Europe/Berlin')), array());

	$individual = array(
		7 => array(array('start' => '2026-04-06 12:00:00', 'end' => '2026-04-06 13:30:00', 'raum_nummer' => 'B202', 'gebaeude_abkuerzung' => 'ABS'))
	);
	$individual_events = mein_tag_events_from_course_rows(array($course_row), $individual, $course_now, array('timezone' => 'Europe/Berlin', 'host' => 'example.org'));
	is_equal('mein tag: individual dates override schedule', count($individual_events), 1);
	is_equal('mein tag: individual date location', $individual_events[0]['location'], 'ABS, B202');
	is_equal('mein tag: individual date countdown', $individual_events[0]['countdown'], 'in 5 Std.');

	/* Saved ids */

	$saved_cookie = isset($_COOKIE['additiver_stundenplan']) ? $_COOKIE['additiver_stundenplan'] : null;
	$saved_cookie_fallback = isset($_COOKIE['vvz_mein_stundenplan']) ? $_COOKIE['vvz_mein_stundenplan'] : null;
	unset($_COOKIE['additiver_stundenplan'], $_COOKIE['vvz_mein_stundenplan']);
	is_equal('mein tag: no saved cookie', mein_tag_load_saved_ids(), array());
	$_COOKIE['additiver_stundenplan'] = '1,2,bad,2';
	is_equal('mein tag: saved cookie parsed', mein_tag_load_saved_ids(), array(1, 2));
	unset($_COOKIE['additiver_stundenplan']);
	$_COOKIE['vvz_mein_stundenplan'] = '9,10';
	is_equal('mein tag: fallback cookie parsed', mein_tag_load_saved_ids(), array(9, 10));
	unset($_COOKIE['vvz_mein_stundenplan']);
	if($saved_cookie !== null) {
		$_COOKIE['additiver_stundenplan'] = $saved_cookie;
	}
	if($saved_cookie_fallback !== null) {
		$_COOKIE['vvz_mein_stundenplan'] = $saved_cookie_fallback;
	}

	/* Panel HTML */

	$panel = mein_tag_render_panel($normalized, array('now' => $now, 'timezone' => 'Europe/Berlin'));
	regex_matches('mein tag: panel root', $panel, '/^<section id="mein-tag" class="mein-tag"/');
	regex_matches('mein tag: panel has aria label', $panel, '/aria-label="Mein Tag"/');
	regex_matches('mein tag: panel has data attribute', $panel, '/data-mein-tag data-mein-tag-now="'.$now.'"/');
	regex_matches('mein tag: panel heading', $panel, '/<h2>Mein Tag<\/h2>/');
	regex_matches('mein tag: panel date', $panel, '/Dienstag, 15\.12\.2026/');
	regex_matches('mein tag: panel offline indicator hidden', $panel, '/class="mein-tag-offline" hidden/');
	regex_matches('mein tag: panel event list', $panel, '/<ul class="mein-tag-list">/');
	regex_matches('mein tag: panel next event class', $panel, '/class="mein-tag-event mein-tag-next mein-tag-running mein-tag-event-changed"/');
	regex_matches('mein tag: panel data timestamps', $panel, '/data-start-ts="[0-9]+" data-end-ts="[0-9]+"/');
	regex_matches('mein tag: panel time label', $panel, '/<span class="mein-tag-clock">09:00&ndash;11:00<\/span>/');
	regex_matches('mein tag: panel day label', $panel, '/<span class="mein-tag-day">Heute<\/span>/');
	regex_matches('mein tag: panel title', $panel, '/<div class="mein-tag-title">Laufend<\/div>/');
	regex_matches('mein tag: panel room', $panel, '/Raum: GER, A001/');
	regex_matches('mein tag: panel status badge', $panel, '/class="mein-tag-badge mein-tag-badge-changed">Ge&auml;ndert<\/span>/');
	regex_matches('mein tag: panel countdown', $panel, '/class="mein-tag-countdown" data-countdown-start="[0-9]+" data-countdown-end="[0-9]+">l&auml;uft noch 1 Std\.<\/span>/');
	regex_matches('mein tag: panel all day label', $panel, '/<span class="mein-tag-clock">Ganzt&auml;gig<\/span>/');
	regex_matches('mein tag: panel empty room fallback', $panel, '/Raum: Kein Raum angegeben/');
	regex_matches('mein tag: panel foot link', $panel, '/<a href="startseite\?create_stundenplan=1">Stundenplan bearbeiten<\/a>/');
	regex_matches('mein tag: panel updated time', $panel, '/Stand: 10:00/');

	$bad_timezone_panel = mein_tag_render_panel(array(), array('now' => $now, 'timezone' => 'Bad/Zone'));
	regex_matches('mein tag: panel falls back to default update time', $bad_timezone_panel, '/Stand: [0-9]{2}:[0-9]{2}/');

	$empty_panel = mein_tag_render_panel(array(), array('now' => $now, 'timezone' => 'Europe/Berlin'));
	regex_matches('mein tag: empty panel message', $empty_panel, '/Keine anstehenden Veranstaltungen/');
	regex_fails('mein tag: empty panel has no list', $empty_panel, '/mein-tag-list/');

	$escaped_panel = mein_tag_render_panel(array(array(
		'start_ts' => $now + 600,
		'end_ts' => $now + 1200,
		'summary' => '<script>alert(1)</script>',
		'location' => 'A & B',
		'status' => '',
		'status_label' => '',
		'countdown' => 'in 10 Min.',
		'date_label' => 'Heute',
		'time_label' => '10:10–10:20',
		'is_next' => true,
		'is_running' => false,
		'all_day' => false
	)), array('now' => $now, 'timezone' => 'Europe/Berlin'));
	regex_fails('mein tag: panel escapes summary', $escaped_panel, '/<script>/');
	regex_matches('mein tag: panel escapes summary entities', $escaped_panel, '/&lt;script&gt;alert\(1\)&lt;\/script&gt;/');
	regex_matches('mein tag: panel escapes location ampersand', $escaped_panel, '/Raum: A &amp; B/');

	/* Timetable sync marker */

	is_equal('mein tag: sync marker empty for no ids', mein_tag_sync_ids_html(array()), '');
	is_equal('mein tag: sync marker valid', mein_tag_sync_ids_html(array(3, 1, 3, 0)), '<span class="mein-tag-sync" data-mein-tag-ids="3,1" hidden></span>');

	/* Client source sanity checks */

	$js = file_get_contents(dirname(__DIR__).'/data/mein_tag.js');
	regex_matches('mein tag js: registers submit sync', $js, '/addEventListener\(\'submit\'/');
	regex_matches('mein tag js: uses cookie', $js, "/additiver_stundenplan/");
	regex_matches('mein tag js: updates countdowns', $js, '/updateCountdowns/');
	regex_matches('mein tag js: handles offline event', $js, '/addEventListener\(\'offline\'/');
	$sw = file_get_contents(dirname(__DIR__).'/sw.js');
	regex_matches('mein tag sw: precaches js asset', $sw, '/\.\/data\/mein_tag\.js/');
	regex_matches('mein tag sw: version bumped for asset update', $sw, "/VERSION = 'vvz-pwa-v2'/");
	$startseite_source = file_get_contents(dirname(__DIR__).'/startseite.php');
	regex_matches('mein tag integration: startseite renders panel', $startseite_source, '/mein_tag_render_panel\(/');
	$header_source = file_get_contents(dirname(__DIR__).'/header.php');
	regex_matches('mein tag integration: header loads js', $header_source, '/"mein_tag\.js"/');
	$css_source = file_get_contents(dirname(__DIR__).'/data/style.css');
	regex_matches('mein tag integration: css styles panel', $css_source, '/\.mein-tag\s*\{/');

?>
