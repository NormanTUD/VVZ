const { test, expect } = require('../../fixtures');
const { meta, gotoAdminPage, fillAndSubmit, assertNoPhpFailure, dbLookup, dbQuery, logPageReaction, hasControlValue, selectUnusedDozent } = require('../../helpers');

async function submitForm(page, formSelector, options = {}) {
	const block = page.locator(formSelector).first();
	expect(await block.count(), `Formularblock fehlt: ${formSelector}`).toBeGreaterThan(0);
	await Promise.all([
		page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
		block.locator('input[type="submit"][value="Speichern"], button[type="submit"]').first().click()
	]);
	await page.waitForLoadState('domcontentloaded').catch(() => {});
	await assertNoPhpFailure(page, null, options);
	const text = await page.locator('body').innerText();
	await logPageReaction(page, 'Formular ' + formSelector);
	return text;
}

test.describe('Alle Feldtypen systematisch', () => {
	test('FAQ: Text, Textarea, Zahl – leer, SQLi, valide, Edit + DB', async ({ page }) => {
		test.setTimeout(180000);
		const stamp = Date.now().toString(36);
		await gotoAdminPage(page, 'faq.php');
		const form = 'tr:has(input[name="create_faq"])';
		let text = await fillAndSubmit(page, form, { frage: '', antwort: '', wie_oft_gestellt: 'abc' }, 'Speichern', { allowAlerts: true });
		expect(text).not.toMatch(/SQL syntax|mysqli_sql_exception|Fatal error|Warning:/i);
		if (!/darf nicht leer|erfolgreich|konnte nicht|muss|existierte/i.test(text)) {
			if (process.env.E2E_VERBOSE_LOGS === '1') console.log('[input-types][faq] leere FAQ-Eingabe wird ohne Meldung ignoriert (kein DB-/PHP-Fehler)');
		}
		await gotoAdminPage(page, 'faq.php');
		text = await fillAndSubmit(page, form, { frage: `SQLi'); DROP TABLE users; -- ${stamp}`, antwort: `x'); DROP TABLE faq; -- ${stamp}`, wie_oft_gestellt: '1 OR 1=1' }, 'Speichern', { allowAlerts: true });
		expect(text).not.toMatch(/SQL syntax|mysqli_sql_exception/i);
		expect((await dbQuery('SHOW TABLES LIKE "users"')).length).toBeGreaterThan(0);
		const frage = `E2E FAQ ${stamp}`;
		const antwort = `E2E Antwort ${stamp}`;
		await gotoAdminPage(page, 'faq.php');
		text = await fillAndSubmit(page, form, { frage, antwort, wie_oft_gestellt: '7' });
		expect(await hasControlValue(page, frage), 'Angelegte FAQ-Frage nicht im Formular sichtbar').toBe(true);
		let rows = dbLookup('faq', { frage });
		expect(rows.length).toBeGreaterThan(0);
		expect(rows[0].antwort).toBe(antwort);
		const editForm = page.locator('tr').filter({ has: page.locator(`input[value="${frage}"]`) }).first();
		expect(await editForm.count()).toBeGreaterThan(0);
		const edited = `${antwort} EDIT`;
		await editForm.locator('textarea[name="antwort"]').fill(edited);
		await Promise.all([
			page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
			editForm.locator('input[type="submit"][value="Speichern"]').first().click()
		]);
		await assertNoPhpFailure(page);
		rows = dbLookup('faq', { antwort: edited });
		expect(rows.length).toBeGreaterThan(0);
		expect(await hasControlValue(page, edited), 'Editierte FAQ-Antwort nicht im Formular sichtbar').toBe(true);
	});

	test('API: Text, Email, Textarea – leer, SQLi, valide + DB', async ({ page }) => {
		test.setTimeout(180000);
		const stamp = Date.now().toString(36);
		const form = 'tr:has(input[name="api_new"])';
		await gotoAdminPage(page, 'api.php');
		let text = await fillAndSubmit(page, form, { ansprechpartner: '', email: '', grund: '' }, 'Speichern', { allowAlerts: true });
		expect(text).toMatch(/erfolgreich|konnte nicht|darf nicht|muss|Fehler/i);
		await gotoAdminPage(page, 'api.php');
		text = await fillAndSubmit(page, form, { ansprechpartner: `SQLi'); DROP TABLE users; -- ${stamp}`, email: `x'); DROP TABLE users; -- ${stamp}@example.org`, grund: `grund'); DELETE FROM api_auth_codes; -- ${stamp}` }, 'Speichern', { allowAlerts: true });
		expect(text).not.toMatch(/SQL syntax|mysqli_sql_exception/i);
		expect((await dbQuery('SHOW TABLES LIKE "users"')).length).toBeGreaterThan(0);
		const email = `e2e-api-${stamp}@example.org`;
		const ansprechpartner = `E2E API ${stamp}`;
		const grund = `E2E Grund ${stamp}`;
		await gotoAdminPage(page, 'api.php');
		text = await fillAndSubmit(page, form, { ansprechpartner, email, grund });
		expect(await hasControlValue(page, ansprechpartner), 'Angelegter API-Ansprechpartner nicht im Formular sichtbar').toBe(true);
		const rows = dbLookup('api_auth_codes', { email });
		expect(rows.length).toBeGreaterThan(0);
		expect(String(rows[0].grund)).toBe(grund);
	});

	test('Accounts: Text, Passwort, Selects, Checkbox – leer, SQLi, valide + DB', async ({ page }) => {
		test.setTimeout(180000);
		const stamp = Date.now().toString(36);
		const form = 'tr:has(input[name="new_user"])';
		await gotoAdminPage(page, 'accounts.php');
		let text = await fillAndSubmit(page, form, { name: '', password: '' }, 'Speichern', { allowAlerts: true });
		expect(text).toMatch(/müssen einen Namen|darf nicht|konnte nicht|Fehler/i);
		await gotoAdminPage(page, 'accounts.php');
		text = await fillAndSubmit(page, form, { name: `sql'); DROP TABLE users; -- ${stamp}`, password: `x'); DROP TABLE users; --` }, 'Speichern', { allowAlerts: true });
		expect(text).not.toMatch(/SQL syntax|mysqli_sql_exception/i);
		expect((await dbQuery('SHOW TABLES LIKE "users"')).length).toBeGreaterThan(0);
		const user = `e2e_user_${stamp}`;
		await gotoAdminPage(page, 'accounts.php');
		const userForm = page.locator(form).last();
		await userForm.locator('input[name="name"]').fill(user);
		await userForm.locator('input[name="password"]').fill('e2epass');
		const roleSel = userForm.locator('select[name="role"]');
		if (await roleSel.count()) {
			const opts = await roleSel.locator('option').evaluateAll((os) => os.map((o) => o.value).filter(Boolean));
			if (opts.length) await roleSel.selectOption(opts[0]);
		}
		await selectUnusedDozent(page, userForm);
		const instSel = userForm.locator('select[name="institut"]');
		if (await instSel.count()) {
			const opts = await instSel.locator('option').evaluateAll((os) => os.map((o) => o.value).filter(Boolean));
			if (opts.length) await instSel.selectOption(opts[0]);
		}
		const cb = userForm.locator('input[name="barrierefrei"]');
		if (await cb.count()) await cb.check();
		text = await submitForm(page, form, { allowAlertRegex: 'Der Dozent hatte bereits einen Account\\.' });
		expect(await hasControlValue(page, user), 'Neuer Benutzer nicht im Formular sichtbar').toBe(true);
		const rows = dbLookup('users', { username: user });
		expect(rows.length).toBeGreaterThan(0);
		expect(String(rows[0].barrierefrei)).toBe('1');
	});

	test('Settings: Select ändern, DB prüfen, zurückstellen', async ({ page }) => {
		test.setTimeout(120000);
		await gotoAdminPage(page, 'settings.php');
		const settingName = 'show_empty_modules_in_veranstaltung';
		const formSel = `tr:has(input[name="name"][value="${settingName}"])`;
		expect(await page.locator(formSel).count()).toBeGreaterThan(0);
		const before = dbLookup('config', { name: settingName });
		const old = before.length ? String(before[0].setting) : '0';
		const next = old === '1' ? '0' : '1';
		const block = page.locator(formSel).first();
		const select = block.locator('select[name="value"]');
		if (await select.count()) {
			await select.selectOption(next);
		} else {
			await block.locator('input[name="value"]').fill(next);
		}
		await submitForm(page, formSel);
		let rows = dbLookup('config', { name: settingName });
		expect(String(rows[0].setting)).toBe(next);
		await gotoAdminPage(page, 'settings.php');
		const formSel2 = `tr:has(input[name="name"][value="${settingName}"])`;
		const block2 = page.locator(formSel2).first();
		const select2 = block2.locator('select[name="value"]');
		if (await select2.count()) await select2.selectOption(old);
		else await block2.locator('input[name="value"]').fill(old);
		await submitForm(page, formSel2);
		rows = dbLookup('config', { name: settingName });
		expect(String(rows[0].setting)).toBe(old);
	});
});
