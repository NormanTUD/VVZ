<?php
	require_once(__DIR__.'/functions.php');

	if(!function_exists('ical_response_for_params')) {
		header('HTTP/1.1 500 Internal Server Error');
		header('Content-Type: text/plain; charset=utf-8');
		print "Kalenderfunktion nicht verfügbar.";
		exit;
	}

	$response = ical_response_for_params($_GET);
	ical_send_response($response);
?>
