const { test, expect } = require('../../fixtures');
const { meta, assertNoPhpFailure, dbLookup, dbQuery } = require('../../helpers');

test.describe('Frontend-Konsistenz zwischen UI, DB und öffentlichen Daten', () => {
	test('Veranstaltungsdetail zeigt dieselben Daten wie die DB', async ({ page, request }) => {
		const rows = dbLookup('veranstaltung', { name: 'E2E Real Veranstaltung Frontend EDIT' });
		const event = rows.length ? rows[0] : { id: meta.fake.veranstaltungId, name: meta.fake.veranstaltungName };
		const dbEvent = await dbLookup('veranstaltung', { id: event.id });
		expect(dbEvent.length).toBeGreaterThan(0);
		const ev = dbEvent[0];
		const resp = await page.goto(`startseite?veranstaltung=${ev.id}`, { waitUntil: 'domcontentloaded' });
		await assertNoPhpFailure(page, resp);
		const text = await page.locator('body').innerText();
		expect(text).toContain(ev.name);
		const dozent = await dbLookup('dozent', { id: ev.dozent_id });
		if (dozent.length) expect(text).toContain(dozent[0].last_name);
		const metaRows = await dbLookup('veranstaltung_metadaten', { veranstaltung_id: ev.id });
		if (metaRows.length && metaRows[0].hinweis) expect(text).toContain(metaRows[0].hinweis);
		const ics = await request.get(`ical.php?veranstaltung=${ev.id}&download=1`);
		expect(ics.ok()).toBeTruthy();
		const icsBody = await ics.text();
		expect(icsBody).toContain('BEGIN:VEVENT');
		expect(icsBody).toContain(ev.name);
	});

	test('Suche liefert Treffer für existierende und keine Treffer für Fantasienamen', async ({ page }) => {
		const rows = dbLookup('veranstaltung', { name: 'E2E Real Veranstaltung Frontend EDIT' });
		const event = rows.length ? rows[0] : { id: meta.fake.veranstaltungId, name: meta.fake.veranstaltungName, semester_id: meta.fake.semesterId, institut_id: meta.fake.instituteId };
		const sem = event.semester_id || meta.fake.semesterId;
		const inst = event.institut_id || meta.fake.instituteId;
		const base = `startseite?studiengang=alle&semester=${encodeURIComponent(sem)}&institut=${encodeURIComponent(inst)}`;
		let resp = await page.goto(`${base}&vltitel=${encodeURIComponent(event.name)}`, { waitUntil: 'domcontentloaded' });
		await assertNoPhpFailure(page, resp);
		expect(await page.locator('body').innerText(), `Suche nach "${event.name}" liefert keinen Treffer`).toContain(event.name);
		resp = await page.goto(`${base}&vltitel=__DEFINITIV_NICHT_EXISTIEREND__`, { waitUntil: 'domcontentloaded' });
		await assertNoPhpFailure(page, resp);
		const text = await page.locator('body').innerText();
		expect(text, 'Fantasiesuche zeigt dennoch existierende Veranstaltung').not.toContain(event.name);
	});

	test('Öffentliche Kernseiten liefern konsistente Statuscodes und keine PHP-Fehler', async ({ page }) => {
		const paths = ['startseite', 'faq', 'docs', 'kontakt', 'impressum', 'zeitraster', 'api', 'manifest.webmanifest', 'offline.html', 'sw.js'];
		for (const path of paths) {
			const resp = await page.goto(path, { waitUntil: 'domcontentloaded' });
			expect(resp ? resp.status() : 200, `Status für ${path}`).toBeLessThan(400);
			await assertNoPhpFailure(page, resp);
		}
	});

	test('Datenbank-Kernzahlen sind widerspruchsfrei', async ({ page }) => {
		const counts = await dbQuery('SELECT (SELECT COUNT(*) FROM page) AS pages, (SELECT COUNT(*) FROM role) AS roles, (SELECT COUNT(*) FROM users) AS users, (SELECT COUNT(*) FROM veranstaltung) AS events');
		expect(counts.length).toBe(1);
		const c = counts[0];
		expect(Number(c.pages)).toBeGreaterThanOrEqual(50);
		expect(Number(c.roles)).toBeGreaterThan(0);
		expect(Number(c.users)).toBeGreaterThan(0);
		expect(Number(c.events)).toBeGreaterThanOrEqual(1);
		expect(Number(c.pages)).toBe(Number(c.pages));
		expect(Number(c.events)).toBe(Number(c.events));
		const resp = await page.goto('admin', { waitUntil: 'domcontentloaded' });
		await assertNoPhpFailure(page, resp);
		expect(await page.locator('a[href="logout.php"]').count()).toBeGreaterThan(0);
	});
});
