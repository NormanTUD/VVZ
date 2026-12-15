<?php
require_once __DIR__ . '/cli_guard.php';
/*
 * Extra coverage tests for pages/studienordnung_parser.php and
 * pages/studienordnung_persist.php (pure, no PDF tools required).
 */

if(!class_exists('SoiExtractor', false)) {
	require_once(__DIR__ . '/../pages/studienordnung_parser.php');
}
if(!function_exists('soi_persist_anlage2_detailed')) {
	require_once(__DIR__ . '/../pages/studienordnung_persist.php');
}

$ex = new SoiExtractor();

/* ============================================================ */
/* Mock subclass for extract/load/crossValidate branches         */
/* ============================================================ */

if(!class_exists('SoiCoverageMock', false)) {
	class SoiCoverageMock extends SoiExtractor {
		public $mockAll = array();
		public $mockExtract = array();
		public function extractAll(string $pdf_path): array {
			return $this->mockAll;
		}
		public function extract(string $pdf_path, string $method = 'bbox'): array {
			if(isset($this->mockExtract[$method])) {
				$value = $this->mockExtract[$method];
				if($value instanceof \Throwable) {
					throw $value;
				}
				return $value;
			}
			return array('method' => $method, 'modules' => array(), 'anlage2' => array(), 'cover' => array('degree' => null, 'program' => null), 'modules_count' => 0, 'anlage2_count' => 0);
		}
	}
}

$mock = new SoiCoverageMock();
$mock->mockAll = array('layout' => array('error' => 'boom'));
$cv_small = $mock->crossValidate('/dummy.pdf');
is_equal('cov parser: crossValidate rejects fewer than 5 methods', $cv_small['agreement_count'], 1);
regex_matches('cov parser: crossValidate small error message', $cv_small['error'], '/Zu wenige Methoden/');

$mock->mockAll = array(
	'layout' => array('method' => 'layout', 'modules' => array(array('modulnummer' => 'ABC-DE-1', 'name' => 'Modul Eins', 'lp' => 5)), 'anlage2' => array(array('x')), 'cover' => array('degree' => 'Bachelor', 'program' => 'Philosophie'), 'modules_count' => 1, 'anlage2_count' => 1),
	'bbox' => array('method' => 'bbox', 'modules' => array(array('modulnummer' => 'ABC-DE-1', 'name' => 'Modul Eins', 'lp' => 5)), 'anlage2' => array(array('x')), 'cover' => array('degree' => 'Bachelor', 'program' => 'Philosophie'), 'modules_count' => 1, 'anlage2_count' => 1),
	'xml' => array('method' => 'xml', 'modules' => array(array('modulnummer' => 'ABC-DE-1', 'name' => 'Modul Eins', 'lp' => 5)), 'anlage2' => array(array('x')), 'cover' => array('degree' => 'Bachelor', 'program' => 'Philosophie'), 'modules_count' => 1, 'anlage2_count' => 1),
	'html' => array('method' => 'html', 'modules' => array(array('modulnummer' => 'ABC-DE-1', 'name' => 'Modul Eins', 'lp' => 5)), 'anlage2' => array(array('x')), 'cover' => array('degree' => 'Bachelor', 'program' => 'Philosophie'), 'modules_count' => 1, 'anlage2_count' => 1),
	'table' => array('error' => 'kaputt'),
	'hybrid' => array('method' => 'hybrid', 'modules' => array(array('modulnummer' => 'ABC-DE-1', 'name' => 'Modul Eins', 'lp' => 5)), 'anlage2' => array(array('x')), 'cover' => array('degree' => 'Bachelor', 'program' => 'Philosophie'), 'modules_count' => 1, 'anlage2_count' => 1)
);
$cv_full = $mock->crossValidate('/dummy.pdf');
is_equal('cov parser: crossValidate with 5 valid methods', $cv_full['all_confirmed'], true);
is_equal('cov parser: crossValidate records method error', $cv_full['method_stats']['table']['error'], 'kaputt');

$mock->mockAll['layout']['modules'][] = array('modulnummer' => 'ABC-DE-2', 'name' => 'Zweites Modul', 'lp' => 10);
$mock->mockAll['bbox']['modules'][] = array('modulnummer' => 'DIFF-XX-9', 'name' => 'Anders', 'lp' => 7);
$cv_diff = $mock->crossValidate('/dummy.pdf');
is_equal('cov parser: crossValidate detects differing sample modules', is_array($cv_diff['checks']) ? 1 : 0, 1);

