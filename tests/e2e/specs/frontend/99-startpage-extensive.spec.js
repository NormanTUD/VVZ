const { test, expect } = require('../../fixtures');
const { meta, assertNoPhpFailure, dbLookup, dbQuery, hasControlValue } = require('../../helpers');
const FILTER_START = `startseite?studiengang=${encodeURIComponent(meta.fake.studiengangId)}&semester=${encodeURIComponent(meta.fake.semesterId)}&institut=${encodeURIComponent(meta.fake.instituteId)}`;

async function openFilter(page) {
	const input = page.locator('#filter_vltitel');
	if (await input.isVisible().catch(() => false)) return;
	const toggle = page.locator('#filter_toggle');
	if (await toggle.count()) await toggle.click().catch(() => {});
	await input.waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
}

async function submitFilter(page, values) {
	await page.goto(FILTER_START, { waitUntil: 'domcontentloaded' });
	await openFilter(page);
	for (const [name, value] of Object.entries(values)) {
		const loc = page.locator(`#filter [name="${name}"]`).first();
		if (!(await loc.count())) continue;
		const tag = await loc.evaluate((el) => el.tagName.toLowerCase());
		if (tag === 'select') {
			await loc.selectOption(String(value)).catch(() => {});
		} else if (tag === 'textarea') {
			await loc.fill(String(value));
		} else {
			const type = await loc.getAttribute('type');
			if (type === 'checkbox') {
				if (value) await loc.check().catch(() => {});
				else await loc.uncheck().catch(() => {});
			} else {
				await loc.fill(String(value));
			}
		}
	}
	await Promise.all([
		page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
		page.locator('#filter input[type="submit"][value="Filtern"]').first().click()
	]);
	await page.waitForLoadState('domcontentloaded').catch(() => {});
	await assertNoPhpFailure(page);
	return page.locator('body').innerText();
}

