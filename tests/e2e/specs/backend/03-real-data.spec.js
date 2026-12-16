const { test, expect } = require('../../fixtures');
const { meta, gotoAdminPage, assertNoPhpFailure, dbLookup, dbQuery } = require('../../helpers');

const REAL_EVENT_NAME = 'E2E Real Veranstaltung Frontend';

async function selectFirst(block, name, preferred) {
	const sel = block.locator(`select[name="${name}"]`);
	if (!(await sel.count())) return null;
	const opts = (await sel.locator('option').evaluateAll((os) => os.map((o) => ({ value: o.value, disabled: o.disabled })))).filter((o) => o.value && !o.disabled);
	expect(opts.length, `Keine Optionen für Select ${name}`).toBeGreaterThan(0);
	const pick = opts.find((o) => String(o.value) === String(preferred)) || opts[opts.length - 1];
	await sel.selectOption(String(pick.value));
	return String(pick.value);
}

test.describe('Backend: echte Daten anlegen und Dashboard', () => {
	test('Dashboard, Shortcuts und Links anklicken', async ({ page }) => {
		const resp = await page.goto('admin', { waitUntil: 'domcontentloaded' });
		await assertNoPhpFailure(page, resp);
		const text = await page.locator('body').innerText();
		expect(text).toMatch(/Willkommen|Administration|Shortcuts/i);
		expect(await page.locator('a[href]').count()).toBeGreaterThan(0);
		const stats = await page.evaluate(() => window.VVZ_E2E.exerciseControls());
		expect(stats.clicked).toBe(stats.fields);
	});

	test('Reale Veranstaltung über Admin-UI anlegen und in DB/Detailseite prüfen', async ({ page }) => {
		test.setTimeout(180000);
		await gotoAdminPage(page, 'veranstaltungen.php');
		const block = page.locator('tr:has(input[name="neue_veranstaltung"])').first();
		expect(await block.count(), 'Formular für neue Veranstaltung nicht gefunden').toBeGreaterThan(0);
		await block.locator('textarea[name="name"]').fill(REAL_EVENT_NAME);
		const semester = await selectFirst(block, 'semester', meta.fake.semesterId);
		const dozent = await selectFirst(block, 'dozent', meta.fake.dozentId);
		const institut = await selectFirst(block, 'institut', meta.fake.instituteId);
		const typ = await selectFirst(block, 'veranstaltungstyp', null);
		expect(semester && dozent && typ, 'Pflicht-Selects der Veranstaltung fehlen').toBeTruthy();
		const submit = block.locator('input[name="speichern_und_bearbeiten"], input[type="submit"][value="Eintragen"]').first();
		expect(await submit.count(), 'Eintragen-Button fehlt').toBeGreaterThan(0);
		await Promise.all([
			page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
			submit.click()
		]);
		await page.waitForLoadState('domcontentloaded').catch(() => {});
		await page.waitForTimeout(300);
		await assertNoPhpFailure(page);
		const rows = dbLookup('veranstaltung', { name: REAL_EVENT_NAME });
		expect(rows.length, `Angelegte Veranstaltung ${REAL_EVENT_NAME} nicht in DB`).toBeGreaterThan(0);
		const id = rows[0].id;
		expect(String(rows[0].semester_id)).toBe(String(semester));
		expect(String(rows[0].dozent_id)).toBe(String(dozent));
		if (institut) expect(String(rows[0].institut_id)).toBe(String(institut));
		const metaRows = dbLookup('veranstaltung_metadaten', { veranstaltung_id: id });
		expect(metaRows.length, 'Metadaten der neuen Veranstaltung fehlen').toBeGreaterThan(0);
		const detailPage = meta.pagesByFile['veranstaltung.php'];
		const detail = await page.goto(`admin?page=${detailPage}&id=${id}`, { waitUntil: 'domcontentloaded' });
		await assertNoPhpFailure(page, detail);
		expect(await page.locator('body').innerText()).toContain(REAL_EVENT_NAME);
		expect(await page.locator(`input[name="id"][value="${id}"], input[value="${id}"]`).count()).toBeGreaterThan(0);
	});

	test('Bestehende Veranstaltung bearbeiten: Titel ändern, Reload + DB', async ({ page }) => {
		test.setTimeout(180000);
		const rows = dbLookup('veranstaltung', { name: REAL_EVENT_NAME });
		if (!rows.length) return;
		const id = rows[0].id;
		await gotoAdminPage(page, 'veranstaltungen.php');
		const editRow = page.locator('tr').filter({ has: page.locator(`input[name="id"][value="${id}"]`) }).first();
		expect(await editRow.count(), 'Veranstaltung-Editierzeile nicht gefunden').toBeGreaterThan(0);
		const newName = `${REAL_EVENT_NAME} EDIT`;
		await editRow.locator('textarea[name="name"]').fill(newName);
		const submit = editRow.locator('input[name="speichern_metainfos"], input[type="submit"][value="Bearbeiten"]').first();
		expect(await submit.count(), 'Bearbeiten-Button nicht gefunden').toBeGreaterThan(0);
		await Promise.all([
			page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
			submit.click()
		]);
		await page.waitForLoadState('domcontentloaded').catch(() => {});
		await assertNoPhpFailure(page);
		expect(dbLookup('veranstaltung', { name: newName }).length, 'Editierter Veranstaltungsname nicht in DB').toBeGreaterThan(0);
		await gotoAdminPage(page, 'veranstaltungen.php');
		expect(await page.locator(`input[name="id"][value="${id}"]`).count()).toBeGreaterThan(0);
	});
});
