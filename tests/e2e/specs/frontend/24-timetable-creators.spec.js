const { test, expect } = require('../../fixtures');
const { meta, assertNoPhpFailure, dbQuery, dbLookup } = require('../../helpers');

const baseURL = process.env.E2E_BASE_URL || meta.baseURL || 'http://127.0.0.1/v/fakeuni/';

function sqlStr(value) {
	return "'" + String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
}

async function calendarIds(page) {
	return page.evaluate(() => {
		const ids = new Set();
		const add = (value) => {
			for (const part of String(value || '').split(/[,\s]+/)) {
				if (/^\d+$/.test(part) && Number(part) > 0) ids.add(Number(part));
			}
		};
		for (const a of document.querySelectorAll('a[href*="ical.php"]')) {
			try {
				const u = new URL(a.getAttribute('href'), location.href);
				for (const [k, v] of u.searchParams.entries()) {
					if (/^veranstaltung(?:\[\])?$/.test(k)) add(v);
				}
			} catch (e) {}
		}
		for (const el of document.querySelectorAll('[data-mein-tag-ids]')) add(el.getAttribute('data-mein-tag-ids'));
		return Array.from(ids).sort((a, b) => a - b);
	});
}

async function submitAndWait(page, locator, timeout = 20000) {
	const nav = page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout }).catch(() => null);
	await locator.click();
	await nav;
	await page.waitForLoadState('domcontentloaded').catch(() => {});
}

