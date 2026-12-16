const { test, expect } = require('../../fixtures');
const { meta, gotoAdminPage, fillAndSubmit, assertNoPhpFailure, dbLookup, dbQuery, collectPageDiagnostics, hasControlValue, selectUnusedDozent, confirmDeletionIfNeeded } = require('../../helpers');

const stamp = Date.now().toString(36);

async function deleteRowAndCheck(page, file, rowSelector, table, where, label) {
	await gotoAdminPage(page, file);
	const row = page.locator(rowSelector).first();
	expect(await row.count(), `${label}: Zeile zum Löschen nicht gefunden (${rowSelector})`).toBeGreaterThan(0);
	const del = row.locator('input[type="submit"][name="delete"], input[type="submit"][value="Löschen"]').first();
	expect(await del.count(), `${label}: Löschen-Button fehlt`).toBeGreaterThan(0);
	await Promise.all([
		page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
		del.click()
	]);
	await page.waitForLoadState('domcontentloaded').catch(() => {});
	await assertNoPhpFailure(page, null, { allowAlerts: true });
	await confirmDeletionIfNeeded(page);
	await assertNoPhpFailure(page);
	expect(dbLookup(table, where).length, `${label}: Datensatz nach Löschen noch in DB`).toBe(0);
	const text = await page.locator('body').innerText().catch(() => '');
	expect(text).not.toMatch(/Fatal error|Warning:|Undefined array/i);
}

