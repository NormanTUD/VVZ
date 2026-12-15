<?php
require_once dirname(__DIR__) . '/cli_guard.php';
$variant = $GLOBALS['scenario_variant'];
if($variant === 'already_shown') {
	$GLOBALS['error_page_shown'] = 1;
	require($GLOBALS['scenario_root'].'/error.php');
	exit(0);
}
require_once($GLOBALS['scenario_root'].'/error_page.php');
$_SERVER['SCRIPT_NAME'] = 'index.php';
$_SERVER['REQUEST_URI'] = '/'.str_repeat('longpath', 30).'?x=1';
ob_start();
render_vvz_error_page(404, 'Nicht gefunden', 'Die Seite wurde nicht gefunden.', 'Hinweis zum Fehler', true);
$html = ob_get_clean();
if(strpos($html, 'error-request') === false) {
	fwrite(STDERR, "error page missing request path\n");
	exit(1);
}
