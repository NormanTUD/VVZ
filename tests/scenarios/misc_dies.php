<?php
require_once dirname(__DIR__) . '/cli_guard.php';
require_once($GLOBALS['scenario_root'].'/functions.php');
$GLOBALS['logged_in_user_id'] = 1;
$GLOBALS['user_role_id'] = 1;
$variant = $GLOBALS['scenario_variant'];
if($variant === 'discordian_invalid') {
	discordian_date('--');
} else if($variant === 'output_class') {
	get_output_class('no_such_class_cov');
} else if($variant === 'sanitize_deep') {
	sanitize_data(array(), 300);
} else if($variant === 'semester_bad') {
	get_semester_begin_and_end(2020, 'BadType');
} else if($variant === 'weekday_bad') {
	wochentag_to_weekday('XX');
} else if($variant === 'role_array') {
	check_this_user_role(array(array(1)));
} else if($variant === 'value_unsupported') {
	value_fits_into_db_column('startpage', 'veranstaltung', 'name', 'x', 'Name', 'decimal(4,1)');
} else if($variant === 'valid_institut_none') {
	start_transaction();
	rquery('SET FOREIGN_KEY_CHECKS=0');
	rquery('DELETE FROM institut');
	rquery('SET FOREIGN_KEY_CHECKS=1');
	get_valid_institut(null);
} else if($variant === 'get_longest_functions') {
	get_longest_function_names();
} else if($variant === 'get_spalte_missing') {
	get_spalte('missing', array(), array());
} else if($variant === 'get_spalte_no_alt') {
	get_spalte('x', array('x' => array('nr' => null, 'optional' => 0)), array());
} else if($variant === 'add_output_no_name') {
	add_to_output('', 'x');
} else if($variant === 'sperrvermerk_not_admin') {
	$GLOBALS['logged_in_user_id'] = 999999;
	set_semester_sperrvermerk(1, 1);
}
