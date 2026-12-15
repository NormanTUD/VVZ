<?php
require_once dirname(__DIR__) . '/cli_guard.php';
require_once($GLOBALS['scenario_root'].'/functions.php');
$GLOBALS['logged_in_user_id'] = 1;
$GLOBALS['user_role_id'] = 1;
$GLOBALS['user_role_cache'] = array();
$GLOBALS['memoize'] = array();
$variant = $GLOBALS['scenario_variant'];
switch($variant) {
	case 'discordian':
		discordian_date('2020-01');
		break;
	case 'output_class':
		get_output_class('does-not-exist');
		break;
	case 'sanitize':
		sanitize_data(array(), 300);
		break;
	case 'semester_type':
		get_semester_begin_and_end(2020, 'BadType');
		break;
	case 'weekday':
		wochentag_to_weekday('XX');
		break;
	case 'spalte_missing':
		get_spalte('x', array('x' => array('nr' => null, 'optional' => 0)), array());
		break;
	case 'spalte_unknown':
		get_spalte('missing', array(), array());
		break;
	case 'data_where':
		get_data_that_would_be_deleted($GLOBALS['dbname'], 'language', 'bad');
		break;
	case 'data_table':
		get_data_that_would_be_deleted($GLOBALS['dbname'], 'bad-name', array());
		break;
	case 'data_empty':
		get_data_that_would_be_deleted($GLOBALS['dbname'], '', array());
		break;
	case 'merge_invalid':
		merge_data('bad-name', array(1), 2);
		break;
	case 'insert_bad_data':
		insert_values('language', array('name'), 'not-array');
		break;
	case 'insert_bad_cols':
		insert_values('language', 'not-array', array());
		break;
	case 'insert_no_db':
		insert_values('', array('name'), array());
		break;
	case 'install_bad':
		run_install_query('language', 'not-array');
		break;
	case 'install_no_db':
		run_install_query('', array());
		break;
	case 'role_array':
		check_this_user_role(array(array(1)));
		break;
	case 'longest_functions':
		get_longest_function_names();
		break;
	case 'get_valid_institut_empty':
		rquery('DROP DATABASE IF EXISTS db_vvz_cov_empty');
		rquery('CREATE DATABASE db_vvz_cov_empty');
		$GLOBALS['dbh']->select_db('db_vvz_cov_empty');
		rquery('CREATE TABLE institut (id int unsigned auto_increment primary key, name varchar(100), start_nr int)');
		$GLOBALS['dbname'] = 'db_vvz_cov_empty';
		get_valid_institut(null);
		break;
	case 'delete_demo':
		rquery('DROP DATABASE IF EXISTS db_vvz_covdemo');
		rquery('CREATE DATABASE db_vvz_covdemo');
		rquery('USE db_vvz_covdemo');
		rquery('CREATE TABLE instance_config (id int, installation_date datetime)');
		rquery('CREATE TABLE plan (id int, name varchar(100))');
		rquery('INSERT INTO instance_config (id, installation_date) VALUES (1, NOW() - INTERVAL 30 DAY)');
		rquery('DROP DATABASE IF EXISTS db_vvz_covdemo_empty');
		rquery('CREATE DATABASE db_vvz_covdemo_empty');
		rquery('USE db_vvz_covdemo_empty');
		rquery('CREATE TABLE instance_config (id int, installation_date datetime)');
		rquery('INSERT INTO vvz_global.kundendaten (dbname, urlname, universitaet, name, plan_id) VALUES ("db_vvz_covdemo", "covdemo", "CovUni", "Cov", 1) ON DUPLICATE KEY UPDATE plan_id=1');
		rquery('INSERT INTO vvz_global.kundendaten (dbname, urlname, universitaet, name, plan_id) VALUES ("db_vvz_covdemo_empty", "covdemo2", "CovUni", "Cov", 1) ON DUPLICATE KEY UPDATE plan_id=1');
		rquery('UPDATE vvz_global.kundendaten SET plan_id = 1');
		rquery('USE `' . $GLOBALS['dbname'] . '`');
		delete_demo();
		break;
	case 'product_update':
		$_GET['product'] = 'pro_faculty';
		require_once($GLOBALS['scenario_root'].'/functions.php');
		break;
}
