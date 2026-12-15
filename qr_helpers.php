<?php

	if(!function_exists('qr_gf_tables')) {
		function qr_gf_tables () {
			static $exp = null;
			static $log = null;
			if($exp !== null) {
				return array($exp, $log);
			}
			$exp = array();
			$log = array();
			for($i = 0; $i < 8; $i++) {
				$exp[$i] = 1 << $i;
			}
			for($i = 8; $i < 256; $i++) {
				$exp[$i] = $exp[$i - 4] ^ $exp[$i - 5] ^ $exp[$i - 6] ^ $exp[$i - 8];
			}
			for($i = 0; $i < 255; $i++) {
				$log[$exp[$i]] = $i;
			}
			return array($exp, $log);
		}
	}

	if(!function_exists('qr_gf_exp')) {
		function qr_gf_exp ($n) {
			list($exp, $log) = qr_gf_tables();
			while($n < 0) {
				$n += 255;
			}
			while($n >= 256) {
				$n -= 255;
			}
			return $exp[$n];
		}
	}

	if(!function_exists('qr_gf_log')) {
		function qr_gf_log ($n) {
			list($exp, $log) = qr_gf_tables();
			return $log[$n];
		}
	}

	if(!function_exists('qr_gf_mul')) {
		function qr_gf_mul ($a, $b) {
			if($a === 0 || $b === 0) {
				return 0;
			}
			return qr_gf_exp(qr_gf_log($a) + qr_gf_log($b));
		}
	}

	if(!function_exists('qr_rs_blocks')) {
		function qr_rs_blocks ($version) {
			$blocks = array(
				1 => array(array(1, 26, 16)),
				2 => array(array(1, 44, 28)),
				3 => array(array(1, 70, 44)),
				4 => array(array(2, 50, 32)),
				5 => array(array(2, 67, 43)),
				6 => array(array(4, 43, 27)),
				7 => array(array(4, 49, 31)),
				8 => array(array(2, 60, 38), array(2, 61, 39)),
				9 => array(array(3, 58, 36), array(2, 59, 37)),
				10 => array(array(4, 69, 43), array(1, 70, 44)),
				11 => array(array(1, 80, 50), array(4, 81, 51)),
				12 => array(array(6, 58, 36), array(2, 59, 37)),
				13 => array(array(8, 59, 37), array(1, 60, 38)),
				14 => array(array(4, 64, 40), array(5, 65, 41)),
				15 => array(array(5, 65, 41), array(5, 66, 42)),
				16 => array(array(7, 73, 45), array(3, 74, 46)),
				17 => array(array(10, 74, 46), array(1, 75, 47)),
				18 => array(array(9, 69, 43), array(4, 70, 44)),
				19 => array(array(3, 70, 44), array(11, 71, 45)),
				20 => array(array(3, 67, 41), array(13, 68, 42)),
				21 => array(array(17, 68, 42)),
				22 => array(array(17, 74, 46)),
				23 => array(array(4, 75, 47), array(14, 76, 48)),
				24 => array(array(6, 73, 45), array(14, 74, 46)),
				25 => array(array(8, 75, 47), array(13, 76, 48)),
				26 => array(array(19, 74, 46), array(4, 75, 47)),
				27 => array(array(22, 73, 45), array(3, 74, 46)),
				28 => array(array(3, 73, 45), array(23, 74, 46)),
				29 => array(array(21, 73, 45), array(7, 74, 46)),
				30 => array(array(19, 75, 47), array(10, 76, 48)),
				31 => array(array(2, 74, 46), array(29, 75, 47)),
				32 => array(array(10, 74, 46), array(23, 75, 47)),
				33 => array(array(14, 74, 46), array(21, 75, 47)),
				34 => array(array(14, 74, 46), array(23, 75, 47)),
				35 => array(array(12, 75, 47), array(26, 76, 48)),
				36 => array(array(6, 75, 47), array(34, 76, 48)),
				37 => array(array(29, 74, 46), array(14, 75, 47)),
				38 => array(array(13, 74, 46), array(32, 75, 47)),
				39 => array(array(40, 75, 47), array(7, 76, 48)),
				40 => array(array(18, 75, 47), array(31, 76, 48))
			);
			$version = (int)$version;
			return isset($blocks[$version]) ? $blocks[$version] : array();
		}
	}

	if(!function_exists('qr_pattern_positions')) {
		function qr_pattern_positions ($version) {
			$positions = array(
				1 => array(),
				2 => array(6, 18),
				3 => array(6, 22),
				4 => array(6, 26),
				5 => array(6, 30),
				6 => array(6, 34),
				7 => array(6, 22, 38),
				8 => array(6, 24, 42),
				9 => array(6, 26, 46),
				10 => array(6, 28, 50),
				11 => array(6, 30, 54),
				12 => array(6, 32, 58),
				13 => array(6, 34, 62),
				14 => array(6, 26, 46, 66),
				15 => array(6, 26, 48, 70),
				16 => array(6, 26, 50, 74),
				17 => array(6, 30, 54, 78),
				18 => array(6, 30, 56, 82),
				19 => array(6, 30, 58, 86),
				20 => array(6, 34, 62, 90),
				21 => array(6, 28, 50, 72, 94),
				22 => array(6, 26, 50, 74, 98),
				23 => array(6, 30, 54, 78, 102),
				24 => array(6, 28, 54, 80, 106),
				25 => array(6, 32, 58, 84, 110),
				26 => array(6, 30, 58, 86, 114),
				27 => array(6, 34, 62, 90, 118),
				28 => array(6, 26, 50, 74, 98, 122),
				29 => array(6, 30, 54, 78, 102, 126),
				30 => array(6, 26, 52, 78, 104, 130),
				31 => array(6, 30, 56, 82, 108, 134),
				32 => array(6, 34, 60, 86, 112, 138),
				33 => array(6, 30, 58, 86, 114, 142),
				34 => array(6, 34, 62, 90, 118, 146),
				35 => array(6, 30, 54, 78, 102, 126, 150),
				36 => array(6, 24, 50, 76, 102, 128, 154),
				37 => array(6, 28, 54, 80, 106, 132, 158),
				38 => array(6, 32, 58, 84, 110, 136, 162),
				39 => array(6, 26, 54, 82, 110, 138, 166),
				40 => array(6, 30, 58, 86, 114, 142, 170)
			);
			$version = (int)$version;
			return isset($positions[$version]) ? $positions[$version] : array();
		}
	}

	if(!function_exists('qr_data_capacity_words')) {
		function qr_data_capacity_words ($version) {
			$total = 0;
			foreach(qr_rs_blocks($version) as $group) {
				$total += (int)$group[0] * (int)$group[2];
			}
			return $total;
		}
	}

	if(!function_exists('qr_choose_version')) {
		function qr_choose_version ($byte_length) {
			$byte_length = (int)$byte_length;
			for($version = 1; $version <= 40; $version++) {
				$count_bits = $version <= 9 ? 8 : 16;
				$required_bits = 4 + $count_bits + $byte_length * 8;
				if($required_bits <= qr_data_capacity_words($version) * 8) {
					return $version;
				}
			}
			return null;
		}
	}

	if(!function_exists('qr_rs_generator')) {
		function qr_rs_generator ($ecc_count) {
			$generator = array(1);
			for($i = 0; $i < $ecc_count; $i++) {
				$next = array_fill(0, count($generator) + 1, 0);
				for($j = 0; $j < count($generator); $j++) {
					$next[$j] ^= $generator[$j];
					$next[$j + 1] ^= qr_gf_mul($generator[$j], qr_gf_exp($i));
				}
				$generator = $next;
			}
			return $generator;
		}
	}

	if(!function_exists('qr_rs_ecc')) {
		function qr_rs_ecc ($data, $ecc_count) {
			$generator = qr_rs_generator($ecc_count);
			$remainder = array_fill(0, $ecc_count, 0);
			foreach($data as $byte) {
				$factor = $byte ^ $remainder[0];
				array_shift($remainder);
				$remainder[] = 0;
				if($factor !== 0) {
					for($i = 0; $i < $ecc_count; $i++) {
						$remainder[$i] ^= qr_gf_mul($generator[$i + 1], $factor);
					}
				}
			}
			return $remainder;
		}
	}

	if(!function_exists('qr_codewords')) {
		function qr_codewords ($text) {
			$text = (string)$text;
			$version = qr_choose_version(strlen($text));
			if($version === null) {
				return null;
			}

			$blocks = qr_rs_blocks($version);
			$total_data_words = qr_data_capacity_words($version);
			$count_bits = $version <= 9 ? 8 : 16;

			$bits = array();
			$push_bits = function ($value, $length) use (&$bits) {
				for($i = $length - 1; $i >= 0; $i--) {
					$bits[] = ($value >> $i) & 1;
				}
			};
			$push_bits(4, 4);
			$push_bits(strlen($text), $count_bits);
			for($i = 0; $i < strlen($text); $i++) {
				$push_bits(ord($text[$i]), 8);
			}

			$capacity_bits = $total_data_words * 8;
			$terminator = min(4, $capacity_bits - count($bits));
			for($i = 0; $i < $terminator; $i++) {
				$bits[] = 0;
			}
			while(count($bits) % 8 !== 0) {
				$bits[] = 0;
			}

			$data_words = array();
			for($i = 0; $i < count($bits); $i += 8) {
				$byte = 0;
				for($j = 0; $j < 8; $j++) {
					$byte = ($byte << 1) | $bits[$i + $j];
				}
				$data_words[] = $byte;
			}
			$pad = array(0xEC, 0x11);
			$pad_index = 0;
			while(count($data_words) < $total_data_words) {
				$data_words[] = $pad[$pad_index % 2];
				$pad_index++;
			}

			$data_blocks = array();
			$ecc_blocks = array();
			$offset = 0;
			foreach($blocks as $group) {
				$count = (int)$group[0];
				$total_count = (int)$group[1];
				$data_count = (int)$group[2];
				$ecc_count = $total_count - $data_count;
				for($b = 0; $b < $count; $b++) {
					$block_data = array_slice($data_words, $offset, $data_count);
					$offset += $data_count;
					$data_blocks[] = $block_data;
					$ecc_blocks[] = qr_rs_ecc($block_data, $ecc_count);
				}
			}

			$max_data = 0;
			$max_ecc = 0;
			foreach($data_blocks as $block) {
				$max_data = max($max_data, count($block));
			}
			foreach($ecc_blocks as $block) {
				$max_ecc = max($max_ecc, count($block));
			}

			$result = array();
			for($i = 0; $i < $max_data; $i++) {
				foreach($data_blocks as $block) {
					if(isset($block[$i])) {
						$result[] = $block[$i];
					}
				}
			}
			for($i = 0; $i < $max_ecc; $i++) {
				foreach($ecc_blocks as $block) {
					if(isset($block[$i])) {
						$result[] = $block[$i];
					}
				}
			}

			return array('version' => $version, 'codewords' => $result);
		}
	}

	if(!function_exists('qr_bch_digit')) {
		function qr_bch_digit ($data) {
			$digit = 0;
			while($data != 0) {
				$digit++;
				$data >>= 1;
			}
			return $digit;
		}
	}

	if(!function_exists('qr_bch_type_info')) {
		function qr_bch_type_info ($data) {
			$d = $data << 10;
			while(qr_bch_digit($d) - qr_bch_digit(0x537) >= 0) {
				$d ^= 0x537 << (qr_bch_digit($d) - qr_bch_digit(0x537));
			}
			return (($data << 10) | $d) ^ 0x5412;
		}
	}

	if(!function_exists('qr_bch_type_number')) {
		function qr_bch_type_number ($data) {
			$d = $data << 12;
			while(qr_bch_digit($d) - qr_bch_digit(0x1F25) >= 0) {
				$d ^= 0x1F25 << (qr_bch_digit($d) - qr_bch_digit(0x1F25));
			}
			return ($data << 12) | $d;
		}
	}

	if(!function_exists('qr_mask_condition')) {
		function qr_mask_condition ($mask, $row, $col) {
			switch($mask) {
				case 0: return ($row + $col) % 2 === 0;
				case 1: return $row % 2 === 0;
				case 2: return $col % 3 === 0;
				case 3: return ($row + $col) % 3 === 0;
				case 4: return (intdiv($row, 2) + intdiv($col, 3)) % 2 === 0;
				case 5: return (($row * $col) % 2 + ($row * $col) % 3) === 0;
				case 6: return ((($row * $col) % 2 + ($row * $col) % 3) % 2) === 0;
				case 7: return ((($row * $col) % 3 + ($row + $col) % 2) % 2) === 0;
			}
			return false;
		}
	}

	if(!function_exists('qr_place_probe_pattern')) {
		function qr_place_probe_pattern (&$modules, $size, $row, $col) {
			for($r = -1; $r <= 7; $r++) {
				$rr = $row + $r;
				if($rr < 0 || $rr >= $size) {
					continue;
				}
				for($c = -1; $c <= 7; $c++) {
					$cc = $col + $c;
					if($cc < 0 || $cc >= $size) {
						continue;
					}
					$dark = (($r >= 0 && $r <= 6 && ($c === 0 || $c === 6))
						|| ($c >= 0 && $c <= 6 && ($r === 0 || $r === 6))
						|| ($r >= 2 && $r <= 4 && $c >= 2 && $c <= 4));
					$modules[$rr][$cc] = $dark;
				}
			}
		}
	}

	if(!function_exists('qr_place_alignment_patterns')) {
		function qr_place_alignment_patterns (&$modules, $version, $size) {
			$positions = qr_pattern_positions($version);
			foreach($positions as $row) {
				foreach($positions as $col) {
					if($modules[$row][$col] !== null) {
						continue;
					}
					for($r = -2; $r <= 2; $r++) {
						for($c = -2; $c <= 2; $c++) {
							$dark = (abs($r) === 2 || abs($c) === 2 || ($r === 0 && $c === 0));
							$modules[$row + $r][$col + $c] = $dark;
						}
					}
				}
			}
		}
	}

	if(!function_exists('qr_place_timing_patterns')) {
		function qr_place_timing_patterns (&$modules, $size) {
			for($r = 8; $r < $size - 8; $r++) {
				if($modules[$r][6] !== null) {
					continue;
				}
				$modules[$r][6] = ($r % 2 === 0);
			}
			for($c = 8; $c < $size - 8; $c++) {
				if($modules[6][$c] !== null) {
					continue;
				}
				$modules[6][$c] = ($c % 2 === 0);
			}
		}
	}

	if(!function_exists('qr_place_type_number')) {
		function qr_place_type_number (&$modules, $version, $size, $test) {
			$bits = qr_bch_type_number($version);
			for($i = 0; $i < 18; $i++) {
				$mod = (!$test && (($bits >> $i) & 1) === 1);
				$modules[intdiv($i, 3)][$i % 3 + $size - 11] = $mod;
			}
			for($i = 0; $i < 18; $i++) {
				$mod = (!$test && (($bits >> $i) & 1) === 1);
				$modules[$i % 3 + $size - 11][intdiv($i, 3)] = $mod;
			}
		}
	}

	if(!function_exists('qr_place_type_info')) {
		function qr_place_type_info (&$modules, $size, $mask_pattern, $test) {
			$data = $mask_pattern;
			$bits = qr_bch_type_info($data);
			for($i = 0; $i < 15; $i++) {
				$mod = (!$test && (($bits >> $i) & 1) === 1);
				if($i < 6) {
					$modules[$i][8] = $mod;
				} else if($i < 8) {
					$modules[$i + 1][8] = $mod;
				} else {
					$modules[$size - 15 + $i][8] = $mod;
				}
			}
			for($i = 0; $i < 15; $i++) {
				$mod = (!$test && (($bits >> $i) & 1) === 1);
				if($i < 8) {
					$modules[8][$size - $i - 1] = $mod;
				} else if($i < 9) {
					$modules[8][15 - $i - 1 + 1] = $mod;
				} else {
					$modules[8][15 - $i - 1] = $mod;
				}
			}
			$modules[$size - 8][8] = !$test;
		}
	}

	if(!function_exists('qr_map_data')) {
		function qr_map_data (&$modules, $size, $codewords, $mask_pattern) {
			$inc = -1;
			$row = $size - 1;
			$bit_index = 7;
			$byte_index = 0;
			for($col = $size - 1; $col > 0; $col -= 2) {
				if($col === 6) {
					$col--;
				}
				while(true) {
					for($c = 0; $c < 2; $c++) {
						$target_col = $col - $c;
						if($modules[$row][$target_col] === null) {
							$dark = false;
							if($byte_index < count($codewords)) {
								$dark = ((($codewords[$byte_index] >> $bit_index) & 1) === 1);
							}
							if(qr_mask_condition($mask_pattern, $row, $target_col)) {
								$dark = !$dark;
							}
							$modules[$row][$target_col] = $dark;
							$bit_index--;
							if($bit_index === -1) {
								$byte_index++;
								$bit_index = 7;
							}
						}
					}
					$row += $inc;
					if($row < 0 || $row >= $size) {
						$row -= $inc;
						$inc = -$inc;
						break;
					}
				}
			}
		}
	}

	if(!function_exists('qr_build_matrix')) {
		function qr_build_matrix ($version, $codewords, $mask_pattern, $test = false) {
			$size = $version * 4 + 17;
			$modules = array();
			for($row = 0; $row < $size; $row++) {
				$modules[$row] = array_fill(0, $size, null);
			}

			qr_place_probe_pattern($modules, $size, 0, 0);
			qr_place_probe_pattern($modules, $size, $size - 7, 0);
			qr_place_probe_pattern($modules, $size, 0, $size - 7);
			qr_place_alignment_patterns($modules, $version, $size);
			qr_place_timing_patterns($modules, $size);
			qr_place_type_info($modules, $size, $mask_pattern, $test);
			if($version >= 7) {
				qr_place_type_number($modules, $version, $size, $test);
			}
			qr_map_data($modules, $size, $codewords, $mask_pattern);
			return $modules;
		}
	}

	if(!function_exists('qr_penalty')) {
		function qr_penalty ($modules, $size) {
			$lost = 0;
			for($row = 0; $row < $size; $row++) {
				$run_color = $modules[$row][0];
				$run_length = 0;
				for($col = 0; $col < $size; $col++) {
					if($modules[$row][$col] === $run_color) {
						$run_length++;
					} else {
						if($run_length >= 5) {
							$lost += $run_length - 2;
						}
						$run_length = 1;
						$run_color = $modules[$row][$col];
					}
				}
				if($run_length >= 5) {
					$lost += $run_length - 2;
				}
			}
			for($col = 0; $col < $size; $col++) {
				$run_color = $modules[0][$col];
				$run_length = 0;
				for($row = 0; $row < $size; $row++) {
					if($modules[$row][$col] === $run_color) {
						$run_length++;
					} else {
						if($run_length >= 5) {
							$lost += $run_length - 2;
						}
						$run_length = 1;
						$run_color = $modules[$row][$col];
					}
				}
				if($run_length >= 5) {
					$lost += $run_length - 2;
				}
			}
			for($row = 0; $row < $size - 1; $row++) {
				for($col = 0; $col < $size - 1; $col++) {
					$color = $modules[$row][$col];
					if($modules[$row + 1][$col] === $color && $modules[$row][$col + 1] === $color && $modules[$row + 1][$col + 1] === $color) {
						$lost += 3;
					}
				}
			}
			$pattern_a = array(true, false, true, true, true, false, true, false, false, false, false);
			$pattern_b = array(false, false, false, false, true, false, true, true, true, false, true);
			for($row = 0; $row < $size; $row++) {
				for($col = 0; $col <= $size - 11; $col++) {
					$matches_a = true;
					$matches_b = true;
					for($k = 0; $k < 11; $k++) {
						if($modules[$row][$col + $k] !== $pattern_a[$k]) {
							$matches_a = false;
						}
						if($modules[$row][$col + $k] !== $pattern_b[$k]) {
							$matches_b = false;
						}
					}
					if($matches_a || $matches_b) {
						$lost += 40;
					}
				}
			}
			for($col = 0; $col < $size; $col++) {
				for($row = 0; $row <= $size - 11; $row++) {
					$matches_a = true;
					$matches_b = true;
					for($k = 0; $k < 11; $k++) {
						if($modules[$row + $k][$col] !== $pattern_a[$k]) {
							$matches_a = false;
						}
						if($modules[$row + $k][$col] !== $pattern_b[$k]) {
							$matches_b = false;
						}
					}
					if($matches_a || $matches_b) {
						$lost += 40;
					}
				}
			}
			$dark_count = 0;
			for($row = 0; $row < $size; $row++) {
				for($col = 0; $col < $size; $col++) {
					if($modules[$row][$col]) {
						$dark_count++;
					}
				}
			}
			$lost += abs(100 * $dark_count / $size / $size - 50) / 5 * 10;
			return $lost;
		}
	}

	if(!function_exists('qr_matrix')) {
		function qr_matrix ($text) {
			$encoded = qr_codewords($text);
			if($encoded === null) {
				return null;
			}
			$version = $encoded['version'];
			$codewords = $encoded['codewords'];

			$best_mask = 0;
			$best_penalty = null;
			for($mask = 0; $mask < 8; $mask++) {
				$test_matrix = qr_build_matrix($version, $codewords, $mask, true);
				$penalty = qr_penalty($test_matrix, $version * 4 + 17);
				if($best_penalty === null || $penalty < $best_penalty) {
					$best_penalty = $penalty;
					$best_mask = $mask;
				}
			}
			return array(
				'version' => $version,
				'size' => $version * 4 + 17,
				'mask' => $best_mask,
				'modules' => qr_build_matrix($version, $codewords, $best_mask, false)
			);
		}
	}

	if(!function_exists('qr_svg')) {
		function qr_svg ($text, $options = array()) {
			$matrix = qr_matrix($text);
			if($matrix === null) {
				return '';
			}
			$size = $matrix['size'];
			$modules = $matrix['modules'];
			$margin = isset($options['margin']) ? (int)$options['margin'] : 4;
			$view_size = $size + $margin * 2;
			$pixel_size = isset($options['pixel_size']) ? (int)$options['pixel_size'] : 200;
			$title = isset($options['title']) ? (string)$options['title'] : '';

			$path = '';
			for($row = 0; $row < $size; $row++) {
				$col = 0;
				while($col < $size) {
					if($modules[$row][$col]) {
						$start = $col;
						while($col < $size && $modules[$row][$col]) {
							$col++;
						}
						$length = $col - $start;
						$path .= 'M'.($start + $margin).','.($row + $margin).'h'.$length.'v1h-'.$length.'z';
					} else {
						$col++;
					}
				}
			}

			$html = '<svg xmlns="http://www.w3.org/2000/svg" width="'.$pixel_size.'" height="'.$pixel_size.'" viewBox="0 0 '.$view_size.' '.$view_size.'" role="img" aria-label="QR-Code" shape-rendering="crispEdges">';
			if($title !== '') {
				$html .= '<title>'.htmlentities($title, ENT_QUOTES, 'UTF-8').'</title>';
			}
			$html .= '<rect width="100%" height="100%" fill="#ffffff"/>';
			$html .= '<path d="'.$path.'" fill="#000000"/>';
			$html .= '</svg>';
			return $html;
		}
	}

?>
