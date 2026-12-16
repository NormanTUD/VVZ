<?php
	include_once("functions.php");

	if(!function_exists('imagecreatetruecolor')) {
		header('Content-Type: text/plain; charset=utf-8');
		print 'GD-Erweiterung nicht verfügbar.';
		exit(0);
	}

	$query = 'select sum(c) as c, concat(year, "-", month, "-", day) as date from ua_overview where 1';
	if(isset($query_addon) && is_string($query_addon)) {
		$query .= $query_addon;
	}
	$query .= ' GROUP BY `day`, `month`, `year` order by date asc';
	$qt = rquery($query);

	$points = array();
	while ($row = mysqli_fetch_assoc($qt)) {
		$points[] = array(
			'date' => isset($row['date']) ? (string)$row['date'] : '',
			'value' => isset($row['c']) ? (float)$row['c'] : 0.0
		);
	}

	if(!defined('GRAPH_WIDTH')) define('GRAPH_WIDTH', 500);
	if(!defined('GRAPH_HEIGHT')) define('GRAPH_HEIGHT', 400);

	$width = GRAPH_WIDTH + 50;
	$height = GRAPH_HEIGHT + 30;
	$image = imagecreatetruecolor($width, $height);
	if(!$image) {
		header('Content-Type: text/plain; charset=utf-8');
		print 'Grafik konnte nicht erstellt werden.';
		exit(0);
	}

	$bg = imagecolorallocate($image, 255, 255, 255);
	$textColor = imagecolorallocate($image, 0, 0, 0);
	$axisColor = imagecolorallocate($image, 0, 0, 0);
	$dotColor = imagecolorallocate($image, 192, 64, 64);
	$lineColor = imagecolorallocate($image, 225, 64, 64);
	imagefill($image, 0, 0, $bg);

	$left = 30;
	$right = GRAPH_WIDTH - 10;
	$top = 20;
	$bottom = GRAPH_HEIGHT;
	imageline($image, $left, $top, $left, $bottom, $axisColor);
	imageline($image, $left, $bottom, $right, $bottom, $axisColor);

	if(!count($points)) {
		imagestring($image, 4, $left + 10, (int)(($height - 14) / 2), 'Keine Daten vorhanden', $textColor);
	} else {
		$values = array_map(function ($p) { return $p['value']; }, $points);
		$min = min($values);
		$max = max($values);
		if($max == $min) {
			$max = $min + 1;
		}
		$count = count($points);
		$path = array();
		foreach($points as $index => $point) {
			$ratioX = $count > 1 ? $index / ($count - 1) : 0.5;
			$x = (int)round($left + ($right - $left) * $ratioX);
			$ratioY = ($point['value'] - $min) / ($max - $min);
			$y = (int)round($bottom - ($bottom - $top) * $ratioY);
			$path[] = array($x, $y);
			imagefilledellipse($image, $x, $y, 8, 8, $dotColor);
		}
		for($i = 1; $i < count($path); $i++) {
			imageline($image, $path[$i - 1][0], $path[$i - 1][1], $path[$i][0], $path[$i][1], $lineColor);
		}
		imagestring($image, 2, $left + 4, 4, 'Max: ' . rtrim(rtrim(number_format($max, 2, '.', ''), '0'), '.'), $textColor);
		imagestring($image, 2, $left + 140, 4, 'Min: ' . rtrim(rtrim(number_format($min, 2, '.', ''), '0'), '.'), $textColor);
	}

	header("Content-type: image/png");
	imagepng($image);
	imagedestroy($image);
?>
