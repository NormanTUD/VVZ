const { test, expect } = require('../../fixtures');
const { pages, meta, assertNoPhpFailure, dbQuery, progressLogger } = require('../../helpers');

const baseURL = process.env.E2E_BASE_URL || meta.baseURL || 'http://127.0.0.1/v/fakeuni/';
const BAD_RESPONSE = /Fatal error|Parse error|Warning:|Notice:|Deprecated:|Uncaught (TypeError|Error)|Call to undefined|mysqli_sql_exception|Undefined (array key|variable|property|index)|Trying to access array offset on|Cannot access offset|Attempt to read property|foreach\(\) argument must be of type|count\(\): Argument #1|implode\(\): Argument #1|SQL syntax|You have an error in your SQL|Stack trace:|#0 \/|\/var\/www\//i;

function expectServerClean(resp, body, label) {
	expect(resp.status(), `${label}: HTTP-Status`).toBeLessThan(500);
	expect(body, `${label}: PHP-/SQL-/Stack-Fehler`).not.toMatch(BAD_RESPONSE);
	expect(String(body).replace(/="[^"]*"/g, '=""').replace(/='[^']*'/g, "=''"), `${label}: unescaped XSS-Payload`).not.toContain('<script>window.__xss=1</script>');
}

test.describe('Angriffsmatrix: jede Admin-Unterseite gegen typische Programmierfehler', () => {
	test('alle Admin-Seiten mit Query-Typchaos, Arrays, Nullbytes, Grenzwerten und Payloads', async ({ page }) => {
		test.setTimeout(900000);
		const req = page.context().request;
		const base = await req.get('admin', { failOnStatusCode: false });
		const baseBody = await base.text();
		expect(baseBody, 'Admin-Session für Angriffsmatrix fehlt').toContain('logout.php');

		const variants = [
			'&zz_e2e[]=1',
			'&zz_e2e[a][b]=1',
			'&zz_e2e=%00',
			'&zz_e2e=%FF%FE%C0%AF',
			'&zz_e2e=%22%3E%3Cscript%3Ewindow.__xss%3D1%3C%2Fscript%3E',
			'&zz_e2e=' + 'A'.repeat(2048),
			'&zz_e2e=%0d%0aX-Injected%3A%201',
			'&id[]=1',
			'&id=-1',
			'&id=0',
			'&id=999999999999999999999999999999',
			'&id=1e309',
			'&id=abc%00def',
			'&semester[]=1',
			'&semester=abc',
			'&institut[]=1',
			'&dozent[]=1',
			'&show_items[]=1',
			'&ajax=1',
			'&zz=1&zz[]=2'
		];

		let count = 0;
		const totalQueries = pages.length * variants.length;
		console.log(`[progress] Admin-Query-Angriffsmatrix: ${pages.length} Seiten × ${variants.length} Varianten = ${totalQueries} Requests ...`);
		const queryProgress = progressLogger('Admin-Query-Angriffe', totalQueries, Math.max(1, Math.ceil(totalQueries / 20)));
		for (const p of pages) {
			for (const variant of variants) {
				const url = `admin?page=${p.id}${variant}`;
				const resp = await req.get(url, { failOnStatusCode: false, maxRedirects: 5 });
				const body = await resp.text();
				expectServerClean(resp, body, `${p.file} ${variant}`);
				count++;
				queryProgress(count, `${p.file} ${variant}`);
			}
		}
		if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[attack-admin] ${pages.length} Admin-Seiten x ${variants.length} Query-Angriffe = ${count}`);
	});

	test('Admin-Routing: ungültige IDs, Array-Parameter, Duplikate, Nullbytes und Pfade', async ({ browser }) => {
		test.setTimeout(300000);
		const ctx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
		try {
			const req = ctx.request;
			const urls = [
				'admin?page=abc',
				'admin?page=-1',
				'admin?page=0',
				'admin?page=56.5',
				'admin?page=1e309',
				'admin?page=999999999999999999999999999999',
				'admin?page[]=56',
				'admin?page[a]=56',
				'admin?show_items[]=1',
				'admin?show_items=999999',
				'admin?page=56&page[]=1',
				'admin?page=56&page=abc',
				'admin?page=56%00',
				'admin?page=../../etc/passwd',
				'admin?page=..%2F..%2Fconfig.php',
				'admin?page=56&institut[]=1',
				'admin?page=56&dozent[]=1',
				'admin?page=56&ajax=1',
				'admin?page=56&XDEBUG_SESSION_START=1'
			];
			for (const url of urls) {
				const resp = await req.get(url, { failOnStatusCode: false, maxRedirects: 5 });
				const body = await resp.text();
				expectServerClean(resp, body, url);
			}
		} finally {
			await ctx.close();
		}
	});

	test('alle Admin-Seiten: unauthentifizierte HTTP-Methoden und Header-Chaos ändern nichts', async ({ browser }) => {
		test.setTimeout(600000);
		const ctx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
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
			let count = 0;
			const totalMethods = pages.length * methods.length;
			const methodProgress = progressLogger('Admin-Methoden/Header', totalMethods, Math.max(1, Math.ceil(totalMethods / 10)));
			for (const p of pages) {
				for (const method of methods) {
					const resp = await req.fetch(`admin?page=${p.id}`, {
						method,
						failOnStatusCode: false,
						maxRedirects: 5,
						headers: {
							'X-HTTP-Method-Override': method === 'POST' ? 'DELETE' : method,
							'X-Forwarded-For': "127.0.0.1' OR 1=1 -- ",
							'X-Real-IP': '<script>window.__xss=1</script>',
							'Referer': 'http://127.0.0.1/v/fakeuni/"><script>window.__xss=1</script>',
							'User-Agent': 'E2E-Attack/' + 'U'.repeat(1024)
						}
					});
					const body = method === 'HEAD' ? '' : await resp.text();
					expect(resp.status(), `${p.file} ${method}: HTTP-Status`).toBeLessThan(500);
					if (body) expectServerClean(resp, body, `${p.file} ${method}`);
					count++;
					methodProgress(count, `${p.file} ${method}`);
				}
			}
			const after = await counts();
			expect(after, 'Unauth-Methoden/Header haben Daten verändert').toEqual(before);
			if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[attack-admin] ${pages.length} Seiten x ${methods.length} Methoden = ${count}, DB unverändert`);
		} finally {
			await ctx.close();
		}
	});

	test('alle pages/*.php direkt: ohne Login geschützt, mit Login ohne PHP-/SQL-Fehler', async ({ browser, page }) => {
		test.setTimeout(600000);
		const unauth = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
		const authReq = page.context().request;
		try {
			const publicReq = unauth.request;
			const directProgress = progressLogger('Direkte pages/*.php', pages.length * 2, Math.max(1, Math.ceil((pages.length * 2) / 10)));
			let directDone = 0;
			for (const p of pages) {
				const url = `pages/${p.file}`;
				const resp = await publicReq.get(url, { failOnStatusCode: false, maxRedirects: 5 });
				const body = await resp.text();
				expectServerClean(resp, body, `unauth ${url}`);
				expect(body, `unauth ${url}: Admin-Markup/Formular geleakt`).not.toMatch(/logout\.php|name="create_|name="update_|Willkommen, Admin/i);

				directDone++;
				directProgress(directDone, `unauth ${p.file}`);
				const authResp = await authReq.get(url, { failOnStatusCode: false, maxRedirects: 5 });
				const authBody = await authResp.text();
				expectServerClean(authResp, authBody, `auth ${url}`);
				directDone++;
				directProgress(directDone, `auth ${p.file}`);
			}
		} finally {
			await unauth.close();
		}
	});

	test('alle Admin-Seiten: Security-Header und keine sensiblen Fehlerdaten', async ({ page }) => {
		test.setTimeout(300000);
		const req = page.context().request;
		const headerProgress = progressLogger('Admin-Security-Header', pages.length, Math.max(1, Math.ceil(pages.length / 10)));
		let headerDone = 0;
		for (const p of pages) {
			headerDone++;
			headerProgress(headerDone, p.file);
			const resp = await req.get(`admin?page=${p.id}`, { failOnStatusCode: false, maxRedirects: 5 });
			const h = resp.headers();
			expect(h['x-content-type-options'], `${p.file}: X-Content-Type-Options`).toBe('nosniff');
			expect(h['x-frame-options'], `${p.file}: X-Frame-Options`).toBe('SAMEORIGIN');
			expect(h['referrer-policy'], `${p.file}: Referrer-Policy`).toBe('strict-origin-when-cross-origin');
			expect(h['permissions-policy'], `${p.file}: Permissions-Policy`).toContain('geolocation=()');
			const body = await resp.text();
			expectServerClean(resp, body, `headers ${p.file}`);
			expect(body, `${p.file}: DB-/Passwort-Leak`).not.toMatch(/DB_PASS|db_password|password_sha256|salt\s*=|mysqli_connect/i);
		}
	});
});
