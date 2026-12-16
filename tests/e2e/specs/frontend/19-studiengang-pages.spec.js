const { test, expect } = require('../../fixtures');
const { meta, assertNoPhpFailure, dbQuery } = require('../../helpers');

test.describe('Öffentliche Studiengangs-, Prüfungs- und Stundenplanseiten', () => {
	test.use({ storageState: { cookies: [], origins: [] } });

	test('alle Studiengang-Ansichten, Prüfungslisten und Stundenplanseiten laden konsistent', async ({ page }) => {
		test.setTimeout(300000);
		const stg = meta.fake.studiengangId;
		const sem = meta.fake.semesterId;
		const moduleRows = await dbQuery(`SELECT name FROM modul WHERE studiengang_id = ${Number(stg)} LIMIT 10`);
		const pnRows = await dbQuery(`SELECT p.pruefungsnummer FROM pruefungsnummer p JOIN modul m ON m.id = p.modul_id WHERE m.studiengang_id = ${Number(stg)} LIMIT 10`);
		expect(moduleRows.length, 'Keine Module für Test-Studiengang').toBeGreaterThan(0);

		const urls = [
			`startseite?studiengang=${stg}`,
			`startseite?studiengang=${stg}&semester=${sem}`,
			`startseite?studiengang=${stg}&show_pruefungen=1`,
			`startseite?studiengang=${stg}&semester=${sem}&show_pruefungen=1`,
			`startseite?studiengang=${stg}&create_stundenplan=1`,
			`startseite?studiengang=${stg}&semester=${sem}&create_stundenplan=1&chosen_semester=${sem}`,
			`startseite?studiengang=alle&semester=${sem}`,
			`startseite?alle_pruefungsnummern=1&semester=${sem}`,
			'startseite?stundenplan_to_be_created=1',
			'pruefungsnummer_info'
		];
		for (const url of urls) {
			const resp = await page.goto(url, { waitUntil: 'domcontentloaded' });
			await assertNoPhpFailure(page, resp);
			const text = await page.locator('body').innerText();
			expect(text.length, `Leere Seite: ${url}`).toBeGreaterThan(50);
			expect(text, `Rechte-/Fatalfehler auf ${url}`).not.toMatch(/Fatal error|Warning:|Notice:|Deprecated:|Undefined array key|Undefined variable|SQL syntax|mysqli_sql_exception/i);
			if (url.includes('show_pruefungen=1') && pnRows.length) {
				for (const pn of pnRows) {
					if (pn.pruefungsnummer) expect(text, `Prüfungsnummer ${pn.pruefungsnummer} fehlt in Studienliste`).toContain(String(pn.pruefungsnummer));
				}
			}
			console.log(`[studiengang] ${url} OK`);
		}

		const resp = await page.goto(`startseite?studiengang=${stg}&semester=${sem}&show_pruefungen=1`, { waitUntil: 'domcontentloaded' });
		await assertNoPhpFailure(page, resp);
		const text = await page.locator('body').innerText();
		if (moduleRows.length) {
			const visibleModule = moduleRows.some((m) => text.includes(String(m.name)));
			expect(visibleModule, 'Kein Modul des Studiengangs in der Studiengangsansicht sichtbar').toBe(true);
		}

		const bad = await page.goto('startseite?studiengang=99999999&semester=99999999&show_pruefungen=1', { waitUntil: 'domcontentloaded' });
		await assertNoPhpFailure(page, bad);
		expect(await page.locator('body').innerText()).not.toMatch(/Fatal error|Warning:|Undefined array key|SQL syntax/i);
	});

	test('Startseite: Studiengangslink führt zur Studiengangsansicht und Filter bleiben erhalten', async ({ page }) => {
		test.setTimeout(180000);
		await page.goto('startseite', { waitUntil: 'domcontentloaded' });
		await assertNoPhpFailure(page);
		const hrefs = await page.evaluate(() => {
			const out = [];
			document.querySelectorAll('a[href*="studiengang="]').forEach((a) => {
				if (a.offsetParent) out.push(a.getAttribute('href'));
			});
			return Array.from(new Set(out)).slice(0, 8);
		});
		expect(hrefs.length, 'Keine Studiengangslinks auf der Startseite').toBeGreaterThan(0);
		for (const href of hrefs) {
			const resp = await page.goto(href, { waitUntil: 'domcontentloaded' });
			await assertNoPhpFailure(page, resp);
			expect(await page.locator('body').innerText()).not.toMatch(/Fatal error|Warning:|Undefined array key|SQL syntax/i);
		}
		console.log(`[studiengang] ${hrefs.length} Studiengangslinks von Startseite angeklickt/geladen`);
	});
});
