<?php
$vvz_e2e_mode = getenv('VVZ_E2E_MODE');
if (!$vvz_e2e_mode && isset($_SERVER['VVZ_E2E_MODE'])) $vvz_e2e_mode = $_SERVER['VVZ_E2E_MODE'];
if ($vvz_e2e_mode === '1') {
	$vvz_e2e_urlname = getenv('VVZ_E2E_URLNAME') ?: (isset($_SERVER['VVZ_E2E_URLNAME']) ? $_SERVER['VVZ_E2E_URLNAME'] : 'fakeuni');
	$_SERVER['REDIRECT_URL'] = '/v/' . preg_replace('/[^a-z0-9_-]/i', '', $vvz_e2e_urlname) . '/';
}
$vvz_e2e_cov_dir = getenv('VVZ_E2E_COVERAGE_DIR');
if (!$vvz_e2e_cov_dir && isset($_SERVER['VVZ_E2E_COVERAGE_DIR'])) $vvz_e2e_cov_dir = $_SERVER['VVZ_E2E_COVERAGE_DIR'];
if (PHP_SAPI === 'cli' || !$vvz_e2e_cov_dir || !extension_loaded('xdebug') || !function_exists('xdebug_start_code_coverage')) {
	return;
}
if (!is_dir($vvz_e2e_cov_dir)) {
	@mkdir($vvz_e2e_cov_dir, 0777, true);
}
$vvz_e2e_flags = 0;
if (defined('XDEBUG_CC_UNUSED')) $vvz_e2e_flags |= XDEBUG_CC_UNUSED;
if (defined('XDEBUG_CC_DEAD_CODE')) $vvz_e2e_flags |= XDEBUG_CC_DEAD_CODE;
xdebug_start_code_coverage($vvz_e2e_flags);
register_shutdown_function(function () use ($vvz_e2e_cov_dir) {
	if (!function_exists('xdebug_get_code_coverage')) return;
	$data = xdebug_get_code_coverage();
	$file = rtrim($vvz_e2e_cov_dir, '/') . '/coverage-e2e-' . getmypid() . '-' . bin2hex(random_bytes(4)) . '.json';
	@file_put_contents($file, json_encode($data));
});
