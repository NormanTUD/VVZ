<?php
require_once dirname(__DIR__) . '/cli_guard.php';
$variant = $GLOBALS['scenario_variant'];
if($variant === 'new_demo_uni') {
	$_GET['new_demo_uni'] = 1;
	$GLOBALS['selftest_already_done'] = 1;
	require_once($GLOBALS['scenario_root'].'/functions.php');
} else {
	require_once($GLOBALS['scenario_root'].'/functions.php');
	if($variant === 'plan_invalid') {
		get_plan_id('invalid_plan');
	} else if($variant === 'zyklus_name_invalid') {
		get_zahlungszyklus_name_by_monate(99);
	} else if($variant === 'zyklus_monate_invalid') {
		get_zahlungszyklus_monate_by_name('quartal');
	} else if($variant === 'demo_expiry') {
		start_transaction();
		$GLOBALS['dbname'] = 'vvztud';
		get_demo_expiry_time();
		$GLOBALS['dbname'] = 'startpage';
		$kunde = get_kunde_id_by_db_name($GLOBALS['dbname']);
		rquery('UPDATE vvz_global.kundendaten SET plan_id = 1 WHERE id = ' . esc($kunde));
		rquery('UPDATE instance_config SET installation_date = NOW()');
		get_demo_expiry_time();
		rquery('UPDATE instance_config SET installation_date = NOW() - INTERVAL 30 DAY');
		get_demo_expiry_time();
		rollback();
	} else if($variant === 'demo_getters') {
		start_transaction();
		$kunde = get_kunde_id_by_db_name($GLOBALS['dbname']);
		$db = $GLOBALS['dbname'];
		rquery('UPDATE vvz_global.kundendaten SET name = ' . esc($db) . ', universitaet = ' . esc($db) . ', email = ' . esc($db) . ', ort = ' . esc($db) . ', plz = ' . esc($db) . ' WHERE id = ' . esc($kunde));
		get_kunde_name();
		get_university_name();
		get_kunde_email();
		get_kunde_ort();
		get_kunde_plz();
		rollback();
	} else if($variant === 'is_demo_false') {
		start_transaction();
		$kunde = get_kunde_id_by_db_name($GLOBALS['dbname']);
		rquery('UPDATE vvz_global.kundendaten SET plan_id = 2 WHERE id = ' . esc($kunde));
		is_demo();
		db_is_demo($GLOBALS['dbname'], 1);
		rollback();
	} else if($variant === 'db_is_demo_tables') {
		rquery('DROP DATABASE IF EXISTS db_vvz_covdemo2');
		rquery('CREATE DATABASE db_vvz_covdemo2');
		rquery('USE db_vvz_covdemo2');
		rquery('CREATE TABLE instance_config (id int)');
		rquery('CREATE TABLE plan (id int, name varchar(100))');
		rquery('USE `' . $GLOBALS['dbname'] . '`');
		$GLOBALS['is_demo'] = array();
		db_is_demo('db_vvz_covdemo2', 1);
	} else if($variant === 'kunde_db_name_lookup') {
		$kunde = get_kunde_id_by_db_name($GLOBALS['dbname']);
		rquery('UPDATE vvz_global.kundendaten SET urlname = "covuni" WHERE id = ' . esc($kunde));
		$_SERVER['REDIRECT_URL'] = '/v/covuni/';
		get_kunde_db_name();
	} else if($variant === 'demo_expiry_error') {
		$GLOBALS['logged_in_user_id'] = 1;
		start_transaction();
		$kunde = get_kunde_id_by_db_name($GLOBALS['dbname']);
		rquery('UPDATE vvz_global.kundendaten SET plan_id = 1 WHERE id = ' . esc($kunde));
		$_SERVER['REDIRECT_URL'] = '/v/nonexistent_cov/';
		get_demo_expiry_time();
	}
}
