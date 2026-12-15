<?php
require_once __DIR__ . '/cli_guard.php';
	require_once(dirname(__DIR__).'/qr_helpers.php');

	is_equal('qr: gf exp zero is one', qr_gf_exp(0), 1);
	is_equal('qr: gf exp wraps negative', qr_gf_exp(-1), 142);
	is_equal('qr: gf exp wraps large', qr_gf_exp(255), 1);
	is_equal('qr: gf log of one is zero', qr_gf_log(1), 0);
	is_equal('qr: gf multiply by zero', qr_gf_mul(0, 123), 0);
	is_equal('qr: gf multiply by zero reversed', qr_gf_mul(123, 0), 0);
	is_equal('qr: gf multiply one', qr_gf_mul(1, 77), 77);
	is_equal('qr: gf multiply symmetry', qr_gf_mul(12, 34), qr_gf_mul(34, 12));

	is_equal('qr: rs blocks invalid version', qr_rs_blocks(0), array());
	is_equal('qr: rs blocks version one M', qr_rs_blocks(1), array(array(1, 26, 16)));
	is_equal('qr: pattern positions invalid version', qr_pattern_positions(0), array());
	is_equal('qr: pattern positions version one empty', qr_pattern_positions(1), array());
	is_equal('qr: pattern positions version seven', qr_pattern_positions(7), array(6, 22, 38));
	is_equal('qr: data capacity version one', qr_data_capacity_words(1), 16);
	is_equal('qr: choose version one for 14 bytes', qr_choose_version(14), 1);
	is_equal('qr: choose version two for 15 bytes', qr_choose_version(15), 2);
	is_equal('qr: choose version two max 26 bytes', qr_choose_version(26), 2);
	is_equal('qr: choose version three for 27 bytes', qr_choose_version(27), 3);
	is_equal('qr: choose version ten for 213 bytes', qr_choose_version(213), 10);
	is_equal('qr: choose version max 2331 bytes', qr_choose_version(2331), 40);
	is_equal('qr: choose version overflow returns null', qr_choose_version(2332), null);

	is_equal('qr: rs generator one ecc', qr_rs_generator(1), array(1, 1));
	is_equal('qr: rs generator two ecc length', count(qr_rs_generator(2)), 3);
	is_equal('qr: rs ecc empty data zero count', qr_rs_ecc(array(), 0), array());
	is_equal('qr: rs ecc returns requested length', count(qr_rs_ecc(array(1, 2, 3), 4)), 4);

	is_equal('qr: mask 0 condition', qr_mask_condition(0, 1, 1), true);
	is_equal('qr: mask 0 no match', qr_mask_condition(0, 1, 2), false);
	is_equal('qr: mask 1 condition', qr_mask_condition(1, 2, 1), true);
	is_equal('qr: mask 2 condition', qr_mask_condition(2, 1, 3), true);
	is_equal('qr: mask 3 condition', qr_mask_condition(3, 1, 2), true);
	is_equal('qr: mask 4 condition', qr_mask_condition(4, 2, 3), true);
	is_equal('qr: mask 5 condition', qr_mask_condition(5, 0, 0), true);
	is_equal('qr: mask 6 condition', qr_mask_condition(6, 0, 0), true);
	is_equal('qr: mask 7 condition', qr_mask_condition(7, 0, 0), true);
	is_equal('qr: invalid mask returns false', qr_mask_condition(99, 0, 0), false);

	$matrix = qr_matrix('hello world');
	is_equal('qr: matrix version for hello world', $matrix['version'], 1);
	is_equal('qr: matrix size for hello world', $matrix['size'], 21);
	is_equal('qr: matrix mask for hello world', $matrix['mask'], 3);
	$rows = array();
	for($r = 0; $r < $matrix['size']; $r++) {
		$line = '';
		for($c = 0; $c < $matrix['size']; $c++) {
			$line .= $matrix['modules'][$r][$c] ? '1' : '0';
		}
		$rows[] = $line;
	}
	is_equal('qr: hello world matrix matches reference', hash('sha256', implode("\n", $rows)), '51672c7be5800174ed75f085eb2759b81a4a531f347e1ef211f442bb5b013830');

	$url_matrix = qr_matrix('https://example.org/startseite?studiengang=1&institut=2');
	is_equal('qr: url matrix version', $url_matrix['version'], 4);
	is_equal('qr: url matrix size', $url_matrix['size'], 33);
	is_equal('qr: url matrix mask', $url_matrix['mask'], 2);
	$url_rows = array();
	for($r = 0; $r < $url_matrix['size']; $r++) {
		$line = '';
		for($c = 0; $c < $url_matrix['size']; $c++) {
			$line .= $url_matrix['modules'][$r][$c] ? '1' : '0';
		}
		$url_rows[] = $line;
	}
	is_equal('qr: url matrix matches reference', hash('sha256', implode("\n", $url_rows)), '795a2699ad70ed5d163b87da4d714f184873215e9078e47a19d9a58c95cee9d0');

	is_equal('qr: empty text encodes as version one', qr_matrix('')['version'], 1);
	is_equal('qr: too long text returns null matrix', qr_matrix(str_repeat('a', 2332)), null);

	$svg = qr_svg('hello world', array('pixel_size' => 190, 'margin' => 4, 'title' => 'Test <QR>'));
	regex_matches('qr: svg has svg root', $svg, '/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/');
	regex_matches('qr: svg uses requested pixel size', $svg, '/width="190" height="190"/');
	regex_matches('qr: svg has viewBox with quiet zone', $svg, '/viewBox="0 0 29 29"/');
	regex_matches('qr: svg includes escaped title', $svg, '/<title>Test &lt;QR&gt;<\/title>/');
	regex_matches('qr: svg has white background', $svg, '/<rect width="100%" height="100%" fill="#ffffff"\/>/');
	regex_matches('qr: svg has dark path', $svg, '/<path d="M[0-9,hvzM-]+" fill="#000000"\/>/');
	regex_matches('qr: svg is accessible', $svg, '/role="img" aria-label="QR-Code"/');
	regex_matches('qr: svg uses crisp edges', $svg, '/shape-rendering="crispEdges"/');

	$svg_defaults = qr_svg('hello world');
	regex_matches('qr: svg default pixel size', $svg_defaults, '/width="200" height="200"/');
	regex_fails('qr: svg default has no title tag', $svg_defaults, '/<title>/');
	is_equal('qr: svg returns empty for too long text', qr_svg(str_repeat('a', 2332)), '');

?>
