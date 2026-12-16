const { test, expect } = require('../../fixtures');
const { meta, assertNoPhpFailure, dbQuery, dbLookup } = require('../../helpers');

function sqlStr(value) {
	return "'" + String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
}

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
			if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[studiengang] ${url} OK`);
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
		const popRows = await dbQuery('SELECT i.id FROM institut i JOIN veranstaltung v ON v.institut_id = i.id ORDER BY i.id LIMIT 1');
		const instituteId = popRows.length ? popRows[0].id : meta.fake.instituteId;
		const overviewUrl = `startseite?semester=${encodeURIComponent(meta.fake.semesterId)}&institut=${encodeURIComponent(instituteId)}`;
		await page.goto(overviewUrl, { waitUntil: 'domcontentloaded' });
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
		if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[studiengang] ${hrefs.length} Studiengangslinks von Startseite angeklickt/geladen`);
	});

	test('jeder Studiengang wird mit Modul, Prüfungsnummer, Veranstaltung und Prüfung befüllt und angezeigt; leere Studiengänge reagieren sinnvoll', async ({ page }) => {
		test.setTimeout(600000);
		const stamp = Date.now().toString(36);
		const sem = Number(meta.fake.semesterId);
		const eventTemplateRows = await dbQuery(`SELECT * FROM veranstaltung WHERE id = ${Number(meta.fake.veranstaltungId)} LIMIT 1`);
		const eventTemplate = eventTemplateRows[0];
		expect(eventTemplate, 'Referenz-Veranstaltung für Studiengangstests fehlt').toBeTruthy();
		const pnTemplateRows = await dbQuery(`SELECT * FROM pruefungsnummer WHERE id = ${Number(meta.fake.pnId)} LIMIT 1`);
		const pnTemplate = pnTemplateRows[0] || (await dbQuery('SELECT * FROM pruefungsnummer ORDER BY id LIMIT 1'))[0];
		expect(pnTemplate, 'Referenz-Prüfungsnummer für Studiengangstests fehlt').toBeTruthy();
		const inst = eventTemplate.institut_id;
		const allStg = await dbQuery('SELECT id, name FROM studiengang ORDER BY id');
		expect(allStg.length, 'Keine Studiengänge in der DB').toBeGreaterThan(0);

		const created = { modulIds: [], pnIds: [], eventIds: [], tempStgIds: [] };
		const cleanup = async () => {
			for (const id of created.eventIds) {
				try { await dbQuery(`DELETE FROM pruefung WHERE veranstaltung_id = ${Number(id)}`); } catch (e) {}
				try { await dbQuery(`DELETE FROM einzelne_termine WHERE veranstaltung_id = ${Number(id)}`); } catch (e) {}
				try { await dbQuery(`DELETE FROM veranstaltung_metadaten WHERE veranstaltung_id = ${Number(id)}`); } catch (e) {}
				try { await dbQuery(`DELETE FROM veranstaltung WHERE id = ${Number(id)}`); } catch (e) {}
			}
			for (const id of created.pnIds) try { await dbQuery(`DELETE FROM pruefung WHERE pruefungsnummer_id = ${Number(id)}`); } catch (e) {}
			for (const id of created.pnIds) try { await dbQuery(`DELETE FROM pruefungsnummer WHERE id = ${Number(id)}`); } catch (e) {}
			for (const id of created.modulIds) {
				try { await dbQuery(`DELETE FROM modul_nach_semester WHERE modul_id = ${Number(id)}`); } catch (e) {}
				try { await dbQuery(`DELETE FROM modul WHERE id = ${Number(id)}`); } catch (e) {}
			}
			for (const id of created.tempStgIds) try { await dbQuery(`DELETE FROM studiengang WHERE id = ${Number(id)}`); } catch (e) {}
		};
		try {
			for (const stg of allStg) {
				const suffix = `${stamp}_${stg.id}`;
				const modName = `E2E STG Modul ${suffix}`;
				const pnCode = `E2E-STG-${suffix}`.slice(0, 40);
				const eventName = `E2E STG Veranstaltung ${suffix}`;
				await dbQuery(`INSERT INTO modul (name,studiengang_id,beschreibung,abkuerzung) VALUES (${sqlStr(modName)}, ${Number(stg.id)}, ${sqlStr('E2E Modul für Studiengang ' + stg.name)}, ${sqlStr('S' + suffix.slice(-6))})`);
				const modRows = await dbLookup('modul', { name: modName });
				expect(modRows.length, `Modul für Studiengang ${stg.name} nicht angelegt`).toBe(1);
				const modId = Number(modRows[0].id);
				created.modulIds.push(modId);
				try { await dbQuery(`INSERT INTO modul_nach_semester (modul_id, semester) VALUES (${modId}, 1)`); } catch (e) {}

				await dbQuery(`INSERT INTO pruefungsnummer (pruefungsnummer,modul_id,pruefungstyp_id,bereich_id,pruefungsnummer_fach_id,modulbezeichnung,zeitraum_id) VALUES (${sqlStr(pnCode)}, ${modId}, ${Number(pnTemplate.pruefungstyp_id)}, ${Number(pnTemplate.bereich_id)}, ${Number(pnTemplate.pruefungsnummer_fach_id)}, ${sqlStr(modName)}, ${Number(pnTemplate.zeitraum_id)})`);
				const pnRows = await dbLookup('pruefungsnummer', { pruefungsnummer: pnCode });
				expect(pnRows.length, `Prüfungsnummer für Studiengang ${stg.name} nicht angelegt`).toBe(1);
				const pnId = Number(pnRows[0].id);
				created.pnIds.push(pnId);

				await dbQuery(`INSERT INTO veranstaltung (veranstaltungstyp_id,name,dozent_id,gebaeudewunsch_id,raumwunsch_id,institut_id,raum_id,semester_id) VALUES (${Number(eventTemplate.veranstaltungstyp_id)}, ${sqlStr(eventName)}, ${Number(eventTemplate.dozent_id)}, ${Number(eventTemplate.gebaeudewunsch_id)}, ${Number(eventTemplate.raumwunsch_id)}, ${Number(eventTemplate.institut_id)}, ${Number(eventTemplate.raum_id)}, ${sem})`);
				const evRows = await dbLookup('veranstaltung', { name: eventName });
				expect(evRows.length, `Veranstaltung für Studiengang ${stg.name} nicht angelegt`).toBe(1);
				const evId = Number(evRows[0].id);
				created.eventIds.push(evId);
				await dbQuery(`INSERT INTO veranstaltung_metadaten (veranstaltung_id,wochentag,stunde,woche,erster_termin,anzahl_hoerer,wunsch,hinweis,opal_link,abgabe_pruefungsleistungen,fester_bbb_raum,videolink) VALUES (${evId}, 'Di', '2', 'jede Woche', '2099-06-01', 25, 'E2E', 'E2E', '', '2099-07-01', 0, '')`);
				await dbQuery(`INSERT INTO pruefung (veranstaltung_id,pruefungsnummer_id,date,raum_id) VALUES (${evId}, ${pnId}, '2099-07-01', ${Number(eventTemplate.raum_id)})`);

				const base = `startseite?studiengang=${stg.id}&semester=${sem}&institut=${inst}`;
				const resp = await page.goto(base, { waitUntil: 'domcontentloaded' });
				await assertNoPhpFailure(page, resp);
				let text = await page.locator('body').innerText();
				expect(text, `Studiengang ${stg.name}: angelegte Veranstaltung nicht sichtbar`).toContain(eventName);

				const respPr = await page.goto(`${base}&show_pruefungen=1`, { waitUntil: 'domcontentloaded' });
				await assertNoPhpFailure(page, respPr);
				text = await page.locator('body').innerText();
				expect(text, `Studiengang ${stg.name}: angelegte Prüfungsnummer nicht sichtbar`).toContain(pnCode);

				const respPlan = await page.goto(`${base}&create_stundenplan=1&chosen_semester=${sem}`, { waitUntil: 'domcontentloaded' });
				await assertNoPhpFailure(page, respPlan);
				expect((await page.locator('body').innerText()).length, `Stundenplanseite für ${stg.name} ist leer`).toBeGreaterThan(80);
			}

			// Leerer Studiengang: bevorzugt Seed- Studiengang, sonst temporär anlegen.
			let emptyRows = [];
			if (meta.fake.emptyStudiengangId) {
				emptyRows = await dbQuery(`SELECT s.id, s.name FROM studiengang s WHERE s.id = ${Number(meta.fake.emptyStudiengangId)} AND NOT EXISTS (SELECT 1 FROM modul m WHERE m.studiengang_id = s.id) LIMIT 1`);
			}
			if (!emptyRows.length) {
				emptyRows = await dbQuery('SELECT s.id, s.name FROM studiengang s WHERE NOT EXISTS (SELECT 1 FROM modul m WHERE m.studiengang_id = s.id) AND NOT EXISTS (SELECT 1 FROM view_veranstaltung_nach_studiengang v WHERE v.studiengang_id = s.id) LIMIT 1');
			}
			if (!emptyRows.length) {
				const emptyName = `E2E Leer ${stamp}`;
				await dbQuery(`INSERT INTO studiengang (name,institut_id,studienordnung,order_key) VALUES (${sqlStr(emptyName)}, ${Number(eventTemplate.institut_id)}, '', 996)`);
				const createdEmpty = await dbLookup('studiengang', { name: emptyName });
				expect(createdEmpty.length, 'Temporärer leerer Studiengang nicht angelegt').toBe(1);
				created.tempStgIds.push(Number(createdEmpty[0].id));
				emptyRows = createdEmpty;
			}
			const empty = emptyRows[0];
			const emptyBase = `startseite?studiengang=${empty.id}&semester=${sem}&institut=${inst}`;
			let r = await page.goto(emptyBase, { waitUntil: 'domcontentloaded' });
			await assertNoPhpFailure(page, r);
			let t = await page.locator('body').innerText();
			expect(t.length, 'Leerer Studiengang: Seite ist leer').toBeGreaterThan(50);
			expect(t, 'Leerer Studiengang: keine sinnvolle Leer-Meldung').toMatch(/keine Veranstaltungen|keine.*gefunden|keinerlei|keine.*eingetragen|existieren noch keine|keine Module|keine Prüfung/i);

			r = await page.goto(`${emptyBase}&show_pruefungen=1`, { waitUntil: 'domcontentloaded' });
			await assertNoPhpFailure(page, r);
			t = await page.locator('body').innerText();
			expect(t, 'Leerer Studiengang: Prüfungsliste ohne sinnvolle Leer-Meldung').toMatch(/keine eingetragenen Prüfungen|keine.*Prüfung|keine.*gefunden/i);

			r = await page.goto(`${emptyBase}&create_stundenplan=1&chosen_semester=${sem}`, { waitUntil: 'domcontentloaded' });
			await assertNoPhpFailure(page, r);
			t = await page.locator('body').innerText();
			expect(t.length, 'Leerer Studiengang: Stundenplanseite ist leer').toBeGreaterThan(50);
			expect(t).not.toMatch(/Fatal error|Warning:|Undefined array key|SQL syntax/i);
		} finally {
			await cleanup();
		}
	});
});