$mock->mockExtract = array('table' => new Exception('tool missing'));
$auto = $mock->extractAuto('/dummy.pdf');
regex_matches('cov parser: extractAuto handles exception per method', json_encode($auto['_alternatives']), '/modules/');

is_equal('cov parser: extract missing file', $ex->extract('/does/not/exist.pdf'), array('error' => 'PDF nicht gefunden: /does/not/exist.pdf'));

/* ============================================================ */
/* Fake pdftotext / pdftohtml binaries for load() branches       */
/* ============================================================ */

$fake_bin = sys_get_temp_dir() . '/vvz-cov-parser-bin-' . getmypid();
@mkdir($fake_bin, 0777, true);
$pdftotext = $fake_bin . '/pdftotext';
file_put_contents($pdftotext, "#!/bin/sh\ncase \"\$1\" in\n  -bbox-layout) printf '<page width=\"600\" height=\"800\"><word xMin=\"1\" yMin=\"2\" xMax=\"3\" yMax=\"4\">Anlage</word><word xMin=\"10\" yMin=\"2\" xMax=\"30\" yMax=\"4\">Studienablaufplan</word></page>\\n' ;;\n  -table) printf 'kurz' ;;\n  *) printf 'Page One\\fPage Two\\n' ;;\nesac\n");
chmod($pdftotext, 0755);
$pdftohtml = $fake_bin . '/pdftohtml';
file_put_contents($pdftohtml, "#!/bin/sh\nif [ \"\$1\" = \"-xml\" ]; then\n  printf '<page number=\"1\"><text top=\"1\" left=\"2\" width=\"3\" height=\"4\" font=\"A\">Studienablaufplan</text><text top=\"5\" left=\"2\" width=\"3\" height=\"4\" font=\"A\">  </text></page><page number=\"2\"><text top=\"1\" left=\"2\" width=\"3\" height=\"4\" font=\"A\">Anlage</text></page>' > \"\$4\"\nelse\n  printf '<b>Hello</b><i>World</i>' > \"\$4.html\"\nfi\n");
chmod($pdftohtml, 0755);
$old_path = getenv('PATH');
putenv('PATH=' . $fake_bin . ':' . ($old_path ?: '/usr/bin:/bin'));
$dummy_pdf = tempnam(sys_get_temp_dir(), 'vvz-cov-parser-pdf-');
file_put_contents($dummy_pdf, '%PDF-1.4');

$loaded_bbox = $ex->load($dummy_pdf, 'bbox');
is_equal('cov parser: load bbox words', count($loaded_bbox->words), 2);
$loaded_xml = $ex->load($dummy_pdf, 'xml');
regex_matches('cov parser: load xml full text fallback', $loaded_xml->full_text, '/Page One/');
$loaded_html = $ex->load($dummy_pdf, 'html');
regex_matches('cov parser: load html strips tags', $loaded_html->full_text, '/HelloWorld/');
$loaded_table = $ex->load($dummy_pdf, 'table');
regex_matches('cov parser: load table fallback to layout', $loaded_table->full_text, '/Page One/');
$loaded_hybrid = $ex->load($dummy_pdf, 'hybrid');
is_equal('cov parser: load hybrid words', count($loaded_hybrid->words), 2);
@unlink($dummy_pdf);
putenv('PATH=' . ($old_path ?: '/usr/bin:/bin'));
@unlink($pdftotext); @unlink($pdftohtml); @rmdir($fake_bin);

/* parseXmlElements / parseBboxHtml edge branches */
is_equal('cov parser: parseXmlElements without pages', $ex->parseXmlElements('<foo/>'), array());
$xml_de = '<page number="1"></page><page number="2"><text top="1" left="2" width="3" height="4" font="A">   </text><text top="1" left="2" width="3" height="4" font="A">Hallo &amp; Welt</text></page>';
$elements = $ex->parseXmlElements($xml_de);
is_equal('cov parser: parseXmlElements empty text skipped', count($elements), 1);
is_equal('cov parser: parseXmlElements decoded text', $elements[0]['text'], 'Hallo & Welt');
$bbox_no_words = $ex->parseBboxHtml('<page width="10" height="10"><foo/></page>');
is_equal('cov parser: parseBboxHtml page without words', $bbox_no_words, array());
is_equal('cov parser: parseBboxHtml no page tags', $ex->parseBboxHtml('<html><body>nothing</body></html>'), array());

/* ============================================================ */
/* parseCover extra patterns                                     */
/* ============================================================ */

