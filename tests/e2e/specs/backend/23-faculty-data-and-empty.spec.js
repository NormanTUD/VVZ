const { test, expect } = require('../../fixtures');
const { meta, byFile, assertNoPhpFailure, dbQuery, dbLookup } = require('../../helpers');

function sqlStr(value) {
	return "'" + String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
}

test.describe('Admin: richtige Fakultät mit Daten und leere Fakultäten überall sinnvoll', () => {
	test('Institut-Select und Filter: Daten-Fakultät per Name auswählen, leere Fakultät ohne Fremddaten/Fehler', async ({ page }) => {
		test.setTimeout(900000);
		const pageSearchText = async () => {
			const text = await page.locator('body').innerText();
			const controlValues = await page.locator('input:not([type="hidden"]), textarea, select').evaluateAll((els) => els.map((el) => el.value || '').join('\n'));
			return `${text}\n${controlValues}`;
		};
		const stamp = Date.now().toString(36);
		const tempInstName = `E2E Leer Admin ${stamp}`;
		let tempInstId = null;
		const cleanup = async () => {
			if (tempInstId) try { await dbQuery(`DELETE FROM institut WHERE id = ${Number(tempInstId)}`); } catch (e) {}
		};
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
			const stgRows = await dbQuery(`SELECT id, name FROM studiengang WHERE institut_id = ${Number(populated.id)} ORDER BY id LIMIT 1`);
			const pnRows = await dbQuery(`
				SELECT pn.pruefungsnummer FROM pruefungsnummer pn
				JOIN modul m ON m.id = pn.modul_id
				JOIN studiengang s ON s.id = m.studiengang_id
				WHERE s.institut_id = ${Number(populated.id)}
				ORDER BY pn.id LIMIT 1
			`);

			let emptyRows = await dbQuery(`
				SELECT i.id, i.name FROM institut i
				WHERE NOT EXISTS (SELECT 1 FROM veranstaltung v WHERE v.institut_id = i.id)
				  AND NOT EXISTS (SELECT 1 FROM studiengang s WHERE s.institut_id = i.id)
				ORDER BY i.id LIMIT 1
			`);
			if (!emptyRows.length) {
				await dbQuery(`INSERT INTO institut (name, start_nr) VALUES (${sqlStr(tempInstName)}, 997)`);
				const created = await dbLookup('institut', { name: tempInstName });
				expect(created.length, 'Temporäres leeres Institut nicht angelegt').toBe(1);
				tempInstId = Number(created[0].id);
				emptyRows = created;
			}
			const empty = emptyRows[0];

			// Admin-Select auf Prüfungsnummernseite: beide Institute per Label sichtbar und auswählbar.
			const pnPageUrl = `admin?page=${byFile['pruefungsnummern.php']}`;
			await page.goto(pnPageUrl, { waitUntil: 'domcontentloaded' });
			await assertNoPhpFailure(page);
			const select = page.locator('select[name="institut"]').first();
			expect(await select.count(), 'Institut-Select auf pruefungsnummern.php fehlt').toBeGreaterThan(0);
			const labels = await select.locator('option').evaluateAll((os) => os.map((o) => (o.textContent || '').trim()));
			expect(labels, `Daten-Fakultät "${populated.name}" fehlt im Admin-Select`).toContain(String(populated.name));
			expect(labels, `Leere Fakultät "${empty.name}" fehlt im Admin-Select`).toContain(String(empty.name));

			await select.selectOption({ label: String(populated.name) });
			const form = page.locator('form:has(select[name="institut"])').first();
			await Promise.all([
				page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
				form.locator('input[type="submit"][value="Anzeigen"], input[type="submit"]').first().click()
			]);
			await page.waitForLoadState('domcontentloaded').catch(() => {});
			await assertNoPhpFailure(page);
			expect(String(await page.locator('select[name="institut"]').first().inputValue()), 'Admin-Select behält Daten-Fakultät nicht').toBe(String(populated.id));
			if (pnRows.length) {
				expect(await pageSearchText(), `Prüfungsnummer "${pnRows[0].pruefungsnummer}" der Daten-Fakultät fehlt`).toContain(String(pnRows[0].pruefungsnummer));
			}

			await page.goto(pnPageUrl, { waitUntil: 'domcontentloaded' });
			const select2 = page.locator('select[name="institut"]').first();
			await select2.selectOption({ label: String(empty.name) });
			const form2 = page.locator('form:has(select[name="institut"])').first();
			await Promise.all([
				page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
				form2.locator('input[type="submit"][value="Anzeigen"], input[type="submit"]').first().click()
			]);
			await page.waitForLoadState('domcontentloaded').catch(() => {});
			await assertNoPhpFailure(page);
			expect(String(await page.locator('select[name="institut"]').first().inputValue()), 'Admin-Select behält leere Fakultät nicht').toBe(String(empty.id));
			const emptyPnText = await page.locator('body').innerText();
			const emptyPnSearchText = await pageSearchText();
			expect(emptyPnText, 'Leere Fakultät auf Prüfungsnummernseite: keine sinnvolle Leermeldung').toMatch(/noch keine Module|keine Studiengänge|keine Module|noch keine|keine Institute/i);
			expect(emptyPnText, 'Leere Fakultät zeigt fremde Prüfungsnummer').not.toContain(String(ev.name));
			if (pnRows.length) expect(emptyPnSearchText, 'Leere Fakultät zeigt Prüfungsnummer einer anderen Fakultät').not.toContain(String(pnRows[0].pruefungsnummer));

			// Studiengang-Filter: Daten-Fakultät zeigt Studiengang, leere Fakultät keinen fremden.
			if (stgRows.length) {
				let resp = await page.goto(`admin?page=${byFile['studiengang.php']}&institut=${Number(populated.id)}`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
				await assertNoPhpFailure(page, resp);
				expect(await pageSearchText(), `Studiengang "${stgRows[0].name}" fehlt bei Daten-Fakultät`).toContain(String(stgRows[0].name));
				resp = await page.goto(`admin?page=${byFile['studiengang.php']}&institut=${Number(empty.id)}`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
				await assertNoPhpFailure(page, resp);
				const emptyStgText = await pageSearchText();
				expect(emptyStgText, 'Leere Fakultät zeigt Studiengang einer anderen Fakultät').not.toContain(String(stgRows[0].name));
				expect(emptyStgText.length, 'Leere Fakultät auf Studiengangsseite ist leer').toBeGreaterThan(50);
			}

			// Veranstaltungen-Filter: Daten-Fakultät zeigt Veranstaltung, leere Fakultät nicht.
			let resp = await page.goto(`admin?page=${byFile['veranstaltungen.php']}&institut=${Number(populated.id)}&semester=${Number(sem)}`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
			await assertNoPhpFailure(page, resp);
			expect(await pageSearchText(), `Veranstaltung "${ev.name}" fehlt bei Daten-Fakultät`).toContain(String(ev.name));
			resp = await page.goto(`admin?page=${byFile['veranstaltungen.php']}&institut=${Number(empty.id)}&semester=${Number(sem)}`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
			await assertNoPhpFailure(page, resp);
			const emptyEvText = await pageSearchText();
			expect(emptyEvText, 'Leere Fakultät zeigt Veranstaltung einer anderen Fakultät').not.toContain(String(ev.name));
			expect(emptyEvText.length, 'Leere Fakultät auf Veranstaltungsseite ist leer').toBeGreaterThan(50);

			// Raumplanung mit leerer Fakultät darf nicht abstürzen oder fremde Events zeigen.
			resp = await page.goto(`admin?page=${byFile['raumplanung.php']}&institut=${Number(empty.id)}&semester=${Number(sem)}`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
			await assertNoPhpFailure(page, resp);
			expect(await page.locator('body').innerText(), 'Leere Fakultät zeigt fremdes Event in Raumplanung').not.toContain(String(ev.name));

			// Modul-/Semesterseite mit leerer Fakultät, falls Studiengänge vorhanden: leere Auswahl darf nicht crashen.
			resp = await page.goto(`admin?page=${byFile['stundenplaene.php']}&semester=${Number(sem)}&institut=${Number(empty.id)}`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
			await assertNoPhpFailure(page, resp);
		} finally {
			await cleanup();
		}
	});
});
