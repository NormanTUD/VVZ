<?php

	require_once(__DIR__.'/ical_helpers.php');

	if(!function_exists('ical_fetch_course_rows')) {
		function ical_fetch_course_rows ($veranstaltung_ids) {
			$ids = ical_parse_id_list($veranstaltung_ids);
			if(!count($ids)) {
				return array();
			}
			$query = '
				SELECT
					`v`.`id`,
					`v`.`name`,
					`v`.`last_change`,
					`v`.`semester_id`,
					`vm`.`wochentag`,
					`vm`.`stunde`,
					`vm`.`woche`,
					`vm`.`erster_termin`,
					`vm`.`hinweis`,
					`vm`.`opal_link`,
					`vm`.`videolink`,
					`vt`.`abkuerzung` AS `typ_abkuerzung`,
					`vt`.`name` AS `typ_name`,
					`d`.`first_name` AS `dozent_vorname`,
					`d`.`last_name` AS `dozent_nachname`,
					`t`.`abkuerzung` AS `dozent_titel`,
					`r`.`raumnummer` AS `raum_nummer`,
					`g`.`abkuerzung` AS `gebaeude_abkuerzung`,
					`g`.`name` AS `gebaeude_name`,
					`g`.`latitude`,
					`g`.`longitude`,
					`s`.`jahr` AS `semester_jahr`,
					`s`.`typ` AS `semester_typ`
				FROM `veranstaltung` `v`
				LEFT JOIN `veranstaltung_metadaten` `vm` ON `vm`.`veranstaltung_id` = `v`.`id`
				LEFT JOIN `veranstaltungstyp` `vt` ON `vt`.`id` = `v`.`veranstaltungstyp_id`
				LEFT JOIN `dozent` `d` ON `d`.`id` = `v`.`dozent_id`
				LEFT JOIN `titel` `t` ON `t`.`id` = `d`.`titel_id`
				LEFT JOIN `raum` `r` ON `r`.`id` = `v`.`raum_id`
				LEFT JOIN `gebaeude` `g` ON `g`.`id` = COALESCE(`r`.`gebaeude_id`, `v`.`gebaeude_id`)
				LEFT JOIN `semester` `s` ON `s`.`id` = `v`.`semester_id`
				WHERE `v`.`id` IN ('.implode(',', $ids).')
				ORDER BY `v`.`id`
			';
			$result = rquery($query);
			$rows = array();
			while($row = mysqli_fetch_assoc($result)) {
				$rows[] = $row;
			}
			return $rows;
		}
	}

	if(!function_exists('ical_fetch_individual_dates')) {
		function ical_fetch_individual_dates ($veranstaltung_ids) {
			$ids = ical_parse_id_list($veranstaltung_ids);
			if(!count($ids)) {
				return array();
			}
			if(function_exists('table_exists') && !table_exists($GLOBALS['dbname'], 'einzelne_termine')) {
				return array();
			}
			$query = '
				SELECT
					`e`.`veranstaltung_id`,
					`e`.`start`,
					`e`.`end`,
					`r`.`raumnummer` AS `raum_nummer`,
					`g`.`abkuerzung` AS `gebaeude_abkuerzung`,
					`g`.`name` AS `gebaeude_name`,
					`g`.`latitude`,
					`g`.`longitude`
				FROM `einzelne_termine` `e`
				LEFT JOIN `raum` `r` ON `r`.`id` = `e`.`raum_id`
				LEFT JOIN `gebaeude` `g` ON `g`.`id` = `r`.`gebaeude_id`
				WHERE `e`.`veranstaltung_id` IN ('.implode(',', $ids).')
				ORDER BY `e`.`veranstaltung_id`, `e`.`start`
			';
			$result = rquery($query);
			$dates = array();
			while($row = mysqli_fetch_assoc($result)) {
				$id = (int)$row['veranstaltung_id'];
				if(!isset($dates[$id])) {
					$dates[$id] = array();
				}
				$dates[$id][] = $row;
			}
			return $dates;
		}
	}

	if(!function_exists('ical_fetch_exam_rows')) {
		function ical_fetch_exam_rows ($criteria = array()) {
			$veranstaltung_ids = ical_parse_id_list(isset($criteria['veranstaltung_ids']) ? $criteria['veranstaltung_ids'] : array());
			$pruefungsnummer_ids = ical_parse_id_list(isset($criteria['pruefungsnummer_ids']) ? $criteria['pruefungsnummer_ids'] : array());
			$pruefungsnummer_values = ical_parse_string_list(isset($criteria['pruefungsnummer_values']) ? $criteria['pruefungsnummer_values'] : array());
			$studiengang_id = ical_parse_single_id(isset($criteria['studiengang_id']) ? $criteria['studiengang_id'] : null);
			$semester_id = ical_parse_single_id(isset($criteria['semester_id']) ? $criteria['semester_id'] : null);

			$any_conditions = array();
			if(count($veranstaltung_ids)) {
				$any_conditions[] = '`pr`.`veranstaltung_id` IN ('.implode(',', $veranstaltung_ids).')';
			}
			if(count($pruefungsnummer_ids)) {
				$any_conditions[] = '`pr`.`pruefungsnummer_id` IN ('.implode(',', $pruefungsnummer_ids).')';
			}
			if(count($pruefungsnummer_values)) {
				$escaped_values = array();
				foreach($pruefungsnummer_values as $value) {
					$escaped_values[] = esc($value);
				}
				$any_conditions[] = '`pn`.`pruefungsnummer` IN ('.implode(',', $escaped_values).')';
			}
			if(!count($any_conditions) && $studiengang_id === null) {
				return array();
			}

			$where = array();
			if(count($any_conditions)) {
				$where[] = '('.implode(' OR ', $any_conditions).')';
			}
			if($studiengang_id !== null) {
				$where[] = '`m`.`studiengang_id` = '.esc($studiengang_id);
			}
			if($semester_id !== null) {
				$where[] = '`v`.`semester_id` = '.esc($semester_id);
			}
			$where[] = '`pr`.`date` IS NOT NULL AND `pr`.`date` <> "0000-00-00"';

			$query = '
				SELECT
					`pr`.`id`,
					`pr`.`date`,
					`pr`.`last_update`,
					`pr`.`veranstaltung_id`,
					`pn`.`pruefungsnummer`,
					`pt`.`name` AS `typ_name`,
					`m`.`name` AS `modul_name`,
					`v`.`name` AS `veranstaltung_name`,
					`r`.`raumnummer` AS `raum_nummer`,
					`g`.`abkuerzung` AS `gebaeude_abkuerzung`,
					`g`.`name` AS `gebaeude_name`,
					`g`.`latitude`,
					`g`.`longitude`,
					`d`.`first_name` AS `dozent_vorname`,
					`d`.`last_name` AS `dozent_nachname`,
					`t`.`abkuerzung` AS `dozent_titel`
				FROM `pruefung` `pr`
				JOIN `pruefungsnummer` `pn` ON `pn`.`id` = `pr`.`pruefungsnummer_id`
				LEFT JOIN `pruefungstyp` `pt` ON `pt`.`id` = `pn`.`pruefungstyp_id`
				LEFT JOIN `modul` `m` ON `m`.`id` = `pn`.`modul_id`
				LEFT JOIN `veranstaltung` `v` ON `v`.`id` = `pr`.`veranstaltung_id`
				LEFT JOIN `raum` `r` ON `r`.`id` = `pr`.`raum_id`
				LEFT JOIN `gebaeude` `g` ON `g`.`id` = `r`.`gebaeude_id`
				LEFT JOIN `dozent` `d` ON `d`.`id` = `v`.`dozent_id`
				LEFT JOIN `titel` `t` ON `t`.`id` = `d`.`titel_id`
				WHERE '.implode(' AND ', $where).'
				ORDER BY `pr`.`date`, `v`.`name`, `pn`.`pruefungsnummer`, `pr`.`id`
			';
			$result = rquery($query);
			$rows = array();
			while($row = mysqli_fetch_assoc($result)) {
				$rows[] = $row;
			}
			return $rows;
		}
	}

	if(!function_exists('ical_collect_events_from_criteria')) {
		function ical_collect_events_from_criteria ($criteria = array(), $options = array()) {
			$timezone = isset($options['timezone']) ? $options['timezone'] : (isset($GLOBALS['timezone_name']) ? $GLOBALS['timezone_name'] : 'Europe/Berlin');
			$host = isset($options['host']) ? $options['host'] : (isset($_SERVER['HTTP_HOST']) ? $_SERVER['HTTP_HOST'] : 'localhost');
			$event_options = array('timezone' => $timezone, 'host' => $host);

			$veranstaltung_ids = ical_parse_id_list(isset($criteria['veranstaltung_ids']) ? $criteria['veranstaltung_ids'] : array());
			$events = array();
			if(count($veranstaltung_ids)) {
				$course_rows = ical_fetch_course_rows($veranstaltung_ids);
				$individual_dates = ical_fetch_individual_dates($veranstaltung_ids);
				foreach($course_rows as $row) {
					$id = (int)$row['id'];
					$course_dates = isset($individual_dates[$id]) ? $individual_dates[$id] : array();
					foreach(ical_course_row_to_events($row, $course_dates, $event_options) as $event) {
						$events[] = $event;
					}
				}
			}

			$include_event_exams = !array_key_exists('include_event_exams', $criteria) || $criteria['include_event_exams'];
			$exam_criteria = array(
				'veranstaltung_ids' => $include_event_exams ? $veranstaltung_ids : array(),
				'pruefungsnummer_ids' => isset($criteria['pruefungsnummer_ids']) ? $criteria['pruefungsnummer_ids'] : array(),
				'pruefungsnummer_values' => isset($criteria['pruefungsnummer_values']) ? $criteria['pruefungsnummer_values'] : array(),
				'studiengang_id' => isset($criteria['studiengang_id']) ? $criteria['studiengang_id'] : null,
				'semester_id' => isset($criteria['semester_id']) ? $criteria['semester_id'] : null
			);
			$exam_rows = ical_fetch_exam_rows($exam_criteria);
			foreach($exam_rows as $row) {
				foreach(ical_exam_row_to_events($row, $event_options) as $event) {
					$events[] = $event;
				}
			}

			return $events;
		}
	}

	if(!function_exists('ical_response_for_params')) {
		function ical_response_for_params ($params = array(), $options = array()) {
			$veranstaltung_ids = ical_parse_id_list(isset($params['veranstaltung']) ? $params['veranstaltung'] : array());
			$pruefungsnummer_ids = ical_parse_id_list(isset($params['pruefungsnummer_id']) ? $params['pruefungsnummer_id'] : array());
			$pruefungsnummer_values = ical_parse_string_list(isset($params['pruefungsnummer']) ? $params['pruefungsnummer'] : array());
			$studiengang_id = ical_parse_single_id(isset($params['studiengang']) ? $params['studiengang'] : null);
			$semester_id = ical_parse_single_id(isset($params['semester']) ? $params['semester'] : null);
			$include_event_exams = !isset($params['exams']) || (string)$params['exams'] !== '0';

			$has_exam_filters = count($pruefungsnummer_ids) || count($pruefungsnummer_values) || $studiengang_id !== null;
			if(count($veranstaltung_ids) && $has_exam_filters) {
				$calendar_name = 'Stundenplan und Prüfungstermine';
			} else if(count($veranstaltung_ids)) {
				$calendar_name = 'Stundenplan';
			} else if($has_exam_filters) {
				$calendar_name = 'Prüfungstermine';
			} else {
				$calendar_name = 'Vorlesungsverzeichnis';
			}

			$criteria = array(
				'veranstaltung_ids' => $veranstaltung_ids,
				'pruefungsnummer_ids' => $pruefungsnummer_ids,
				'pruefungsnummer_values' => $pruefungsnummer_values,
				'studiengang_id' => $studiengang_id,
				'semester_id' => $semester_id,
				'include_event_exams' => $include_event_exams
			);
			$timezone = isset($options['timezone']) ? $options['timezone'] : (isset($GLOBALS['timezone_name']) ? $GLOBALS['timezone_name'] : 'Europe/Berlin');
			$host = isset($options['host']) ? $options['host'] : (isset($_SERVER['HTTP_HOST']) ? $_SERVER['HTTP_HOST'] : 'localhost');
			$events = ical_collect_events_from_criteria($criteria, array('timezone' => $timezone, 'host' => $host));

			$calendar_options = array(
				'calendar_name' => $calendar_name,
				'timezone' => $timezone,
				'host' => $host,
				'prod_id' => '-//'.(isset($GLOBALS['university_name']) ? $GLOBALS['university_name'] : 'VVZ').'//Vorlesungsverzeichnis//DE'
			);
			if(isset($options['now'])) {
				$calendar_options['now'] = $options['now'];
			}
			$body = ical_build_calendar($events, $calendar_options);

			return array(
				'body' => $body,
				'calendar_name' => $calendar_name,
				'filename' => ical_slug_filename($calendar_name),
				'event_count' => count($events),
				'download' => !empty($params['download']) && (string)$params['download'] !== '0'
			);
		}
	}

	if(!function_exists('ical_send_response')) {
		function ical_send_response ($response) {
			$disposition = !empty($response['download']) ? 'attachment' : 'inline';
			header('Content-Type: text/calendar; charset=utf-8');
			header('Content-Disposition: '.$disposition.'; filename="'.str_replace('"', '', $response['filename']).'"');
			header('Cache-Control: public, max-age=900');
			header('X-Content-Type-Options: nosniff');
			print $response['body'];
		}
	}

	if(!function_exists('create_event_file')) {
		function create_event_file ($veranstaltungen, $options = array()) {
			$include_exams = !array_key_exists('include_exams', $options) || $options['include_exams'];
			$response = ical_response_for_params(
				array(
					'veranstaltung' => $veranstaltungen,
					'exams' => $include_exams ? '1' : '0'
				),
				array(
					'host' => isset($options['host']) ? $options['host'] : (isset($_SERVER['HTTP_HOST']) ? $_SERVER['HTTP_HOST'] : 'localhost'),
					'timezone' => isset($options['timezone']) ? $options['timezone'] : (isset($GLOBALS['timezone_name']) ? $GLOBALS['timezone_name'] : 'Europe/Berlin')
				)
			);
			return $response['body'];
		}
	}

?>