test.describe('Stundenplanersteller: alle Modi, Überlappungen, Kohärenz und Cookies', () => {
	test.use({ storageState: { cookies: [], origins: [] } });

	test('jede Veranstaltung im direkten Stundenplan: Daten korrekt, Kalender-IDs kohärent, auch ohne Termin sichtbar', async ({ page }) => {
		test.setTimeout(600000);
		const events = await dbQuery('SELECT * FROM veranstaltung ORDER BY id');
		for (const ev of events) {
			const metaRows = await dbQuery(`SELECT * FROM veranstaltung_metadaten WHERE veranstaltung_id = ${Number(ev.id)} LIMIT 1`);
			const md = metaRows[0] || null;
			const resp = await page.goto(`startseite?veranstaltung=${Number(ev.id)}`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
			await assertNoPhpFailure(page, resp);
			const text = await page.locator('body').innerText();
			expect(text, `Direkter Stundenplan zeigt Veranstaltung #${ev.id} "${ev.name}" nicht`).toContain(String(ev.name));
			if (ev.dozent_id) {
				const d = (await dbLookup('dozent', { id: ev.dozent_id }))[0];
				if (d && d.last_name) expect(text, `Dozent "${d.last_name}" fehlt im Stundenplan #${ev.id}`).toContain(String(d.last_name));
			}
			if (ev.veranstaltungstyp_id) {
				const vt = (await dbLookup('veranstaltungstyp', { id: ev.veranstaltungstyp_id }))[0];
				if (vt && vt.name) expect(text, `Veranstaltungstyp "${vt.name}" fehlt im Stundenplan #${ev.id}`).toContain(String(vt.name));
			}
			if (!md || !md.wochentag || !md.stunde) {
				expect(text, `Event ohne Termin #${ev.id} fehlt im Abschnitt "Veranstaltungen ohne Termin"`).toMatch(/Veranstaltungen ohne Termin/i);
			}
			const ids = await calendarIds(page);
			expect(ids, `Kalender-IDs im Stundenplan #${ev.id} passen nicht (erwartet ${ev.id})`).toContain(Number(ev.id));
			for (const id of ids) expect(Number(id), `Fremde Event-ID ${id} im Stundenplan #${ev.id}`).toBe(Number(ev.id));
			const icalLinks = await page.locator('a[href*="ical.php"]').evaluateAll((els) => els.map((a) => a.getAttribute('href')).filter(Boolean));
			if (icalLinks.length) {
				const ics = await page.context().request.get(icalLinks.find((h) => /veranstaltung/.test(h)));
				expect(ics.status(), `ICS-Link für Event #${ev.id}`).toBeLessThan(500);
				const body = await ics.text();
				expect(body).toContain('BEGIN:VCALENDAR');
				expect(body, `Event "${ev.name}" fehlt im ICS des Stundenplans`).toContain(String(ev.name));
			}
		}
	});

	test('mehrere überlappende Veranstaltungen: Kollisionen, Wochenlogik, gemeinsame IDs in Stundenplan/ICS/Cookies', async ({ page }) => {
		test.setTimeout(600000);
		const stamp = Date.now().toString(36);
		const baseEvent = (await dbQuery('SELECT * FROM veranstaltung WHERE id = ' + Number(meta.fake.veranstaltungId) + ' LIMIT 1'))[0];
		expect(baseEvent, 'Seed-Veranstaltung für Overlap-Test fehlt').toBeTruthy();
		const baseMeta = (await dbQuery(`SELECT * FROM veranstaltung_metadaten WHERE veranstaltung_id = ${Number(baseEvent.id)} LIMIT 1`))[0];
		const slotTag = baseMeta && baseMeta.wochentag ? baseMeta.wochentag : 'Mo';
		const slotHour = baseMeta && baseMeta.stunde ? baseMeta.stunde : '1';
		const tempNames = [`E2E Overlap A ${stamp}`, `E2E Overlap B ${stamp}`, `E2E Overlap G ${stamp}`, `E2E Overlap U ${stamp}`];
		const tempIds = [];
		try {
			const rowsToCreate = [
				{ name: tempNames[0], woche: 'jede Woche' },
				{ name: tempNames[1], woche: 'jede Woche' },
				{ name: tempNames[2], woche: 'gerade Woche' },
				{ name: tempNames[3], woche: 'ungerade Woche' }
			];
			for (const r of rowsToCreate) {
				await dbQuery(`INSERT INTO veranstaltung (veranstaltungstyp_id,name,dozent_id,gebaeudewunsch_id,raumwunsch_id,institut_id,raum_id,gebaeude_id,semester_id)
					SELECT veranstaltungstyp_id, ${sqlStr(r.name)}, dozent_id, gebaeudewunsch_id, raumwunsch_id, institut_id, raum_id, gebaeude_id, semester_id
					FROM veranstaltung WHERE id = ${Number(baseEvent.id)}`);
				const created = await dbLookup('veranstaltung', { name: r.name });
				expect(created.length, `Temporäres Event "${r.name}" nicht angelegt`).toBe(1);
				const id = Number(created[0].id);
				tempIds.push(id);
				await dbQuery(`INSERT INTO veranstaltung_metadaten (veranstaltung_id,wochentag,stunde,woche,erster_termin,anzahl_hoerer,wunsch,hinweis,opal_link,abgabe_pruefungsleistungen,fester_bbb_raum,videolink)
					VALUES (${id}, ${sqlStr(slotTag)}, ${sqlStr(slotHour)}, ${sqlStr(r.woche)}, '2099-08-01', 20, 'E2E', 'E2E', '', '2099-09-01', 0, '')`);
			}
			const [a, b, g, u] = tempIds;
			const resp = await page.goto(`startseite?veranstaltung[]=${Number(baseEvent.id)}&veranstaltung[]=${a}&veranstaltung[]=${b}`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
			await assertNoPhpFailure(page, resp);
			const text = await page.locator('body').innerText();
			expect(text, 'Basis-Event fehlt im überlappenden Stundenplan').toContain(String(baseEvent.name));
			expect(text, 'Overlap A fehlt').toContain(tempNames[0]);
			expect(text, 'Overlap B fehlt').toContain(tempNames[1]);
			expect(text, 'Kollisionswarnung fehlt bei gleicher Zeit').toMatch(/kollidiert mit/i);
			const ids = await calendarIds(page);
			expect(ids, 'Kalender-IDs enthalten nicht alle überlappenden Events').toEqual([Number(baseEvent.id), a, b].sort((x, y) => x - y));

			// Gegenprobe: gerade/ungerade Woche dürfen nicht als Kollision gelten.
			const resp2 = await page.goto(`startseite?veranstaltung[]=${g}&veranstaltung[]=${u}`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
			await assertNoPhpFailure(page, resp2);
			const text2 = await page.locator('body').innerText();
			expect(text2).toContain(tempNames[2]);
			expect(text2).toContain(tempNames[3]);
			expect(text2, 'Gerade/ungerade Woche werden fälschlich als Kollision behandelt').not.toMatch(/kollidiert mit/i);
			expect(await calendarIds(page)).toEqual([g, u].sort((x, y) => x - y));

			// ICS des überlappenden Plans enthält alle Namen und keine fremden Events.
			const icsHref = await page.locator('a[href*="ical.php"]').first().getAttribute('href');
			const ics = await page.context().request.get(`ical.php?veranstaltung[]=${g}&veranstaltung[]=${u}`);
			expect(ics.status()).toBeLessThan(500);
			const icsBody = await ics.text();
			expect(icsBody).toContain(tempNames[2]);
			expect(icsBody).toContain(tempNames[3]);
			expect(icsBody, 'ICS enthält unerwartete Veranstaltung').not.toContain(tempNames[0]);
			expect(icsHref, 'ICS-Link im Stundenplan fehlt').toBeTruthy();
		} finally {
			for (const id of tempIds) {
				try { await dbQuery(`DELETE FROM veranstaltung_metadaten WHERE veranstaltung_id = ${Number(id)}`); } catch (e) {}
				try { await dbQuery(`DELETE FROM pruefung WHERE veranstaltung_id = ${Number(id)}`); } catch (e) {}
				try { await dbQuery(`DELETE FROM veranstaltung WHERE id = ${Number(id)}`); } catch (e) {}
			}
		}
	});

	test('Studiengang-Stundenplanersteller: kompletter Klickpfad, Modul-/Event-Kohärenz und leere Studiengänge', async ({ page }) => {
		test.setTimeout(900000);
		const stgRows = await dbQuery('SELECT DISTINCT studiengang_id FROM view_modul_semester WHERE semester IS NOT NULL AND modul_id IS NOT NULL ORDER BY studiengang_id');
		expect(stgRows.length, 'Keine Studiengänge mit Modul-Semester-Daten für Stundenplanersteller').toBeGreaterThan(0);
		for (const row of stgRows) {
			const stgId = Number(row.studiengang_id);
			const stg = (await dbLookup('studiengang', { id: stgId }))[0];
			const maxRows = await dbQuery(`SELECT MAX(semester) AS max_sem FROM view_modul_semester WHERE studiengang_id = ${stgId}`);
			const sem = maxRows[0] && maxRows[0].max_sem ? Number(maxRows[0].max_sem) : 1;
			const modules = await dbQuery(`SELECT name, modul_id FROM view_modul_semester WHERE studiengang_id = ${stgId} AND semester = ${sem} ORDER BY modul_id`);
			expect(modules.length, `Studiengang ${stg.name} hat keine Module im Semester ${sem}`).toBeGreaterThan(0);

			let resp = await page.goto('startseite?create_stundenplan=1', { waitUntil: 'domcontentloaded', failOnStatusCode: false });
			await assertNoPhpFailure(page, resp);
			const link = page.locator(`a[href*="create_stundenplan=1"][href*="studiengang=${stgId}"]`).first();
			expect(await link.count(), `Stundenplan-Link für Studiengang "${stg.name}" fehlt auf create_stundenplan=1`).toBeGreaterThan(0);
			await submitAndWait(page, link);
			await assertNoPhpFailure(page);
			const semSelect = page.locator('select[name="chosen_semester"]').first();
			expect(await semSelect.count(), `Semester-Auswahl für "${stg.name}" fehlt`).toBeGreaterThan(0);
			expect(await semSelect.locator('option').evaluateAll((os) => os.map((o) => o.value)), `Semester ${sem} fehlt in Auswahl`).toContain(String(sem));
			await semSelect.selectOption(String(sem));
			const semForm = page.locator('form:has(select[name="chosen_semester"])').first();
			await submitAndWait(page, semForm.locator('input[type="submit"][value="Weiter"], input[type="submit"]').first());
			await assertNoPhpFailure(page);
			let bodyText = await page.locator('body').innerText();
			for (const m of modules) expect(bodyText, `Modul "${m.name}" fehlt im Studiengang-Stundenplanersteller`).toContain(String(m.name));

			// Nächster Schritt: Veranstaltungsauswahl anzeigen.
			const showEventsBtn = page.locator('input[type="submit"][value="Veranstaltungsauswahl anzeigen"]').first();
			expect(await showEventsBtn.count(), `Button "Veranstaltungsauswahl anzeigen" fehlt für ${stg.name}`).toBeGreaterThan(0);
			await submitAndWait(page, showEventsBtn);
			await assertNoPhpFailure(page);
			bodyText = await page.locator('body').innerText();
			const modIds = modules.map((m) => Number(m.modul_id));
			const expectedEvents = await dbQuery(`
				SELECT DISTINCT v.id, v.name FROM view_veranstaltung_nach_modul vm
				JOIN veranstaltung v ON v.id = vm.veranstaltung_id
				WHERE vm.modul_id IN (${modIds.join(',')}) AND v.semester_id = ${Number(meta.fake.semesterId)}
			`);
			for (const ev of expectedEvents) {
				expect(bodyText, `Erwartete Veranstaltung "${ev.name}" fehlt in der Studiengang-Veranstaltungsauswahl`).toContain(String(ev.name));
				const cb = page.locator(`input[type="checkbox"][name="veranstaltung[]"][value="${Number(ev.id)}"]`).first();
				if (await cb.count()) {
					if (!(await cb.isChecked().catch(() => true))) await cb.check();
				}
			}
			const submitPlan = page.locator('input[type="submit"][value*="Stundenplan erstellen"], input[type="submit"][value*="Stundenplan"]').first();
			expect(await submitPlan.count(), `Button zum Erstellen des Studiengang-Stundenplans fehlt (${stg.name})`).toBeGreaterThan(0);
			await submitAndWait(page, submitPlan);
			await assertNoPhpFailure(page);
			const planText = await page.locator('body').innerText();
			const selectedIds = [];
			for (const ev of expectedEvents) if (planText.includes(String(ev.name))) selectedIds.push(Number(ev.id));
			expect(selectedIds.length, `Keine erwartete Veranstaltung im erzeugten Stundenplan für ${stg.name}`).toBeGreaterThan(0);
			const ids = await calendarIds(page);
			for (const id of selectedIds) expect(ids, `Kalender-ID ${id} fehlt im Studiengang-Stundenplan`).toContain(id);
		}

		// Leerer Studiengang ohne Modul-Semester-Daten muss sinnvoll reagieren.
		const emptyStg = (await dbQuery(`
			SELECT s.id, s.name FROM studiengang s
			WHERE NOT EXISTS (SELECT 1 FROM view_modul_semester ms WHERE ms.studiengang_id = s.id)
			ORDER BY s.id LIMIT 1
		`))[0];
		expect(emptyStg, 'Kein leerer Studiengang für Stundenplanersteller-Test vorhanden').toBeTruthy();
		const resp = await page.goto(`startseite?create_stundenplan=1&studiengang=${Number(emptyStg.id)}`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
		await assertNoPhpFailure(page, resp);
		const emptyText = await page.locator('body').innerText();
		expect(emptyText.length, 'Leerer Studiengang im Stundenplanersteller ist leer').toBeGreaterThan(50);
		expect(emptyText, 'Leerer Studiengang zeigt keine sinnvolle Meldung').toMatch(/keine Informationen|keine Daten|keine Veranstaltungen|keine Module/i);
	});

	test('Dozenten-Stundenplaner, Cookie-/Mein-Tag-Kohärenz und kaputte Cookies', async ({ page, context }) => {
		test.setTimeout(900000);
		const sem = Number(meta.fake.semesterId);
		const dozenten = await dbQuery('SELECT id, first_name, last_name FROM dozent ORDER BY id');
		for (const d of dozenten) {
			await context.clearCookies();
			const resp = await page.goto(`startseite?create_stundenplan=1&semester=${sem}&dozent[]=${Number(d.id)}`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
			await assertNoPhpFailure(page, resp);
			const expected = await dbQuery(`SELECT id, name FROM veranstaltung WHERE dozent_id = ${Number(d.id)} AND semester_id = ${sem} ORDER BY id`);
			const text = await page.locator('body').innerText();
			if (expected.length) {
				for (const ev of expected) expect(text, `Dozenten-Stundenplan für ${d.first_name} ${d.last_name} zeigt "${ev.name}" nicht`).toContain(String(ev.name));
				const ids = await calendarIds(page);
				for (const ev of expected) expect(ids, `Event-ID ${ev.id} fehlt im Dozenten-Stundenplan`).toContain(Number(ev.id));
			} else {
				expect(text, `Dozent ${d.first_name} ${d.last_name} ohne Events zeigt keine sinnvolle Meldung`).toMatch(/keine Veranstaltungen|keine.*gefunden|keine Daten/i);
				expect(text, `Dozent ${d.first_name} ${d.last_name} ohne Events zeigt Fehlermeldung statt Leerhinweis`).not.toMatch(/Es ist ein Fehler aufgetreten/i);
			}
		}

		// Auswahl über Klick + Cookie/Mein Tag.
		await context.clearCookies();
		const event = (await dbQuery('SELECT * FROM veranstaltung WHERE id = ' + Number(meta.fake.veranstaltungId) + ' LIMIT 1'))[0];
		const filterUrl = `startseite?studiengang=${encodeURIComponent(meta.fake.studiengangId)}&semester=${sem}&institut=${encodeURIComponent(event.institut_id || meta.fake.instituteId)}&vltitel=${encodeURIComponent(event.name)}`;
		let resp = await page.goto(filterUrl, { waitUntil: 'domcontentloaded' });
		await assertNoPhpFailure(page, resp);
		const cb = page.locator(`input[type="checkbox"][name="veranstaltung[]"][value="${Number(event.id)}"]`).first();
		expect(await cb.count(), 'Veranstaltungs-Checkbox fehlt in der Filterliste').toBeGreaterThan(0);
		await cb.check();
		const submit = page.locator('input[type="submit"][value*="Stundenplan erstellen"]').first();
		expect(await submit.count()).toBeGreaterThan(0);
		const cookiesBefore = await context.cookies();
		const downloadOrNav = page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null);
		await submit.click();
		await downloadOrNav;
		await page.waitForLoadState('domcontentloaded').catch(() => {});
		await assertNoPhpFailure(page);
		expect(await page.locator('body').innerText(), 'Stundenplan nach Klick enthält Event nicht').toContain(String(event.name));
		const cookie = (await context.cookies()).find((c) => c.name === 'additiver_stundenplan');
		expect(cookie, 'Mein-Tag-/Stundenplan-Cookie wurde nicht gesetzt').toBeTruthy();
		expect(String(cookie.value)).toMatch(new RegExp(`(?:^|,)${Number(event.id)}(?:,|$)`));
		resp = await page.goto(filterUrl, { waitUntil: 'domcontentloaded' });
		await assertNoPhpFailure(page, resp);
		const cbAfter = page.locator(`input[type="checkbox"][name="veranstaltung[]"][value="${Number(event.id)}"]`).first();
		expect(await cbAfter.isChecked(), 'Gespeicherte Auswahl ist nach Reload nicht vorausgewählt').toBe(true);

		// Kaputte/andersartige Cookies dürfen keine Warnings/Fatals erzeugen.
		for (const bad of ['abc', '1%2C%2C2%2C', 'a%3A1%3A%7Bi%3A0%3Bs%3A1%3A%22x%22%3B%7D', '123456789012345678901234567890']) {
			await context.clearCookies();
			await context.addCookies([{ name: 'additiver_stundenplan', value: bad, url: baseURL }]);
			resp = await page.goto(`startseite?veranstaltung=${Number(event.id)}&generate_cookie_stundenplan=1`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
			await assertNoPhpFailure(page, resp);
			resp = await page.goto(`startseite?stundenplan_addieren=1&veranstaltung=${Number(event.id)}`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
			await assertNoPhpFailure(page, resp);
		}
	});
});
