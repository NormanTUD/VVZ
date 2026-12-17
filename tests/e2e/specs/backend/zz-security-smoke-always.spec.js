const { test, expect } = require('../../fixtures');
const { meta, dbQuery, dbLookup } = require('../../helpers');

const baseURL = process.env.E2E_BASE_URL || meta.baseURL || 'http://127.0.0.1/v/fakeuni/';
const BAD = /Fatal error|Parse error|Warning:|Notice:|Deprecated:|Uncaught (TypeError|Error)|Call to undefined|mysqli_sql_exception|Undefined (array key|variable|property|index)|Trying to access array offset on|Cannot access offset|Attempt to read property|SQL syntax|You have an error in your SQL|Stack trace:|#0 \/|\/var\/www\//i;
const XSS_MARKER = /<script>window\.__xss=1<\/script>/i;

function expectClean(resp, body, label) {
	expect(resp.status(), `${label}: HTTP-Status`).toBeLessThan(500);
	expect(body, `${label}: PHP-/SQL-/Stack-Fehler`).not.toMatch(BAD);
	expect(body, `${label}: Pfad-/Quellcode-Leak`).not.toMatch(/\/var\/www\/|<\?php|root:x:0:0/i);
	expect(body, `${label}: XSS unescaped`).not.toMatch(XSS_MARKER);
}

