const { test, expect } = require('../../fixtures');
const { meta, assertNoPhpFailure, dbQuery, dbLookup } = require('../../helpers');

const baseURL = process.env.E2E_BASE_URL || meta.baseURL || 'http://127.0.0.1/v/fakeuni/';
const FILTER_START = `startseite?studiengang=${encodeURIComponent(meta.fake.studiengangId)}&semester=${encodeURIComponent(meta.fake.semesterId)}&institut=${encodeURIComponent(meta.fake.instituteId)}`;

async function openFilter(page) {
	const input = page.locator('#filter_vltitel');
	if (await input.isVisible().catch(() => false)) return;
	const toggle = page.locator('#filter_toggle');
	if (await toggle.count()) await toggle.click().catch(() => {});
	await input.waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
}

async function displayedEventIds(page) {
	return page.evaluate(() => Array.from(new Set(Array.from(document.querySelectorAll('h5[id^="title_vorlesung_id_"]')).map((el) => Number((el.id.match(/title_vorlesung_id_(\d+)/) || [])[1])).filter(Boolean))));
}

async function submitFilter(page, values) {
	await page.goto(FILTER_START, { waitUntil: 'domcontentloaded' });
	await openFilter(page);
	for (const [name, value] of Object.entries(values)) {
		const loc = page.locator(`#filter [name="${name}"]`).first();
		if (!(await loc.count())) continue;
		const tag = await loc.evaluate((el) => el.tagName.toLowerCase());
		if (tag === 'select') await loc.selectOption(String(value)).catch(() => {});
		else if (tag === 'checkbox') { if (value) await loc.check().catch(() => {}); else await loc.uncheck().catch(() => {}); }
		else await loc.fill(String(value));
	}
	await Promise.all([
		page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
		page.locator('#filter input[type="submit"][value="Filtern"]').first().click()
	]);
	await page.waitForLoadState('domcontentloaded').catch(() => {});
	await assertNoPhpFailure(page);
	return page.locator('body').innerText();
}

test.describe('Checkboxen und Suche: an/aus, Start/Stop und Ergebnisprüfung', () => {
	test('öffentliche Checkboxen werden aus/an geschaltet und Veranstaltungsauswahl landet im Stundenplan', async ({ browser }) => {
		test.setTimeout(300000);
		const ctx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
		const page = await ctx.newPage();
		try {
			let resp = await page.goto(FILTER_START, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
			await assertNoPhpFailure(page, resp);
			await openFilter(page);
			const checkboxes = page.locator('#filter input[type="checkbox"]:visible:not(:disabled)');
			const count = await checkboxes.count();
			for (let i = 0; i < count; i++) {
				const cb = checkboxes.nth(i);
				const initial = await cb.isChecked();
				await cb.click();
				expect(await cb.isChecked(), `Checkbox #${i} im Filter ließ sich nicht umschalten`).toBe(!initial);
				await cb.click();
				expect(await cb.isChecked(), `Checkbox #${i} im Filter ließ sich nicht zurückschalten`).toBe(initial);
			}

			// Veranstaltungs-Checkbox aus/an und tatsächliche Stundenplan-Erzeugung.
			const event = (await dbLookup('veranstaltung', { id: meta.fake.veranstaltungId }))[0];
			const evCb = page.locator(`input[type="checkbox"][name="veranstaltung[]"][value="${Number(event.id)}"]`).first();
			expect(await evCb.count(), 'Veranstaltungs-Checkbox fehlt').toBeGreaterThan(0);
			expect(await evCb.isChecked()).toBe(false);
			await evCb.check();
			expect(await evCb.isChecked()).toBe(true);
			await evCb.uncheck();
			expect(await evCb.isChecked()).toBe(false);
			await evCb.check();
			const submit = page.locator('input[type="submit"][value*="Stundenplan erstellen"]').first();
			expect(await submit.count()).toBeGreaterThan(0);
			await Promise.all([
				page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
				submit.click()
			]);
			await page.waitForLoadState('domcontentloaded').catch(() => {});
			await assertNoPhpFailure(page);
			expect(await page.locator('body').innerText(), 'Ausgewählte Checkbox erscheint nicht im Stundenplan').toContain(String(event.name));
		} finally {
			await ctx.close();
		}
	});

	test('Startseiten-Suche: starten, stoppen, wieder starten und Ergebnis korrekt vergleichen', async ({ browser }) => {
		test.setTimeout(300000);
		const ctx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
		const page = await ctx.newPage();
		try {
			const ev = (await dbLookup('veranstaltung', { id: meta.fake.veranstaltungId }))[0];
			let text = await submitFilter(page, { vltitel: ev.name });
			expect(text, 'Suche nach Eventname findet Event nicht').toContain(ev.name);
			expect(await displayedEventIds(page)).toContain(Number(ev.id));

			text = await submitFilter(page, { vltitel: `__NICHT_${Date.now()}__` });
			expect(text, 'Suche nach Fantasieterm zeigt Event').not.toContain(ev.name);
			expect(await page.locator(`#title_vorlesung_id_${Number(ev.id)}`).count(), 'Event-Titel nach Fantasiesuche vorhanden').toBe(0);

			// Suche zurücksetzen/stoppen und erneut starten.
			text = await submitFilter(page, { vltitel: '' });
			expect(await displayedEventIds(page), 'Zurückgesetzte Suche zeigt Event nicht mehr').toContain(Number(ev.id));
			text = await submitFilter(page, { vltitel: ev.name });
			expect(await displayedEventIds(page), 'Neustart der Suche findet Event nicht').toContain(Number(ev.id));
		} finally {
			await ctx.close();
		}
	});

	test('Admin-Autocomplete: Suche starten, per Escape stoppen, neue Suche starten und korrekte Treffer anzeigen', async ({ page }) => {
		test.setTimeout(300000);
		await page.goto('admin', { waitUntil: 'domcontentloaded' });
		await assertNoPhpFailure(page);
		const input = page.locator('#globalsearch');
		await expect(input).toBeVisible();
		const menuItems = page.locator('.ui-autocomplete:visible .ui-menu-item');
		const search = async (term) => {
			await input.fill('');
			await input.fill(term);
			await page.waitForTimeout(350);
			await page.waitForSelector('.ui-autocomplete:visible .ui-menu-item', { timeout: 8000 }).catch(() => null);
		};
		await search('Rollen');
		await expect(menuItems.first(), 'Admin-Suche liefert keinen Seitentreffer für Rollen').toContainText(/Rollen/);
		expect(await page.locator('.ui-autocomplete:visible').innerText()).toMatch(/Rollen/);
		await input.press('Escape');
		await page.waitForTimeout(150);
		await expect(page.locator('.ui-autocomplete:visible'), 'Autocomplete bleibt nach Escape offen').toHaveCount(0);

		await input.fill('');
		await search(meta.fake.veranstaltungName);
		const text1 = await page.locator('.ui-autocomplete:visible').innerText();
		expect(text1, 'Neue Suche findet Veranstaltung nicht').toContain(meta.fake.veranstaltungName);
		expect(text1, 'Alter Suchtreffer Rollen bleibt in neuer Suche sichtbar').not.toMatch(/Rollenverwaltung|Rollen/);
		await input.press('Escape');
		await page.waitForTimeout(150);
		await expect(page.locator('.ui-autocomplete:visible')).toHaveCount(0);

		await search(`__KEIN_TREFFER_${Date.now()}__`);
		await expect(page.locator('.ui-autocomplete:visible'), 'Fantasieterm zeigt Autocomplete-Treffer').toHaveCount(0);
	});
});