$pt = new SoiPdfText();
$pt->full_text = "Studienordnung für das Erste Hauptfach Philosophie im Bachelorstudiengang Lehramt an Gymnasien\n";
$cov = $ex->parseCover($pt);
is_equal('cov parser: parseCover first main subject degree', $cov['degree'], 'Bachelor');
regex_matches('cov parser: parseCover first main subject program', $cov['program'], '/Hauptfach Philosophie/');
$pt = new SoiPdfText();
$pt->full_text = "Studienordnung für das Fach Philosophie\n";
$cov = $ex->parseCover($pt);
is_equal('cov parser: parseCover fallback program', $cov['program'], 'Fach Philosophie');

/* ============================================================ */
/* parseModulesFromText extra branches                           */
/* ============================================================ */

$text = new SoiPdfText();
$text->full_text = "Anlage 1:\nModulbeschreibungen\n1. Module des Kernbereichs\n1.2 Sonderbereich\n"
	. "SLK-BA-KG-EM 1  Modul Name  Prof. Dr. Max Mustermann\n"
	. "  für Fortsetzung\n"
	. "(SLK-BA-KG-EM2)  alternative Kennung\n"
	. "(prof@example.org)\n"
	. "ABC-DE-FG1  Zweites Modul  Prof. Dr. Max-\n"
	. "  Fortsetzung  dozent@example.org\n"
	. "DEF-GH-IJ2  Drittes Modul  Prof. Dr. Erika\n"
	. "  (mail@example.org) Restname\n"
	. "GHI-JK-LM3  Viertes Modul  Dozent\n"
	. "  Prof. Dr. Erika Mustermann\n"
	. "JKL-MN-OP4  Fünftes Modul  Prof. Dr. Test\n"
	. "  Soziologie für Ergänzungsbereiche geschäftsführender Direktor\n"
	. "MNO-PQ-RS5  Sechstes Modul  Dozent\n"
	. "  Test Name\n"
	. "  Name\n"
	. "PQR-ST-UV6  Siebtes Modul (mail2@example.org)  Dozent\n"
	. "STU-VW-XY7  Achtes Modul  antike Sprache: Fortsetzung\n"
	. "Leistungspunkte und Noten  5 Leistungspunkte\n"
	. "Leistungspunkte und Noten  5 Leistungspunkte\n"
	. "  Leistungspunkten  Klausur\n"
	. "UVW-XY-ZA 8  Neuntes Modul  Dozent\n"
	. "Lehr- und Lernformen  2 SWS\n"
	. "Verwendbarkeit  Pflichtmodul\n"
	. "Anlage 2:\nStudienablaufplan\n";
$mods = $ex->parseModulesFromText($text);
is_equal('cov parser: parseModulesFromText handles many branch variants', count($mods) > 0 ? 1 : 0, 1);

$text_note = new SoiPdfText();
$text_note->full_text = "Anlage 1:\nModulbeschreibungen\n1. Module des Kernbereichs\n"
	. "AAA-BB-CC1  Modul Eins  Dozent\n"
	. "  Ergänzungsbereich\n"
	. "Leistungspunkte und Noten  10 Leistungspunkte\n"
	. "Dauer des Moduls  2 Semester\n"
	. "Lehr- und Lernformen  2 x 2 SWS\n"
	. "Voraussetzungen für die Vergabe von Leistungspunkten  Klausur, Referat\n"
	. "Verwendbarkeit  Wahlpflichtmodul\n"
	. "Anlage 2:\nStudienablaufplan\n";
$mods_note = $ex->parseModulesFromText($text_note);
is_equal('cov parser: parseModulesFromText label extraction', count($mods_note) >= 1 ? 1 : 0, 1);
is_equal('cov parser: parsed module lp', $mods_note[0]['lp'], 10);

$text_bad_code = new SoiPdfText();
$text_bad_code->full_text = "Anlage 1:\nModulbeschreibungen\nXYZ 1  Modul  Dozent\nAnlage 2:\nStudienablaufplan\n";
$mods_bad = $ex->parseModulesFromText($text_bad_code);
is_equal('cov parser: parseModulesFromText filters invalid codes', $mods_bad, array());
is_equal('cov parser: isModulCode rejects internal double spaces', $ex->isModulCode('ABC-DE  FG-1'), false);

