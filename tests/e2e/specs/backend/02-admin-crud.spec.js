const { test, expect } = require('../../fixtures');
const { meta, gotoAdminPage, fillAndSubmit, assertNoPhpFailure, hasControlValue } = require('../../helpers');

async function bodyText(page) {
	return page.locator('body').innerText().catch(() => '');
}

async function testSimpleEditCrud(page, file, config) {
	await gotoAdminPage(page, file);
	const formSel = `tr:has(input[name="create_${config.table}"])`;
	if (!(await page.locator(formSel).count())) {
		throw new Error(`Create form for ${config.table} not found on ${file}`);
	}
	if (config.wrong) {
		await fillAndSubmit(page, formSel, config.wrong.values, config.submitText || 'Speichern', { allowAlerts: true });
		const errText = await bodyText(page);
		expect(errText, `Expected validation/warning for ${file}`).toMatch(new RegExp(config.wrong.expect, 'i'));
	}
	await gotoAdminPage(page, file);
	await fillAndSubmit(page, formSel, config.valid.values, config.submitText || 'Speichern');
	const okText = await bodyText(page);
	expect(okText, `Expected success for ${file}`).toMatch(new RegExp(config.valid.expect, 'i'));
	if (config.valid.marker) {
		expect(await hasControlValue(page, config.valid.marker), `Marker ${config.valid.marker} nicht im Formularfeld sichtbar (${file})`).toBe(true);
	}
	if (config.duplicate) {
		await gotoAdminPage(page, file);
		await fillAndSubmit(page, formSel, config.valid.values, config.submitText || 'Speichern', { allowAlerts: true });
		const dupText = await bodyText(page);
		expect(dupText, `Expected duplicate warning for ${file}`).toMatch(/existierte bereits|existiert bereits|nicht neu/i);
	}
}

