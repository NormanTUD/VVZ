<?php
	require_once(__DIR__.'/usability_helpers.php');
	require_once(__DIR__.'/qr_helpers.php');

	if(!function_exists('vvz_share_public_base_url')) {
		function vvz_share_public_base_url ($server = null) {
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
			}
			return $scheme.'://'.$host.$base;
		}
	}

	if(!function_exists('vvz_share_absolute_url')) {
		function vvz_share_absolute_url ($path, $params = array(), $server = null) {
			$clean_params = array();
			foreach($params as $key => $value) {
				if($value === null || $value === '') {
					continue;
				}
				if(is_array($value) && !count($value)) {
					continue;
				}
				$clean_params[$key] = $value;
			}
			$query = http_build_query($clean_params, '', '&', PHP_QUERY_RFC3986);
			return vvz_share_public_base_url($server).ltrim((string)$path, '/').($query !== '' ? '?'.$query : '');
		}
	}

	if(!function_exists('vvz_share_startseite_url')) {
		function vvz_share_startseite_url ($get, $include_filters = true, $server = null) {
			$relative = vvz_startseite_url($get, $include_filters);
			$parts = explode('?', $relative, 2);
			$params = array();
			if(isset($parts[1]) && $parts[1] !== '') {
				parse_str($parts[1], $params);
			}
			return vvz_share_absolute_url(isset($parts[0]) ? $parts[0] : 'startseite', $params, $server);
		}
	}

	if(!function_exists('vvz_share_normalize_ids')) {
		function vvz_share_normalize_ids ($input) {
			$items = is_array($input) ? $input : array($input);
			$ids = array();
			foreach($items as $item) {
				if(is_array($item)) {
					foreach(vvz_share_normalize_ids($item) as $nested) {
						if(!in_array($nested, $ids, true)) {
							$ids[] = $nested;
						}
					}
					continue;
				}
				if(!is_scalar($item)) {
					continue;
				}
				foreach(preg_split('/[\s,;]+/', (string)$item) as $part) {
					$part = trim($part);
					if($part !== '' && preg_match('/^\d+$/', $part) && (int)$part > 0) {
						$id = (int)$part;
						if(!in_array($id, $ids, true)) {
							$ids[] = $id;
						}
					}
				}
			}
			return $ids;
		}
	}

	if(!function_exists('vvz_share_stundenplan_url')) {
		function vvz_share_stundenplan_url ($veranstaltung_ids, $get = array(), $server = null) {
			$params = array();
			foreach(array('semester', 'institut', 'studiengang', 'bereich', 'dozent') as $key) {
				if(isset($get[$key]) && vvz_value_is_set($get[$key])) {
					$params[$key] = $get[$key];
				}
			}
			if(isset($get['modul']) && vvz_value_is_set($get['modul'])) {
				$params['modul'] = $get['modul'];
			}
			$ids = vvz_share_normalize_ids($veranstaltung_ids);
			if(count($ids)) {
				$params['veranstaltung'] = $ids;
			}
			return vvz_share_absolute_url('startseite', $params, $server);
		}
	}

	if(!function_exists('vvz_share_pruefungsliste_url')) {
		function vvz_share_pruefungsliste_url ($get = array(), $server = null) {
			$params = array();
			foreach(array('semester', 'institut', 'studiengang', 'bereich') as $key) {
				if(isset($get[$key]) && vvz_value_is_set($get[$key])) {
					$params[$key] = $get[$key];
				}
			}
			$params['show_pruefungen'] = '1';
			return vvz_share_absolute_url('startseite', $params, $server);
		}
	}

	if(!function_exists('vvz_share_panel_html')) {
		function vvz_share_panel_html ($url, $title = 'Teilen') {
			$url = (string)$url;
			if($url === '') {
				return '';
			}
			static $counter = 0;
			$counter++;
			$input_id = 'vvz_share_url_'.$counter;
			$escaped_url = htmlentities($url, ENT_QUOTES, 'UTF-8');
			$escaped_title = htmlentities($title, ENT_QUOTES, 'UTF-8');
			$qr = qr_svg($url, array('title' => 'QR-Code für '.$title, 'pixel_size' => 190));
			$qr_html = $qr !== '' ? $qr : '<i>Der Link ist zu lang für einen QR-Code. Bitte kopieren Sie den Link.</i>';

			$html = '<details class="share_panel">';
			$html .= '<summary>'.htmlentities($title, ENT_QUOTES, 'UTF-8').'</summary>';
			$html .= '<div class="share_panel_body">';
			$html .= '<label for="'.$input_id.'"><b>Link zum Teilen</b></label>';
			$html .= '<div class="share_link_row">';
			$html .= '<input id="'.$input_id.'" type="text" readonly value="'.$escaped_url.'" onclick="this.select();" />';
			$html .= '<button type="button" class="button_like share_copy_button" data-share-target="'.$input_id.'">Link kopieren</button>';
			$html .= '<button type="button" class="button_like share_native_button" data-share-url="'.$escaped_url.'" hidden>Teilen…</button>';
			$html .= '</div>';
			$html .= '<span class="share_copy_status" role="status" aria-live="polite"></span>';
			$html .= '<div class="share_qr">'.$qr_html.'</div>';
			$html .= '<p class="share_hint">QR-Code mit dem Handy scannen oder den Link teilen. Der Link enthält den aktuellen Studiengang, das Semester und alle Filter bzw. die ausgewählten Veranstaltungen.</p>';
			$html .= '</div>';
			$html .= '</details>';
			return $html;
		}
	}

?>