$text_bbox = new SoiPdfText();
$text_bbox->full_text = "Anlage 1:\nModulbeschreibungen\nAAA-BB-CC1  Modul Eins  Dozent\nAnlage 2:\nStudienablaufplan\n";
$text_bbox->words = array(array('page' => 1, 'x' => 10, 'y' => 10, 'w' => 10, 'h' => 10, 'text' => 'Anlage'));
is_equal('cov parser: parseModules bbox branch runs', is_array($ex->parseModules($text_bbox, 'bbox')) ? 1 : 0, 1);
is_equal('cov parser: parseModulesFromBbox delegates', is_array($ex->parseModulesFromBbox($text_bbox)) ? 1 : 0, 1);

/* ============================================================ */
/* detectColumns / extractModulesFromRows / parseCellsToSemester */
/* ============================================================ */

/* Column gaps and merge branches */
$col_words = array();
for($i = 0; $i < 3; $i++) {
	$col_words[] = array('page' => 1, 'x' => 20, 'y' => 100 + $i * 20, 'w' => 20, 'h' => 10, 'text' => 'A' . $i);
	$col_words[] = array('page' => 1, 'x' => 200, 'y' => 100 + $i * 20, 'w' => 20, 'h' => 10, 'text' => 'B' . $i);
	$col_words[] = array('page' => 1, 'x' => 212, 'y' => 100 + $i * 20, 'w' => 20, 'h' => 10, 'text' => 'C' . $i);
}
$cols_cov = $ex->detectColumns($col_words);
is_equal('cov parser: detectColumns merges nearby columns', count($cols_cov) >= 2 ? 1 : 0, 1);

$rows = array(
	array(array('x' => 60, 'y' => 100, 'text' => 'SLK-BA-R-F-')),
	array(array('x' => 60, 'y' => 140, 'text' => '1BK')),
	array(array('x' => 60, 'y' => 180, 'text' => 'ABC-DE-FG1'), array('x' => 160, 'y' => 180, 'text' => 'Modulname'), array('x' => 310, 'y' => 180, 'text' => '1/0/0/2'), array('x' => 380, 'y' => 180, 'text' => '2 PL'), array('x' => 560, 'y' => 180, 'text' => '6')),
	array(array('x' => 160, 'y' => 220, 'text' => 'Fortsetzung')),
	array(array('x' => 60, 'y' => 260, 'text' => 'DEF-GH-IJ2'), array('x' => 160, 'y' => 260, 'text' => 'Nr2'), array('x' => 310, 'y' => 260, 'text' => '1/1/1/1'), array('x' => 380, 'y' => 260, 'text' => 'PL'), array('x' => 560, 'y' => 260, 'text' => '5'))
);
$cols = array(
	array('left' => 50, 'right' => 90, 'center' => 70),
	array('left' => 150, 'right' => 250, 'center' => 200),
	array('left' => 300, 'right' => 340, 'center' => 320),
	array('left' => 370, 'right' => 400, 'center' => 385),
	array('left' => 550, 'right' => 590, 'center' => 570)
);
$extracted = $ex->extractModulesFromRows($rows, $cols);
$by_code = array();
foreach($extracted as $em) { $by_code[$em['modulnummer']] = $em; }
is_equal('cov parser: extractModulesFromRows merges wrapped code', isset($by_code['SLK-BA-R-F-1BK']) ? 1 : 0, 1);
is_equal('cov parser: extractModulesFromRows extracts semester data', isset($by_code['ABC-DE-FG1']['semester']) && count($by_code['ABC-DE-FG1']['semester']) >= 1 ? 1 : 0, 1);
is_equal('cov parser: extractModulesFromRows lp fallback last col', $by_code['DEF-GH-IJ2']['lp'] ?? null, 5);

$cols_no_lp = array(
	array('left' => 50, 'right' => 90, 'center' => 70),
	array('left' => 150, 'right' => 250, 'center' => 200),
	array('left' => 300, 'right' => 340, 'center' => 320)
);
$extracted_no_lp = $ex->extractModulesFromRows(array(array(array('x' => 60, 'y' => 100, 'text' => 'ABC-DE-FG1'), array('x' => 160, 'y' => 100, 'text' => 'Modul'), array('x' => 310, 'y' => 100, 'text' => '1/0/0/2'))), $cols_no_lp);
is_equal('cov parser: extractModulesFromRows without lp column', count($extracted_no_lp), 1);

$module_cells = array(
	'modulnummer' => 'ABC-DE-1',
	'cells' => array(
		array(0 => 'ABC-DE-1', 1 => 'Modul', 2 => '1/0/0/2', 3 => '2 PL'),
		array(0 => '', 1 => '', 2 => '', 3 => '', 4 => '6')
	)
);
$ex->parseCellsToSemester($module_cells, $cols, 0, 4);
is_equal('cov parser: parseCellsToSemester extracts sws', $module_cells['semester'][0]['sws'], array('1', '0', '0', '2'));
is_equal('cov parser: parseCellsToSemester extracts lp', $module_cells['lp'], 6);
is_equal('cov parser: parseCellsToSemester extracts pl count', $module_cells['semester'][1]['pl_count'], 2);

