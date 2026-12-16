const { test, expect } = require('../../fixtures');
const { meta, byFile, assertNoPhpFailure, dbQuery, dbLookup } = require('../../helpers');

const baseURL = process.env.E2E_BASE_URL || meta.baseURL || 'http://127.0.0.1/v/fakeuni/';

function sqlStr(value) {
	return "'" + String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
}

async function calendarIds(page) {
	return page.evaluate(() => {
		const ids = new Set();
		const add = (v) => {
			for (const part of String(v || '').split(/[,\s]+/)) if (/^\d+$/.test(part) && Number(part) > 0) ids.add(Number(part));
		};
		for (const a of document.querySelectorAll('a[href*="ical.php"]')) {
			try {
				const u = new URL(a.getAttribute('href'), location.href);
				for (const [k, v] of u.searchParams.entries()) if (/^veranstaltung(?:\[\])?$/.test(k)) add(v);
			} catch (e) {}
		}
		for (const el of document.querySelectorAll('[data-mein-tag-ids]')) add(el.getAttribute('data-mein-tag-ids'));
		return Array.from(ids).sort((a, b) => a - b);
	});
}

test.describe('Stundenplan-Kohärenz: DB, API, ICS, Suche, Filter, Admin-Links und Überlappungen', () => {
	test('jede Veranstaltung liefert in DB/API/Detail/ICS/Suche/Filter dieselben Kernwerte', async ({ browser }) => {
		test.setTimeout(900000);
		const ctx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
		const page = await ctx.newPage();
		try {
			const events = await dbQuery('SELECT * FROM veranstaltung ORDER BY id');
			expect(events.length).toBeGreaterThan(0);
			for (const ev of events) {
				const dozent = ev.dozent_id ? (await dbLookup('dozent', { id: ev.dozent_id }))[0] : null;
				const vtype = ev.veranstaltungstyp_id ? (await dbLookup('veranstaltungstyp', { id: ev.veranstaltungstyp_id }))[0] : null;
				const semester = ev.semester_id ? (await dbLookup('semester', { id: ev.semester_id }))[0] : null;
				const institute = ev.institut_id ? (await dbLookup('institut', { id: ev.institut_id }))[0] : null;

				// Detail-/Stundenplanansicht
				const resp = await page.goto(`startseite?veranstaltung=${Number(ev.id)}`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
				await assertNoPhpFailure(page, resp);
				const text = await page.locator('body').innerText();
				expect(text, `Detail/Stundenplan für Event #${ev.id}: Name fehlt`).toContain(String(ev.name));
				if (dozent && dozent.last_name) expect(text, `Dozent fehlt für Event #${ev.id}`).toContain(String(dozent.last_name));
				if (vtype && vtype.name) expect(text, `Veranstaltungstyp fehlt für Event #${ev.id}`).toContain(String(vtype.name));

				// ICS
				const icsResp = await ctx.request.get(`ical.php?veranstaltung=${Number(ev.id)}`);
				expect(icsResp.status(), `ICS Event #${ev.id}`).toBeLessThan(500);
				const ics = await icsResp.text();
				expect(ics).toContain('BEGIN:VCALENDAR');
				expect(ics, `ICS Event #${ev.id}: Name fehlt`).toContain(String(ev.name));

				// API-Details
				const apiResp = await ctx.request.get(`api.php?auth_code=${encodeURIComponent(meta.fake.apiCode)}&veranstaltung_details=${Number(ev.id)}`);
				expect(apiResp.status(), `API Details Event #${ev.id}`).toBeLessThan(500);
				const apiBody = await apiResp.text();
				expect(apiBody).not.toMatch(/Fatal error|Warning:|mysqli_sql_exception|Undefined array/i);
				const api = JSON.parse(apiBody);
				if (api && typeof api === 'object' && !Array.isArray(api)) {
					expect(String(api.name || ''), `API-Detailname weicht ab für Event #${ev.id}`).toBe(String(ev.name));
					if (dozent) expect(String((api.dozent && api.dozent.last_name) || ''), `API-Dozent weicht ab für Event #${ev.id}`).toBe(String(dozent.last_name));
					if (semester && api.semester) {
						expect(Number(api.semester.id), `API-Semester-ID weicht ab für Event #${ev.id}`).toBe(Number(semester.id));
					}
					if (vtype && api.veranstaltungstyp) {
						expect(Number(api.veranstaltungstyp.id), `API-Typ-ID weicht ab für Event #${ev.id}`).toBe(Number(vtype.id));
					}
				}

				// Suche
				const searchResp = await ctx.request.get(`search.php?term=${encodeURIComponent(ev.name)}`);
				expect(searchResp.status(), `Suche Event #${ev.id}`).toBeLessThan(500);
				expect(await searchResp.text(), `Suche findet Event #${ev.id} nicht`).toContain(String(ev.name));

				// Filteransicht
				const filterUrl = `startseite?studiengang=alle&semester=${encodeURIComponent(ev.semester_id || meta.fake.semesterId)}&institut=${encodeURIComponent(ev.institut_id || meta.fake.instituteId)}&vltitel=${encodeURIComponent(ev.name)}`;
				const filterResp = await page.goto(filterUrl, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
				await assertNoPhpFailure(page, filterResp);
				expect(await page.locator('body').innerText(), `Filteransicht findet Event #${ev.id} nicht`).toContain(String(ev.name));
			}
		} finally {
			await ctx.close();
		}
	});

	test('Überlappungen/Reihenfolge/Duplikate: Kalender-IDs, ICS und Admin-Stundenplanlinks sind glattungs- und ordnungsunabhängig', async ({ browser, page }) => {
		test.setTimeout(900000);
		const events = await dbQuery('SELECT id, name FROM veranstaltung ORDER BY id LIMIT 3');
		expect(events.length).toBeGreaterThan(0);
		const ctx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
		try {
			const p = await ctx.newPage();
			const ids = events.map((e) => Number(e.id));
			const urlFor = (list) => `startseite?${list.map((id) => `veranstaltung[]=${id}`).join('&')}`;
			async function snapshot(list) {
				const resp = await p.goto(urlFor(list), { waitUntil: 'domcontentloaded', failOnStatusCode: false });
				await assertNoPhpFailure(p, resp);
				return { text: await p.locator('body').innerText(), ids: await calendarIds(p), url: p.url() };
			}
			const single = await snapshot([ids[0]]);
			expect(single.ids, 'Einzel-Stundenplan enthält falsche Kalender-IDs').toEqual([ids[0]]);
			if (ids.length >= 2) {
				const full = await snapshot([ids[0], ids[1]]);
				const reversed = await snapshot([ids[1], ids[0]]);
				const dup = await snapshot([ids[0], ids[1], ids[0]]);
				expect(full.ids, 'Zwei Events: Kalender-IDs nicht Union').toEqual([ids[0], ids[1]].sort((a, b) => a - b));
				expect(reversed.ids, 'Reihenfolge der Events ändert Kalender-IDs').toEqual(full.ids);
				expect(dup.ids, 'Doppelt angeklicktes Event erzeugt Duplikate').toEqual(full.ids);
				for (const ev of events.slice(0, 2)) {
					expect(full.text).toContain(String(ev.name));
					expect(reversed.text).toContain(String(ev.name));
				}
				const icsResp = await ctx.request.get(`ical.php?veranstaltung[]=${ids[0]}&veranstaltung[]=${ids[1]}`);
				expect(icsResp.status()).toBeLessThan(500);
				const ics = await icsResp.text();
				for (const ev of events.slice(0, 2)) expect(ics, `ICS-Union enthält "${ev.name}" nicht`).toContain(String(ev.name));
			}
			// Idempotente Event-ID: mehrfaches Event ändert Ergebnis nicht.
			const dupOne = await snapshot([ids[0], ids[0], ids[0]]);
			expect(dupOne.ids).toEqual([ids[0]]);
			expect(dupOne.text).toContain(String(events[0].name));

			// Admin-Seite Stundenpläne: alle generierten Dozenten-Links führen zu kohärenten Stundenplänen.
			await page.goto(`admin?page=${byFile['stundenplaene.php']}`, { waitUntil: 'domcontentloaded' });
			await assertNoPhpFailure(page);
			const links = await page.locator('a[href*="create_stundenplan=1"]').evaluateAll((els) => Array.from(new Set(els.map((a) => a.getAttribute('href')).filter(Boolean))));
			expect(links.length, 'Keine Dozenten-Stundenplanlinks auf stundenplaene.php').toBeGreaterThan(0);
			for (const href of links) {
				const m = href.match(/dozent(?:\[\])?=(\d+)/);
				if (!m) continue;
				const dozentId = Number(m[1]);
				const semMatch = href.match(/semester=(\d+)/);
				const semId = semMatch ? Number(semMatch[1]) : Number(meta.fake.semesterId);
				const expected = await dbQuery(`SELECT id, name FROM veranstaltung WHERE dozent_id = ${dozentId} AND semester_id = ${semId} ORDER BY id`);
				const resp = await p.goto(href, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
				await assertNoPhpFailure(p, resp);
				const text = await p.locator('body').innerText();
				const gotIds = await calendarIds(p);
				if (expected.length) {
					for (const ev of expected) {
						expect(text, `Admin-Stundenplanlink ${href} zeigt "${ev.name}" nicht`).toContain(String(ev.name));
						expect(gotIds, `Admin-Stundenplanlink ${href}: Event-ID ${ev.id} fehlt`).toContain(Number(ev.id));
					}
				} else {
					expect(text, `Admin-Stundenplanlink ${href} ohne Events: keine sinnvolle Meldung`).toMatch(/keine Veranstaltungen|keine.*gefunden|keine Daten/i);
				}
			}
		} finally {
			await ctx.close();
		}
	});
});
