<?php
	require_once("functions.php");

	if($GLOBALS['logged_in_user_id']) {
		$query = 'DELETE FROM `session_ids` WHERE `user_id` = '.esc($GLOBALS['logged_in_user_id']);
		rquery($query);

		$last_id = 1;
		$last_id_query = 'select id from session_ids order by id desc limit 1';
		$result = rquery($last_id_query);

		while ($row = mysqli_fetch_row($result)) {
			$last_id = $row[0];
		}

		if(preg_match('/^\d+$/', $last_id)) {
			$reset_query = 'ALTER TABLE `session_ids` AUTO_INCREMENT = '.$last_id;
			rquery($reset_query);
		}
	}

	$cookie_path = get_session_cookie_path();
	$cookie_options = array('expires' => time() - 3600, 'path' => $cookie_path, 'httponly' => true, 'samesite' => 'Lax');
	if(!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') {
		$cookie_options['secure'] = true;
	}
	setcookie($GLOBALS["cookie_hash"].'_session_id', '', $cookie_options);
	if($cookie_path !== '/') {
		$legacy_options = $cookie_options;
		$legacy_options['path'] = '/';
		setcookie($GLOBALS["cookie_hash"].'_session_id', '', $legacy_options);
	}
	
	$request_path = str_replace(array("\r", "\n"), '', $_SERVER['REQUEST_URI'] ?? '/');
	$dir = str_replace('\\', '/', dirname($request_path));
	$dir = rtrim($dir, '/');
	if($dir === '.' || $dir === '/') {
		$dir = '';
	}
	$dir = preg_replace('/\/{2,}/', '/', $dir);
	header("Location: ".$dir.'/startseite');

	print "Sie werden auf die Startseite umgeleitet...";
?>
