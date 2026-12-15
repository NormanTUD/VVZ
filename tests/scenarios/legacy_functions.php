<?php
require_once dirname(__DIR__) . '/cli_guard.php';
require_once($GLOBALS['scenario_root'].'/functions.php');
$GLOBALS['logged_in_user_id'] = 1;
$GLOBALS['user_role_id'] = 1;
$db = 'db_vvz_covlegacy';
rquery('SET FOREIGN_KEY_CHECKS=0');
rquery('DROP DATABASE IF EXISTS `'.$db.'`');
rquery('CREATE DATABASE `'.$db.'`');
rquery('USE `'.$db.'`');
rquery('SET FOREIGN_KEY_CHECKS=1');
rquery('CREATE TABLE `pruefung` (`id` int unsigned NOT NULL AUTO_INCREMENT, `pruefungsnummer` varchar(100) DEFAULT NULL, `veranstaltung_id` int unsigned DEFAULT NULL, `pruefungstyp_id` int unsigned DEFAULT NULL, `name` varchar(200) DEFAULT NULL, `datum` date DEFAULT NULL, `stunde` varchar(20) DEFAULT NULL, `raum_id` int unsigned DEFAULT NULL, PRIMARY KEY (`id`)) ENGINE=InnoDB DEFAULT CHARSET=utf8');
rquery('CREATE TABLE `nachpruefung` (`id` int unsigned NOT NULL AUTO_INCREMENT, `pruefungs_id` int unsigned DEFAULT NULL, `raum_id` int unsigned DEFAULT NULL, `datum` date DEFAULT NULL, `stunde` varchar(20) DEFAULT NULL, PRIMARY KEY (`id`)) ENGINE=InnoDB DEFAULT CHARSET=utf8');
rquery('CREATE TABLE `pruefungsnummer` (`id` int unsigned NOT NULL AUTO_INCREMENT, `pruefungsnummer` varchar(100) DEFAULT NULL, `veranstaltung_id` int unsigned DEFAULT NULL, `pruefungstyp_id` int unsigned DEFAULT NULL, `name` varchar(200) DEFAULT NULL, `datum` date DEFAULT NULL, `stunde` varchar(20) DEFAULT NULL, `raum_id` int unsigned DEFAULT NULL, PRIMARY KEY (`id`)) ENGINE=InnoDB DEFAULT CHARSET=utf8');
rquery('CREATE TABLE `raum` (`id` int unsigned NOT NULL AUTO_INCREMENT, `gebaeude_id` int unsigned DEFAULT NULL, `raumnummer` varchar(50) DEFAULT NULL, PRIMARY KEY (`id`)) ENGINE=InnoDB DEFAULT CHARSET=utf8');
rquery('CREATE TABLE `gebaeude` (`id` int unsigned NOT NULL AUTO_INCREMENT, `abkuerzung` varchar(20) DEFAULT NULL, `name` varchar(100) DEFAULT NULL, PRIMARY KEY (`id`)) ENGINE=InnoDB DEFAULT CHARSET=utf8');
rquery('CREATE TABLE `pruefungstyp` (`id` int unsigned NOT NULL AUTO_INCREMENT, `name` varchar(100) DEFAULT NULL, PRIMARY KEY (`id`)) ENGINE=InnoDB DEFAULT CHARSET=utf8');
rquery('CREATE TABLE `veranstaltung` (`id` int unsigned NOT NULL AUTO_INCREMENT, `titel` varchar(200) DEFAULT NULL, PRIMARY KEY (`id`)) ENGINE=InnoDB DEFAULT CHARSET=utf8');
rquery('INSERT INTO gebaeude (id,abkuerzung,name) VALUES (1,"CovG","CovGeb")');
rquery('INSERT INTO raum (id,gebaeude_id,raumnummer) VALUES (1,1,"CovR1"),(2,1,"CovR2")');
rquery('INSERT INTO pruefungstyp (id,name) VALUES (1,"Klausur")');
rquery('INSERT INTO veranstaltung (id,titel) VALUES (1,"CovVer")');
$GLOBALS['dbname'] = $db;

/* create_pruefung success + occupied warning */
create_pruefung(1, 1, 'CovExamA', 'CovPN1', '2099-01-01', '1', 1);
create_pruefung(1, 1, 'CovExamB', 'CovPN2', '2099-01-01', '1', 1);
/* update_pruefung */
update_pruefung(1, 1, 1, 'CovPN1x', 'CovExamA', '2099-01-01', '1', 1);
/* create_nachpruefung success + warning */
create_nachpruefung(1, '2099-01-01', 1, '1');
create_nachpruefung(1, '2099-01-01', 1, '1');
update_nachpruefung(1, 1, '2099-01-01', 1, '1');
/* null date/room row for false branch in list */
rquery("INSERT INTO nachpruefung (pruefungs_id, raum_id, datum, stunde) VALUES (1, NULL, NULL, NULL)");
/* raum_ist_belegt branches */
raum_ist_belegt(1, '2099-01-01', '1', 999, null);
raum_ist_belegt(1, '2099-01-01', '1', null, 999);
rquery("INSERT INTO nachpruefung (pruefungs_id, raum_id, datum, stunde) VALUES (1, 2, '2099-05-05', '5')");
raum_ist_belegt(2, '2099-05-05', '5', null, 999);
/* html/list helpers */
create_pruefungsmoeglichkeiten_html(1);
create_nachpruefung_liste(1);
create_pruefungsplan(array(1));
create_pruefungsplan(array(999));
/* create_modul_html + vvz helper */
rquery('CREATE TABLE `studiengang` (`id` int unsigned NOT NULL AUTO_INCREMENT, `name` varchar(100) DEFAULT NULL, PRIMARY KEY (`id`)) ENGINE=InnoDB DEFAULT CHARSET=utf8');
rquery('INSERT INTO studiengang (id,name) VALUES (1,"CovStg")');
rquery('CREATE TABLE `veranstaltung_nach_modul` (`veranstaltung_id` int unsigned, `modul_id` int unsigned) ENGINE=InnoDB DEFAULT CHARSET=utf8');
rquery('INSERT INTO veranstaltung_nach_modul VALUES (1,1)');
ob_start();
create_modul_html(1, array(1 => array(1, 'CovModul')), 1);
create_modul_html_vvz(1);
create_modul_html_vvz(0);
ob_end_clean();
rquery('CREATE TABLE `veranstaltung_nach_studiengang` (`veranstaltung_id` int unsigned, `studiengang_id` int unsigned) ENGINE=InnoDB DEFAULT CHARSET=utf8');
rquery('INSERT INTO veranstaltung_nach_studiengang VALUES (1,1)');
ob_start();
create_studiengang_html_vvz(1);
ob_end_clean();
/* duplicate ignored create_pruefung -> inserted_id 0 branch */
rquery('ALTER TABLE `pruefung` ADD UNIQUE KEY `cov_unique` (`veranstaltung_id`,`pruefungsnummer`)');
create_pruefung(1, 1, 'CovExamDup', 'CovPN1x', '2099-01-01', '1', 1);
/* cleanup */
rquery('USE `startpage`');
rquery('DROP DATABASE IF EXISTS `'.$db.'`');
