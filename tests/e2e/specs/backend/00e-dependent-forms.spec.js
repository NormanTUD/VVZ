const { test, expect } = require('../../fixtures');
const { gotoAdminPage, assertNoPhpFailure, dbLookup, assertPersistedState, collectPageDiagnostics } = require('../../helpers');

async function submitBlock(page, selector, options = {}) {
	const block = page.locator(selector).first();
	expect(await block.count(), `Block fehlt: ${selector}\n${await collectPageDiagnostics(page, 'Block fehlt')}`).toBeGreaterThan(0);
	const submit = block.locator('input[type="submit"][value="Speichern"], button[type="submit"]').first();
	expect(await submit.count(), `Speichern fehlt in ${selector}`).toBeGreaterThan(0);
	await Promise.all([
		page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
		submit.click()
	]);
	await page.waitForLoadState('domcontentloaded').catch(() => {});
	await assertNoPhpFailure(page, null, options);
	return page.locator('body').innerText().catch(() => '');
}

test.describe('Abhängige Formulare: Studiengang und Modul mit Select/URL/Edit + DB', () => {
	test('Studiengang anlegen, ungültige URL ablehnen, gültig editieren + Reload/DB', async ({ page }) => {
		test.setTimeout(240000);
		const stamp = Date.now().toString(36);
		const name = `E2E Studiengang ${stamp}`;
		await gotoAdminPage(page, 'studiengang.php');
		const createSel = 'tr:has(input[name="new_studiengang"])';
		const create = page.locator(createSel).first();
		const instOpts = await create.locator('select[name="institut_id"] option').evaluateAll((os) => os.map((o) => o.value).filter(Boolean));
		expect(instOpts.length, 'Keine Institut-Option im Studiengang-Formular').toBeGreaterThan(0);
		const inst = String(instOpts[instOpts.length - 1]);
		await create.locator('select[name="institut_id"]').selectOption(inst);
		await create.locator('input[name="new_studiengang"]').fill(name);
		const url = `https://example.org/e2e/${stamp}`;
		await create.locator('input[name="studienordnung"]').fill(url);
		await create.locator('input[name="order_key"]').fill('12345');
		const text = await submitBlock(page, createSel);
		expect(text, `Studiengang-Anlegen fehlgeschlagen\n${await collectPageDiagnostics(page, 'Studiengang anlegen')}`).toMatch(/erfolgreich eingetragen/i);
		const rows = dbLookup('studiengang', { name });
		expect(rows.length, `Studiengang ${name} nicht in DB`).toBeGreaterThan(0);
		expect(String(rows[0].institut_id)).toBe(inst);
		expect(String(rows[0].studienordnung)).toBe(url);
		const id = rows[0].id;
		await gotoAdminPage(page, 'studiengang.php');
		const editSel = `tr:has(input[name="id"][value="${id}"])`;
		await assertPersistedState(page, editSel, { institut_id: inst, studiengang: name, studienordnung: url }, 'Studiengang Reload nach Anlegen', {
			table: 'studiengang', where: { id }, expected: { institut_id: inst, name, studienordnung: url }
		});

		const edit = page.locator(editSel).first();
		await edit.locator('input[name="studienordnung"]').fill('keine-gueltige-url');
		let invalidText = await submitBlock(page, editSel, { allowAlerts: true });
		expect(invalidText, `Ungültige Studienordnung-URL wurde nicht gemeldet\n${await collectPageDiagnostics(page, 'Studiengang ungültige URL')}`).toMatch(/keine valide URL|ungültig/i);

		await gotoAdminPage(page, 'studiengang.php');
		const edit2 = page.locator(editSel).first();
		const newName = `${name} EDIT`;
		await edit2.locator('input[name="studienordnung"]').fill(`https://example.org/e2e/${stamp}-edit`);
		await edit2.locator('input[name="studiengang"]').fill(newName);
		const okText = await submitBlock(page, editSel);
		expect(okText, `Studiengang-Edit fehlgeschlagen\n${await collectPageDiagnostics(page, 'Studiengang edit')}`).toMatch(/erfolgreich geändert|erfolgreich eingetragen/i);
		await gotoAdminPage(page, 'studiengang.php');
		await assertPersistedState(page, editSel, { studiengang: newName, studienordnung: `https://example.org/e2e/${stamp}-edit` }, 'Studiengang Reload nach Edit', {
			table: 'studiengang', where: { id }, expected: { name: newName, studienordnung: `https://example.org/e2e/${stamp}-edit` }
		});
		if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[dependent][studiengang] Anlegen/URL-Fehler/Edit + Reload + DB OK (${newName})`);
	});

	test('Modul anlegen, Selects nutzen, editieren + Reload/DB', async ({ page }) => {
		test.setTimeout(240000);
		const stamp = Date.now().toString(36);
		const name = `E2E Modul ${stamp}`;
		await gotoAdminPage(page, 'modul.php');
		const createSel = 'tr:has(input[name="new_module"])';
		const create = page.locator(createSel).first();
		const stgOpts = await create.locator('select[name="studiengang_id"] option').evaluateAll((os) => os.map((o) => o.value).filter(Boolean));
		expect(stgOpts.length, 'Keine Studiengang-Option im Modul-Formular').toBeGreaterThan(0);
		const stg = String(stgOpts[stgOpts.length - 1]);
		await create.locator('select[name="studiengang_id"]').selectOption(stg);
		await create.locator('input[name="new_module"]').fill(name);
		await create.locator('input[name="beschreibung"]').fill(`Beschreibung ${stamp}`);
		await create.locator('input[name="abkuerzung"]').fill(('M' + stamp).slice(0, 10));
		const text = await submitBlock(page, createSel);
		expect(text, `Modul-Anlegen fehlgeschlagen\n${await collectPageDiagnostics(page, 'Modul anlegen')}`).toMatch(/erfolgreich eingetragen/i);
		const rows = dbLookup('modul', { name });
		expect(rows.length, `Modul ${name} nicht in DB`).toBeGreaterThan(0);
		const id = rows[0].id;
		expect(String(rows[0].studiengang_id)).toBe(stg);
		await gotoAdminPage(page, 'modul.php');
		const editSel = `tr:has(input[name="id"][value="${id}"])`;
		await assertPersistedState(page, editSel, { studiengang_id: stg, module: name, beschreibung: `Beschreibung ${stamp}` }, 'Modul Reload nach Anlegen', {
			table: 'modul', where: { id }, expected: { studiengang_id: stg, name, beschreibung: `Beschreibung ${stamp}` }
		});

		const edit = page.locator(editSel).first();
		const newName = `${name} EDIT`;
		const newDesc = `Beschreibung ${stamp} EDIT`;
		await edit.locator('input[name="module"]').fill(newName);
		await edit.locator('input[name="beschreibung"]').fill(newDesc);
		const okText = await submitBlock(page, editSel);
		expect(okText, `Modul-Edit fehlgeschlagen\n${await collectPageDiagnostics(page, 'Modul edit')}`).toMatch(/erfolgreich geändert|erfolgreich eingetragen/i);
		await gotoAdminPage(page, 'modul.php');
		await assertPersistedState(page, editSel, { studiengang_id: stg, module: newName, beschreibung: newDesc }, 'Modul Reload nach Edit', {
			table: 'modul', where: { id }, expected: { name: newName, beschreibung: newDesc }
		});
		if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[dependent][modul] Anlegen/Select/Edit + Reload + DB OK (${newName})`);
	});
});
