const { test, expect } = require('../../fixtures');
const { meta, assertNoPhpFailure, dbQuery, dbLookup } = require('../../helpers');

const baseURL = process.env.E2E_BASE_URL || meta.baseURL || 'http://127.0.0.1/v/fakeuni/';

function sqlStr(value) {
	return "'" + String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
}

test.describe('Einzelne Termine und Stundenplan-Kohärenz', () => {
	test.use({ storageState: { cookies: [], origins: [] } });

	test('einzelne_termine überschreiben die Wochenserie in ICS, bleiben im Stundenplan sichtbar und kollidieren korrekt', async ({ page, request }) => {
		test.setTimeout(300000);
		const stamp = Date.now().toString(36);
		const nameA = `E2E Einzeltermin A ${stamp}`;
		const nameB = `E2E Einzeltermin B ${stamp}`;
		const created = [];
		try {
			const template = (await dbQuery('SELECT * FROM veranstaltung ORDER BY id LIMIT 1'))[0];
			expect(template, 'Vorlagen-Event fehlt').toBeTruthy();
			for (const name of [nameA, nameB]) {
				await dbQuery(`INSERT INTO veranstaltung (veranstaltungstyp_id,name,dozent_id,gebaeudewunsch_id,raumwunsch_id,institut_id,raum_id,gebaeude_id,semester_id)
					SELECT veranstaltungstyp_id, ${sqlStr(name)}, dozent_id, gebaeudewunsch_id, raumwunsch_id, institut_id, raum_id, gebaeude_id, semester_id
					FROM veranstaltung WHERE id = ${Number(template.id)}`);
				const rows = await dbLookup('veranstaltung', { name });
				expect(rows.length, `Event "${name}" nicht angelegt`).toBe(1);
				const id = Number(rows[0].id);
				created.push(id);
				await dbQuery(`INSERT INTO veranstaltung_metadaten (veranstaltung_id,wochentag,stunde,woche,erster_termin,anzahl_hoerer,wunsch,hinweis,opal_link,abgabe_pruefungsleistungen,fester_bbb_raum,videolink)
					VALUES (${id}, 'Mo', '1', 'jede Woche', '2026-10-05', 20, 'E2E', 'E2E', '', NULL, 0, '')`);
				await dbQuery(`INSERT INTO einzelne_termine (veranstaltung_id, start, end, raum_id) VALUES (${id}, '2099-04-06 10:00:00', '2099-04-06 12:00:00', ${Number(template.raum_id || 0)})`);
				await dbQuery(`INSERT INTO einzelne_termine (veranstaltung_id, start, end, raum_id) VALUES (${id}, '2099-04-07 10:00:00', '2099-04-07 12:00:00', ${Number(template.raum_id || 0)})`);
			}
			const [idA, idB] = created;
			const icsResp = await request.get(`ical.php?veranstaltung=${idA}&exams=0`);
			expect(icsResp.status()).toBeLessThan(500);
			const ics = await icsResp.text();
			expect(ics).toContain('BEGIN:VCALENDAR');
			expect(ics, 'Einzeltermin A fehlt im ICS').toContain(nameA);
			expect(ics, 'Einzeltermin-Datum 06.04.2099 fehlt im ICS').toContain('20990406');
			expect(ics, 'Einzeltermin-Datum 07.04.2099 fehlt im ICS').toContain('20990407');
			expect((ics.match(/BEGIN:VEVENT/g) || []).length, 'Einzeltermine sollen die Wochenserie ersetzen (2 VEVENTs erwartet)').toBe(2);
			expect(ics, 'Wochenserie darf trotz Einzelterminen nicht zusätzlich erscheinen').not.toContain('20991005');

			const resp = await page.goto(`startseite?veranstaltung[]=${idA}&veranstaltung[]=${idB}`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
			await assertNoPhpFailure(page, resp);
			const text = await page.locator('body').innerText();
			expect(text).toContain(nameA);
			expect(text).toContain(nameB);
			expect(await page.locator(`input[type="checkbox"][name="veranstaltung[]"][value="${idA}"]`).count()).toBe(0);
		} finally {
			for (const id of created) {
				try { await dbQuery(`DELETE FROM einzelne_termine WHERE veranstaltung_id = ${Number(id)}`); } catch (e) {}
				try { await dbQuery(`DELETE FROM veranstaltung_metadaten WHERE veranstaltung_id = ${Number(id)}`); } catch (e) {}
				try { await dbQuery(`DELETE FROM pruefung WHERE veranstaltung_id = ${Number(id)}`); } catch (e) {}
				try { await dbQuery(`DELETE FROM veranstaltung WHERE id = ${Number(id)}`); } catch (e) {}
			}
		}
	});
});
