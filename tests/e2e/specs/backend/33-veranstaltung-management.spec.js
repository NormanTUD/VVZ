const { test, expect } = require('../../fixtures');
const { meta, byFile, gotoAdminPage, assertNoPhpFailure, dbQuery, dbLookup, confirmDeletionIfNeeded } = require('../../helpers');

const BAD = /Fatal error|Parse error|Warning:|Notice:|Deprecated:|Uncaught (TypeError|Error)|Call to undefined|mysqli_sql_exception|Undefined (array key|variable|property|index)|Trying to access array offset on|Cannot access offset|Attempt to read property|SQL syntax|Stack trace:|#0 \/|\/var\/www\//i;

function sqlStr(value) {
	return "'" + String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
}

async function selectFirstOption(locator) {
	const opts = await locator.locator('option').evaluateAll((os) => os.map((o) => ({ value: o.value, disabled: o.disabled })).filter((o) => o.value && !o.disabled));
	expect(opts.length, 'Select hat keine auswählbaren Optionen').toBeGreaterThan(0);
	await locator.selectOption(String(opts[0].value));
	return String(opts[0].value);
}

test.describe('Backend: Veranstaltungsverwaltung mit Prüfungsleistungen und Metadaten', () => {
	test('Veranstaltung anlegen, Prüfungsleistungen und Metadaten wählen, speichern, prüfen und löschen', async ({ page }) => {
		test.setTimeout(600000);
		const stamp = Date.now().toString(36);
		const eventName = `E2E Verwaltung ${stamp}`;
		let eventId = null;
		const cleanup = async () => {
			if (!eventId) {
				let rows = [];
				try { rows = await dbQuery(`SELECT id FROM veranstaltung WHERE name = ${sqlStr(eventName)}`); } catch (e) {}
				if (rows.length) eventId = Number(rows[0].id);
			}
			if (eventId) {
				for (const sql of [
					`DELETE FROM pruefung WHERE veranstaltung_id = ${Number(eventId)}`,
					`DELETE FROM einzelne_termine WHERE veranstaltung_id = ${Number(eventId)}`,
					`DELETE FROM veranstaltung_metadaten WHERE veranstaltung_id = ${Number(eventId)}`,
					`DELETE FROM veranstaltung_to_language WHERE veranstaltung_id = ${Number(eventId)}`,
					`DELETE FROM veranstaltung_to_praesenztyp WHERE veranstaltung_id = ${Number(eventId)}`,
					`DELETE FROM veranstaltung_nach_bezuegetypen WHERE veranstaltung_id = ${Number(eventId)}`,
					`DELETE FROM veranstaltung_nach_lv_nr WHERE veranstaltung_id = ${Number(eventId)}`,
					`DELETE FROM veranstaltung WHERE id = ${Number(eventId)}`
				]) {
					try { await dbQuery(sql); } catch (e) {}
				}
			}
		};
		try {
			const pnRows = await dbQuery(`
				SELECT pn.id, pn.pruefungsnummer
				FROM pruefungsnummer pn
				JOIN modul m ON m.id = pn.modul_id
				JOIN studiengang s ON s.id = m.studiengang_id
				WHERE s.institut_id = ${Number(meta.fake.instituteId)} AND pn.disabled = '0'
				ORDER BY pn.id
				LIMIT 2
			`);
			expect(pnRows.length, 'Keine Prüfungsnummern für das Test-Institut vorhanden').toBeGreaterThan(0);
			const selectedPnIds = pnRows.map((r) => Number(r.id)).sort((a, b) => a - b);
			const roomRows = await dbQuery(`SELECT raumnummer FROM raum WHERE gebaeude_id = ${Number(meta.fake.gebaeudeId)} ORDER BY id LIMIT 1`);
			const roomNumber = roomRows.length ? String(roomRows[0].raumnummer) : '';

			await gotoAdminPage(page, 'veranstaltungen.php');
			const createBlock = page.locator('tr:has(input[name="neue_veranstaltung"])').first();
			expect(await createBlock.count(), 'Formular für neue Veranstaltung nicht gefunden').toBeGreaterThan(0);
			await createBlock.locator('textarea[name="name"]').fill(eventName);
			await createBlock.locator('select[name="semester"]').selectOption(String(meta.fake.semesterId));
			await createBlock.locator('select[name="dozent"]').selectOption(String(meta.fake.dozentId));
			const instSelect = createBlock.locator('select[name="institut"]');
			if (await instSelect.count()) {
				await instSelect.selectOption(String(meta.fake.instituteId));
			}
			await selectFirstOption(createBlock.locator('select[name="veranstaltungstyp"]'));
			await Promise.all([
				page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => null),
				createBlock.locator('input[name="speichern_und_bearbeiten"], input[type="submit"][value="Eintragen"]').first().click()
			]);
			await page.waitForLoadState('domcontentloaded').catch(() => {});
			await page.waitForTimeout(400);
			await assertNoPhpFailure(page, null, { allowAlerts: true });
			const created = await dbLookup('veranstaltung', { name: eventName });
			expect(created.length, `Angelegte Veranstaltung ${eventName} fehlt in DB`).toBe(1);
			eventId = Number(created[0].id);
			expect(String(created[0].semester_id)).toBe(String(meta.fake.semesterId));
			expect(String(created[0].dozent_id)).toBe(String(meta.fake.dozentId));
			expect(String(created[0].institut_id)).toBe(String(meta.fake.instituteId));

			const detailUrl = `admin?page=${encodeURIComponent(String(byFile['veranstaltung.php']))}&id=${eventId}`;
			const detailResp = await page.goto(detailUrl, { waitUntil: 'domcontentloaded' });
			await assertNoPhpFailure(page, detailResp, { allowAlerts: true });
			expect(await page.locator('body').innerText()).toContain(eventName);

			const pnBoxes = page.locator('input[name="pruefungsnummer[]"]');
			expect(await pnBoxes.count(), 'Keine Prüfungsleistungs-Checkboxen auf der Veranstaltungsseite').toBeGreaterThan(0);
			for (const pnId of selectedPnIds) {
				const box = page.locator(`input[name="pruefungsnummer[]"][value="${pnId}"]`).first();
				expect(await box.count(), `Prüfungsleistung ${pnId} nicht als Checkbox vorhanden`).toBeGreaterThan(0);
				await box.check();
			}

			const tagSel = page.locator('select[name="tag"]').first();
			await tagSel.selectOption('Di');
			const stundeSel = page.locator('select[name="stunde"]').first();
			const stundeOpts = await stundeSel.locator('option').evaluateAll((os) => os.map((o) => o.value).filter(Boolean));
			await stundeSel.selectOption(stundeOpts.includes('2') ? '2' : stundeOpts[0]);
			await page.locator('select[name="woche"]').first().selectOption('gerade Woche');
			await page.locator('input[name="erster_termin"]').first().fill('2099-10-01');
			await page.locator('input[name="anzahl_hoerer"]').first().fill('33');
			await page.locator('input[name="opal_link"]').first().fill(`https://example.org/veranstaltung/${stamp}`);
			await page.locator('input[name="abgabe_pruefungsleistungen"]').first().fill('2099-11-01');
			await page.locator('input[name="raumwunsch"]').first().fill(roomNumber);
			if (await page.locator('input[name="fester_bbb_raum"]').count()) await page.locator('input[name="fester_bbb_raum"]').first().check();
			const gebWunsch = page.locator('select[name="gebaeudewunsch"]').first();
			if (await gebWunsch.count()) {
				const hasBuilding = await gebWunsch.locator(`option[value="${meta.fake.gebaeudeId}"]`).count();
				if (hasBuilding) await gebWunsch.selectOption(String(meta.fake.gebaeudeId));
			}
			const praesenzSel = page.locator('select[name="praesenztyp[]"]').first();
			if (await praesenzSel.count()) await selectFirstOption(praesenzSel);
			const langBox = page.locator('input[name="language[]"]').first();
			if (await langBox.count()) await langBox.check();
			const bezugBox = page.locator('input[name="bezug[]"]').first();
			if (await bezugBox.count()) await bezugBox.check();
			await page.locator('textarea[name="videolink"]').first().fill(`https://example.org/video/${stamp}`);
			await page.locator('textarea[name="wunsch"]').first().fill(`E2E Raumwunsch ${stamp}`);
			await page.locator('textarea[name="hinweis"]').first().fill(`E2E Hinweis ${stamp}`);

			if (roomNumber) {
				await page.locator('#new_row_einzelner_termin').click();
				const start = page.locator('input[name="einzelner_termin_start[]"]').last();
				const ende = page.locator('input[name="einzelner_termin_ende[]"]').last();
				await start.fill('2099-10-02 10:00:00');
				await ende.fill('2099-10-02 12:00:00');
				const etGeb = page.locator('select[name="einzelner_termin_gebaeude[]"]').last();
				if (await etGeb.locator(`option[value="${meta.fake.gebaeudeId}"]`).count()) {
					await etGeb.selectOption(String(meta.fake.gebaeudeId));
				}
				await page.locator('input[name="einzelner_termin_raum[]"]').last().fill(roomNumber);
			}

			await Promise.all([
				page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => null),
				page.evaluate(() => {
					const marker = document.querySelector('input[name="update_einzelne_veranstaltung"]');
					if (!marker || !marker.form) throw new Error('Veranstaltungsformular nicht gefunden');
					marker.form.requestSubmit();
				})
			]);
			await page.waitForLoadState('domcontentloaded').catch(() => {});
			await assertNoPhpFailure(page, null, { allowAlerts: true });

			const metadata = await dbLookup('veranstaltung_metadaten', { veranstaltung_id: eventId });
			expect(metadata.length, 'Veranstaltungsmetadaten fehlen nach dem Speichern').toBe(1);
			expect(String(metadata[0].wochentag)).toBe('Di');
			expect(String(metadata[0].stunde)).toBe(stundeOpts.includes('2') ? '2' : stundeOpts[0]);
			expect(String(metadata[0].woche)).toBe('gerade Woche');
			expect(String(metadata[0].erster_termin)).toContain('2099-10-01');
			expect(Number(metadata[0].anzahl_hoerer)).toBe(33);
			expect(String(metadata[0].opal_link)).toBe(`https://example.org/veranstaltung/${stamp}`);
			expect(String(metadata[0].abgabe_pruefungsleistungen)).toContain('2099-11-01');
			expect(String(metadata[0].wunsch)).toContain(`E2E Raumwunsch ${stamp}`);
			expect(String(metadata[0].hinweis)).toContain(`E2E Hinweis ${stamp}`);
			expect(String(metadata[0].videolink)).toContain(`https://example.org/video/${stamp}`);

			const pruefungRows = await dbQuery(`SELECT pruefungsnummer_id FROM pruefung WHERE veranstaltung_id = ${eventId} ORDER BY pruefungsnummer_id`);
			expect(pruefungRows.map((r) => Number(r.pruefungsnummer_id)), 'Gespeicherte Prüfungsleistungen weichen von der Auswahl ab').toEqual(selectedPnIds);
			if (roomNumber) {
				const termine = await dbQuery(`SELECT start, end FROM einzelne_termine WHERE veranstaltung_id = ${eventId}`);
				expect(termine.length, 'Einzeltermin wurde nicht gespeichert').toBe(1);
				expect(String(termine[0].start)).toContain('2099-10-02 10:00:00');
				expect(String(termine[0].end)).toContain('2099-10-02 12:00:00');
			}

			const reloaded = await page.goto(detailUrl, { waitUntil: 'domcontentloaded' });
			await assertNoPhpFailure(page, reloaded, { allowAlerts: true });
			for (const pnId of selectedPnIds) {
				expect(await page.locator(`input[name="pruefungsnummer[]"][value="${pnId}"]`).first().isChecked(), `Prüfungsleistung ${pnId} ist nach Reload nicht angehakt`).toBe(true);
			}
			expect(await page.locator('input[name="anzahl_hoerer"]').first().inputValue()).toBe('33');
			expect(await page.locator('select[name="tag"]').first().inputValue()).toBe('Di');

			const apiResp = await page.context().request.get(`api.php?auth_code=${encodeURIComponent(meta.fake.apiCode)}&veranstaltung_details=${eventId}`);
			expect(apiResp.status()).toBeLessThan(500);
			const apiBody = await apiResp.text();
			expect(apiBody).not.toMatch(BAD);
			const api = JSON.parse(apiBody);
			const apiPns = api.pruefungsnummern;
			const apiPnList = Array.isArray(apiPns) ? apiPns : (apiPns && typeof apiPns === 'object' ? Object.values(apiPns) : []);
			const apiPnIds = apiPnList.map((p) => Number(p.id)).sort((a, b) => a - b);
			expect(apiPnIds, 'API-Details enthalten die gewählten Prüfungsleistungen nicht').toEqual(selectedPnIds);

			await gotoAdminPage(page, 'veranstaltungen.php');
			const listRow = page.locator(`tr:has(input[name="id"][value="${eventId}"])`).first();
			expect(await listRow.count(), 'Neue Veranstaltung nicht in der Verwaltungsliste').toBeGreaterThan(0);
			await Promise.all([
				page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
				listRow.locator('input[type="submit"][name="delete"]').click()
			]);
			await page.waitForLoadState('domcontentloaded').catch(() => {});
			await assertNoPhpFailure(page, null, { allowAlerts: true });
			await confirmDeletionIfNeeded(page);
			await assertNoPhpFailure(page);
			expect((await dbQuery(`SELECT id FROM veranstaltung WHERE id = ${eventId}`)).length, 'Veranstaltung wurde nicht gelöscht').toBe(0);
			expect((await dbQuery(`SELECT id FROM pruefung WHERE veranstaltung_id = ${eventId}`)).length, 'Prüfungsleistungen der gelöschten Veranstaltung sind nicht kaskadiert').toBe(0);
			expect((await dbQuery(`SELECT veranstaltung_id FROM veranstaltung_metadaten WHERE veranstaltung_id = ${eventId}`)).length, 'Metadaten der gelöschten Veranstaltung fehlen nicht kaskadiert').toBe(0);
			if (roomNumber) {
				expect((await dbQuery(`SELECT veranstaltung_id FROM einzelne_termine WHERE veranstaltung_id = ${eventId}`)).length, 'Einzeltermine wurden nicht kaskadiert').toBe(0);
			}
			eventId = null;
		} finally {
			await cleanup();
		}
	});
});
