<?php
/*
 * CLI guard - prevents this test infrastructure from running when accessed
 * via the web (Apache/Nginx/PHP-FPM/built-in server/etc).
 *
 * Tests are intended to run only from the command line (CI or local CLI).
 * Any non-CLI SAPI is rejected immediately with HTTP 403 and exit(1) BEFORE
 * any test code, database setup, or credential output can execute.
 *
 * Usage: include this from any test entry point or test file:
 *   require_once __DIR__ . '/cli_guard.php';
 *
 * Returns silently if running from CLI. Aborts immediately otherwise.
 */

$vvz_cli_sapi = php_sapi_name();
$vvz_is_cli = ($vvz_cli_sapi === 'cli' || $vvz_cli_sapi === 'phpdbg');

if (!$vvz_is_cli) {
	if (!headers_sent()) {
		if (function_exists('http_response_code')) {
			http_response_code(403);
		} else {
			header('HTTP/1.1 403 Forbidden');
		}
		header('Content-Type: text/plain; charset=utf-8');
		header('Cache-Control: no-store');
	}
	print "This script can only be executed from the command line.\n";
	exit(1);
}

unset($vvz_cli_sapi, $vvz_is_cli);
