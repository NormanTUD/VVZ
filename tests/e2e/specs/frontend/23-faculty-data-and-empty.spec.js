const { test, expect } = require('../../fixtures');
const { meta, assertNoPhpFailure, dbQuery, dbLookup } = require('../../helpers');

const baseURL = process.env.E2E_BASE_URL || meta.baseURL || 'http://127.0.0.1/v/fakeuni/';

function sqlStr(value) {
	return "'" + String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
}

test.describe('Fakultäts-/Institutauswahl: Daten-Fakultät per Name wählen und leere Fakultät testen', () => {
	test.use({ storageState: { cookies: [], origins: [] } });

	test('Startseite: richtige Fakultät mit Daten per Label auswählen; leere Fakultät zeigt sinnvolle Leermeldung', async ({ browser }) => {
		test.setTimeout(600000);
		const stamp = Date.now().toString(36);
		const tempInstName = `E2E Leer Frontend ${stamp}`;
		let tempInstId = null;
		const cleanup = async () => {
			if (tempInstId) try { await dbQuery(`DELETE FROM institut WHERE id = ${Number(tempInstId)}`); } catch (e) {}
		};
		const ctx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
		const page = await ctx.newPage();
		try {
			const populatedRows = await dbQuery(`
				SELECT i.id, i.name FROM institut i
				JOIN veranstaltung v ON v.institut_id = i.id
				ORDER BY i.id LIMIT 1
			`);
			expect(populatedRows.length, 'Kein Institut mit Veranstaltungen gefunden').toBe(1);
			const populated = populatedRows[0];
			const evRows = await dbQuery(`SELECT id, name, semester_id FROM veranstaltung WHERE institut_id = ${Number(populated.id)} ORDER BY id LIMIT 1`);
			expect(evRows.length, 'Keine Veranstaltung für Daten-Institut gefunden').toBe(1);
			const ev = evRows[0];
			const sem = ev.semester_id || meta.fake.semesterId;
			const linkedStg = await dbQuery(`SELECT DISTINCT s.id, s.name FROM view_veranstaltung_nach_studiengang vs JOIN studiengang s ON s.id = vs.studiengang_id JOIN veranstaltung v ON v.id = vs.veranstaltung_id WHERE v.institut_id = ${Number(populated.id)} AND v.semester_id = ${Number(sem)} LIMIT 1`);

			let emptyRows = await dbQuery(`
				SELECT i.id, i.name FROM institut i
				WHERE NOT EXISTS (SELECT 1 FROM veranstaltung v WHERE v.institut_id = i.id)
				  AND NOT EXISTS (SELECT 1 FROM studiengang s WHERE s.institut_id = i.id)
				ORDER BY i.id LIMIT 1
			`);
			if (!emptyRows.length) {
				await dbQuery(`INSERT INTO institut (name, start_nr) VALUES (${sqlStr(tempInstName)}, 998)`);
				const created = await dbLookup('institut', { name: tempInstName });
				expect(created.length, 'Temporäres leeres Institut nicht angelegt').toBe(1);
				tempInstId = Number(created[0].id);
				emptyRows = created;
			}
			const empty = emptyRows[0];

			// Fakultät mit Daten über das sichtbare Label im Select auswählen.
			let resp = await page.goto(`startseite?semester=${Number(sem)}`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
			await assertNoPhpFailure(page, resp);
			const instSelect = page.locator('select[name="institut"]').first();
			expect(await instSelect.count(), 'Institut-Select auf Startseite fehlt').toBeGreaterThan(0);
			const optionTexts = await instSelect.locator('option').evaluateAll((os) => os.map((o) => (o.textContent || '').trim()));
			expect(optionTexts, `Institut "${populated.name}" fehlt im Startseiten-Select`).toContain(String(populated.name));
			expect(optionTexts, `Leeres Institut "${empty.name}" fehlt im Startseiten-Select`).toContain(String(empty.name));

			await instSelect.selectOption({ label: String(populated.name) });
			const instForm = page.locator('form:has(select[name="institut"])').first();
			await Promise.all([
				page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
				instForm.locator('input[type="submit"][value="Institut auswählen"], input[type="submit"]').first().click()
			]);
			await page.waitForLoadState('domcontentloaded').catch(() => {});
			await assertNoPhpFailure(page);
			const selectedPop = new URL(page.url()).searchParams.get('institut');
			expect(selectedPop, `Startseite hat nicht die Daten-Fakultät "${populated.name}" ausgewählt`).toBe(String(populated.id));
			if (linkedStg.length) {
				expect(await page.locator('body').innerText(), `Studiengang "${linkedStg[0].name}" der Daten-Fakultät fehlt`).toContain(String(linkedStg[0].name));
			}
			// Auch in der Filteransicht muss die Veranstaltung der Daten-Fakultät erscheinen.
			const filterUrl = `startseite?studiengang=alle&semester=${Number(sem)}&institut=${Number(populated.id)}&vltitel=${encodeURIComponent(ev.name)}`;
			resp = await page.goto(filterUrl, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
			await assertNoPhpFailure(page, resp);
			expect(await page.locator('body').innerText(), `Veranstaltung "${ev.name}" der gewählten Daten-Fakultät fehlt`).toContain(String(ev.name));

			// Leere Fakultät per Label auswählen.
			resp = await page.goto(`startseite?semester=${Number(sem)}`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
			await assertNoPhpFailure(page, resp);
			const instSelect2 = page.locator('select[name="institut"]').first();
			await instSelect2.selectOption({ label: String(empty.name) });
			const instForm2 = page.locator('form:has(select[name="institut"])').first();
			await Promise.all([
				page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
				instForm2.locator('input[type="submit"][value="Institut auswählen"], input[type="submit"]').first().click()
			]);
			await page.waitForLoadState('domcontentloaded').catch(() => {});
			await assertNoPhpFailure(page);
			expect(new URL(page.url()).searchParams.get('institut'), 'Leere Fakultät wurde nicht ausgewählt').toBe(String(empty.id));
			const emptyBody = await page.locator('body').innerText();
			expect(emptyBody.length, 'Leere Fakultät: Seite ist leer').toBeGreaterThan(50);
			expect(emptyBody, 'Leere Fakultät zeigt Veranstaltungen einer anderen Fakultät').not.toContain(String(ev.name));
			if (linkedStg.length) expect(emptyBody, 'Leere Fakultät zeigt Studiengang einer anderen Fakultät').not.toContain(String(linkedStg[0].name));

			// Filteransicht der leeren Fakultät: sinnvolle Leermeldung.
			resp = await page.goto(`startseite?studiengang=alle&semester=${Number(sem)}&institut=${Number(empty.id)}`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
			await assertNoPhpFailure(page, resp);
			const emptyFilterBody = await page.locator('body').innerText();
			expect(emptyFilterBody, 'Leere Fakultät (Filter): keine sinnvolle Leermeldung').toMatch(/keine Veranstaltungen|keine.*gefunden|existieren noch keine/i);
			expect(emptyFilterBody, 'Leere Fakultät (Filter): fremde Veranstaltung sichtbar').not.toContain(String(ev.name));
		} finally {
			await ctx.close();
			await cleanup();
		}
	});
});
