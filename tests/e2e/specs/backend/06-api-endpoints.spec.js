const { test, expect } = require('../../fixtures');
const { meta, dbQuery } = require('../../helpers');

function collectStrings(value, out = []) {
	if (typeof value === 'string') out.push(value);
	else if (Array.isArray(value)) value.forEach((v) => collectStrings(v, out));
	else if (value && typeof value === 'object') Object.values(value).forEach((v) => collectStrings(v, out));
	return out;
}

test.describe('Backend-API: alle öffentlichen Endpunkte + DB-Abgleich', () => {
	test('alle Listen-Endpunkte liefern gültiges JSON ohne PHP-/SQL-Fehler', async ({ request }) => {
		test.setTimeout(240000);
		const endpoints = [
			'gebaeude_liste', 'semester_liste', 'institute_liste', 'dozenten_liste',
			'studiengang_liste', 'veranstaltungstypen', 'raum_liste', 'sprachen_liste',
			'praesenztyp_liste', 'bezug_liste', 'wochentag_liste', 'stunden_liste',
			'wochenrhythmus_liste', 'titel_liste', 'bereich_liste', 'fach_liste',
			'pruefungstyp_liste', 'modul_liste', 'pruefungsnummer_liste', 'statistiken'
		];
		for (const endpoint of endpoints) {
			const resp = await request.get(`api.php?auth_code=${encodeURIComponent(meta.fake.apiCode)}&${endpoint}=1`);
			expect(resp.status(), `HTTP-Status ${endpoint}`).toBeLessThan(500);
			const body = await resp.text();
			expect(body.trim().length, `${endpoint} liefert leere Antwort`).toBeGreaterThan(0);
			expect(body, `PHP-/SQL-Fehler bei ${endpoint}`).not.toMatch(/Fatal error|Warning:|Notice:|Deprecated:|mysqli_sql_exception|Undefined array|Stack trace/i);
			let parsed;
			try { parsed = JSON.parse(body); } catch (e) { throw new Error(`${endpoint} liefert kein gültiges JSON: ${body.slice(0, 500)}`); }
			expect(parsed, `${endpoint} JSON darf nicht null sein`).not.toBeNull();
		}
		if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[api] ${endpoints.length} Listen-Endpunkte OK`);
	});

	test('Such-/Detail-Endpunkte und DB-Abgleich der Gebäude-/Institut-Listen', async ({ request }) => {
		test.setTimeout(180000);
		const auth = encodeURIComponent(meta.fake.apiCode);
		const queries = [
			`api.php?auth_code=${auth}&such_veranstaltung=${encodeURIComponent(meta.fake.veranstaltungName)}&limit=20`,
			`api.php?auth_code=${auth}&such_dozent=${encodeURIComponent(meta.fake.dozentLastName)}&limit=20`,
			`api.php?auth_code=${auth}&veranstaltung_details=${meta.fake.veranstaltungId}`,
			`api.php?auth_code=${auth}&letzte_aenderungen=10&letzte_aenderungen_semester=${meta.fake.semesterId}`,
			`api.php?auth_code=${auth}&unvollstaendig=1&unvollstaendig_semester=${meta.fake.semesterId}`,
			`api.php?auth_code=${auth}&konflikte=1&konflikte_semester=${meta.fake.semesterId}`
		];
		for (const url of queries) {
			const resp = await request.get(url);
			expect(resp.status(), url).toBeLessThan(500);
			const body = await resp.text();
			expect(body.trim().length).toBeGreaterThan(0);
			expect(body).not.toMatch(/Fatal error|Warning:|Notice:|Deprecated:|mysqli_sql_exception|Undefined array|Stack trace/i);
			try { JSON.parse(body); } catch (e) { throw new Error(`${url} ungültiges JSON: ${body.slice(0, 500)}`); }
		}

		const buildingsResp = await request.get(`api.php?auth_code=${auth}&gebaeude_liste=1`);
		const buildings = JSON.parse(await buildingsResp.text());
		const strings = collectStrings(buildings);
		const dbBuildings = await dbQuery('SELECT name, abkuerzung FROM gebaeude ORDER BY id LIMIT 10');
		for (const b of dbBuildings) {
			const expected = `${b.abkuerzung} (${b.name})`;
			expect(strings, `Gebäude ${b.name} fehlt im API-Format "${expected}" in API-Antwort`).toContain(String(expected));
		}
		const instResp = await request.get(`api.php?auth_code=${auth}&institute_liste=1`);
		const instStrings = collectStrings(JSON.parse(await instResp.text()));
		const dbInst = await dbQuery('SELECT name FROM institut ORDER BY id LIMIT 10');
		for (const i of dbInst) {
			expect(instStrings, `Institut ${i.name} fehlt in API-Antwort`).toContain(String(i.name));
		}
		if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[api] Such-/Detailendpunkte + ${dbBuildings.length} Gebäude / ${dbInst.length} Institute DB<->API konsistent`);
	});
});