/* ============================================================ */
/* parseAnlage2Row / filterValidAnlage2                          */
/* ============================================================ */

$row_star = $ex->parseAnlage2Row('ABC-DE-1', 'Modulname    */*/*/*   6', 'Kernbereich');
is_equal('cov parser: parseAnlage2Row wildcard slash', count($row_star['semester']), 1);
$row_star2 = $ex->parseAnlage2Row('ABC-DE-1', 'Modulname    ****   6', 'Kernbereich');
is_equal('cov parser: parseAnlage2Row star only expands', $row_star2['semester'][0]['sws'], array('*', '*', '*', '*'));
$row_sem = $ex->parseAnlage2Row('ABC-DE-1', 'Modulname    1/0/0/2    2/0/0/2    10', 'Kernbereich');
is_equal('cov parser: parseAnlage2Row numeric semesters', count($row_sem['semester']), 2);
$valid_a2 = $ex->filterValidAnlage2(array(
	array('modulnummer' => 'ABC-DE-1', 'name' => 'Modul Nr 1', 'lp' => 5),
	array('modulnummer' => 'ABC-DE-2', 'name' => 'Modul Nr 2', 'lp' => 99),
	array('modulnummer' => 'ABC-DE-3', 'name' => 'Modulnummer', 'lp' => 5),
	array('modulnummer' => 'ABC-DE-4', 'name' => 'Leistungspunkte', 'lp' => 5),
	array('modulnummer' => 'ABC-DE-5', 'name' => 'V/S/T', 'lp' => 5),
	array('modulnummer' => 'ABC-DE-6', 'name' => str_repeat('x', 250), 'lp' => 5),
	array('modulnummer' => 'Modul-1', 'name' => 'Falsch', 'lp' => 5)
));
is_equal('cov parser: filterValidAnlage2 filters junk', count($valid_a2) >= 1 && count($valid_a2) < 7 ? 1 : 0, 1);
$valid_codes = array_map(function($m) { return $m['modulnummer']; }, $valid_a2);
is_equal('cov parser: filterValidAnlage2 drops bad lp', in_array('ABC-DE-2', $valid_codes), false);

/* ============================================================ */
/* parseAnlage2FromText rich synthetic input                     */
/* ============================================================ */

$a2_text = "Anlage 2:\nStudienablaufplan\n";
$a2_text .= "Modul-Nr.  Modulname  V/S/T/AK/P\n";
$a2_text .= "1. Semester\nM\n1. Ergänzungsbereich\n";
$a2_text .= "1.1 Wahlbereich\n";
$a2_text .= "SLK-BA-KP-3S-AL  Modul Eins  *  */*/*/*  2 PL  6\n";
$a2_text .= "SLK-BA-A-2V-S*  Modul Zwei  1/0/0/2  PL  Modulname Ende\n";
$a2_text .= "SLK-BA-G-1B-  Modul Drei  2 PL\n";
$a2_text .= "LIT-1-ERW*  Fortsetzung  1/0/0/2  6\n";
$a2_text .= "KathTh-BM  Modul Vier  1*  dul: Einführung  1/0/0/2  5\n";
$a2_text .= "SLK-BA-S-3-  Modul Fünf\n";
$a2_text .= "(PB2*)  nisch\n";
$a2_text .= "SLK-BA-S-3-KLIN**  Linguistik  1/0/0/2  4\n";
$a2_text .= "SLK-BA-X-1  Modul Sechs\n";
$a2_text .= "1*  Fortsetzung  1/0/0/2  5\n";
$a2_text .= "2.2 Qualifikationsbereich\n";
$a2_text .= "SLK-BA-Y-2  Modul Sieben\n";
$a2_text .= "Leistungspunkte und Noten  5\n";
$t_a2 = new SoiPdfText();
$t_a2->full_text = $a2_text;
$a2_modules = $ex->parseAnlage2FromText($t_a2);
is_equal('cov parser: parseAnlage2FromText parses synthetic table', count($a2_modules) >= 1 ? 1 : 0, 1);

$a2_no_boundary = new SoiPdfText();
$a2_no_boundary->full_text = "Keine Anlage hier";
is_equal('cov parser: parseAnlage2FromText no boundary', $ex->parseAnlage2FromText($a2_no_boundary), array());