test.describe('Backend: Löschen-Buttons systematisch', () => {
	test('Simple-Edit-Seiten: anlegen, löschen, DB + Reload prüfen', async ({ page }) => {
		test.setTimeout(360000);
		const cases = [
			{ file: 'gebaeude.php', table: 'gebaeude', col: 'name', marker: `E2E Löschen Gebäude ${stamp}`, fields: { new_gebaeude_name: `E2E Löschen Gebäude ${stamp}`, new_abkuerzung: `L${stamp.slice(-7).toUpperCase()}`.slice(0, 9) } },
			{ file: 'bereiche.php', table: 'bereich', col: 'name', marker: `E2E Löschen Bereich ${stamp}`, fields: { new_name: `E2E Löschen Bereich ${stamp}` } },
			{ file: 'pruefungstypen.php', table: 'pruefungstyp', col: 'name', marker: `E2E Löschen Typ ${stamp}`, fields: { new_pruefungstyp_name: `E2E Löschen Typ ${stamp}` } },
			{ file: 'titel.php', table: 'titel', col: 'name', marker: `E2E Löschen Titel ${stamp}`, fields: { new_name: `E2E Löschen Titel ${stamp}`, new_titel_abkuerzung: `L${stamp.slice(-3).toUpperCase()}`.slice(0, 8) } },
			{ file: 'institute.php', table: 'institut', col: 'name', marker: `E2E Löschen Inst ${stamp}`, fields: { new_faculty_name: `E2E Löschen Inst ${stamp}`, new_start_nr: String(700 + (Date.now() % 200)) } },
			{ file: 'dozenten.php', table: 'dozent', col: 'last_name', marker: `LöschDozent${stamp}`, fields: { new_dozent_first_name: 'E2E', new_dozent_last_name: `LöschDozent${stamp}` } },
			{ file: 'sprachen.php', table: 'language', col: 'name', marker: `E2E Löschen Sprache ${stamp}`, fields: { new_name: `E2E Löschen Sprache ${stamp}`, new_abkuerzung: `L${stamp.slice(-2).toUpperCase()}`.slice(0, 3) } },
			{ file: 'veranstaltungstypen.php', table: 'veranstaltungstyp', col: 'name', marker: `E2E Löschen VT ${stamp}`, fields: { new_veranstaltungstyp_name: `E2E Löschen VT ${stamp}`, new_veranstaltungstyp_abkuerzung: `L${stamp.slice(-2).toUpperCase()}`.slice(0, 8) } },
			{ file: 'faecher.php', table: 'pruefungsnummer_fach', col: 'name', marker: `E2E Löschen Fach ${stamp}`, fields: { new_name: `E2E Löschen Fach ${stamp}` } },
			{ file: 'pruefung_zeitraum.php', table: 'pruefung_zeitraum', col: 'name', marker: `E2E Löschen Zeitraum ${stamp}`, fields: { new_name: `E2E Löschen Zeitraum ${stamp}` } },
			{ file: 'pruefungsaemter.php', table: 'pruefungsamt', col: 'name', marker: `E2E Löschen PA ${stamp}`, fields: { new_name: `E2E Löschen PA ${stamp}` } }
		];
		for (const c of cases) {
			await gotoAdminPage(page, c.file);
			const createHidden = c.file === 'faecher.php' ? 'create_pruefungsnummer_fach' : `create_${c.table}`;
			const form = `tr:has(input[name="${createHidden}"])`;
			const createText = await fillAndSubmit(page, form, c.fields);
			expect(createText).toMatch(/erfolgreich eingetragen|erfolgreich eingefügt|erfolgreich geändert/i);
			const rows = dbLookup(c.table, { [c.col]: c.marker });
			expect(rows.length, `${c.file}: neuer Datensatz nicht in DB`).toBeGreaterThan(0);
			await deleteRowAndCheck(page, c.file, `tr:has(input[value="${c.marker}"])`, c.table, { [c.col]: c.marker }, c.file);
			expect(await hasControlValue(page, c.marker), `${c.file}: gelöschter Wert noch im Formular`).toBe(false);
			if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[delete][${c.file}] angelegt + gelöscht + DB/Reload OK`);
		}
	});

	test('FAQ, API-Accounts, Benutzer und Rollen löschen', async ({ page }) => {
		test.setTimeout(240000);
		const frage = `E2E Löschen FAQ ${stamp}`;
		await gotoAdminPage(page, 'faq.php');
		await fillAndSubmit(page, 'tr:has(input[name="create_faq"])', { frage, antwort: `Antwort ${stamp}`, wie_oft_gestellt: '1' });
		expect(dbLookup('faq', { frage }).length).toBeGreaterThan(0);
		await deleteRowAndCheck(page, 'faq.php', `tr:has(input[value="${frage}"])`, 'faq', { frage }, 'faq');

		const email = `delete-${stamp}@example.org`;
		const ansprech = `E2E Löschen API ${stamp}`;
		await gotoAdminPage(page, 'api.php');
		await fillAndSubmit(page, 'tr:has(input[name="api_new"])', { ansprechpartner: ansprech, email, grund: `Grund ${stamp}` });
		expect(dbLookup('api_auth_codes', { email }).length).toBeGreaterThan(0);
		await deleteRowAndCheck(page, 'api.php', `tr:has(input[value="${email}"])`, 'api_auth_codes', { email }, 'api');

		const user = `e2e_del_${stamp}`;
		await gotoAdminPage(page, 'accounts.php');
		const uform = page.locator('tr:has(input[name="new_user"])').first();
		await uform.locator('input[name="name"]').fill(user);
		await uform.locator('input[name="password"]').fill('e2epass');
		await selectUnusedDozent(page, uform);
		await Promise.all([
			page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
			uform.locator('input[type="submit"][value="Speichern"]').first().click()
		]);
		await page.waitForLoadState('domcontentloaded').catch(() => {});
		await assertNoPhpFailure(page, null, { allowAlertRegex: 'Der Dozent hatte bereits einen Account\\.' });
		expect(dbLookup('users', { username: user }).length).toBeGreaterThan(0);
		await deleteRowAndCheck(page, 'accounts.php', `tr:has(input[value="${user}"])`, 'users', { username: user }, 'accounts');

		const role = `E2E Löschen Rolle ${stamp}`;
		await gotoAdminPage(page, 'roles.php');
		const rform = page.locator('tr:has(input[name="neue_rolle"]):not(:has(input[name="id"]))').last();
		await rform.locator('input[name="neue_rolle"]').fill(role);
		await rform.locator('input[name="beschreibung"]').fill('Testrolle');
		const cb = rform.locator('input[name="page[]"]').first();
		if (await cb.count()) await cb.check();
		await Promise.all([
			page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
			rform.locator('input[type="submit"]').first().click()
		]);
		await page.waitForLoadState('domcontentloaded').catch(() => {});
		await assertNoPhpFailure(page);
		expect(dbLookup('role', { name: role }).length).toBeGreaterThan(0);
		await deleteRowAndCheck(page, 'roles.php', `tr:has(input[value="${role}"])`, 'role', { name: role }, 'roles');
	});

	test('Abhängige Datensätze (Studiengang, Modul) löschen', async ({ page }) => {
		test.setTimeout(180000);
		const stgName = `E2E Löschen Stg ${stamp}`;
		await gotoAdminPage(page, 'studiengang.php');
		const stgForm = page.locator('tr:has(input[name="new_studiengang"])').first();
		const instOpts = await stgForm.locator('select[name="institut_id"] option').evaluateAll((os) => os.map((o) => o.value).filter(Boolean));
		await stgForm.locator('select[name="institut_id"]').selectOption(instOpts[instOpts.length - 1]);
		await stgForm.locator('input[name="new_studiengang"]').fill(stgName);
		await stgForm.locator('input[name="studienordnung"]').fill(`https://example.org/delete/${stamp}`);
		await stgForm.locator('input[name="order_key"]').fill('42');
		await Promise.all([page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null), stgForm.locator('input[type="submit"][value="Speichern"]').first().click()]);
		await page.waitForLoadState('domcontentloaded').catch(() => {});
		await assertNoPhpFailure(page);
		const stg = dbLookup('studiengang', { name: stgName });
		expect(stg.length).toBeGreaterThan(0);
		await deleteRowAndCheck(page, 'studiengang.php', `tr:has(input[name="id"][value="${stg[0].id}"])`, 'studiengang', { id: stg[0].id }, 'studiengang');

		const modName = `E2E Löschen Modul ${stamp}`;
		await gotoAdminPage(page, 'modul.php');
		const modForm = page.locator('tr:has(input[name="new_module"])').first();
		const stgOpts = await modForm.locator('select[name="studiengang_id"] option').evaluateAll((os) => os.map((o) => o.value).filter(Boolean));
		await modForm.locator('select[name="studiengang_id"]').selectOption(stgOpts[stgOpts.length - 1]);
		await modForm.locator('input[name="new_module"]').fill(modName);
		await modForm.locator('input[name="beschreibung"]').fill('Delete Test');
		await modForm.locator('input[name="abkuerzung"]').fill(`D${stamp.slice(-6).toUpperCase()}`);
		await Promise.all([page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null), modForm.locator('input[type="submit"][value="Speichern"]').first().click()]);
		await page.waitForLoadState('domcontentloaded').catch(() => {});
		await assertNoPhpFailure(page);
		const mod = dbLookup('modul', { name: modName });
		expect(mod.length).toBeGreaterThan(0);
		await deleteRowAndCheck(page, 'modul.php', `tr:has(input[name="id"][value="${mod[0].id}"])`, 'modul', { id: mod[0].id }, 'modul');
	});
});
