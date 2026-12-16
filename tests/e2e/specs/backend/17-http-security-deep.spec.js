const crypto = require('crypto');
const { test, expect } = require('../../fixtures');
const { pages, meta, assertNoPhpFailure, dbQuery, dbLookup, discoverPublicRoutes, discoverPublicParams, progressLogger } = require('../../helpers');

const baseURL = process.env.E2E_BASE_URL || meta.baseURL || 'http://127.0.0.1/v/fakeuni/';
const BAD_RESPONSE = /Fatal error|Parse error|Warning:|Notice:|Deprecated:|Uncaught (TypeError|Error)|Call to undefined|mysqli_sql_exception|Undefined (array key|variable|property|index)|Trying to access array offset on|Cannot access offset|Attempt to read property|SQL syntax|You have an error in your SQL|Stack trace:|#0 \/|\/var\/www\//i;
const CSS_MARKER = 'vvz-e2e-css-inject';
const PUBLIC_ROUTES = [
	'startseite', 'faq', 'faq.php', 'docs', 'docs.php', 'kontakt', 'kontakt.php',
	'impressum', 'impressum.php', 'zeitraster', 'zeitraster.php', 'api', 'api.php',
	'search.php', 'event_file.php', 'logo.php', 'pruefungsnummer_info.php',
	'print_graph.php', 'ical.php', 'manifest.webmanifest', 'sw.js', 'offline.html',
	'robots.txt', '404.php'
];
const REDIRECT_PARAMS = ['redirect', 'redirect_url', 'redirect_to', 'url', 'next', 'return', 'return_to', 'return_url', 'referer', 'referrer', 'target', 'goto', 'back', 'continue', 'dest', 'destination', 'r'];

