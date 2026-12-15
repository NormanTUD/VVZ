<?php
	require_once(__DIR__.'/ical_helpers.php');

	if(!function_exists('mein_tag_status_from_row')) {
		function mein_tag_status_from_row ($row, $now = null) {
			$now = $now === null ? time() : (int)$now;
			$hinweis = isset($row['hinweis']) ? (string)$row['hinweis'] : '';
			if(preg_match('/f(?:ä|ae)llt\s+aus|entf(?:ä|ae)llt|abgesagt|findet\s+nicht\s+statt|keine\s+veranstaltung/i', $hinweis)) {
				return array('status' => 'cancelled', 'label' => 'Fällt aus');
			}
			$changed = false;
			if(preg_match('/ge(?:ä|ae)ndert|verschoben|neuer\s+raum|raum(?:ä|ae)nderung|achtung|wichtig/i', $hinweis)) {
				$changed = true;
			}
			if(!empty($row['last_change'])) {
				$last_change = strtotime((string)$row['last_change']);
				if($last_change !== false && $last_change >= $now - 7 * 86400 && $last_change <= $now + 86400) {
					$changed = true;
				}
			}
			if($changed) {
				return array('status' => 'changed', 'label' => 'Geändert');
			}
			return array('status' => '', 'label' => '');
		}
	}

	if(!function_exists('mein_tag_format_countdown')) {
		function mein_tag_format_countdown ($target_ts, $now_ts) {
			$diff = (int)$target_ts - (int)$now_ts;
			if($diff <= 0) {
				return 'jetzt';
			}
			if($diff < 3600) {
				return 'in '.max(1, (int)ceil($diff / 60)).' Min.';
			}
			if($diff < 86400) {
				$hours = (int)floor($diff / 3600);
				$minutes = (int)floor(($diff % 3600) / 60);
				return 'in '.$hours.' Std.'.($minutes > 0 ? ' '.$minutes.' Min.' : '');
			}
			$days = (int)floor($diff / 86400);
			$hours = (int)floor(($diff % 86400) / 3600);
			if($days === 1) {
				return 'in 1 Tag'.($hours > 0 ? ' '.$hours.' Std.' : '');
			}
			return 'in '.$days.' Tagen';
		}
	}

	if(!function_exists('mein_tag_remaining_text')) {
		function mein_tag_remaining_text ($end_ts, $now_ts) {
			$diff = (int)$end_ts - (int)$now_ts;
			if($diff <= 0) {
				return 'beendet';
			}
			if($diff < 3600) {
				return 'läuft noch '.max(1, (int)ceil($diff / 60)).' Min.';
			}
			$hours = (int)floor($diff / 3600);
			$minutes = (int)floor(($diff % 3600) / 60);
			return 'läuft noch '.$hours.' Std.'.($minutes > 0 ? ' '.$minutes.' Min.' : '');
		}
	}

	if(!function_exists('mein_tag_date_label')) {
		function mein_tag_date_label ($date, $now = null, $timezone = 'Europe/Berlin') {
			$now = $now === null ? time() : (int)$now;
			try {
				$tz = new DateTimeZone($timezone ?: 'Europe/Berlin');
				$today = (new DateTimeImmutable('@'.$now))->setTimezone($tz);
				if($date === $today->format('Y-m-d')) {
					return 'Heute';
				}
				if($date === $today->modify('+1 day')->format('Y-m-d')) {
					return 'Morgen';
				}
				return (new DateTimeImmutable($date.' 00:00:00', $tz))->format('d.m.');
			} catch (\Throwable $e) {
				return $date;
			}
		}
	}

	if(!function_exists('mein_tag_today_label')) {
		function mein_tag_today_label ($now = null, $timezone = 'Europe/Berlin') {
			$now = $now === null ? time() : (int)$now;
			$weekdays = array(1 => 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag');
			try {
				$date = (new DateTimeImmutable('@'.$now))->setTimezone(new DateTimeZone($timezone ?: 'Europe/Berlin'));
				return $weekdays[(int)$date->format('N')].', '.$date->format('d.m.Y');
			} catch (\Throwable $e) {
				return date('d.m.Y', $now);
			}
		}
	}

	if(!function_exists('mein_tag_time_range')) {
		function mein_tag_time_range ($start_ts, $end_ts, $timezone = 'Europe/Berlin') {
			try {
				$tz = new DateTimeZone($timezone ?: 'Europe/Berlin');
				$start = (new DateTimeImmutable('@'.(int)$start_ts))->setTimezone($tz)->format('H:i');
				$end = (new DateTimeImmutable('@'.(int)$end_ts))->setTimezone($tz)->format('H:i');
				return $start.'–'.$end;
			} catch (\Throwable $e) {
				return '';
			}
		}
	}

	if(!function_exists('mein_tag_normalize_events')) {
		function mein_tag_normalize_events ($events, $now = null, $timezone = 'Europe/Berlin') {
			$now = $now === null ? time() : (int)$now;
			$timezone = $timezone ?: 'Europe/Berlin';
			try {
				$tz = new DateTimeZone($timezone);
			} catch (\Throwable $e) {
				$tz = new DateTimeZone('Europe/Berlin');
				$timezone = 'Europe/Berlin';
			}

			$normalized = array();
			foreach($events as $event) {
				if(!is_array($event)) {
					continue;
				}
				$all_day = !empty($event['all_day']) && !empty($event['start_date']);
				try {
					if($all_day) {
						$start_dt = new DateTimeImmutable($event['start_date'].' 00:00:00', $tz);
						$end_date = !empty($event['end_date']) ? $event['end_date'] : ($start_dt->modify('+1 day')->format('Y-m-d'));
						$end_dt = new DateTimeImmutable($end_date.' 00:00:00', $tz);
					} else {
						if(empty($event['start']) || empty($event['end'])) {
							continue;
						}
						$event_timezone = !empty($event['timezone']) ? $event['timezone'] : $timezone;
						$event_tz = new DateTimeZone($event_timezone);
						$start_dt = new DateTimeImmutable($event['start'], $event_tz);
						$end_dt = new DateTimeImmutable($event['end'], $event_tz);
					}
				} catch (\Throwable $e) {
					continue;
				}

				$start_ts = $start_dt->getTimestamp();
				$end_ts = $end_dt->getTimestamp();
				if($end_ts <= $now) {
					continue;
				}
				if($start_ts > $now + 14 * 86400) {
					continue;
				}

				$normalized[] = array(
					'start_ts' => $start_ts,
					'end_ts' => $end_ts,
					'start_date' => $start_dt->format('Y-m-d'),
					'end_date' => $end_dt->format('Y-m-d'),
					'summary' => isset($event['summary']) ? (string)$event['summary'] : '',
					'location' => isset($event['location']) ? (string)$event['location'] : '',
					'status' => isset($event['status']) ? (string)$event['status'] : '',
					'status_label' => isset($event['status_label']) ? (string)$event['status_label'] : '',
					'course_id' => isset($event['course_id']) ? (int)$event['course_id'] : 0,
					'all_day' => $all_day
				);
			}

			usort($normalized, function ($a, $b) {
				if($a['start_ts'] === $b['start_ts']) {
					return $a['end_ts'] <=> $b['end_ts'];
				}
				return $a['start_ts'] <=> $b['start_ts'];
			});
			$normalized = array_slice($normalized, 0, 6);

			foreach($normalized as $index => &$event) {
				$event['is_next'] = ($index === 0);
				$event['is_running'] = ($now >= $event['start_ts'] && $now < $event['end_ts']);
				if($event['all_day']) {
					$event['countdown'] = 'Ganztägig';
				} else if($event['is_running']) {
					$event['countdown'] = mein_tag_remaining_text($event['end_ts'], $now);
				} else {
					$event['countdown'] = mein_tag_format_countdown($event['start_ts'], $now);
				}
				$event['date_label'] = mein_tag_date_label($event['start_date'], $now, $timezone);
				$event['time_label'] = $event['all_day'] ? 'Ganztägig' : mein_tag_time_range($event['start_ts'], $event['end_ts'], $timezone);
			}
			unset($event);
			return $normalized;
		}
	}

	if(!function_exists('mein_tag_events_from_course_rows')) {
		function mein_tag_events_from_course_rows ($course_rows, $individual_dates = array(), $now = null, $options = array()) {
			$timezone = isset($options['timezone']) ? $options['timezone'] : (isset($GLOBALS['timezone_name']) ? $GLOBALS['timezone_name'] : 'Europe/Berlin');
			$host = isset($options['host']) ? $options['host'] : (isset($_SERVER['HTTP_HOST']) ? $_SERVER['HTTP_HOST'] : 'localhost');
			$now = $now === null ? time() : (int)$now;
			$events = array();
			foreach($course_rows as $row) {
				if(!is_array($row) || empty($row['id'])) {
					continue;
				}
				$course_id = (int)$row['id'];
				$course_dates = isset($individual_dates[$course_id]) ? $individual_dates[$course_id] : array();
				$status = mein_tag_status_from_row($row, $now);
				$course_events = ical_course_row_to_events($row, $course_dates, array('timezone' => $timezone, 'host' => $host));
				foreach($course_events as $event) {
					$event['course_id'] = $course_id;
					$event['status'] = $status['status'];
					$event['status_label'] = $status['label'];
					$events[] = $event;
				}
			}
			return mein_tag_normalize_events($events, $now, $timezone);
		}
	}

	if(!function_exists('mein_tag_events_for_ids')) {
		function mein_tag_events_for_ids ($ids, $now = null, $options = array()) {
			$ids = ical_parse_id_list($ids);
			if(!count($ids) || !function_exists('ical_fetch_course_rows')) {
				return array();
			}
			$course_rows = ical_fetch_course_rows($ids);
			$individual_dates = ical_fetch_individual_dates($ids);
			return mein_tag_events_from_course_rows($course_rows, $individual_dates, $now, $options);
		}
	}

	if(!function_exists('mein_tag_load_saved_ids')) {
		function mein_tag_load_saved_ids () {
			$raw = '';
			if(isset($_COOKIE['additiver_stundenplan'])) {
				$raw = $_COOKIE['additiver_stundenplan'];
			} else if(isset($_COOKIE['vvz_mein_stundenplan'])) {
				$raw = $_COOKIE['vvz_mein_stundenplan'];
			}
			return ical_parse_id_list($raw);
		}
	}

	if(!function_exists('mein_tag_render_panel')) {
		function mein_tag_render_panel ($events, $options = array()) {
			$now = isset($options['now']) ? (int)$options['now'] : time();
			$timezone = isset($options['timezone']) ? $options['timezone'] : (isset($GLOBALS['timezone_name']) ? $GLOBALS['timezone_name'] : 'Europe/Berlin');

			$html = '<section id="mein-tag" class="mein-tag" aria-label="Mein Tag" data-mein-tag data-mein-tag-now="'.$now.'">';
			$html .= '<div class="mein-tag-head">';
			$html .= '<div><h2>Mein Tag</h2><p class="mein-tag-date">'.htmlentities(mein_tag_today_label($now, $timezone), ENT_QUOTES, 'UTF-8').'</p></div>';
			$html .= '<span class="mein-tag-offline" hidden>Offline – gespeicherter Stand</span>';
			$html .= '</div>';

			if(!count($events)) {
				$html .= '<p class="mein-tag-empty">Keine anstehenden Veranstaltungen in den nächsten 14 Tagen für deinen gespeicherten Stundenplan.</p>';
			} else {
				$html .= '<ul class="mein-tag-list">';
				foreach($events as $event) {
					$classes = array('mein-tag-event');
					if(!empty($event['is_next'])) {
						$classes[] = 'mein-tag-next';
					}
					if(!empty($event['is_running'])) {
						$classes[] = 'mein-tag-running';
					}
					if(!empty($event['status'])) {
						$classes[] = 'mein-tag-event-'.$event['status'];
					}
					$html .= '<li class="'.implode(' ', $classes).'" data-start-ts="'.(int)$event['start_ts'].'" data-end-ts="'.(int)$event['end_ts'].'" data-all-day="'.(!empty($event['all_day']) ? '1' : '0').'">';
					$html .= '<div class="mein-tag-time"><span class="mein-tag-clock">'.htmlentities($event['time_label'], ENT_QUOTES, 'UTF-8').'</span><span class="mein-tag-day">'.htmlentities($event['date_label'], ENT_QUOTES, 'UTF-8').'</span></div>';
					$html .= '<div class="mein-tag-main">';
					$html .= '<div class="mein-tag-title">'.htmlentities($event['summary'], ENT_QUOTES, 'UTF-8').'</div>';
					$location = $event['location'] !== '' ? $event['location'] : 'Kein Raum angegeben';
					$html .= '<div class="mein-tag-meta">Raum: '.htmlentities($location, ENT_QUOTES, 'UTF-8').'</div>';
					$html .= '</div>';
					$html .= '<div class="mein-tag-side">';
					if(!empty($event['status'])) {
						$html .= '<span class="mein-tag-badge mein-tag-badge-'.$event['status'].'">'.htmlentities($event['status_label'], ENT_QUOTES, 'UTF-8').'</span>';
					}
					$html .= '<span class="mein-tag-countdown" data-countdown-start="'.(int)$event['start_ts'].'" data-countdown-end="'.(int)$event['end_ts'].'">'.htmlentities($event['countdown'], ENT_QUOTES, 'UTF-8').'</span>';
					$html .= '</div>';
					$html .= '</li>';
				}
				$html .= '</ul>';
			}

			$html .= '<div class="mein-tag-foot">';
			$html .= '<a href="startseite?create_stundenplan=1">Stundenplan bearbeiten</a>';
			try {
				$updated = (new DateTimeImmutable('@'.$now))->setTimezone(new DateTimeZone($timezone))->format('H:i');
			} catch (\Throwable $e) {
				$updated = date('H:i', $now);
			}
			$html .= '<span class="mein-tag-updated">Stand: '.htmlentities($updated, ENT_QUOTES, 'UTF-8').'</span>';
			$html .= '</div>';
			$html .= '</section>';
			return $html;
		}
	}

	if(!function_exists('mein_tag_sync_ids_html')) {
		function mein_tag_sync_ids_html ($ids) {
			$ids = ical_parse_id_list($ids);
			if(!count($ids)) {
				return '';
			}
			return '<span class="mein-tag-sync" data-mein-tag-ids="'.implode(',', $ids).'" hidden></span>';
		}
	}

?>
