const { test, expect } = require('../../fixtures');
const { meta, pages, byFile, assertNoPhpFailure, dbQuery, dbLookup } = require('../../helpers');

const baseURL = process.env.E2E_BASE_URL || meta.baseURL || 'http://127.0.0.1/v/fakeuni/';

test.describe('Valide Parameter: erwartete Daten aus DB/API/Seite müssen wirklich erscheinen', () => {
	test('öffentliche valide Filter/Detail/Suche/ICS/Prüfungsinfo liefern die erwarteten DB-Datensätze', async ({ page, request }) => {
		test.setTimeout(600000);
		const evRows = await dbLookup('veranstaltung', { id: meta.fake.veranstaltungId });
		expect(evRows.length, 'Seed-Veranstaltung fehlt').toBe(1);
		const ev = evRows[0];
		const metaRows = await dbQuery(`SELECT * FROM veranstaltung_metadaten WHERE veranstaltung_id = ${Number(ev.id)} LIMIT 1`);
		const evMeta = metaRows[0];
		expect(evMeta, 'Seed-Veranstaltungsmetadaten fehlen').toBeTruthy();
		const stg = (await dbLookup('studiengang', { id: meta.fake.studiengangId }))[0];
		const modul = (await dbLookup('modul', { id: meta.fake.modulId }))[0];
		const pn = (await dbLookup('pruefungsnummer', { id: meta.fake.pnId }))[0];
		const sem = (await dbLookup('semester', { id: meta.fake.semesterId }))[0];
		const dozent = (await dbLookup('dozent', { id: ev.dozent_id }))[0];
		const instId = ev.institut_id || meta.fake.instituteId;

		const filterBase = `startseite?studiengang=${stg.id}&semester=${sem.id}&institut=${instId}`;
		const cases = [
			{ url: filterBase, expect: [ev.name], label: 'Basis-Filteransicht Studiengang' },
			{ url: `${filterBase}&vltitel=${encodeURIComponent(ev.name)}`, expect: [ev.name], label: 'vltitel=Veranstaltungsname', input: ['vltitel', ev.name] },
			{ url: `${filterBase}&semester=${sem.id}`, expect: [ev.name], label: 'semester=valides Semester' },
			{ url: `${filterBase}&dozent=${ev.dozent_id}`, expect: [ev.name], label: 'dozent=valider Dozent' },
			{ url: `${filterBase}&veranstaltungstyp_id=${ev.veranstaltungstyp_id}`, expect: [ev.name], label: 'veranstaltungstyp_id=valider Typ' },
			{ url: `${filterBase}&wochentag=${encodeURIComponent(evMeta.wochentag)}`, expect: [ev.name], label: 'wochentag=valider Wochentag' },
			{ url: `${filterBase}&stunde=${encodeURIComponent(evMeta.stunde)}`, expect: [ev.name], label: 'stunde=valide Stunde' },
			{ url: `${filterBase}&institut=${instId}`, expect: [ev.name], label: 'institut=valides Institut' },
			{ url: `startseite?studiengang=${stg.id}&semester=${sem.id}&show_pruefungen=1`, expect: [pn.pruefungsnummer], label: 'show_pruefungen=1' },
			{ url: `startseite?alle_pruefungsnummern=1&semester=${sem.id}&institut=${instId}`, expect: [pn.pruefungsnummer], label: 'alle_pruefungsnummern=1' },
			{ url: `startseite?veranstaltung=${ev.id}`, expect: [ev.name, dozent.last_name], label: 'veranstaltung=Detail' },
			{ url: 'startseite?stundenplan_to_be_created=1', expect: [/keine Veranstaltungen ausgewählt/i], label: 'stundenplan_to_be_created ohne Auswahl' },
			{ url: `startseite?studiengang=${stg.id}&semester=${sem.id}&create_stundenplan=1&chosen_semester=${sem.id}`, expect: [modul.name, 'Folgende Module'], label: 'create_stundenplan=1 mit Studiengang/Semester' },
			{ url: `pruefungsnummer_info?id=${pn.id}`, expect: [pn.pruefungsnummer], label: 'pruefungsnummer_info?id' },
			{ url: `pruefungsnummer_info?pruefungsnummer_id=${pn.id}`, expect: [pn.pruefungsnummer], label: 'pruefungsnummer_info?pruefungsnummer_id' },
			{ url: 'docs?id=0', expect: ['Anmeldung zu einer nicht online ausgeschriebenen Prüfung'], label: 'docs?id=gültiges Dokument' }
		];
		for (const c of cases) {
			const resp = await page.goto(c.url, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
			await assertNoPhpFailure(page, resp);
			const text = await page.locator('body').innerText();
			for (const exp of c.expect) {
				if (exp instanceof RegExp) expect(text, `${c.label}: erwartete Meldung fehlt`).toMatch(exp);
				else expect(text, `${c.label}: erwarteter Wert "${exp}" fehlt`).toContain(String(exp));
			}
			if (c.input) {
				const [name, value] = c.input;
				const loc = page.locator(`#filter [name="${name}"]`).first();
				expect(await loc.count(), `${c.label}: Filterfeld ${name} fehlt`).toBeGreaterThan(0);
				expect(String(await loc.inputValue()), `${c.label}: Filterwert nicht erhalten`).toBe(String(value));
			}
		}

		// Suche: valider Treffer liefert erwartete Daten, Fantasieterm keine Treffer.
		for (const term of [ev.name, stg.name, pn.pruefungsnummer]) {
			const resp = await request.get(`search.php?term=${encodeURIComponent(term)}`, { failOnStatusCode: false });
			expect(resp.status(), `Suche ${term}: HTTP-Status`).toBeLessThan(500);
			const parsed = JSON.parse(await resp.text());
			expect(Array.isArray(parsed)).toBe(true);
			expect(JSON.stringify(parsed), `Suche nach "${term}" liefert erwarteten Datensatz nicht`).toContain(term);
		}
		const noneResp = await request.get(`search.php?term=${encodeURIComponent('__E2E_NICHT_EXISTIERT__')}`, { failOnStatusCode: false });
		expect(noneResp.status()).toBeLessThan(500);
		const noneParsed = JSON.parse(await noneResp.text());
		expect(Array.isArray(noneParsed)).toBe(true);
		expect(noneParsed.length, 'Fantasieterm liefert unerwartete Suchtreffer').toBe(0);

		// ICS mit validen Parametern muss den Veranstaltungsnamen enthalten.
		for (const url of [
			`ical.php?veranstaltung=${ev.id}`,
			`ical.php?veranstaltung=${ev.id}&download=1`,
			`ical.php?studiengang=${stg.id}&semester=${sem.id}`,
			`ical.php?pruefungsnummer_id=${pn.id}`,
			`ical.php?pruefungsnummer=${encodeURIComponent(pn.pruefungsnummer)}`
		]) {
			const ics = await request.get(url, { failOnStatusCode: false });
			expect(ics.status(), `${url}: HTTP-Status`).toBeLessThan(500);
			expect(String(ics.headers()['content-type'] || ''), `${url}: Content-Type`).toMatch(/text\/calendar/i);
			const body = await ics.text();
			expect(body, `${url}: kein VCALENDAR`).toContain('BEGIN:VCALENDAR');
			expect(body, `${url}: keine VEVENTs`).toContain('BEGIN:VEVENT');
			if (url.includes(`veranstaltung=${ev.id}`)) {
				expect(body, `${url}: Veranstaltungsname fehlt im ICS`).toContain(ev.name);
			}
		}
	});

	test('API mit validen Parametern liefert die passenden DB-Daten und Filter wirken wirklich', async ({ request }) => {
		test.setTimeout(600000);
		const auth = encodeURIComponent(meta.fake.apiCode);
		const ev = (await dbLookup('veranstaltung', { id: meta.fake.veranstaltungId }))[0];
		const dozent = (await dbLookup('dozent', { id: ev.dozent_id }))[0];
		const stg = (await dbLookup('studiengang', { id: meta.fake.studiengangId }))[0];
		const pn = (await dbLookup('pruefungsnummer', { id: meta.fake.pnId }))[0];
		const geb = await dbQuery('SELECT abkuerzung, name FROM gebaeude ORDER BY id LIMIT 1');
		const sem = (await dbLookup('semester', { id: meta.fake.semesterId }))[0];
		const checks = [
			{ url: `api.php?auth_code=${auth}&veranstaltung_details=${ev.id}`, contains: [ev.name, dozent.last_name, String(ev.id)], label: 'veranstaltung_details' },
			{ url: `api.php?auth_code=${auth}&such_veranstaltung=${encodeURIComponent(ev.name)}&limit=5`, contains: [ev.name], label: 'such_veranstaltung' },
			{ url: `api.php?auth_code=${auth}&such_dozent=${encodeURIComponent(dozent.last_name)}&limit=5`, contains: [dozent.last_name], label: 'such_dozent' },
			{ url: `api.php?auth_code=${auth}&gebaeude_liste=1`, contains: geb.length ? [geb[0].name] : [], label: 'gebaeude_liste' },
			{ url: `api.php?auth_code=${auth}&semester_liste=1`, contains: sem ? [String(sem.jahr)] : [], label: 'semester_liste' },
			{ url: `api.php?auth_code=${auth}&institute_liste=1`, contains: [], label: 'institute_liste' },
			{ url: `api.php?auth_code=${auth}&dozenten_liste=1`, contains: [dozent.last_name], label: 'dozenten_liste' },
			{ url: `api.php?auth_code=${auth}&studiengang_liste=1`, contains: [stg.name], label: 'studiengang_liste' },
			{ url: `api.php?auth_code=${auth}&modul_liste=1`, contains: [meta.fake.modulName], label: 'modul_liste' },
			{ url: `api.php?auth_code=${auth}&pruefungsnummer_liste=1`, contains: [pn.pruefungsnummer], label: 'pruefungsnummer_liste' },
			{ url: `api.php?auth_code=${auth}&pruefungen=1&studiengang=${stg.id}`, contains: [], label: 'pruefungen Studiengang' },
			{ url: `api.php?auth_code=${auth}&such_veranstaltung=${encodeURIComponent(ev.name)}&limit=5&notitle=1`, contains: [ev.name], label: 'such_veranstaltung notitle' },
			{ url: `api.php?auth_code=${auth}&semester=${sem.id}&institut=${ev.institut_id}&notitle=1`, contains: [ev.name], label: 'Filter semester+institut' },
			{ url: `api.php?auth_code=${auth}&semester=${sem.id}&studiengang=${stg.id}&notitle=1`, contains: [ev.name], label: 'Filter semester+studiengang' },
			{ url: `api.php?auth_code=${auth}&semester=${sem.id}&gebaeude=${encodeURIComponent(geb[0] ? geb[0].abkuerzung : '')}&notitle=1`, contains: [], label: 'Filter semester+gebaeude' },
			{ url: `api.php?auth_code=${auth}&semester=${sem.id}&first_name=${encodeURIComponent(dozent.first_name)}&last_name=${encodeURIComponent(dozent.last_name)}&notitle=1`, contains: [ev.name], label: 'Filter dozent' },
			{ url: `api.php?auth_code=${auth}&semester=current&notitle=1`, contains: [], label: 'Filter semester=current' },
			{ url: `api.php?auth_code=${auth}&letzte_aenderungen=10&letzte_aenderungen_semester=${sem.id}`, contains: [], label: 'letzte_aenderungen' },
			{ url: `api.php?auth_code=${auth}&unvollstaendig=1&unvollstaendig_semester=${sem.id}`, contains: [], label: 'unvollstaendig' },
			{ url: `api.php?auth_code=${auth}&konflikte=1&konflikte_semester=${sem.id}`, contains: [], label: 'konflikte' }
		];
		for (const c of checks) {
			const r = await request.get(c.url, { failOnStatusCode: false });
			expect(r.status(), `${c.label}: HTTP-Status`).toBeLessThan(500);
			expect(String(r.headers()['content-type'] || ''), `${c.label}: Content-Type`).toMatch(/application\/json/i);
			const body = await r.text();
			expect(body, `${c.label}: PHP/SQL-Fehler`).not.toMatch(/Fatal error|Warning:|Notice:|Deprecated:|mysqli_sql_exception|Undefined array/i);
			let parsed;
			try { parsed = JSON.parse(body); } catch (e) { throw new Error(`${c.label}: ungültiges JSON: ${body.slice(0, 400)}`); }
			for (const needle of c.contains) {
				expect(body, `${c.label}: erwarteter Wert "${needle}" fehlt in API-Antwort`).toContain(String(needle));
			}
			expect(parsed, `${c.label}: Antwort ist null`).not.toBeNull();
		}
		const empty = await request.get(`api.php?auth_code=${auth}&such_veranstaltung=__E2E_NICHT_EXISTIERT__&limit=5`);
		expect(await empty.text()).not.toContain(ev.name);
	});

	test('Admin-Filter mit validen Werten zeigen die zugehörigen DB-Datensätze und behalten den Wert', async ({ page }) => {
		test.setTimeout(600000);
		const ev = (await dbLookup('veranstaltung', { id: meta.fake.veranstaltungId }))[0];
		const stg = (await dbLookup('studiengang', { id: meta.fake.studiengangId }))[0];
		const pn = (await dbLookup('pruefungsnummer', { id: meta.fake.pnId }))[0];
		const cases = [
			{ file: 'studiengang.php', query: `institut=${meta.fake.instituteId}`, contains: [stg.name], label: 'studiengang institut' },
			{ file: 'veranstaltungen.php', query: `semester=${meta.fake.semesterId}`, contains: [ev.name], label: 'veranstaltungen semester' },
			{ file: 'veranstaltungen.php', query: `dozent_id=${ev.dozent_id}`, contains: [ev.name], label: 'veranstaltungen dozent' },
			{ file: 'veranstaltungen.php', query: `institut=${ev.institut_id}&semester=${meta.fake.semesterId}`, contains: [ev.name], label: 'veranstaltungen institut+semester' },
			{ file: 'veranstaltung.php', query: `id=${ev.id}`, contains: [ev.name], label: 'veranstaltung id' },
			{ file: 'pruefungsnummern.php', query: `institut=${meta.fake.instituteId}`, contains: [], select: ['institut', meta.fake.instituteId], label: 'pruefungsnummern institut' },
			{ file: 'modul_nach_semester.php', query: `studiengang=${stg.id}`, contains: [meta.fake.modulName], label: 'modul_nach_semester studiengang' },
			{ file: 'mails.php', query: 'unreplied=1', contains: [], label: 'mails unreplied=1' },
			{ file: 'mails.php', query: 'unreplied=0', contains: [], label: 'mails unreplied=0' },
			{ file: 'raumplanung.php', query: `semester=${meta.fake.semesterId}&institut=${ev.institut_id}`, contains: [], label: 'raumplanung semester+institut' },
			{ file: 'stundenplaene.php', query: `semester=${meta.fake.semesterId}`, contains: [], label: 'stundenplaene semester' },
			{ file: 'pl_pro_semester.php', query: `semester=${meta.fake.semesterId}`, contains: [], label: 'pl_pro_semester semester' },
			{ file: 'module_ohne_pls.php', query: '', contains: [], label: 'module_ohne_pls' }
		];
		for (const c of cases) {
			const pageId = byFile[c.file];
			expect(pageId, `Admin-Seite ${c.file} fehlt`).toBeTruthy();
			const url = `admin?page=${pageId}${c.query ? '&' + c.query : ''}`;
			const resp = await page.goto(url, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
			await assertNoPhpFailure(page, resp);
			const text = await page.locator('body').innerText();
			expect(text, `${c.label || c.file}: Rechte-/Fehlermeldung`).not.toMatch(/Sie haben keine Rechte|Fatal error|Warning:|Deprecated:|Undefined array/i);
			expect(text.length, `${c.label || c.file}: Seite leer`).toBeGreaterThan(80);
			const controlValues = await page.locator('input:not([type="hidden"]), textarea, select').evaluateAll((els) => els.map((el) => el.value || '').join('\n'));
			const searchableText = `${text}\n${controlValues}`;
			for (const needle of c.contains) expect(searchableText, `${c.label || c.file}: erwarteter Wert "${needle}" fehlt`).toContain(String(needle));
			if (c.select) {
				const [name, value] = c.select;
				const loc = page.locator(`select[name="${name}"]`).first();
				expect(await loc.count(), `${c.label || c.file}: Select ${name} fehlt`).toBeGreaterThan(0);
				expect(String(await loc.inputValue()), `${c.label || c.file}: Select ${name} nicht auf gültigem Wert`).toBe(String(value));
			}
		}
	});
});