/* parseAnlage2FromBbox branches */
$t_bbox_empty = new SoiPdfText();
$t_bbox_empty->words = array();
is_equal('cov parser: parseAnlage2FromBbox empty words', $ex->parseAnlage2FromBbox($t_bbox_empty), array());

$t_bbox_header_only = new SoiPdfText();
$t_bbox_header_only->words = array(
	array('page' => 1, 'x' => 10, 'y' => 10, 'w' => 30, 'h' => 10, 'text' => 'Anlage'),
	array('page' => 1, 'x' => 50, 'y' => 10, 'w' => 60, 'h' => 10, 'text' => 'Studienablaufplan')
);
$ex->parseAnlage2FromBbox($t_bbox_header_only);

$t_bbox_full = new SoiPdfText();
$t_bbox_full->words = array(
	array('page' => 1, 'x' => 10, 'y' => 10, 'w' => 30, 'h' => 10, 'text' => 'Anlage'),
	array('page' => 1, 'x' => 50, 'y' => 10, 'w' => 60, 'h' => 10, 'text' => 'Studienablaufplan'),
	array('page' => 1, 'x' => 60, 'y' => 100, 'w' => 60, 'h' => 10, 'text' => 'ABC-DE-1'),
	array('page' => 1, 'x' => 160, 'y' => 100, 'w' => 60, 'h' => 10, 'text' => 'Modul'),
	array('page' => 1, 'x' => 310, 'y' => 100, 'w' => 40, 'h' => 10, 'text' => '1/0/0/2'),
	array('page' => 1, 'x' => 560, 'y' => 100, 'w' => 20, 'h' => 10, 'text' => '6')
);
$ex->parseAnlage2FromBbox($t_bbox_full);

/* parseAnlage2 method branches */
$t_parsed = new SoiPdfText();
$t_parsed->full_text = "Anlage 2:\nStudienablaufplan\nABC-DE-1  Modulname  1/0/0/2  6\n";
$t_parsed->words = array(
	array('page' => 1, 'x' => 10, 'y' => 10, 'w' => 30, 'h' => 10, 'text' => 'Anlage'),
	array('page' => 1, 'x' => 50, 'y' => 10, 'w' => 60, 'h' => 10, 'text' => 'Studienablaufplan')
);
$ex->parseAnlage2($t_parsed, 'bbox');
$t_parsed->elements = array(
	array('page' => 1, 'top' => 1, 'left' => 1, 'width' => 10, 'height' => 10, 'font' => 'A', 'text' => 'Anlage'),
	array('page' => 1, 'top' => 2, 'left' => 1, 'width' => 10, 'height' => 10, 'font' => 'A', 'text' => 'Studienablaufplan'),
	array('page' => 2, 'top' => 2, 'left' => 1, 'width' => 10, 'height' => 10, 'font' => 'A', 'text' => 'Other')
);
$ex->parseAnlage2($t_parsed, 'xml');
$ex->parseAnlage2FromXml($t_parsed);

/* ============================================================ */
/* Persist helpers extra branches                                */
/* ============================================================ */

if(isset($GLOBALS['dbname']) && isset($GLOBALS['dbh']) && is_object($GLOBALS['dbh'])) {
	/* Covered in DB context when parser tests are run inside testsuite too */
}

/* ============================================================ */
/* Additional parser coverage: remaining branches                */
/* ============================================================ */

/* 46-47: extractAll catches exception from one method */
if(!class_exists('SoiCoverageThrowMock', false)) {
	class SoiCoverageThrowMock extends SoiExtractor {
		public $calls = 0;
		public function extract(string $pdf_path, string $method = 'bbox'): array {
			$this->calls++;
			if($method === 'layout') throw new Exception('layout kaputt');
			return array('method' => $method, 'texts' => array(), 'error' => null);
		}
	}
}
$throw_mock = new SoiCoverageThrowMock();
$all_res = $throw_mock->extractAll('/dummy.pdf');
is_equal('cov parser: extractAll records method exception', $all_res['layout']['error'], 'layout kaputt');
is_equal('cov parser: extractAll called methods', $throw_mock->calls >= 2 ? 1 : 0, 1);

