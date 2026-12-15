<?php
require_once __DIR__ . '/cli_guard.php';
	require_once(dirname(__DIR__).'/share_helpers.php');

	is_equal(
		'share: base url root with https',
		vvz_share_public_base_url(array('HTTP_HOST' => 'example.org', 'HTTPS' => 'on', 'REQUEST_URI' => '/startseite?x=1')),
		'https://example.org/'
	);
	is_equal(
		'share: base url subdirectory',
		vvz_share_public_base_url(array('HTTP_HOST' => 'example.org', 'REQUEST_URI' => '/vvz/startseite')),
		'http://example.org/vvz/'
	);
	is_equal(
		'share: base url v path',
		vvz_share_public_base_url(array('HTTP_HOST' => 'example.org', 'REQUEST_URI' => '/v/uni/startseite')),
		'http://example.org/v/uni/'
	);
	is_equal(
		'share: base url forwarded https',
		vvz_share_public_base_url(array('HTTP_HOST' => 'example.org', 'HTTP_X_FORWARDED_PROTO' => 'https', 'REQUEST_URI' => '/')),
		'https://example.org/'
	);
	is_equal(
		'share: base url port 443',
		vvz_share_public_base_url(array('HTTP_HOST' => 'example.org', 'SERVER_PORT' => 443, 'REQUEST_URI' => '/')),
		'https://example.org/'
	);

	is_equal(
		'share: absolute url with params',
		vvz_share_absolute_url('startseite', array('studiengang' => '2', 'veranstaltung' => array(1, 2), 'empty' => '', 'skip' => null), array('HTTP_HOST' => 'example.org', 'HTTPS' => 'on', 'REQUEST_URI' => '/startseite')),
		'https://example.org/startseite?studiengang=2&veranstaltung%5B0%5D=1&veranstaltung%5B1%5D=2'
	);
	is_equal(
		'share: absolute url removes empty arrays',
		vvz_share_absolute_url('startseite', array('modul' => array()), array('HTTP_HOST' => 'example.org', 'REQUEST_URI' => '/')),
		'http://example.org/startseite'
	);
	is_equal(
		'share: base url handles unparsable uri',
		vvz_share_public_base_url(array('HTTP_HOST' => 'example.org', 'REQUEST_URI' => 'http://')),
		'http://example.org/'
	);
	is_equal(
		'share: absolute url with leading slash path',
		vvz_share_absolute_url('/admin', array(), array('HTTP_HOST' => 'example.org', 'REQUEST_URI' => '/')),
		'http://example.org/admin'
	);

	is_equal(
		'share: startseite url keeps context and filters',
		vvz_share_startseite_url(array('semester' => '3', 'institut' => '2', 'studiengang' => '5', 'bereich' => '4', 'vltitel' => 'Logik', 'wochentag' => 'Mo', 'ignored' => 'x'), true, array('HTTP_HOST' => 'example.org', 'HTTPS' => 'on', 'REQUEST_URI' => '/startseite')),
		'https://example.org/startseite?semester=3&institut=2&studiengang=5&bereich=4&vltitel=Logik&wochentag=Mo'
	);
	is_equal(
		'share: startseite url without filters',
		vvz_share_startseite_url(array('semester' => '3', 'studiengang' => '5', 'vltitel' => 'Logik'), false, array('HTTP_HOST' => 'example.org', 'REQUEST_URI' => '/startseite')),
		'http://example.org/startseite?semester=3&studiengang=5'
	);
	is_equal(
		'share: startseite url keeps module array',
		vvz_share_startseite_url(array('studiengang' => '5', 'modul' => array('7', '8')), true, array('HTTP_HOST' => 'example.org', 'REQUEST_URI' => '/startseite')),
		'http://example.org/startseite?studiengang=5&modul%5B0%5D=7&modul%5B1%5D=8'
	);

	is_equal(
		'share: normalize ids from scalar and arrays',
		vvz_share_normalize_ids(array(array('1,2'), '2;3', 'bad', '0', '-1', null)),
		array(1, 2, 3)
	);
	is_equal('share: normalize ids scalar', vvz_share_normalize_ids('42'), array(42));
	is_equal('share: normalize ids empty', vvz_share_normalize_ids(array()), array());

	is_equal(
		'share: stundenplan url contains selection and context',
		vvz_share_stundenplan_url(
			array(12, 34, 12),
			array('semester' => '3', 'institut' => '2', 'studiengang' => '5', 'bereich' => '4', 'dozent' => '9', 'modul' => array('7', '8'), 'empty' => ''),
			array('HTTP_HOST' => 'example.org', 'HTTPS' => 'on', 'REQUEST_URI' => '/startseite')
		),
		'https://example.org/startseite?semester=3&institut=2&studiengang=5&bereich=4&dozent=9&modul%5B0%5D=7&modul%5B1%5D=8&veranstaltung%5B0%5D=12&veranstaltung%5B1%5D=34'
	);
	is_equal(
		'share: stundenplan url without selection',
		vvz_share_stundenplan_url(array(), array('studiengang' => '5'), array('HTTP_HOST' => 'example.org', 'REQUEST_URI' => '/startseite')),
		'http://example.org/startseite?studiengang=5'
	);

	is_equal(
		'share: pruefungsliste url contains context and flag',
		vvz_share_pruefungsliste_url(array('semester' => '3', 'institut' => '2', 'studiengang' => '5', 'bereich' => '4', 'ignored' => 'x'), array('HTTP_HOST' => 'example.org', 'HTTPS' => 'on', 'REQUEST_URI' => '/startseite')),
		'https://example.org/startseite?semester=3&institut=2&studiengang=5&bereich=4&show_pruefungen=1'
	);
	is_equal(
		'share: pruefungsliste url always has flag',
		vvz_share_pruefungsliste_url(array(), array('HTTP_HOST' => 'example.org', 'REQUEST_URI' => '/startseite')),
		'http://example.org/startseite?show_pruefungen=1'
	);

	$panel = vvz_share_panel_html('https://example.org/startseite?studiengang=1&institut=2', 'Ansicht teilen');
	regex_matches('share: panel uses details element', $panel, '/^<details class="share_panel">/');
	regex_matches('share: panel has summary', $panel, '/<summary>Ansicht teilen<\/summary>/');
	regex_matches('share: panel has readonly input id', $panel, '/<input id="vvz_share_url_1" type="text" readonly/');
	regex_matches('share: panel escapes url in input', $panel, '/value="https:\/\/example\.org\/startseite\?studiengang=1&amp;institut=2"/');
	regex_matches('share: panel has copy button', $panel, '/class="button_like share_copy_button" data-share-target="vvz_share_url_1"/');
	regex_matches('share: panel has native share button', $panel, '/class="button_like share_native_button" data-share-url="https:\/\/example\.org\/startseite\?studiengang=1&amp;institut=2" hidden/');
	regex_matches('share: panel has status element', $panel, '/class="share_copy_status" role="status" aria-live="polite"/');
	regex_matches('share: panel contains qr svg', $panel, '/<div class="share_qr"><svg /');
	regex_matches('share: panel contains hint', $panel, '/class="share_hint"/');

	$second_panel = vvz_share_panel_html('https://example.org/x', '<script>');
	regex_matches('share: panel escapes title', $second_panel, '/<summary>&lt;script&gt;<\/summary>/');
	regex_matches('share: panel increments input id', $second_panel, '/id="vvz_share_url_2"/');
	is_equal('share: panel empty url returns empty', vvz_share_panel_html('', 'Titel'), '');

	$too_long_panel = vvz_share_panel_html('https://example.org/'.str_repeat('a', 2330));
	regex_matches('share: panel fallback for too long qr link', $too_long_panel, '/zu lang für einen QR-Code/');

?>
