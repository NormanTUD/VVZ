const { test, expect } = require('../../fixtures');
const { meta, byFile, dbQuery, dbLookup } = require('../../helpers');

const BAD_RESPONSE = /Fatal error|Parse error|Warning:|Notice:|Deprecated:|Uncaught (TypeError|Error)|Call to undefined|mysqli_sql_exception|Undefined (array key|variable|property|index)|SQL syntax|You have an error in your SQL|Stack trace:|#0 \/|\/var\/www\//i;

function sqlStr(value) {
	return "'" + String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
}

test.describe('DB-Integrität: Doppel-Submits, konkurrierende Requests, ungültige Fremdschlüssel', () => {
	test('doppelte/concurrent Create-POSTs erzeugen genau einen Datensatz und keine SQL-/PHP-Fehler', async ({ page }) => {
		test.setTimeout(300000);
		const req = page.context().request;
		const stamp = Date.now().toString(36);
		const gebName = `E2E Doppel Geb ${stamp}`;
		const gebAbk = `D${stamp.slice(-7).toUpperCase()}`;
		const faqFrage = `E2E Doppel FAQ ${stamp}`;
		try {
			const gebUrl = `admin?page=${byFile['gebaeude.php']}`;
			const gebForm = { create_gebaeude: '1', new_gebaeude_name: gebName, new_abkuerzung: gebAbk };
			const [g1, g2] = await Promise.all([
				req.post(gebUrl, { form: gebForm, failOnStatusCode: false }),
				req.post(gebUrl, { form: gebForm, failOnStatusCode: false })
			]);
			for (const [i, r] of [g1, g2].entries()) {
				const body = await r.text();
				expect(r.status(), `Gebäude Doppel-POST ${i + 1}: HTTP-Status`).toBeLessThan(500);
				expect(body, `Gebäude Doppel-POST ${i + 1}: PHP/SQL-Fehler`).not.toMatch(BAD_RESPONSE);
			}
			const gebRows = await dbLookup('gebaeude', { name: gebName });
			expect(gebRows.length, 'Doppelter Gebäude-POST muss genau einen Datensatz erzeugen').toBe(1);

			const faqUrl = `admin?page=${byFile['faq.php']}`;
			const faqForm = { create_faq: 'faq_update', frage: faqFrage, antwort: `E2E Antwort ${stamp}`, wie_oft_gestellt: '1' };
			const [f1, f2] = await Promise.all([
				req.post(faqUrl, { form: faqForm, failOnStatusCode: false }),
				req.post(faqUrl, { form: faqForm, failOnStatusCode: false })
			]);
			for (const [i, r] of [f1, f2].entries()) {
				const body = await r.text();
				expect(r.status(), `FAQ Doppel-POST ${i + 1}: HTTP-Status`).toBeLessThan(500);
				expect(body, `FAQ Doppel-POST ${i + 1}: PHP/SQL-Fehler`).not.toMatch(BAD_RESPONSE);
			}
			const faqRows = await dbLookup('faq', { frage: faqFrage });
			expect(faqRows.length, 'Doppelter FAQ-POST muss genau einen Datensatz erzeugen').toBe(1);
		} finally {
			try { await dbQuery(`DELETE FROM gebaeude WHERE name = ${sqlStr(gebName)}`); } catch (e) {}
			try { await dbQuery(`DELETE FROM faq WHERE frage = ${sqlStr(faqFrage)}`); } catch (e) {}
		}
	});

	test('ungültige Fremdschlüssel bei Studiengang und Modul werden abgelehnt, ohne Waisen oder SQL-Fehler', async ({ page }) => {
		test.setTimeout(300000);
		const req = page.context().request;
		const stamp = Date.now().toString(36);
		const studiName = `E2E FK Studiengang ${stamp}`;
		const modulName = `E2E FK Modul ${stamp}`;
		try {
			const studUrl = `admin?page=${byFile['studiengang.php']}`;
			const studResp = await req.post(studUrl, {
				form: {
					institut_id: '999999999',
					new_studiengang: studiName,
					studienordnung: 'https://example.org/e2e-fk',
					order_key: '999'
				},
				failOnStatusCode: false
			});
			const studBody = await studResp.text();
			expect(studResp.status(), 'Ungültiger Studiengang-FK: HTTP-Status').toBeLessThan(500);
			expect(studBody, 'Ungültiger Studiengang-FK: PHP/SQL-Fehler').not.toMatch(BAD_RESPONSE);
			const studRows = await dbLookup('studiengang', { name: studiName });
			expect(studRows.length, 'Studiengang mit ungültigem Institut wurde angelegt').toBe(0);

			const modUrl = `admin?page=${byFile['modul.php']}`;
			const modResp = await req.post(modUrl, {
				form: {
					studiengang_id: '999999999',
					new_module: modulName,
					beschreibung: 'E2E FK Test',
					abkuerzung: 'EFK'
				},
				failOnStatusCode: false
			});
			const modBody = await modResp.text();
			expect(modResp.status(), 'Ungültiger Modul-FK: HTTP-Status').toBeLessThan(500);
			expect(modBody, 'Ungültiger Modul-FK: PHP/SQL-Fehler').not.toMatch(BAD_RESPONSE);
			const modRows = await dbLookup('modul', { name: modulName });
			expect(modRows.length, 'Modul mit ungültigem Studiengang wurde angelegt').toBe(0);
		} finally {
			try { await dbQuery(`DELETE FROM studiengang WHERE name = ${sqlStr(studiName)}`); } catch (e) {}
			try { await dbQuery(`DELETE FROM modul WHERE name = ${sqlStr(modulName)}`); } catch (e) {}
		}
	});

	test('massive/falsche Feldtypen in Create-Requests führen zu keinem PHP-Fatal und keinem Datenmüll', async ({ page }) => {
		test.setTimeout(300000);
		const req = page.context().request;
		const stamp = Date.now().toString(36);
		const marker = `E2E Typchaos ${stamp}`;
		const url = `admin?page=${byFile['gebaeude.php']}`;
		const attempts = [
			{ create_gebaeude: '1', 'new_gebaeude_name[]': marker + ' ARR', 'new_abkuerzung[]': 'T1' },
			{ create_gebaeude: '1', new_gebaeude_name: marker + ' ' + 'X'.repeat(20000), new_abkuerzung: 'L1' + stamp.slice(-5).toUpperCase() },
			{ create_gebaeude: '1', new_gebaeude_name: marker + '\u0000\r\n\'\"<script>window.__xss=1</script>', new_abkuerzung: 'T2' },
			{ create_gebaeude: '1', new_gebaeude_name: marker + ' LANG', new_abkuerzung: 'T3' + 'X'.repeat(30) },
			{ 'create_gebaeude[]': '1', new_gebaeude_name: marker + ' CREATEFLAGARR', 'new_abkuerzung[]': 'T4' }
		];
		try {
			for (const [i, form] of attempts.entries()) {
				const resp = await req.post(url, { form, failOnStatusCode: false });
				const body = await resp.text();
				expect(resp.status(), `Typchaos #${i + 1}: HTTP-Status`).toBeLessThan(500);
				expect(body, `Typchaos #${i + 1}: PHP/SQL-Fatal`).not.toMatch(BAD_RESPONSE);
			}
			const leftovers = await dbQuery(`SELECT name FROM gebaeude WHERE name LIKE ${sqlStr(marker + '%')}`);
			expect(leftovers.length, `Falsche Feldtypen haben Datensätze angelegt: ${JSON.stringify(leftovers)}`).toBe(0);
		} finally {
			try { await dbQuery(`DELETE FROM gebaeude WHERE name LIKE ${sqlStr(marker + '%')}`); } catch (e) {}
			try { await dbQuery(`DELETE FROM gebaeude WHERE name = 'Array'`); } catch (e) {}
		}
	});
});
