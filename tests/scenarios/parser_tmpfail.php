<?php
require_once dirname(__DIR__) . '/cli_guard.php';
require_once($GLOBALS['scenario_root'].'/pages/studienordnung_parser.php');
$dir = '/tmp/vvz-parser-ro-' . getmypid();
@mkdir($dir, 0777, true);
@chmod($dir, 0555);
$pdf = '/tmp/vvz-parser-cov.pdf';
file_put_contents($pdf, '%PDF-1.4');
putenv('TMPDIR=' . $dir);
$ex = new SoiExtractor();
$xml = $ex->load($pdf, 'xml');
$html = $ex->load($pdf, 'html');
if(empty($xml->errors) || empty($html->errors)) {
	fwrite(STDERR, "expected tempnam errors\n");
	exit(1);
}
@unlink($pdf);
@chmod($dir, 0755);
@rmdir($dir);