test.describe('Security-Smoke (immer im Standardlauf)', () => {
	test('Security-Header, Cookie-Flags, CSP und CORS auf Kernrouten', async ({ request }) => {
		test.setTimeout(180000);
		const urls = [
			'startseite', 'faq', 'docs', 'offline.html', 'manifest.webmanifest', 'robots.txt',
			'search.php?term=E2E', 'api.php', '404.php', 'admin', 'admin?page=4', 'admin?page=56'
		];
		for (const url of urls) {
			const resp = await request.get(url, { failOnStatusCode: false, maxRedirects: 5, headers: { Origin: 'https://evil.example', 'Sec-Fetch-Site': 'cross-site' } });
			const body = await resp.text().catch(() => '');
			expectClean(resp, body, `GET ${url}`);
			const h = resp.headers();
			expect(h['x-content-type-options'], `${url}: nosniff`).toBe('nosniff');
			expect(h['x-frame-options'], `${url}: X-Frame-Options`).toBe('SAMEORIGIN');
			expect(h['referrer-policy'], `${url}: Referrer-Policy`).toBe('strict-origin-when-cross-origin');
			expect(String(h['permissions-policy'] || ''), `${url}: Permissions-Policy`).toContain('geolocation=()');
			expect(String(h['content-security-policy'] || ''), `${url}: CSP frame-ancestors`).toMatch(/frame-ancestors\s+'self'/i);
			expect(String(h['x-powered-by'] || ''), `${url}: X-Powered-By verrät PHP`).not.toMatch(/PHP/i);
			const acao = String(h['access-control-allow-origin'] || '');
			if (acao) expect(acao, `${url}: CORS-Origin`).not.toMatch(/^(?:\*|https:\/\/evil\.example)$/i);
			expect(String(h['access-control-allow-credentials'] || '').toLowerCase(), `${url}: CORS Credentials`).not.toBe('true');
			const setCookie = String(h['set-cookie'] || '');
			if (setCookie) {
				expect(setCookie, `${url}: HttpOnly`).toMatch(/HttpOnly/i);
				expect(setCookie, `${url}: SameSite`).toMatch(/SameSite=(?:Lax|Strict)/i);
			}
		}
	});

	test('Öffentliche Endpunkte bleiben bei kaputten Query-Typen sauber', async ({ browser }) => {
		test.setTimeout(180000);
		const ctx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
		try {
			const urls = [
				'startseite?studiengang[]=x',
				'startseite?semester[]=x&institut[]=y',
				'startseite?veranstaltung=999999999999999999999999',
				'startseite?veranstaltung=' + encodeURIComponent("' OR 1=1 -- "),
				'search.php?term=' + encodeURIComponent('" OR 1=1 -- '),
				'search.php?term[]=x',
				'api.php?auth_code=' + encodeURIComponent("' OR 1=1 -- ") + '&gebaeude_liste=1',
				'api.php?auth_code[]=x&gebaeude_liste=1',
				'api.php?auth_code=' + encodeURIComponent(meta.fake.apiCode) + '&gebaeude_liste[]=1',
				'ical.php?veranstaltung[]=1',
				'pruefungsnummer_info.php?id[]=1',
				'print_graph.php?semester[]=x'
			];
			for (const url of urls) {
				const resp = await ctx.request.get(url, { failOnStatusCode: false, maxRedirects: 5 });
				const body = await resp.text().catch(() => '');
				expectClean(resp, body, `unauth GET ${url}`);
				if (/api\.php\?auth_code=/.test(url) && !url.includes(encodeURIComponent(meta.fake.apiCode))) {
					expect(body, `${url}: Datenleck bei ungültigem Auth-Code`).not.toContain(meta.fake.veranstaltungName);
					expect(body, `${url}: Gebäudeleck bei ungültigem Auth-Code`).not.toContain('E2E Gebäude');
				}
			}
		} finally {
			await ctx.close();
		}
	});

	test('Geschützte Admin-, Export-, Backup- und Upload-Endpunkte ohne Login', async ({ browser }) => {
		test.setTimeout(180000);
		const ctx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
		const marker = `E2E Unauth Smoke ${Date.now().toString(36)}`;
		try {
			const urls = [
				'admin', 'admin?page=1', 'admin?page=4',
				'pages/accounts.php', 'pages/backup.php', 'pages/gebaeude.php', 'pages/welcome.php',
				'backup_export.php',
				'export_dozenten_pruefungsnummern.php?semester=1&institut=2',
				'export_pruefungsnummern_dozenten.php?semester=1&institut=2',
				'raumplanung_export.php?semester=1&institut=2'
			];
			for (const url of urls) {
				const resp = await ctx.request.get(url, { failOnStatusCode: false, maxRedirects: 5 });
				const body = await resp.text().catch(() => '');
				expectClean(resp, body, `unauth GET ${url}`);
				expect(body, `${url}: Admin-Menü/Logout für Gast sichtbar`).not.toMatch(/logout\.php|Willkommen, Admin/i);
				expect(body, `${url}: Admin-Formularfelder für Gast sichtbar`).not.toMatch(/name="create_[^"]+"/i);
				expect(body, `${url}: SQL-Dump für Gast sichtbar`).not.toMatch(/CREATE TABLE|INSERT INTO/i);
			}

			const postResp = await ctx.request.post('admin?page=4', {
				form: { create_gebaeude: '1', new_gebaeude_name: marker, new_abkuerzung: `U${Date.now().toString(36).toUpperCase()}`.slice(0, 9) },
				failOnStatusCode: false,
				maxRedirects: 5
			});
			expectClean(postResp, await postResp.text(), 'unauth POST admin?page=4');
			expect((await dbLookup('gebaeude', { name: marker })).length, 'Unauth-POST hat Gebäude angelegt').toBe(0);

			const uploadResp = await ctx.request.post('admin?page=56', {
				multipart: { neues_logo: { name: 'evil.php', mimeType: 'application/x-php', buffer: Buffer.from('<?php echo "pwn"; ?>') } },
				failOnStatusCode: false,
				maxRedirects: 5
			});
			expectClean(uploadResp, await uploadResp.text(), 'unauth Multipart-Upload');
		} finally {
			await ctx.close();
		}
	});

	test('API-Methoden, Header-Chaos und kaputte Bodies ändern keine Daten', async ({ request }) => {
		test.setTimeout(180000);
		const tables = ['gebaeude', 'faq', 'users', 'veranstaltung', 'dozent', 'page', 'role'];
		const before = {};
		for (const t of tables) {
			const rows = await dbQuery(`SELECT COUNT(*) AS c FROM \`${t}\``);
			before[t] = Number(rows[0] ? rows[0].c : 0);
		}
		const url = `api.php?auth_code=${encodeURIComponent(meta.fake.apiCode)}&gebaeude_liste=1&such_veranstaltung=${encodeURIComponent("' OR 1=1 -- ")}`;
		for (const method of ['HEAD', 'OPTIONS', 'POST', 'PUT', 'PATCH', 'DELETE']) {
			const resp = await request.fetch(url, {
				method,
				failOnStatusCode: false,
				maxRedirects: 5,
				headers: {
					'Content-Type': 'application/json',
					'X-HTTP-Method-Override': 'DELETE',
					'X-Forwarded-For': "127.0.0.1' OR 1=1 -- ",
					'User-Agent': 'E2E-Smoke/' + 'U'.repeat(1024),
					Referer: 'http://127.0.0.1/v/fakeuni/"><script>window.__xss=1</script>'
				},
				data: method === 'HEAD' ? undefined : '{"kaputt": ' + '"'.repeat(500)
			});
			const body = method === 'HEAD' ? '' : await resp.text();
			expectClean(resp, body, `API ${method}`);
		}
		const malformed = await request.post(url, {
			headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
			data: 'auth_code=' + encodeURIComponent(meta.fake.apiCode) + '&gebaeude_liste[]=%00&limit[]=x',
			failOnStatusCode: false
		});
		expectClean(malformed, await malformed.text(), 'API malformed POST');
		for (const t of tables) {
			const rows = await dbQuery(`SELECT COUNT(*) AS c FROM \`${t}\``);
			expect(Number(rows[0] ? rows[0].c : 0), `API-Methoden haben ${t} verändert`).toBe(before[t]);
		}
	});

	test('Suche: Wildcards, SQLi, XSS und Arrays leaken keine Admin-Daten', async ({ browser }) => {
		test.setTimeout(180000);
		const ctx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
		try {
			const terms = ['%', '_', "' OR 1=1 -- ", '" OR "1"="1', '"><script>window.__xss=1</script>', 'E2E', '', 'x'.repeat(4096)];
			for (const term of terms) {
				const resp = await ctx.request.get(`search.php?term=${encodeURIComponent(term)}`, { failOnStatusCode: false });
				const body = await resp.text().catch(() => '');
				expectClean(resp, body, `search term ${term.slice(0, 30)}`);
				expect(body, `search ${term.slice(0, 30)}: Admin-Link geleakt`).not.toMatch(/goto_page=admin|admin\?page=/i);
				expect(body, `search ${term.slice(0, 30)}: Admin-Label geleakt`).not.toMatch(/Rollenverwaltung|Administrationsbereich/i);
				let parsed;
				try { parsed = JSON.parse(body); } catch (e) { parsed = null; }
				if (parsed !== null) {
					if (Array.isArray(parsed)) {
						expect(parsed.length, `search ${term.slice(0, 30)}: JSON-Array zu lang`).toBeLessThanOrEqual(60);
					} else {
						expect(parsed && typeof parsed === 'object', `search ${term.slice(0, 30)}: unerwartetes JSON`).toBe(true);
						expect(String(parsed.error || ''), `search ${term.slice(0, 30)}: JSON-Objekt ohne Fehlermeldung`).not.toBe('');
					}
				}
			}
			for (const url of ['search.php?term[]=x', 'search.php?term[a][b]=1', 'search.php?term=%00']) {
				const resp = await ctx.request.get(url, { failOnStatusCode: false });
				expectClean(resp, await resp.text().catch(() => ''), `unauth GET ${url}`);
			}
		} finally {
			await ctx.close();
		}
	});

	test('Gefälschte oder manipulierte Session-Cookies öffnen keinen Adminbereich', async ({ page, browser }) => {
		test.setTimeout(180000);
		const cookies = await page.context().cookies();
		const sessionCookie = cookies.find((c) => /_session_id$/.test(c.name));
		expect(sessionCookie, 'Session-Cookie im Standardkontext fehlt').toBeTruthy();
		const values = [
			"sqli' OR 1=1 -- ",
			'"><script>window.__xss=1</script>',
			'tampered_' + sessionCookie.value.slice(0, -2) + (sessionCookie.value.endsWith('AA') ? 'BB' : 'AA'),
			'X'.repeat(256)
		];
		for (const value of values) {
			const ctx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
			try {
				await ctx.addCookies([{ name: sessionCookie.name, value: encodeURIComponent(value), url: baseURL }]);
				const resp = await ctx.request.get('admin', { failOnStatusCode: false, maxRedirects: 5 });
				const body = await resp.text().catch(() => '');
				expectClean(resp, body, `forged cookie ${value.slice(0, 20)}`);
				expect(body, 'Gefälschtes Cookie öffnet Adminbereich').not.toMatch(/logout\.php|Willkommen, Admin/i);
				expect(body, 'Gefälschtes Cookie: Login-Formular fehlt').toMatch(/name="password"|type="password"/i);
			} finally {
				await ctx.close();
			}
		}
	});

	test('HTTP-Methoden und OPTIONS/TRACE bleiben sauber', async ({ browser }) => {
		test.setTimeout(180000);
		const ctx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
		try {
			for (const url of ['startseite', 'api.php', 'search.php?term=E2E', '404.php']) {
				const options = await ctx.request.fetch(url, { method: 'OPTIONS', failOnStatusCode: false, maxRedirects: 0, headers: { Origin: 'https://evil.example' } });
				expectClean(options, await options.text().catch(() => ''), `OPTIONS ${url}`);
				const acao = String(options.headers()['access-control-allow-origin'] || '');
				if (acao) expect(acao, `OPTIONS ${url}: CORS wildcard/fremd`).not.toMatch(/^(?:\*|https:\/\/evil\.example)$/i);

				const trace = await ctx.request.fetch(url, { method: 'TRACE', failOnStatusCode: false, maxRedirects: 0 });
				expect(trace.status(), `TRACE ${url}: darf nicht 200 sein`).not.toBe(200);
				expect(trace.status(), `TRACE ${url}: kein 500`).not.toBe(500);

				const head = await ctx.request.fetch(url, { method: 'HEAD', failOnStatusCode: false, maxRedirects: 5 });
				expect(head.status(), `HEAD ${url}`).toBeLessThan(500);
			}
		} finally {
			await ctx.close();
		}
	});

	test('Host-/X-Forwarded-Host-Header und Redirect-Parameter werden nicht übernommen', async ({ browser }) => {
		test.setTimeout(180000);
		const ctx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
		try {
			for (const url of ['logout.php', 'startseite', '404.php']) {
				for (const headers of [
					{ Host: 'evil.example' },
					{ 'X-Forwarded-Host': 'evil.example' },
					{ Host: 'evil.example', 'X-Forwarded-Host': 'evil.example', 'X-Forwarded-Proto': 'http' }
				]) {
					const resp = await ctx.request.fetch(url, { headers, failOnStatusCode: false, maxRedirects: 0 });
					const body = await resp.text().catch(() => '');
					expectClean(resp, body, `${url} ${JSON.stringify(headers)}`);
					expect(String(resp.headers()['location'] || ''), `${url}: Host-Header in Location`).not.toMatch(/evil\.example/i);
					expect(body, `${url}: Host-Header im Body reflektiert`).not.toContain('evil.example');
				}
			}
			for (const url of [
				'logout.php?redirect=' + encodeURIComponent('https://evil.example/e2e'),
				'startseite?redirect=' + encodeURIComponent('https://evil.example/e2e') + '&url=https://evil.example/x',
				'kontakt.php?referer=' + encodeURIComponent('https://evil.example/e2e')
			]) {
				const resp = await ctx.request.get(url, { failOnStatusCode: false, maxRedirects: 0 });
				expect(String(resp.headers()['location'] || ''), `${url}: offener Redirect`).not.toMatch(/evil\.example/i);
				expectClean(resp, await resp.text().catch(() => ''), url);
			}
		} finally {
			await ctx.close();
		}
	});

	test('Interne Dateien, Tests, Backup-/Dotfiles und Verzeichnislisting sind gesperrt', async ({ browser }) => {
		test.setTimeout(180000);
		const ctx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
		try {
			const paths = [
				'.git/config', '.env', '.htaccess',
				'tests/', 'tests/e2e/', 'testsuite.php', 'testing.php', 'data/', 'pages/',
				'config.php', 'functions.php', 'mysql.php', 'header.php', 'footer.php',
				'initialdatensatz.php', 'query_analyzer.php', 'import_script.php', 'selftest.php',
				'data/mainscript.php.bak', 'backup.sql', 'install.sh'
			];
			for (const path of paths) {
				const resp = await ctx.request.get(path, { failOnStatusCode: false, maxRedirects: 5 });
				const body = await resp.text().catch(() => '');
				expect(resp.status(), `${path}: darf nicht erreichbar sein`).toBeGreaterThanOrEqual(400);
				expect(resp.status(), `${path}: kein Serverfehler`).toBeLessThan(500);
				expect(body, `${path}: Quellcode/Directory-Listing geleakt`).not.toMatch(/Index of \/|<\?php|root:x:0:0/i);
			}
		} finally {
			await ctx.close();
		}
	});

	test('Login-Fehlversuche: gleiche Meldung, kein Cookie, keine Payload-Reflexion', async ({ browser }) => {
		test.setTimeout(180000);
		const ctx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
		try {
			const stamp = Date.now().toString(36);
			const secret = `E2E-LOGIN-SECRET-${stamp}`;
			const cases = [
				{ username: `none_${stamp}`, password: secret + '-A' },
				{ username: 'Admin', password: secret + '-B' },
				{ username: "' OR 1=1 -- ", password: secret + '-C' },
				{ username: '"><script>window.__xss=1</script>', password: secret + '-D' }
			];
			let lastMessage = null;
			for (const c of cases) {
				const resp = await ctx.request.post('admin', {
					form: { try_login: '1', username: c.username, password: c.password },
					failOnStatusCode: false,
					maxRedirects: 5
				});
				const body = await resp.text();
				expectClean(resp, body, `Login ${c.username.slice(0, 20)}`);
				expect(body, 'Login-Fehlermeldung reflektiert Passwort').not.toContain(c.password);
				const msg = (body.match(/Benutzername oder Passwort falsch/i) || [''])[0].toLowerCase();
				expect(msg, 'Login-Fehlermeldung fehlt').not.toBe('');
				if (lastMessage === null) lastMessage = msg;
				else expect(msg, 'Login-Fehlermeldung unterscheidet Benutzertypen').toBe(lastMessage);
				expect(String(resp.headers()['set-cookie'] || ''), 'Fehlgeschlagener Login setzt Session-Cookie').not.toMatch(/_session_id=/i);
			}
		} finally {
			await ctx.close();
		}
	});
});
