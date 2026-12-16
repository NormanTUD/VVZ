const fs = require('fs');
const path = require('path');
const { test, expect } = require('../../fixtures');
const { pages, dbQuery, dbLookup } = require('../../helpers');

function assertEmpty(rows, label, sql) {
	expect(rows.length, `${label} fehlgeschlagen.\nSQL: ${sql}\nGefundene inkonsistente Zeilen (${rows.length}): ${JSON.stringify(rows.slice(0, 20), null, 2)}`).toBe(0);
}

test.describe('Backend-Konsistenzprüfungen', () => {
	test('Referenzielle Integrität: Veranstaltungen, Metadaten, Prüfungen', async () => {
		const checks = [
			['Veranstaltung ohne Dozent', 'SELECT v.id, v.name, v.dozent_id FROM veranstaltung v LEFT JOIN dozent d ON d.id = v.dozent_id WHERE v.dozent_id IS NOT NULL AND d.id IS NULL LIMIT 20'],
			['Veranstaltung ohne Institut', 'SELECT v.id, v.name, v.institut_id FROM veranstaltung v LEFT JOIN institut i ON i.id = v.institut_id WHERE v.institut_id IS NOT NULL AND i.id IS NULL LIMIT 20'],
			['Veranstaltung ohne Semester', 'SELECT v.id, v.name, v.semester_id FROM veranstaltung v LEFT JOIN semester s ON s.id = v.semester_id WHERE v.semester_id IS NOT NULL AND s.id IS NULL LIMIT 20'],
			['Veranstaltung ohne Veranstaltungstyp', 'SELECT v.id, v.name, v.veranstaltungstyp_id FROM veranstaltung v LEFT JOIN veranstaltungstyp t ON t.id = v.veranstaltungstyp_id WHERE v.veranstaltungstyp_id IS NOT NULL AND t.id IS NULL LIMIT 20'],
			['Metadaten ohne Veranstaltung', 'SELECT vm.veranstaltung_id FROM veranstaltung_metadaten vm LEFT JOIN veranstaltung v ON v.id = vm.veranstaltung_id WHERE v.id IS NULL LIMIT 20'],
			['Veranstaltung ohne Metadaten', 'SELECT v.id, v.name FROM veranstaltung v LEFT JOIN veranstaltung_metadaten vm ON vm.veranstaltung_id = v.id WHERE vm.veranstaltung_id IS NULL LIMIT 20'],
			['Prüfung ohne Veranstaltung', 'SELECT p.id, p.veranstaltung_id FROM pruefung p LEFT JOIN veranstaltung v ON v.id = p.veranstaltung_id WHERE p.veranstaltung_id IS NOT NULL AND v.id IS NULL LIMIT 20'],
			['Prüfung ohne Prüfungsnummer', 'SELECT p.id, p.pruefungsnummer_id FROM pruefung p LEFT JOIN pruefungsnummer pn ON pn.id = p.pruefungsnummer_id WHERE p.pruefungsnummer_id IS NOT NULL AND pn.id IS NULL LIMIT 20'],
			['Prüfung ohne Raum', 'SELECT p.id, p.raum_id FROM pruefung p LEFT JOIN raum r ON r.id = p.raum_id WHERE p.raum_id IS NOT NULL AND r.id IS NULL LIMIT 20']
		];
		let checked = 0;
		for (const [label, sql] of checks) {
			const rows = await dbQuery(sql);
			assertEmpty(rows, label, sql);
			checked++;
		}
		if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[consistency] ${checked} Referenzprüfungen Veranstaltungen OK`);
	});

	test('Referenzielle Integrität: Kategorien, Module, Rechte und Seiten', async () => {
		const checks = [
			['Raum ohne Gebäude', 'SELECT r.id, r.gebaeude_id FROM raum r LEFT JOIN gebaeude g ON g.id = r.gebaeude_id WHERE r.gebaeude_id IS NOT NULL AND g.id IS NULL LIMIT 20'],
			['Modul ohne Studiengang', 'SELECT m.id, m.name, m.studiengang_id FROM modul m LEFT JOIN studiengang s ON s.id = m.studiengang_id WHERE m.studiengang_id IS NOT NULL AND s.id IS NULL LIMIT 20'],
			['Modul-Semester ohne Modul', 'SELECT mns.modul_id, mns.semester FROM modul_nach_semester mns LEFT JOIN modul m ON m.id = mns.modul_id WHERE m.id IS NULL LIMIT 20'],
			['Prüfungsnummer ohne Modul', 'SELECT pn.id, pn.modul_id FROM pruefungsnummer pn LEFT JOIN modul m ON m.id = pn.modul_id WHERE pn.modul_id IS NOT NULL AND m.id IS NULL LIMIT 20'],
			['Prüfungsnummer ohne Fach', 'SELECT pn.id, pn.pruefungsnummer_fach_id FROM pruefungsnummer pn LEFT JOIN pruefungsnummer_fach f ON f.id = pn.pruefungsnummer_fach_id WHERE pn.pruefungsnummer_fach_id IS NOT NULL AND f.id IS NULL LIMIT 20'],
			['Prüfungsnummer ohne Typ', 'SELECT pn.id, pn.pruefungstyp_id FROM pruefungsnummer pn LEFT JOIN pruefungstyp t ON t.id = pn.pruefungstyp_id WHERE pn.pruefungstyp_id IS NOT NULL AND t.id IS NULL LIMIT 20'],
			['Prüfungsnummer ohne Bereich', 'SELECT pn.id, pn.bereich_id FROM pruefungsnummer pn LEFT JOIN bereich b ON b.id = pn.bereich_id WHERE pn.bereich_id IS NOT NULL AND b.id IS NULL LIMIT 20'],
			['Prüfungsnummer ohne Zeitraum', 'SELECT pn.id, pn.zeitraum_id FROM pruefungsnummer pn LEFT JOIN pruefung_zeitraum z ON z.id = pn.zeitraum_id WHERE pn.zeitraum_id IS NOT NULL AND z.id IS NULL LIMIT 20'],
			['Rollenberechtigung ohne Seite', 'SELECT rtp.role_id, rtp.page_id FROM role_to_page rtp LEFT JOIN page p ON p.id = rtp.page_id WHERE p.id IS NULL LIMIT 20'],
			['Rollenberechtigung ohne Rolle', 'SELECT rtp.role_id, rtp.page_id FROM role_to_page rtp LEFT JOIN role r ON r.id = rtp.role_id WHERE r.id IS NULL LIMIT 20'],
			['Benutzerrolle ohne Rolle', 'SELECT rtu.user_id, rtu.role_id FROM role_to_user rtu LEFT JOIN role r ON r.id = rtu.role_id WHERE r.id IS NULL LIMIT 20'],
			['Benutzerrolle ohne Benutzer', 'SELECT rtu.user_id, rtu.role_id FROM role_to_user rtu LEFT JOIN users u ON u.id = rtu.user_id WHERE u.id IS NULL LIMIT 20'],
			['Seite mit fehlendem Parent', 'SELECT p.id, p.file, p.parent FROM page p LEFT JOIN page parent ON parent.id = p.parent WHERE p.parent IS NOT NULL AND parent.id IS NULL LIMIT 20']
		];
		let checked = 0;
		for (const [label, sql] of checks) {
			const rows = await dbQuery(sql);
			assertEmpty(rows, label, sql);
			checked++;
		}
		if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[consistency] ${checked} Referenzprüfungen Kategorien/Rechte/Seiten OK`);
	});

	test('Eindeutigkeit und Dubletten in zentralen Tabellen', async () => {
		const checks = [
			['Doppelte Veranstaltungs-Metadaten', 'SELECT veranstaltung_id, COUNT(*) AS c FROM veranstaltung_metadaten GROUP BY veranstaltung_id HAVING c > 1 LIMIT 20'],
			['Doppelte Benutzernamen', 'SELECT username, COUNT(*) AS c FROM users GROUP BY username HAVING c > 1 LIMIT 20'],
			['Doppelte Seiten-IDs in Rollenrechten', 'SELECT role_id, page_id, COUNT(*) AS c FROM role_to_page GROUP BY role_id, page_id HAVING c > 1 LIMIT 20'],
			['NULL-Pflichtwerte in Seiten', 'SELECT p.id, p.name, p.file FROM page p WHERE p.name IS NULL OR p.name = "" OR ((p.file IS NULL OR p.file = "") AND NOT EXISTS (SELECT 1 FROM page c WHERE c.parent = p.id)) LIMIT 20'],
			['Doppelte Veranstaltungstyp-Namen', 'SELECT name, COUNT(*) AS c FROM veranstaltungstyp GROUP BY name HAVING c > 1 LIMIT 20'],
			['Doppelte Gebäude-Abkürzungen', 'SELECT abkuerzung, COUNT(*) AS c FROM gebaeude GROUP BY abkuerzung HAVING c > 1 LIMIT 20'],
			['Doppelte Studiengänge pro Institut', 'SELECT institut_id, name, COUNT(*) AS c FROM studiengang GROUP BY institut_id, name HAVING c > 1 LIMIT 20']
		];
		let checked = 0;
		for (const [label, sql] of checks) {
			const rows = await dbQuery(sql);
			assertEmpty(rows, label, sql);
			checked++;
		}
		if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[consistency] ${checked} Eindeutigkeitsprüfungen OK`);
	});

	test('Admin-Seiten: DB-Einträge und Dateien sind konsistent', async () => {
		const dbPages = await dbQuery('SELECT id, file FROM page');
		const dbFiles = new Map(dbPages.map((p) => [String(p.file), Number(p.id)]));
		for (const p of pages) {
			expect(dbFiles.has(p.file), `Admin-Seite ${p.file} fehlt in DB-Tabelle page`).toBe(true);
			expect(dbFiles.get(p.file), `ID-Mismatch für ${p.file}`).toBe(Number(p.id));
			const filePath = path.resolve(__dirname, '../../../..', 'pages', p.file);
			expect(fs.existsSync(filePath), `DB-Seite ${p.file} hat keine Datei ${filePath}`).toBe(true);
		}
		for (const row of dbPages) {
			if (!row.file) continue;
			const candidates = [
				path.resolve(__dirname, '../../../..', 'pages', row.file),
				path.resolve(__dirname, '../../../..', row.file)
			];
			expect(candidates.some((f) => fs.existsSync(f)), `DB-Seite ${row.file} (ID ${row.id}) verweist auf fehlende Datei (geprüft: ${candidates.join(', ')})`).toBe(true);
		}
		expect(dbPages.length).toBeGreaterThanOrEqual(pages.length);
		if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[consistency] ${pages.length} Admin-Seiten DB<->Datei konsistent`);
	});

	test('Reale Veranstaltung bleibt nach Edit konsistent mit Metadaten', async () => {
		const rows = dbLookup('veranstaltung', { name: 'E2E Real Veranstaltung Frontend EDIT' });
		if (!rows.length) {
			if (process.env.E2E_VERBOSE_LOGS === '1') console.log('[consistency] reale Test-Veranstaltung noch nicht vorhanden (übersprungen)');
			return;
		}
		const event = rows[0];
		const meta = await dbLookup('veranstaltung_metadaten', { veranstaltung_id: event.id });
		expect(meta.length, 'Metadaten der realen Veranstaltung fehlen nach Edit').toBe(1);
		expect(String(event.name)).toContain('E2E Real Veranstaltung Frontend');
		expect(String(event.dozent_id)).not.toBe('');
		expect(String(event.semester_id)).not.toBe('');
		const old = await dbLookup('veranstaltung', { name: 'E2E Real Veranstaltung Frontend' });
		expect(old.length, 'Alter Veranstaltungsname existiert nach Edit noch').toBe(0);
		if (process.env.E2E_VERBOSE_LOGS === '1') console.log('[consistency] reale Veranstaltung + Metadaten nach Edit konsistent');
	});
});