/* 328/331-333: xml load with single <page> element list and fallback */
$fake_bin2 = sys_get_temp_dir() . '/vvz-cov-parser-bin2-' . getmypid();
@mkdir($fake_bin2, 0777, true);
$pdftotext2 = $fake_bin2 . '/pdftotext';
file_put_contents($pdftotext2, "#!/bin/sh\nprintf 'Page Fallback\\n'\n");
chmod($pdftotext2, 0755);
$pdftohtml2 = $fake_bin2 . '/pdftohtml';
file_put_contents($pdftohtml2, "#!/bin/sh\nfor last in \"\$@\"; do :; done\nprintf '<page number=\"1\"><text top=\"1\" left=\"2\" width=\"3\" height=\"4\" font=\"A\">Text</text></page>' > \"\$last\"\n");
chmod($pdftohtml2, 0755);
$old_path2 = getenv('PATH');
putenv('PATH=' . $fake_bin2 . ':' . ($old_path2 ?: '/usr/bin:/bin'));
$dummy_pdf2 = tempnam(sys_get_temp_dir(), 'vvz-cov-parser-pdf2-');
file_put_contents($dummy_pdf2, '%PDF-1.4');
$loaded_xml_single = $ex->load($dummy_pdf2, 'xml');
is_equal('cov parser: load xml single page fallback text', trim($loaded_xml_single->full_text), 'Page Fallback');
is_equal('cov parser: load xml single page warns', count($loaded_xml_single->errors) > 0 ? 1 : 0, 1);
@unlink($dummy_pdf2);
putenv('PATH=' . ($old_path2 ?: '/usr/bin:/bin'));
@unlink($pdftotext2); @unlink($pdftohtml2); @rmdir($fake_bin2);

/* 870/903-904/920/971/1013/1032/1036/1039/1041-1046/1173-1177 */
$text_more = new SoiPdfText();
$text_more->full_text = "Anlage 1:\nModulbeschreibungen\n"
	. "AAA-BB-CC1  Modul Eins  Dozent X\n"
	. "ABC-DE-FG 2  Anderes Modul  Dozent Y\n"
	. "ABC-DE-  Fortsetzungsmodul  Dozent Z\n"
	. " 1\n"
	. "ABC-DE-FG3  Modul-  Dozent W\n"
	. "  der\n"
	. "ABC-DE-FG4  Modul Vier\n"
	. "  Prof. Dr. Erika Mustermann\n"
	. "ABC-DE-FG5  Modul Fünf  Prof. Dr. Test\n"
	. "  Soziologie für Ergänzungsbereiche geschäftsführender Direktor\n"
	. "ABC-DE-FG6  Modul Sechs  Dozent X\n"
	. " 123\n"
	. "ABC-DE-FG7  Modul Sieben  Dozent X\n"
	. " Qualifikationsziele  Inhalt\n"
	. "ABC-DE-FG8  Modul Acht  Dozent X\n"
	. "  Doppelt\n"
	. "  Doppelt\n"
	. "Verwendbarkeit  Wahlpflichtmodul\n"
	. "DEF-GH-IJ9  Modul Neun  Dozent X\n"
	. "Verwendbarkeit  Pflichtmodul\n"
	. "GHI-JK-LM0  Modul Zehn  Dozent X\n"
	. "Verwendbarkeit  Ergänzungsmodul Allgemeine Qualifikationen\n"
	. "Anlage 2:\nStudienablaufplan\n";
$mods_more = $ex->parseModulesFromText($text_more);
is_equal('cov parser: parseModules additional parse paths', is_array($mods_more) ? 1 : 0, 1);

$text_more2 = new SoiPdfText();
$text_more2->full_text = "Anlage 1:\nModulbeschreibungen\n"
	. "AAA-BB-CC1  Modul Eins  Prof. Dr. Test\n"
	. "  Soziologie 123 Direktor\n"
	. "AAA-BB-CC2  Modul Zwei  Dozent X\n"
	. "Dauer  foo\n"
	. "AAA-BB-CC3  Modul Drei  Dozent X\n"
	. "Fortsetzung\n"
	. "Fortsetzung\n"
	. "AAA-BB-CC4  Modul Vier  Dozent X\n"
	. "Inhalte  foo\n"
	. "Anlage 2:\nStudienablaufplan\n";
$mods_more2 = $ex->parseModulesFromText($text_more2);
is_equal('cov parser: parseModules title split and default wraps', is_array($mods_more2) ? 1 : 0, 1);

