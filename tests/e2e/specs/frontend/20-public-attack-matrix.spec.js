const { test, expect } = require('../../fixtures');
const { meta, assertNoPhpFailure, dbQuery } = require('../../helpers');

const baseURL = process.env.E2E_BASE_URL || meta.baseURL || 'http://127.0.0.1/v/fakeuni/';
const BAD_RESPONSE = /Fatal error|Parse error|Warning:|Notice:|Deprecated:|Uncaught (TypeError|Error)|Call to undefined|mysqli_sql_exception|Undefined (array key|variable|property|index)|Trying to access array offset on|Cannot access offset|Attempt to read property|foreach\(\) argument must be of type|count\(\): Argument #1|implode\(\): Argument #1|SQL syntax|You have an error in your SQL|Stack trace:|#0 \/|\/var\/www\//i;

function expectPublicClean(resp, body, label) {
	expect(resp.status(), `${label}: HTTP-Status`).toBeLessThan(500);
	expect(body, `${label}: PHP-/SQL-/Stack-Fehler`).not.toMatch(BAD_RESPONSE);
	expect(body, `${label}: Pfad-Leak`).not.toMatch(/\/var\/www\/|Stack trace:/i);
	expect(String(body).replace(/="[^"]*"/g, '=""').replace(/='[^']*'/g, "=''"), `${label}: unescaped XSS-Payload`).not.toContain('<script>window.__xss=1</script>');
}

test.describe('Öffentliche Angriffsmatrix: alle Seiten, Parameter, Methoden, Links und Dateien', () => {
	test.use({ storageState: { cookies: [], origins: [] } });

	test('jede öffentliche Seite mit Query-Chaos, Arrays, Nullbytes, XSS/SQLi/Template/Format-Payloads', async ({ request }) => {
		test.setTimeout(900000);
		const routes = [
			'startseite', 'faq', 'faq.php', 'docs', 'docs.php', 'kontakt', 'kontakt.php',
			'impressum', 'impressum.php', 'zeitraster', 'zeitraster.php', 'api', 'api.php',
			'search.php', 'event_file.php', 'logo.php', 'pruefungsnummer_info.php',
			'print_graph.php', 'ical.php', 'manifest.webmanifest', 'sw.js', 'offline.html',
			'robots.txt', '404.php'
		];
		const queries = [
			'?zz_e2e[]=1',
			'?zz_e2e[a][b]=1',
			'?zz_e2e=%00',
			'?zz_e2e=%FF%FE%C0%AF',
			'?zz_e2e=%22%3E%3Cscript%3Ewindow.__xss%3D1%3C%2Fscript%3E',
			'?zz_e2e=' + 'A'.repeat(2048),
			'?zz_e2e=%0d%0aSet-Cookie%3A%20x%3Dy',
			'?search[]=x',
			'?term[]=x',
			'?id[]=1',
			'?id=-1',
			'?id=0',
			'?id=999999999999999999999999',
			'?id=abc%00def',
			'?semester[]=1',
			'?semester=abc',
			'?studiengang[]=1',
			'?vltitel[]=x',
			'?gebaeude[]=1',
			'?raum[]=1',
			'?dozent[]=1',
			'?institut[]=1',
			'?veranstaltung[]=1',
			'?pruefungsnummer_id[]=1',
			'?limit[]=10',
			'?auth_code[]=x',
			'?search=%27%20OR%20%271%27%3D%271',
			'?search=%22%3E%3Cimg%20src%3Dx%20onerror%3D%22window.__xss%3D1%22%3E',
			'?search={{7*7}}',
			'?search=${7*7}',
			'?search=%25s%25s%25n',
			'?search=..%2F..%2F..%2Fetc%2Fpasswd',
			'?search=a&search[]=b'
		];
		let count = 0;
		for (const route of routes) {
			for (const query of queries) {
				const url = route + query;
				const resp = await request.get(url, { failOnStatusCode: false, maxRedirects: 5 });
				const body = await resp.text();
				expectPublicClean(resp, body, url);
				count++;
			}
		}
		if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[attack-public] ${routes.length} Routen x ${queries.length} Query-Angriffe = ${count}`);
	});

	test('alle öffentlichen Seiten: falsche HTTP-Methoden mit Chaotic-Headern ändern keine DB-Daten', async ({ browser }) => {
		test.setTimeout(900000);
		const ctx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
		const routes = [
			'startseite', 'faq', 'docs', 'kontakt', 'impressum', 'zeitraster', 'api',
			'search.php', 'ical.php', 'event_file.php', 'logo.php', 'pruefungsnummer_info.php',
			'print_graph.php', 'manifest.webmanifest', 'sw.js', 'offline.html', '404.php'
		];
		const tables = ['gebaeude', 'faq', 'users', 'veranstaltung', 'dozent', 'page', 'role'];
		const counts = async () => {
			const out = {};
			for (const t of tables) {
				const rows = await dbQuery(`SELECT COUNT(*) AS c FROM \`${t}\``);
				out[t] = Number(rows[0] ? rows[0].c : 0);
			}
			return out;
		};
		try {
			const req = ctx.request;
			const before = await counts();
			const methods = ['HEAD', 'OPTIONS', 'POST', 'PUT', 'PATCH', 'DELETE'];
			for (const route of routes) {
				for (const method of methods) {
					const resp = await req.fetch(route, {
						method,
						failOnStatusCode: false,
						maxRedirects: 5,
						headers: {
							'X-HTTP-Method-Override': method === 'POST' ? 'DELETE' : method,
							'X-Forwarded-For': "127.0.0.1' OR 1=1 -- ",
							'X-Real-IP': '<script>window.__xss=1</script>',
							'Referer': 'http://127.0.0.1/v/fakeuni/"><script>window.__xss=1</script>',
							'User-Agent': 'E2E-Public-Attack/' + 'U'.repeat(1024)
						}
					});
					const body = method === 'HEAD' ? '' : await resp.text();
					expect(resp.status(), `${method} ${route}: HTTP-Status`).toBeLessThan(500);
					if (body) expectPublicClean(resp, body, `${method} ${route}`);
				}
			}
			const after = await counts();
			expect(after, 'Öffentliche Methoden/Header haben DB-Daten verändert').toEqual(before);
		} finally {
			await ctx.close();
		}
	});

	test('alle öffentlichen HTML-Seiten: DOM-/Form-Invarianten und erreichbare interne Links/Assets', async ({ browser }) => {
		test.setTimeout(900000);
		const ctx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
		const page = await ctx.newPage();
		const htmlRoutes = ['startseite', 'faq', 'docs', 'kontakt', 'impressum', 'zeitraster', 'api', '404.php'];
		const issues = [];
		const urls = new Map();
		try {
			for (const route of htmlRoutes) {
				const resp = await page.goto(route, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
				await assertNoPhpFailure(page, resp);
				const pageInfo = await page.evaluate(() => {
					const out = [];
					const ids = new Map();
					for (const el of document.querySelectorAll('[id]')) {
						const id = el.getAttribute('id');
						if (!id) continue;
						if (!ids.has(id)) ids.set(id, []);
						ids.get(id).push(el.tagName.toLowerCase());
					}
					for (const [id, tags] of ids) {
						if (tags.length > 1) out.push(`doppelte DOM-ID "${id}" (${tags.join(', ')})`);
					}
					document.querySelectorAll('form').forEach((form, idx) => {
						const action = form.getAttribute('action') || '';
						const method = (form.getAttribute('method') || '').toLowerCase();
						const hiddenNames = Array.from(form.querySelectorAll('input[type="hidden"]')).map((x) => x.getAttribute('name') || '');
						const text = (form.innerText || '').slice(0, 1500);
						const mutating = hiddenNames.some((n) => /^(create_|update_|delete|new_user|import_|upload|commit_)/.test(n)) || /Speichern|Löschen|Anlegen|Hinzufügen|Importieren|Hochladen|Absenden|Ändern/i.test(text);
						const label = `form #${idx} action="${action}"`;
						if (mutating && method !== 'post') out.push(`${label}: veränderndes Formular ohne method=post`);
						if (/^\s*javascript:/i.test(action)) out.push(`${label}: action mit javascript:-URL`);
						if (form.querySelector('input[type="file"]') && !/^multipart\/form-data/i.test(form.getAttribute('enctype') || '')) out.push(`${label}: Datei-Upload ohne enctype=multipart/form-data`);
						form.querySelectorAll('button:not([type])').forEach((b) => out.push(`${label}: <button> ohne type: "${(b.innerText || b.value || '').trim().slice(0, 50)}"`));
						form.querySelectorAll('input:not([type="submit"]):not([type="button"]):not([type="reset"]):not([type="image"]), select, textarea').forEach((el) => {
							if (!el.disabled && !el.getAttribute('name')) out.push(`${label}: <${el.tagName.toLowerCase()}> ohne name`);
						});
					});
					const links = [];
					const skip = /(?:^#|^javascript:|^mailto:|^tel:)/i;
					for (const el of document.querySelectorAll('a[href], link[href], script[src], img[src], source[src]')) {
						const raw = el.getAttribute('href') || el.getAttribute('src') || '';
						if (!raw || skip.test(raw)) continue;
						try {
							const u = new URL(raw, location.href);
							if (u.origin !== location.origin || !/^https?:$/.test(u.protocol)) continue;
							const rel = u.pathname + u.search;
							if (/logout|abmelden|delete|loeschen|löschen|reset|initialdatensatz|new_demo_uni/i.test(rel)) continue;
							links.push(rel);
						} catch (e) {}
					}
					return { out, links };
				});
				for (const issue of pageInfo.out) issues.push(`${route}: ${issue}`);
				for (const link of pageInfo.links) if (!urls.has(link)) urls.set(link, route);
			}

			const req = ctx.request;
			for (const [url, from] of urls) {
				const resp = await req.get(url, { failOnStatusCode: false, maxRedirects: 5 });
				const body = await resp.text().catch(() => '');
				if (resp.status() >= 400) issues.push(`${from} -> ${url}: HTTP ${resp.status()} (Link/Asset nicht erreichbar)`);
				const ct = String(resp.headers()['content-type'] || '').toLowerCase();
				const isText = ct.includes('text/html') || ct.includes('application/xhtml') || ct.includes('application/json') || ct.startsWith('text/plain');
				if (isText && BAD_RESPONSE.test(body)) issues.push(`${from} -> ${url}: PHP/SQL/Stack-Fehler im Response`);
				if (isText && /\/var\/www\/|Stack trace:/i.test(body)) issues.push(`${from} -> ${url}: Pfad-/Stack-Leak`);
			}
			expect(issues, `Probleme bei öffentlichen Seiten/Links/Formularen:\n${issues.slice(0, 80).join('\n')}`).toEqual([]);
			if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[public-links] ${urls.size} interne Links/Assets von ${htmlRoutes.length} Seiten geprüft`);
		} finally {
			await ctx.close();
		}
	});

	test('direkte Dateien/Verzeichnisse, 404-Fuzz und Security-Header aller öffentlichen Seiten', async ({ request }) => {
		test.setTimeout(300000);
		const sensitive = [
			'.env', '.git/config', '.htaccess', 'composer.json', 'package.json',
			'functions.php', 'mysql.php', 'config.php', 'backup_export.php',
			'import_script.php', 'sql_datenbanken.php', 'query_analyzer.php',
			'data/', 'pages/', 'tests/', 'tests/e2e/', 'testsuite.php', 'testing.php',
			'vendor/', 'node_modules/'
		];
		for (const path of sensitive) {
			const resp = await request.get(path, { failOnStatusCode: false, maxRedirects: 5 });
			const body = await resp.text().catch(() => '');
			expect(resp.status(), `${path}: darf nicht 5xx liefern`).toBeLessThan(500);
			expect(body, `${path}: Verzeichnislisting`).not.toMatch(/Index of \//i);
			expect(body, `${path}: PHP-Quellcode/Secrets geleakt`).not.toMatch(/<\?php|DB_PASS|db_password|\$dbh\s*=|mysqli_connect\(/i);
			if (/\.(env|json)$/.test(path) || path.includes('.git') || path.endsWith('/')) {
				expect(resp.status(), `${path}: sensible Datei/Verzeichnis darf nicht 200 sein`).not.toBe(200);
			}
		}
		const badRoutes = [
			'nicht-existent-' + Date.now().toString(36),
			'pages/doesnotexist.php',
			'data/doesnotexist.js',
			'v/fakeuni/../fakeuni/startseite',
			'%2e%2e/%2e%2e/etc/passwd',
			'startseite%00.php',
			'a/'.repeat(300) + 'ende',
			'404.php?code=999999999999999999999999',
		];
		for (const path of badRoutes) {
			const resp = await request.get(path, { failOnStatusCode: false, maxRedirects: 5 });
			const body = await resp.text().catch(() => '');
			expect(resp.status(), `${path}: HTTP-Status`).toBeLessThan(500);
			expect(body, `${path}: PHP/SQL-Fehler`).not.toMatch(BAD_RESPONSE);
			expect(body, `${path}: Pfad-Leak`).not.toContain('/var/www/');
			expect(body, `${path}: /etc/passwd geleakt`).not.toContain('root:x:0:0');
		}
		const headerRoutes = ['startseite', 'faq', 'docs', 'kontakt', 'impressum', 'zeitraster', 'api', '404.php', 'search.php', 'ical.php'];
		for (const route of headerRoutes) {
			const resp = await request.get(route, { failOnStatusCode: false, maxRedirects: 5 });
			const h = resp.headers();
			expect(h['x-content-type-options'], `${route}: X-Content-Type-Options`).toBe('nosniff');
			expect(h['x-frame-options'], `${route}: X-Frame-Options`).toBe('SAMEORIGIN');
			expect(h['referrer-policy'], `${route}: Referrer-Policy`).toBe('strict-origin-when-cross-origin');
			expect(h['permissions-policy'], `${route}: Permissions-Policy`).toContain('geolocation=()');
		}
	});

	test('error.php liefert die erwartete sichere 500-Fehlerseite ohne PHP-/Stack-Leaks', async ({ request }) => {
		for (const url of ['error.php', 'error.php?zz_e2e[]=1', 'error.php?code[]=500', 'error.php?x=%00%27%22%3Cscript%3E']) {
			const resp = await request.get(url, { failOnStatusCode: false, maxRedirects: 5 });
			const body = await resp.text();
			expect(resp.status(), `${url}: erwarteter Fehlerstatus`).toBe(500);
			expect(body, `${url}: eigene Fehlerseite fehlt`).toContain('Da ist unser Server kurz ausgerutscht');
			expect(body, `${url}: PHP-/SQL-/Stack-Fehler`).not.toMatch(BAD_RESPONSE);
			expect(body, `${url}: Pfad-Leak`).not.toContain('/var/www/');
			const h = resp.headers();
			expect(h['x-content-type-options'], `${url}: X-Content-Type-Options`).toBe('nosniff');
			expect(h['x-frame-options'], `${url}: X-Frame-Options`).toBe('SAMEORIGIN');
		}
	});
});
