const { test, expect } = require('../../fixtures');
const { meta, pages, assertNoPhpFailure, dbQuery, discoverPublicRoutes } = require('../../helpers');

const baseURL = process.env.E2E_BASE_URL || meta.baseURL || 'http://127.0.0.1/v/fakeuni/';
const BAD = /Fatal error|Parse error|Warning:|Notice:|Deprecated:|Uncaught (TypeError|Error)|mysqli_sql_exception|Undefined (array key|variable|property|index)|Trying to access array offset on|SQL syntax|Stack trace:|#0 \/|\/var\/www\//i;

test.describe('Härtungs-Edge-Cases: Login, Request-Bodies, Range, Cookies', () => {
	test('Login: falsche/ungültige Credentials leaken nicht, setzen keine Session und reflektieren keine Payloads', async ({ browser }) => {
		test.setTimeout(180000);
		const ctx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
		try {
			const req = ctx.request;
			const stamp = Date.now().toString(36);
			const secret = `E2E-LOGIN-SECRET-${stamp}`;
			const cases = [
				{ username: `none_${stamp}`, password: secret + '-A', label: 'unbekannter Benutzer' },
				{ username: 'Admin', password: secret + '-B', label: 'falsches Passwort' },
				{ username: "' OR 1=1 -- ", password: secret + '-C', label: 'SQLi Benutzer' },
				{ username: '"><script>window.__xss=1</script>', password: secret + '-D', label: 'XSS Credentials' }
			];
			let firstMessage = null;
			for (const c of cases) {
				const resp = await req.post('admin', {
					form: { try_login: '1', username: c.username, password: c.password },
					failOnStatusCode: false,
					maxRedirects: 5
				});
				const body = await resp.text();
				expect(resp.status(), `${c.label}: HTTP-Status`).toBeLessThan(500);
				expect(body, `${c.label}: PHP/SQL-Fehler`).not.toMatch(BAD);
				expect(body, `${c.label}: Passwort/Payload reflektiert`).not.toContain(c.password);
				expect(String(body).replace(/="[^"]*"/g, '=""').replace(/='[^']*'/g, "=''"), `${c.label}: XSS-Payload unescaped`).not.toContain('<script>window.__xss=1</script>');
				expect(body, `${c.label}: unerwartete Login-Meldung`).toMatch(/Benutzername oder Passwort falsch/i);
				const msg = (body.match(/Benutzername oder Passwort falsch/i) || [''])[0].toLowerCase();
				if (firstMessage === null) firstMessage = msg;
				else expect(msg, `${c.label}: Login-Fehlermeldung unterscheidet Benutzertypen`).toBe(firstMessage);
				const setCookie = String(resp.headers()['set-cookie'] || '');
				expect(setCookie, `${c.label}: Login-Fehlschlag setzt Session-Cookie`).not.toMatch(/_session_id=/i);
			}
		} finally {
			await ctx.close();
		}
	});

	test('alle Seiten: kaputte JSON-/Binär-/Riesen-POST-Bodies und Content-Type-Chaos ohne Crash/DB-Änderung', async ({ browser, page }) => {
		test.setTimeout(900000);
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
		const publicCtx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
		try {
			const pub = await publicCtx.newPage();
			const publicRoutes = await discoverPublicRoutes(pub, { baseURL });
			const authReq = page.context().request;
			const unauthReq = publicCtx.request;
			const bodies = [
				{ headers: { 'Content-Type': 'application/json' }, data: '{"kaputt": ' },
				{ headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, data: 'a[]=1&a[x]=2&%00=%FF&broken=%' },
				{ headers: { 'Content-Type': 'text/plain' }, data: 'E2E'.repeat(20000) }
			];
			const targets = [
				...pages.map((p) => ({ label: 'admin/' + p.file, url: `admin?page=${p.id}`, req: authReq })),
				...publicRoutes.map((r) => ({ label: 'public/' + r, url: r, req: unauthReq }))
			];
			for (const t of targets) {
				for (const b of bodies) {
					const resp = await t.req.fetch(t.url, { method: 'POST', headers: b.headers, data: b.data, failOnStatusCode: false, maxRedirects: 5 });
					const body = await resp.text();
					expect(resp.status(), `${t.label}: POST kaputter Body HTTP-Status`).toBeLessThan(500);
					expect(body, `${t.label}: POST kaputter Body PHP/SQL-Fehler`).not.toMatch(BAD);
					expect(String(body).replace(/="[^"]*"/g, '=""').replace(/='[^']*'/g, "=''"), `${t.label}: POST kaputter Body XSS`).not.toContain('<script>window.__xss=1</script>');
				}
			}
			const after = await counts();
			expect(after, 'Kaputte POST-Bodies haben DB-Daten verändert').toEqual(before);
		} finally {
			await publicCtx.close();
		}
	});

	test('alle Download-/Asset-Endpunkte: Range-, If-*, Accept-Encoding- und HEAD-Chaos ohne 5xx/Leak', async ({ request }) => {
		test.setTimeout(300000);
		const event = (await dbQuery(`SELECT id FROM veranstaltung ORDER BY id LIMIT 1`))[0];
		const urls = [
			'logo.php', 'favicon.ico', 'manifest.webmanifest', 'sw.js', 'offline.html', 'robots.txt',
			'front.pdf', `ical.php?veranstaltung=${Number(event.id)}`, `event_file.php?veranstaltung=${Number(event.id)}`,
			'search.php?term=E2E', 'api.php'
		];
		const headerSets = [
			{ Range: 'bytes=0-10' },
			{ Range: 'bytes=999999999999-' },
			{ Range: 'bytes=-1' },
			{ Range: 'bytes=abc-def' },
			{ 'If-Modified-Since': 'not-a-date' },
			{ 'If-None-Match': '"e2e-nonexistent"' },
			{ 'Accept-Encoding': 'gzip, br, deflate, identity' },
			{ 'Accept': 'application/json,text/html;q=0.1,*/*;q=0' }
		];
		for (const url of urls) {
			for (const headers of headerSets) {
				const resp = await request.get(url, { headers, failOnStatusCode: false, maxRedirects: 5 });
				const body = await resp.text().catch(() => '');
				expect(resp.status(), `${url} ${JSON.stringify(headers)}: HTTP-Status`).toBeLessThan(500);
				expect(body, `${url} ${JSON.stringify(headers)}: PHP/SQL-Fehler`).not.toMatch(BAD);
				expect(body, `${url} ${JSON.stringify(headers)}: Pfad-Leak`).not.toMatch(/\/var\/www\/|root:x:0:0/);
			}
			const head = await request.fetch(url, { method: 'HEAD', failOnStatusCode: false, maxRedirects: 5 });
			expect(head.status(), `${url} HEAD: HTTP-Status`).toBeLessThan(500);
		}
	});

	test('alle Seiten: manipulierte/ungültige Cookies (JSON, serialize, XSS, SQLi, Binär) ohne Crash oder XSS-Ausführung', async ({ browser, page }) => {
		test.setTimeout(900000);
		const badValues = [
			'%22%7Bkaputt%22',
			'a%3A1%3A%7Bi%3A0%3Bs%3A99%3A%22x%22%3B%7D',
			'1%2C%2C2%2Cabc%2C%3Cscript%3Ewindow.__xss%3D1%3C%2Fscript%3E',
			'%27%20OR%201%3D1%20--%20',
			'%22%3E%3Cimg%20src%3Dx%20onerror%3D%22window.__xss%3D1%22%3E%3Cstyle%3E%23vvz-e2e-css-inject%7Bdisplay%3Anone%7D%3C%2Fstyle%3E',
			'%00%FF%FE'
		];
		const cookieNames = ['absolviertepruefungsleistungen', 'geplante_pruefungsleistungen', 'additiver_stundenplan', 'save_cookies', 'Name', 'Vorname', 'Matrikulnummer', 'Pruefungsnummer'];
		const publicCtx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
		try {
			const pub = await publicCtx.newPage();
			const publicRoutes = await discoverPublicRoutes(pub, { baseURL });
			const publicTargets = [...new Set([...publicRoutes, 'docs?id=0', 'startseite?veranstaltung=' + Number((await dbQuery('SELECT id FROM veranstaltung ORDER BY id LIMIT 1'))[0].id)])];
			for (const bad of badValues) {
				await publicCtx.clearCookies();
				await publicCtx.addCookies(cookieNames.map((name) => ({ name, value: bad, url: baseURL })));
				for (const route of publicTargets) {
					const resp = await pub.goto(route, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
					await assertNoPhpFailure(pub, resp, { allowAlerts: true });
					const state = await pub.evaluate(() => ({
						xss: window.__xss,
						marker: !!document.getElementById('vvz-e2e-css-inject'),
						script: Array.from(document.querySelectorAll('script')).some((s) => (s.textContent || '').includes('window.__xss=1')),
						img: !!document.querySelector('img[src="x"]')
					}));
					expect(state, `Cookie-Payload "${bad.slice(0, 30)}" auf ${route} ausgeführt/ungesichert`).toEqual({ xss: undefined, marker: false, script: false, img: false });
				}
			}
		} finally {
			await publicCtx.close();
		}
		// Admin-Seiten mit manipulierten Cookies (Session-Cookie bleibt unangetastet).
		for (const bad of badValues.slice(0, 3)) {
			await page.context().addCookies(cookieNames.map((name) => ({ name, value: bad, url: baseURL })));
			for (const p of pages.slice(0, 15)) {
				const resp = await page.goto(`admin?page=${p.id}`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
				await assertNoPhpFailure(page, resp, { allowAlerts: true });
				expect(await page.evaluate(() => window.__xss), `Admin-Cookie-Payload auf ${p.file} ausgeführt`).toBeUndefined();
			}
		}
	});
});
