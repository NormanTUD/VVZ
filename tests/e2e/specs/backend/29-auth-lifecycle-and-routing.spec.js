const crypto = require('crypto');
const { test, expect } = require('../../fixtures');
const { meta, assertNoPhpFailure, dbQuery, dbLookup } = require('../../helpers');

const baseURL = process.env.E2E_BASE_URL || meta.baseURL || 'http://127.0.0.1/v/fakeuni/';
const BAD = /Fatal error|Parse error|Warning:|Notice:|Deprecated:|Uncaught (TypeError|Error)|Call to undefined|mysqli_sql_exception|Undefined (array key|variable|property|index)|SQL syntax|Stack trace:|#0 \/|\/var\/www\//i;

function sqlStr(value) {
	return "'" + String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
}

test.describe('Auth-Lebenszyklus und Routing-Grenzfälle', () => {
	test('Temp-Benutzer: deaktiviert kein Login, aktiv Login, Passwortwechsel mit Fehlversuch, Logout, altes Passwort ungültig, neues gültig', async ({ browser }) => {
		test.setTimeout(300000);
		const stamp = Date.now().toString(36);
		const username = `e2e_auth_${stamp}`;
		const salt = `e2esalt_${stamp}`;
		const hash = crypto.createHash('sha256').update('test' + salt).digest('hex');
		const roleRows = await dbQuery("SELECT id FROM role WHERE name = 'Administrator' LIMIT 1");
		const roleId = roleRows.length ? Number(roleRows[0].id) : 1;
		let userId = null;
		const cleanup = async () => {
			if (userId) {
				await dbQuery(`DELETE FROM session_ids WHERE user_id = ${Number(userId)}`).catch(() => {});
				await dbQuery(`DELETE FROM role_to_user WHERE user_id = ${Number(userId)}`).catch(() => {});
				await dbQuery(`DELETE FROM users WHERE id = ${Number(userId)}`).catch(() => {});
			}
		};
		async function attemptLogin(ctx, password) {
			const p = await ctx.newPage();
			await p.goto('admin', { waitUntil: 'domcontentloaded' });
			await p.locator('input[name="username"]').fill(username);
			await p.locator('input[name="password"]').fill(password);
			await Promise.all([
				p.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
				p.locator('input[name="password"]').press('Enter')
			]);
			await p.waitForLoadState('domcontentloaded').catch(() => {});
			await assertNoPhpFailure(p, null, { allowAlerts: true });
			const loggedIn = (await p.locator('a[href="logout.php"]').count()) > 0;
			return { p, loggedIn };
		}
		const contexts = [];
		try {
			await dbQuery(`INSERT INTO users (username, password_sha256, salt, dozent_id, institut_id, enabled, barrierefrei, accepted_public_data) VALUES (${sqlStr(username)}, ${sqlStr(hash)}, ${sqlStr(salt)}, NULL, 1, '0', '1', '1')`);
			const users = await dbLookup('users', { username });
			expect(users.length, 'Temp-Benutzer nicht angelegt').toBe(1);
			userId = Number(users[0].id);
			await dbQuery(`INSERT INTO role_to_user (role_id, user_id) VALUES (${Number(roleId)}, ${Number(userId)})`);

			// Deaktiviert: Login muss abgelehnt werden.
			let ctx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
			contexts.push(ctx);
			let login = await attemptLogin(ctx, 'test');
			expect(login.loggedIn, 'Deaktivierter Benutzer darf sich nicht anmelden').toBe(false);
			await ctx.close();

			// Aktivieren und einloggen.
			await dbQuery(`UPDATE users SET enabled = '1' WHERE id = ${Number(userId)}`);
			ctx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
			contexts.push(ctx);
			login = await attemptLogin(ctx, 'test');
			expect(login.loggedIn, 'Aktivierter Benutzer muss sich anmelden können').toBe(true);
			const page = login.p;

			// Passwortwechsel: zuerst Mismatch prüfen, dann gültig ändern.
			await page.goto(`admin?page=${encodeURIComponent(meta.pagesByFile['password.php'] || '21')}`, { waitUntil: 'domcontentloaded' });
			await assertNoPhpFailure(page, null, { allowAlerts: true });
			const pwForm = page.locator('form:has(input[name="password"]):has(input[name="password_repeat"])').first();
			expect(await pwForm.count(), 'Passwortwechsel-Formular fehlt').toBeGreaterThan(0);
			await pwForm.locator('input[name="password"]').fill('E2eNeu!12345');
			await pwForm.locator('input[name="password_repeat"]').fill('Anders!12345');
			await Promise.all([
				page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
				pwForm.locator('input[type="submit"][value="Speichern"]').click()
			]);
			await page.waitForLoadState('domcontentloaded').catch(() => {});
			await assertNoPhpFailure(page, null, { allowAlerts: true });
			expect(await page.locator('body').innerText(), 'Passwort-Mismatch ohne Meldung').toMatch(/stimmen nicht|wiederhol|Passwort/i);

			await page.goto(`admin?page=${encodeURIComponent(meta.pagesByFile['password.php'] || '21')}`, { waitUntil: 'domcontentloaded' });
			const pwForm2 = page.locator('form:has(input[name="password"]):has(input[name="password_repeat"])').first();
			await pwForm2.locator('input[name="password"]').fill('E2eNeu!12345');
			await pwForm2.locator('input[name="password_repeat"]').fill('E2eNeu!12345');
			await Promise.all([
				page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
				pwForm2.locator('input[type="submit"][value="Speichern"]').click()
			]);
			await page.waitForLoadState('domcontentloaded').catch(() => {});
			await assertNoPhpFailure(page, null, { allowAlerts: true });
			expect(await page.locator('body').innerText()).not.toMatch(/Fatal error|Warning:|Undefined array key|SQL syntax/i);

			// Logout, dann altes Passwort ablehnen und neues akzeptieren.
			await page.goto('logout.php', { waitUntil: 'domcontentloaded' });
			await ctx.close();

			ctx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
			contexts.push(ctx);
			login = await attemptLogin(ctx, 'test');
			expect(login.loggedIn, 'Altes Passwort funktioniert nach Änderung noch').toBe(false);
			await ctx.close();

			ctx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
			contexts.push(ctx);
			login = await attemptLogin(ctx, 'E2eNeu!12345');
			expect(login.loggedIn, 'Neues Passwort funktioniert nach Änderung nicht').toBe(true);
			await ctx.close();
		} finally {
			for (const c of contexts) await c.close().catch(() => {});
			await cleanup();
		}
	});

	test('Routing-Grenzfälle: trailing slash, Groß/Klein, doppelte Slashes, .php/alias, Query-Arrays auf allen Seiten', async ({ browser, page }) => {
		test.setTimeout(600000);
		const publicPaths = [
			'startseite', 'startseite.php', 'startseite/', 'v/fakeuni//startseite',
			'faq', 'faq.php', 'faq/', 'FAQ', 'docs', 'docs/', 'api', 'api/',
			'search.php', 'search.php/', 'ical.php', 'ical.php/',
			'admin', 'admin/', 'admin.php', 'admin/?page=1', 'v/fakeuni//admin?page=1',
			'v/fakeuni/%2e%2e/fakeuni/startseite', 'v/fakeuni/startseite?x[]=1&x[a][b]=2',
			'v/fakeuni/robots.txt/', 'v/fakeuni/manifest.webmanifest/'
		];
		const ctx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
		try {
			const req = ctx.request;
			for (const raw of publicPaths) {
				const url = raw.startsWith('v/') ? `/${raw}` : raw;
				const resp = await req.get(url, { failOnStatusCode: false, maxRedirects: 5 });
				const body = await resp.text().catch(() => '');
				expect(resp.status(), `${url}: HTTP-Status`).toBeLessThan(500);
				expect(body, `${url}: PHP/SQL/Stack-Fehler`).not.toMatch(BAD);
				expect(body, `${url}: Pfad-Leak`).not.toContain('/var/www/');
				expect(body, `${url}: /etc/passwd geleakt`).not.toContain('root:x:0:0');
				expect(String(body).replace(/="[^"]*"/g, '=""').replace(/='[^']*'/g, "=''"), `${url}: XSS-Payload unescaped`).not.toContain('<script>window.__xss=1</script>');
			}
		} finally {
			await ctx.close();
		}

		// Admin-Seiten mit Query-Chaos in Pfad/Query.
		const adminReq = page.context().request;
		for (const p of (await dbQuery('SELECT id FROM page ORDER BY id'))) {
			const variants = [
				`admin?page=${Number(p.id)}`,
				`admin/?page=${Number(p.id)}`,
				`admin.php?page=${Number(p.id)}`,
				`admin?page[]=${Number(p.id)}`,
				`admin?page=${Number(p.id)}/`,
				`admin?page=${Number(p.id)}&foo[]=1&foo[a][b]=2`
			];
			for (const url of variants) {
				const resp = await adminReq.get(url, { failOnStatusCode: false, maxRedirects: 5 });
				const body = await resp.text().catch(() => '');
				expect(resp.status(), `${url}: HTTP-Status`).toBeLessThan(500);
				expect(body, `${url}: PHP/SQL-Fehler`).not.toMatch(BAD);
			}
		}
	});
});
