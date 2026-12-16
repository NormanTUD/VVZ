const { test, expect } = require('../../fixtures');
const { meta, dbQuery } = require('../../helpers');

const BAD_RESPONSE = /Fatal error|Parse error|Warning:|Notice:|Deprecated:|Uncaught (TypeError|Error)|Call to undefined|mysqli_sql_exception|Undefined (array key|variable|property|index)|Trying to access array offset on|Cannot access offset|Attempt to read property|SQL syntax|You have an error in your SQL|Stack trace:|#0 \/|\/var\/www\//i;
const auth = encodeURIComponent(meta.fake.apiCode);

function expectApiClean(resp, body, label) {
	expect(resp.status(), `${label}: HTTP-Status`).toBeLessThan(500);
	expect(body, `${label}: PHP-/SQL-/Stack-Fehler`).not.toMatch(BAD_RESPONSE);
	expect(body, `${label}: Pfad-Leak`).not.toMatch(/\/var\/www\/|Stack trace:/i);
}

test.describe('API-Angriffsmatrix: Typen, Arrays, Grenzwerte, Auth und Methoden', () => {
	test('alle API-Aktionen mit Query-Typchaos und Extremwerten', async ({ request }) => {
		test.setTimeout(600000);
		const payloads = [
			`auth_code[]=${auth}&gebaeude_liste=1`,
			`auth_code=${auth}&auth_code=schlecht&gebaeude_liste=1`,
			`auth_code=${auth}&gebaeude_liste[]=1`,
			`auth_code=${auth}&gebaeude_liste[a][b]=1`,
			`auth_code=${auth}&such_veranstaltung[]=x&limit=10`,
			`auth_code=${auth}&such_veranstaltung=x&limit[]=10`,
			`auth_code=${auth}&such_veranstaltung=x&limit=-1`,
			`auth_code=${auth}&such_veranstaltung=x&limit=0`,
			`auth_code=${auth}&such_veranstaltung=x&limit=999999999999999999999999`,
			`auth_code=${auth}&such_veranstaltung=x&limit=abc`,
			`auth_code=${auth}&such_veranstaltung=%00%27%22%5C&limit=20`,
			`auth_code=${auth}&veranstaltung_details[]=1`,
			`auth_code=${auth}&veranstaltung_details=0`,
			`auth_code=${auth}&veranstaltung_details=-1`,
			`auth_code=${auth}&veranstaltung_details=999999999999999999999999`,
			`auth_code=${auth}&veranstaltung_details=%27%20OR%201%3D1--`,
			`auth_code=${auth}&letzte_aenderungen[]=10`,
			`auth_code=${auth}&letzte_aenderungen=-5`,
			`auth_code=${auth}&letzte_aenderungen=10&letzte_aenderungen_semester[]=1`,
			`auth_code=${auth}&letzte_aenderungen=10&letzte_aenderungen_semester=abc`,
			`auth_code=${auth}&unvollstaendig[]=1`,
			`auth_code=${auth}&konflikte[]=1`,
			`auth_code=${auth}&konflikte=1&konflikte_semester[]=1`,
			`auth_code=${auth}&semester[]=1&letzte_aenderungen=10`,
			`auth_code=${auth}&semester=current&letzte_aenderungen=10`,
			`auth_code=${auth}&semester=abc&letzte_aenderungen=10`,
			`auth_code=${auth}&type[]=x`,
			`auth_code=${auth}&gebaeude[]=E2EG`,
			`auth_code=${auth}&first_name[]=a&last_name[]=b`,
			`auth_code=${auth}&institut[]=1`,
			`auth_code=${auth}&studiengang[]=1`,
			`auth_code=${auth}&pruefungen=1&studiengang[]=1`,
			`auth_code=${auth}&pruefungen=1&studiengang=1`,
			`auth_code=${auth}&datetype[]=unix`,
			`auth_code=${auth}&datetype=discordian`,
			`auth_code=${auth}&notitle[]=1`,
			`auth_code=${auth}&suchen=%22%3E%3Cscript%3Ewindow.__xss%3D1%3C%2Fscript%3E`,
			`auth_code=${auth}&foo=%00&gebaeude_liste=1`,
			`auth_code=${auth}&zz=${'A'.repeat(4096)}&gebaeude_liste=1`,
			`auth_code=${auth}&gebaeude_liste=1&gebaeude_liste=0`
		];
		for (const query of payloads) {
			const url = `api.php?${query}`;
			const resp = await request.get(url, { failOnStatusCode: false, maxRedirects: 5 });
			const body = await resp.text();
			expectApiClean(resp, body, url);
			expect(String(body).replace(/="[^"]*"/g, '=""').replace(/='[^']*'/g, "=''"), `${url}: XSS unescaped`).not.toContain('<script>window.__xss=1</script>');
		}
		if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[attack-api] ${payloads.length} Query-Angriffe geprüft`);
	});

	test('API-Auth-Code: fehlend, leer, falsch, SQLi/XSS/Arrays leaken keine Daten', async ({ request }) => {
		test.setTimeout(300000);
		const payloads = [
			'api.php',
			'api.php?auth_code=',
			'api.php?auth_code=schlecht',
			'api.php?auth_code[]=' + auth,
			'api.php?auth_code=' + encodeURIComponent("' OR 1=1 -- "),
			'api.php?auth_code=' + encodeURIComponent('" OR "1"="1'),
			'api.php?auth_code=' + encodeURIComponent('"><script>window.__xss=1</script>'),
			'api.php?auth_code=' + encodeURIComponent('A'.repeat(4096)),
			'api.php?auth_code=%00',
			'api.php?auth_code=' + auth + '%00',
			'api.php?auth_code=' + encodeURIComponent(meta.fake.apiCode.toLowerCase()),
			'api.php?auth_code=' + encodeURIComponent(' ' + meta.fake.apiCode + ' '),
			'api.php?auth_code=' + encodeURIComponent(meta.fake.apiCode) + '&gebaeude_liste=1&zz[]=1'
		];
		for (const url of payloads) {
			const resp = await request.get(url, { failOnStatusCode: false, maxRedirects: 5 });
			const body = await resp.text();
			expectApiClean(resp, body, url);
			if (!url.includes(encodeURIComponent(meta.fake.apiCode) + '&gebaeude_liste=1&zz[]=1')) {
				expect(body, `${url}: unerwartete Daten bei ungültigem Auth-Code`).not.toContain(meta.fake.veranstaltungName);
				expect(body, `${url}: unerwartete Gebäudedaten bei ungültigem Auth-Code`).not.toContain('E2E Gebäude');
			}
		}
	});

	test('API: falsche HTTP-Methoden, kaputte Bodies und Header-Chaos ändern keine Daten', async ({ request }) => {
		test.setTimeout(300000);
		const tables = ['gebaeude', 'faq', 'users', 'veranstaltung', 'dozent', 'page', 'role'];
		const counts = async () => {
			const out = {};
			for (const t of tables) {
				const rows = await dbQuery(`SELECT COUNT(*) AS c FROM \`${t}\``);
				out[t] = Number(rows[0] ? rows[0].c : 0);
			}
			return out;
		};
		const before = await counts();
		const url = `api.php?auth_code=${auth}&gebaeude_liste=1&such_veranstaltung=%27OR%201%3D1--`;
		const methods = ['HEAD', 'OPTIONS', 'POST', 'PUT', 'PATCH', 'DELETE'];
		for (const method of methods) {
			const resp = await request.fetch(url, {
				method,
				failOnStatusCode: false,
				maxRedirects: 5,
				headers: {
					'Content-Type': 'application/json',
					'X-HTTP-Method-Override': 'DELETE',
					'X-Forwarded-For': "127.0.0.1' OR 1=1 -- ",
					'User-Agent': 'E2E-API-Attack/' + 'U'.repeat(2048),
					'Referer': 'http://127.0.0.1/v/fakeuni/"><script>window.__xss=1</script>'
				},
				data: method === 'HEAD' ? undefined : '{"kaputt": ' + '"'.repeat(1000)
			});
			const body = method === 'HEAD' ? '' : await resp.text();
			expect(resp.status(), `${method}: HTTP-Status`).toBeLessThan(500);
			if (body) expectApiClean(resp, body, `API ${method}`);
		}
		const malformed = await request.post(url, {
			headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
			data: 'auth_code=' + encodeURIComponent(meta.fake.apiCode) + '&gebaeude_liste[]=%00&limit[]=x',
			failOnStatusCode: false
		});
		const malformedBody = await malformed.text();
		expectApiClean(malformed, malformedBody, 'API malformed POST body');
		const after = await counts();
		expect(after, 'API-Methoden/Header haben Daten verändert').toEqual(before);
	});
});