test.describe('Startseite: ausführlicher Abschluss-Test (öffentlich)', () => {
	test.use({ storageState: { cookies: [], origins: [] } });

	test('Grundstruktur, DB-Inhalte, Filteroptionen und kombinierte Filter', async ({ page }) => {
		test.setTimeout(300000);
		const resp = await page.goto(FILTER_START, { waitUntil: 'domcontentloaded' });
	await openFilter(page);
		await assertNoPhpFailure(page, resp);
		const text = await page.locator('body').innerText();
		expect(text.length).toBeGreaterThan(100);
		expect(text).toContain('Vorlesungsverzeichnis');
		const dbName = meta.dbname || 'db_vvz_fakeuni';
		const kunde = await dbQuery(`SELECT universitaet FROM vvz_global.kundendaten WHERE dbname = '${String(dbName).replace(/'/g, "\\'")}' LIMIT 1`);
		if (kunde.length) {
			const combined = `${await page.title()}\n${text}`;
			expect(combined, `Universität "${kunde[0].universitaet}" fehlt in Titel/Seite`).toContain(String(kunde[0].universitaet));
		}

		const ev = (await dbLookup('veranstaltung', { id: meta.fake.veranstaltungId }))[0];
		const evMeta = (await dbLookup('veranstaltung_metadaten', { veranstaltung_id: ev.id }))[0];
		expect(ev).toBeTruthy();
		expect(evMeta).toBeTruthy();

		const filterSelects = ['filter_veranstaltungstyp', 'filter_wochentag', 'filter_stunde', 'filter_dozent', 'filter_gebaeude', 'filter_pruefungstyp'];
		for (const id of filterSelects) {
			const sel = page.locator(`#${id}`);
			if (!(await sel.count())) continue;
			const opts = await sel.locator('option').evaluateAll((os) => os.map((o) => ({ value: o.value, text: (o.textContent || '').trim() })));
			expect(opts.length, `Filter ${id} hat keine Optionen`).toBeGreaterThan(0);
			expect(opts.every((o) => o.text.length > 0), `Filter ${id} enthält leeres Label`).toBe(true);
		}

		let filtered = await submitFilter(page, {
			vltitel: ev.name,
			semester: ev.semester_id,
			dozent: ev.dozent_id,
			veranstaltungstyp_id: ev.veranstaltungstyp_id,
			wochentag: evMeta.wochentag || '',
			stunde: evMeta.stunde || ''
		});
		expect(filtered, 'Gefilterte Startseite zeigt Veranstaltung nicht').toContain(ev.name);
		const detailsToggle = page.locator(`#toggle_details_${Number(ev.id)}`).first();
		if (await detailsToggle.count()) {
			await detailsToggle.click();
			await page.waitForTimeout(150);
			filtered = await page.locator('body').innerText();
		}
		const asDate = evMeta.erster_termin ? String(evMeta.erster_termin).split('-').reverse().join('.') : '';
		if (asDate) expect(filtered, `Erster Termin ${asDate} fehlt in den geöffneten Veranstaltungsdetails`).toContain(asDate);
		expect(filtered).toContain('Dozent');
		expect(filtered).not.toMatch(/Fatal error|Warning:|Undefined array key|SQL syntax|mysqli_sql_exception/i);

		const savedVltitel = await page.locator('#filter_vltitel').inputValue();
		expect(savedVltitel).toBe(ev.name);
		const selectedSemester = await page.locator('#filter [name="semester"]').first().inputValue();
		expect(String(selectedSemester)).toBe(String(ev.semester_id));

		filtered = await submitFilter(page, { vltitel: '__E2E_NICHT_VORHANDEN__' });
		expect(filtered).not.toContain(ev.name);
		expect(filtered).not.toMatch(/Fatal error|Warning:|Undefined array key/i);

		const otherSemester = await dbQuery(`SELECT id FROM semester WHERE id <> ${Number(ev.semester_id)} ORDER BY id LIMIT 1`);
		if (otherSemester.length) {
			const otherSemUrl = `startseite?studiengang=${encodeURIComponent(meta.fake.studiengangId)}&semester=${Number(otherSemester[0].id)}&institut=${encodeURIComponent(meta.fake.instituteId)}&vltitel=${encodeURIComponent(ev.name)}`;
			const otherResp = await page.goto(otherSemUrl, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
			await assertNoPhpFailure(page, otherResp);
			filtered = await page.locator('body').innerText();
			expect(await page.locator(`#title_vorlesung_id_${Number(ev.id)}`).count(), `Veranstaltung erscheint fälschlich im anderen Semester ${otherSemester[0].id}`).toBe(0);
			expect(await page.locator(`input[name="veranstaltung[]"][value="${Number(ev.id)}"]`).count(), `Veranstaltungs-Checkbox erscheint im anderen Semester ${otherSemester[0].id}`).toBe(0);
			expect(filtered).not.toMatch(/Fatal error|Warning:|Undefined array key/i);
		}
		const invalidResp = await page.goto(`startseite?studiengang=${encodeURIComponent(meta.fake.studiengangId)}&semester=999999&institut=${encodeURIComponent(meta.fake.instituteId)}&vltitel=${encodeURIComponent(ev.name)}`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
		await assertNoPhpFailure(page, invalidResp);
		expect(await page.locator('body').innerText(), 'Ungültiges Semester zeigt keine sinnvolle Ansicht').not.toMatch(/Fatal error|Warning:|Undefined array key|Undefined variable/i);
	});

	test('Veranstaltungsdetail: alle DB-Felder und Links konsistent', async ({ page, request }) => {
		test.setTimeout(240000);
		const ev = (await dbLookup('veranstaltung', { id: meta.fake.veranstaltungId }))[0];
		const evMeta = (await dbLookup('veranstaltung_metadaten', { veranstaltung_id: ev.id }))[0];
		const dozent = (await dbLookup('dozent', { id: ev.dozent_id }))[0];
		const typ = (await dbLookup('veranstaltungstyp', { id: ev.veranstaltungstyp_id }))[0];
		const resp = await page.goto(`startseite?veranstaltung=${ev.id}`, { waitUntil: 'domcontentloaded' });
		await assertNoPhpFailure(page, resp);
		const text = await page.locator('body').innerText();
		expect(text).toContain(ev.name);
		if (dozent) {
			expect(text).toContain(String(dozent.last_name));
			if (dozent.first_name) expect(text).toContain(String(dozent.first_name));
		}
		if (typ && typ.name) expect(text).toContain(String(typ.name));
		if (evMeta.hinweis) expect(text).toContain(String(evMeta.hinweis));
		if (evMeta.erster_termin) {
			const date = String(evMeta.erster_termin).split('-').reverse().join('.');
			expect(text).toContain(date);
		}
		const ics = await request.get(`ical.php?veranstaltung=${ev.id}&download=1`);
		expect(ics.ok()).toBeTruthy();
		const icsBody = await ics.text();
		expect(icsBody).toContain('BEGIN:VEVENT');
		expect(icsBody).toContain(ev.name);
		const internalLinks = await page.evaluate(() => {
			const set = new Set();
			document.querySelectorAll('a[href]').forEach((a) => {
				if (!a.offsetParent) return;
				const href = a.getAttribute('href') || '';
				if (!href || /^(#|javascript:|mailto:|tel:)/i.test(href) || /(logout|delete|löschen|initialdatensatz|new_demo_uni)/i.test(href)) return;
				try {
					const u = new URL(href, location.href);
					if (u.origin === location.origin) set.add(u.href);
				} catch (e) {}
			});
			return Array.from(set).slice(0, 30);
		});
		for (const href of internalLinks) {
			const r = await request.get(href);
			expect(r.status(), `Interner Detail-Link defekt: ${href}`).toBeLessThan(500);
		}
	});

	test('Ausgewählte Veranstaltung erstellt Stundenplan ohne Fehler', async ({ page }) => {
		test.setTimeout(180000);
		const ev = (await dbLookup('veranstaltung', { id: meta.fake.veranstaltungId }))[0];
		await page.goto(`${FILTER_START}&vltitel=${encodeURIComponent(ev.name)}`, { waitUntil: 'domcontentloaded' });
		await assertNoPhpFailure(page);
		const checkbox = page.locator(`input[name="veranstaltung[]"][value="${ev.id}"]`).first();
		if (!(await checkbox.count())) return;
		await checkbox.check();
		const submit = page.locator('input[type="submit"][value*="Stundenplan erstellen"]').first();
		expect(await submit.count()).toBeGreaterThan(0);
		await Promise.all([
			page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
			submit.click()
		]);
		await page.waitForLoadState('domcontentloaded').catch(() => {});
		await assertNoPhpFailure(page);
		const text = await page.locator('body').innerText();
		expect(text).toContain(ev.name);
		expect(text).not.toMatch(/Fatal error|Warning:|Undefined array key|SQL syntax/i);
	});
});