function sqlStr(value) {
	return "'" + String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
}
function dangerousParam(name) {
	return /^(delete|loeschen|löschen|delete_for_sure|reset|initialdatensatz|new_demo_uni|action|submit|confirm|abmelden|logout)/i.test(String(name));
}
function selectRepresentativeNames(fieldsByPage, samplesPerGroup = 2, maxParams = 0) {
	const selectedNames = new Set();
	const patternCounts = new Map();
	for (const info of fieldsByPage) {
		for (const name of info.names) {
			const pattern = String(name).replace(/\d+/g, '#');
			const seen = patternCounts.get(pattern) || 0;
			if (seen >= samplesPerGroup) continue;
			patternCounts.set(pattern, seen + 1);
			selectedNames.add(name);
			if (maxParams && selectedNames.size >= maxParams) return selectedNames;
		}
	}
	return selectedNames;
}
function expectCleanBase(resp, body, label) {
	expect(resp.status(), `${label}: HTTP-Status`).toBeLessThan(500);
	expect(body, `${label}: PHP-/SQL-/Stack-Fehler`).not.toMatch(BAD_RESPONSE);
	expect(body, `${label}: Pfad-/Quellcode-Leak`).not.toMatch(/root:x:0:0|<\?php|\/var\/www\//i);
}

test.describe('HTTP-/Session-/Exposure-Sicherheitstiefentests über alle Seiten', () => {
	test('alle Admin- und öffentlichen Seiten: CORS, TRACE, OPTIONS, Server-Header', async ({ browser, page }) => {
		test.setTimeout(900000);
		const authReq = page.context().request;
		const unauth = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
		try {
			const unauthReq = unauth.request;
			const publicPage = await unauth.newPage();
			const publicRoutes = await discoverPublicRoutes(publicPage, { baseURL, extraSeeds: PUBLIC_ROUTES });
			await publicPage.close();
			const targets = [
				...pages.map((p) => ({ label: 'admin/' + p.file, url: `admin?page=${p.id}`, req: authReq })),
				...publicRoutes.map((r) => ({ label: 'public/' + r, url: r, req: unauthReq }))
			];
			for (const t of targets) {
				const g = await t.req.get(t.url, {
					failOnStatusCode: false,
					maxRedirects: 5,
					headers: { Origin: 'https://evil.example', 'Sec-Fetch-Site': 'cross-site' }
				});
				const body = await g.text();
				expectCleanBase(g, body, `CORS GET ${t.label}`);
				const h = g.headers();
				const acao = String(h['access-control-allow-origin'] || '');
				if (acao) {
					expect(acao, `${t.label}: wildcard/fremde CORS-Origin`).not.toBe('*');
					expect(acao, `${t.label}: fremde CORS-Origin reflektiert`).not.toMatch(/evil\.example/i);
				}
				expect(String(h['access-control-allow-credentials'] || ''), `${t.label}: CORS mit Credentials`).not.toBe('true');
				expect(String(h['x-powered-by'] || ''), `${t.label}: X-Powered-By verrät PHP`).not.toMatch(/PHP/i);

				const options = await t.req.fetch(t.url, { method: 'OPTIONS', failOnStatusCode: false, maxRedirects: 5, headers: { Origin: 'https://evil.example' } });
				expect(options.status(), `${t.label}: OPTIONS 5xx`).toBeLessThan(500);
				const oh = options.headers();
				const oacao = String(oh['access-control-allow-origin'] || '');
				if (oacao) expect(oacao, `${t.label}: OPTIONS CORS wildcard/fremd`).not.toMatch(/^(?:\*|https:\/\/evil\.example)$/i);

				let trace;
				try {
					trace = await t.req.fetch(t.url, { method: 'TRACE', failOnStatusCode: false, maxRedirects: 0 });
				} catch (e) {
					throw new Error(`${t.label}: TRACE-Request warf Fehler: ${e && e.message ? e.message : e}`);
				}
				expect(trace.status(), `${t.label}: TRACE darf nicht erfolgreich sein`).not.toBe(200);
				expect(trace.status(), `${t.label}: TRACE 500`).not.toBe(500);
			}
		} finally {
			await unauth.close();
		}
	});

	test('Session-Sicherheit: Zufälligkeit, Fixation, Logout invalidiert alle Geräte, Passwort-Hashing', async ({ browser }) => {
		test.setTimeout(600000);
		const stamp = Date.now().toString(36);
		const username = `e2e_session_${stamp}`;
		const salt = `e2esalt_${stamp}`;
		const hash = crypto.createHash('sha256').update('test' + salt).digest('hex');
		const roleRows = await dbQuery("SELECT id FROM role WHERE name = 'Administrator' LIMIT 1");
		const roleId = roleRows.length ? Number(roleRows[0].id) : 1;
		let userId = null;
		const login = async (ctx) => {
			const p = await ctx.newPage();
			await p.goto('admin', { waitUntil: 'domcontentloaded' });
			await p.locator('input[name="username"]').fill(username);
			await p.locator('input[name="password"]').fill('test');
			await Promise.all([
				p.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
				p.locator('input[type="submit"][value="Anmelden"]').click()
			]);
			await p.waitForLoadState('domcontentloaded').catch(() => {});
			await assertNoPhpFailure(p);
			return p;
		};
		const cleanup = async () => {
			if (userId) {
				try { await dbQuery(`DELETE FROM session_ids WHERE user_id = ${Number(userId)}`); } catch (e) {}
				try { await dbQuery(`DELETE FROM role_to_user WHERE user_id = ${Number(userId)}`); } catch (e) {}
				try { await dbQuery(`DELETE FROM users WHERE id = ${Number(userId)}`); } catch (e) {}
			}
		};
		const contexts = [];
		try {
			await dbQuery(`INSERT INTO users (username, password_sha256, salt, dozent_id, institut_id, enabled, barrierefrei, accepted_public_data) VALUES (${sqlStr(username)}, ${sqlStr(hash)}, ${sqlStr(salt)}, NULL, 1, '1', '1', '1')`);
			const userRows = await dbLookup('users', { username });
			expect(userRows.length, 'Session-Testbenutzer nicht angelegt').toBe(1);
			userId = Number(userRows[0].id);
			await dbQuery(`INSERT INTO role_to_user (role_id, user_id) VALUES (${Number(roleId)}, ${Number(userId)})`);

			const ctxA = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
			const ctxB = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
			contexts.push(ctxA, ctxB);
			const pA = await login(ctxA);
			const pB = await login(ctxB);
			expect(await pA.locator('a[href="logout.php"]').count(), 'Login A fehlgeschlagen').toBeGreaterThan(0);
			expect(await pB.locator('a[href="logout.php"]').count(), 'Login B fehlgeschlagen').toBeGreaterThan(0);
			const cookiesA = await ctxA.cookies();
			const cookiesB = await ctxB.cookies();
			const cA = cookiesA.find((c) => /_session_id$/.test(c.name));
			const cB = cookiesB.find((c) => /_session_id$/.test(c.name));
			expect(cA, 'Session-Cookie A fehlt').toBeTruthy();
			expect(cB, 'Session-Cookie B fehlt').toBeTruthy();
			expect(cA.value.length, 'Session-ID zu kurz').toBeGreaterThanOrEqual(32);
			expect(cA.value, 'Zwei Logins erzeugen dieselbe Session-ID').not.toBe(cB.value);
			expect(cA.httpOnly, 'Session-Cookie A nicht HttpOnly').toBe(true);
			expect(cB.httpOnly, 'Session-Cookie B nicht HttpOnly').toBe(true);

			await pA.goto('logout.php', { waitUntil: 'domcontentloaded' });
			const pB2 = await ctxB.newPage();
			await pB2.goto('admin', { waitUntil: 'domcontentloaded' });
			await assertNoPhpFailure(pB2);
			expect(await pB2.locator('a[href="logout.php"]').count(), 'Logout A invalidiert Session B nicht').toBe(0);
			expect(await pB2.locator('input[name="password"]').count(), 'Session B wurde nicht abgemeldet').toBeGreaterThan(0);

			const ctxC = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
			contexts.push(ctxC);
			await ctxC.addCookies([{ name: cA.name, value: 'attackerfixed1234567890attackerfixed1234567890', url: baseURL }]);
			const pC = await login(ctxC);
			const cC = (await ctxC.cookies()).find((c) => c.name === cA.name);
			expect(cC, 'Session-Cookie nach Fixation-Versuch fehlt').toBeTruthy();
			expect(cC.value, 'Session-Fixation: Angreifer-Cookie blieb gültig').not.toContain('attackerfixed');
			expect(cC.value.length).toBeGreaterThanOrEqual(32);
			expect(await pC.locator('a[href="logout.php"]').count(), 'Login nach Fixation-Versuch fehlgeschlagen').toBeGreaterThan(0);

			// Gefälschte / manipulierte / SQLi-Session-Cookies dürfen keinen Zugriff geben.
			const forgedValues = [
				'sqli' + "' OR 1=1 -- ",
				'tampered_' + cC.value.slice(0, -1) + (cC.value.slice(-1) === 'A' ? 'B' : 'A'),
				'X'.repeat(256)
			];
			for (const fv of forgedValues) {
				const ctxF = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
				contexts.push(ctxF);
				await ctxF.addCookies([{ name: cA.name, value: encodeURIComponent(fv), url: baseURL }]);
				const pf = await ctxF.newPage();
				await pf.goto('admin', { waitUntil: 'domcontentloaded' });
				await assertNoPhpFailure(pf);
				expect(await pf.locator('a[href="logout.php"]').count(), 'Gefälschtes Session-Cookie akzeptiert').toBe(0);
				expect(await pf.locator('input[name="password"]').count(), 'Login-Formular bei gefälschtem Cookie fehlt').toBeGreaterThan(0);
			}

			const adminRows = await dbLookup('users', { id: 1 });
			expect(adminRows.length, 'Admin-Benutzer fehlt').toBe(1);
			expect(String(adminRows[0].password_sha256 || ''), 'Passwort nicht als SHA-256-Hash gespeichert').toMatch(/^[0-9a-f]{64}$/i);
			expect(String(adminRows[0].password_sha256 || '').toLowerCase()).not.toBe(crypto.createHash('sha256').update('test').digest('hex'));
			expect(String(adminRows[0].salt || '').length, 'Passwort-Salt fehlt').toBeGreaterThan(0);
			const cols = await dbQuery('SHOW COLUMNS FROM users');
			const plainCols = cols.map((c) => String(c.Field || c.field || '')).filter((n) => /^(password|passwort|plain_password)$/i.test(n));
			expect(plainCols, 'Klartext-Passwortspalte in users gefunden').toEqual([]);
		} finally {
			for (const c of contexts) await c.close().catch(() => {});
			await cleanup();
		}
	});

	test('alle Seiten/Parameter: Open-Redirect, Location-Header und Host-Header-Injection', async ({ browser, page }) => {
		test.setTimeout(1200000);
		const adminFields = [];
		for (const p of pages) {
			await page.goto(`admin?page=${p.id}`, { waitUntil: 'domcontentloaded' });
			await assertNoPhpFailure(page);
			const names = await page.evaluate(() => Array.from(new Set(Array.from(document.querySelectorAll('input[name],select[name],textarea[name]')).map((e) => e.getAttribute('name')).filter(Boolean))));
			adminFields.push({ page: p, names: Array.from(new Set([...names.filter((n) => !dangerousParam(n)), ...REDIRECT_PARAMS])) });
		}
		const unauth = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
		const up = await unauth.newPage();
		const publicNames = new Set(REDIRECT_PARAMS);
		let publicRoutes = PUBLIC_ROUTES;
		try {
			publicRoutes = await discoverPublicRoutes(up, { baseURL, extraSeeds: PUBLIC_ROUTES });
			for (const n of await discoverPublicParams(up, publicRoutes)) if (!dangerousParam(n)) publicNames.add(n);
		} finally {
			await up.close();
		}
		const authReq = page.context().request;
		const unauthReq = unauth.request;
		const redirectPayloads = ['https://evil.example/e2e?x=1', '//evil.example/e2e'];
		const singlePayload = 'https://evil.example/e2e?x=1';
		const checkLocation = (resp, label) => {
			const loc = String(resp.headers()['location'] || '');
			if (!loc) return;
			expect(loc, `${label}: Location enthält evil.example`).not.toMatch(/evil\.example/i);
			try {
				const u = new URL(loc, baseURL);
				expect(u.hostname, `${label}: Redirect auf fremden Host`).not.toBe('evil.example');
			} catch (e) {}
		};
		try {
			const before = await dbQuery('SELECT COUNT(*) AS c FROM gebaeude');
			const samplesRaw = process.env.E2E_INJECTION_SAMPLES_PER_GROUP;
			const samplesPerGroup = samplesRaw === undefined || samplesRaw === '' ? 2 : Math.max(1, Number(samplesRaw) || 1);
			const maxParamsRaw = process.env.E2E_MAX_INJECTION_PARAMS;
			const maxParams = maxParamsRaw === undefined || maxParamsRaw === '' ? 0 : Math.max(0, Number(maxParamsRaw) || 0);
			const maxReqRaw = process.env.E2E_MAX_INJECTION_REQUESTS;
			const maxRequests = maxReqRaw === undefined || maxReqRaw === '' ? 500 : (/^(?:all|unlimited|0)$/i.test(String(maxReqRaw).trim()) ? 0 : Math.max(0, Number(maxReqRaw) || 0));
			const selectedAdminNames = selectRepresentativeNames(adminFields, samplesPerGroup, maxParams);
			const selectedAdminFields = adminFields
				.map((info) => ({ page: info.page, names: info.names.filter((n) => selectedAdminNames.has(n)) }))
				.filter((info) => info.names.length > 0);
			const groups = [];
			for (const info of selectedAdminFields) {
				const pageTasks = [];
				for (const name of info.names) {
					const pls = REDIRECT_PARAMS.includes(name) ? redirectPayloads : [singlePayload];
					for (const payload of pls) {
						const url = `admin?page=${info.page.id}&${encodeURIComponent(name)}=${encodeURIComponent(payload)}`;
						pageTasks.push(async () => {
							const rAuth = await authReq.get(url, { failOnStatusCode: false, maxRedirects: 0 });
							expectCleanBase(rAuth, await rAuth.text(), `redirect auth admin/${info.page.file} ${name}`);
							checkLocation(rAuth, `auth admin/${info.page.file} ${name}`);
							checked++; progress(checked, `Admin-Seite „${info.page.name || info.page.file}“ · Parameter „${name}“ · Redirect-Ziel prüfen`);
						});
					}
				}
				if (pageTasks.length) groups.push(pageTasks);
			}
			for (const route of publicRoutes) {
				const routeTasks = [];
				for (const name of publicNames) {
					const pls = REDIRECT_PARAMS.includes(name) ? redirectPayloads : [singlePayload];
					for (const payload of pls) {
						const url = `${route}?${encodeURIComponent(name)}=${encodeURIComponent(payload)}`;
						routeTasks.push(async () => {
							const r = await unauthReq.get(url, { failOnStatusCode: false, maxRedirects: 0 });
							expectCleanBase(r, await r.text(), `redirect public/${route} ${name}`);
							checkLocation(r, `public/${route} ${name}`);
							checked++; progress(checked, `Öffentliche Seite ${route} · Parameter „${name}“ · Redirect-Ziel prüfen`);
						});
					}
				}
				if (routeTasks.length) groups.push(routeTasks);
			}
			const interleaved = [];
			let round = 0;
			let more = true;
			while (more) {
				more = false;
				for (const group of groups) {
					if (round < group.length) {
						interleaved.push(group[round]);
						more = true;
					}
				}
				round++;
			}
			const plannedTotal = interleaved.length;
			const tasks = maxRequests > 0 && interleaved.length > maxRequests ? interleaved.slice(0, maxRequests) : interleaved;
			const totalRequests = tasks.length;
			const concurrency = Math.max(1, Number(process.env.E2E_INJECTION_CONCURRENCY || 10));
			console.log(`[progress] Redirect-Matrix: ${totalRequests}/${plannedTotal} Requests über ${pages.length} Admin- und ${publicRoutes.length} öffentliche Seiten (Limit: ${maxRequests || 'aus'}, ${concurrency} parallel) ...`);
			const progress = progressLogger('Redirect-/Host-Header-Angriffe', Math.max(1, totalRequests), Math.max(1, Math.ceil(Math.max(1, totalRequests) / 20)));
			let checked = 0;
			let next = 0;
			const failures = [];
			const workers = Array.from({ length: Math.min(concurrency, tasks.length) }, async () => {
				while (true) {
					const my = next++;
					if (my >= tasks.length || failures.length) break;
					try {
						await tasks[my]();
					} catch (e) {
						failures.push(e);
						break;
					}
				}
			});
			await Promise.all(workers);
			if (failures.length) throw failures[0];
			const after = await dbQuery('SELECT COUNT(*) AS c FROM gebaeude');
			expect(after, 'Redirect-Angriffe haben Daten verändert').toEqual(before);

			for (const headers of [
				{ Host: 'evil.example', 'X-Forwarded-Host': 'evil.example' },
				{ Host: 'evil.example', 'X-Forwarded-Host': 'evil.example', 'X-Forwarded-Proto': 'https' }
			]) {
				const l = await unauthReq.get('logout.php', { headers, failOnStatusCode: false, maxRedirects: 0 });
				expectCleanBase(l, await l.text(), 'Host-Header logout.php');
				checkLocation(l, 'Host-Header logout.php');
				expect(String(l.headers()['location'] || ''), 'logout.php nutzt Host-Header in Location').not.toMatch(/evil\.example/i);
			}
			if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[redirect-security] ${checked} Redirect-Prüfungen über alle Seiten/Parameter`);
		} finally {
			await unauth.close();
		}
	});

	test('alle Seiten: Header-XSS/CRLF, sensible Backupdateien, JSON-Content-Type', async ({ browser, page }) => {
		test.setTimeout(900000);
		const authReq = page.context().request;
		const unauth = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
		try {
			const unauthReq = unauth.request;
			const headerPayload = `"><style>#${CSS_MARKER}{display:none!important}</style><script>window.__xss=1</script><img src=x onerror=window.__xss=1>`;
			const publicPage = await unauth.newPage();
			const publicRoutes = await discoverPublicRoutes(publicPage, { baseURL, extraSeeds: PUBLIC_ROUTES });
			await publicPage.close();
			const targets = [
				...pages.map((p) => ({ label: 'admin/' + p.file, url: `admin?page=${p.id}`, req: authReq })),
				...publicRoutes.map((r) => ({ label: 'public/' + r, url: r, req: unauthReq }))
			];
			for (const t of targets) {
				const resp = await t.req.get(t.url, {
					failOnStatusCode: false,
					maxRedirects: 5,
					headers: {
						'User-Agent': headerPayload,
						'Referer': 'https://evil.example/' + headerPayload,
						'X-Forwarded-For': "127.0.0.1' OR 1=1 -- ",
						'X-Real-IP': headerPayload,
						'Accept-Language': headerPayload
					}
				});
				const body = await resp.text();
				expectCleanBase(resp, body, `Header-Angriff ${t.label}`);
				expect(body, `${t.label}: Header-XSS/CSS unescaped`).not.toMatch(new RegExp(`<style[^>]*>[^<]*${CSS_MARKER}|<script>window\\.__xss=1</script>|<img src=x onerror=window\\.__xss=1`, 'i'));
				expect(resp.headers()['x-e2e-injected'], `${t.label}: Header-Injection`).toBeUndefined();
				expect(String(resp.headers()['set-cookie'] || '')).not.toContain('vvz_e2e_pwn');
			}

			const files = [
				'.git/HEAD', '.git/index', '.git/config', '.env', '.env.local', '.env.production',
				'.htaccess', '.htpasswd', '.DS_Store', 'composer.json', 'composer.lock', 'package.json', 'package-lock.json',
				'config.php~', 'config.php.bak', 'config.php.orig', 'config.php.save', 'config.php.swp',
				'functions.php~', 'functions.php.bak', 'index.php.swp', 'backup.sql', 'dump.sql',
				'database.sql', 'db.sql', 'sql_datenbanken.sql', 'backup.zip', 'backup.tar.gz', 'www.zip',
				'phpinfo.php', 'info.php', 'test.php', 'vendor/autoload.php', 'vendor/composer/installed.json',
				'node_modules/', 'tests/', 'tests/e2e/', 'e2e-artifacts/', 'pages/', 'data/', 'logs/', 'errors/'
			];
			for (const f of files) {
				const resp = await unauthReq.get(f, { failOnStatusCode: false, maxRedirects: 5 });
				const body = await resp.text().catch(() => '');
				expect(resp.status(), `${f}: 5xx`).toBeLessThan(500);
				expect(body, `${f}: Verzeichnislisting`).not.toMatch(/Index of \//i);
				expect(body, `${f}: Quellcode/Secrets geleakt`).not.toMatch(/<\?php|DB_PASS|db_password|\$dbh\s*=|mysqli_connect\(/i);
				if (/\.(env|sql|bak|orig|save|swp|zip|gz|old|log)$/i.test(f) || f.startsWith('.git') || f.includes('.ht') || f.startsWith('vendor') || f.startsWith('node_modules') || f.startsWith('logs') || f.startsWith('errors') || f === 'phpinfo.php') {
					expect(resp.status(), `${f}: sensible Datei darf nicht 200 sein`).not.toBe(200);
				}
			}

			const apiResp = await unauthReq.get(`api.php?auth_code=${encodeURIComponent(meta.fake.apiCode)}&gebaeude_liste=1`);
			expect(apiResp.status()).toBeLessThan(500);
			expect(String(apiResp.headers()['content-type'] || ''), 'API-JSON ohne application/json Content-Type').toMatch(/application\/json/i);
			const searchResp = await unauthReq.get('search.php?term=E2E');
			expect(searchResp.status()).toBeLessThan(500);
			expect(String(searchResp.headers()['content-type'] || ''), 'search.php ohne application/json Content-Type').toMatch(/application\/json/i);
		} finally {
			await unauth.close();
		}
	});
});
