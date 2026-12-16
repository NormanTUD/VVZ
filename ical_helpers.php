<?php

	if(!function_exists('ical_escape_text')) {
		function ical_escape_text ($value) {
			$value = (string)$value;
			$value = str_replace(array("\r\n", "\r"), "\n", $value);
			$value = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F]/', '', $value);
			$value = str_replace('\\', '\\\\', $value);
			$value = str_replace(array(';', ','), array('\\;', '\\,'), $value);
			$value = str_replace("\n", '\\n', $value);
			return $value;
		}
	}

	if(!function_exists('ical_fold_line')) {
		function ical_fold_line ($line, $limit = 75) {
			$line = (string)$line;
			if($limit < 10) {
				$limit = 10;
			}

			$parts = array();
			$max = $limit;
			while(strlen($line) > $max) {
				$cut = $max;
				while($cut > 0 && (ord($line[$cut]) & 0xC0) === 0x80) {
					$cut--;
				}
				if($cut === 0) {
					$cut = $max;
				}
				$parts[] = substr($line, 0, $cut);
				$line = substr($line, $cut);
				$max = $limit - 1;
			}
			$parts[] = $line;

			return implode("\r\n ", $parts);
		}
	}

	if(!function_exists('ical_datetime_to_utc')) {
		function ical_datetime_to_utc ($datetime, $timezone = 'UTC') {
			$datetime = trim((string)$datetime);
			if($datetime === '') {
				return null;
			}
			try {
				$tz = new DateTimeZone($timezone ?: 'UTC');
				$date = new DateTimeImmutable($datetime, $tz);
				return $date->setTimezone(new DateTimeZone('UTC'))->format('Ymd\THis\Z');
			} catch (\Throwable $e) {
				return null;
			}
		}
	}

	if(!function_exists('ical_date_to_ics')) {
		function ical_date_to_ics ($date) {
			$date = trim((string)$date);
			if(!preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $date, $matches)) {
				return null;
			}
			if(!checkdate((int)$matches[2], (int)$matches[3], (int)$matches[1])) {
				return null;
			}
			return $matches[1].$matches[2].$matches[3];
		}
	}

	if(!function_exists('ical_next_date')) {
		function ical_next_date ($date, $days = 1) {
			if(ical_date_to_ics($date) === null) {
				return null;
			}
			try {
				$date_object = new DateTimeImmutable($date.' 00:00:00', new DateTimeZone('UTC'));
				return $date_object->modify('+'.(int)$days.' day')->format('Y-m-d');
			} catch (\Throwable $e) {
				return null;
			}
		}
	}

	if(!function_exists('ical_timeslot_range')) {
		function ical_timeslot_range ($stunde) {
			$times = array(
				'0' => array('05:40', '07:10'),
				'1' => array('07:30', '09:00'),
				'2' => array('09:20', '10:50'),
				'3' => array('11:10', '12:40'),
				'4' => array('13:00', '14:30'),
				'5' => array('14:50', '16:20'),
				'6' => array('16:40', '18:10'),
				'7' => array('18:30', '20:00'),
				'8' => array('20:20', '21:50'),
				'9' => array('22:10', '23:40')
			);

			$stunde = trim((string)$stunde);
			$from = null;
			$to = null;
			if(preg_match('/^(\d+)-(\d+)$/', $stunde, $matches)) {
				$from = $matches[1];
				$to = $matches[2];
			} else if(preg_match('/^(\d+)$/', $stunde, $matches)) {
				$from = $matches[1];
				$to = $matches[1];
			}

			if($from === null || $to === null || !isset($times[$from]) || !isset($times[$to])) {
				return null;
			}
			return array($times[$from][0], $times[$to][1]);
		}
	}

	if(!function_exists('ical_weekday_number')) {
		function ical_weekday_number ($wochentag) {
			$map = array(
				'Mo' => 1,
				'Di' => 2,
				'Mi' => 3,
				'Do' => 4,
				'Fr' => 5,
				'Sa' => 6,
				'So' => 7
			);
			return isset($map[$wochentag]) ? $map[$wochentag] : null;
		}
	}

	if(!function_exists('ical_parse_id_list')) {
		function ical_parse_id_list ($input, $max = 500) {
			$max = (int)$max;
			if($max < 1) {
				return array();
			}
			$items = is_array($input) ? $input : array($input);
			$result = array();
			foreach($items as $item) {
				if(is_array($item)) {
					foreach(ical_parse_id_list($item, $max) as $nested_id) {
						if(!in_array($nested_id, $result, true)) {
							$result[] = $nested_id;
							if(count($result) >= $max) {
								return $result;
							}
						}
					}
					continue;
				}
				if(!is_scalar($item)) {
					continue;
				}
				foreach(preg_split('/[\s,;]+/', (string)$item) as $part) {
					$part = trim($part);
					if($part === '' || !preg_match('/^\d+$/', $part)) {
						continue;
					}
					$id = (int)$part;
					if($id <= 0 || in_array($id, $result, true)) {
						continue;
					}
					$result[] = $id;
					if(count($result) >= $max) {
						return $result;
					}
				}
			}
			return $result;
		}
	}

	if(!function_exists('ical_parse_single_id')) {
		function ical_parse_single_id ($value) {
			if(!is_scalar($value)) {
				return null;
			}
			$value = trim((string)$value);
			if($value === '' || !preg_match('/^\d+$/', $value)) {
				return null;
			}
			$value = (int)$value;
			return $value > 0 ? $value : null;
		}
	}

	if(!function_exists('ical_parse_string_list')) {
		function ical_parse_string_list ($input, $max = 200) {
			$max = (int)$max;
			if($max < 1) {
				return array();
			}
			$items = is_array($input) ? $input : array($input);
			$result = array();
			foreach($items as $item) {
				if(is_array($item)) {
					foreach(ical_parse_string_list($item, $max) as $nested_value) {
						if(!in_array($nested_value, $result, true)) {
							$result[] = $nested_value;
							if(count($result) >= $max) {
								return $result;
							}
						}
					}
					continue;
				}
				if(!is_scalar($item)) {
					continue;
				}
				foreach(preg_split('/[,;\r\n]+/', (string)$item) as $part) {
					$part = trim($part);
					if($part === '' || strlen($part) > 200) {
						continue;
					}
					if(!in_array($part, $result, true)) {
						$result[] = $part;
						if(count($result) >= $max) {
							return $result;
						}
					}
				}
			}
			return $result;
		}
	}

	if(!function_exists('ical_slug_filename')) {
		function ical_slug_filename ($name, $date = null) {
			$slug = strtolower((string)$name);
			$slug = str_replace(array('ä', 'ö', 'ü', 'ß'), array('ae', 'oe', 'ue', 'ss'), $slug);
			$slug = preg_replace('/[^a-z0-9]+/', '-', $slug);
			$slug = trim($slug, '-');
			if($slug === '') {
				$slug = 'kalender';
			}
			$date = $date === null ? date('Y-m-d') : $date;
			return $slug.'-'.$date.'.ics';
		}
	}

	if(!function_exists('ical_event_location_from_row')) {
		function ical_event_location_from_row ($row) {
			$building = isset($row['gebaeude_abkuerzung']) && $row['gebaeude_abkuerzung'] !== '' ? $row['gebaeude_abkuerzung'] : (isset($row['gebaeude_name']) ? $row['gebaeude_name'] : '');
			$room = isset($row['raum_nummer']) && $row['raum_nummer'] !== '' ? $row['raum_nummer'] : '';
			if($building !== '' && $room !== '') {
				return $building.', '.$room;
			}
			if($building !== '') {
				return $building;
			}
			return $room;
		}
	}

	if(!function_exists('ical_event_geo_from_row')) {
		function ical_event_geo_from_row ($row) {
			if(isset($row['latitude'], $row['longitude']) && $row['latitude'] !== null && $row['longitude'] !== null && $row['latitude'] !== '' && $row['longitude'] !== '') {
				return $row['latitude'].';'.$row['longitude'];
			}
			return null;
		}
	}

	if(!function_exists('ical_course_description')) {
		function ical_course_description ($row) {
			$lines = array();
			$dozent = trim((isset($row['dozent_titel']) ? $row['dozent_titel'].' ' : '').(isset($row['dozent_vorname']) ? $row['dozent_vorname'] : '').' '.(isset($row['dozent_nachname']) ? $row['dozent_nachname'] : ''));
			if($dozent !== '') {
				$lines[] = 'Dozent: '.$dozent;
			}
			if(!empty($row['typ_name'])) {
				$lines[] = 'Veranstaltungstyp: '.$row['typ_name'];
			}
			if(!empty($row['woche'])) {
				$lines[] = 'Rhythmus: '.$row['woche'];
			}
			if(!empty($row['hinweis'])) {
				$lines[] = 'Hinweis: '.$row['hinweis'];
			}
			return implode("\n", $lines);
		}
	}

	if(!function_exists('ical_course_row_to_events')) {
		function ical_course_row_to_events ($row, $individual_dates = array(), $options = array()) {
			if(!is_array($row) || empty($row['name'])) {
				return array();
			}
			$timezone = isset($options['timezone']) ? $options['timezone'] : (isset($GLOBALS['timezone_name']) ? $GLOBALS['timezone_name'] : 'Europe/Berlin');
			$host = isset($options['host']) ? $options['host'] : 'localhost';
			$host = preg_replace('/[^A-Za-z0-9.\-]/', '_', (string)$host);
			if($host === '') {
				$host = 'localhost';
			}

			$course_id = isset($row['id']) ? (int)$row['id'] : 0;
			$summary = !empty($row['typ_abkuerzung']) ? $row['typ_abkuerzung'].', '.$row['name'] : $row['name'];
			$description = ical_course_description($row);
			$location = ical_event_location_from_row($row);
			$geo = ical_event_geo_from_row($row);
			$url = !empty($row['opal_link']) ? $row['opal_link'] : (!empty($row['videolink']) ? $row['videolink'] : null);
			$last_modified = !empty($row['last_change']) ? $row['last_change'] : null;

			$make_event = function ($uid, $start, $end, $extra = array()) use ($summary, $description, $location, $geo, $url, $timezone, $last_modified) {
				$event = array(
					'uid' => $uid,
					'summary' => $summary,
					'description' => $description,
					'location' => $location,
					'geo' => $geo,
					'url' => $url,
					'timezone' => $timezone,
					'last_modified' => $last_modified,
					'categories' => 'Lehrveranstaltung'
				);
				if(isset($extra['all_day']) && $extra['all_day']) {
					$event['all_day'] = true;
					$event['start_date'] = $extra['start_date'];
					$event['end_date'] = $extra['end_date'];
				} else {
					$event['start'] = $start;
					$event['end'] = $end;
				}
				if(isset($extra['location']) && $extra['location'] !== '') {
					$event['location'] = $extra['location'];
				}
				if(isset($extra['geo']) && $extra['geo'] !== null) {
					$event['geo'] = $extra['geo'];
				}
				if(isset($extra['description_suffix']) && $extra['description_suffix'] !== '') {
					$event['description'] = trim($event['description']."\n".$extra['description_suffix']);
				}
				return $event;
			};

			if(is_array($individual_dates) && count($individual_dates)) {
				$events = array();
				foreach($individual_dates as $termin) {
					$start = trim((isset($termin['start']) ? $termin['start'] : '').'');
					$end = trim((isset($termin['end']) ? $termin['end'] : '').'');
					if($start === '' || $end === '') {
						continue;
					}
					$start_utc = ical_datetime_to_utc($start, $timezone);
					if($start_utc === null) {
						continue;
					}
					$termin_location = ical_event_location_from_row($termin);
					$termin_geo = ical_event_geo_from_row($termin);
					$events[] = $make_event(
						'veranstaltung-'.$course_id.'-'.str_replace('Z', '', $start_utc).'@'.$host,
						$start,
						$end,
						array('location' => $termin_location, 'geo' => $termin_geo)
					);
				}
				return $events;
			}

			$times = ical_timeslot_range(isset($row['stunde']) ? $row['stunde'] : '');
			$weekday = ical_weekday_number(isset($row['wochentag']) ? $row['wochentag'] : '');
			$woche = isset($row['woche']) ? (string)$row['woche'] : 'jede Woche';
			$erster_termin = !empty($row['erster_termin']) && ical_date_to_ics($row['erster_termin']) !== null ? $row['erster_termin'] : null;

			$semester_start = null;
			$semester_end = null;
			if(!empty($row['semester_jahr']) && !empty($row['semester_typ'])) {
				$semester_range = null;
				if($row['semester_typ'] === 'Wintersemester') {
					$semester_range = array($row['semester_jahr'].'-10-01', ((int)$row['semester_jahr'] + 1).'-03-31');
				} else if($row['semester_typ'] === 'Sommersemester') {
					$semester_range = array($row['semester_jahr'].'-04-01', $row['semester_jahr'].'-09-30');
				}
				if($semester_range !== null && ical_date_to_ics($semester_range[0]) !== null && ical_date_to_ics($semester_range[1]) !== null) {
					$semester_start = $semester_range[0];
					$semester_end = $semester_range[1];
				}
			}

			if($woche === 'keine Angabe' || $weekday === null || $times === null) {
				$block_date = $erster_termin !== null ? $erster_termin : $semester_start;
				if($block_date === null) {
					return array();
				}
				$suffix = $woche === 'keine Angabe' ? 'Blockveranstaltung' : '';
				if($times !== null) {
					$start_utc = ical_datetime_to_utc($block_date.' '.$times[0].':00', $timezone);
					if($start_utc === null) {
						return array();
					}
					$uid = 'veranstaltung-'.$course_id.'-'.str_replace('Z', '', $start_utc).'@'.$host;
					return array($make_event($uid, $block_date.' '.$times[0].':00', $block_date.' '.$times[1].':00', array('description_suffix' => $suffix)));
				}
				$end_date = ical_next_date($block_date);
				if($end_date === null) {
					return array();
				}
				$uid = 'veranstaltung-'.$course_id.'-block-'.str_replace('-', '', $block_date).'@'.$host;
				return array($make_event($uid, null, null, array('all_day' => true, 'start_date' => $block_date, 'end_date' => $end_date, 'description_suffix' => $suffix)));
			}

			if($semester_start === null || $semester_end === null) {
				if($erster_termin === null) {
					return array();
				}
				$semester_start = $erster_termin;
				$semester_end = ical_next_date($erster_termin, 180);
				if($semester_end === null) {
					return array();
				}
			}

			$lower_bound = $semester_start;
			if($erster_termin !== null && $erster_termin > $lower_bound) {
				$lower_bound = $erster_termin;
			}
			if($lower_bound > $semester_end) {
				// Termin liegt außerhalb des Semesterfensters (z.B. bewusst weit in der Zukunft gesetzter erster Termin):
				// trotzdem ab dem ersten Termin einen gültigen Kalendereintrag erzeugen.
				if($erster_termin === null) {
					return array();
				}
				$semester_start = $erster_termin;
				$fallback_end = ical_next_date($erster_termin, 180);
				$semester_end = $fallback_end !== null ? $fallback_end : $erster_termin;
				$lower_bound = $erster_termin;
			}

			try {
				$cursor = new DateTimeImmutable($lower_bound.' 00:00:00', new DateTimeZone('UTC'));
				$end_object = new DateTimeImmutable($semester_end.' 00:00:00', new DateTimeZone('UTC'));
			} catch (\Throwable $e) {
				return array();
			}

			$current_weekday = (int)$cursor->format('N');
			$delta = ($weekday - $current_weekday + 7) % 7;
			if($delta > 0) {
				$cursor = $cursor->modify('+'.$delta.' day');
			}

			$events = array();
			$iterations = 0;
			while($cursor <= $end_object && $iterations < 100) {
				$iterations++;
				$date_string = $cursor->format('Y-m-d');
				$include = true;
				$week_number = (int)$cursor->format('W');
				if($woche === 'gerade Woche' && ($week_number % 2) !== 0) {
					$include = false;
				} else if($woche === 'ungerade Woche' && ($week_number % 2) !== 1) {
					$include = false;
				}

				if($include) {
					$local_start = $date_string.' '.$times[0].':00';
					$local_end = $date_string.' '.$times[1].':00';
					$start_utc = ical_datetime_to_utc($local_start, $timezone);
					if($start_utc !== null) {
						$events[] = $make_event(
							'veranstaltung-'.$course_id.'-'.str_replace('Z', '', $start_utc).'@'.$host,
							$local_start,
							$local_end
						);
					}
				}
				$cursor = $cursor->modify('+7 day');
			}

			return $events;
		}
	}

	if(!function_exists('ical_exam_row_to_events')) {
		function ical_exam_row_to_events ($row, $options = array()) {
			if(!is_array($row) || empty($row['date'])) {
				return array();
			}
			$date = trim((string)$row['date']);
			if(ical_date_to_ics($date) === null) {
				return array();
			}
			$timezone = isset($options['timezone']) ? $options['timezone'] : (isset($GLOBALS['timezone_name']) ? $GLOBALS['timezone_name'] : 'Europe/Berlin');
			$host = isset($options['host']) ? $options['host'] : 'localhost';
			$host = preg_replace('/[^A-Za-z0-9.\-]/', '_', (string)$host);
			if($host === '') {
				$host = 'localhost';
			}

			$summary_parts = array('Prüfung');
			if(!empty($row['pruefungsnummer'])) {
				$summary_parts[0] .= ' '.$row['pruefungsnummer'];
			}
			if(!empty($row['modul_name'])) {
				$summary_parts[] = $row['modul_name'];
			} else if(!empty($row['veranstaltung_name'])) {
				$summary_parts[] = $row['veranstaltung_name'];
			}
			$summary = implode(': ', array_slice($summary_parts, 0, 2));
			if(!empty($row['typ_name'])) {
				$summary .= ' ('.$row['typ_name'].')';
			}

			$description_lines = array();
			if(!empty($row['pruefungsnummer'])) {
				$description_lines[] = 'Prüfungsnummer: '.$row['pruefungsnummer'];
			}
			if(!empty($row['veranstaltung_name'])) {
				$description_lines[] = 'Veranstaltung: '.$row['veranstaltung_name'];
			}
			$dozent = trim((isset($row['dozent_titel']) ? $row['dozent_titel'].' ' : '').(isset($row['dozent_vorname']) ? $row['dozent_vorname'] : '').' '.(isset($row['dozent_nachname']) ? $row['dozent_nachname'] : ''));
			if($dozent !== '') {
				$description_lines[] = 'Dozent: '.$dozent;
			}

			$end_date = ical_next_date($date);
			if($end_date === null) {
				return array();
			}
			$exam_id = isset($row['id']) ? (int)$row['id'] : 0;
			$event = array(
				'uid' => 'pruefung-'.$exam_id.'@'.$host,
				'summary' => $summary,
				'description' => implode("\n", $description_lines),
				'location' => ical_event_location_from_row($row),
				'geo' => ical_event_geo_from_row($row),
				'all_day' => true,
				'start_date' => $date,
				'end_date' => $end_date,
				'timezone' => $timezone,
				'categories' => 'Prüfung',
				'last_modified' => !empty($row['last_update']) ? $row['last_update'] : null
			);
			return array($event);
		}
	}

	if(!function_exists('ical_build_calendar')) {
		function ical_build_calendar ($events, $options = array()) {
			$calendar_name = isset($options['calendar_name']) ? (string)$options['calendar_name'] : 'Vorlesungsverzeichnis';
			$timezone = isset($options['timezone']) ? (string)$options['timezone'] : (isset($GLOBALS['timezone_name']) ? $GLOBALS['timezone_name'] : 'Europe/Berlin');
			$prod_id = isset($options['prod_id']) ? (string)$options['prod_id'] : '-//'.(isset($GLOBALS['university_name']) ? $GLOBALS['university_name'] : 'VVZ').'//Vorlesungsverzeichnis//DE';
			$host = isset($options['host']) ? preg_replace('/[^A-Za-z0-9.\-]/', '_', (string)$options['host']) : 'localhost';
			if($host === '') {
				$host = 'localhost';
			}
			$now = isset($options['now']) ? (int)$options['now'] : time();
			$dtstamp = gmdate('Ymd\THis\Z', $now);

			$lines = array();
			$lines[] = 'BEGIN:VCALENDAR';
			$lines[] = 'PRODID:'.$prod_id;
			$lines[] = 'VERSION:2.0';
			$lines[] = 'CALSCALE:GREGORIAN';
			$lines[] = 'METHOD:PUBLISH';
			$lines[] = 'X-WR-CALNAME:'.ical_escape_text($calendar_name);
			$lines[] = 'X-WR-TIMEZONE:'.$timezone;
			$lines[] = 'REFRESH-INTERVAL;VALUE=DURATION:PT1H';
			$lines[] = 'X-PUBLISHED-TTL:PT1H';

			$index = 0;
			foreach($events as $event) {
				$index++;
				if(!is_array($event)) {
					continue;
				}
				$summary = isset($event['summary']) ? (string)$event['summary'] : '';
				if($summary === '') {
					continue;
				}
				$event_timezone = isset($event['timezone']) ? $event['timezone'] : $timezone;
				$all_day = !empty($event['all_day']);
				if($all_day) {
					$start_date = isset($event['start_date']) ? $event['start_date'] : '';
					$end_date = isset($event['end_date']) ? $event['end_date'] : null;
					if(ical_date_to_ics($start_date) === null) {
						continue;
					}
					if($end_date === null || ical_date_to_ics($end_date) === null) {
						$end_date = ical_next_date($start_date);
					}
					if($end_date <= $start_date) {
						$end_date = ical_next_date($start_date);
					}
				} else {
					$start = isset($event['start']) ? $event['start'] : '';
					$end = isset($event['end']) ? $event['end'] : '';
					$start_utc = ical_datetime_to_utc($start, $event_timezone);
					$end_utc = ical_datetime_to_utc($end, $event_timezone);
					if($start_utc === null || $end_utc === null) {
						continue;
					}
				}

				$uid = isset($event['uid']) && $event['uid'] !== '' ? $event['uid'] : 'event-'.$index.'@'.$host;
				$lines[] = 'BEGIN:VEVENT';
				$lines[] = 'UID:'.ical_escape_text($uid);
				$lines[] = 'DTSTAMP:'.$dtstamp;
				if(!empty($event['last_modified'])) {
					$last_modified = ical_datetime_to_utc($event['last_modified'], $event_timezone);
					if($last_modified !== null) {
						$lines[] = 'LAST-MODIFIED:'.$last_modified;
					}
				}
				if($all_day) {
					$lines[] = 'DTSTART;VALUE=DATE:'.ical_date_to_ics($start_date);
					$lines[] = 'DTEND;VALUE=DATE:'.ical_date_to_ics($end_date);
				} else {
					$lines[] = 'DTSTART:'.$start_utc;
					$lines[] = 'DTEND:'.$end_utc;
				}
				if(!empty($event['rrule'])) {
					$lines[] = 'RRULE:'.$event['rrule'];
				}
				$lines[] = 'SUMMARY:'.ical_escape_text($summary);
				if(!empty($event['description'])) {
					$lines[] = 'DESCRIPTION:'.ical_escape_text($event['description']);
				}
				if(!empty($event['location'])) {
					$lines[] = 'LOCATION:'.ical_escape_text($event['location']);
				}
				if(!empty($event['geo'])) {
					$lines[] = 'GEO:'.str_replace(array("\r", "\n"), '', $event['geo']);
				}
				if(!empty($event['url'])) {
					$lines[] = 'URL:'.str_replace(array("\r", "\n"), '', $event['url']);
				}
				if(!empty($event['categories'])) {
					$lines[] = 'CATEGORIES:'.ical_escape_text($event['categories']);
				}
				$lines[] = 'STATUS:'.(!empty($event['status']) ? $event['status'] : 'CONFIRMED');
				$lines[] = 'TRANSP:OPAQUE';
				$lines[] = 'END:VEVENT';
			}

			$lines[] = 'END:VCALENDAR';

			$output = '';
			foreach($lines as $line) {
				$output .= ical_fold_line($line)."\r\n";
			}
			return $output;
		}
	}

	if(!function_exists('vvz_ical_base_url')) {
		function vvz_ical_base_url ($server = null) {
			$server = is_array($server) ? $server : $_SERVER;
			$https = (!empty($server['HTTPS']) && $server['HTTPS'] !== 'off')
				|| (isset($server['HTTP_X_FORWARDED_PROTO']) && strtolower((string)$server['HTTP_X_FORWARDED_PROTO']) === 'https')
				|| (isset($server['SERVER_PORT']) && (int)$server['SERVER_PORT'] === 443);
			$scheme = $https ? 'https' : 'http';
			$host = isset($server['HTTP_HOST']) && $server['HTTP_HOST'] !== '' ? $server['HTTP_HOST'] : (isset($server['SERVER_NAME']) ? $server['SERVER_NAME'] : 'localhost');
			$uri = isset($server['REQUEST_URI']) ? $server['REQUEST_URI'] : (isset($server['SCRIPT_NAME']) ? $server['SCRIPT_NAME'] : '/');
			$path = parse_url($uri, PHP_URL_PATH);
			if(!$path) {
				$path = '/';
			}
			if(preg_match('#^(/v/[a-z0-9_-]+)(?:/|$)#i', $path, $matches)) {
				$base = $matches[1].'/';
			} else {
				$directory = rtrim(str_replace('\\', '/', dirname($path)), '/');
				$base = $directory === '' ? '/' : $directory.'/';
				if($path !== '/' && substr($path, -1) === '/' && $directory === '') {
					$base = '/';
				}
			}
			return $scheme.'://'.$host.$base;
		}
	}

	if(!function_exists('vvz_ical_absolute_url')) {
		function vvz_ical_absolute_url ($params = array(), $server = null, $script = 'ical.php') {
			$params = array_filter($params, function ($value) {
				return $value !== null && $value !== '';
			});
			$query = http_build_query($params, '', '&', PHP_QUERY_RFC3986);
			return vvz_ical_base_url($server).$script.($query !== '' ? '?'.$query : '');
		}
	}

	if(!function_exists('vvz_ical_webcal_url')) {
		function vvz_ical_webcal_url ($params = array(), $server = null, $script = 'ical.php') {
			return preg_replace('#^https?://#i', 'webcal://', vvz_ical_absolute_url($params, $server, $script));
		}
	}

	if(!function_exists('vvz_ical_relative_url')) {
		function vvz_ical_relative_url ($params = array(), $script = 'ical.php') {
			$params = array_filter($params, function ($value) {
				return $value !== null && $value !== '';
			});
			$query = http_build_query($params, '', '&', PHP_QUERY_RFC3986);
			return $script.($query !== '' ? '?'.$query : '');
		}
	}

	if(!function_exists('vvz_ical_links_html')) {
		function vvz_ical_links_html ($params = array(), $label = '') {
			$download_params = $params;
			$download_params['download'] = '1';
			$download_url = vvz_ical_relative_url($download_params);
			$webcal_url = vvz_ical_webcal_url($params);
			$html = '<span class="ical_links">';
			if($label !== '') {
				$html .= '<span class="ical_label">'.htmlentities($label, ENT_QUOTES, 'UTF-8').':</span> ';
			}
			$html .= '<a class="button_like ical_download_link" href="'.htmlentities($download_url, ENT_QUOTES, 'UTF-8').'">ICS herunterladen</a>';
			$html .= '<a class="button_like ical_subscribe_link" href="'.htmlentities($webcal_url, ENT_QUOTES, 'UTF-8').'" title="Kalender abonnieren und automatisch aktualisieren">Kalender abonnieren</a>';
			$html .= '</span>';
			return $html;
		}
	}

?>
