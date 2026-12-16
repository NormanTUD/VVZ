const { test, expect } = require('../../fixtures');
const { meta, byFile, assertNoPhpFailure, dbQuery, dbLookup, hasControlValue } = require('../../helpers');

const baseURL = process.env.E2E_BASE_URL || meta.baseURL || 'http://127.0.0.1/v/fakeuni/';

function sqlStr(value) {
	return "'" + String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
}

async function gotoAdmin(page, file) {
	const id = typeof file === 'number' ? file : byFile[file];
	expect(id, `Admin-Seite ${file} fehlt`).toBeTruthy();
	const resp = await page.goto(`admin?page=${id}`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
	await assertNoPhpFailure(page, resp);
	return id;
}

async function saveRow(page, row, fieldName, value) {
	const input = row.locator(`[name="${fieldName}"]`).first();
	await input.waitFor({ state: 'visible', timeout: 10000 });
	if ((await input.evaluate((el) => el.tagName.toLowerCase())) === 'select') {
		await input.selectOption(String(value));
	} else {
		await input.fill(String(value));
	}
	const submit = row.locator('input[type="submit"][value="Speichern"]').first();
	await Promise.all([
		page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
		submit.click()
	]);
	await page.waitForLoadState('domcontentloaded').catch(() => {});
	await assertNoPhpFailure(page);
}

test.describe('Admin-Änderungen: Propagierung auf alle Ansichten und Kaskaden-Löschung', () => {
	test('Gebäude-, Dozenten- und Modul-Umbenennung erscheint konsistent in Admin, öffentlich, Suche, API und Stundenplan', async ({ browser, page }) => {
		test.setTimeout(900000);
		const ev = (await dbLookup('veranstaltung', { id: meta.fake.veranstaltungId }))[0];
		expect(ev, 'Seed-Veranstaltung fehlt').toBeTruthy();
		const gebRows = await dbQuery(`SELECT g.id, g.name, g.abkuerzung FROM gebaeude g LEFT JOIN raum r ON r.gebaeude_id = g.id WHERE g.id = ${Number(ev.gebaeude_id || 0)} OR r.id = ${Number(ev.raum_id || 0)} LIMIT 1`);
		const geb = gebRows[0] || (await dbQuery('SELECT id, name, abkuerzung FROM gebaeude ORDER BY id LIMIT 1'))[0];
		const dozent = ev.dozent_id ? (await dbLookup('dozent', { id: ev.dozent_id }))[0] : null;
		const modul = (await dbLookup('modul', { id: meta.fake.modulId }))[0] || (await dbQuery('SELECT * FROM modul ORDER BY id LIMIT 1'))[0];
		expect(geb && dozent && modul, 'Seed-Daten für Propagierungstest fehlen').toBeTruthy();
		const stamp = Date.now().toString(36);
		const ctx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
		const restore = [];
		const publicReq = ctx.request;
		try {
			// 1) Gebäude umbenennen
			const newGebName = `${geb.name} EDIT ${stamp}`;
			restore.push({ table: 'gebaeude', col: 'name', id: geb.id, value: geb.name });
			await gotoAdmin(page, 'gebaeude.php');
			const gebRow = page.locator('tr').filter({ has: page.locator(`input[name="gebaeude_name"][value="${geb.name}"]`) }).first();
			expect(await gebRow.count(), 'Gebäude-Editzeile fehlt').toBeGreaterThan(0);
			await saveRow(page, gebRow, 'gebaeude_name', newGebName);
			expect(await hasControlValue(page, newGebName), 'Admin zeigt neuen Gebäudenamen nicht').toBe(true);

			let detail = await page.goto(`startseite?veranstaltung=${Number(ev.id)}`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
			await assertNoPhpFailure(page, detail);
			expect(await page.locator('body').innerText(), 'Stundenplan zeigt neuen Gebäudenamen nicht').toContain(newGebName);
			const search = await publicReq.get(`search.php?term=${encodeURIComponent(newGebName)}`);
			expect(await search.text(), 'Suche findet umbenanntes Gebäude nicht').toContain(newGebName);
			const apiGeb = await publicReq.get(`api.php?auth_code=${encodeURIComponent(meta.fake.apiCode)}&gebaeude_liste=1`);
			expect(await apiGeb.text(), 'API findet umbenanntes Gebäude nicht').toContain(newGebName);

			// 2) Dozent umbenennen
			const newLast = `${dozent.last_name}${stamp}`;
			restore.push({ table: 'dozent', col: 'last_name', id: dozent.id, value: dozent.last_name });
			await gotoAdmin(page, 'dozenten.php');
			const dozRow = page.locator('tr').filter({ has: page.locator(`input[name="dozent_last_name"][value="${dozent.last_name}"]`) }).first();
			expect(await dozRow.count(), 'Dozenten-Editzeile fehlt').toBeGreaterThan(0);
			await saveRow(page, dozRow, 'dozent_last_name', newLast);
			expect(await hasControlValue(page, newLast), 'Admin zeigt neuen Dozentennamen nicht').toBe(true);
			detail = await page.goto(`startseite?veranstaltung=${Number(ev.id)}`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
			await assertNoPhpFailure(page, detail);
			expect(await page.locator('body').innerText(), 'Stundenplan zeigt neuen Dozentennamen nicht').toContain(newLast);
			const apiDetails = await publicReq.get(`api.php?auth_code=${encodeURIComponent(meta.fake.apiCode)}&veranstaltung_details=${Number(ev.id)}`);
			expect(await apiDetails.text(), 'API-Details zeigen neuen Dozentennamen nicht').toContain(newLast);
			const searchDoz = await page.context().request.get(`search.php?term=${encodeURIComponent(newLast)}`);
			expect(await searchDoz.text(), 'Admin-Suche findet umbenannten Dozenten nicht').toContain(newLast);

			// 3) Modul umbenennen
			const newModName = `${modul.name} EDIT ${stamp}`;
			restore.push({ table: 'modul', col: 'name', id: modul.id, value: modul.name });
			await gotoAdmin(page, 'modul.php');
			const modRow = page.locator('tr').filter({ has: page.locator(`input[name="module"][value="${modul.name}"]`) }).first();
			expect(await modRow.count(), 'Modul-Editzeile fehlt').toBeGreaterThan(0);
			await saveRow(page, modRow, 'module', newModName);
			expect(await hasControlValue(page, newModName), 'Admin zeigt neuen Modulnamen nicht').toBe(true);
			const apiMod = await publicReq.get(`api.php?auth_code=${encodeURIComponent(meta.fake.apiCode)}&modul_liste=1`);
			expect(await apiMod.text(), 'API modul_liste zeigt neuen Modulnamen nicht').toContain(newModName);
			const pnPage = await page.goto(`startseite?studiengang=${meta.fake.studiengangId}&semester=${meta.fake.semesterId}&show_pruefungen=1`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
			await assertNoPhpFailure(page, pnPage);
			expect(await page.locator('body').innerText(), 'Öffentliche Studiengangs-Prüfungsliste zeigt neuen Modulnamen nicht').toContain(newModName);
		} finally {
			for (const r of restore.reverse()) {
				try { await dbQuery(`UPDATE \`${r.table}\` SET \`${r.col}\` = ${sqlStr(r.value)} WHERE \`id\` = ${Number(r.id)}`); } catch (e) {}
			}
			await ctx.close();
		}
	});

	test('Kaskaden-Löschung: Studiengang löschen entfernt abhängige Module/Prüfungsnummern/Prüfungen ohne Waisen', async ({ page }) => {
		test.setTimeout(600000);
		const stamp = Date.now().toString(36);
		const stgName = `E2E Cascade Stg ${stamp}`;
		const modName = `E2E Cascade Modul ${stamp}`;
		const pnCode = `E2E-CAS-${stamp}`.slice(0, 40);
		const eventName = `E2E Cascade Event ${stamp}`;
		const instId = meta.fake.instituteId;
		const semId = meta.fake.semesterId;
		const ids = { stg: null, modul: null, pn: null, event: null };
		try {
			const pnTemplate = (await dbQuery('SELECT * FROM pruefungsnummer ORDER BY id LIMIT 1'))[0];
			const evTemplate = (await dbQuery('SELECT * FROM veranstaltung ORDER BY id LIMIT 1'))[0];
			expect(pnTemplate && evTemplate, 'Vorlagen für Kaskadentest fehlen').toBeTruthy();
			await dbQuery(`INSERT INTO studiengang (name, institut_id, studienordnung, order_key) VALUES (${sqlStr(stgName)}, ${Number(instId)}, '', 900)`);
			const stgRows = await dbLookup('studiengang', { name: stgName });
			expect(stgRows.length).toBe(1);
			ids.stg = Number(stgRows[0].id);

			await dbQuery(`INSERT INTO modul (name, studiengang_id, beschreibung, abkuerzung) VALUES (${sqlStr(modName)}, ${Number(ids.stg)}, 'Cascade', ${sqlStr('C' + stamp.slice(-6))})`);
			const modRows = await dbLookup('modul', { name: modName });
			expect(modRows.length).toBe(1);
			ids.modul = Number(modRows[0].id);
			try { await dbQuery(`INSERT INTO modul_nach_semester (modul_id, semester) VALUES (${Number(ids.modul)}, 1)`); } catch (e) {}

			await dbQuery(`INSERT INTO pruefungsnummer (pruefungsnummer, modul_id, pruefungstyp_id, bereich_id, pruefungsnummer_fach_id, modulbezeichnung, zeitraum_id) VALUES (${sqlStr(pnCode)}, ${Number(ids.modul)}, ${Number(pnTemplate.pruefungstyp_id)}, ${Number(pnTemplate.bereich_id)}, ${Number(pnTemplate.pruefungsnummer_fach_id)}, ${sqlStr(modName)}, ${Number(pnTemplate.zeitraum_id)})`);
			const pnRows = await dbLookup('pruefungsnummer', { pruefungsnummer: pnCode });
			expect(pnRows.length).toBe(1);
			ids.pn = Number(pnRows[0].id);

			await dbQuery(`INSERT INTO veranstaltung (veranstaltungstyp_id, name, dozent_id, gebaeudewunsch_id, raumwunsch_id, institut_id, raum_id, gebaeude_id, semester_id) SELECT veranstaltungstyp_id, ${sqlStr(eventName)}, dozent_id, gebaeudewunsch_id, raumwunsch_id, ${Number(instId)}, raum_id, gebaeude_id, ${Number(semId)} FROM veranstaltung WHERE id = ${Number(evTemplate.id)}`);
			const evRows = await dbLookup('veranstaltung', { name: eventName });
			expect(evRows.length).toBe(1);
			ids.event = Number(evRows[0].id);
			await dbQuery(`INSERT INTO pruefung (veranstaltung_id, pruefungsnummer_id, date, raum_id) VALUES (${Number(ids.event)}, ${Number(ids.pn)}, '2099-06-01', ${Number(evTemplate.raum_id || 0)})`);

			await gotoAdmin(page, 'studiengang.php');
			const row = page.locator(`tr:has(input[name="id"][value="${Number(ids.stg)}"])`).first();
			expect(await row.count(), 'Angelegter Studiengang erscheint nicht in Admin-Tabelle').toBeGreaterThan(0);
			const del = row.locator('input[type="submit"][name="delete"], input[type="submit"][value="Löschen"]').first();
			await Promise.all([
				page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
				del.click()
			]);
			await page.waitForLoadState('domcontentloaded').catch(() => {});
			await assertNoPhpFailure(page, null, { allowAlerts: true });
			const sure = page.locator('input[type="submit"][value="Ja, ich bin mir sicher!"], input[type="submit"][name="delete_for_sure"]').first();
			if (await sure.count()) {
				await Promise.all([
					page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
					sure.click()
				]);
				await page.waitForLoadState('domcontentloaded').catch(() => {});
				await assertNoPhpFailure(page, null, { allowAlerts: true });
			}
			expect((await dbLookup('studiengang', { id: ids.stg })).length, 'Studiengang wurde nicht gelöscht').toBe(0);
			expect((await dbLookup('modul', { id: ids.modul })).length, 'Modul des gelöschten Studiengangs ist Waise').toBe(0);
			expect((await dbLookup('pruefungsnummer', { id: ids.pn })).length, 'Prüfungsnummer der gelöschten Kette ist Waise').toBe(0);
			expect((await dbLookup('pruefung', { pruefungsnummer_id: ids.pn })).length, 'Prüfung der gelöschten Kette ist Waise').toBe(0);
		} finally {
			try { if (ids.pn) await dbQuery(`DELETE FROM pruefung WHERE pruefungsnummer_id = ${Number(ids.pn)}`); } catch (e) {}
			try { if (ids.event) await dbQuery(`DELETE FROM veranstaltung_metadaten WHERE veranstaltung_id = ${Number(ids.event)}`); } catch (e) {}
			try { if (ids.event) await dbQuery(`DELETE FROM veranstaltung WHERE id = ${Number(ids.event)}`); } catch (e) {}
			try { if (ids.pn) await dbQuery(`DELETE FROM pruefungsnummer WHERE id = ${Number(ids.pn)}`); } catch (e) {}
			try { if (ids.modul) await dbQuery(`DELETE FROM modul_nach_semester WHERE modul_id = ${Number(ids.modul)}`); } catch (e) {}
			try { if (ids.modul) await dbQuery(`DELETE FROM modul WHERE id = ${Number(ids.modul)}`); } catch (e) {}
			try { if (ids.stg) await dbQuery(`DELETE FROM studiengang WHERE id = ${Number(ids.stg)}`); } catch (e) {}
		}
	});
});