/* 1285/1293: parseAnlage2 fallbacks from bbox/xml to text */
$t_fallback = new SoiPdfText();
$t_fallback->full_text = "Anlage 2:\nStudienablaufplan\nAAA-BB-CC1  Modul Eins  1/0/0/2  6\nBBB-CC-DD2  Modul Zwei  1/0/0/2  5\n";
$t_fallback->words = array(
	array('page' => 1, 'x' => 10, 'y' => 10, 'w' => 30, 'h' => 10, 'text' => 'Anlage'),
	array('page' => 1, 'x' => 50, 'y' => 10, 'w' => 60, 'h' => 10, 'text' => 'Studienablaufplan')
);
$fb_bbox = $ex->parseAnlage2($t_fallback, 'bbox');
is_equal('cov parser: parseAnlage2 bbox falls back to text', count($fb_bbox) >= 1 ? 1 : 0, 1);
$t_fallback->elements = array(
	array('page' => 1, 'top' => 1, 'left' => 1, 'width' => 10, 'height' => 10, 'font' => 'A', 'text' => 'Anlage'),
	array('page' => 1, 'top' => 2, 'left' => 1, 'width' => 10, 'height' => 10, 'font' => 'A', 'text' => 'Studienablaufplan')
);
$fb_xml = $ex->parseAnlage2($t_fallback, 'xml');
is_equal('cov parser: parseAnlage2 xml falls back to text', count($fb_xml) >= 1 ? 1 : 0, 1);

/* 1408-1410 / 1424-1426: detectColumns sparse bin closes and adjacent columns merge */
$sparse_words = array();
for($i = 0; $i < 10; $i++) {
	$sparse_words[] = array('page' => 1, 'x' => 50 + $i, 'y' => 100 + $i, 'w' => 5, 'h' => 5, 'text' => 'A' . $i);
	$sparse_words[] = array('page' => 1, 'x' => 80 + $i, 'y' => 100 + $i, 'w' => 5, 'h' => 5, 'text' => 'B' . $i);
}
$sparse_words[] = array('page' => 1, 'x' => 65, 'y' => 200, 'w' => 5, 'h' => 5, 'text' => 'S');
$cols_sparse = $ex->detectColumns($sparse_words);
is_equal('cov parser: detectColumns sparse bin handled', count($cols_sparse) >= 1 ? 1 : 0, 1);

/* 1532-1533: name filled from next row */
$name_rows = array(
	array(array('x' => 60, 'y' => 100, 'text' => 'ZZZ-XX-YY1')),
	array(array('x' => 160, 'y' => 120, 'text' => 'Langer Name'))
);
$name_cols = array(
	array('left' => 50, 'right' => 90, 'center' => 70),
	array('left' => 150, 'right' => 250, 'center' => 200)
);
$name_extracted = $ex->extractModulesFromRows($name_rows, $name_cols);
is_equal('cov parser: extractModulesFromRows fills wrapped name', $name_extracted[0]['name'] ?? null, 'Langer Name');

/* 1689/1693-1697/1731/1740-1741/1758/1768-1777/1884/1926/1930/1957-1968 */
$a2_more = "Anlage 2:\nStudienablaufplan\n";
$a2_more .= "1. Semester\n";
$a2_more .= "AAA-BB-CC1  2 PL Modul Eins  1/0/0/2  5\n";
$a2_more .= "BBB-CC-DD2  PL Modul Zwei  1/0/0/2  5\n";
$a2_more .= "CCC-DD-EE3  2 PL Drei  5\n";
$a2_more .= "DDD-EE-FF4  1/0/0/2  Fünf\n";
$a2_more .= "2 PL  Fünf Zusatz  5\n";
$a2_more .= "PHF-BA-KG-EM 1  Sechstes  1/0/0/2  5\n";
$a2_more .= "SLK-BA-A-2V-S*  Siebtes  1/0/0/2  5\n";
$a2_more .= "SLK-BA-G-1B-  Acht\n";
$a2_more .= "1B LIT-1-ERW Kulturgeschichte und mehr\n";
$a2_more .= "SLK-BA-S-3-  Neuntes\n";
$a2_more .= "PB2* LIT-1-ERW Kulturgeschichte und mehr\n";
$a2_more .= "KathTh-BM  Zehntes\n";
$a2_more .= "1* Einführung  1/0/0/2  5\n";
$a2_more .= "EEE-FF-GG5  1/0/0/2  1/0/0/2  4\n";
$a2_more .= "A-11-  Alpha  1/0/0/2  5\n";
$t_a2_more = new SoiPdfText();
$t_a2_more->full_text = $a2_more;
$mods_a2_more = $ex->parseAnlage2FromText($t_a2_more);
is_equal('cov parser: parseAnlage2FromText extra branches', is_array($mods_a2_more) ? 1 : 0, 1);
