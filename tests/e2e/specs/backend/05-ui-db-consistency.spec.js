const { test, expect } = require('../../fixtures');
const { meta, byFile, gotoAdminPage, assertNoPhpFailure, dbQuery, hasControlValue } = require('../../helpers');

test.describe('Backend: GUI zeigt exakt dieselben Daten wie die DB', () => {
	test('Stammdaten-Tabellen: DB-Werte erscheinen in den Formularfeldern', async ({ page }) => {
		test.setTimeout(180000);
		const checks = [
			{ file: 'gebaeude.php', table: 'gebaeude', col: 'name' },
			{ file: 'bereiche.php', table: 'bereich', col: 'name' },
			{ file: 'pruefungstypen.php', table: 'pruefungstyp', col: 'name' },
			{ file: 'titel.php', table: 'titel', col: 'name' },
			{ file: 'institute.php', table: 'institut', col: 'name' },
			{ file: 'dozenten.php', table: 'dozent', col: 'last_name' },
			{ file: 'sprachen.php', table: 'language', col: 'name' },
			{ file: 'veranstaltungstypen.php', table: 'veranstaltungstyp', col: 'name' },
			{ file: 'faecher.php', table: 'pruefungsnummer_fach', col: 'name' },
			{ file: 'pruefung_zeitraum.php', table: 'pruefung_zeitraum', col: 'name' },
			{ file: 'pruefungsaemter.php', table: 'pruefungsamt', col: 'name' }
		];
		for (const c of checks) {
			const rows = await dbQuery(`SELECT \`${c.col}\` AS v FROM \`${c.table}\` WHERE \`${c.col}\` IS NOT NULL AND \`${c.col}\` <> '' ORDER BY id LIMIT 8`);
			expect(rows.length, `Keine DB-Daten für ${c.table}`).toBeGreaterThan(0);
			await gotoAdminPage(page, c.file);
			const missing = [];
			for (const row of rows) {
				if (!(await hasControlValue(page, String(row.v)))) missing.push(String(row.v));
			}
			expect(missing, `${c.file}: DB-Werte nicht in GUI-Feldern: ${JSON.stringify(missing)}`).toEqual([]);
			if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[ui-db][${c.file}] ${rows.length} DB-Werte in GUI gefunden`);
		}
	});

	test('Settings, Accounts, FAQ und API: UI-Werte stimmen mit DB überein', async ({ page }) => {
		test.setTimeout(180000);
		await gotoAdminPage(page, 'settings.php');
		const configRows = await dbQuery('SELECT name, setting FROM config ORDER BY name');
		expect(configRows.length).toBeGreaterThan(0);
		const uiSettings = await page.evaluate(() => {
			const out = {};
			document.querySelectorAll('tr').forEach((tr) => {
				const nameEl = tr.querySelector('input[name="name"]');
				if (!nameEl) return;
				const sel = tr.querySelector('select[name="value"]');
				const inp = tr.querySelector('input[name="value"]');
				out[nameEl.value] = sel ? sel.value : (inp ? inp.value : null);
			});
			return out;
		});
		let settingsChecked = 0;
		for (const row of configRows) {
			if (!Object.prototype.hasOwnProperty.call(uiSettings, row.name)) continue;
			expect(String(uiSettings[row.name] ?? ''), `Setting ${row.name} in GUI != DB`).toBe(String(row.setting ?? ''));
			settingsChecked++;
		}
		expect(settingsChecked, 'Keine Settings in der GUI gefunden').toBeGreaterThan(0);

		const users = await dbQuery('SELECT username FROM users ORDER BY id LIMIT 10');
		await gotoAdminPage(page, 'accounts.php');
		for (const u of users) expect(await hasControlValue(page, String(u.username)), `Benutzer ${u.username} fehlt in Accounts-GUI`).toBe(true);

		const faq = await dbQuery('SELECT frage, antwort FROM faq ORDER BY id LIMIT 5');
		await gotoAdminPage(page, 'faq.php');
		for (const f of faq) {
			expect(await hasControlValue(page, String(f.frage)), 'FAQ-Frage fehlt in GUI').toBe(true);
			expect(await hasControlValue(page, String(f.antwort)), 'FAQ-Antwort fehlt in GUI').toBe(true);
		}

		const api = await dbQuery('SELECT email FROM api_auth_codes ORDER BY id LIMIT 5');
		await gotoAdminPage(page, 'api.php');
		for (const a of api) expect(await hasControlValue(page, String(a.email)), 'API-E-Mail fehlt in GUI').toBe(true);
		if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[ui-db] Settings=${settingsChecked}, Benutzer=${users.length}, FAQ=${faq.length}, API=${api.length} konsistent`);
	});

	test('Admin-Filter/GET-Parameter laden korrekt und ohne Fehler', async ({ page }) => {
		test.setTimeout(180000);
		const cases = [
			['studiengang.php', 'institut=1'],
			['veranstaltungen.php', `semester=${meta.fake.semesterId}`],
			['veranstaltungen.php', `dozent_id=${meta.fake.dozentId}`],
			['pruefungsnummern.php', `institut=${meta.fake.instituteId}`],
			['mails.php', 'unreplied=1'],
			['mails.php', 'unreplied=0'],
			['module_ohne_pls.php', ''],
			['pl_pro_semester.php', ''],
			['raumplanung.php', `semester=${meta.fake.semesterId}&institut=${meta.fake.instituteId}`],
			['stundenplaene.php', `semester=${meta.fake.semesterId}`],
			['veranstaltung.php', `id=${meta.fake.veranstaltungId}`]
		];
		for (const [file, query] of cases) {
			const id = byFile[file];
			expect(id, `Unbekannte Seite ${file}`).toBeTruthy();
			const url = `admin?page=${id}${query ? '&' + query : ''}`;
			const resp = await page.goto(url, { waitUntil: 'domcontentloaded' });
			await assertNoPhpFailure(page, resp);
			const text = await page.locator('body').innerText().catch(() => '');
			expect(text).not.toContain('Sie haben keine Rechte');
			expect(text).not.toMatch(/Fatal error|Warning:|Notice:|Deprecated:|Undefined array key|Undefined variable/i);
			if (file === 'pruefungsnummern.php') {
				expect(await page.locator('select[name="institut"]').inputValue()).toBe(String(meta.fake.instituteId));
			}
			if (file === 'veranstaltung.php') {
				expect(text).toContain(meta.fake.veranstaltungName);
			}
			if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[ui-db][param] ${file}?${query} OK`);
		}
	});
});
