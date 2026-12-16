const { test, expect } = require('../../fixtures');
const { meta, assertNoPhpFailure, dbLookup, dbQuery } = require('../../helpers');

test.describe('Frontend: öffentliche GUI stimmt mit DB und API überein', () => {
	test.use({ storageState: { cookies: [], origins: [] } });

	test('Startseite zeigt Universität, Veranstaltungen und Event-Details konsistent zur DB', async ({ page }) => {
		test.setTimeout(180000);
		const dbName = meta.dbname || 'db_vvz_fakeuni';
		const kunde = await dbQuery(`SELECT universitaet, name FROM vvz_global.kundendaten WHERE dbname = '${String(dbName).replace(/'/g, "\\'")}' LIMIT 1`);
		const resp = await page.goto('startseite', { waitUntil: 'domcontentloaded' });
		await assertNoPhpFailure(page, resp);
		const text = await page.locator('body').innerText();
		if (kunde.length) {
			const combined = `${await page.title()}\n${text}`;
			expect(combined, `Universität "${kunde[0].universitaet}" fehlt in Titel/Seite`).toContain(kunde[0].universitaet);
		}
		const rows = dbLookup('veranstaltung', { name: 'E2E Real Veranstaltung Frontend EDIT' });
		const event = rows.length ? rows[0] : { id: meta.fake.veranstaltungId, semester_id: meta.fake.semesterId, institut_id: meta.fake.instituteId };
		const ev = (await dbLookup('veranstaltung', { id: event.id }))[0];
		expect(ev).toBeTruthy();
		const listUrl = `startseite?studiengang=alle&semester=${encodeURIComponent(ev.semester_id || meta.fake.semesterId)}&institut=${encodeURIComponent(ev.institut_id || meta.fake.instituteId)}&vltitel=${encodeURIComponent(ev.name)}`;
		const list = await page.goto(listUrl, { waitUntil: 'domcontentloaded' });
		await assertNoPhpFailure(page, list);
		const listText = await page.locator('body').innerText();
		expect(listText, `Veranstaltung "${ev.name}" fehlt in gefilterter Startseite ${listUrl}`).toContain(ev.name);
		const detail = await page.goto(`startseite?veranstaltung=${ev.id}`, { waitUntil: 'domcontentloaded' });
		await assertNoPhpFailure(page, detail);
		const detailText = await page.locator('body').innerText();
		expect(detailText).toContain(ev.name);
		const dozent = await dbLookup('dozent', { id: ev.dozent_id });
		if (dozent.length) expect(detailText).toContain(String(dozent[0].last_name));
		const vtype = await dbLookup('veranstaltungstyp', { id: ev.veranstaltungstyp_id });
		if (vtype.length && vtype[0].name) expect(detailText).toContain(String(vtype[0].name));
		const metaRows = await dbLookup('veranstaltung_metadaten', { veranstaltung_id: ev.id });
		if (metaRows.length && metaRows[0].hinweis) expect(detailText).toContain(String(metaRows[0].hinweis));
	});

	test('FAQ-Seite zeigt alle DB-Fragen und -Antworten', async ({ page }) => {
		const faqRows = await dbQuery('SELECT frage, antwort FROM faq ORDER BY id');
		expect(faqRows.length).toBeGreaterThan(0);
		const resp = await page.goto('faq', { waitUntil: 'domcontentloaded' });
		await assertNoPhpFailure(page, resp);
		const text = await page.locator('body').innerText();
		const normalizeVisible = (value) => String(value ?? '')
			.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\uFFFD]/g, ' ')
			.replace(/\s+/g, ' ')
			.trim();
		const visible = normalizeVisible(text);
		for (const row of faqRows) {
			expect(visible, `FAQ-Frage fehlt öffentlich: ${row.frage}`).toContain(normalizeVisible(row.frage));
			expect(visible, `FAQ-Antwort fehlt öffentlich: ${row.antwort}`).toContain(normalizeVisible(row.antwort));
		}
	});

	test('Öffentliche Seiten und Startseiten-Filter liefern konsistente Inhalte', async ({ page }) => {
		const paths = ['startseite', 'faq', 'docs', 'kontakt', 'impressum', 'zeitraster'];
		for (const p of paths) {
			const resp = await page.goto(p, { waitUntil: 'domcontentloaded' });
			await assertNoPhpFailure(page, resp);
			const text = await page.locator('body').innerText();
			expect(text.length, `${p} leer`).toBeGreaterThan(50);
			expect(text).not.toMatch(/Fatal error|Warning:|Undefined array key|Undefined variable/i);
		}
		const filterUrl = `startseite?studiengang=${encodeURIComponent(meta.fake.studiengangId)}&semester=${encodeURIComponent(meta.fake.semesterId)}&institut=${encodeURIComponent(meta.fake.instituteId)}&vltitel=${encodeURIComponent(meta.fake.veranstaltungName)}`;
		const resp = await page.goto(filterUrl, { waitUntil: 'domcontentloaded' });
		await assertNoPhpFailure(page, resp);
		expect(await page.locator('body').innerText(), `Suche nach "${meta.fake.veranstaltungName}" fehlt in ${filterUrl}`).toContain(meta.fake.veranstaltungName);
	});
});