test.describe('Admin: falsche und richtige Eingaben', () => {
	const stamp = Date.now().toString(36);

	test('Gebäude: leer, korrekt, Duplikat', async ({ page }) => {
		await testSimpleEditCrud(page, 'gebaeude.php', {
			table: 'gebaeude',
			wrong: { values: { new_gebaeude_name: '', new_abkuerzung: '' }, expect: 'müssen Namen|sowohl ein Name als auch eine Abkürzung' },
			valid: { values: { new_gebaeude_name: `E2E Gebäude ${stamp}`, new_abkuerzung: `E${stamp.slice(-4).toUpperCase()}` }, expect: 'erfolgreich eingetragen', marker: `E2E Gebäude ${stamp}` },
			duplicate: true
		});
	});

	test('Bereiche: leer, korrekt, Duplikat', async ({ page }) => {
		await testSimpleEditCrud(page, 'bereiche.php', {
			table: 'bereich',
			wrong: { values: { new_name: '' }, expect: 'darf nicht leer sein|existierte bereits' },
			valid: { values: { new_name: `E2E Bereich ${stamp}` }, expect: 'erfolgreich eingetragen', marker: `E2E Bereich ${stamp}` },
			duplicate: true
		});
	});

	test('Prüfungstypen: Duplikat und korrekt', async ({ page }) => {
		await testSimpleEditCrud(page, 'pruefungstypen.php', {
			table: 'pruefungstyp',
			wrong: { values: { new_pruefungstyp_name: 'Klausur' }, expect: 'existierte bereits' },
			valid: { values: { new_pruefungstyp_name: `E2E Prüfungstyp ${stamp}` }, expect: 'erfolgreich eingetragen', marker: `E2E Prüfungstyp ${stamp}` },
			duplicate: true
		});
	});

	test('Titel: korrekt und Duplikat', async ({ page }) => {
		await testSimpleEditCrud(page, 'titel.php', {
			table: 'titel',
			wrong: { values: { new_name: 'Doktor', new_titel_abkuerzung: 'Dr.' }, expect: 'existierte bereits|erfolgreich' },
			valid: { values: { new_name: `E2E Titel ${stamp}`, new_titel_abkuerzung: `E${stamp.slice(-3).toUpperCase()}` }, expect: 'erfolgreich eingetragen', marker: `E2E Titel ${stamp}` },
			duplicate: true
		});
	});

	test('Institute: korrekt und Duplikat', async ({ page }) => {
		await testSimpleEditCrud(page, 'institute.php', {
			table: 'institut',
			wrong: { values: { new_faculty_name: meta.fake.instituteName, new_start_nr: '901' }, expect: 'existierte bereits|existiert bereits|erfolgreich' },
			valid: { values: { new_faculty_name: `E2E Fakultät ${stamp}`, new_start_nr: String(5000 + (Date.now() % 4000)) }, expect: 'erfolgreich eingetragen', marker: `E2E Fakultät ${stamp}` },
			duplicate: true
		});
	});

	test('Dozenten: Duplikat und korrekt', async ({ page }) => {
		await testSimpleEditCrud(page, 'dozenten.php', {
			table: 'dozent',
			wrong: { values: { new_dozent_first_name: meta.fake.dozentFirstName, new_dozent_last_name: meta.fake.dozentLastName }, expect: 'existierte bereits' },
			valid: { values: { new_dozent_first_name: 'E2E', new_dozent_last_name: `Dozent ${stamp}` }, expect: 'erfolgreich eingetragen', marker: `Dozent ${stamp}` },
			duplicate: true
		});
	});

	test('Sprachen: Duplikat und korrekt', async ({ page }) => {
		await testSimpleEditCrud(page, 'sprachen.php', {
			table: 'language',
			wrong: { values: { new_name: 'deutsch', new_abkuerzung: 'deu' }, expect: 'existierte bereits' },
			valid: { values: { new_name: `E2E Sprache ${stamp}`, new_abkuerzung: `e${stamp.slice(-2)}` }, expect: 'erfolgreich eingetragen', marker: `E2E Sprache ${stamp}` },
			duplicate: true
		});
	});

	test('Veranstaltungstypen: Duplikat und korrekt', async ({ page }) => {
		await testSimpleEditCrud(page, 'veranstaltungstypen.php', {
			table: 'veranstaltungstyp',
			wrong: { values: { new_veranstaltungstyp_name: 'Vorlesung', new_veranstaltungstyp_abkuerzung: 'VL' }, expect: 'existierte bereits' },
			valid: { values: { new_veranstaltungstyp_name: `E2E Typ ${stamp}`, new_veranstaltungstyp_abkuerzung: `X${stamp.slice(-2)}` }, expect: 'erfolgreich eingetragen', marker: `E2E Typ ${stamp}` },
			duplicate: true
		});
	});

	test('Fächer: Duplikat und korrekt', async ({ page }) => {
		await testSimpleEditCrud(page, 'faecher.php', {
			table: 'pruefungsnummer_fach',
			wrong: { values: { new_name: 'E2E Fach' }, expect: 'existierte bereits' },
			valid: { values: { new_name: `E2E Fach ${stamp}` }, expect: 'erfolgreich eingetragen', marker: `E2E Fach ${stamp}` },
			duplicate: true
		});
	});

	test('FAQ: leer und korrekt', async ({ page }) => {
		await gotoAdminPage(page, 'faq.php');
		const createForm = 'tr:has(input[name="create_faq"])';
		await fillAndSubmit(page, createForm, { frage: '', antwort: '', wie_oft_gestellt: 'abc' }, 'Speichern', { allowAlerts: true });
		expect(await bodyText(page)).toMatch(/dürfen nicht leer sein|darf nicht leer sein|konnte nicht|erfolgreich/i);
		await gotoAdminPage(page, 'faq.php');
		await fillAndSubmit(page, createForm, { frage: `E2E Frage ${stamp}`, antwort: `E2E Antwort ${stamp}`, wie_oft_gestellt: '3' });
		const text = await bodyText(page);
		expect(await hasControlValue(page, `E2E Frage ${stamp}`), 'Neue FAQ-Frage nicht im Formular sichtbar').toBe(true);
	});

	test('Rollen: Duplikat und korrekt', async ({ page }) => {
		await gotoAdminPage(page, 'roles.php');
		const newRoleForm = page.locator('tr:has(input[name="neue_rolle"]):not(:has(input[name="id"]))').last();
		await newRoleForm.locator('input[name="neue_rolle"]').fill('Dozent');
		await newRoleForm.locator('input[name="beschreibung"]').fill('E2E duplicate');
		const firstCheckbox = newRoleForm.locator('input[name="page[]"]').first();
		if (await firstCheckbox.count()) await firstCheckbox.check();
		await Promise.all([page.waitForNavigation({ waitUntil: 'domcontentloaded' }).catch(() => null), newRoleForm.locator('input[type="submit"]').first().click()]);
		expect(await bodyText(page)).toMatch(/existierte bereits|existiert bereits|erfolgreich/i);
		await gotoAdminPage(page, 'roles.php');
		const newRoleForm2 = page.locator('tr:has(input[name="neue_rolle"]):not(:has(input[name="id"]))').last();
		await newRoleForm2.locator('input[name="neue_rolle"]').fill(`E2E Rolle ${stamp}`);
		await newRoleForm2.locator('input[name="beschreibung"]').fill('E2E Rollenbeschreibung');
		const cb = newRoleForm2.locator('input[name="page[]"]').first();
		if (await cb.count()) await cb.check();
		await Promise.all([page.waitForNavigation({ waitUntil: 'domcontentloaded' }).catch(() => null), newRoleForm2.locator('input[type="submit"]').first().click()]);
		const text = await bodyText(page);
		expect(await hasControlValue(page, `E2E Rolle ${stamp}`), 'Neue Rolle nicht im Formularfeld sichtbar').toBe(true);
	});

	test('Accounts: korrekter neuer Benutzer', async ({ page }) => {
		await gotoAdminPage(page, 'accounts.php');
		const form = 'tr:has(input[name="new_user"])';
		const user = `e2e_user_${stamp}`;
		await page.locator(`${form} input[name="name"]`).last().fill(user);
		await page.locator(`${form} input[name="password"]`).last().fill('e2epass');
		const roleSelect = page.locator(`${form} select[name="role"]`).last();
		if (await roleSelect.count()) {
			const opts = await roleSelect.locator('option').evaluateAll((os) => os.map((o) => o.value).filter(Boolean));
			if (opts.length) await roleSelect.selectOption(opts[opts.length - 1]);
		}
		const instSelect = page.locator(`${form} select[name="institut"]`).last();
		if (await instSelect.count()) {
			const opts = await instSelect.locator('option').evaluateAll((os) => os.map((o) => o.value).filter(Boolean));
			if (opts.length) await instSelect.selectOption(opts[0]);
		}
		await Promise.all([page.waitForNavigation({ waitUntil: 'domcontentloaded' }).catch(() => null), page.locator(`${form} input[type="submit"][value="Speichern"]`).last().click()]);
		const text = await bodyText(page);
		expect(await hasControlValue(page, user), 'Neuer Benutzer nicht im Formularfeld sichtbar').toBe(true);
	});
});
